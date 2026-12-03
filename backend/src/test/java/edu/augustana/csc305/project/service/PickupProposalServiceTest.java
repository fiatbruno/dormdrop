package edu.augustana.csc305.project.service;

import edu.augustana.csc305.project.dto.PickupProposalRequest;
import edu.augustana.csc305.project.model.Conversation;
import edu.augustana.csc305.project.model.NotificationOutboxEvent;
import edu.augustana.csc305.project.model.PickupProposal;
import edu.augustana.csc305.project.model.PickupStatus;
import edu.augustana.csc305.project.model.PrivateNotification;
import edu.augustana.csc305.project.model.User;
import edu.augustana.csc305.project.repository.ConversationRepository;
import edu.augustana.csc305.project.repository.PickupProposalRepository;
import edu.augustana.csc305.project.repository.UserRepository;
import org.bson.Document;
import org.bson.types.ObjectId;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.http.HttpStatus;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.transaction.support.TransactionOperations;
import org.springframework.web.server.ResponseStatusException;

import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.temporal.TemporalAdjusters;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class PickupProposalServiceTest {
    private static final ZoneId CAMPUS = ZoneId.of("America/Chicago");
    private final PickupProposalRepository proposals = mock(PickupProposalRepository.class);
    private final ConversationRepository conversations = mock(ConversationRepository.class);
    private final UserRepository users = mock(UserRepository.class);
    private final MongoTemplate mongo = mock(MongoTemplate.class);
    private final UserBlockService blocks = mock(UserBlockService.class);
    private final SimpMessagingTemplate messaging = mock(SimpMessagingTemplate.class);
    private final PickupProposalService service = new PickupProposalService(
            proposals, conversations, users, mongo, blocks, TransactionOperations.withoutTransaction(), messaging);
    private final User buyer = member("buyer");
    private final User seller = member("seller");
    private final User other = member("other");
    private final Conversation conversation = new Conversation(new ObjectId(), buyer.getId(), seller.getId());

    @BeforeEach
    void setUp() {
        conversation.setId(new ObjectId());
        when(conversations.findById(conversation.getId())).thenReturn(Optional.of(conversation));
        for (User member : List.of(buyer, seller, other)) {
            when(users.findByEmail(member.getEmail())).thenReturn(Optional.of(member));
            when(users.findById(member.getId())).thenReturn(Optional.of(member));
        }
    }

    @Test
    void eitherParticipantCanCreateAProposalWithTheSamePersistedLinks() {
        when(proposals.save(any(PickupProposal.class))).thenAnswer(call -> {
            PickupProposal pickup = call.getArgument(0);
            pickup.setId(new ObjectId());
            return pickup;
        });
        for (User member : List.of(buyer, seller)) {
            var pickup = service.createProposal(conversationId(), member.getEmail(),
                    new PickupProposalRequest("  Library doors  ", future(), "  By the bike racks  "));

            assertEquals(conversation.getId(), pickup.getConversationId());
            assertEquals(conversation.getListingId(), pickup.getListingId());
            assertEquals(buyer.getId(), pickup.getBuyerId());
            assertEquals(seller.getId(), pickup.getSellerId());
            assertEquals(member.getId(), pickup.getIdSuggester());
            assertEquals("Library doors", pickup.getMeetingPlace());
            assertEquals("By the bike racks", pickup.getMeetingNote());
            assertEquals(PickupStatus.PENDING, pickup.getStatus());
            ObjectId recipientId = member == buyer ? seller.getId() : buyer.getId();
            verify(mongo).insert(argThat((NotificationOutboxEvent event) ->
                    event.type() == PrivateNotification.Type.PICKUP_PROPOSED
                            && event.recipientId().equals(recipientId)
                            && event.eventKey().equals("pickup-proposed:" + pickup.getId().toHexString())
                            && event.payload().link().equals("/messages/" + conversationId())));
        }
        verify(proposals, times(2)).save(any());
        verifyLiveUpdates(2);
    }

    @Test
    void rejectsMissingDetailsAndInvalidCentralTimesWithoutSaving() {
        LocalDateTime missingHour = LocalDate.of(2099, 3, 1)
                .with(TemporalAdjusters.nextOrSame(DayOfWeek.SUNDAY)).plusWeeks(1).atTime(2, 30);
        for (var request : List.of(
                new PickupProposalRequest("  ", future(), ""),
                new PickupProposalRequest("Library", null, ""),
                new PickupProposalRequest("Library", future().minusDays(1), ""),
                new PickupProposalRequest("Library", missingHour, ""),
                new PickupProposalRequest("X".repeat(201), future(), ""),
                new PickupProposalRequest("Library", future(), "X".repeat(501)))) {
            assertStatus(HttpStatus.BAD_REQUEST, () -> service.createProposal(conversationId(), buyer.getEmail(), request));
        }
        verifyNoInteractions(proposals, mongo);
    }

    @Test
    void bothParticipantsCanReadHistoryButOutsidersCannotReadOrChangeIt() {
        var pickup = new PickupProposal(conversation.getId(), buyer.getId(), "Library", future(), "");
        when(proposals.findByConversationIdOrderByTimeCreatedAsc(conversation.getId())).thenReturn(List.of(pickup));
        assertEquals(List.of(pickup), service.getProposals(conversationId(), buyer.getEmail()));
        assertEquals(List.of(pickup), service.getProposals(conversationId(), seller.getEmail()));
        assertStatus(HttpStatus.FORBIDDEN, () -> service.getProposals(conversationId(), other.getEmail()));
        assertStatus(HttpStatus.FORBIDDEN, () -> service.createProposal(conversationId(), other.getEmail(),
                new PickupProposalRequest("Library", future(), "")));
        assertStatus(HttpStatus.FORBIDDEN, () -> service.respondToProposal(conversationId(),
                new ObjectId().toHexString(), other.getEmail(), PickupStatus.ACCEPTED));
        verify(proposals, times(2)).findByConversationIdOrderByTimeCreatedAsc(conversation.getId());
        verifyNoMoreInteractions(proposals);
    }

    @Test
    void onlyTheRecipientCanRespondAndAnAtomicUpdateRejectsASecondDecision() {
        var proposal = proposal(buyer, future());
        String id = proposal.getId().toHexString();
        when(mongo.findAndModify(any(Query.class), any(Update.class), any(FindAndModifyOptions.class),
                eq(PickupProposal.class))).thenAnswer(call -> {
            Query query = call.getArgument(0);
            Update update = call.getArgument(1);
            assertEquals(new Document("_id", proposal.getId()).append("conversationId", conversation.getId())
                    .append("idSuggester", buyer.getId()).append("status", PickupStatus.PENDING), query.getQueryObject());
            var values = update.getUpdateObject().get("$set", Document.class);
            assertEquals(PickupStatus.ACCEPTED, values.get("status"));
            proposal.setStatus(PickupStatus.ACCEPTED);
            proposal.setTimeResponded(values.get("timeResponded", Instant.class));
            return proposal;
        });

        assertStatus(HttpStatus.FORBIDDEN, () -> service.respondToProposal(conversationId(), id,
                buyer.getEmail(), PickupStatus.ACCEPTED));
        assertEquals(PickupStatus.ACCEPTED, service.respondToProposal(conversationId(), id,
                seller.getEmail(), PickupStatus.ACCEPTED).getStatus());
        assertNotNull(proposal.getTimeResponded());
        assertStatus(HttpStatus.CONFLICT, () -> service.respondToProposal(conversationId(), id,
                seller.getEmail(), PickupStatus.REJECTED));
        verify(mongo).findAndModify(any(Query.class), any(Update.class), any(FindAndModifyOptions.class),
                eq(PickupProposal.class));
        verifyLiveUpdates(1);
    }

    @Test
    void expiredProposalsCanBeDeclinedButCannotBeAccepted() {
        var proposal = proposal(seller, LocalDateTime.now(CAMPUS).minusHours(1));
        String id = proposal.getId().toHexString();
        assertStatus(HttpStatus.CONFLICT, () -> service.respondToProposal(conversationId(), id,
                buyer.getEmail(), PickupStatus.ACCEPTED));
        verifyNoInteractions(mongo);
        when(mongo.findAndModify(any(Query.class), any(Update.class), any(FindAndModifyOptions.class),
                eq(PickupProposal.class))).thenAnswer(call -> {
            var update = call.<Update>getArgument(1).getUpdateObject().get("$set", Document.class);
            assertEquals(PickupStatus.REJECTED, update.get("status"));
            proposal.setStatus(PickupStatus.REJECTED);
            return proposal;
        });
        assertEquals(PickupStatus.REJECTED, service.respondToProposal(conversationId(), id,
                buyer.getEmail(), PickupStatus.REJECTED).getStatus());
    }

    @Test
    void aConcurrentResponseCannotOverwriteTheFirstOne() {
        var proposal = proposal(seller, future());
        assertStatus(HttpStatus.CONFLICT, () -> service.respondToProposal(conversationId(),
                proposal.getId().toHexString(), buyer.getEmail(), PickupStatus.REJECTED));
        verify(mongo, never()).updateFirst(any(Query.class), any(Update.class), eq(Conversation.class));
    }

    @Test
    void suspendedParticipantsCannotMutateAProposal() {
        buyer.setSuspendedUntil(Instant.now().plusSeconds(60));
        assertStatus(HttpStatus.FORBIDDEN, () -> service.createProposal(conversationId(), buyer.getEmail(),
                new PickupProposalRequest("Library", future(), "")));
        assertStatus(HttpStatus.FORBIDDEN, () -> service.respondToProposal(conversationId(),
                new ObjectId().toHexString(), buyer.getEmail(), PickupStatus.ACCEPTED));
        verifyNoInteractions(proposals, mongo);
    }

    private PickupProposal proposal(User proposer, LocalDateTime time) {
        var proposal = new PickupProposal(conversation.getId(), proposer.getId(), "Library", time, "");
        proposal.setId(new ObjectId());
        when(proposals.findById(proposal.getId())).thenReturn(Optional.of(proposal));
        return proposal;
    }

    private String conversationId() {
        return conversation.getId().toHexString();
    }

    private void verifyLiveUpdates(int count) {
        var event = Map.of("type", "PICKUP_PROPOSALS_CHANGED", "conversationId", conversationId());
        for (User member : List.of(buyer, seller)) {
            verify(messaging, times(count)).convertAndSendToUser(member.getEmail(), "/queue/messages", event);
        }
    }

    private static User member(String name) {
        return new User(new ObjectId(), name, name + "@augustana.edu", "test");
    }

    private static LocalDateTime future() {
        return LocalDateTime.now(CAMPUS).plusHours(2);
    }

    private static void assertStatus(HttpStatus status, Runnable action) {
        assertEquals(status, assertThrows(ResponseStatusException.class, action::run).getStatusCode());
    }
}
