package edu.augustana.csc305.project.service;

import edu.augustana.csc305.project.dto.AdminStatisticsDtos;
import edu.augustana.csc305.project.model.Listing;
import edu.augustana.csc305.project.model.ListingStatus;
import edu.augustana.csc305.project.model.ModerationTypes;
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

    public AdminStatisticsService(MongoTemplate mongo, StaffAccess access) {
        this.mongo = mongo;
        this.access = access;
    }

    public AdminStatisticsDtos.MarketplaceStatistics getMarketplaceStatistics(Authentication authentication) {
        access.require(authentication, PermissionPolicy.Capability.VIEW_MEMBER_DIRECTORY);

        long registeredUsers = mongo.count(new Query(), User.class);
        Criteria availableAndVisible = new Criteria().andOperator(
                Criteria.where("status").is(ListingStatus.AVAILABLE),
                Criteria.where("moderationVisibility").in(
                        ModerationTypes.Visibility.VISIBLE.name(), null));
        long availableListings = mongo.count(Query.query(availableAndVisible), Listing.class);

        return new AdminStatisticsDtos.MarketplaceStatistics(registeredUsers, availableListings);
    }
}
