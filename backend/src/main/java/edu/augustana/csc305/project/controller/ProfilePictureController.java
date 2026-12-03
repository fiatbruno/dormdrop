package edu.augustana.csc305.project.controller;

import edu.augustana.csc305.project.service.ProfilePictureService;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.util.Map;

@RestController
@RequestMapping("/users/me/profile-picture")
public class ProfilePictureController {
    private final ProfilePictureService pictures;

    public ProfilePictureController(ProfilePictureService pictures) {
        this.pictures = pictures;
    }

    @PutMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<Map<String, String>> replace(
            @RequestParam("file") MultipartFile photo, Authentication authentication
    ) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(Map.of("profilePictureUrl", pictures.replace(requireEmail(authentication), photo)));
    }

    @DeleteMapping
    public ResponseEntity<Void> useDefault(Authentication authentication) {
        pictures.useDefault(requireEmail(authentication));
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }

    private String requireEmail(Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated()) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Sign in to change your photo.");
        }
        return authentication.getName();
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, String>> photoError(ResponseStatusException error) {
        return ResponseEntity.status(error.getStatusCode())
                .body(Map.of("message", error.getReason() == null ? "Unable to save the photo." : error.getReason()));
    }
}
