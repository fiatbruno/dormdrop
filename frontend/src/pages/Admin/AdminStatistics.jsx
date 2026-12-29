import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ShieldCheck } from "lucide-react";
import AdminLayout from "../../components/AdminLayout/AdminLayout";
import { getAdminMarketplaceStatistics } from "../../api/adminStatisticsApi";
import { getStaffReportQueue } from "../../api/reportsApi";
import "./AdminStatistics.css";

const count = (value) => Number.isSafeInteger(value) ? new Intl.NumberFormat("en-US").format(value) : "—";
const readable = (value) => String(value || "").toLowerCase().split("_")
  .map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");

export default function AdminStatistics() {
  const [statistics, setStatistics] = useState(null);
  const [reports, setReports] = useState(null);
  const [highPriority, setHighPriority] = useState(null);
  const [inReview, setInReview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reportsError, setReportsError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    getAdminMarketplaceStatistics().then((result) => {
      if (active) { setStatistics(result); setError(""); }
    }).catch((failure) => {
      if (active) {
        setStatistics(null);
        setError(failure.response?.data?.detail || failure.response?.data?.message || failure.message || "Couldn't load marketplace statistics.");
      }
    }).finally(() => { if (active) setLoading(false); });
    Promise.all([
      getStaffReportQueue({ status: "OPEN", page: 0, size: 4 }),
      getStaffReportQueue({ status: "OPEN", priority: "HIGH", page: 0, size: 1 }),
      getStaffReportQueue({ status: "IN_REVIEW", page: 0, size: 1 }),
    ]).then(([queue, high, review]) => {
      if (active) { setReports(queue); setHighPriority(high.total); setInReview(review.total); setReportsError(""); }
    }).catch(() => {
      if (active) { setReports(null); setHighPriority(null); setInReview(null); setReportsError("Couldn't load report cases. Please try again."); }
    });
    return () => { active = false; };
  }, [reload]);

  function refresh() { setLoading(true); setReload((value) => value + 1); }

  return (
    <AdminLayout breadcrumb="Admin / Overview" showSearch={false}>
      <div className="admin-statistics">
        <header className="admin-statistics__heading">
          <div><h1>A safer campus marketplace.</h1><p>Review what needs attention and keep DormDrop useful for your community.</p></div>
          <div className="admin-statistics__actions"><Link to="/staff/reports">Open reports queue</Link><a href="#marketplace-statistics">Statistics</a></div>
        </header>
        {highPriority > 0 && <div className="admin-statistics__warning"><ShieldCheck size={18} /><div><strong>{count(highPriority)} high-priority reports need review</strong><p>Start with potential safety concerns and suspected scams.</p><Link to="/staff/reports?status=OPEN&priority=HIGH">View high-priority open cases</Link></div></div>}
        {error && <div className="admin-statistics__error" role="alert"><p>{error}</p><button onClick={refresh} type="button">Try again</button></div>}
        {loading && <p className="admin-statistics__loading" role="status">Loading marketplace statistics…</p>}
        <section className="admin-statistics__cards" aria-label="Marketplace counts">
          <article><h2>Open reports</h2><strong>{count(reports?.total)}</strong><p>{highPriority === null ? "Report count unavailable" : `${count(highPriority)} high priority`}</p></article>
          <article><h2>Active listings</h2><strong>{count(statistics?.availableListings)}</strong><p>Available and visible in marketplace search</p></article>
          <article><h2>Verified members</h2><strong>{count(statistics?.verifiedMembers)}</strong><p>Campus email verified</p></article>
        </section>
        <section className="admin-statistics__table" aria-labelledby="attention-title">
          <header><h2 id="attention-title">Needs your attention</h2><Link to="/staff/reports?status=all">View all reports</Link></header>
          {reportsError ? <div role="alert" className="admin-statistics__table-state">{reportsError} <button type="button" onClick={refresh}>Try again</button></div> : reports ? (
            reports.items.length ? <div className="admin-statistics__table-scroll"><table><thead><tr><th>Listing</th><th>Seller</th><th>Reason</th><th>Priority</th><th>Reported</th><th>Action</th></tr></thead><tbody>
              {reports.items.map((item) => <tr key={item.caseId}><td>{item.listingTitle || item.referenceNumber || item.caseId}</td><td>{item.sellerName || "Unavailable"}</td><td>{item.reasons?.map(readable).join(", ") || "Unavailable"}</td><td>{readable(item.priority)}</td><td>{item.reportCount} {item.reportCount === 1 ? "report" : "reports"}</td><td><Link to={`/staff/reports/${encodeURIComponent(item.caseId)}`}>Review →</Link></td></tr>)}
            </tbody></table><p className="admin-statistics__table-footer">{reports.items.length} of {count(reports.total)} open cases · Newest first</p></div> : <p className="admin-statistics__table-state">No open report cases.</p>
          ) : <p className="admin-statistics__table-state">Loading report cases…</p>}
        </section>
        <section id="marketplace-statistics" aria-labelledby="statistics-title" className="admin-statistics__market">
          <div className="admin-statistics__market-heading"><div><h2 id="statistics-title">Marketplace statistics</h2><p>Monitor community activity across Augustana College.</p></div><button type="button" onClick={refresh} disabled={loading}>Refresh</button></div>
          <div className="admin-statistics__panels">
            <article><h3>Marketplace activity</h3><p>Current totals</p><dl><div><dt>Total registered users</dt><dd>{count(statistics?.totalRegisteredUsers)}</dd></div><div><dt>Available listings</dt><dd>{count(statistics?.availableListings)}</dd></div><div><dt>Completed transactions</dt><dd>{count(statistics?.completedTransactions)}</dd></div></dl><p>Completed transactions count only buyer-confirmed receipts. Available listings exclude hidden, removed, reserved, or completed listings.</p></article>
            <article><h3>Safety snapshot</h3><dl><div><dt>Open reports</dt><dd>{count(reports?.total)}</dd></div><div><dt>Review queue</dt><dd>{inReview === null ? "—" : `${count(inReview)} in review`}</dd></div></dl><p>Use the report queue to investigate.</p><Link className="admin-statistics__panel-link" to="/staff/reports">Open reports</Link></article>
          </div>
        </section>
      </div>
    </AdminLayout>
  );
}
