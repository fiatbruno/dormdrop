package edu.augustana.csc305.project.dto;

import edu.augustana.csc305.project.model.Listing;
import java.math.BigDecimal;

/** Marketplace card fields for a visible, available recommendation. */
public record SimilarListingResponse(
        String id, String title, String category, BigDecimal price, String listingType, String imageUrl
) {
    public static SimilarListingResponse from(Listing listing) {
        return new SimilarListingResponse(listing.getIdString(), listing.getTitle(), listing.getCategory(),
                listing.getPrice(), listing.getListingType(), listing.getImageUrl());
    }
}
