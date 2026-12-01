package edu.augustana.csc305.project.service;

import edu.augustana.csc305.project.model.*;
import edu.augustana.csc305.project.security.WebSocketSessions;
import edu.augustana.csc305.project.security.StaffAccess;
import edu.augustana.csc305.project.security.PermissionPolicy;
import org.bson.types.ObjectId;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionOperations;
import org.springframework.web.server.ResponseStatusException;
import java.time.Instant;

@Service
public class AccountDeletionService {
    private static final java.util.Set<String> DELETION_REASONS = java.util.Set.of(
            "Repeated severe policy violations",
            "Confirmed fraud, scams, or impersonation",
            "Credible threats or severe harassment",
            "Evading a prior suspension or ban",
            "Other serious policy violation");
    private final MongoTemplate mongo;
    private final TransactionOperations transactions;
    private final WebSocketSessions sockets;
    private final ImageStorageService storage;
    private final StaffAccess access;

    private record DeletedAccount(ObjectId id, String name, String profilePictureUrl) {}
    public record DeletionReceipt(String id, String name, String status) {}

    public AccountDeletionService(MongoTemplate mongo,
                                  @Qualifier("reportTransactions") TransactionOperations transactions,
                                  WebSocketSessions sockets, ImageStorageService storage, StaffAccess access) {
        this.mongo = mongo;
        this.transactions = transactions;
        this.sockets = sockets;
        this.storage = storage;
        this.access = access;
    }

    public void delete(String email) {
        DeletedAccount deleted = transactions.execute(status -> {
            User user = mongo.findOne(Query.query(Criteria.where("email").is(email)), User.class);
            if (user == null) {
                throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Account not found.");
            }
            return removeAccount(user);
        });
        finishDeletion(deleted);
    }

    public DeletionReceipt deleteAsAdmin(Authentication auth, ObjectId id, String reason, String note) {
        DeletedAccount deleted = transactions.execute(status -> {
            User actor = access.require(auth, PermissionPolicy.Capability.DELETE_ACCOUNTS);
            if (reason == null || !DELETION_REASONS.contains(reason.strip())) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Select a serious policy violation as the reason.");
            }
            if (id.equals(actor.getId())) {
                throw new ResponseStatusException(HttpStatus.CONFLICT,
                        "Use your profile to delete your own account.");
            }
            User target = mongo.findById(id, User.class);
            if (target == null) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Account not found.");
            }
            DeletedAccount result = removeAccount(target);
            mongo.insert(new AdminAccountAction(new ObjectId(), id, actor.getId(), "DELETED",
                    reason.strip(), note.strip(), Instant.now()));
            return result;
        });
        finishDeletion(deleted);
        return new DeletionReceipt(deleted.id().toHexString(), deleted.name(), "DELETED");
    }

    private DeletedAccount removeAccount(User user) {
        if (user.getRole() == UserRole.ADMIN) {
            // Serialize with administrator role changes so the app always has an admin.
            mongo.upsert(Query.query(Criteria.where("_id").is("roles")),
                    new Update().inc("revision", 1), "role_change_guard");
            if (mongo.count(Query.query(Criteria.where("role").is(UserRole.ADMIN)), User.class) <= 1) {
                throw new ResponseStatusException(HttpStatus.CONFLICT,
                        "Assign another administrator before deleting this account.");
            }
        }
        ObjectId id = user.getId();
        mongo.remove(Query.query(Criteria.where("ownerId").is(id)), Listing.class);
        Query owned = Query.query(Criteria.where("userId").is(id));
        mongo.remove(owned, Favorite.class);
        mongo.remove(owned, SavedListing.class);
        mongo.remove(Query.query(Criteria.where("recipientId").is(id)), PrivateNotification.class);
        mongo.remove(Query.query(Criteria.where("_id").is(id)), User.class);
        return new DeletedAccount(id, user.getName(), user.getProfilePictureUrl());
    }

    private void finishDeletion(DeletedAccount deleted) {
        sockets.disconnectUser(deleted.id());
        if (deleted.profilePictureUrl() != null) storage.discardNewUpload(deleted.profilePictureUrl());
    }
}
