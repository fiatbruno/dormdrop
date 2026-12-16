import { useEffect, useState } from "react";
import { getSimilarListings } from "../../api/marketplaceApi";
import ProductCard from "../../components/ProductCard/ProductCard";

export default function SimilarListings({ listingId, revision }) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    getSimilarListings(listingId, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) {
          setResult({ listingId, revision, attempt, items });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setResult({ listingId, revision, attempt, error: true });
        }
      });
    return () => controller.abort();
  }, [listingId, revision, attempt]);

  const current = result?.listingId === listingId
    && result.revision === revision && result.attempt === attempt ? result : null;

  return (
    <section className="item-related" aria-labelledby="item-related-title">
      <h2 id="item-related-title">More campus finds</h2>
      {!current ? (
        <p className="item-related-state" role="status">Loading similar listings…</p>
      ) : current.error ? (
        <div className="item-related-state" role="alert">
          <p>Couldn’t load similar listings.</p>
          <button type="button" onClick={() => setAttempt((value) => value + 1)}>
            Try again
          </button>
        </div>
      ) : current.items.length ? (
        <ul className="item-related-grid" role="list">
          {current.items.map((item) => (
            <li key={item.id}><ProductCard product={item} /></li>
          ))}
        </ul>
      ) : (
        <p className="item-related-state">No similar listings are available right now.</p>
      )}
    </section>
  );
}
