package edu.augustana.csc305.project.dto;

import edu.augustana.csc305.project.model.CompletedTransaction.SellerReview;
import java.util.List;

public record SellerReviewsResponse(String sellerName, List<SellerReview> reviews, boolean hasMore) {}
