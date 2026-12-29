import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Footer from "../../components/Footer/Footer";
import Navbar from "../../components/Navbar/Navbar";
import useAuth from "../../hooks/useAuth";
import {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "../../api/notificationsApi";
import {
  notificationBody,
  notificationTarget,
  notificationTitle,
} from "../../utils/notifications";
import "./Notifications.css";

const PAGE_SIZE = 20;
const REFRESH_INTERVAL_MS = 15_000;

function dateLabel(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(date);
}

export default function Notifications() {
  const { token } = useAuth();
  return <NotificationsContent key={token || "signed-out"} />;
}

function NotificationsContent() {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [pendingIds, setPendingIds] = useState(() => new Set());
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [filter, setFilter] = useState("all");
  const [markingAll, setMarkingAll] = useState(false);

  const refresh = useCallback(() => {
    setLoading(true);
    setError("");
    setRefreshVersion((version) => version + 1);
  }, []);

  useEffect(() => {
    let active = true;

    getNotifications(page, PAGE_SIZE, filter === "unread")
      .then((result) => {
        if (!Array.isArray(result.items)) {
          throw new Error("The notification response is invalid.");
        }
        if (!active) return;
        setItems((previous) =>
          page === 0
            ? [...new Map(result.items.map((item) => [item.id, item])).values()]
            : [
                ...new Map(
                  [...previous, ...result.items].map((item) => [item.id, item]),
                ).values(),
              ],
        );
        setTotal(result.total);
        setUnreadCount(result.unreadCount);
        setError("");
      })
      .catch(() => {
        if (active) {
          setError("Couldn't load your notifications. Please try again.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [page, refreshVersion, filter]);

  useEffect(() => {
    const refreshInbox = () => {
      setItems([]);
      setPage(0);
      refresh();
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible" && page === 0) refreshInbox();
    };
    const refreshOnReconnect = () => refreshInbox();
    const interval = window.setInterval(refreshWhenVisible, REFRESH_INTERVAL_MS);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    window.addEventListener(
      "dormdrop:notifications-reconnected",
      refreshOnReconnect,
    );
    window.addEventListener("dormdrop:notification-received", refreshOnReconnect);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      window.removeEventListener(
        "dormdrop:notifications-reconnected",
        refreshOnReconnect,
      );
      window.removeEventListener(
        "dormdrop:notification-received",
        refreshOnReconnect,
      );
    };
  }, [page, refresh]);

  async function markRead(notification) {
    if (notification.readAt || pendingIds.has(notification.id)) return;
    setActionError("");
    setPendingIds((previous) => new Set(previous).add(notification.id));
    try {
      const updated = await markNotificationRead(notification.id);
      setItems((previous) =>
        previous.map((item) =>
          item.id === notification.id
            ? { ...item, readAt: updated.readAt || new Date().toISOString() }
            : item,
        ),
      );
      setUnreadCount((count) => Math.max(0, count - 1));
      window.dispatchEvent(new Event("dormdrop:notifications-updated"));
      if (filter === "unread") {
        setPage(0);
        refresh();
      }
    } catch {
      setActionError("Couldn't mark that notification as read. Please retry.");
    } finally {
      setPendingIds((previous) => {
        const next = new Set(previous);
        next.delete(notification.id);
        return next;
      });
    }
  }

  async function markAllRead() {
    if (markingAll || unreadCount === 0) return;
    setMarkingAll(true);
    setActionError("");
    try {
      const { readIds, failedIds } = await markAllNotificationsRead();
      const readIdSet = new Set(readIds);
      setItems((previous) =>
        previous.map((item) =>
          readIdSet.has(item.id)
            ? { ...item, readAt: new Date().toISOString() }
            : item,
        ),
      );
      setUnreadCount((count) => Math.max(0, count - readIds.length));
      window.dispatchEvent(new Event("dormdrop:notifications-updated"));
      if (filter === "unread" && readIds.length) {
        setPage(0);
        refresh();
      }
      if (failedIds.length) {
        setActionError(
          `${failedIds.length} notification${failedIds.length === 1 ? "" : "s"} couldn't be marked as read. Please retry.`,
        );
      }
    } catch {
      setActionError("Couldn't mark all notifications as read. Please retry.");
    } finally {
      setMarkingAll(false);
    }
  }

  const hasMore = items.length < total;
  const visibleItems =
    filter === "unread" ? items.filter((item) => !item.readAt) : items;

  function changeFilter(next) {
    if (next === filter) return;
    setItems([]);
    setPage(0);
    setError("");
    setLoading(true);
    setFilter(next);
  }

  return (
    <div className="notifications-shell">
      <Navbar showSearch={false} />
      <main id="main-content" tabIndex={-1} className="notifications-page">
        <header className="notifications-heading">
          <div>
            <h1>Your notifications</h1>
            <p>Stay up to date on your offers and activity.</p>
          </div>
          <span className="notifications-count" aria-live="polite">
            {unreadCount} unread
          </span>
          <button
            type="button"
            className="notifications-mark-all"
            onClick={() => void markAllRead()}
            disabled={markingAll || unreadCount === 0}
          >
            {markingAll ? "Marking…" : "Mark all as read"}
          </button>
        </header>

        <div
          className="notifications-filters"
          role="group"
          aria-label="Filter notifications"
        >
          <button
            type="button"
            aria-pressed={filter === "all"}
            onClick={() => changeFilter("all")}
          >
            All
          </button>
          <button
            type="button"
            aria-pressed={filter === "unread"}
            onClick={() => changeFilter("unread")}
          >
            Unread ({unreadCount})
          </button>
        </div>

        {actionError && (
          <p className="notifications-error" role="alert">
            {actionError}
          </p>
        )}

        {error ? (
          <div className="notifications-state" role="alert">
            <p>{error}</p>
            <button type="button" onClick={refresh}>
              Try again
            </button>
          </div>
        ) : loading && items.length === 0 ? (
          <div className="notifications-state" role="status">
            Loading notifications…
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="notifications-state">
            <h2>
              {filter === "unread" ? "You’re all caught up" : "No notifications yet"}
            </h2>
            <p>Updates about your offers and pickup proposals will show up here.</p>
          </div>
        ) : (
          <>
            <h2 className="sr-only">Notification list</h2>
            <ol className="notifications-list">
              {visibleItems.map((notification) => {
                const pending = pendingIds.has(notification.id);
                const title = notificationTitle(notification.type);
                const body = notificationBody(notification);
                const target = notificationTarget(notification);
                return (
                  <li
                    className={`notification-card${notification.readAt ? "" : " notification-card--unread"}`}
                    key={notification.id}
                  >
                    <div className="notification-card__content">
                      <div className="notification-card__heading">
                        <h3>{title}</h3>
                        {!notification.readAt && (
                          <span className="notification-card__unread">
                            Unread
                          </span>
                        )}
                      </div>
                      <p>
                        {body}
                      </p>
                      <time dateTime={notification.createdAt}>
                        {dateLabel(notification.createdAt)}
                      </time>
                    </div>
                    <div className="notification-card__actions">
                      {target !== "/notifications" && (
                        <Link
                          to={target}
                          onClick={() => void markRead(notification)}
                        >
                          {notification.offerId
                            ? "Open current offer"
                            : target.startsWith("/messages/")
                              ? "Open conversation"
                              : target === "/my-reports"
                                ? "View your reports"
                                : target === "/profile"
                                  ? "View your profile"
                                  : "View listing"}
                        </Link>
                      )}
                      {!notification.readAt && (
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => void markRead(notification)}
                        >
                          {pending ? "Saving…" : "Mark as read"}
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
            {hasMore && (
              <button
                type="button"
                className="notifications-load-more"
                disabled={loading}
                onClick={() => {
                  setLoading(true);
                  setError("");
                  setPage((current) => current + 1);
                }}
              >
                {loading ? "Loading…" : "Load older notifications"}
              </button>
            )}
          </>
        )}
      </main>
      <Footer />
    </div>
  );
}
