package edu.augustana.csc305.project.controller;

import edu.augustana.csc305.project.dto.AdminDirectoryDtos;
import edu.augustana.csc305.project.service.AdminDirectoryService;
import edu.augustana.csc305.project.service.AccountDeletionService;
import jakarta.validation.Valid;
import edu.augustana.csc305.project.service.MessageReportReviewService;
import edu.augustana.csc305.project.dto.MessageReportActionDtos;
import org.springframework.web.bind.annotation.PostMapping;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.bson.types.ObjectId;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/admin/users")
public class AdminDirectoryController {
    private final AdminDirectoryService directory;
    private final AccountDeletionService accounts;
    private final MessageReportReviewService reviews;
    public AdminDirectoryController(AdminDirectoryService directory, AccountDeletionService accounts,
                                    MessageReportReviewService reviews) {
        this.directory = directory;
        this.accounts = accounts;
        this.reviews = reviews;
    }

    @GetMapping
    public ResponseEntity<AdminDirectoryDtos.Page> list(Authentication auth,
            @RequestParam(required = false) String search,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(directory.list(auth, search, page, size));
    }

    @GetMapping("/{id}")
    public ResponseEntity<AdminDirectoryDtos.UserDetails> details(Authentication auth, @PathVariable String id) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(directory.details(auth, accountId(id)));
    }

    public record DeletionRequest(@NotBlank @Size(max = 500) String policyReason,
                                  @NotBlank @Size(max = 2000) String internalNote,
                                  @NotBlank @Pattern(regexp = "DELETE", message = "Type DELETE to confirm.") String confirmation) {}

    @DeleteMapping("/{id}")
    public ResponseEntity<?> delete(Authentication auth, @PathVariable String id,
                                    @Valid @RequestBody DeletionRequest request) {
        try {
            return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                    .body(accounts.deleteAsAdmin(auth, accountId(id), request.policyReason(), request.internalNote()));
        } catch (ResponseStatusException error) {
            return ResponseEntity.status(error.getStatusCode())
                    .body(java.util.Map.of("message", error.getReason()));
        }
    }

    @PostMapping("/{id}/warnings")
    public ResponseEntity<?> warn(Authentication auth, @PathVariable String id,
                                   @Valid @RequestBody MessageReportActionDtos.WarningRequest request) {
        return runAction(() -> reviews.warnAccount(accountId(id), request, auth));
    }

    @PostMapping("/{id}/suspensions")
    public ResponseEntity<?> suspend(Authentication auth, @PathVariable String id,
                                      @Valid @RequestBody MessageReportActionDtos.SuspensionRequest request) {
        return runAction(() -> reviews.suspendAccount(accountId(id), request, auth));
    }

    private ResponseEntity<?> runAction(Runnable action) {
        try {
            action.run();
            return ResponseEntity.noContent().build();
        } catch (ResponseStatusException error) {
            return ResponseEntity.status(error.getStatusCode())
                    .body(java.util.Map.of("message", error.getReason()));
        }
    }

    private ObjectId accountId(String id) {
        if (!ObjectId.isValid(id)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid account ID.");
        return new ObjectId(id);
    }
}
