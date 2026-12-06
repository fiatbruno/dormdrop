package edu.augustana.csc305.project.dto;
import java.time.Instant;
import java.math.BigDecimal;
public record ConversationResponse(String id, String currentUserId, Participant participant,
        ListingSummary listing, String lastMessagePreview, Instant createdAt, Instant lastMessageAt, long unreadCount, OfferDtos.Offer offer,
        boolean messagingBlocked, boolean blockedByYou) {
    public record Participant(String name, boolean emailVerified, boolean deleted, String id, String profilePictureUrl) {}
    public record ListingSummary(String id, String title, BigDecimal price, String listingType, String status, String imageUrl, String reservedOfferId) {}
}
