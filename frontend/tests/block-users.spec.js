import { test, expect } from "@playwright/test";

const sentAt = "2026-01-01T17:00:00Z";
const member = { id: "seller-1", name: "Taylor Rivera", emailVerified: true };
const conversation = {
  id: "conversation-1",
  currentUserId: "buyer-1",
  participant: member,
  listing: { id: "listing-1", title: "Desk lamp", price: 12, status: "AVAILABLE" },
  lastMessageAt: sentAt,
  unreadCount: 0,
};
const block = { id: member.id, name: member.name, blockedAt: new Date().toISOString() };

async function mockMarketplace(page, state) {
  const payload = Buffer.from(JSON.stringify({
    id: conversation.currentUserId,
    exp: Math.floor(Date.now() / 1000) + 3600,
  })).toString("base64url");
  await page.addInitScript((token) => localStorage.setItem("token", token), `test.${payload}.signature`);
  const thread = () => ({ ...conversation, blockedByYou: Boolean(state.ownBlock),
    messagingBlocked: Boolean(state.ownBlock || state.reverseBlock) });
  await page.route("**/api/v1/users/me", (route) => route.fulfill({ json: { name: "Buyer" } }));
  await page.route("**/api/v1/users/me/blocks", (route) =>
    route.fulfill({ json: state.ownBlock ? [block] : [] }));
  await page.route("**/api/v1/users/me/blocks/seller-1", (route) => {
    if (route.request().method() === "POST") {
      if (state.failBlock) return route.fulfill({ status: 500 });
      state.ownBlock = true;
      return route.fulfill({ status: 201, json: block });
    }
    expect(route.request().method()).toBe("DELETE");
    state.ownBlock = false;
    return route.fulfill({ status: 204 });
  });
  await page.route("**/api/v1/conversations", (route) => route.fulfill({ json: [thread()] }));
  await page.route("**/api/v1/conversations/conversation-1", (route) => route.fulfill({ json: thread() }));
  await page.route("**/api/v1/conversations/conversation-1/messages", (route) => {
    if (route.request().method() === "POST") {
      if (state.sendError) return route.fulfill({ status: 403, json: state.sendError });
      if (state.ownBlock || state.reverseBlock) return route.fulfill({ status: 403 });
      state.submitted = route.request().postDataJSON();
      return route.fulfill({ status: 201, json: {
        id: "message-2", senderId: conversation.currentUserId, content: state.submitted.content,
        sentAt: new Date().toISOString(),
      } });
    }
    return route.fulfill({ json: [
      { id: "message-1", senderId: member.id, content: "The lamp is available.", sentAt, readAt: sentAt },
    ] });
  });
  await page.route("**/api/v1/conversations/conversation-1/{pickup-proposals,message-reports/mine}", (route) =>
    route.fulfill({ json: [] }));
}

async function openConfirmation(page) {
  await page.getByRole("button", { name: "Conversation options" }).click();
  await page.getByRole("button", { name: "Block Taylor", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Block Taylor Rivera?" })).toBeVisible();
}

test("blocks through the API and restores messaging after unblocking from Profile", async ({ page }) => {
  const state = {};
  await mockMarketplace(page, state);
  await page.goto("/messages/conversation-1");
  const composer = page.getByRole("textbox", { name: "Write a message" });
  const dialog = page.getByRole("dialog");
  await openConfirmation(page);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  expect(state.ownBlock).toBeUndefined();
  await expect(composer).toBeEnabled();

  await openConfirmation(page);
  await dialog.getByRole("button", { name: "Block user" }).click();
  await expect(dialog.getByRole("heading", { name: "User blocked" })).toBeVisible();
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(composer).toHaveCount(0);
  await expect(page.getByText("The lamp is available.", { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByText("You blocked Taylor Rivera. Messaging is unavailable.")).toBeVisible();
  await page.goto("/profile");
  await page.getByRole("button", { name: "Blocked users" }).click();
  await expect(dialog.getByText("Taylor Rivera", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Unblock Taylor" }).click();
  await expect(dialog.getByRole("heading", { name: "Taylor is unblocked" })).toBeVisible();
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog.getByText("You don’t have any blocked users.")).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();
  await page.goto("/messages/conversation-1");
  await composer.fill("Is pickup tomorrow possible?");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("Is pickup tomorrow possible?", { exact: true })).toBeVisible();
  expect(state.submitted).toEqual({ content: "Is pickup tomorrow possible?" });
});

test("keeps messaging disabled when a reverse block remains and handles live changes", async ({ page }) => {
  const state = { ownBlock: true, reverseBlock: true };
  await mockMarketplace(page, state);
  let messageSocket;
  await page.routeWebSocket("**/api/v1/ws", (socket) => {
    socket.onMessage((frame) => {
      if (frame.startsWith("CONNECT")) socket.send("CONNECTED\nversion:1.2\nheart-beat:0,0\n\n\0");
      if (frame.startsWith("SUBSCRIBE") && frame.includes("/user/queue/messages")) messageSocket = socket;
    });
  });
  await page.goto("/messages/conversation-1");
  await page.getByRole("button", { name: "Blocked users" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Unblock Taylor" }).click();
  await expect(dialog.getByText("You removed your block on Taylor.")).toBeVisible();
  await dialog.getByRole("button", { name: "Done" }).click();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(page.getByText("Messaging is unavailable due to a block.")).toBeVisible();
  const composer = page.getByRole("textbox", { name: "Write a message" });
  await expect(composer).toHaveCount(0);

  await expect.poll(() => Boolean(messageSocket)).toBe(true);
  state.reverseBlock = false;
  messageSocket.send('MESSAGE\nsubscription:sub-0\nmessage-id:block-1\ndestination:/user/queue/messages\n\n{"type":"BLOCK_STATUS_CHANGED"}\0');
  await expect(composer).toBeEnabled();
});

test("shows an API failure and keeps the block unconfirmed", async ({ page }) => {
  await mockMarketplace(page, { failBlock: true });
  await page.goto("/messages/conversation-1");
  await openConfirmation(page);
  await page.getByRole("button", { name: "Block user" }).click();
  await expect(page.getByRole("dialog").getByRole("alert"))
    .toHaveText("Could not block Taylor Rivera. Please try again.");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("textbox", { name: "Write a message" })).toBeEnabled();
});

test("explains an account suspension even after the other user unblocks the sender", async ({ page }) => {
  await mockMarketplace(page, { sendError: {
    code: "MESSAGING_SUSPENDED", message: "Messaging is restricted during your account suspension.",
  } });
  await page.goto("/messages/conversation-1");
  const draft = page.getByRole("textbox", { name: "Write a message" });
  await draft.fill("Is the lamp available?");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("Messaging is restricted during your account suspension. Your draft is still here."))
    .toBeVisible();
  await expect(draft).toHaveValue("Is the lamp available?");
});
