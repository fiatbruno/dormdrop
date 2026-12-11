package edu.augustana.csc305.project.controller;

import edu.augustana.csc305.project.dto.ListingDetailsResponse;
import edu.augustana.csc305.project.model.Listing;
import edu.augustana.csc305.project.model.User;
import edu.augustana.csc305.project.repository.ListingRepository;
import edu.augustana.csc305.project.repository.UserRepository;
import edu.augustana.csc305.project.service.ImageStorageService;
import edu.augustana.csc305.project.service.ListingVisibilityPolicy;
import org.bson.types.ObjectId;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ImageDescriptionTest {
    private final Listing listing = new Listing();
    private final ListingRepository listings = mock(ListingRepository.class);
    private final ImageStorageService storage = mock(ImageStorageService.class);
    private final UserRepository users = mock(UserRepository.class);
    private final ImageController controller = new ImageController(
            storage, listings, users, mock(ListingVisibilityPolicy.class));
    private final UsernamePasswordAuthenticationToken owner =
            UsernamePasswordAuthenticationToken.authenticated("seller@augustana.edu", null, List.of());

    ImageDescriptionTest() {
        User seller = new User();
        seller.setId(new ObjectId());
        listing.setId(new ObjectId());
        listing.setOwnerId(seller.getId());
        listing.setPhotos(List.of("/first.png", "/second.png"), List.of("Front", "Back"));
        when(users.findByEmail(owner.getName())).thenReturn(Optional.of(seller));
        when(listings.findById(listing.getId())).thenReturn(Optional.of(listing));
    }

    @Test
    void savesDescriptionsInRetainedThenUploadedOrder() {
        var file = new MockMultipartFile("files", "private.png", "image/png", new byte[]{1});
        when(storage.storeListingPhoto(file)).thenReturn("/new.png");
        controller.savePhotos(listing.getIdString(), "[\"/second.png\"]",
                "[\"Back view\",\" Scratch on the leg \"]", List.of(file), owner);
        var details = ListingDetailsResponse.from(listing, "Seller", null);
        assertEquals(List.of("/second.png", "/new.png"), details.imageUrls());
        assertEquals(List.of("Back view", "Scratch on the leg"), details.imageDescriptions());
        verify(listings).save(listing);
    }

    @Test
    void preservesRetainedDescriptionsForOlderClients() {
        controller.savePhotos(listing.getIdString(), "[\"/second.png\"]", null, null, owner);
        assertEquals(List.of("Back"), listing.getImageDescriptions());
        listing.setImageUrl("/replacement.png");
        assertEquals(List.of(""), listing.getImageDescriptions());
    }

    @Test
    void rejectsMismatchedDescriptionsBeforeSaving() {
        assertThrows(ResponseStatusException.class, () -> controller.savePhotos(
                listing.getIdString(), "[\"/first.png\"]", "[]", null, owner));
        verify(listings, never()).save(any());
        verifyNoInteractions(storage);
    }
}
