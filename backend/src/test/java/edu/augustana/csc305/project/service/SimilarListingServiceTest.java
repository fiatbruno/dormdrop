package edu.augustana.csc305.project.service;

import edu.augustana.csc305.project.model.Listing;
import edu.augustana.csc305.project.model.ListingStatus;
import edu.augustana.csc305.project.model.ModerationTypes.Visibility;
import edu.augustana.csc305.project.model.User;
import edu.augustana.csc305.project.repository.ListingRepository;
import edu.augustana.csc305.project.repository.UserRepository;
import org.bson.Document;
import org.bson.types.ObjectId;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class SimilarListingServiceTest {
    private static final String EMAIL = "reader@augustana.edu";
    private final ListingRepository listings = mock(ListingRepository.class);
    private final UserRepository users = mock(UserRepository.class);
    private final MongoTemplate mongo = mock(MongoTemplate.class);
    private final ListingService service = new ListingService(listings, users, mongo, new ListingVisibilityPolicy());
    private final User reader = new User(new ObjectId(), "Reader", EMAIL, "test");
    private final ObjectId id = new ObjectId();
    private final Listing source = new Listing();

    @BeforeEach
    void setUp() {
        source.setId(id);
        source.setCategory("Audio + Video");
        when(listings.findById(id)).thenReturn(Optional.of(source));
        when(users.findByEmail(EMAIL)).thenReturn(Optional.of(reader));
    }

    @Test
    void appliesMarketplaceVisibilityAndAvailabilityBeforeLimitingResults() {
        Listing candidate = new Listing();
        candidate.setId(new ObjectId());
        candidate.setTitle("Campus speaker");
        candidate.setPrice(BigDecimal.TEN);
        when(mongo.find(any(Query.class), eq(Listing.class))).thenReturn(List.of(candidate));

        var result = service.getSimilarListings(id, EMAIL);
        assertEquals(candidate.getIdString(), result.get(0).id());
        assertEquals("Campus speaker", result.get(0).title());

        var captured = ArgumentCaptor.forClass(Query.class);
        verify(mongo).find(captured.capture(), eq(Listing.class));
        var query = captured.getValue();
        var filters = query.getQueryObject().getList("$and", Document.class);
        assertEquals(id, filters.get(0).get("_id", Document.class).get("$ne"));
        Pattern category = filters.get(1).get("category", Pattern.class);
        assertTrue(category.matcher("audio + video").matches());
        assertFalse(category.matcher("audio video").matches());
        assertEquals(List.of(new Document("status", ListingStatus.AVAILABLE),
                new Document("status", new Document("$exists", false))), filters.get(2).get("$or"));
        assertEquals(new ListingVisibilityPolicy().visibleCriteria().getCriteriaObject(), filters.get(3));
        assertEquals(new Document("listedOn", -1).append("_id", -1), query.getSortObject());
        assertEquals(3, query.getLimit());
    }

    @Test
    void returnsAnEmptyListForAnUncategorizedListingOrNoMatches() {
        when(mongo.find(any(Query.class), eq(Listing.class))).thenReturn(List.of());
        assertTrue(service.getSimilarListings(id, EMAIL).isEmpty());
        source.setCategory(" ");
        assertTrue(service.getSimilarListings(id, EMAIL).isEmpty());
        verify(mongo, times(1)).find(any(Query.class), eq(Listing.class));
    }

    @Test
    void doesNotRevealRelatedListingsForHiddenOrMissingSources() {
        source.setSellerHidden(true);
        assertStatus(HttpStatus.NOT_FOUND);
        source.setSellerHidden(false);
        source.setModerationVisibility(Visibility.HIDDEN);
        assertStatus(HttpStatus.NOT_FOUND);
        when(listings.findById(id)).thenReturn(Optional.empty());
        assertStatus(HttpStatus.NOT_FOUND);
        verifyNoInteractions(mongo);
    }

    @Test
    void deniesMarketplaceAccessDuringSuspension() {
        reader.setSuspendedUntil(Instant.now().plusSeconds(60));
        assertStatus(HttpStatus.FORBIDDEN);
        verifyNoInteractions(mongo, listings);
    }

    private void assertStatus(HttpStatus status) {
        assertEquals(status, assertThrows(ResponseStatusException.class,
                () -> service.getSimilarListings(id, EMAIL)).getStatusCode());
    }
}
