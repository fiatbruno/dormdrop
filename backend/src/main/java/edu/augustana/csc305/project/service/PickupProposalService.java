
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

import org.bson.types.ObjectId;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpStatus;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.messaging.MessagingException;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionOperations;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;

@Service
public class PickupProposalService {
    private static final Logger log = LoggerFactory.getLogger(PickupProposalService.class);

    private final PickupProposalRepository pickupProposalRepository;
    private final ConversationRepository conversationRepository;
    private final UserRepository userRepository;
    private final MongoTemplate mongoTemplate;
    private final UserBlockService blocks;
    private final TransactionOperations transactions;
    private final SimpMessagingTemplate messaging;

    private static final ZoneId CAMPUS_TIME_ZONE =
            ZoneId.of("America/Chicago");

    public PickupProposalService(
            PickupProposalRepository pickupProposalRepository,
            ConversationRepository conversationRepository,
            UserRepository userRepository,
            MongoTemplate mongoTemplate,
            UserBlockService blocks,
            @Qualifier("reportTransactions") TransactionOperations transactions,
            SimpMessagingTemplate messaging
    ) {
        this.pickupProposalRepository = pickupProposalRepository;
        this.conversationRepository = conversationRepository;
        this.userRepository = userRepository;
        this.mongoTemplate = mongoTemplate;
        this.blocks = blocks;
        this.transactions = transactions;
        this.messaging = messaging;
    }

    // Find the currently logged-in user
    private User getCurrentUser(String email) {

        return userRepository.findByEmail(email)
                .orElseThrow(() ->
                        new ResponseStatusException(
                                HttpStatus.NOT_FOUND,
                                "User account not found."
                        )
                );
    }

    // Convert a string ID into a MongoDB ObjectId
    private ObjectId toObjectId(String id) {

        if (id == null || !ObjectId.isValid(id)) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Invalid ID."
            );
        }

        return new ObjectId(id);
    }

    // Find a conversation and check user membership
    private Conversation getAuthorizedConversation(
            String conversationId,
            User user
    ) {
        ObjectId id = toObjectId(conversationId);

        Conversation conversation =
                conversationRepository.findById(id)
                        .orElseThrow(() ->
                                new ResponseStatusException(
                                        HttpStatus.NOT_FOUND,
                                        "Conversation not found."
                                )
                        );

        ObjectId userId = user.getId();

        boolean isBuyer =
                userId.equals(conversation.getBuyerId());

        boolean isSeller =
                userId.equals(conversation.getSellerId());

        if (!isBuyer && !isSeller) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "You are not part of this conversation."
            );
        }

        return conversation;
    }

    private void requireSchedulingAllowed(Conversation conversation, User user) {
        if (user.isSuspendedAt(Instant.now())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "Messaging is restricted during your account suspension.");
        }
        blocks.requireMessagingAllowed(conversation.getBuyerId(), conversation.getSellerId());
    }

    // Create a new pickup proposal
    public PickupProposal createProposal(
            String conversationId,
            String email,
            PickupProposalRequest request
    ) {
        User user = getCurrentUser(email);
        Conversation conversation = getAuthorizedConversation(conversationId, user);
        requireSchedulingAllowed(conversation, user);

        validateProposal(request);
        ObjectId recipientId = user.getId().equals(conversation.getBuyerId())
                ? conversation.getSellerId() : conversation.getBuyerId();
        User recipient = userRepository.findById(recipientId).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.CONFLICT,
                        "This account was deleted. You can still read past messages."));
        PickupProposal proposal = new PickupProposal(conversation, user.getId(), request.meetingPlace(),
                request.timePickup(), request.note());

        PickupProposal savedProposal = transactions.execute(transaction -> {
            PickupProposal saved = pickupProposalRepository.save(proposal);
            recordActivity(conversation.getId(), saved.getTimeCreated());
            var payload = new PrivateNotification.Payload("You received a new pickup proposal.",
                    PrivateNotification.Status.PENDING, null, null, null,
                    "/messages/" + conversation.getId().toHexString());
            mongoTemplate.insert(new NotificationOutboxEvent(new ObjectId(),
                    "pickup-proposed:" + saved.getId().toHexString(), recipientId,
                    PrivateNotification.Type.PICKUP_PROPOSED, null, conversation.getListingId(),
                    payload, saved.getTimeCreated(), "PENDING"));
            return saved;
        });

        publishChange(user, conversation.getId());
        publishChange(recipient, conversation.getId());
        return savedProposal;
    }

    private void validateProposal(PickupProposalRequest request) {
        if (request == null || request.meetingPlace() == null || request.meetingPlace().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Meeting place is required.");
        }
        if (request.meetingPlace().length() > 200 || request.note().length() > 500) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Meeting place must be at most 200 characters and note at most 500 characters.");
        }
        if (request.timePickup() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Pickup time is required.");
        }
        if (CAMPUS_TIME_ZONE.getRules().getValidOffsets(request.timePickup()).isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Choose a pickup time that exists in Central Time.");
        }
        if (!isFuturePickup(request.timePickup(), Instant.now())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Pickup time must be in the future.");
        }
    }

    private boolean isFuturePickup(LocalDateTime pickup, Instant now) {
        return pickup != null && pickup.atZone(CAMPUS_TIME_ZONE).toInstant().isAfter(now);
    }

    // Retrieve all proposals for a conversation
    public List<PickupProposal> getProposals(
            String conversationId,
            String email
    ) {
        User user = getCurrentUser(email);
        Conversation conversation = getAuthorizedConversation(conversationId, user);

        return pickupProposalRepository
                .findByConversationIdOrderByTimeCreatedAsc(
                        conversation.getId()
                );
    }

    // Accept or decline a pickup proposal
    public PickupProposal respondToProposal(
            String conversationId,
            String proposalId,
            String email,
            PickupStatus decision
    ) {
        User user = getCurrentUser(email);
        Conversation conversation = getAuthorizedConversation(conversationId, user);
        requireSchedulingAllowed(conversation, user);

        if (decision != PickupStatus.ACCEPTED &&
                decision != PickupStatus.REJECTED) {

            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Decision must be ACCEPTED or REJECTED."
            );
        }

        ObjectId id = toObjectId(proposalId);

        PickupProposal proposal =
                pickupProposalRepository.findById(id)
                        .orElseThrow(() ->
                                new ResponseStatusException(
                                        HttpStatus.NOT_FOUND,
                                        "Pickup proposal not found."
                                )
                        );

        if (!proposal.getConversationId()
                .equals(conversation.getId())) {

            throw new ResponseStatusException(
                    HttpStatus.NOT_FOUND,
                    "Pickup proposal not found in this conversation."
            );
        }

        ObjectId suggester = user.getId().equals(conversation.getBuyerId())
                ? conversation.getSellerId() : conversation.getBuyerId();
        if (!suggester.equals(proposal.getIdSuggester())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only the recipient can respond.");
        }

        if (proposal.getStatus() != PickupStatus.PENDING) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "This proposal has already been answered."
            );
        }

        Instant now = Instant.now();
        if (decision == PickupStatus.ACCEPTED && !isFuturePickup(proposal.getTimePickUp(), now)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This pickup time has already passed.");
        }
        var proposer = userRepository.findById(suggester);

        // Atomically update only a pending proposal for this conversation and recipient.
        Query query = Query.query(
                Criteria.where("_id").is(id)
                        .and("conversationId")
                        .is(conversation.getId())
                        .and("idSuggester").is(suggester)
                        .and("status").is(PickupStatus.PENDING)
        );

        Update update = new Update()
                .set("status", decision)
                .set("timeResponded", now);

        PickupProposal updatedProposal =
                mongoTemplate.findAndModify(
                        query,
                        update,
                        FindAndModifyOptions.options().returnNew(true),
                        PickupProposal.class
                );

        if (updatedProposal == null) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "This proposal has already been answered."
            );
        }

        recordActivity(conversation.getId(), now);
        publishChange(user, conversation.getId());
        proposer.ifPresent(member -> publishChange(member, conversation.getId()));
        return updatedProposal;
    }

    private void publishChange(User member, ObjectId conversationId) {
        try {
            messaging.convertAndSendToUser(member.getEmail(), "/queue/messages", Map.of(
                    "type", "PICKUP_PROPOSALS_CHANGED", "conversationId", conversationId.toHexString()));
        } catch (MessagingException ex) {
            log.warn("Could not publish live pickup update for conversation {}", conversationId, ex);
        }
    }

    private void recordActivity(ObjectId conversationId, Instant activityAt) {
        mongoTemplate.updateFirst(Query.query(Criteria.where("_id").is(conversationId)),
                new Update().max("lastMessageAt", activityAt), Conversation.class);
    }
}
