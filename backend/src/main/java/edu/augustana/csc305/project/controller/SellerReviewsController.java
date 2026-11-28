package edu.augustana.csc305.project.controller;

import edu.augustana.csc305.project.dto.SellerReviewsResponse;
import edu.augustana.csc305.project.service.TransactionCompletionService;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class SellerReviewsController {
    private final TransactionCompletionService service;

    public SellerReviewsController(TransactionCompletionService service) {
        this.service = service;
    }

    @GetMapping("/users/{sellerId}/seller-reviews")
    public ResponseEntity<SellerReviewsResponse> getSellerReviews(
            @PathVariable String sellerId, @RequestParam(defaultValue = "0") int page
    ) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(service.getSellerProfileReviews(sellerId, page));
    }
}
