import { startConversation } from "../../api/messagingApi";
import useAuth from "../../hooks/useAuth";
import useListingUpdates from "../../hooks/useListingUpdates";
import { useEffect, useRef, useState } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { ImageOff, Share2, UserRound } from "lucide-react";
import Navbar from "../../components/Navbar/Navbar";
import Footer from "../../components/Footer/Footer";
import { PhotoGallery } from "../../components/ListingPhotos";
import ProductCard from "../../components/ProductCard/ProductCard";
import ReportListing from "../../components/ReportListing/ReportListing";
import { getMyListingOffer, submitOffer } from "../../api/offersApi";
import {
  getListingById,
  getListings,
  getFavorites,
  addFavorite,
  removeFavorite,
} from "../../api/marketplaceApi";
import "./ItemDetails.css";

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
});
const statuses = {
  AVAILABLE: "Available",
  RESERVED: "Reserved",
  SOLD: "Sold",
  DONATED: "Donated",
};

export default function ItemDetails() {
  const { id } = useParams();
  return <ItemDetailsContent key={id} id={id} />;
}

function ItemDetailsContent({ id }) {
  const navigate = useNavigate();
  const { token } = useAuth();
  const [contactPending, setContactPending] = useState(false);
  let currentUserId = null;
  try {
    currentUserId = JSON.parse(
      atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")),
    ).id;
  } catch {
    // An unreadable token leaves the current user unknown.
  }
  async function contactSeller() {
    if (contactPending) return;
    setContactPending(true);
    setActionError("");
    try {
      const conversation = await startConversation(id);
      navigate(`/messages/${conversation.id}`);
    } catch (err) {
      setActionError(
        err.response?.data?.code === "MESSAGING_BLOCKED"
          ? err.response.data.message
          : err.response?.status === 409
          ? "This listing has no seller to contact."
          : "Could not start the conversation. Please try again.",
      );
    } finally {
      setContactPending(false);
    }
  }

  async function submitListingOffer(event) {
    event.preventDefault();
    if (offerPending) return;
    if (
      !offerSaved &&
      (!/^\d+(\.\d{1,2})?$/.test(offerAmount) ||
        !Number.isFinite(Number(offerAmount)) ||
        Number(offerAmount) <= 0)
    ) {
      setOfferError("Enter a positive offer with no more than two decimal places.");
      return;
    }

    setOfferPending(true);
    setOfferError("");
    let offerWasSaved = offerSaved;
    try {
      if (!offerSaved) {
        offerIdempotencyKey.current ||= globalThis.crypto.randomUUID();
        const createdOffer = await submitOffer(id, Number(offerAmount), offerIdempotencyKey.current);
        setOwnOffer(createdOffer);
        offerWasSaved = true;
        setOfferSaved(true);
      }
      const conversation = await startConversation(id);
      navigate(`/messages/${conversation.id}`);
    } catch (requestError) {
      if (!offerWasSaved && requestError.response?.status === 409) {
        setOfferAttempt((value) => value + 1);
      }
      setOfferError(
        offerWasSaved
          ? "Your offer is saved, but its conversation could not be opened. Please retry."
          : requestError.response?.status === 409 &&
              String(requestError.response?.data?.message || "").includes("pending offer")
            ? "A pending offer already exists for this listing. Open Messages to continue negotiating."
            : requestError.response?.data?.message ||
              "Couldn't submit your offer. Please try again.",
      );
    } finally {
      setOfferPending(false);
    }
  }

  const [listing, setListing] = useState(null);
  const [activePhoto, setActivePhoto] = useState(0);
  const [related, setRelated] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [saved, setSaved] = useState(false);
  const [favoritesReady, setFavoritesReady] = useState(false);
  const [pending, setPending] = useState(false);
  const [actionError, setActionError] = useState("");
  const [shareMessage, setShareMessage] = useState("");
  const [reportOpen, setReportOpen] = useState(false);
  const [offerFormOpen, setOfferFormOpen] = useState(false);
  const [offerAmount, setOfferAmount] = useState("");
  const [offerPending, setOfferPending] = useState(false);
  const [offerError, setOfferError] = useState("");
  const [offerSaved, setOfferSaved] = useState(false);
  const [ownOffer, setOwnOffer] = useState(null);
  const [offerStatusReady, setOfferStatusReady] = useState(false);
  const [offerStatusError, setOfferStatusError] = useState(false);
  const [offerAttempt, setOfferAttempt] = useState(0);
  const offerIdempotencyKey = useRef(null);
  const [favoriteAttempt, setFavoriteAttempt] = useState(0);
  useListingUpdates(() => setAttempt((value) => value + 1));

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [id]);

  useEffect(() => {
    let active = true;
    getMyListingOffer(id)
      .then((offer) => {
        if (active) { setOwnOffer(offer); setOfferStatusError(false); }
      })
      .catch(() => { if (active) setOfferStatusError(true); })
      .finally(() => { if (active) setOfferStatusReady(true); });
    return () => { active = false; };
  }, [id, token, offerAttempt]);

  useEffect(() => {
    const refreshOffer = () => setOfferAttempt((value) => value + 1);
    const refreshVisible = () => { if (document.visibilityState === "visible") refreshOffer(); };
    window.addEventListener("dormdrop:notification-received", refreshOffer);
    window.addEventListener("dormdrop:notifications-reconnected", refreshOffer);
    window.addEventListener("focus", refreshVisible);
    return () => {
      window.removeEventListener("dormdrop:notification-received", refreshOffer);
      window.removeEventListener("dormdrop:notifications-reconnected", refreshOffer);
      window.removeEventListener("focus", refreshVisible);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    getListingById(id)
      .then((item) => {
        if (!cancelled) {
          setListing(item);
          setError("");
        }
      })
      .catch((err) => {
        if (!cancelled)
          setError(
            [400, 404].includes(err.response?.status)
              ? "This listing is no longer available or the link is invalid."
              : "Couldn't load this listing. Please try again.",
          );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, attempt]);

  useEffect(() => {
    let cancelled = false;
    getListings()
      .then((items) => {
        if (!cancelled) setRelated(items);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Reset favorite actions while synchronizing with the backend.
    setFavoritesReady(false);
    setActionError("");
    getFavorites()
      .then((ids) => {
        if (!cancelled) {
          setSaved(ids.includes(id));
          setFavoritesReady(true);
        }
      })
      .catch(() => {
        if (!cancelled) setActionError("Couldn't load your saved status.");
      });
    return () => {
      cancelled = true;
    };
  }, [id, favoriteAttempt]);

  async function toggleSave() {
    if (pending || !favoritesReady) return;
    setPending(true);
    setActionError("");
    try {
      await (saved ? removeFavorite(id) : addFavorite(id));
      setSaved(!saved);
    } catch {
      setActionError("Couldn't update your saved items. Please try again.");
    } finally {
      setPending(false);
    }
  }

  async function share() {
    try {
      const baseUrl =
        import.meta.env.VITE_PUBLIC_APP_URL?.trim() || window.location.origin;
      const shareUrl = new URL(
        `/items/${encodeURIComponent(id)}`,
        baseUrl,
      );
      await navigator.clipboard.writeText(shareUrl.href);
      setShareMessage("Listing link copied!");
    } catch {
      setShareMessage(
        "Couldn't copy the link. Copy this page's address to share it.",
      );
    }
  }
  const recommendations = listing
    ? related
        .filter((item) => item.id !== id && item.status === "AVAILABLE")
        .sort(
          (a, b) =>
            Number(b.category === listing.category) -
            Number(a.category === listing.category),
        )
        .slice(0, 3)
    : [];
  const date = listing?.listedOn ? new Date(listing.listedOn) : null;
  const posted =
    date && !Number.isNaN(date.getTime())
      ? new Intl.DateTimeFormat("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
          timeZone: "UTC",
        }).format(date)
      : "";
  const listingOwnerId =
    typeof listing?.ownerId === "string"
      ? listing.ownerId
      : String(listing?.ownerId?.$oid || listing?.ownerId?.hexString || "");
  const isOwner =
    currentUserId != null && listingOwnerId === String(currentUserId);
  const canActAsBuyer = !isOwner && !listing?.sellerHidden;
  const canMakeOffer =
    listing?.status === "AVAILABLE" &&
    String(listing.listingType || "").toLowerCase() === "for sale" &&
    Number(listing.price) > 0 &&
    canActAsBuyer && offerStatusReady && !offerStatusError &&
    !["PENDING", "ACCEPTED"].includes(ownOffer?.status);

  return (
    <div className="item-shell">
      <Navbar showSearch={false} />
      <main className="item-page">
        <nav className="item-breadcrumbs" aria-label="Breadcrumb">
          <Link to="/home">Browse items</Link>
          {listing && (
            <>
              <span aria-hidden="true">/</span>
              <span>{listing.category}</span>
              <span aria-hidden="true">/</span>
              <span aria-current="page">{listing.title}</span>
            </>
          )}
        </nav>
        {loading ? (
          <div className="item-state" role="status">
            Loading listing…
          </div>
        ) : error ? (
          <div className="item-state" role="alert">
            <h1>Listing unavailable</h1>
            <p>{error}</p>
            <button type="button" onClick={() => { setLoading(true); setAttempt(attempt + 1); }}>
              Try again
            </button>
            <Link to="/home">Back to browse</Link>
          </div>
        ) : (
          listing && (
            <>
              <div className="item-layout">
                <section
                  className="item-photo-section"
                  aria-label="Seller photos"
                >
                  <div className="item-photo">
                    <PhotoGallery
                      photos={listing.images.map(url => ({ url, key: url }))}
                      title={listing.title}
                      className="item-gallery-image"
                      onPhotoChange={setActivePhoto}
                      fallback={<div className="item-photo-placeholder"><ImageOff size={40} aria-hidden="true" /><span>Photo unavailable</span></div>}
                    />
                  </div>
                  <p className="item-caption" aria-live="polite">{listing.images.length ? `Seller photo \u00b7 ${Math.min(activePhoto + 1, listing.images.length)} of ${listing.images.length}` : "No seller photo provided"}</p>
                </section>
                <section className="item-summary" aria-labelledby="item-title">
                  <p className="item-eyebrow">{listing.category}</p>
                  <h1 id="item-title">{listing.title}</h1>
                  <p className="item-price">
                    {listing.listingType === "Free / Donate"
                      ? "Free"
                      : listing.listingType === "Trade"
                        ? "Trade"
                        : currency.format(listing.price)}
                  </p>
                  <span
                    className={`item-status ${!listing.sellerHidden && listing.status === "AVAILABLE" ? "is-available" : ""}`}
                  >
                    {listing.sellerHidden ? "Hidden" : statuses[listing.status] || "Status unavailable"}
                  </span>
                  <p className="item-meta">
                    {[listing.condition, posted && `Posted ${posted}`]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <div className="item-pickup">
                    <p className="item-eyebrow">Pickup area</p>
                    <h2>
                      {listing.pickupLocation || "Pickup area not specified"}
                    </h2>
                    <p className="item-muted">
                      Agree on a public meeting spot before pickup.
                    </p>
                  </div>
                  {canActAsBuyer && (
                    <button
                      className="item-primary"
                      type="button"
                      onClick={contactSeller}
                      disabled={contactPending}
                    >
                      {contactPending
                        ? "Opening conversation…"
                        : "Contact seller"}
                    </button>
                  )}
                  {canMakeOffer && (
                    <button
                      className="item-primary item-make-offer"
                      type="button"
                      onClick={() => {
                        setOfferAmount(String(listing.price));
                        setOfferError("");
                        setOfferFormOpen((open) => !open);
                      }}
                      aria-expanded={offerFormOpen}
                      aria-controls="listing-offer-form"
                    >
                      Make an offer
                    </button>
                  )}
                  {canActAsBuyer && offerStatusError && (
                    <p className="item-feedback" role="alert">
                      Couldn't check your offer status. <button type="button" onClick={() => setOfferAttempt((value) => value + 1)}>Retry</button>
                    </p>
                  )}
                  {canActAsBuyer && !offerStatusError && ["PENDING", "ACCEPTED"].includes(ownOffer?.status) && (
                    <p className="item-feedback" role="status">
                      {ownOffer.status === "ACCEPTED" ? "Your offer has been accepted." : "You already have a pending offer."}{" "}
                      <Link to={`/offers/${encodeURIComponent(ownOffer.id)}`}>View offer</Link>
                    </p>
                  )}
                  {isOwner && listing.status === "AVAILABLE" && Number(listing.price) > 0 && String(listing.listingType || "").toLowerCase() === "for sale" && (
                    <p className="item-muted">Other users can make an offer on this listing.</p>
                  )}
                 <div className="item-actions">
                   <button
                     type="button"
                     onClick={toggleSave}
                     disabled={pending || !favoritesReady}
                     aria-pressed={saved}
                     aria-busy={pending}
                   >
                     {pending
                       ? "Updating…"
                       : saved
                         ? "Saved · Unsave item"
                         : "Save item"}
                   </button>

                   <button
                     type="button"
                     className="item-share-button"
                     onClick={share}
                   >
                     <Share2 size={18} aria-hidden="true" />
                     Share listing
                   </button>

                   {canActAsBuyer && (
                     <button
                       type="button"
                       onClick={() => setReportOpen(true)}
                       aria-haspopup="dialog"
                     >
                       Report item
                     </button>
                   )}
                 </div>
                 {offerFormOpen && (canMakeOffer || offerSaved) && (
                   <form
                     id="listing-offer-form"
                     className="item-offer-form"
                     aria-label="Make an offer"
                     onSubmit={submitListingOffer}
                   >
                     <label htmlFor="listing-offer-amount">Your offer price</label>
                     <div className="item-offer-form__input">
                       <span aria-hidden="true">$</span>
                       <input
                         id="listing-offer-amount"
                         type="number"
                         min="0.01"
                         step="0.01"
                         value={offerAmount}
                         onChange={(event) => {
                           setOfferAmount(event.target.value);
                           setOfferError("");
                           if (!offerSaved) offerIdempotencyKey.current = null;
                         }}
                         required
                         disabled={offerPending || offerSaved}
                       />
                     </div>
                     <p>Submitting creates or opens a private conversation with the seller.</p>
                     {offerError && <p role="alert">{offerError}</p>}
                     {offerError.includes("A pending offer already exists") && (
                       <Link to="/messages">Open Messages</Link>
                     )}
                     <div className="item-offer-form__actions">
                       <button
                         type="button"
                         onClick={() => setOfferFormOpen(false)}
                         disabled={offerPending}
                       >
                         Cancel
                       </button>
                       <button type="submit" disabled={offerPending}>
                         {offerPending
                           ? offerSaved ? "Opening conversation…" : "Submitting…"
                           : offerSaved ? "Open conversation" : "Submit offer"}
                       </button>
                     </div>
                   </form>
                 )}
                  {actionError && (
                    <p className="item-feedback" role="alert">
                      {actionError}{" "}
                      {!favoritesReady && (
                        <button
                          type="button"
                          onClick={() =>
                            setFavoriteAttempt(favoriteAttempt + 1)
                          }
                        >
                          Retry saved status
                        </button>
                      )}
                    </p>
                  )}
                  <p className="item-feedback" role="status">
                    {shareMessage}
                  </p>
                  <div className="item-seller">
                    <div className="item-seller-heading">
                      <span className="item-avatar">
                        <UserRound size={20} aria-hidden="true" />
                      </span>
                      <div>
                        <h2>{listing.sellerName || "Seller unavailable"}</h2>
                        <p className="item-muted">Verified Student</p>
                      </div>
                    </div>
                    <p>Ask about the item or arrange a pickup in messages.</p>
                    {listingOwnerId && (
                      <Link
                        className="item-seller-reviews"
                        to={"/sellers/" + encodeURIComponent(listingOwnerId)}
                        state={canActAsBuyer && listing.status === "AVAILABLE" ? {
                          sellerId: listingOwnerId,
                          listingId: id,
                        } : undefined}
                      >
                        View seller reviews
                      </Link>
                    )}
                  </div>
                  <p className="item-safety">
                    Meet on campus, in a public place. Inspect the item before
                    paying. Never share account or verification codes.
                  </p>
                </section>
                <section
                  className="item-about"
                  aria-labelledby="item-about-title"
                >
                  <h2 id="item-about-title">About this item</h2>
                  <p className="item-description">
                    {listing.description || "No description provided."}
                  </p>
                  <dl>
                    <div>
                      <dt>Condition</dt>
                      <dd>{listing.condition || "Not specified"}</dd>
                    </div>
                    <div>
                      <dt>Listing type</dt>
                      <dd>{listing.listingType}</dd>
                    </div>
                    <div>
                      <dt>Category</dt>
                      <dd>{listing.category || "Other"}</dd>
                    </div>
                  </dl>
                </section>
              </div>
              {recommendations.length > 0 && (
                <section
                  className="item-related"
                  aria-labelledby="item-related-title"
                >
                  <h2 id="item-related-title">More campus finds</h2>
                  <div className="item-related-grid">
                    {recommendations.map((item) => (
                      <ProductCard key={item.id} product={item} />
                    ))}
                  </div>
                </section>
              )}
            </>
          )
        )}
      </main>
      {reportOpen && listing && canActAsBuyer && (
        <ReportListing
          listing={listing}
          onClose={() => setReportOpen(false)}
        />
      )}
      <Footer />
    </div>
  );
}
