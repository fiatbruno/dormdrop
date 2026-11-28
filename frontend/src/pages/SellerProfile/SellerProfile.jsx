import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { getSellerReviews } from "../../api/profileApi";
import Footer from "../../components/Footer/Footer";
import Navbar from "../../components/Navbar/Navbar";
import "./SellerProfile.css";

const reviewDate = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "America/Chicago",
});

export default function SellerProfile() {
  const { sellerId } = useParams();
  const [searchParams] = useSearchParams();
  const requestedPage = Number(searchParams.get("page"));
  const page = Number.isInteger(requestedPage) && requestedPage >= 0 && requestedPage <= 2147483647
    ? requestedPage
    : 0;

  return (
    <div className="seller-profile-shell">
      <Navbar showSearch={false} />
      <main className="seller-profile">
        <Link to="/home">Browse items</Link>
        <SellerReviews key={sellerId + ":" + page} sellerId={sellerId} page={page} />
      </main>
      <Footer />
    </div>
  );
}

function SellerReviews({ sellerId, page }) {
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    getSellerReviews(sellerId, page, controller.signal)
      .then(setProfile)
      .catch((failure) => {
        if (controller.signal.aborted) return;
        setError(failure.response?.status === 404
          ? "This seller profile is unavailable."
          : "Could not load seller reviews. Try again.");
      });
    return () => controller.abort();
  }, [sellerId, page, attempt]);

  return (
    <>
      <h1>{profile?.sellerName || "Seller profile"}</h1>
      <section aria-labelledby="seller-reviews-heading" className="seller-profile__reviews">
        <h2 id="seller-reviews-heading">Seller reviews</h2>
        {error ? (
          <div role="alert">
            <p>{error}</p>
            <button type="button" onClick={() => { setError(""); setAttempt(attempt + 1); }}>Try again</button>
          </div>
        ) : !profile ? (
          <p role="status">Loading seller reviews…</p>
        ) : (
          <>
            {profile.reviews.length ? (
              <ul>
                {profile.reviews.map((review, index) => (
                  <li key={review.submittedAt + ":" + index}>
                    <div className="seller-profile__review-heading">
                      <span className="seller-profile__stars" aria-hidden="true">
                        {"★".repeat(review.rating) + "☆".repeat(5 - review.rating)}
                      </span>
                      <span className="sr-only">{review.rating} out of 5 stars</span>
                      <time dateTime={review.submittedAt}>{reviewDate.format(new Date(review.submittedAt))}</time>
                    </div>
                    {review.comment && <p>{review.comment}</p>}
                  </li>
                ))}
              </ul>
            ) : <p>{page ? "No more reviews." : "No reviews yet."}</p>}
            {(page > 0 || profile.hasMore) && (
              <nav className="seller-profile__pagination" aria-label="Seller review pages">
                {page > 0 && <Link to={"?page=" + (page - 1)}>Previous reviews</Link>}
                {profile.hasMore && <Link to={"?page=" + (page + 1)}>Next reviews</Link>}
              </nav>
            )}
          </>
        )}
      </section>
    </>
  );
}
