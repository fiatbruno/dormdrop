package edu.augustana.csc305.project.service;

import edu.augustana.csc305.project.dto.AdminStatisticsDtos;
import edu.augustana.csc305.project.model.CompletedTransaction;
import edu.augustana.csc305.project.model.Listing;
import edu.augustana.csc305.project.model.ListingStatus;
import edu.augustana.csc305.project.model.User;
import edu.augustana.csc305.project.security.PermissionPolicy;
import edu.augustana.csc305.project.security.StaffAccess;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;

@Service
public class AdminStatisticsService {
    private final MongoTemplate mongo;
    private final StaffAccess access;
    private final ListingVisibilityPolicy visibility;

    public AdminStatisticsService(MongoTemplate mongo, StaffAccess access, ListingVisibilityPolicy visibility) {
        this.mongo = mongo;
        this.access = access;
        this.visibility = visibility;
    }

    public AdminStatisticsDtos.MarketplaceStatistics getMarketplaceStatistics(Authentication authentication) {
        access.require(authentication, PermissionPolicy.Capability.VIEW_MEMBER_DIRECTORY);

        long registeredUsers = mongo.count(new Query(), User.class);
        Criteria availableAndVisible = new Criteria().andOperator(
                new Criteria().orOperator(Criteria.where("status").is(ListingStatus.AVAILABLE),
                        Criteria.where("status").exists(false)),
                visibility.visibleCriteria());
        long availableListings = mongo.count(Query.query(availableAndVisible), Listing.class);
        long completedTransactions = mongo.count(new Query(), CompletedTransaction.class);

        long verifiedMembers = mongo.count(Query.query(Criteria.where("emailVerified").is(true)), User.class);
        return new AdminStatisticsDtos.MarketplaceStatistics(registeredUsers, availableListings, completedTransactions, verifiedMembers);
    }
}
