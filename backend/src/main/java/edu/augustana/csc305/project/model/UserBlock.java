package edu.augustana.csc305.project.model;

import java.time.Instant;
import org.bson.types.ObjectId;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

@Document("userBlocks")
public record UserBlock(@Id String id, @Indexed ObjectId blockerId, ObjectId blockedId, Instant blockedAt) {

    public UserBlock(ObjectId blockerId, ObjectId blockedId, Instant blockedAt) {
        this(key(blockerId, blockedId), blockerId, blockedId, blockedAt);
    }

    // MongoDB enforces uniqueness of the directional pair through its primary key.
    public static String key(ObjectId blockerId, ObjectId blockedId) {
        return blockerId.toHexString() + ":" + blockedId.toHexString();
    }
}
