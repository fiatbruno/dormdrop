package edu.augustana.csc305.project.repository;

import edu.augustana.csc305.project.model.UserBlock;
import java.util.Collection;
import java.util.List;
import org.bson.types.ObjectId;
import org.springframework.data.mongodb.repository.MongoRepository;

public interface UserBlockRepository extends MongoRepository<UserBlock, String> {

    List<UserBlock> findByBlockerIdOrderByBlockedAtDesc(ObjectId blockerId);

    long deleteUserBlockById(String id);

    boolean existsByIdIn(Collection<String> ids);
}
