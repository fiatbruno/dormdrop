
package edu.augustana.csc305.project.service;

import edu.augustana.csc305.project.model.Conversation;
import edu.augustana.csc305.project.dto.ConversationResponse;
import edu.augustana.csc305.project.dto.OfferDtos;
import edu.augustana.csc305.project.model.OfferNegotiation;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import edu.augustana.csc305.project.repository.MessageRepository;
import edu.augustana.csc305.project.model.Listing;
import edu.augustana.csc305.project.model.User;
import edu.augustana.csc305.project.repository.ConversationRepository;
import edu.augustana.csc305.project.repository.UserRepository;

import org.bson.types.ObjectId;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

@Service
public class ConversationService {

    private final ConversationRepository conversationRepository;
    private final UserRepository userRepository;
    private final MongoTemplate mongoTemplate;
    private final MessageRepository messageRepository;
    private final ListingVisibilityPolicy visibility;
    private final UserBlockService blocks;

    public ConversationService(
            ConversationRepository conversationRepository,
            UserRepository userRepository,
            MongoTemplate mongoTemplate,
            MessageRepository messageRepository, ListingVisibilityPolicy visibility, UserBlockService blocks
    ) {
        this.conversationRepository = conversationRepository;
        this.userRepository = userRepository;
        this.mongoTemplate = mongoTemplate;
        this.messageRepository = messageRepository;
        this.visibility = visibility;
        this.blocks = blocks;
    }

    public Conversation startConversation(
            String listingId,
            String userEmail
    ) {
        User buyer = getUserByEmail(userEmail);

        if (!ObjectId.isValid(listingId)) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "This listing ID is invalid."
            );
        }

        ObjectId id = new ObjectId(listingId);

        Listing listing = mongoTemplate.findById(
                id,
                Listing.class
        );

        if (listing == null) {
            throw new ResponseStatusException(
                    HttpStatus.NOT_FOUND,
                    "This listing was not found."
            );
        }

        visibility.requireNewConversation(listing, buyer);
        ObjectId sellerId = listing.getOwnerId();

        if (sellerId == null) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "There is no seller for this listing."
            );
        }

        if (sellerId.equals(buyer.getId())) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Conversations can only be started with other people."
            );
        }

        blocks.requireMessagingAllowed(buyer.getId(), sellerId);
        return conversationRepository
                .findByListingIdAndBuyerId(id, buyer.getId())
                .orElseGet(() -> {
                    Conversation conversation = new Conversation(
                            id,
                            buyer.getId(),
                            sellerId
                    );

                    try {
                        return conversationRepository.save(conversation);
                    } catch (DuplicateKeyException ex) {
                        return conversationRepository
                                .findByListingIdAndBuyerId(
                                        id, buyer.getId()
                                )
                                .orElseThrow(() -> ex);
                    }
                });
    }

    public List<Conversation> getMyConversations(
            String userEmail
    ) {
        User user = getUserByEmail(userEmail);

        return conversationRepository
                .findByBuyerIdOrSellerIdOrderByLastMessageAtDesc(
                        user.getId(),
                        user.getId()
                );
    }

    public Conversation getConversation(
            String conversationId,
            String userEmail
    ) {
        User user = getUserByEmail(userEmail);

        if (!ObjectId.isValid(conversationId)) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Invalid conversation ID."
            );
        }

        Conversation conversation = conversationRepository
                .findById(new ObjectId(conversationId))
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "Conversation not found."
                ));

        boolean isBuyer =
                conversation.getBuyerId().equals(user.getId());

        boolean isSeller =
                conversation.getSellerId().equals(user.getId());

        if (!isBuyer && !isSeller) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "You cannot access this conversation."
            );
        }

        return conversation;
    }

    public ConversationResponse toResponse(Conversation conversation, String email) {
        User current = getUserByEmail(email);
        boolean buyer = current.getId().equals(conversation.getBuyerId());
        if (!buyer && !current.getId().equals(conversation.getSellerId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You cannot access this conversation.");
        }
        ObjectId otherId = buyer ? conversation.getSellerId() : conversation.getBuyerId();
        User other = userRepository.findById(otherId).orElse(null);
        var blockStatus = blocks.status(current.getId(), otherId);
        Listing listing = mongoTemplate.findById(conversation.getListingId(), Listing.class);
        var summary = !visibility.visible(listing) ? null : new ConversationResponse.ListingSummary(
                listing.getIdString(), listing.getTitle(), listing.getPrice(), listing.getListingType(),
                listing.getStatus().name(), listing.getImageUrl(),
                listing.getReservedOfferId() == null ? null : listing.getReservedOfferId().toHexString());
        String preview = messageRepository.findFirstByConversationIdOrderBySentAtDesc(conversation.getId())
                .map(message -> message.getContent()).orElse("");
        long unread = messageRepository.countByConversationIdAndSenderIdNotAndReadAtIsNull(conversation.getId(), current.getId());
        // Prefer an active offer; otherwise show the most recent completed or expired one.
        Criteria participants = Criteria.where("listingId").is(conversation.getListingId())
                .and("buyerId").is(conversation.getBuyerId()).and("sellerId").is(conversation.getSellerId());
        Sort newest = Sort.by(Sort.Order.desc("createdAt"), Sort.Order.desc("_id"));
        Query active = Query.query(new Criteria().andOperator(participants,
                Criteria.where("status").is(OfferNegotiation.Status.PENDING),
                Criteria.where("updatedAt").gt(Instant.now().minus(14, ChronoUnit.DAYS)))).with(newest);
        OfferNegotiation offer = mongoTemplate.findOne(active, OfferNegotiation.class);
        if (offer == null) offer = mongoTemplate.findOne(Query.query(participants).with(newest), OfferNegotiation.class);
        return new ConversationResponse(conversation.getId().toHexString(), current.getId().toHexString(),
                new ConversationResponse.Participant(other == null ? "Deleted account" : other.getName(),
                        other != null && other.isEmailVerified(), other == null, other == null ? null : otherId.toHexString(),
                        other == null ? null : other.getProfilePictureUrl()),
                summary, preview,
                conversation.getCreatedAt(), conversation.getLastMessageAt(), unread,
                offer == null || other == null ? null : OfferDtos.from(offer),
                blockStatus.messagingBlocked(), blockStatus.blockedByYou());
    }

    private User getUserByEmail(String email) {
        return userRepository.findByEmail(email)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.UNAUTHORIZED,
                        "User not found."
                ));
    }
}
