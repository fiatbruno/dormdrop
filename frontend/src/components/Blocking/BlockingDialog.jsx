import { useEffect, useState } from "react";
import { blockUser, getBlockedUsers, unblockUser } from "../../api/messagingApi";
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
  initialView, member, blockedByYou, onChange, onReport, onClose,
}) {
  const [view, setView] = useState(initialView);
  const [changedMember, setChangedMember] = useState(null);
  const [blockList, setBlockList] = useState(null);
  const [reload, setReload] = useState(0);
  const [pending, setPending] = useState(false);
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

  useEffect(() => {
    if (view !== "list") return;
    const controller = new AbortController();
    getBlockedUsers(controller.signal).then((users) => {
      if (!controller.signal.aborted) setBlockList({ users });
    }).catch(() => {
      if (!controller.signal.aborted) setBlockList({ failed: true });
    });
    return () => controller.abort();
  }, [view, reload]);

  async function changeBlock(target, blocking) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      if (blocking) await blockUser(target.id);
      else await unblockUser(target.id);
      await onChange?.();
      setChangedMember(target);
      setView(blocking ? "blocked" : "unblocked");
    } catch (failure) {
      if (blocking && failure.response?.status === 409) {
        await onChange?.();
        setError(`You already blocked ${target.name}.`);
      } else {
        setError(`Could not ${blocking ? "block" : "unblock"} ${target.name}. Please try again.`);
      }
    } finally {
      setPending(false);
    }
  }

  const feedback = error && <p className="blocking-error" role="alert">{error}</p>;

  return (
    <ExchangeDialog title={title} badge={view === "blocked" ? "Done" : undefined}
      className="blocking-dialog" busy={pending} onClose={onClose}>
      {view === "options" && (
        <>
          <p>Choose an action for your conversation with {name}.</p>
          <div className="blocking-actions">
            <button type="button" onClick={onReport}>Report a message</button>
            {member.id && (
              <button type="button" onClick={() => setView(blockedByYou ? "list" : "confirm")}>
                {blockedByYou ? `Unblock ${shortName}` : `Block ${shortName}`}
              </button>
            )}
            <button type="button" className="blocking-text" onClick={onClose}>Cancel</button>
          </div>
        </>
      )}
      {view === "confirm" && (
        <>
          <div className="blocking-callout">
            <strong>They will no longer be able to contact you</strong>
            <p>Existing messages remain available for your records. You can unblock them in settings.</p>
          </div>
          <p>Blocking does not automatically submit a report. You can report a message separately.</p>
          {feedback}
          <div className="blocking-actions blocking-actions--confirm">
            <button type="button" disabled={pending} onClick={onClose}>Cancel</button>
            <button type="button" className="blocking-danger" disabled={pending}
              onClick={() => void changeBlock(member, true)}>
              {pending ? "Blocking…" : "Block user"}
            </button>
          </div>
        </>
      )}
      {view === "blocked" && (
        <>
          <p>{shortName} can no longer contact you. You can manage blocked users in settings.</p>
          <button type="button" className="blocking-primary" onClick={onClose}>Done</button>
        </>
      )}
      {view === "list" && (
        <>
          {!blockList && <p role="status">Loading blocked users…</p>}
          {blockList?.failed && (
            <>
              <p className="blocking-error" role="alert">Could not load blocked users.</p>
              <button type="button" onClick={() => { setBlockList(null); setReload(reload + 1); }}>Try again</button>
            </>
          )}
          {blockList?.users && (
            <p>{blockList.users.length ? "Blocked members cannot contact you." : "You don’t have any blocked users."}</p>
          )}
          {blockList?.users?.map((entry) => (
            <div className="blocking-entry" key={entry.id}>
              <div className="blocking-callout">
                <strong>{entry.name}</strong>
                <p>{dateLabel(entry.blockedAt)} · Campus member</p>
              </div>
              <button type="button" disabled={pending} onClick={() => void changeBlock(entry, false)}>
                Unblock {firstName(entry.name)}
              </button>
            </div>
          ))}
          {feedback}
          <button type="button" className="blocking-text" disabled={pending} onClick={onClose}>Close</button>
        </>
      )}
      {view === "unblocked" && (
        <>
          <p>You removed your block on {shortName}.</p>
          <button type="button" className="blocking-primary"
            onClick={() => { setChangedMember(null); setBlockList(null); setView("list"); }}>
            Done
          </button>
        </>
      )}
    </ExchangeDialog>
  );
}
