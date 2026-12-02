package edu.augustana.csc305.project.service;

import com.mongodb.client.MongoClients;
import edu.augustana.csc305.project.model.ListingSnapshot;
import edu.augustana.csc305.project.model.ModerationCase;
import edu.augustana.csc305.project.model.Report;
import edu.augustana.csc305.project.model.User;
import edu.augustana.csc305.project.model.UserRole;
import edu.augustana.csc305.project.repository.UserRepository;
import edu.augustana.csc305.project.security.StaffAccess;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.bson.types.ObjectId;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.transaction.support.TransactionOperations;

import static edu.augustana.csc305.project.model.ModerationTypes.*;
import static edu.augustana.csc305.project.model.ListingStatus.AVAILABLE;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

@EnabledIfEnvironmentVariable(named = "DORMDROP_TEST_MONGO_URI", matches = ".+")
class StaffCaseQueueMongoTest {
    private static final Instant START = Instant.parse("2026-01-01T12:00:00Z");

    @Test
    void combinesLiteralSearchAndFiltersBeforePagingAndDisplaysTheMatchingSnapshot() {
        String database = "dormdrop_queue_test_" + UUID.randomUUID().toString().replace("-", "");
        try (var client = MongoClients.create(System.getenv("DORMDROP_TEST_MONGO_URI"))) {
            MongoTemplate mongo = new MongoTemplate(client, database);
            try {
                verifyQueue(mongo);
            } finally {
                mongo.getDb().drop();
            }
        }
    }

    private static void verifyQueue(MongoTemplate mongo) {
        var users = new UserRepository(mongo);
        var admin = new User();
        admin.setEmail("queue-admin@example.edu");
        admin.setRole(UserRole.ADMIN);
        users.storeUser(admin);
        var auth = UsernamePasswordAuthenticationToken.authenticated(admin.getEmail(), null, List.of());
        var cases = new StaffCaseService(mongo, users, new StaffAccess(users),
                TransactionOperations.withoutTransaction());

        var titleMatch = addCase(mongo, 3, CaseStatus.OPEN, Priority.HIGH, ReportCategory.SUSPECTED_SCAM,
                "Old title", "Old seller");
        var matchedReport = addReport(mongo, titleMatch, START.plusSeconds(5), ReportCategory.SUSPECTED_SCAM,
                "Campus Bike.*", "Current seller");
        var sellerMatch = addCase(mongo, 4, CaseStatus.OPEN, Priority.HIGH, ReportCategory.SUSPECTED_SCAM,
                "Desk lamp", "Bike.* Repairs");

        // Earlier decoys would occupy the first page if any filter were applied after pagination.
        addCase(mongo, 0, CaseStatus.RESOLVED, Priority.HIGH, ReportCategory.SUSPECTED_SCAM, "Bike.*", "Seller");
        addCase(mongo, 1, CaseStatus.OPEN, Priority.LOW, ReportCategory.SUSPECTED_SCAM, "Bike.*", "Seller");
        addCase(mongo, 2, CaseStatus.OPEN, Priority.HIGH, ReportCategory.OTHER, "Bike.*", "Seller");
        addCase(mongo, 2, CaseStatus.OPEN, Priority.HIGH, ReportCategory.SUSPECTED_SCAM, "Bike without punctuation", "Seller");

        var first = cases.queue(auth, CaseStatus.OPEN, Priority.HIGH, ReportCategory.SUSPECTED_SCAM,
                " bIkE.* ", "oldest", 0, 1);
        assertEquals(2, first.total());
        assertEquals(2, first.totalPages());
        assertEquals(1, first.items().size());
        assertEquals(titleMatch.id().toHexString(), first.items().get(0).caseId());
        assertEquals("Campus Bike.*", first.items().get(0).listingTitle());
        assertEquals("Current seller", first.items().get(0).sellerName());
        assertEquals(2, first.items().get(0).reportCount());

        var second = cases.queue(auth, CaseStatus.OPEN, Priority.HIGH, ReportCategory.SUSPECTED_SCAM,
                "bIkE.*", "oldest", 1, 1);
        assertEquals(2, second.total());
        assertEquals(1, second.items().size());
        assertEquals(sellerMatch.id().toHexString(), second.items().get(0).caseId());
        assertEquals("Bike.* Repairs", second.items().get(0).sellerName());
        assertTrue(cases.queue(auth, CaseStatus.OPEN, Priority.HIGH, ReportCategory.SUSPECTED_SCAM,
                "bike.*", "oldest", 2, 1).items().isEmpty());

        var byReportId = cases.queue(auth, null, null, null, matchedReport.id().toHexString(), "newest", 0, 1);
        assertEquals(1, byReportId.total());
        assertEquals(titleMatch.id().toHexString(), byReportId.items().get(0).caseId());
        assertEquals("Old title", byReportId.items().get(0).listingTitle());
    }

    private static ModerationCase addCase(MongoTemplate mongo, long seconds, CaseStatus status,
                                          Priority priority, ReportCategory category, String title, String seller) {
        var id = new ObjectId();
        var date = START.plusSeconds(seconds);
        var reportCase = mongo.insert(new ModerationCase(id, "RPT-" + id.toHexString(), new ObjectId(),
                null, status, priority, null, date, date, null));
        addReport(mongo, reportCase, date, category, title, seller);
        return reportCase;
    }

    private static Report addReport(MongoTemplate mongo, ModerationCase reportCase, Instant date,
                                    ReportCategory category, String title, String seller) {
        var snapshot = mongo.insert(new ListingSnapshot(new ObjectId(), reportCase.id(), reportCase.listingId(),
                new ObjectId(), seller, 0L, title, null, null, null, null, null, null, AVAILABLE,
                List.of(), date, List.of()));
        return mongo.insert(new Report(new ObjectId(), reportCase.id(), reportCase.listingId(), new ObjectId(),
                snapshot.id(), category, null, UUID.randomUUID().toString(), date));
    }
}
