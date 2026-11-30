package edu.augustana.csc305.project.service;

import edu.augustana.csc305.project.model.User;
import edu.augustana.csc305.project.model.UserBlock;
import edu.augustana.csc305.project.repository.UserBlockRepository;
import edu.augustana.csc305.project.repository.UserRepository;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.bson.types.ObjectId;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.messaging.MessagingException;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class UserBlockService {
    private static final Logger log = LoggerFactory.getLogger(UserBlockService.class);

    private final UserBlockRepository blocks;
    private final UserRepository users;
    private final SimpMessagingTemplate messaging;

    public UserBlockService(UserBlockRepository blocks, UserRepository users, SimpMessagingTemplate messaging) {
        this.blocks = blocks;
        this.users = users;
        this.messaging = messaging;
    }

    public record BlockedMember(String id, String name, Instant blockedAt) {}

    public static class MessagingBlockedException extends ResponseStatusException {
        public MessagingBlockedException() {
            super(HttpStatus.FORBIDDEN, "Messaging is unavailable due to a block.");
        }
    }

    public record Status(boolean messagingBlocked, boolean blockedByYou) {}

    public BlockedMember block(String email, String targetId) {
        ObjectId blocker = currentUserId(email);
        ObjectId target = targetId(targetId, blocker);
        User member = users.findById(target).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.NOT_FOUND, "Member not found."));
        try {
            UserBlock saved = blocks.insert(new UserBlock(blocker, target, Instant.now()));
            notifyStatusChanged(email);
            notifyStatusChanged(member.getEmail());
            return toMember(saved, member.getName());
        } catch (DuplicateKeyException exception) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "You already blocked this member.", exception);
        }
    }

    public void unblock(String email, String targetId) {
        ObjectId blocker = currentUserId(email);
        ObjectId target = targetId(targetId, blocker);
        var member = users.findById(target);
        if (blocks.deleteUserBlockById(UserBlock.key(blocker, target)) > 0) {
            notifyStatusChanged(email);
            member.ifPresent(user -> notifyStatusChanged(user.getEmail()));
        }
    }

    public List<BlockedMember> list(String email) {
        List<UserBlock> own = blocks.findByBlockerIdOrderByBlockedAtDesc(currentUserId(email));
        if (own.isEmpty()) return List.of();
        Map<ObjectId, String> names = new HashMap<>();
        users.findAllById(own.stream().map(UserBlock::blockedId).toList())
                .forEach(user -> names.put(user.getId(), user.getName()));
        return own.stream().map(block -> toMember(block, names.getOrDefault(block.blockedId(), "Deleted account")))
                .toList();
    }

    public Status status(ObjectId viewer, ObjectId other) {
        String outgoing = UserBlock.key(viewer, other);
        List<UserBlock> matches = blocks.findAllById(pairKeys(viewer, other));
        return new Status(!matches.isEmpty(), matches.stream().anyMatch(block -> outgoing.equals(block.id())));
    }

    public void requireMessagingAllowed(ObjectId first, ObjectId second) {
        if (blocks.existsByIdIn(pairKeys(first, second))) {
            throw new MessagingBlockedException();
        }
    }

    private void notifyStatusChanged(String email) {
        try {
            messaging.convertAndSendToUser(email, "/queue/messages", Map.of("type", "BLOCK_STATUS_CHANGED"));
        } catch (MessagingException ex) {
            log.warn("Could not publish a block status change", ex);
        }
    }

    private static List<String> pairKeys(ObjectId first, ObjectId second) {
        return List.of(UserBlock.key(first, second), UserBlock.key(second, first));
    }

    private static BlockedMember toMember(UserBlock block, String name) {
        return new BlockedMember(block.blockedId().toHexString(), name, block.blockedAt());
    }

    private ObjectId currentUserId(String email) {
        return users.findByEmail(email).map(User::getId).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Account not found."));
    }

    private static ObjectId targetId(String value, ObjectId blocker) {
        if (value == null || !ObjectId.isValid(value)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid member ID.");
        }
        ObjectId target = new ObjectId(value);
        if (blocker.equals(target)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "You cannot block your own account.");
        }
        return target;
    }
}
