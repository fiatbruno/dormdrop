import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Ellipsis, Tag } from "lucide-react";
import Navbar from "../../components/Navbar/Navbar";
import Footer from "../../components/Footer/Footer";
import ListingImage from "../../components/ListingImage";
import ProfileAvatar from "../../components/ProfileAvatar/ProfileAvatar";
import useMessaging from "../../hooks/useMessaging";
import {
  getMyReportedMessageIds,
  reportMessage,
  getPickupProposals,
  createPickupProposal,
  respondToPickupProposal,
} from "../../api/messagingApi";
import PickupForm from "../../components/PickupForm/PickupForm";
import Button from "../../components/Button/Button";
import BlockingDialog from "../../components/Blocking/BlockingDialog";
import ExchangeDialog from "../../components/ExchangeDialog/ExchangeDialog";
import ExchangeOverview from "../../components/ExchangeDialog/ExchangeOverview";
import ExchangeFlow from "../../components/ExchangeDialog/ExchangeFlow";
import "./Messages.css";
import OfferNegotiation from "../../components/OfferNegotiation/OfferNegotiation";

const dateLabel = (date) =>
  new Date(date).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
const timeLabel = (date) =>
  date
    ? new Date(date).toLocaleTimeString(undefined, {
        hour: "numeric",
        minute: "2-digit",
      })
    : "";
const pickupTimeLabel = (value) => {
  const date = new Date(`${value}Z`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, {
        timeZone: "UTC",
        weekday: "long",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      }).format(date);
};
function priceLabel(item) {
  if (item.listingType === "Free / Donate") return "Free";
  if (item.listingType === "Trade") return "Trade";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  }).format(item.price);
}

function PickupDetails({ proposal, canRespond, onRespond, onExchange, onSuggest, partner, acceptedOffer }) {
  const [dialog, setDialog] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const status = proposal.status === "REJECTED" ? "Declined" : proposal.status === "ACCEPTED" ? "Pickup time accepted" : "Pending";

  async function respond(decision) {
    if (pending.current) return;
    pending.current = true;
    setSubmitting(true);
    setError("");
    try {
      await onRespond(proposal.id, decision);
      setDialog(decision === "ACCEPTED" ? "accepted" : null);
    }
    catch (err) {
      setError(err.response?.data?.detail || err.response?.data?.message ||
        "Could not save your response. Check the proposal and try again.");
    } finally { pending.current = false; setSubmitting(false); }
  }

  const canDecide = proposal.status === "PENDING" && canRespond && typeof proposal.id === "string";
  const controls = (
    <div className={onSuggest
      ? `exchange-overview__actions${canDecide ? " exchange-overview__actions--pickup" : ""}`
      : "pickup-card__actions"}>
      {canDecide && <Button type="button" className={onSuggest ? "exchange-primary" : undefined}
        disabled={submitting} onClick={() => void respond("ACCEPTED")}>
        {onSuggest ? "Accept pickup time" : "Accept"}
      </Button>}
      {onSuggest && <Button type="button" disabled={submitting} onClick={onSuggest}>Suggest another time</Button>}
      {canDecide && <Button type="button" className={onSuggest ? "exchange-overview__text-button" : undefined}
        disabled={submitting} onClick={() => { setError(""); setDialog("decline"); }}>Decline</Button>}
    </div>
  );
  const responseError = error && !dialog && <p role="alert" className="pickup-card__error">{error}</p>;

  return <>
    {onSuggest ? <>{controls}{responseError}</> : (
      <>
        <p className="pickup-card__status">{status}</p>
        <details>
          <summary>View pickup details →</summary>
          {proposal.meetingNote && <p>{proposal.meetingNote}</p>}
          {canDecide && controls}
          {responseError}
        </details>
      </>
    )}
    {dialog === "decline" && (
      <ExchangeDialog title="Decline this pickup?" busy={submitting} onClose={() => setDialog(null)}>
        <p>{partner ? `${partner} can see your response. ` : ""}You can suggest another time or place in your conversation.</p>
        {error && <p role="alert" className="exchange-error">{error}</p>}
        <div className="exchange-dialog__actions">
          <Button type="button" disabled={submitting} onClick={() => setDialog(null)}>Cancel</Button>
          <Button type="button" className="exchange-danger" disabled={submitting} onClick={() => void respond("REJECTED")}>
            {submitting ? "Declining…" : "Decline proposal"}
          </Button>
        </div>
      </ExchangeDialog>
    )}
    {dialog === "accepted" && (
      <ExchangeDialog title="Pickup time accepted" badge="Time agreed" onClose={() => setDialog(null)}>
        <p>{proposal.meetingPlace}<br /><time dateTime={proposal.timePickUp}>{pickupTimeLabel(proposal.timePickUp)}</time> · Central Time</p>
        <div className="exchange-dialog__callout">
          <strong>Both people can see the details</strong>
          <p>Use your conversation if you need to change the plan.</p>
          {acceptedOffer && <p>The exchange stays open until the buyer confirms they received the item.</p>}
        </div>
        <div className="exchange-dialog__actions exchange-dialog__actions--stacked">
          <Button type="button" className="exchange-primary" onClick={() => { setDialog(null); onExchange(); }}>
            Back to exchange
          </Button>
        </div>
      </ExchangeDialog>
    )}
  </>;
}

export default function Messages() {
  const { conversationId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const [safetyDialog, setSafetyDialog] = useState(null);
  const [reportSelection, setReportSelection] = useState(null);
  const [pickupFormConversation, setPickupFormConversation] = useState(null);
  const [pickupState, setPickupState] = useState({
    id: null,
    proposals: [],
    error: "",
  });
  const pickupRevision = useRef(0);
  const selectedPickupConversation = useRef(conversationId);
  useLayoutEffect(() => { selectedPickupConversation.current = conversationId; }, [conversationId]);
  const [search, setSearch] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [newActivity, setNewActivity] = useState(false);
  const [liveConversation, setLiveConversation] = useState(null);
  const [atBottom, setAtBottom] = useState(true);
  const [reportTarget, setReportTarget] = useState(null);
  const [reportReason, setReportReason] = useState("");
  const [reportDetails, setReportDetails] = useState("");
  const [reportError, setReportError] = useState("");
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportSubmitted, setReportSubmitted] = useState(false);
  const [reportedMessageIds, setReportedMessageIds] = useState([]);
  const [reportedMessageIdsError, setReportedMessageIdsError] = useState("");
  const scroll = useRef(null);
  const composerInput = useRef(null);
  const nearBottom = useRef(true);
  const previous = useRef({ id: null, lastMessage: null, lastPickup: null, sent: 0 });
  const refreshPickups = useCallback(async (current) => {
    if (!current || selectedPickupConversation.current !== current) return;
    const revision = ++pickupRevision.current;
    try {
      const proposals = await getPickupProposals(current);
      if (!Array.isArray(proposals)) throw new Error("Invalid pickup proposals response");
      if (revision === pickupRevision.current && selectedPickupConversation.current === current)
        setPickupState({ id: current, proposals, error: "" });
    } catch {
      if (revision === pickupRevision.current && selectedPickupConversation.current === current)
        setPickupState((previous) => ({ id: current, proposals: previous.id === current ? previous.proposals : [],
          error: "Could not load pickup proposals. Try again." }));
    }
  }, []);
  const chat = useMessaging(conversationId, refreshPickups);
  const participantDeleted = chat.conversation?.participant?.deleted === true;
  const participant = chat.conversation?.participant;
  const messagingBlocked = chat.conversation?.messagingBlocked === true;
  const blockedByYou = chat.conversation?.blockedByYou === true;
  const messagingUnavailable = participantDeleted || messagingBlocked;
  const exchangeOpen = Boolean(conversationId) && !messagingUnavailable && searchParams.get("exchange") === "1";
  const offer = participantDeleted ? null : chat.conversation?.offer;
  const offerAccepted = offer?.status === "ACCEPTED";
  useEffect(() => {
    const revisionRef = pickupRevision;
    // The refresh only updates state after the request settles.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refreshPickups(conversationId);
    return () => {
      revisionRef.current++;
      setPickupFormConversation(null);
    };
  }, [conversationId, refreshPickups]);
  useEffect(() => {
    if (!conversationId) return;
    const refresh = () => void refreshPickups(conversationId);
    const timer = exchangeOpen || offerAccepted || chat.connection !== "Live"
      ? window.setInterval(refresh, 12_000)
      : null;
    window.addEventListener("focus", refresh);
    return () => {
      if (timer !== null) window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [conversationId, exchangeOpen, offerAccepted, chat.connection, refreshPickups]);
  const bottom = () => {
    if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight;
    nearBottom.current = true;
    setAtBottom(true);
    setNewActivity(false);
  };
  useEffect(() => {
    if (chat.loading || !chat.conversation || pickupState.id !== conversationId) return;
    // Enable announcements after the initial history has rendered.
    const frame = requestAnimationFrame(() => setLiveConversation(conversationId));
    return () => cancelAnimationFrame(frame);
  }, [chat.loading, chat.conversation, pickupState.id, conversationId]);

  useEffect(() => {
    const lastMessage = chat.messages.at(-1)?.id;
    const lastPickup = pickupState.id === conversationId ? pickupState.proposals.at(-1)?.id : undefined;
    if (
      previous.current.id !== conversationId ||
      previous.current.sent !== chat.sentVersion ||
      nearBottom.current
    )
      bottom();
    else if ((lastMessage && lastMessage !== previous.current.lastMessage) ||
        (lastPickup && lastPickup !== previous.current.lastPickup)) setNewActivity(true);
    previous.current = { id: conversationId, lastMessage, lastPickup, sent: chat.sentVersion };
  }, [chat.messages, conversationId, chat.sentVersion, pickupState]);
  useEffect(() => {
    let active = true;
    if (!conversationId) return;
    getMyReportedMessageIds(conversationId)
      .then((ids) => {
        if (active) {
          setReportedMessageIds(ids);
          setReportedMessageIdsError("");
        }
      })
      .catch(() => {
        if (active) {
          setReportedMessageIdsError(
            "Previously reported messages could not be checked. The server will prevent duplicate reports.",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [conversationId]);

  const query = search.trim().toLowerCase();
  const conversations = chat.conversations.filter(
    (item) =>
      (!unreadOnly || item.unreadCount > 0) &&
      [item.participant.name, item.listing?.title, item.lastMessagePreview]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(query),
  );
  const unreadCount = chat.conversations.filter(
    (item) => item.unreadCount > 0,
  ).length;
  const item = chat.conversation?.listing;
  const proposals = pickupState.id === conversationId ? pickupState.proposals : [];
  const latestPickup = proposals.reduce((latest, proposal) => {
    if (!latest) return proposal;
    const difference = Date.parse(proposal.timeCreated) - Date.parse(latest.timeCreated);
    return difference > 0 || (difference === 0 && proposal.id > latest.id) ? proposal : latest;
  }, null);
  const acceptedAt =
    offer?.history?.findLast((entry) => entry.action === "ACCEPTED")
      ?.createdAt ||
    offer?.updatedAt ||
    offer?.createdAt;
  const timeline = [
    ...chat.messages.map((message) => ({
      type: "message",
      at: message.sentAt,
      message,
    })),
    ...proposals.map(
      (proposal) => ({ type: "pickup", at: proposal.timeCreated, proposal }),
    ),
    ...(offer
      ? [
          {
            type: "offer",
            at: offer.createdAt || offer.history?.[0]?.createdAt,
          },
        ]
      : []),
    ...(offerAccepted ? [{ type: "accepted", at: acceptedAt }] : []),
  ].sort((a, b) => {
    const first = Date.parse(a.at);
    const second = Date.parse(b.at);
    const firstTime = Number.isFinite(first) ? first : -Infinity;
    const secondTime = Number.isFinite(second) ? second : -Infinity;
    if (firstTime !== secondTime) return firstTime - secondTime;
    const order = { offer: 0, accepted: 1, message: 2, pickup: 3 };
    return order[a.type] - order[b.type];
  });
  const agreedPrice = Number(offer?.amount);
  const formattedAgreedPrice = Number.isFinite(agreedPrice)
    ? new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 2,
      }).format(agreedPrice)
    : "";
  const formattedListingPrice =
    item && Number.isFinite(Number(item.price))
      ? new Intl.NumberFormat("en-US", {
          style: "currency",
          currency: "USD",
          maximumFractionDigits: 2,
        }).format(Number(item.price))
      : "";

  function arrangePickup() {
    setPickupFormConversation(conversationId);
  }

  function openExchange() {
    if (!conversationId || messagingUnavailable) return;
    const next = new URLSearchParams(searchParams);
    next.set("exchange", "1");
    setSearchParams(next);
    void refreshPickups(conversationId);
  }

  function closeExchange() {
    const next = new URLSearchParams(searchParams);
    next.delete("exchange");
    setSearchParams(next, { replace: true });
  }

  async function submitPickup({ location, pickupDateTime, note }) {
    const current = conversationId;
    const proposal = await createPickupProposal(current, {
      meetingPlace: location,
      timePickup: `${pickupDateTime}:00`,
      ...(note && { note }),
    });
    if (selectedPickupConversation.current !== current) return;
    pickupRevision.current++;
    nearBottom.current = true;
    setPickupState((previous) => ({
      id: current,
      proposals: [
        ...(previous.id === current ? previous.proposals.filter((item) => item.id !== proposal.id) : []),
        proposal,
      ],
      error: "",
    }));
    void refreshPickups(current);
  }

  async function respondPickup(proposalId, decision) {
    const current = conversationId;
    try {
      const proposal = await respondToPickupProposal(current, proposalId, decision);
      if (selectedPickupConversation.current !== current) return;
      pickupRevision.current++;
      setPickupState((previous) => previous.id !== current ? previous : {
        ...previous, proposals: previous.proposals.map((item) => item.id === proposal.id ? proposal : item),
      });
      void refreshPickups(current);
    } catch (error) {
      if (error.response?.status === 409) void refreshPickups(current);
      throw error;
    }
  }

  function closeReportDialog() {
    if (reportSubmitting) return;
    setReportTarget(null);
    setReportReason("");
    setReportDetails("");
    setReportError("");
    setReportSubmitted(false);
  }

  async function submitMessageReport(event) {
    event.preventDefault();
    const reason = reportReason.trim();
    if (!reason || !reportDetails.trim()) {
      setReportError(
        !reason && !reportDetails.trim()
          ? "Select a reason and explain what happened before submitting."
          : !reason
            ? "Select a reason before submitting."
            : "Enter what happened before submitting.",
      );
      return;
    }

    setReportSubmitting(true);
    setReportError("");
    try {
      await reportMessage(conversationId, reportTarget.id, {
        reason,
        details: reportDetails.trim() || undefined,
      });
      setReportedMessageIds((ids) => [...ids, reportTarget.id]);
      setReportSubmitted(true);
    } catch (error) {
      setReportError(
        error.response?.status === 409
          ? "You have already reported this message."
          : error.response?.status === 403
            ? "You can't report your own message."
            : error.response?.data?.message ||
              "We couldn't submit your report. Please try again.",
      );
    } finally {
      setReportSubmitting(false);
    }
  }

  const pickupForm = !messagingUnavailable && pickupFormConversation === conversationId && conversationId && (
    <PickupForm key={conversationId} onClose={() => setPickupFormConversation(null)} onSubmit={submitPickup} />
  );

  if (exchangeOpen) {
    const conversation = chat.conversation;
    const partner = conversation?.participant.name;
    const buyer = conversation?.currentUserId === offer?.buyerId;
    const partnerRole = offerAccepted ? (buyer ? "Seller" : "Buyer") : "";
    const ownProposal = conversation?.currentUserId === latestPickup?.idSuggester;
    const proposedBy = ownProposal ? "You" : [partner, partnerRole].filter(Boolean).join(" · ");

    return (
      <div className="messages-shell">
        <Navbar />
        {conversation ? (
          <ExchangeOverview offerId={offerAccepted ? offer.id : null} item={item}
            price={offerAccepted ? formattedAgreedPrice : ""} partner={partner} partnerRole={partnerRole}
            pickup={latestPickup} pickupLabel={latestPickup ? pickupTimeLabel(latestPickup.timePickUp) : ""}
            proposedBy={proposedBy} pickupLoading={pickupState.id !== conversationId}
            pickupError={pickupState.id === conversationId ? pickupState.error : ""}
            onRetryPickup={() => void refreshPickups(conversationId)} onProposePickup={arrangePickup}
            onBack={closeExchange} onComplete={chat.refresh}
            pickupActions={latestPickup && <PickupDetails key={latestPickup.id} proposal={latestPickup}
              canRespond={Boolean(latestPickup.idSuggester) && !ownProposal} partner={partner}
              acceptedOffer={offerAccepted}
              onRespond={respondPickup} onSuggest={arrangePickup} onExchange={() => void refreshPickups(conversationId)} />}
          />
        ) : (
          <main id="main-content" tabIndex={-1} className="exchange-overview">
            <h1>Your exchange</h1>
            {chat.error ? <p role="alert">{chat.error}</p> : <p role="status">Loading exchange…</p>}
            <button type="button" onClick={closeExchange}>View conversation</button>
          </main>
        )}
        {pickupForm}
      </div>
    );
  }

  return (
    <div className="messages-shell">
      <Navbar showSearch={false} />
      <main id="main-content" tabIndex={-1} className="messages-page">
        <header className="messages-heading">
          <div>
            <h1>Messages</h1>
            <p>A good find starts with a conversation.</p>
          </div>
          <div className="messages-heading-actions">
            <span role="status">{chat.connection}</span>
            <button type="button" disabled={!chat.conversation || messagingUnavailable} onClick={openExchange}>
              Your exchange
            </button>
            <button
              type="button"
              onClick={arrangePickup}
              disabled={!chat.conversation || messagingUnavailable}
            >
              Propose pickup
            </button>
            {offerAccepted && !messagingUnavailable && (
              <ExchangeFlow key={offer.id} inConversation offerId={offer.id} pickup={latestPickup}
                itemTitle={item?.title || "Listing unavailable"} price={formattedAgreedPrice}
                partner={chat.conversation.participant.name} onComplete={chat.refresh} />
            )}
          </div>
        </header>
        <div
          className={`messages-workspace ${conversationId ? "has-selection" : ""}`}
        >
          <aside className="messages-sidebar" aria-label="Your conversations">
            <h2>Your conversations</h2>
            <input
              type="search"
              aria-label="Search conversations"
              placeholder="Search conversations…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <div
              className="messages-filters"
              role="group"
              aria-label="Conversation filter"
            >
              <button
                type="button"
                aria-pressed={!unreadOnly}
                onClick={() => setUnreadOnly(false)}
              >
                All
              </button>
              <button
                type="button"
                aria-pressed={unreadOnly}
                onClick={() => setUnreadOnly(true)}
              >
                Unread {unreadCount || ""}
              </button>
            </div>
            {chat.listLoading && (
              <p role="status" className="messages-state">
                Loading conversations…
              </p>
            )}
            {chat.listError && (
              <p role="alert" className="messages-error">
                {chat.listError}
              </p>
            )}
            {!chat.listLoading &&
              !chat.listError &&
              conversations.length === 0 && (
                <p className="messages-state">
                  {query || unreadOnly
                    ? "No matching conversations."
                    : "No conversations yet. Contact a seller to get started."}
                </p>
              )}
            <nav className="messages-conversations" aria-label="Conversations">
              {conversations.map((conversation) => (
                <Link
                  key={conversation.id}
                  to={`/messages/${conversation.id}`}
                  className={`messages-conversation ${conversation.id === conversationId ? "selected" : ""}`}
                  aria-current={
                    conversation.id === conversationId ? "page" : undefined
                  }
                >
                  <ProfileAvatar
                    name={conversation.participant.name}
                    photoUrl={conversation.participant.profilePictureUrl}
                    className="messages-avatar"
                  />
                  <div className="messages-conversation-content">
                    <div className="messages-conversation-top">
                      <strong>{conversation.participant.name}</strong>
                      <time dateTime={conversation.lastMessageAt}>
                        {dateLabel(conversation.lastMessageAt)}
                      </time>
                    </div>
                    <p className="messages-item-title">
                      {conversation.listing?.title || "Listing unavailable"}
                    </p>
                    <p className="messages-preview">
                      {conversation.lastMessagePreview ||
                        "Start the conversation"}
                    </p>
                    {conversation.unreadCount > 0 && (
                      <span className="messages-unread">
                        {conversation.unreadCount} unread
                      </span>
                    )}
                  </div>
                </Link>
              ))}
            </nav>
            <p className="messages-sidebar-note">
              Keep conversations and pickup arrangements on DormDrop.
            </p>
          </aside>
          <section className="messages-chat" aria-label="Selected conversation">
            {!conversationId ? (
              <div className="messages-empty">
                <h2>Select a conversation</h2>
                <p>Your campus finds start here.</p>
              </div>
            ) : (
              <>
                <Link to="/messages" className="messages-back">
                  ← Back to conversations
                </Link>
                {chat.loading ? (
                  <p role="status" className="messages-state">
                    Loading conversation…
                  </p>
                ) : chat.error ? (
                  <div role="alert" className="messages-state">
                    <p>{chat.error}</p>
                    <button type="button" onClick={chat.refresh}>
                      Try again
                    </button>
                  </div>
                ) : (
                  chat.conversation && (
                    <>
                      <header className="messages-chat-heading">
                        <ProfileAvatar
                          name={participant.name}
                          photoUrl={participant.profilePictureUrl}
                          className="messages-avatar"
                        />
                        <div>
                          <h2>{chat.conversation.participant.name}</h2>
                          <p>
                            {chat.conversation.participant.emailVerified
                              ? "Verified college email"
                              : "DormDrop community member"}
                          </p>
                        </div>
                        {!participantDeleted && (
                          <button type="button" className="messages-safety-trigger" aria-label="Conversation options"
                            onClick={() => setSafetyDialog({ id: conversationId, view: "options" })}>
                            <Ellipsis size={20} aria-hidden="true" />
                          </button>
                        )}
                      </header>
                      <div className="messages-listing">
                        {item ? (
                          <>
                            <ListingImage
                              src={item.imageUrl}
                              alt=""
                              fallback={
                                <div className="messages-photo-placeholder">
                                  No photo
                                </div>
                              }
                            />
                            <div>
                              <h3>{item.title}</h3>
                              <p>
                                {priceLabel(item)} · {item.status.toLowerCase()}
                              </p>
                            </div>
                            <Link to={`/items/${item.id}`}>View item</Link>
                            {offerAccepted && (
                              <span className="messages-price-agreed">
                                Price agreed
                              </span>
                            )}
                          </>
                        ) : (
                          <p>
                            Listing unavailable. You can still continue this
                            conversation.
                          </p>
                        )}
                      </div>
                      <div
                        className="messages-thread"
                        ref={scroll}
                        onScroll={() => {
                          const node = scroll.current;
                          nearBottom.current =
                            node.scrollHeight -
                              node.scrollTop -
                              node.clientHeight <
                            90;
                          setAtBottom(nearBottom.current);
                          if (nearBottom.current) setNewActivity(false);
                        }}
                        role="log"
                        aria-live={liveConversation === conversationId && atBottom ? "polite" : "off"}
                        aria-label="Message history"
                      >
                        {pickupState.id === conversationId &&
                          pickupState.error && (
                            <p role="alert" className="messages-error">
                              {pickupState.error}
                              <button type="button" onClick={() => void refreshPickups(conversationId)}>Try again</button>
                            </p>
                          )}
                        {reportSelection === conversationId && (
                          <p className="messages-state" role="status">
                            {chat.messages.some((message) => message.senderId !== chat.conversation.currentUserId &&
                              !reportedMessageIds.includes(message.id))
                              ? "Choose Report next to the message you want to report."
                              : "There are no messages available to report."}
                            {" "}<button type="button" onClick={() => setReportSelection(null)}>Cancel</button>
                          </p>
                        )}
                        {timeline.length === 0 && !messagingUnavailable && (
                          <p className="messages-state">
                            Say hello and ask about the item.
                          </p>
                        )}
                        {timeline.map((event, index) => {
                          const date = Number.isFinite(Date.parse(event.at))
                            ? dateLabel(event.at)
                            : "";
                          const previousDate = Number.isFinite(
                            Date.parse(timeline[index - 1]?.at),
                          )
                            ? dateLabel(timeline[index - 1].at)
                            : "";
                          const showDate = date && date !== previousDate;
                          if (event.type === "pickup") {
                            const proposal = event.proposal;
                            const outgoing =
                              (typeof proposal.idSuggester === "string" &&
                                proposal.idSuggester ===
                                  chat.conversation.currentUserId);
                            const sender = outgoing
                              ? " · Sent by you"
                              : typeof proposal.idSuggester === "string"
                                ? ` · Sent by ${chat.conversation.participant.name}`
                                : "";
                            return (
                              <div
                                key={`pickup-${typeof proposal.id === "string" ? proposal.id : index}`}
                              >
                                {showDate && (
                                  <p className="messages-date">{date}</p>
                                )}
                                <article
                                  className={`pickup-card ${outgoing ? "outgoing" : ""}`}
                                  aria-label="Pickup proposal"
                                >
                                  <p className="pickup-card__eyebrow">
                                    Pickup proposal{sender}
                                  </p>
                                  <h3>{proposal.meetingPlace}</h3>
                                  <p><time dateTime={proposal.timePickUp}>{pickupTimeLabel(proposal.timePickUp)}</time> · Central Time</p>
                                  <PickupDetails
                                    proposal={proposal}
                                    acceptedOffer={offerAccepted}
                                    canRespond={!messagingUnavailable && typeof proposal.idSuggester === "string" && typeof chat.conversation.currentUserId === "string" && !outgoing}
                                    onRespond={respondPickup}
                                    onExchange={openExchange}
                                  />
                                </article>
                              </div>
                            );
                          }
                          if (event.type === "offer")
                            return (
                              <div key={`offer-${offer.id}`}>
                                {showDate && (
                                  <p className="messages-date">{date}</p>
                                )}
                                <OfferNegotiation
                                  offer={offer}
                                  listing={item}
                                  currentUserId={
                                    chat.conversation.currentUserId
                                  }
                                  participant={chat.conversation.participant}
                                  onOfferUpdated={chat.updateOffer}
                                  readOnly={messagingUnavailable}
                                />
                                <Link
                                  to={`/offers/${encodeURIComponent(offer.id)}`}
                                >
                                  View offer details
                                </Link>
                                {["REJECTED", "EXPIRED"].includes(
                                  offer.status,
                                ) &&
                                  item?.id &&
                                  item.status === "AVAILABLE" &&
                                  String(
                                    item.listingType || "",
                                  ).toLowerCase() === "for sale" &&
                                  Number(item.price) > 0 &&
                                  String(chat.conversation.currentUserId) ===
                                    String(offer.buyerId) && (
                                    <Link
                                      to={`/items/${encodeURIComponent(item.id)}`}
                                    >
                                      Make another offer
                                    </Link>
                                  )}
                              </div>
                            );
                          if (event.type === "accepted")
                            return formattedAgreedPrice ? (
                              <div key={`accepted-${offer.id}`}>
                                {showDate && (
                                  <p className="messages-date">{date}</p>
                                )}
                                <article
                                  className="offer-accepted-card"
                                  aria-label="Offer accepted"
                                >
                                  <div className="offer-accepted-card__eyebrow">
                                    <Tag size={15} aria-hidden="true" />
                                    <span>Offer accepted</span>
                                  </div>
                                  <p className="offer-accepted-card__price">
                                    {formattedAgreedPrice}
                                  </p>
                                  <p className="offer-accepted-card__listing-price">
                                    {formattedListingPrice
                                      ? `Listing price ${formattedListingPrice}`
                                      : "Listing price unavailable"}
                                    {" · Campus pickup"}
                                  </p>
                                  <p className="offer-accepted-card__agreement">
                                    You and {chat.conversation.participant.name}{" "}
                                    agreed on {formattedAgreedPrice}. Propose
                                    pickup in chat.
                                  </p>
                                  <p className="offer-accepted-card__note">
                                    Accepting an offer does not mark the item as
                                    sold.
                                  </p>
                                  {!messagingUnavailable && <button
                                    type="button"
                                    className="offer-accepted-card__button"
                                    onClick={arrangePickup}
                                  >
                                    Proposed pickup
                                  </button>}
                                </article>
                              </div>
                            ) : null;
                          const { message } = event;
                          const outgoing =
                            message.senderId ===
                            chat.conversation.currentUserId;
                          return (
                            <div key={`message-${message.id}`}>
                              {showDate && (
                                <p className="messages-date">{date}</p>
                              )}
                              <div
                                className={`messages-message-row ${outgoing ? "outgoing" : "incoming"}`}
                              >
                                <div
                                  className={`messages-bubble ${outgoing ? "outgoing" : "incoming"}`}
                                >
                                  <span className="sr-only">
                                    {outgoing ? "You" : participant.name}:
                                  </span>
                                  <p>{message.content}</p>
                                  <time dateTime={message.sentAt}>
                                    {timeLabel(message.sentAt)}
                                  </time>
                                </div>
                                {!outgoing && !reportedMessageIds.includes(message.id) && (
                                  <button
                                    type="button"
                                    className="messages-report-trigger"
                                    onClick={() => {
                                      setReportSelection(null);
                                      setReportTarget(message);
                                      setReportReason("");
                                      setReportDetails("");
                                      setReportError("");
                                    }}
                                    aria-label="Report message"
                                  >
                                    Report
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      <span role="status" className="sr-only">
                        {newActivity ? "New activity below. Use the New activity button to move to it." : ""}
                      </span>
                      {newActivity && (
                        <button
                          type="button"
                          className="messages-new"
                          onClick={bottom}
                        >
                          New activity ↓
                        </button>
                      )}
                      {messagingBlocked && !participantDeleted ? (
                        <div className="messages-block-notice">
                          <p role="status">{blockedByYou
                            ? `You blocked ${participant.name}. Messaging is unavailable.`
                            : "Messaging is unavailable due to a block."}</p>
                          {blockedByYou && <button type="button" onClick={() => setSafetyDialog({ id: conversationId, view: "list" })}>
                            Blocked users
                          </button>}
                        </div>
                      ) : participantDeleted ? (
                        <p className="messages-state">This account was deleted. You can still read past messages.</p>
                      ) : (
                        <form
                          className="messages-composer"
                          aria-label="Send a message"
                          onSubmit={(event) => {
                            event.preventDefault();
                            void chat.send();
                          }}
                        >
                          {chat.sendError && (
                            <p role="alert" className="messages-error">
                              {chat.sendError}
                            </p>
                          )}
                          <label className="messages-input">
                            <span className="messages-sr-only">
                              Write a message
                            </span>
                            <textarea
                              ref={composerInput}
                              placeholder="Write a message…"
                              value={chat.draft}
                              onChange={(event) =>
                                chat.setDraft(event.target.value)
                              }
                              maxLength={5000}
                              disabled={chat.sending}
                              rows={2}
                            />
                          </label>
                          <button
                            type="submit"
                            disabled={chat.sending || !chat.draft.trim()}
                          >
                            {chat.sending ? "Sending…" : "Send"}
                          </button>
                          <span className="messages-character-count">
                            {chat.draft.length}/5000 · Propose pickups in
                            messages.
                          </span>
                        </form>
                      )}
                    </>
                  )
                )}
              </>
            )}
          </section>
        </div>
      </main>
      {pickupForm}
      {reportedMessageIdsError && conversationId && (
        <p className="messages-error" role="status">{reportedMessageIdsError}</p>
      )}
      {safetyDialog?.id === conversationId && participant && !participantDeleted && (
        <BlockingDialog key={conversationId} initialView={safetyDialog.view} member={participant}
          blockedByYou={blockedByYou} onChange={chat.refresh}
          onClose={() => setSafetyDialog(null)}
          onReport={() => { setSafetyDialog(null); setReportSelection(conversationId); }} />
      )}
      {reportTarget && (
        <div className="messages-report-backdrop">
          <section
            className={`messages-report-dialog${reportSubmitted ? " messages-report-dialog--confirmation" : ""}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="messages-report-title"
          >
            {reportSubmitted ? (
              <div className="messages-report-confirmation">
                <span>Done</span>
                <h2 id="messages-report-title">Report submitted</h2>
                <p>
                  Your report is in the moderation queue. The reported person
                  will not see who reported them.
                </p>
                <button type="button" onClick={closeReportDialog}>
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={submitMessageReport} noValidate>
                <h2 id="messages-report-title">Report a message</h2>
                <p className="messages-report-privacy">
                  Your report is private. The other member will not see who
                  reported them.
                </p>
                <div className="messages-report-selected">
                  <span>Selected message</span>
                  <p>“{reportTarget.content}”</p>
                </div>
                <label className="messages-report-field">
                  <span>
                    Reason <b aria-hidden="true">*</b>
                  </span>
                  <select
                    autoFocus
                    required
                    value={reportReason}
                    onChange={(event) => {
                      setReportReason(event.target.value);
                      setReportError("");
                    }}
                  >
                    <option value="">Select a reason</option>
                    <option value="Harassment or bullying">
                      Harassment or bullying
                    </option>
                    <option value="Threats or intimidation">
                      Threats or intimidation
                    </option>
                    <option value="Scam or fraud">Scam or fraud</option>
                    <option value="Inappropriate content">
                      Inappropriate content
                    </option>
                    <option value="Spam">Spam</option>
                    <option value="Other">Other</option>
                  </select>
                </label>
                <label className="messages-report-field">
                  <span>What happened? <b aria-hidden="true">*</b></span>
                  <input
                    value={reportDetails}
                    onChange={(event) => {
                      setReportDetails(event.target.value);
                      setReportError("");
                    }}
                    maxLength={2000}
                    required
                  />
                </label>
                <p className="messages-report-hint">
                  Include context that will help a moderator review the report.
                </p>
                {reportError && (
                  <p className="messages-report-error" role="alert">
                    {reportError}
                  </p>
                )}
                <div className="messages-report-actions">
                  <button
                    type="button"
                    onClick={closeReportDialog}
                    disabled={reportSubmitting}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={reportSubmitting}
                  >
                    {reportSubmitting ? "Submitting…" : "Submit report"}
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      )}
      <Footer />
    </div>
  );
}
