package edu.augustana.csc305.project.dto;

import edu.augustana.csc305.project.model.UserRole;
import java.time.Instant;
import java.math.BigDecimal;
import java.math.BigInteger;
import java.util.Locale;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;

/** Only the fields administrators need to view the member directory. */
public final class AdminDirectoryDtos {
    private AdminDirectoryDtos() { }

    public record Member(String id, String name, String maskedEmail, boolean emailVerified,
                         UserRole role, Instant createdAt, Instant updatedAt, Instant lastLoginAt, boolean active) {
        @JsonProperty("userCode")
        public String userCode() { return codeFor(id); }
    }
    public record Page(List<Member> items, long total, int page, int size, long totalPages, long activeCount) { }
    public record ListingSummary(String id, String title, BigDecimal price, String status, String imageUrl) { }
    public record ReportSummary(String id, String status, String reason, Instant createdAt) { }
    public record AccountActionSummary(String id, String status, String reason, Instant createdAt) { }
    public record UserDetails(String id, String name, String maskedEmail, boolean emailVerified,
                              UserRole role, Instant joinedAt, Instant lastActiveAt, String status,
                              boolean currentAccount, long activeListings,
                              List<ListingSummary> listings, List<ReportSummary> reports, String openReportId,
                              List<AccountActionSummary> accountActions) {
        @JsonProperty("userCode")
        public String userCode() { return codeFor(id); }
    }

    public static String codeFor(String id) {
        return "USR-" + new BigInteger(id, 16).toString(36).toUpperCase(Locale.ROOT);
    }
}
