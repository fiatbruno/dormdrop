import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { startConversation } from "../../api/messagingApi";
import { getSellerReviews } from "../../api/profileApi";
import Footer from "../../components/Footer/Footer";
import Navbar from "../../components/Navbar/Navbar";
import ProfileAvatar from "../../components/ProfileAvatar/ProfileAvatar";
import useMarketplaceUpdates from "../../hooks/useMarketplaceUpdates";
import "./SellerProfile.css";

const monthAndYear = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
  timeZone: "America/Chicago",
});

const ratingText = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

function Stars({ rating }) {
  const filled = Math.round(rating);
  return (
    <span className="seller-profile__stars" aria-hidden="true">
      {"★".repeat(filled) + "☆".repeat(5 - filled)}
    </span>
  );
}

export default function SellerProfile() {
  const { sellerId } = useParams();
  const { state } = useLocation();
  const [searchParams] = useSearchParams();
  const requestedPage = Number(searchParams.get("page"));
  const page = Number.isInteger(requestedPage) && requestedPage >= 0 && requestedPage <= 2147483647
    ? requestedPage
    : 0;

  return (
    <div className="seller-profile-shell">
      <Navbar showSearch={false} />
      <main id="main-content" tabIndex={-1} className="seller-profile">
        <SellerReviews key={sellerId + ":" + page} sellerId={sellerId} page={page} listingContext={state} />
      </main>
      <Footer />
    </div>
  );
}

function SellerReviews({ sellerId, page, listingContext }) {
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useMarketplaceUpdates((updatedUserId) => {
    if (!updatedUserId || updatedUserId === sellerId.toLowerCase()) setAttempt((previous) => previous + 1);
  }, { profilePictures: true });

  useEffect(() => {
    const controller = new AbortController();
    getSellerReviews(sellerId, page, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setProfile(result);
        setError("");
      })
      .catch((failure) => {
        if (controller.signal.aborted) return;
        setError(failure.response?.status === 404
          ? "This seller profile is unavailable."
          : "Could not load seller reviews. Try again.");
      });
    return () => controller.abort();
  }, [sellerId, page, attempt]);

  const reviewCount = profile?.reviewCount ?? 0;
  const countLabel = `${reviewCount} ${reviewCount === 1 ? "review" : "reviews"}`;
  const score = reviewCount > 0 && profile?.averageRating != null
    ? ratingText.format(profile.averageRating)
    : null;
  const memberSince = profile?.memberSince && monthAndYear.format(new Date(profile.memberSince));
  const sellerName = profile?.sellerName || "Seller profile";
  const listingId = listingContext?.sellerId === sellerId ? listingContext.listingId : null;

  return (
    <>
      <header className="seller-profile__heading">
        <h1>{sellerName}</h1>
        {(profile?.sellerVerified || memberSince) && (
          <p>{[
            profile.sellerVerified && "Verified campus seller",
            memberSince && ("Member since " + memberSince),
          ].filter(Boolean).join(" · ")}</p>
        )}
      </header>
      <div className="seller-profile__layout">
        {profile && (
          <SellerCard
            profile={profile}
            sellerName={sellerName}
            score={score}
            countLabel={countLabel}
            listingId={listingId}
          />
        )}
        <section aria-labelledby="seller-reviews-heading" className="seller-profile__card seller-profile__reviews">
          <header className="seller-profile__reviews-header">
            <h2 id="seller-reviews-heading">Reviews from buyers</h2>
            {profile && <p>{score ? score + " out of 5 · " + countLabel : countLabel}</p>}
          </header>
          {error ? (
            <div role="alert" className="seller-profile__state">
              <p>{error}</p>
              <button type="button" className="seller-profile__button" onClick={() => {
                setError("");
                setAttempt((previous) => previous + 1);
              }}>
                Try again
              </button>
            </div>
          ) : !profile ? (
            <p className="seller-profile__state" role="status">Loading seller reviews…</p>
          ) : (
            <>
              {profile.reviews.length > 0 ? (
                <ul className="seller-profile__review-list">
                  {profile.reviews.map((review, index) => (
                    <li key={review.submittedAt + ":" + index} className="seller-profile__review">
                      <div className="seller-profile__rating">
                        <Stars rating={review.rating} />
                        <span className="seller-profile__score" aria-hidden="true">{ratingText.format(review.rating)}</span>
                        <span className="sr-only">{review.rating} out of 5 stars</span>
                      </div>
                      {review.comment && <p className="seller-profile__comment">{review.comment}</p>}
                      <p className="seller-profile__review-meta">
                        <time dateTime={review.submittedAt}>{monthAndYear.format(new Date(review.submittedAt))}</time>
                        <span aria-hidden="true"> · </span>Completed exchange
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="seller-profile__state">
                  {reviewCount > 0 ? "No reviews on this page." : "No buyer reviews yet."}
                </p>
              )}
              {(page > 0 || profile.hasMore) && (
                <nav className="seller-profile__pagination" aria-label="Seller review pages">
                  {page > 0 && <Link to={"?page=" + (page - 1)} state={listingContext}>Previous reviews</Link>}
                  {profile.hasMore && <Link to={"?page=" + (page + 1)} state={listingContext}>Next reviews</Link>}
                </nav>
              )}
              <p className="seller-profile__policy">Only buyers who confirm receipt can submit a review.</p>
            </>
          )}
        </section>
      </div>
    </>
  );
}

function SellerCard({ profile, sellerName, score, countLabel, listingId }) {
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const [contactError, setContactError] = useState("");

  async function messageSeller() {
    setPending(true);
    setContactError("");
    try {
      const conversation = await startConversation(listingId);
      navigate("/messages/" + encodeURIComponent(conversation.id));
    } catch (failure) {
      setContactError(failure.response?.status === 409 || failure.response?.status === 404
        ? "This listing is no longer available to message about."
        : "Could not start the conversation. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <aside className="seller-profile__card seller-profile__seller" aria-label="About the seller">
      <ProfileAvatar name={sellerName} photoUrl={profile.profilePictureUrl} className="seller-profile__avatar" />
      <p className="seller-profile__name">{sellerName}</p>
      {profile.sellerVerified && <span className="seller-profile__badge">Campus verified</span>}
      {profile.sellerBio && <p className="seller-profile__bio">{profile.sellerBio}</p>}
      <div className="seller-profile__summary">
        {score && (
          <div className="seller-profile__rating">
            <strong className="seller-profile__score">{score}</strong>
            <Stars rating={profile.averageRating} />
          </div>
        )}
        <p>{score ? "Based on " + countLabel : "No ratings yet"}</p>
      </div>
      {listingId && (
        <button type="button" className="seller-profile__button" disabled={pending} onClick={messageSeller}>
          {pending ? "Opening conversation…" : "Message seller"}
        </button>
      )}
      {contactError && <p className="seller-profile__contact-error" role="alert">{contactError}</p>}
    </aside>
  );
}
