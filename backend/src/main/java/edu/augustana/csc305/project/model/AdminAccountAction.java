package edu.augustana.csc305.project.model;

import org.bson.types.ObjectId;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;
import java.time.Instant;

@Document("adminAccountActions")
public record AdminAccountAction(@Id ObjectId id, ObjectId accountId, ObjectId actorId,
                                 String status, String reason, String internalNote, Instant createdAt) {}
