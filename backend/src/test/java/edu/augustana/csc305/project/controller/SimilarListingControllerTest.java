package edu.augustana.csc305.project.controller;

import edu.augustana.csc305.project.dto.SimilarListingResponse;
import edu.augustana.csc305.project.service.ListingService;
import org.bson.types.ObjectId;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.math.BigDecimal;
import java.util.List;

import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class SimilarListingControllerTest {
    private static final String EMAIL = "reader@augustana.edu";
    private final UsernamePasswordAuthenticationToken reader =
            UsernamePasswordAuthenticationToken.authenticated(EMAIL, null, List.of());
    private final ListingService service = mock(ListingService.class);
    private final MockMvc mvc = MockMvcBuilders.standaloneSetup(new ListingController(service)).build();

    @Test
    void returnsCardDataAndAnEmptyArrayForNoMatches() throws Exception {
        ObjectId source = new ObjectId();
        var card = new SimilarListingResponse("campus-item", "Lamp", "Dorm essentials",
                BigDecimal.TEN, "For sale", "/api/v1/images/photo.jpg");
        when(service.getSimilarListings(source, EMAIL)).thenReturn(List.of(card), List.of());

        mvc.perform(get("/home/{id}/similar", source.toHexString()).principal(reader))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value("campus-item"))
                .andExpect(jsonPath("$[0].title").value("Lamp"))
                .andExpect(jsonPath("$[0].imageUrl").value("/api/v1/images/photo.jpg"))
                .andExpect(jsonPath("$[0].ownerId").doesNotExist());
        mvc.perform(get("/home/{id}/similar", source.toHexString()).principal(reader))
                .andExpect(status().isOk()).andExpect(content().json("[]"));
    }

    @Test
    void rejectsMalformedListingIdsBeforeQueryingTheService() throws Exception {
        mvc.perform(get("/home/{id}/similar", "invalid").principal(reader))
                .andExpect(status().isBadRequest());
        verifyNoInteractions(service);
    }
}
