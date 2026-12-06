
package edu.augustana.csc305.project.service;

import edu.augustana.csc305.project.dto.CreateListingRequest;
import edu.augustana.csc305.project.dto.ListingDetailsResponse;
import edu.augustana.csc305.project.dto.SimilarListingResponse;
import edu.augustana.csc305.project.model.Listing;
import edu.augustana.csc305.project.model.ListingStatus;
import edu.augustana.csc305.project.model.User;
import edu.augustana.csc305.project.repository.ListingRepository;
import edu.augustana.csc305.project.repository.UserRepository;

import org.bson.types.ObjectId;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

@Service
public class ListingService {

    private static final int SIMILAR_LISTING_LIMIT = 3;

    private final ListingRepository repository;
    private final UserRepository userRepository;
    private final MongoTemplate mongoTemplate;
    private final ListingVisibilityPolicy visibility;

    public ListingService(
            ListingRepository repository,
            UserRepository userRepository,
            MongoTemplate mongoTemplate, ListingVisibilityPolicy visibility) {

        this.repository = repository;
        this.userRepository = userRepository;
        this.mongoTemplate = mongoTemplate;
        this.visibility = visibility;
    }

    public List<Listing> getListings(
            String category,
            BigDecimal minPrice,
            BigDecimal maxPrice,
            String condition,
            String pickupArea,
            LocalDate startDate,
            LocalDate endDate,
            String q) {

        Query query = new Query();
        List<Criteria> wordFilters = new ArrayList<>();
        wordFilters.add(visibility.visibleCriteria());

        String search = q == null ? "" : q.trim();
        if (search.length() > 200) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Search must be at most 200 characters");
        }
        if (!search.isEmpty()) {
            for (String word : search.split("\\s+")) {
                String pattern = Pattern.quote(word);
                wordFilters.add(new Criteria().orOperator(
                        Criteria.where("title").regex(pattern, "i"),
                        Criteria.where("description").regex(pattern, "i"),
                        Criteria.where("category").regex(pattern, "i")
                ));
            }
        }
        query.addCriteria(wordFilters.size() == 1 ? wordFilters.get(0)
                : new Criteria().andOperator(wordFilters.toArray(new Criteria[0])));

        if (category != null &&
                !category.isBlank() &&
                !category.equalsIgnoreCase("All Items")) {

            query.addCriteria(
                    Criteria.where("category").regex(
                            "^" + Pattern.quote(category) + "$", "i"
                    )
            );
        }

        if (minPrice != null || maxPrice != null) {
            Criteria price = Criteria.where("price");

            if (minPrice != null) {
                price.gte(minPrice);
            }

            if (maxPrice != null) {
                price.lte(maxPrice);
            }

            query.addCriteria(price);
        }

        if (condition != null && !condition.isBlank()) {
            query.addCriteria(
                    Criteria.where("condition").regex(
                            "^" + Pattern.quote(condition) + "$", "i"
                    )
            );
        }

        if (pickupArea != null && !pickupArea.isBlank()) {
            query.addCriteria(
                    Criteria.where("pickupArea").regex(
                            "^" + Pattern.quote(pickupArea) + "$", "i"
                    )
            );
        }

        if (startDate != null || endDate != null) {
            Criteria dates = Criteria.where("listedOn");

            if (startDate != null) {
                dates.gte(startDate.atStartOfDay());
            }

            if (endDate != null) {
                dates.lt(endDate.plusDays(1).atStartOfDay());
            }

            query.addCriteria(dates);
        }

        query.with(
                Sort.by(Sort.Direction.DESC, "listedOn")
        );

        return mongoTemplate.find(query, Listing.class);
    }

    public List<SimilarListingResponse> getSimilarListings(ObjectId id, String email) {
        visibility.requireActiveMarketplaceAccess(email == null ? null : currentUser(email));
        Listing source = repository.findById(id).orElse(null);
        visibility.requireVisible(source);
        String category = source.getCategory();
        if (category == null || category.isBlank()) return List.of();

        Criteria available = new Criteria().orOperator(
                Criteria.where("status").is(ListingStatus.AVAILABLE),
                Criteria.where("status").exists(false)
        );
        Query query = Query.query(new Criteria().andOperator(
                Criteria.where("_id").ne(id),
                Criteria.where("category").regex("^" + Pattern.quote(category.strip()) + "$", "i"),
                available,
                visibility.visibleCriteria()
        )).with(Sort.by(Sort.Direction.DESC, "listedOn", "_id")).limit(SIMILAR_LISTING_LIMIT);
        return mongoTemplate.find(query, Listing.class).stream().map(SimilarListingResponse::from).toList();
    }

    private User currentUser(String email) {
        return userRepository.findByEmail(email)
                .orElseThrow(() ->
                        new ResponseStatusException(
                                HttpStatus.UNAUTHORIZED,
                                "User not found"
                        )
                );
    }

    private Listing ownedListing(ObjectId id, String email) {
        Listing listing = repository.findById(id)
                .orElseThrow(() ->
                        new ResponseStatusException(
                                HttpStatus.NOT_FOUND,
                                "Listing not found"
                        )
                );

        User user = currentUser(email);

        if (listing.getOwnerId() == null ||
                !listing.getOwnerId().equals(user.getId())) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "You do not own this listing"
            );
        }

        visibility.requireSellerMutation(listing, user);
        return listing;
    }

    private void applyChanges(
            Listing listing,
            CreateListingRequest request) {

        listing.setTitle(request.title());
        listing.setDescription(request.description());
        listing.setCategory(request.category());
        listing.setPrice(request.price());
        listing.setCondition(request.condition());
        listing.setPickupArea(request.pickupArea());

        String type = request.listingType();

        listing.setListingType(
                type == null || type.isBlank()
                        ? "For sale"
                        : type
        );
    }

    public Listing createListing(Listing listing) {
        return repository.save(listing);
    }

    public Listing createSecureListing(
            CreateListingRequest request,
            String email) {

        User user = currentUser(email);
        visibility.requireActiveMarketplaceAccess(user);
        Listing listing = new Listing();

        applyChanges(listing, request);
        listing.setOwnerId(user.getId());
        listing.setStatus(ListingStatus.AVAILABLE);

        return repository.save(listing);
    }

    public Listing updateListing(
            ObjectId id,
            CreateListingRequest request,
            String email) {

        Listing listing = ownedListing(id, email);
        applyChanges(listing, request);

        return repository.save(listing);
    }

    public Listing updateSellerVisibility(ObjectId id, boolean hidden, String email) {
        Listing listing = ownedListing(id, email);
        if (listing.isSellerHidden() == hidden) return listing;
        listing.setSellerHidden(hidden);
        return repository.save(listing);
    }

    public void deleteListing(ObjectId id, String email) {
        Listing listing = ownedListing(id, email);
        repository.delete(listing);
    }

    public Listing updateStatus(
            ObjectId id,
            ListingStatus status,
            String email) {

        Listing listing = ownedListing(id, email);
        visibility.requireStatusTransition(listing, status);
        Criteria lifecycle = listing.getStatus() == ListingStatus.AVAILABLE
                ? new Criteria().orOperator(Criteria.where("status").is(ListingStatus.AVAILABLE), Criteria.where("status").exists(false))
                : Criteria.where("status").is(listing.getStatus());
        Query query = Query.query(new Criteria().andOperator(
                Criteria.where("_id").is(id), Criteria.where("ownerId").is(listing.getOwnerId()),
                Criteria.where("version").is(listing.getVersion()), visibility.moderatableBySellerCriteria(), lifecycle));
        Update update = new Update().set("status", status);
        if (listing.getVersion() == null) update.set("version", 1L);
        else update.inc("version", 1L);
        Listing updated = mongoTemplate.findAndModify(query, update,
                FindAndModifyOptions.options().returnNew(true), Listing.class);
        if (updated == null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Listing changed. Refresh before trying again.");
        }
        return updated;
    }






    public ListingDetailsResponse getListingById(ObjectId id, String email) {
        Listing listing = repository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Listing not found"
                ));

        User viewer = email == null ? null : currentUser(email);
        listing = visibility.view(listing, viewer);
        User seller = listing.getOwnerId() == null
                ? null
                : userRepository.findById(listing.getOwnerId()).orElse(null);

        return ListingDetailsResponse.from(listing, seller == null ? null : seller.getName(),
                seller == null ? null : seller.getProfilePictureUrl());
    }

}
