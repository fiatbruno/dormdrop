
package edu.augustana.csc305.project.model;

import org.bson.types.ObjectId;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;
import java.time.Instant;

@Document(collection = "users")
public class User {

    @Id
    private ObjectId id;

    private String name;

    @Indexed(name = "email_1", unique = true)
    private String email;

    private String passwordHash;

    private UserRole role = UserRole.STUDENT;

    private long roleVersion;

    // Email verification
    private boolean emailVerified;
    private String verificationToken;
    private long verificationTokenExpiration;

    // Password reset
    private String passwordResetToken;
    private long passwordResetTokenExpiration;

    // Profile and settings
    private String aboutYou;
    private String profilePictureUrl;
    private Instant lastActiveAt;
    private Instant lastLoginAt;
    private Instant suspendedUntil;
    private ObjectId suspensionReportId;

    // Default constructor required by MongoDB
    public User() {
    }

    // Constructor for registering a new user
    public User(
            ObjectId id,
            String name,
            String email,
            String passwordHash
    ) {
        this.id = id;
        this.name = name;
        this.email = email;
        this.passwordHash = passwordHash;

        this.emailVerified = false;
        this.verificationToken = null;
        this.verificationTokenExpiration = 0;

        this.passwordResetToken = null;
        this.passwordResetTokenExpiration = 0;

        this.aboutYou = "";
    }

    // ID
    public ObjectId getId() {
        return id;
    }

    public void setId(ObjectId id) {
        this.id = id;
    }

    // Name
    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    // Email
    public String getEmail() {
        return email;
    }

    public void setEmail(String email) {
        this.email = email;
    }

    public UserRole getRole() {
        return role == null ? UserRole.STUDENT : role;
    }

    public void setRole(UserRole role) {
        this.role = role;
    }

    public long getRoleVersion() { return roleVersion; }

    public void setRoleVersion(long roleVersion) { this.roleVersion = roleVersion; }

    // Password hash
    public String getPasswordHash() {
        return passwordHash;
    }

    public void setPasswordHash(String passwordHash) {
        this.passwordHash = passwordHash;
    }

    // Email verification status
    public boolean isEmailVerified() {
        return emailVerified;
    }

    public void setEmailVerified(boolean emailVerified) {
        this.emailVerified = emailVerified;
    }

    // Email verification token
    public String getVerificationToken() {
        return verificationToken;
    }

    public void setVerificationToken(String verificationToken) {
        this.verificationToken = verificationToken;
    }

    // Email verification token expiration
    public long getVerificationTokenExpiration() {
        return verificationTokenExpiration;
    }

    public void setVerificationTokenExpiration(long expiration) {
        this.verificationTokenExpiration = expiration;
    }

    // Password reset token
    public String getPasswordResetToken() {
        return passwordResetToken;
    }

    public void setPasswordResetToken(String passwordResetToken) {
        this.passwordResetToken = passwordResetToken;
    }

    // Password reset token expiration
    public long getPasswordResetTokenExpiration() {
        return passwordResetTokenExpiration;
    }

    public void setPasswordResetTokenExpiration(long expiration) {
        this.passwordResetTokenExpiration = expiration;
    }

    // About You (Profile and Settings)
    public String getAboutYou() {
        return aboutYou;
    }

    public void setAboutYou(String aboutYou) {
        this.aboutYou = aboutYou;
    }

    @com.fasterxml.jackson.annotation.JsonIgnore
    public String getProfilePictureUrl() { return profilePictureUrl; }

    public void setProfilePictureUrl(String profilePictureUrl) { this.profilePictureUrl = profilePictureUrl; }

    @com.fasterxml.jackson.annotation.JsonIgnore
    public Instant getLastActiveAt() { return lastActiveAt; }

    public void setLastActiveAt(Instant lastActiveAt) { this.lastActiveAt = lastActiveAt; }

    @com.fasterxml.jackson.annotation.JsonIgnore
    public Instant getLastLoginAt() { return lastLoginAt; }

    public void setLastLoginAt(Instant lastLoginAt) { this.lastLoginAt = lastLoginAt; }

    @com.fasterxml.jackson.annotation.JsonIgnore
    public Instant getSuspendedUntil() { return suspendedUntil; }

    public void setSuspendedUntil(Instant suspendedUntil) { this.suspendedUntil = suspendedUntil; }

    public boolean isSuspendedAt(Instant now) {
        return suspendedUntil != null && now.isBefore(suspendedUntil);
    }

    @com.fasterxml.jackson.annotation.JsonIgnore
    public ObjectId getSuspensionReportId() { return suspensionReportId; }

    public void setSuspensionReportId(ObjectId suspensionReportId) { this.suspensionReportId = suspensionReportId; }
}
