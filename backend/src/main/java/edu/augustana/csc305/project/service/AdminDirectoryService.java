package edu.augustana.csc305.project.service;

import edu.augustana.csc305.project.dto.AdminDirectoryDtos;
import edu.augustana.csc305.project.model.User;
import edu.augustana.csc305.project.model.UserRole;
import edu.augustana.csc305.project.model.Listing;
import edu.augustana.csc305.project.model.ListingStatus;
import edu.augustana.csc305.project.model.MessageReport;
import edu.augustana.csc305.project.model.AdminAccountAction;
import edu.augustana.csc305.project.security.PermissionPolicy;
import edu.augustana.csc305.project.security.StaffAccess;
import java.time.Instant;
import java.math.BigInteger;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.regex.Pattern;
import org.bson.types.ObjectId;
import org.springframework.data.annotation.Id;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class AdminDirectoryService {
    private final MongoTemplate mongo;
    private final StaffAccess access;

    public AdminDirectoryService(MongoTemplate mongo, StaffAccess access) {
        this.mongo = mongo;
        this.access = access;
    }

    // Mapping a projection avoids loading password hashes and tokens into directory results.
    public record DirectoryUser(@Id ObjectId id, String name, String email, Boolean emailVerified,
                                UserRole role, Instant createdAt, Instant updatedAt, Instant lastLoginAt) {
        public DirectoryUser(ObjectId id, String name, String email, Boolean emailVerified,
                             UserRole role, Instant createdAt, Instant updatedAt) {
            this(id, name, email, emailVerified, role, createdAt, updatedAt, null);
        }
    }

    public AdminDirectoryDtos.Page list(Authentication auth, String search, int page, int size) {
        access.require(auth, PermissionPolicy.Capability.VIEW_MEMBER_DIRECTORY);
        if (page < 0 || size < 1 || size > 100) {
            throw badRequest("Page must be nonnegative; size must be between 1 and 100.");
        }
        if (search != null && (search.length() > 100 || search.codePoints().anyMatch(Character::isISOControl))) {
            throw badRequest("Search must be at most 100 characters and contain no control characters.");
        }
        String term = search == null ? "" : search.trim();
        Criteria criteria = new Criteria();
        if (!term.isEmpty()) {
            Pattern literal = Pattern.compile(Pattern.quote(term), Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
            Criteria name = Criteria.where("name").regex(literal);
            Criteria email = Criteria.where("email").regex(literal);
            ObjectId id = searchId(term);
            criteria = id != null
                    ? new Criteria().orOperator(name, email, Criteria.where("_id").is(id))
                    : new Criteria().orOperator(name, email);
        }
        long total = mongo.count(Query.query(criteria), User.class);
        Instant cutoff = Instant.now().minus(30, ChronoUnit.DAYS);
        long activeCount = mongo.count(Query.query(Criteria.where("lastLoginAt").gte(cutoff)), User.class);
        Query query = Query.query(criteria).with(Sort.by(Sort.Order.asc("name"), Sort.Order.asc("_id")))
                .skip((long) page * size).limit(size);
        query.fields().include("name").include("email").include("emailVerified").include("role")
                .include("createdAt").include("updatedAt").include("lastLoginAt");
        List<AdminDirectoryDtos.Member> items = mongo.find(query, DirectoryUser.class, "users").stream()
                .map(user -> new AdminDirectoryDtos.Member(user.id().toHexString(), user.name(), maskEmail(user.email()),
                        Boolean.TRUE.equals(user.emailVerified()), user.role() == null ? UserRole.STUDENT : user.role(),
                        user.createdAt(), user.updatedAt(), user.lastLoginAt(),
                        user.lastLoginAt() != null && !user.lastLoginAt().isBefore(cutoff)))
                .toList();
        return new AdminDirectoryDtos.Page(items, total, page, size, total == 0 ? 0 : (total - 1) / size + 1, activeCount);
    }

    public AdminDirectoryDtos.UserDetails details(Authentication auth, ObjectId id) {
        User actor = access.require(auth, PermissionPolicy.Capability.VIEW_MEMBER_DIRECTORY);
        User member = mongo.findById(id, User.class);
        if (member == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Account not found.");
        Query listings = Query.query(Criteria.where("ownerId").is(id))
                .with(Sort.by(Sort.Direction.DESC, "listedOn")).limit(20);
        var summaries = mongo.find(listings, Listing.class).stream()
                .map(item -> new AdminDirectoryDtos.ListingSummary(item.getIdString(), item.getTitle(),
                        item.getPrice(), item.isSellerHidden() ? "HIDDEN" : item.getStatus().name(), item.getImageUrl()))
                .toList();
        long activeListings = mongo.count(Query.query(Criteria.where("ownerId").is(id)
                .and("status").is(ListingStatus.AVAILABLE).and("sellerHidden").ne(true)
                .and("moderationVisibility").in("VISIBLE", null)), Listing.class);
        Query reports = Query.query(Criteria.where("senderId").is(id))
                .with(Sort.by(Sort.Direction.DESC, "createdAt")).limit(20);
        reports.fields().include("status").include("reason").include("createdAt");
        var history = mongo.find(reports, MessageReport.class).stream()
                .map(report -> new AdminDirectoryDtos.ReportSummary(report.id().toHexString(), report.status(),
                        report.reason(), report.createdAt())).toList();
        Query openReportQuery = Query.query(Criteria.where("senderId").is(id).and("status").is("OPEN"))
                .with(Sort.by(Sort.Direction.DESC, "createdAt"));
        openReportQuery.fields().include("_id");
        MessageReport openReport = mongo.findOne(openReportQuery, MessageReport.class);
        var accountActions = mongo.find(Query.query(Criteria.where("accountId").is(id))
                        .with(Sort.by(Sort.Direction.DESC, "createdAt")).limit(20), AdminAccountAction.class)
                .stream().map(action -> new AdminDirectoryDtos.AccountActionSummary(action.id().toHexString(),
                        action.status(), action.reason(), action.createdAt())).toList();
        boolean suspended = member.getSuspendedUntil() != null && member.getSuspendedUntil().isAfter(Instant.now());
        String status = suspended ? "SUSPENDED" : member.isEmailVerified() ? "ACTIVE" : "UNVERIFIED";
        return new AdminDirectoryDtos.UserDetails(id.toHexString(), member.getName(), maskEmail(member.getEmail()),
                member.isEmailVerified(), member.getRole(), id.getDate().toInstant(), member.getLastLoginAt(),
                status, id.equals(actor.getId()), activeListings, summaries, history,
                openReport == null ? null : openReport.id().toHexString(), accountActions);
    }

    private static ObjectId searchId(String term) {
        if (ObjectId.isValid(term)) return new ObjectId(term);
        if (!term.matches("(?i)USR-[0-9A-Z]{1,19}")) return null;
        BigInteger value = new BigInteger(term.substring(4), 36);
        if (value.bitLength() > 96) return null;
        return new ObjectId(String.format("%024x", value));
    }

    private static String maskEmail(String email) {
        if (email == null) return null;
        int at = email.indexOf('@');
        if (at <= 0 || at != email.lastIndexOf('@') || at == email.length() - 1) return null;
        return "***" + email.substring(at);
    }

    private static ResponseStatusException badRequest(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }
}
