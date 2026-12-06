package edu.augustana.csc305.project.service;

import edu.augustana.csc305.project.model.User;
import edu.augustana.csc305.project.repository.UserRepository;
import org.bson.types.ObjectId;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.http.HttpStatus;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.server.ResponseStatusException;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class ProfilePictureServiceTest {
    @TempDir Path uploads;
    private final UserRepository users = mock(UserRepository.class);
    private final SimpMessagingTemplate messaging = mock(SimpMessagingTemplate.class);
    private final User owner = new User(new ObjectId(), "Member", "member@augustana.edu", "test");
    private ImageStorageService storage;
    private ProfilePictureService pictures;
    private byte[] png;

    @BeforeEach
    void setUp() throws IOException {
        storage = new ImageStorageService(uploads.toString(), "/api/v1");
        pictures = new ProfilePictureService(users, storage, messaging);
        var bytes = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(12, 12, BufferedImage.TYPE_INT_RGB), "png", bytes);
        png = bytes.toByteArray();
        when(users.findByEmail(owner.getEmail())).thenReturn(Optional.of(owner));
    }

    @Test
    void storesTheNewImageForTheCurrentAccountAndClearsThePreviousImage() {
        String old = storage.storeListingPhoto(photo("image/png", png));
        owner.setProfilePictureUrl(old);
        when(users.replaceProfilePicture(eq(owner.getId()), anyString())).thenReturn(Optional.of(owner));

        String next = pictures.replace(owner.getEmail(), photo("image/png", png));
        var order = inOrder(users, messaging);
        order.verify(users).replaceProfilePicture(owner.getId(), next);
        order.verify(messaging).convertAndSend(ProfilePictureService.UPDATES_TOPIC, owner.getId().toHexString());
        assertNotEquals(old, next);
        assertTrue(Files.isRegularFile(uploads.resolve(filename(next))));
        assertFalse(Files.exists(uploads.resolve(filename(old))));
    }

    @Test
    void restoresTheDefaultAndDeletesThePreviousUpload() {
        String old = storage.storeListingPhoto(photo("image/png", png));
        owner.setProfilePictureUrl(old);
        when(users.replaceProfilePicture(owner.getId(), null)).thenReturn(Optional.of(owner));

        pictures.useDefault(owner.getEmail());

        var order = inOrder(users, messaging);
        order.verify(users).replaceProfilePicture(owner.getId(), null);
        order.verify(messaging).convertAndSend(ProfilePictureService.UPDATES_TOPIC, owner.getId().toHexString());
        assertFalse(Files.exists(uploads.resolve(filename(old))));
    }

    @Test
    void rejectsNonImagesAndFilesAboveFiveMegabytesBeforeUpdatingTheAccount() throws IOException {
        for (var invalid : new MockMultipartFile[] {
                photo("image/gif", png),
                photo("image/png", "not a photo".getBytes(java.nio.charset.StandardCharsets.UTF_8)),
                photo("image/png", Arrays.copyOf(png, 5 * 1024 * 1024 + 1)),
        }) {
            assertEquals(HttpStatus.BAD_REQUEST, assertThrows(ResponseStatusException.class,
                    () -> pictures.replace(owner.getEmail(), invalid)).getStatusCode());
        }
        verify(users, never()).replaceProfilePicture(any(), any());
        verifyNoInteractions(messaging);
        try (var files = Files.list(uploads)) {
            assertEquals(0, files.count());
        }
    }

    @Test
    void discardsAnUploadIfTheAccountDisappearedBeforeItCouldBeLinked() throws IOException {
        when(users.replaceProfilePicture(eq(owner.getId()), anyString())).thenReturn(Optional.empty());
        assertEquals(HttpStatus.NOT_FOUND, assertThrows(ResponseStatusException.class,
                () -> pictures.replace(owner.getEmail(), photo("image/png", png))).getStatusCode());
        verifyNoInteractions(messaging);
        try (var files = Files.list(uploads)) {
            assertEquals(0, files.count());
        }
    }

    private static MockMultipartFile photo(String type, byte[] contents) {
        return new MockMultipartFile("file", "photo.png", type, contents);
    }

    private static String filename(String url) {
        return url.substring(url.lastIndexOf('/') + 1);
    }
}
