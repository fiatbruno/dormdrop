import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import AdminLayout from "../../components/AdminLayout/AdminLayout";
import ListingImage from "../../components/ListingImage";
import { deleteAdminUser, getAdminUserDetails, sendPolicyWarning, suspendAdminUser } from "../../api/adminUsersApi";
import { suspendMessageReportMember, warnMessageReportMember } from "../../api/reportsApi";
import { POLICY_REASONS, SUSPENSION_DAYS, WARNING_REASONS } from "./moderationOptions";
import "./AdminUserDetails.css";

const deletionReasons = [
  "Repeated severe policy violations",
  "Confirmed fraud, scams, or impersonation",
  "Credible threats or severe harassment",
  "Evading a prior suspension or ban",
  "Other serious policy violation",
];



function displayUserCode(user) {
  if (user.userCode) return user.userCode;
  return /^[0-9a-f]{24}$/i.test(user.id)
    ? `USR-${BigInt(`0x${user.id}`).toString(36).toUpperCase()}`
    : user.id;
}

function formatDate(value) {
  return value ? new Date(value).toLocaleDateString() : "Not available";
}

function statusLabel(value) {
  return value ? value.toLowerCase().replaceAll("_", " ").replace(/^./, (char) => char.toUpperCase()) : "Unknown";
}

function errorMessage(error, fallback) {
  const data = error.response?.data;
  if (typeof data?.message === "string") return data.message;
  if (error.response?.status === 404) return "Account or report not found. It may have been removed.";
  if (error.response?.status === 403) return "Administrator access is required.";
  return fallback;
}

function AccountActionDialog({ user, action, onClose, onSubmit }) {
  const ref = useRef(null);
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [policyReason, setPolicyReason] = useState("");
  const [note, setNote] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [duration, setDuration] = useState(7);
  const [error, setError] = useState("");
  const deleting = action === "delete";
  const suspending = action === "suspend";
  const label = deleting ? "Delete account" : suspending ? "Suspend account" : "Send warning";
  const ready = policyReason && note.trim() && (!deleting || confirmation === "DELETE");

  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  async function submit(event) {
    event.preventDefault();
    if (!ready || busy.current) return;
    busy.current = true;
    setPending(true);
    setError("");
    try {
      await onSubmit(deleting ? { policyReason, internalNote: note.trim(), confirmation }
        : { policyReason, message: note.trim(), ...(suspending ? { durationDays: Number(duration) } : {}) });
    } catch (err) {
      setError(errorMessage(err, "Could not complete this action. Please try again."));
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <dialog ref={ref} className="admin-account-dialog" aria-labelledby="account-action-title"
      onCancel={(event) => { event.preventDefault(); if (!busy.current) onClose(); }}>
      <form onSubmit={submit}>
        <h2 id="account-action-title">{deleting ? "Permanently delete account?" : suspending ? "Suspend account?" : "Send a policy warning"}</h2>
        <p>{user.name || "Member"} · {displayUserCode(user)}</p>
        {deleting && (
          <div className="admin-account-warning">
            <strong>This cannot be undone</strong>
            <p>The account is deleted and associated listings are removed. Record the reason before proceeding.</p>
          </div>
        )}
        {suspending && (
          <label>Duration *
            <select value={duration} onChange={(event) => setDuration(event.target.value)} disabled={pending}>
              {SUSPENSION_DAYS.map((days) => <option value={days} key={days}>{days} {days === 1 ? "day" : "days"}</option>)}
            </select>
          </label>
        )}
        <label>{suspending ? "Reason *" : "Policy reason *"}
          <select value={policyReason} onChange={(event) => setPolicyReason(event.target.value)} required disabled={pending}>
            <option value="">Select a reason</option>
            {(deleting ? deletionReasons : suspending ? POLICY_REASONS : WARNING_REASONS).map((reason) => <option key={reason}>{reason}</option>)}
          </select>
        </label>
        <label>{deleting ? "Internal note *" : "Message to the member *"}
          <textarea value={note} onChange={(event) => setNote(event.target.value)} maxLength={2000} rows={deleting ? 1 : 3}
            required disabled={pending} />
        </label>
        {deleting && (
          <label>Type DELETE to confirm
            <input value={confirmation} onChange={(event) => setConfirmation(event.target.value)}
              autoComplete="off" spellCheck={false} disabled={pending} />
          </label>
        )}
        {error && <p role="alert" className="admin-account-error">{error}</p>}
        <div className="admin-account-dialog-actions">
          <button type="button" onClick={onClose} disabled={pending}>Cancel</button>
          <button type="submit" className={deleting || suspending ? "danger" : "primary"}
            disabled={!ready || pending}>{pending ? "Saving…" : label}</button>
        </div>
      </form>
    </dialog>
  );
}

function AdminUserDetailsContent({ userId }) {
  const navigate = useNavigate();
  const { state } = useLocation();
  const returnState = { returnSearch: state?.returnSearch, returnPage: state?.returnPage };
  const [user, setUser] = useState(null);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [action, setAction] = useState(null);
  const openReportId = user?.openReportId ?? user?.reports.find((report) => report.status === "OPEN")?.id;
  const reviewReportId = openReportId ?? user?.reports[0]?.id;

  useEffect(() => {
    let active = true;
    getAdminUserDetails(userId).then((data) => {
      if (active) setUser(data);
    }).catch((err) => {
      if (active) setError(errorMessage(err, "Could not load this account."));
    });
    return () => { active = false; };
  }, [userId]);

  async function submit(request) {
    if (action === "delete") {
      await deleteAdminUser(userId, request);
      navigate("/admin/users", { replace: true, state: returnState });
      return;
    }

    if (action === "suspend") {
      if (openReportId) await suspendMessageReportMember(openReportId, request);
      else await suspendAdminUser(userId, request);
    } else {
      if (openReportId) await warnMessageReportMember(openReportId, request);
      else await sendPolicyWarning(userId, request);
    }
    setFeedback(action === "suspend" ? "Account suspended." : "Policy warning sent.");
    setAction(null);
    try {
      setUser(await getAdminUserDetails(userId));
    } catch {
      setError("The action succeeded, but the updated profile could not be loaded. Refresh to see the latest status.");
    }
  }

  return (
    <AdminLayout breadcrumb={user ? `Users / ${displayUserCode(user)}` : "Users / User"}>
      <div className="admin-account-detail">
        <div className="admin-page-heading">
          <div>
            <h1>{user?.name || "User account"}</h1>
            {user && <p>{displayUserCode(user)} · Augustana College · Joined {formatDate(user.joinedAt)}</p>}
          </div>
          <Link to="/admin/users" state={returnState} className="admin-back-link"><ArrowLeft size={16} /> Back to users</Link>
        </div>
        {error && <p role="alert" className="admin-account-error">{error}</p>}
        {feedback && <p role="status">{feedback}</p>}
        {!user && !error && <p role="status">Loading user details...</p>}
        {user && (
          <div className="admin-dashboard-grid">
            <section className="admin-card">
              <h2>Account overview</h2>
              <div className="admin-status-row">
                <span className={`admin-status ${user.status.toLowerCase()}`}>{statusLabel(user.status)}</span>
                <span className="admin-status verified">{user.emailVerified ? ".edu verified" : "Unverified"}</span>
              </div>
              <dl className="admin-account-facts">
                <dt>Campus email</dt><dd>{user.maskedEmail || "Not available"}</dd>
                <dt>Campus</dt><dd>Augustana College</dd>
                <dt>Role</dt><dd>{statusLabel(user.role)}</dd>
                <dt>Active listings</dt><dd>{user.activeListings}</dd>
                <dt>Last active</dt><dd>{formatDate(user.lastActiveAt)}</dd>
              </dl>
            </section>
            <section className="admin-card admin-actions-card">
              <h2>Account actions</h2>
              <p>Use the least restrictive action that addresses the confirmed issue.</p>
              <button className="admin-warning-button" type="button" disabled={user.currentAccount}
                onClick={() => setAction("warning")}>Send policy warning</button>
              <button className="admin-suspend-button" type="button"
                disabled={user.currentAccount || user.status === "SUSPENDED"}
                onClick={() => setAction("suspend")}>{user.status === "SUSPENDED" ? "Account suspended" : "Suspend account"}</button>
              <small>Suspension blocks new listings and messages and hides existing active listings.</small>
              <button className="admin-suspend-button" type="button" disabled={user.currentAccount}
                onClick={() => setAction("delete")}>Delete account</button>
              {user.currentAccount && <small>Use your profile to delete your own account.</small>}
            </section>
            <section className="admin-card admin-account-history">
              <h2>Moderation history</h2>
              {user.accountActions?.length > 0 && (
                <ul className="admin-direct-actions">
                  {user.accountActions.map((entry) => (
                    <li key={entry.id}>
                      <strong>{statusLabel(entry.status)} · {entry.reason}</strong>
                      <span>{formatDate(entry.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              )}
              {user.reports.length === 0 ? <p>No message reports for this account.</p> : (
                <ul>{user.reports.map((report) => (
                  <li key={report.id}>
                    <Link to={`/admin/message-reports/${encodeURIComponent(report.id)}`}>{report.reason} · {statusLabel(report.status)}</Link>
                    <span>{formatDate(report.createdAt)}</span>
                  </li>
                ))}</ul>
              )}
            </section>
            <section className="admin-card admin-account-history">
              <h2>Internal notes</h2>
              <p>Open a message report to read or add private notes for the moderation team.</p>
              <Link className="admin-back-link" to={reviewReportId
                ? `/admin/message-reports/${encodeURIComponent(reviewReportId)}`
                : "/admin/message-reports"}>
                {openReportId ? "Review open report" : reviewReportId ? "View report history" : "View reported messages"} →
              </Link>
            </section>
            <section className="admin-card admin-account-history">
              <h2>Listings</h2>
              {user.listings.length === 0 ? <p>No listings for this account.</p> : (
                <ul>{user.listings.map((listing) => (
                  <li key={listing.id}>
                    <ListingImage src={listing.imageUrl} alt="" className="admin-account-listing-image" />
                    <span>{listing.title} · {statusLabel(listing.status)}</span>
                    <Link to={`/items/${encodeURIComponent(listing.id)}`}>Review</Link>
                  </li>
                ))}</ul>
              )}
            </section>
          </div>
        )}
        {action && user && (
          <AccountActionDialog user={user} action={action} onClose={() => setAction(null)} onSubmit={submit} />
        )}
      </div>
    </AdminLayout>
  );
}

export default function AdminUserDetails() {
  const { userId } = useParams();
  return <AdminUserDetailsContent userId={userId} key={userId} />;
}