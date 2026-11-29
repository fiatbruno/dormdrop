import { test, expect } from "@playwright/test";

const sentAt = "2026-01-01T17:00:00Z";
const conversation = {
  id: "conversation-1",
  currentUserId: "buyer-1",
  participant: { name: "Taylor Rivera", emailVerified: true },
  listing: { id: "listing-1", title: "Desk lamp", price: 12, status: "AVAILABLE" },
  lastMessageAt: sentAt,
  unreadCount: 0,
};

test.beforeEach(async ({ page }) => {
  const payload = Buffer.from(JSON.stringify({
    id: conversation.currentUserId,
    exp: Math.floor(Date.now() / 1000) + 3600,
  })).toString("base64url");
  await page.addInitScript((token) => localStorage.setItem("token", token), `test.${payload}.signature`);
  await page.route("**/api/v1/users/me", (route) => route.fulfill({ json: { name: "Buyer" } }));
  await page.route("**/api/v1/conversations", (route) => route.fulfill({ json: [conversation] }));
  await page.route("**/api/v1/conversations/conversation-1", (route) => route.fulfill({ json: conversation }));
  await page.route("**/api/v1/conversations/conversation-1/messages", (route) => route.fulfill({
    json: [{ id: "message-1", senderId: "seller-1", content: "The lamp is available.", sentAt, readAt: sentAt }],
  }));
  await page.route("**/api/v1/conversations/conversation-1/{pickup-proposals,message-reports/mine}", (route) =>
    route.fulfill({ json: [] }));
  await page.goto("/messages/conversation-1");
});

async function openConfirmation(page) {
  await page.getByRole("button", { name: "Conversation options" }).click();
  await page.getByRole("button", { name: "Block Taylor", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Block Taylor Rivera?" })).toBeVisible();
}

test("confirms a block, preserves history, and restores messaging after unblock", async ({ page }) => {
  const composer = page.getByRole("textbox", { name: "Write a message" });
  const dialog = page.getByRole("dialog");
  await openConfirmation(page);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(composer).toBeEnabled();

  await openConfirmation(page);
  await dialog.getByRole("button", { name: "Block user" }).click();
  await expect(dialog.getByRole("heading", { name: "User blocked" })).toBeVisible();
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(composer).toHaveCount(0);
  await expect(page.getByText("The lamp is available.", { exact: true })).toBeVisible();

  await page.route("**/api/v1/conversations/conversation-1/messages", (route) => route.fulfill({
    json: [
      { id: "message-1", senderId: "seller-1", content: "The lamp is available.", sentAt, readAt: sentAt },
      { id: "message-while-blocked", senderId: "seller-1", content: "A later message.",
        sentAt: new Date(Date.now() + 1000).toISOString(), readAt: sentAt },
    ],
  }));
  await page.reload();
  await expect(page.getByText("You blocked Taylor Rivera. Messaging is unavailable in this browser.")).toBeVisible();
  await expect(page.getByText("A later message.")).toHaveCount(0);
  await page.goto("/profile");
  await page.getByRole("button", { name: "Blocked users" }).click();
  await expect(dialog.getByText("Taylor Rivera", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Unblock Taylor" }).click();
  await expect(dialog.getByRole("heading", { name: "Taylor is unblocked" })).toBeVisible();
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog.getByText("You don’t have any blocked users.")).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();
  await page.goto("/messages/conversation-1");
  await expect(composer).toBeEnabled();

  let submitted;
  await page.route("**/api/v1/conversations/conversation-1/messages", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    submitted = route.request().postDataJSON();
    return route.fulfill({ status: 201, json: {
      id: "message-2", senderId: conversation.currentUserId, content: submitted.content,
      sentAt: new Date().toISOString(),
    } });
  });
  await composer.fill("Is pickup tomorrow possible?");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("Is pickup tomorrow possible?", { exact: true })).toBeVisible();
  expect(submitted).toEqual({ content: "Is pickup tomorrow possible?" });
});

test("shows a storage failure and keeps the block unconfirmed", async ({ page }) => {
  await openConfirmation(page);
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith("dormdrop:blocked-users:")) throw new Error("Storage full");
      return original.call(this, key, value);
    };
  });
  await page.getByRole("button", { name: "Block user" }).click();
  await expect(page.getByRole("dialog").getByRole("alert"))
    .toHaveText("Could not block Taylor Rivera. Please try again.");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("textbox", { name: "Write a message" })).toBeEnabled();
});
