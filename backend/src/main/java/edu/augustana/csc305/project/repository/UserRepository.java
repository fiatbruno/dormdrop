
package edu.augustana.csc305.project.repository;

import edu.augustana.csc305.project.model.User;
import org.bson.types.ObjectId;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.time.Instant;

@Repository
public class UserRepository {

    private final MongoTemplate mongoTemplate;

    public UserRepository(MongoTemplate mongoTemplate) {
        this.mongoTemplate = mongoTemplate;
    }

    public long count() {
        return mongoTemplate.count(new Query(), User.class);
    }


    public void storeUser(User user) {
        mongoTemplate.insert(user);
    }


    public Optional<User> findByEmail(String email) {
        User user = mongoTemplate.findOne(
                Query.query(Criteria.where("email").is(email)),
                User.class
        );

        return Optional.ofNullable(user);
    }


    public Optional<User> findById(ObjectId id) {
        return Optional.ofNullable(mongoTemplate.findById(id, User.class));
    }

    public List<User> findAllById(Collection<ObjectId> ids) {
        return mongoTemplate.find(Query.query(Criteria.where("_id").in(ids)), User.class);
    }

    public boolean emailExists(String email) {
        return mongoTemplate.exists(
                Query.query(Criteria.where("email").is(email)),
                User.class
        );
    }

    /** Record a successful login without moving the timestamp backwards. */
    public void recordLogin(ObjectId userId, Instant now) {
        mongoTemplate.updateFirst(Query.query(Criteria.where("_id").is(userId)),
                new Update().max("lastLoginAt", now), User.class);
    }


    public Optional<User> findByVerificationToken(String token) {
        if (token == null || token.isBlank()) {
            return Optional.empty();
        }

        User user = mongoTemplate.findOne(
                Query.query(
                        Criteria.where("verificationToken").is(token)
                ),
                User.class
        );

        return Optional.ofNullable(user);
    }


    public void updateUserVerification(
            String userId,
            boolean emailVerified
    ) {
        Query query = Query.query(
                Criteria.where("_id").is(new ObjectId(userId))
        );

        Update update = new Update()
                .set("emailVerified", emailVerified)
                .unset("verificationToken")
                .unset("verificationTokenExpiration");

        mongoTemplate.updateFirst(query, update, User.class);
    }


    public void updateVerificationToken(
            ObjectId userId,
            String newToken,
            long expiration
    ) {
        Query query = Query.query(
                Criteria.where("_id").is(userId)
        );

        Update update = new Update()
                .set("verificationToken", newToken)
                .set("verificationTokenExpiration", expiration);

        mongoTemplate.updateFirst(query, update, User.class);
    }


    public void savePasswordResetToken(
            ObjectId userId,
            String token,
            long expiration
    ) {
        Query query = Query.query(
                Criteria.where("_id").is(userId)
        );

        Update update = new Update()
                .set("passwordResetToken", token)
                .set("passwordResetTokenExpiration", expiration);

        mongoTemplate.updateFirst(query, update, User.class);
    }


    public Optional<User> findByPasswordResetToken(String token) {
        if (token == null || token.isBlank()) {
            return Optional.empty();
        }

        User user = mongoTemplate.findOne(
                Query.query(
                        Criteria.where("passwordResetToken").is(token)
                ),
                User.class
        );

        return Optional.ofNullable(user);
    }


    public boolean updatePasswordAndClearResetToken(
            ObjectId userId,
            String token,
            String passwordHash,
            long currentTime
    ) {
        Query query = Query.query(
                Criteria.where("_id").is(userId)
                        .and("passwordResetToken").is(token)
                        .and("passwordResetTokenExpiration")
                        .gt(currentTime)
        );

        Update update = new Update()
                .set("passwordHash", passwordHash)
                .unset("passwordResetToken")
                .unset("passwordResetTokenExpiration");

        return mongoTemplate.updateFirst(
                query, update, User.class
        ).getModifiedCount() > 0;
    }


    public Optional<User> updateUserProfile(ObjectId userId, String name, String aboutYou) {
        Query query = Query.query(Criteria.where("_id").is(userId));
        Update update = new Update().set("name", name).set("aboutYou", aboutYou);
        return Optional.ofNullable(mongoTemplate.findAndModify(
                query, update, FindAndModifyOptions.options().returnNew(true), User.class));
    }

    /** Replace just the photo and return the previous account for cleanup. */
    public Optional<User> replaceProfilePicture(ObjectId userId, String url) {
        Update update = url == null
                ? new Update().unset("profilePictureUrl")
                : new Update().set("profilePictureUrl", url);
        return Optional.ofNullable(mongoTemplate.findAndModify(
                Query.query(Criteria.where("_id").is(userId)),
                update, User.class));
    }

    public boolean hasProfilePicture(String url) {
        return mongoTemplate.exists(Query.query(Criteria.where("profilePictureUrl").is(url)), User.class);
    }
}
