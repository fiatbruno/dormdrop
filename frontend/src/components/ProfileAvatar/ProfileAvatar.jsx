import ListingImage from "../ListingImage";
import "./ProfileAvatar.css";

export default function ProfileAvatar({ name, photoUrl, className, fallback, alt = "Profile photo" }) {
  const initials = (name || "").trim().split(/\s+/).filter(Boolean).slice(0, 2)
    .map((part) => [...part][0]).join("").toUpperCase() || "?";

  return (
    <div className={`member-profile-avatar ${className}`}>
      <ListingImage
        src={photoUrl}
        alt={alt}
        className="member-profile-avatar__image"
        fallback={fallback ?? <span aria-hidden="true">{initials}</span>}
      />
    </div>
  );
}
