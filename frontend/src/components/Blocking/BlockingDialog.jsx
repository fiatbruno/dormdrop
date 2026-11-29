import { useState } from "react";
import ExchangeDialog from "../ExchangeDialog/ExchangeDialog";
import "./BlockingDialog.css";

const firstName = (name) => name.trim().split(/\s+/)[0] || "member";
const dateLabel = (date) => {
  const blocked = new Date(date);
  return blocked.toDateString() === new Date().toDateString()
    ? "Blocked today"
    : `Blocked ${blocked.toLocaleDateString()}`;
};

export default function BlockingDialog({
  initialView, member, block, blocks, available, onBlock, onUnblock, onReport, onClose,
}) {
  const [view, setView] = useState(initialView);
  const [changedMember, setChangedMember] = useState(null);
  const [error, setError] = useState("");
  const name = (changedMember || member)?.name;
  const shortName = name && firstName(name);
  const title = {
    options: "Conversation options",
    confirm: `Block ${name}?`,
    blocked: "User blocked",
    list: "Blocked users",
    unblocked: `${shortName} is unblocked`,
  }[view];

  function changeBlock(action, target, successView) {
    setError("");
    try {
      action(target);
      setChangedMember(target);
      setView(successView);
    } catch {
      setError(`Could not ${successView === "blocked" ? "block" : "unblock"} ${target.name}. Please try again.`);
    }
  }

  const feedback = error && <p className="blocking-error" role="alert">{error}</p>;

  return (
    <ExchangeDialog title={title} badge={view === "blocked" ? "Done" : undefined}
      className="blocking-dialog" onClose={onClose}>
      {view === "options" && (
        <>
          <p>Choose an action for your conversation with {name}.</p>
          <div className="blocking-actions">
            <button type="button" onClick={onReport}>Report a message</button>
            <button type="button" onClick={() => setView(block ? "list" : "confirm")}>
              {block ? `Unblock ${shortName}` : `Block ${shortName}`}
            </button>
            <button type="button" className="blocking-text" onClick={onClose}>Cancel</button>
          </div>
        </>
      )}
      {view === "confirm" && (
        <>
          <div className="blocking-callout">
            <strong>Messaging with {shortName} will be unavailable in this browser</strong>
            <p>Existing messages remain available for your records. You can unblock them in settings.</p>
          </div>
          <p>Blocking does not automatically submit a report. You can report a message separately.</p>
          {feedback}
          <div className="blocking-actions blocking-actions--confirm">
            <button type="button" onClick={onClose}>Cancel</button>
            <button type="button" className="blocking-danger"
              onClick={() => changeBlock(onBlock, member, "blocked")}>Block user</button>
          </div>
        </>
      )}
      {view === "blocked" && (
        <>
          <p>Messaging with {shortName} is disabled in this browser. You can manage blocked users in settings.</p>
          <button type="button" className="blocking-primary" onClick={onClose}>Done</button>
        </>
      )}
      {view === "list" && (
        <>
          {!available ? <p className="blocking-error" role="alert">Could not load blocked users. Check browser storage and try again.</p>
            : blocks.length ? <p>Messaging with blocked members is disabled in this browser.</p>
              : <p>You don’t have any blocked users.</p>}
          {blocks.map((entry) => (
            <div className="blocking-entry" key={entry.id}>
              <div className="blocking-callout">
                <strong>{entry.name}</strong>
                <p>{dateLabel(entry.blockedAt)} · Campus member</p>
              </div>
              <button type="button"
                onClick={() => changeBlock(() => onUnblock(entry.id), entry, "unblocked")}>
                Unblock {firstName(entry.name)}
              </button>
            </div>
          ))}
          {feedback}
          <button type="button" className="blocking-text" onClick={onClose}>Close</button>
        </>
      )}
      {view === "unblocked" && (
        <>
          <p>Messaging with {shortName} is available in this browser again.</p>
          <button type="button" className="blocking-primary"
            onClick={() => { setChangedMember(null); setView("list"); }}>
            Done
          </button>
        </>
      )}
    </ExchangeDialog>
  );
}
