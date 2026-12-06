import api from "./client";

export const profilePictureUpdatesTopic = "/topic/profile-pictures";

const path = (id) => `/conversations/${encodeURIComponent(id)}`;

export const startConversation = async (listingId) =>
  (
    await api.post("/conversations", {
      listingId,
    })
  ).data;

export const getConversations = async () =>
  (await api.get("/conversations")).data;

export const getConversation = async (id) => (await api.get(path(id))).data;

export const getMessages = async (id) =>
  (await api.get(`${path(id)}/messages`)).data;

export const getPickupProposals = async (id) =>
  (await api.get(`${path(id)}/pickup-proposals`)).data;

export const createPickupProposal = async (id, proposal) =>
  (await api.post(`${path(id)}/pickup-proposals`, proposal)).data;

export const respondToPickupProposal = async (conversationId, proposalId, decision) =>
  (await api.patch(`${path(conversationId)}/pickup-proposals/${encodeURIComponent(proposalId)}/respond`, null, { params: { decision } })).data;

export const sendMessage = async (id, content) =>
  (await api.post(`${path(id)}/messages`, { content })).data;

export const markRead = async (id) => {
  await api.patch(`${path(id)}/read`);
};

export const reportMessage = async (conversationId, messageId, report) =>
  (
    await api.post(
      `${path(conversationId)}/messages/${encodeURIComponent(messageId)}/reports`,
      report,
    )
  ).data;

export const getMyReportedMessageIds = async (conversationId) =>
  (
    await api.get(
      `${path(conversationId)}/message-reports/mine`,
    )
  ).data;

export function websocketUrl(
  base = api.defaults.baseURL
) {
  const url = new URL(
    base,
    window.location.origin
  );

  url.pathname = `${url.pathname.replace(/\/$/, "")}/ws`;

  url.search = "";
  url.hash = "";

  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";

  return url.href;
}

const blocksPath = "/users/me/blocks";

export const getBlockedUsers = async (signal) => (await api.get(blocksPath, { signal })).data;

export const blockUser = async (id) =>
  (await api.post(`${blocksPath}/${encodeURIComponent(id)}`)).data;

export const unblockUser = async (id) => {
  await api.delete(`${blocksPath}/${encodeURIComponent(id)}`);
};
