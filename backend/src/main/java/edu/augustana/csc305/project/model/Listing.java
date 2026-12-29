
package edu.augustana.csc305.project.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonProperty;
import org.bson.types.ObjectId;
import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.mongodb.core.mapping.Document;
import org.springframework.data.mongodb.core.mapping.Field;
import org.springframework.data.mongodb.core.mapping.FieldType;
import org.springframework.data.annotation.Version;
import edu.augustana.csc305.project.model.ModerationTypes.Visibility;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.Collections;
import java.util.List;

@Document(collection = "listings")
public class Listing {

    @Id
    private ObjectId id;

    private String title;
    private String description;
    private String category;

    @Field(targetType = FieldType.DECIMAL128)
    private BigDecimal price;

    private String condition;
    private String pickupArea;
    private String listingType = "For sale";
    private String imageUrl;
    private List<String> imageUrls;
    private List<String> imageDescriptions;
    private boolean sellerHidden;
    private Visibility moderationVisibility = Visibility.VISIBLE;
    private ObjectId temporaryHideCaseId;
    private ObjectId accountSuspensionId;

    @Version
    private Long version;

    @CreatedDate
    private LocalDateTime listedOn;

    private ListingStatus status = ListingStatus.AVAILABLE;

    private ObjectId ownerId;
    private ObjectId reservedOfferId;

    public Listing() {}

    @JsonIgnore
    public ObjectId getId() {
        return id;
    }

    @JsonProperty("id")
    public String getIdString() {
        return id == null ? null : id.toHexString();
    }

    public void setId(ObjectId id) {
        this.id = id;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public String getDescription() {
        return description;
    }

    public void setDescription(String description) {
        this.description = description;
    }

    public String getCategory() {
        return category;
    }

    public void setCategory(String category) {
        this.category = category;
    }

    public BigDecimal getPrice() {
        return price;
    }

    public void setPrice(BigDecimal price) {
        this.price = price;
    }

    public String getCondition() {
        return condition;
    }

    public void setCondition(String condition) {
        this.condition = condition;
    }

    public String getPickupArea() {
        return pickupArea;
    }

    public void setPickupArea(String pickupArea) {
        this.pickupArea = pickupArea;
    }

    public String getListingType() {
        return listingType;
    }

    public void setListingType(String listingType) {
        this.listingType = listingType;
    }

    public boolean isSellerHidden() {
        return sellerHidden;
    }

    public void setSellerHidden(boolean sellerHidden) {
        this.sellerHidden = sellerHidden;
    }

    public String getImageUrl() {
        return getImageUrls().isEmpty() ? null : getImageUrls().get(0);
    }

    public void setImageUrl(String imageUrl) {
        setImageUrls(imageUrl == null || imageUrl.isBlank() ? List.of() : List.of(imageUrl));
    }

    public List<String> getImageUrls() {
        if (imageUrls != null) return List.copyOf(imageUrls);
        // Older documents only have imageUrl; no migration is needed.
        return imageUrl == null || imageUrl.isBlank() ? List.of() : List.of(imageUrl);
    }

    public List<String> getImageDescriptions() {
        int count = getImageUrls().size();
        if (imageDescriptions == null || imageDescriptions.size() != count) {
            return Collections.nCopies(count, "");
        }
        return List.copyOf(imageDescriptions);
    }

    public void setImageUrls(List<String> imageUrls) {
        // Older clients send only URLs. Keep descriptions with their original photos.
        List<String> previousUrls = getImageUrls();
        List<String> previousDescriptions = getImageDescriptions();
        setPhotos(imageUrls, imageUrls.stream().map(url -> {
            int index = previousUrls.indexOf(url);
            return index < 0 ? "" : previousDescriptions.get(index);
        }).toList());
    }

    public void setPhotos(List<String> urls, List<String> descriptions) {
        if (urls.size() != descriptions.size()) {
            throw new IllegalArgumentException("Each photo needs a description entry.");
        }
        this.imageUrls = List.copyOf(urls);
        this.imageDescriptions = List.copyOf(descriptions);
        this.imageUrl = urls.isEmpty() ? null : urls.get(0);
    }

    public LocalDateTime getListedOn() {
        return listedOn;
    }

    public void setListedOn(LocalDateTime listedOn) {
        this.listedOn = listedOn;
    }

    public ListingStatus getStatus() {
        return status;
    }

    public Visibility getModerationVisibility() {
        return moderationVisibility == null
                ? Visibility.VISIBLE
                : moderationVisibility;
    }

    public void setModerationVisibility(Visibility moderationVisibility) {
        this.moderationVisibility = moderationVisibility;
    }

    @JsonIgnore
    public Long getVersion() {
        return version;
    }

    public void setVersion(Long version) {
        this.version = version;
    }

    @JsonIgnore
    public ObjectId getTemporaryHideCaseId() {
        return temporaryHideCaseId;
    }

    public void setTemporaryHideCaseId(ObjectId caseId) {
        temporaryHideCaseId = caseId;
    }

    @JsonIgnore
    public ObjectId getAccountSuspensionId() {
        return accountSuspensionId;
    }

    public void setAccountSuspensionId(ObjectId accountSuspensionId) {
        this.accountSuspensionId = accountSuspensionId;
    }

    public void setStatus(ListingStatus status) {
        this.status = status;
    }

    public ObjectId getOwnerId() {
        return ownerId;
    }

    @JsonIgnore
    public ObjectId getReservedOfferId() {
        return reservedOfferId;
    }

    public void setReservedOfferId(ObjectId reservedOfferId) {
        this.reservedOfferId = reservedOfferId;
    }

    public void setOwnerId(ObjectId ownerId) {
        this.ownerId = ownerId;
    }
}
