package edu.augustana.csc305.project.controller;

import edu.augustana.csc305.project.model.Listing;
import edu.augustana.csc305.project.repository.ListingRepository;
import edu.augustana.csc305.project.repository.UserRepository;
import edu.augustana.csc305.project.service.ImageStorageService;
import edu.augustana.csc305.project.service.ListingVisibilityPolicy;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.web.server.ResponseStatusException;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ProfilePictureDeliveryTest {
    @TempDir Path uploads;
    private static final String FILENAME = "ca0756dd-cce6-4cf4-a133-bcc96fc54d81.png";
    private static final String URL = "/api/v1/images/" + FILENAME;

    @Test
    void onlyServesLinkedPhotosAndKeepsHiddenListingsProtected() throws Exception {
        var listings = mock(ListingRepository.class);
        var users = mock(UserRepository.class);
        var controller = new ImageController(new ImageStorageService(uploads.toString(), "/api/v1"),
                listings, users, new ListingVisibilityPolicy());
        Files.write(uploads.resolve(FILENAME), new byte[] {1});
        var viewer = UsernamePasswordAuthenticationToken.authenticated("viewer@augustana.edu", null, List.of());
        when(listings.findAllByPhotoUrl(URL)).thenReturn(List.of());
        when(users.hasProfilePicture(URL)).thenReturn(true);

        assertEquals(HttpStatus.NOT_FOUND, assertThrows(ResponseStatusException.class,
                () -> controller.getImage(FILENAME, null)).getStatusCode());
        var image = controller.getImage(FILENAME, viewer);
        assertEquals(MediaType.IMAGE_PNG, image.getHeaders().getContentType());
        assertEquals("no-store", image.getHeaders().getCacheControl());
        assertEquals("nosniff", image.getHeaders().getFirst("X-Content-Type-Options"));

        when(users.hasProfilePicture(URL)).thenReturn(false);
        assertEquals(HttpStatus.NOT_FOUND, assertThrows(ResponseStatusException.class,
                () -> controller.getImage(FILENAME, viewer)).getStatusCode());

        var hidden = new Listing();
        hidden.setSellerHidden(true);
        when(listings.findAllByPhotoUrl(URL)).thenReturn(List.of(hidden));
        assertEquals(HttpStatus.NOT_FOUND, assertThrows(ResponseStatusException.class,
                () -> controller.getImage(FILENAME, viewer)).getStatusCode());
    }
}
