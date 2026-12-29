package edu.augustana.csc305.project.dto;

import edu.augustana.csc305.project.model.Listing;
import edu.augustana.csc305.project.model.ListingStatus;

import java.math.BigDecimal;
import java.time.LocalDateTime;

public record ListingDetailsResponse(
        String id,
        String title,
        String description,
        String category,
        BigDecimal price,
        String condition,
        String pickupArea,
        String listingType,
        String imageUrl,
        java.util.List<String> imageUrls,
        java.util.List<String> imageDescriptions,
        LocalDateTime listedOn,
        ListingStatus status,
        String ownerId,
        String reservedOfferId,
        String sellerName,
        String sellerProfilePictureUrl,
        edu.augustana.csc305.project.model.ModerationTypes.Visibility moderationVisibility,
        boolean sellerHidden,
        boolean restricted
) {
    public static ListingDetailsResponse from(Listing listing, String sellerName, String sellerProfilePictureUrl) {
        return new ListingDetailsResponse(
                listing.getIdString(), listing.getTitle(), listing.getDescription(),
                listing.getCategory(), listing.getPrice(), listing.getCondition(),
                listing.getPickupArea(), listing.getListingType(), listing.getImageUrl(), listing.getImageUrls(),
                listing.getImageDescriptions(),
                listing.getListedOn(), listing.getStatus(), listing.getOwnerId() == null ? null : listing.getOwnerId().toHexString(),
                listing.getReservedOfferId() == null ? null : listing.getReservedOfferId().toHexString(), sellerName,
                sellerProfilePictureUrl,
                listing.getModerationVisibility(), listing.isSellerHidden(), listing.getModerationVisibility() != edu.augustana.csc305.project.model.ModerationTypes.Visibility.VISIBLE
        );
    }
}
