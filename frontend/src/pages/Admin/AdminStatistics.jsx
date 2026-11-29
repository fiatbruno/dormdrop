import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { RefreshCw, Users, PackageCheck, CircleCheck } from "lucide-react";
import AdminLayout from "../../components/AdminLayout/AdminLayout";
import { getAdminMarketplaceStatistics } from "../../api/adminStatisticsApi";
import "./AdminStatistics.css";

const EMPTY_STATISTICS = {
  totalRegisteredUsers: null,
  availableListings: null,
  completedTransactions: null,
};

function formattedCount(value) {
  return Number.isSafeInteger(value)
    ? new Intl.NumberFormat("en-US").format(value)
    : "—";
}

function getStatisticsErrorMessage(error) {
  const status = error.response?.status;
  if (status === 401) {
    return "Your session has expired. Sign in again to view marketplace statistics.";
  }
  if (status === 403) {
    return "Administrator access is required to view marketplace statistics.";
  }
  if (status === 404) {
    return "The statistics endpoint was not found. Restart the backend from the adminView-stats-jeremy branch.";
  }
  if (status >= 500) {
    const detail = error.response?.data?.detail || error.response?.data?.message;
    return detail
      ? `The backend couldn't load marketplace statistics: ${detail}`
      : `The backend returned an error (${status}) while loading marketplace statistics. Check the backend logs and database connection.`;
  }
  if (!error.response) {
    if (error.message === "The statistics response is missing valid counts.") {
      return error.message;
    }
    return "Couldn't reach the backend. Start it on the configured API URL and check VITE_API_URL.";
  }
  return error.response?.data?.detail ||
    error.response?.data?.message ||
    `Couldn't load marketplace statistics (HTTP ${status}).`;
}

export default function AdminStatistics() {
  const [statistics, setStatistics] = useState(EMPTY_STATISTICS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    getAdminMarketplaceStatistics()
      .then((result) => {
        if (active) {
          setStatistics(result);
          setError("");
        }
      })
      .catch((requestError) => {
        if (active) {
          setStatistics(EMPTY_STATISTICS);
          setError(getStatisticsErrorMessage(requestError));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [reload]);

  return (
    <AdminLayout breadcrumb="Admin / Overview" showSearch={false}>
      <div className="admin-statistics">
        <header className="admin-statistics__heading">
          <div>
            <h1>Marketplace statistics</h1>
            <p>Monitor registered members, available listings, and completed transactions.</p>
          </div>
          <button
            type="button"
            className="admin-statistics__refresh"
            onClick={() => {
              setLoading(true);
              setReload((current) => current + 1);
            }}
            disabled={loading}
          >
            <RefreshCw size={15} aria-hidden="true" />
            Refresh
          </button>
        </header>

        {error && (
          <section className="admin-statistics__error" role="alert">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setReload((current) => current + 1);
              }}
              disabled={loading}
            >
              Try again
            </button>
          </section>
        )}

        {loading ? (
          <section className="admin-statistics__loading" role="status">
            Loading marketplace statistics…
          </section>
        ) : !error ? (
          <>
            <section
              className="admin-statistics__cards"
              aria-label="Marketplace counts"
            >
              <article className="admin-statistics__card">
                <div className="admin-statistics__card-label">
                  <Users size={17} aria-hidden="true" />
                  <h2>Total registered users</h2>
                </div>
                <p className="admin-statistics__value">
                  {formattedCount(statistics.totalRegisteredUsers)}
                </p>
                <p className="admin-statistics__description">
                  All accounts, including those not yet email-verified.
                </p>
              </article>

              <article className="admin-statistics__card">
                <div className="admin-statistics__card-label">
                  <PackageCheck size={17} aria-hidden="true" />
                  <h2>Available listings</h2>
                </div>
                <p className="admin-statistics__value">
                  {formattedCount(statistics.availableListings)}
                </p>
                <p className="admin-statistics__description">
                  Available and visible to members in marketplace search.
                </p>
              </article>
              <article className="admin-statistics__card">
                <div className="admin-statistics__card-label">
                  <CircleCheck size={17} aria-hidden="true" />
                  <h2>Completed transactions</h2>
                </div>
                <p className="admin-statistics__value">
                  {formattedCount(statistics.completedTransactions)}
                </p>
                <p className="admin-statistics__description">
                  Transactions confirmed received by the buyer.
                </p>
              </article>
            </section>

            <section className="admin-statistics__note">
              <div>
                <h2>Marketplace activity</h2>
                <p>
                  Counts reflect the current marketplace totals. Listings
                  that are hidden, removed, reserved, or completed are
                  excluded from available listings.
                </p>
              </div>
              <Link to="/admin/users">View community members</Link>
            </section>
          </>
        ) : null}
      </div>
    </AdminLayout>
  );
}
