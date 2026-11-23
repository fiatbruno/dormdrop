package edu.augustana.csc305.project.dto;

import edu.augustana.csc305.project.model.CompletedTransaction.SellerReview;
import java.time.Instant;
import java.util.List;

public record SellerReviewsResponse(
        String sellerName,
        String sellerBio,
        String profilePictureUrl,
        boolean sellerVerified,
        Instant memberSince,
        long reviewCount,
        Double averageRating,
        List<SellerReview> reviews,
        boolean hasMore
) {}
