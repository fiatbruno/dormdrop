package edu.augustana.csc305.project.controller;

import edu.augustana.csc305.project.model.User;
import edu.augustana.csc305.project.repository.UserRepository;
import edu.augustana.csc305.project.service.AccountDeletionService;
import edu.augustana.csc305.project.service.ProfilePictureService;
import org.bson.types.ObjectId;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.List;
import java.util.Optional;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class ProfilePictureControllerTest {
    private static final String EMAIL = "member@augustana.edu";
    private static final String URL = "/api/v1/images/member-photo.png";
    private final UserRepository users = mock(UserRepository.class);
    private final ProfilePictureService pictures = mock(ProfilePictureService.class);
    private final MockMvc mvc = MockMvcBuilders.standaloneSetup(
            new UserController(users, mock(AccountDeletionService.class)),
            new ProfilePictureController(pictures)).build();
    private final Authentication owner = UsernamePasswordAuthenticationToken.authenticated(EMAIL, null, List.of());
    private final MockMultipartFile file = new MockMultipartFile("file", "photo.png", "image/png", new byte[] {1});

    @Test
    void multipartUploadUsesTheSignedInAccountAndRejectsAnonymousRequests() throws Exception {
        when(pictures.replace(eq(EMAIL), any())).thenReturn(URL);
        mvc.perform(multipart(HttpMethod.PUT, "/users/me/profile-picture").file(file)
                        .param("userId", new ObjectId().toHexString()).principal(owner))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.profilePictureUrl").value(URL));
        mvc.perform(multipart(HttpMethod.PUT, "/users/me/profile-picture").file(file))
                .andExpect(status().isUnauthorized());
        verify(pictures).replace(eq(EMAIL), any());
        verifyNoMoreInteractions(pictures);
    }

    @Test
    void restoresTheDefaultOnlyForTheSignedInAccount() throws Exception {
        mvc.perform(delete("/users/me/profile-picture").principal(owner))
                .andExpect(status().isNoContent());
        mvc.perform(delete("/users/me/profile-picture"))
                .andExpect(status().isUnauthorized());
        verify(pictures).useDefault(EMAIL);
        verifyNoMoreInteractions(pictures);
    }

    @Test
    void readsThePictureAndReturnsTheSavedAboutYouAndCurrentPictureAfterEditing() throws Exception {
        User user = new User(new ObjectId(), "Member", EMAIL, "test");
        user.setProfilePictureUrl(URL);
        user.setAboutYou("I sell campus finds.");
        when(users.findByEmail(EMAIL)).thenReturn(Optional.of(user));
        when(users.updateUserProfile(user.getId(), "Member", "New bio")).thenAnswer(call -> {
            user.setAboutYou(call.getArgument(2));
            return Optional.of(user);
        });

        mvc.perform(get("/users/me").principal(owner))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.aboutYou").value("I sell campus finds."))
                .andExpect(jsonPath("$.profilePictureUrl").value(URL));
        mvc.perform(put("/users/me").principal(owner).contentType("application/json")
                        .content("""
                                {"name":"Member","aboutYou":" New bio "}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.aboutYou").value("New bio"))
                .andExpect(jsonPath("$.profilePictureUrl").value(URL));
    }
}
