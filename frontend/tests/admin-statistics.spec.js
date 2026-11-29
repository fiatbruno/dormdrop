// @ts-check
import { test, expect } from "@playwright/test";

function tokenForCurrentUser() {
  const payload = Buffer.from(
    JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }),
  ).toString("base64url");
  return `test.${payload}.signature`;
}

test("administrator can view labeled marketplace statistics", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript(
    (token) => localStorage.setItem("token", token),
    tokenForCurrentUser(),
  );
  await page.route("**/api/v1/users/me", (route) =>
    route.fulfill({
      json: {
        id: "admin-1",
        capabilities: ["VIEW_MEMBER_DIRECTORY"],
      },
    }),
  );
  await page.route("**/api/v1/admin/statistics", (route) =>
    route.fulfill({
      json: {
        totalRegisteredUsers: 486,
        availableListings: 248,
        completedTransactions: 64,
      },
    }),
  );

  await page.goto("/admin/statistics");

  await expect(page.getByRole("heading", { name: "Marketplace statistics" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Total registered users" })).toBeVisible();
  await expect(page.getByText("486", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Available listings" })).toBeVisible();
  await expect(page.getByText("248", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Completed transactions" })).toBeVisible();
  await expect(page.getByText("64", { exact: true })).toBeVisible();
  await expect(page.getByText("Transactions confirmed received by the buyer.")).toBeVisible();
  await expect(
    page.getByText(/hidden, removed, reserved, or completed are excluded/),
  ).toBeVisible();

  const cards = page.getByRole("region", { name: "Marketplace counts" });
  const desktopColumns = await cards.evaluate((element) =>
    element.ownerDocument.defaultView.getComputedStyle(element).gridTemplateColumns.split(" ").length,
  );
  expect(desktopColumns).toBe(3);
  await page.setViewportSize({ width: 375, height: 812 });
  const mobileColumns = await cards.evaluate((element) =>
    element.ownerDocument.defaultView.getComputedStyle(element).gridTemplateColumns.split(" ").length,
  );
  expect(mobileColumns).toBe(1);
});

test("statistics show loading and zero completed transactions", async ({ page }) => {
  await page.addInitScript(
    (token) => localStorage.setItem("token", token),
    tokenForCurrentUser(),
  );
  await page.route("**/api/v1/users/me", (route) =>
    route.fulfill({ json: { id: "admin-1", capabilities: ["VIEW_MEMBER_DIRECTORY"] } }),
  );
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  await page.route("**/api/v1/admin/statistics", async (route) => {
    await gate;
    await route.fulfill({ json: { totalRegisteredUsers: 1, availableListings: 2, completedTransactions: 0 } });
  });
  await page.goto("/admin/statistics");
  await expect(page.getByRole("status")).toHaveText("Loading marketplace statistics…");
  release();
  const card = page.locator("article").filter({ has: page.getByRole("heading", { name: "Completed transactions" }) });
  await expect(card.getByText("0", { exact: true })).toBeVisible();
});

test("refresh displays the latest buyer-confirmed transaction count", async ({ page }) => {
  await page.addInitScript(
    (token) => localStorage.setItem("token", token),
    tokenForCurrentUser(),
  );
  await page.route("**/api/v1/users/me", (route) =>
    route.fulfill({ json: { id: "admin-1", capabilities: ["VIEW_MEMBER_DIRECTORY"] } }),
  );
  let completedTransactions = 0;
  await page.route("**/api/v1/admin/statistics", (route) =>
    route.fulfill({ json: { totalRegisteredUsers: 1, availableListings: 2, completedTransactions } }),
  );
  await page.goto("/admin/statistics");
  const card = page.locator("article").filter({ has: page.getByRole("heading", { name: "Completed transactions" }) });
  await expect(card.getByText("0", { exact: true })).toBeVisible();
  completedTransactions = 1;
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(card.getByText("1", { exact: true })).toBeVisible();
});

test("marketplace statistics displays a recoverable error", async ({ page }) => {
  await page.addInitScript(
    (token) => localStorage.setItem("token", token),
    tokenForCurrentUser(),
  );
  await page.route("**/api/v1/users/me", (route) =>
    route.fulfill({
      json: {
        id: "admin-1",
        capabilities: ["VIEW_MEMBER_DIRECTORY"],
      },
    }),
  );
  let shouldFail = true;
  await page.route("**/api/v1/admin/statistics", (route) => {
    return shouldFail
      ? route.fulfill({ status: 500, json: { message: "Statistics unavailable" } })
      : route.fulfill({ json: { totalRegisteredUsers: 1, availableListings: 2, completedTransactions: 0 } });
  });

  await page.goto("/admin/statistics");

  await expect(
    page.getByRole("alert").getByText("Statistics unavailable"),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  shouldFail = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "Completed transactions" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("invalid statistics response displays an error instead of misleading counts", async ({ page }) => {
  await page.addInitScript(
    (token) => localStorage.setItem("token", token),
    tokenForCurrentUser(),
  );
  await page.route("**/api/v1/users/me", (route) =>
    route.fulfill({ json: { id: "admin-1", capabilities: ["VIEW_MEMBER_DIRECTORY"] } }),
  );
  await page.route("**/api/v1/admin/statistics", (route) =>
    route.fulfill({ json: { totalRegisteredUsers: 1, availableListings: 2 } }),
  );
  await page.goto("/admin/statistics");
  await expect(page.getByRole("alert")).toContainText("The statistics response is missing valid counts.");
  await expect(page.getByRole("heading", { name: "Completed transactions" })).toHaveCount(0);
});

test("non-administrators cannot view marketplace statistics", async ({ page }) => {
  await page.addInitScript(
    (token) => localStorage.setItem("token", token),
    tokenForCurrentUser(),
  );
  await page.route("**/api/v1/users/me", (route) =>
    route.fulfill({
      json: {
        id: "student-1",
        capabilities: ["MARKETPLACE"],
      },
    }),
  );
  let statisticsRequested = false;
  await page.route("**/api/v1/admin/statistics", (route) => {
    statisticsRequested = true;
    return route.fulfill({ json: { totalRegisteredUsers: 1, availableListings: 1 } });
  });

  await page.goto("/admin/statistics");

  await expect(page.getByRole("heading", { name: "Access denied" })).toBeVisible();
  expect(statisticsRequested).toBe(false);
});
