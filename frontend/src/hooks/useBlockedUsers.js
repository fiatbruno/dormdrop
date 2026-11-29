import { useCallback, useSyncExternalStore } from "react";
import useAuth from "./useAuth";

const updateEvent = "dormdrop:blocked-users-updated";
const empty = "[]";

function subscribe(listener) {
  window.addEventListener(updateEvent, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(updateEvent, listener);
    window.removeEventListener("storage", listener);
  };
}

function accountKey(token) {
  try {
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    const account = payload.id || payload.sub;
    if (account) return `dormdrop:blocked-users:${account}`;
  } catch {
    // A signed-in account is required to store blocks.
  }
  return null;
}

function parseBlocks(value) {
  const entries = JSON.parse(value);
  if (!Array.isArray(entries)) throw new Error("Invalid blocked users");
  return entries;
}

export default function useBlockedUsers() {
  const { token } = useAuth();
  const key = accountKey(token);
  const read = useCallback(() => {
    if (!key) return null;
    try {
      return localStorage.getItem(key) ?? empty;
    } catch {
      return null;
    }
  }, [key]);
  const snapshot = useSyncExternalStore(subscribe, read);

  let blocks = [];
  let available = snapshot !== null;
  if (available) {
    try {
      blocks = parseBlocks(snapshot);
    } catch {
      available = false;
    }
  }

  function save(update) {
    const latest = read();
    if (latest === null) throw new Error("Blocked users are unavailable");
    localStorage.setItem(key, JSON.stringify(update(parseBlocks(latest))));
    window.dispatchEvent(new Event(updateEvent));
  }

  return {
    available,
    blocks,
    block(member) {
      save((existing) => existing.some((entry) => entry.id === member.id)
        ? existing
        : [...existing, { ...member, blockedAt: new Date().toISOString() }]);
    },
    unblock(id) {
      save((existing) => existing.filter((entry) => entry.id !== id));
    },
  };
}

export function conversationMember(conversation, messages) {
  if (!conversation || conversation.participant.deleted) return null;
  const { offer, currentUserId } = conversation;
  const offerParticipant = offer && (offer.buyerId === currentUserId ? offer.sellerId : offer.buyerId);
  const otherId = conversation.participant.id || offerParticipant ||
    messages.find((message) => message.senderId && message.senderId !== conversation.currentUserId)?.senderId;
  return {
    id: otherId || `conversation:${conversation.id}`,
    conversationId: conversation.id,
    name: conversation.participant.name,
  };
}

export function findBlock(blocks, member) {
  return member && blocks.find((entry) =>
    entry.id === member.id || entry.conversationId === member.conversationId);
}
