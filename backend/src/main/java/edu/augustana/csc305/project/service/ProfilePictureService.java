package edu.augustana.csc305.project.service;

import edu.augustana.csc305.project.model.User;
import edu.augustana.csc305.project.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

@Service
public class ProfilePictureService {
    public static final String UPDATES_TOPIC = "/topic/profile-pictures";
    private static final Logger log = LoggerFactory.getLogger(ProfilePictureService.class);
    private final UserRepository users;
    private final ImageStorageService storage;
    private final SimpMessagingTemplate messaging;

    public ProfilePictureService(UserRepository users, ImageStorageService storage, SimpMessagingTemplate messaging) {
        this.users = users;
        this.storage = storage;
        this.messaging = messaging;
    }

    public String replace(String email, MultipartFile photo) {
        User owner = findOwner(email);
        String url = storage.storeListingPhoto(photo);
        updatePhoto(owner, url);
        return url;
    }

    public void useDefault(String email) {
        updatePhoto(findOwner(email), null);
    }

    private User findOwner(String email) {
        return users.findByEmail(email).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.NOT_FOUND, "Your account could not be found."));
    }

    private void updatePhoto(User owner, String url) {
        var previous = users.replaceProfilePicture(owner.getId(), url);
        if (previous.isEmpty()) {
            if (url != null) storage.discardNewUpload(url);
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Your account could not be found.");
        }
        String oldUrl = previous.get().getProfilePictureUrl();
        if (url != null || oldUrl != null) {
            try {
                messaging.convertAndSend(UPDATES_TOPIC, owner.getId().toHexString());
            } catch (RuntimeException failure) {
                log.warn("Could not broadcast profile photo update for {}", owner.getId(), failure);
            }
        }
        if (oldUrl != null) storage.discardNewUpload(oldUrl);
    }
}
