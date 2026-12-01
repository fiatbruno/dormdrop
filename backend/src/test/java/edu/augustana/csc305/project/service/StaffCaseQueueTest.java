package edu.augustana.csc305.project.service;

import edu.augustana.csc305.project.model.ModerationCase;
import edu.augustana.csc305.project.model.ModerationTypes.*;
import edu.augustana.csc305.project.model.Report;
import edu.augustana.csc305.project.model.User;
import edu.augustana.csc305.project.model.UserRole;
import edu.augustana.csc305.project.repository.UserRepository;
import edu.augustana.csc305.project.security.StaffAccess;
import org.bson.Document;
import org.bson.types.ObjectId;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.support.TransactionOperations;
import org.springframework.web.server.ResponseStatusException;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class StaffCaseQueueTest {
    private final MongoTemplate mongo = mock(MongoTemplate.class);
    private final UserRepository users = mock(UserRepository.class);
    private final Authentication authentication = mock(Authentication.class);
    private final StaffCaseService service = new StaffCaseService(mongo, users, new StaffAccess(users),
            TransactionOperations.withoutTransaction());

    private void authenticate(UserRole role) {
        User user = new User();
        user.setRole(role);
        when(authentication.isAuthenticated()).thenReturn(true);
        when(authentication.getName()).thenReturn("staff@example.com");
        when(users.findByEmail("staff@example.com")).thenReturn(Optional.of(user));
    }

    @Test
    void filtersBeforeCountingAndPaginationAndUsesRequestedSort() {
        authenticate(UserRole.ADMIN);
        service.queue(authentication, CaseStatus.OPEN, Priority.HIGH, ReportCategory.SUSPECTED_SCAM,
                "bike.*", "oldest", 2, 5);
        ArgumentCaptor<Query> count = ArgumentCaptor.forClass(Query.class);
        verify(mongo).count(count.capture(), eq(ModerationCase.class));
        var filters = count.getValue().getQueryObject().getList("$and", Document.class);
        assertTrue(filters.contains(new Document("status", CaseStatus.OPEN)));
        assertTrue(filters.contains(new Document("priority", Priority.HIGH)));
        var search = filters.get(3).getList("$or", Document.class);
        var expression = (java.util.regex.Pattern) search.get(0).get("referenceNumber");
        assertTrue(expression.matcher("A bike.* listing").find());
        assertFalse(expression.matcher("A bicycle listing").find());
        ArgumentCaptor<Query> page = ArgumentCaptor.forClass(Query.class);
        verify(mongo).find(page.capture(), eq(ModerationCase.class));
        assertEquals(count.getValue().getQueryObject(), page.getValue().getQueryObject());
        assertEquals(10, page.getValue().getSkip());
        assertEquals(5, page.getValue().getLimit());
        assertEquals(new Document("createdAt", 1).append("_id", 1), page.getValue().getSortObject());
        ArgumentCaptor<Query> reportQueries = ArgumentCaptor.forClass(Query.class);
        verify(mongo, times(2)).find(reportQueries.capture(), eq(Report.class));
        assertEquals(ReportCategory.SUSPECTED_SCAM, reportQueries.getAllValues().get(0).getQueryObject().get("category"));
        assertTrue(reportQueries.getAllValues().get(1).getQueryObject().containsKey("snapshotId"));
    }

    @Test
    void deniesUnauthorizedAndRejectsInvalidInputs() {
        authenticate(UserRole.STUDENT);
        assertThrows(ResponseStatusException.class, () -> service.queue(authentication, null, null, null, null, "newest", 0, 20));
        verifyNoInteractions(mongo);
        authenticate(UserRole.ADMIN);
        assertThrows(ResponseStatusException.class, () -> service.queue(authentication, null, null, null, null, "invalid", 0, 20));
        assertThrows(ResponseStatusException.class, () -> service.queue(authentication, null, null, null, "a".repeat(201), "newest", 0, 20));
        verifyNoInteractions(mongo);
    }

    @Test
    void searchesAnExactReportId() {
        authenticate(UserRole.ADMIN);
        ObjectId id = new ObjectId();
        service.queue(authentication, null, null, null, id.toHexString(), "newest", 0, 20);
        ArgumentCaptor<Query> reports = ArgumentCaptor.forClass(Query.class);
        verify(mongo, times(2)).find(reports.capture(), eq(Report.class));
        assertEquals(id, reports.getAllValues().get(1).getQueryObject().get("_id"));
    }
}
