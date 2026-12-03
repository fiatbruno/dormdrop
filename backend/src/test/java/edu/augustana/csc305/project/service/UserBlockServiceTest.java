package edu.augustana.csc305.project.service;

import edu.augustana.csc305.project.model.Conversation;
import edu.augustana.csc305.project.model.Listing;
import edu.augustana.csc305.project.model.Message;
import edu.augustana.csc305.project.model.User;
import edu.augustana.csc305.project.model.UserBlock;
import edu.augustana.csc305.project.repository.ConversationRepository;
import edu.augustana.csc305.project.repository.MessageRepository;
import edu.augustana.csc305.project.repository.PickupProposalRepository;
import edu.augustana.csc305.project.repository.UserBlockRepository;
import edu.augustana.csc305.project.repository.UserRepository;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import org.bson.types.ObjectId;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.transaction.support.TransactionOperations;
import org.springframework.web.server.ResponseStatusException;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class UserBlockServiceTest {
    private final User buyer = new User(new ObjectId(), "Buyer", "buyer@example.com", "test");
    private final User seller = new User(new ObjectId(), "Seller", "seller@example.com", "test");
    private final UserRepository users = mock(UserRepository.class);
    private final UserBlockRepository blocks = mock(UserBlockRepository.class);
    private final SimpMessagingTemplate blockEvents = mock(SimpMessagingTemplate.class);
    private final UserBlockService service = new UserBlockService(blocks, users, blockEvents);
    private final Map<String, UserBlock> stored = new HashMap<>();
    private final ObjectId listingId = new ObjectId();
    private final ObjectId conversationId = new ObjectId();
    private final Conversation conversation = new Conversation(listingId, buyer.getId(), seller.getId());

    @BeforeEach
    void setUp() {
        conversation.setId(conversationId);
        for (User member : List.of(buyer, seller)) {
            when(users.findByEmail(member.getEmail())).thenReturn(Optional.of(member));
            when(users.findById(member.getId())).thenReturn(Optional.of(member));
        }

        when(blocks.insert(any(UserBlock.class))).thenAnswer(call -> {
            UserBlock block = call.getArgument(0);
            if (stored.putIfAbsent(block.id(), block) != null) throw new DuplicateKeyException("Duplicate block");
            return block;
        });
        when(blocks.existsByIdIn(any())).thenAnswer(call ->
                call.<Collection<String>>getArgument(0).stream().anyMatch(stored::containsKey));
        when(blocks.findAllById(any())).thenAnswer(call ->
                call.<List<String>>getArgument(0).stream().map(stored::get).filter(Objects::nonNull).toList());
        when(blocks.deleteUserBlockById(any())).thenAnswer(call ->
                stored.remove(call.<String>getArgument(0)) == null ? 0L : 1L);
    }

    @Test
    void validatesTargetsAndRejectsDuplicateDirectionalBlocks() {
        assertStatus(HttpStatus.BAD_REQUEST, () -> service.block(buyer.getEmail(), buyer.getId().toHexString()));
        assertStatus(HttpStatus.BAD_REQUEST, () -> service.block(buyer.getEmail(), "invalid"));
        assertStatus(HttpStatus.NOT_FOUND, () -> service.block(buyer.getEmail(), new ObjectId().toHexString()));
        var block = service.block(buyer.getEmail(), seller.getId().toHexString());
        assertEquals(seller.getId().toHexString(), block.id());
        assertEquals(seller.getName(), block.name());
        assertStatus(HttpStatus.CONFLICT, () -> service.block(buyer.getEmail(), seller.getId().toHexString()));
        assertEquals(1, stored.size());
        var event = Map.of("type", "BLOCK_STATUS_CHANGED");
        verify(blockEvents).convertAndSendToUser(buyer.getEmail(), "/queue/messages", event);
        verify(blockEvents).convertAndSendToUser(seller.getEmail(), "/queue/messages", event);
    }

    @Test
    void listsOnlyBlocksCreatedByTheSignedInMember() {
        var first = service.block(buyer.getEmail(), seller.getId().toHexString());
        service.block(seller.getEmail(), buyer.getId().toHexString());
        when(blocks.findByBlockerIdOrderByBlockedAtDesc(buyer.getId()))
                .thenReturn(List.of(stored.get(UserBlock.key(buyer.getId(), seller.getId()))));
        when(users.findAllById(List.of(seller.getId()))).thenReturn(List.of(seller));

        assertEquals(List.of(first), service.list(buyer.getEmail()));
    }

    @Test
    void blocksExistingMessagesAndLiveDeliveryUntilBothDirectionsAreUnblocked() {
        var conversations = mock(ConversationService.class);
        var conversationRepository = mock(ConversationRepository.class);
        var messages = mock(MessageRepository.class);
        var live = mock(SimpMessagingTemplate.class);
        String id = conversationId.toHexString();
        when(conversations.getConversation(id, buyer.getEmail())).thenReturn(conversation);
        when(conversations.getConversation(id, seller.getEmail())).thenReturn(conversation);
        when(messages.save(any(Message.class))).thenAnswer(call -> {
            Message message = call.getArgument(0);
            message.setId(new ObjectId());
            return message;
        });
        var messaging = new MessageService(messages, conversationRepository, conversations, users, live, service);

        service.block(buyer.getEmail(), seller.getId().toHexString());
        assertEquals(new UserBlockService.Status(true, true), service.status(buyer.getId(), seller.getId()));
        assertEquals(new UserBlockService.Status(true, false), service.status(seller.getId(), buyer.getId()));
        assertStatus(HttpStatus.FORBIDDEN, () -> messaging.sendMessage(id, buyer.getEmail(), "Hello"));
        assertStatus(HttpStatus.FORBIDDEN, () -> messaging.sendMessage(id, seller.getEmail(), "Hello"));

        service.block(seller.getEmail(), buyer.getId().toHexString());
        service.unblock(buyer.getEmail(), seller.getId().toHexString());
        assertStatus(HttpStatus.FORBIDDEN, () -> messaging.sendMessage(id, buyer.getEmail(), "Still blocked"));
        assertStatus(HttpStatus.FORBIDDEN, () -> messaging.sendMessage(id, seller.getEmail(), "Still blocked"));
        verifyNoInteractions(messages, conversationRepository, live);
        messaging.getMessages(id, buyer.getEmail());
        verify(messages).findByConversationIdOrderBySentAtAsc(conversationId);

        service.unblock(seller.getEmail(), buyer.getId().toHexString());
        assertEquals(new UserBlockService.Status(false, false), service.status(buyer.getId(), seller.getId()));
        assertEquals(buyer.getId(), messaging.sendMessage(id, buyer.getEmail(), "Hello again").getSenderId());
        assertEquals(seller.getId(), messaging.sendMessage(id, seller.getEmail(), "Hello again").getSenderId());
        verify(live, times(2)).convertAndSendToUser(eq(buyer.getEmail()), eq("/queue/messages"), anyMap());
        verify(live, times(2)).convertAndSendToUser(eq(seller.getEmail()), eq("/queue/messages"), anyMap());
    }

    @Test
    void preventsCreatingConversationsAndSendingPickupProposalsWhileBlocked() {
        var mongo = mock(MongoTemplate.class);
        var conversations = mock(ConversationRepository.class);
        var messages = mock(MessageRepository.class);
        var pickups = mock(PickupProposalRepository.class);
        var visibility = mock(ListingVisibilityPolicy.class);
        var listing = new Listing();
        listing.setOwnerId(seller.getId());
        when(mongo.findById(listingId, Listing.class)).thenReturn(listing);
        when(conversations.findById(conversationId)).thenReturn(Optional.of(conversation));
        var threads = new ConversationService(conversations, users, mongo, messages, visibility, service);
        var proposals = new PickupProposalService(pickups, conversations, users, mongo, service,
                TransactionOperations.withoutTransaction(), blockEvents);

        service.block(seller.getEmail(), buyer.getId().toHexString());
        assertStatus(HttpStatus.FORBIDDEN, () -> threads.startConversation(listingId.toHexString(), buyer.getEmail()));
        assertStatus(HttpStatus.FORBIDDEN, () -> proposals.createProposal(conversationId.toHexString(), buyer.getEmail(), null));
        assertStatus(HttpStatus.FORBIDDEN, () -> proposals.respondToProposal(conversationId.toHexString(), "unused", seller.getEmail(), null));
        verify(conversations, never()).save(any());
        verifyNoInteractions(pickups);
    }

    private static void assertStatus(HttpStatus expected, Runnable action) {
        assertEquals(expected, assertThrows(ResponseStatusException.class, action::run).getStatusCode());
    }
}
