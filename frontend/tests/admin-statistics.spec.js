// @ts-check
import { test, expect } from "@playwright/test";

const counts = { totalRegisteredUsers: 500, availableListings: 248, completedTransactions: 64, verifiedMembers: 486 };
const item = { caseId: "case-1", referenceNumber: "RPT-1", listingTitle: "Campus bike", sellerName: "Sam Seller", reasons: ["SUSPECTED_SCAM"], priority: "HIGH", status: "OPEN", reportCount: 2 };

async function setup(page) {
  const payload = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url");
  await page.addInitScript((token) => localStorage.setItem("token", token), `test.${payload}.signature`);
  await page.route("**/api/v1/users/me", (route) => route.fulfill({ json: { id: "admin-1", role: "ADMIN", capabilities: ["VIEW_MEMBER_DIRECTORY", "REVIEW_REPORTS"] } }));
  await page.route("**/api/v1/admin/statistics", (route) => route.fulfill({ json: counts }));
  await page.route("**/api/v1/admin/reports**", (route) => {
    const url = new URL(route.request().url());
    const total = url.searchParams.get("status") === "IN_REVIEW" ? 1 : 2;
    return route.fulfill({ json: { items: [item], total, totalPages: 1, page: 0, size: 4 } });
  });
}

test("overview displays real marketplace counts and links to report reviews", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await setup(page);
  await page.goto("/admin/statistics");
  await expect(page.getByRole("heading", { name: "A safer campus marketplace." })).toBeVisible();
  for (const [label, value] of [["Open reports", "2"], ["Active listings", "248"], ["Verified members", "486"]]) {
    await expect(page.locator("article").filter({ has: page.getByRole("heading", { name: label }) })).toContainText(value);
  }
  await expect(page.getByText("Campus bike")).toBeVisible();
  await expect(page.getByRole("link", { name: "Review →" })).toHaveAttribute("href", "/staff/reports/case-1");
  await expect(page.getByRole("link", { name: "Open reports queue" })).toHaveAttribute("href", "/staff/reports");
  await page.getByRole("link", { name: "Statistics", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Marketplace statistics" })).toBeVisible();
  await expect(page.getByText("Completed transactions", { exact: true })).toBeVisible();
  await expect(page.getByText("64", { exact: true })).toBeVisible();
  await expect(page.getByText(/buyer-confirmed receipts/)).toBeVisible();
  const cards = page.getByRole("region", { name: "Marketplace counts" });
  expect(await cards.evaluate((el) => el.ownerDocument.defaultView.getComputedStyle(el).gridTemplateColumns.split(" ").length)).toBe(3);
  await page.setViewportSize({ width: 375, height: 812 });
  expect(await cards.evaluate((el) => el.ownerDocument.defaultView.getComputedStyle(el).gridTemplateColumns.split(" ").length)).toBe(1);
});

test("overview shows loading, zero counts, and refreshes", async ({ page }) => {
  await setup(page);
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  let completed = 0;
  await page.route("**/api/v1/admin/statistics", async (route) => { await gate; await route.fulfill({ json: { ...counts, completedTransactions: completed } }); });
  await page.goto("/admin/statistics");
  await expect(page.getByRole("status")).toHaveText("Loading marketplace statistics…");
  release();
  await expect(page.locator("dl").first()).toContainText("Completed transactions0");
  completed = 1;
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.locator("dl").first()).toContainText("Completed transactions1");
});

test("errors are displayed and recoverable without fake counts", async ({ page }) => {
  await setup(page);
  let failure = true;
  await page.route("**/api/v1/admin/statistics", (route) => failure
    ? route.fulfill({ status: 500, json: { message: "Statistics unavailable" } })
    : route.fulfill({ json: counts }));
  await page.goto("/admin/statistics");
  await expect(page.getByRole("alert")).toContainText("Statistics unavailable");
  failure = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("486", { exact: true })).toBeVisible();
});

test("invalid statistics response displays an error", async ({ page }) => {
  await setup(page);
  await page.route("**/api/v1/admin/statistics", (route) => route.fulfill({ json: { totalRegisteredUsers: 1, availableListings: 2 } }));
  await page.goto("/admin/statistics");
  await expect(page.getByRole("alert")).toContainText("The statistics response is missing valid counts.");
});

test("non-administrators cannot view marketplace statistics", async ({ page }) => {
  await setup(page);
  await page.route("**/api/v1/users/me", (route) => route.fulfill({ json: { id: "student-1", capabilities: ["MARKETPLACE"] } }));
  let requested = false;
  await page.route("**/api/v1/admin/statistics", (route) => { requested = true; return route.fulfill({ json: counts }); });
  await page.goto("/admin/statistics");
  await expect(page.getByRole("heading", { name: "Access denied" })).toBeVisible();
  const main = page.getByRole("main");
  await expect(main).toHaveCount(1);
  await expect(main.getByRole("alert")).toHaveText("Your account does not have administrator access.");
  expect(requested).toBe(false);
});

test("dashboard links select the requested queue filters", async ({ page }) => {
  await setup(page);
  await page.goto("/admin/statistics");
  await page.getByRole("link", { name: "View high-priority open cases" }).click();
  await expect(page.getByRole("button", { name: "Open", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Priority")).toHaveValue("HIGH");
  await expect(page.getByRole("heading", { name: "Open cases" })).toBeVisible();

  const sidebarToggle = page.getByRole("button", { name: "Open sidebar" });
  if (await sidebarToggle.isVisible()) await sidebarToggle.click();
  await page.getByRole("link", { name: "Overview" }).click();
  const allReportsRequest = page.waitForRequest((request) => {
    const url = new URL(request.url());
    return url.pathname.endsWith("/admin/reports") && url.searchParams.get("size") === "20"
      && !url.searchParams.has("status") && !url.searchParams.has("priority");
  });
  await page.getByRole("link", { name: "View all reports" }).click();
  await allReportsRequest;
  await expect(page.getByRole("button", { name: "All reports", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Priority")).toHaveValue("");
});

test("mobile admin sidebar restores focus and search follows account actions", async ({ page, browserName }) => {
  const tab = browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page);
  await page.route("**/api/v1/admin/users**", (route) =>
    route.fulfill({ json: { items: [], total: 0, totalPages: 0, page: 0 } }));
  await page.goto("/admin/users");
  const toggle = page.getByRole("button", { name: "Open sidebar" });
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Close sidebar" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(toggle).toBeFocused();
  await page.keyboard.press(tab);
  await expect(page.getByRole("link", { name: "View marketplace" })).toBeFocused();
  await page.keyboard.press(tab);
  await expect(page.getByRole("link", { name: "Your profile" })).toBeFocused();
  await page.keyboard.press(tab);
  await expect(page.getByRole("searchbox")).toBeFocused();
});
