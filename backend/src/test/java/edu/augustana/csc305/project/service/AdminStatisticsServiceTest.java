package edu.augustana.csc305.project.service;

import edu.augustana.csc305.project.controller.AdminStatisticsController;
import edu.augustana.csc305.project.model.CompletedTransaction;
import edu.augustana.csc305.project.model.Listing;
import edu.augustana.csc305.project.model.ListingStatus;
import edu.augustana.csc305.project.model.User;
import edu.augustana.csc305.project.model.UserRole;
import edu.augustana.csc305.project.repository.UserRepository;
import edu.augustana.csc305.project.security.StaffAccess;
import org.bson.Document;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class AdminStatisticsServiceTest {
    private final MongoTemplate mongo = mock(MongoTemplate.class);
    private final UserRepository users = mock(UserRepository.class);
    private final Authentication authentication = mock(Authentication.class);
    private final User user = new User();
    private AdminStatisticsService service;

    @BeforeEach
    void setUp() {
        user.setRole(UserRole.ADMIN);
        when(authentication.isAuthenticated()).thenReturn(true);
        when(authentication.getName()).thenReturn("admin@example.com");
        when(users.findByEmail("admin@example.com")).thenReturn(Optional.of(user));
        service = new AdminStatisticsService(mongo, new StaffAccess(users), new ListingVisibilityPolicy());
    }

    @Test
    void returnsAllThreeCountsIncludingZeroAndFiltersAvailableListings() {
        when(mongo.count(any(Query.class), eq(User.class))).thenReturn(10L);
        when(mongo.count(any(Query.class), eq(Listing.class))).thenReturn(4L);
        when(mongo.count(any(Query.class), eq(CompletedTransaction.class))).thenReturn(0L);

        var response = new AdminStatisticsController(service).get(authentication);
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(10, response.getBody().totalRegisteredUsers());
        assertEquals(4, response.getBody().availableListings());
        assertEquals(0, response.getBody().completedTransactions());

        ArgumentCaptor<Query> listings = ArgumentCaptor.forClass(Query.class);
        verify(mongo).count(listings.capture(), eq(Listing.class));
        Document filter = listings.getValue().getQueryObject();
        List<?> conditions = filter.getList("$and", Document.class);
        Document status = (Document) conditions.get(0);
        List<?> alternatives = status.getList("$or", Document.class);
        assertTrue(alternatives.contains(new Document("status", ListingStatus.AVAILABLE)));
        assertTrue(alternatives.contains(new Document("status", new Document("$exists", false))));
        Document visible = (Document) conditions.get(1);
        assertEquals(List.of("VISIBLE"), ((List<?>) visible.get("moderationVisibility", Document.class)
                .get("$in")).stream().filter(java.util.Objects::nonNull).toList());
        assertTrue(((List<?>) visible.get("moderationVisibility", Document.class).get("$in")).contains(null));
        assertEquals(new Document("$ne", true), visible.get("sellerHidden"));
        ArgumentCaptor<Query> completions = ArgumentCaptor.forClass(Query.class);
        verify(mongo).count(completions.capture(), eq(CompletedTransaction.class));
        assertTrue(completions.getValue().getQueryObject().isEmpty());
    }

    @Test
    void returnsBuyerConfirmedTransactionCount() {
        when(mongo.count(any(Query.class), eq(CompletedTransaction.class))).thenReturn(7L);
        assertEquals(7, service.getMarketplaceStatistics(authentication).completedTransactions());
    }

    @Test
    void countsOnlyEmailVerifiedMembers() {
        service.getMarketplaceStatistics(authentication);
        ArgumentCaptor<Query> queries = ArgumentCaptor.forClass(Query.class);
        verify(mongo, times(2)).count(queries.capture(), eq(User.class));
        assertTrue(queries.getAllValues().get(0).getQueryObject().isEmpty());
        assertEquals(new Document("emailVerified", true), queries.getAllValues().get(1).getQueryObject());
    }

    @Test
    void endpointSerializesAllCountsForAdmin() throws Exception {
        when(mongo.count(any(Query.class), eq(User.class))).thenReturn(3L);
        when(mongo.count(any(Query.class), eq(Listing.class))).thenReturn(2L);
        when(mongo.count(any(Query.class), eq(CompletedTransaction.class))).thenReturn(1L);
        MockMvc mvc = MockMvcBuilders.standaloneSetup(new AdminStatisticsController(service)).build();
        mvc.perform(get("/admin/statistics").principal(authentication))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.totalRegisteredUsers").value(3))
                .andExpect(jsonPath("$.availableListings").value(2))
                .andExpect(jsonPath("$.completedTransactions").value(1));
    }

    @Test
    void deniesNonAdminBeforeCounting() {
        user.setRole(UserRole.STUDENT);
        var error = assertThrows(ResponseStatusException.class,
                () -> service.getMarketplaceStatistics(authentication));
        assertEquals(HttpStatus.FORBIDDEN, error.getStatusCode());
        verifyNoInteractions(mongo);
    }

    @Test
    void deniesUnauthenticatedRequestsBeforeCounting() {
        var error = assertThrows(ResponseStatusException.class, () -> service.getMarketplaceStatistics(null));
        assertEquals(HttpStatus.UNAUTHORIZED, error.getStatusCode());
        verifyNoInteractions(mongo);
    }
}
