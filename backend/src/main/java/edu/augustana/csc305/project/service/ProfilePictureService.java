package edu.augustana.csc305.project.service;

import edu.augustana.csc305.project.model.User;
import edu.augustana.csc305.project.repository.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

@Service
public class ProfilePictureService {
    private final UserRepository users;
    private final ImageStorageService storage;

    public ProfilePictureService(UserRepository users, ImageStorageService storage) {
        this.users = users;
        this.storage = storage;
    }

    public String replace(String email, MultipartFile photo) {
        User owner = users.findByEmail(email).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.NOT_FOUND, "Your account could not be found."));
        String url = storage.storeListingPhoto(photo);
        var previous = users.replaceProfilePicture(owner.getId(), url);
        if (previous.isEmpty()) {
            storage.discardNewUpload(url);
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Your account could not be found.");
        }
        String oldUrl = previous.get().getProfilePictureUrl();
        if (oldUrl != null) storage.discardNewUpload(oldUrl);
        return url;
    }
}
