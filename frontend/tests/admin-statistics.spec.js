// @ts-check
import { test, expect } from "@playwright/test";

function tokenForCurrentUser() {
  const payload = Buffer.from(
    JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }),
  ).toString("base64url");
  return `test.${payload}.signature`;
}

test("administrator can view labeled marketplace statistics", async ({ page }) => {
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
      },
    }),
  );

  await page.goto("/admin/statistics");

  await expect(page.getByRole("heading", { name: "Marketplace statistics" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Total registered users" })).toBeVisible();
  await expect(page.getByText("486", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Available listings" })).toBeVisible();
  await expect(page.getByText("248", { exact: true })).toBeVisible();
  await expect(
    page.getByText(/hidden, removed, reserved, or completed are excluded/),
  ).toBeVisible();

  const cards = page.getByRole("region", { name: "Marketplace counts" });
  const desktopColumns = await cards.evaluate((element) =>
    element.ownerDocument.defaultView.getComputedStyle(element).gridTemplateColumns.split(" ").length,
  );
  expect(desktopColumns).toBe(2);
  await page.setViewportSize({ width: 375, height: 812 });
  const mobileColumns = await cards.evaluate((element) =>
    element.ownerDocument.defaultView.getComputedStyle(element).gridTemplateColumns.split(" ").length,
  );
  expect(mobileColumns).toBe(1);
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
  await page.route("**/api/v1/admin/statistics", (route) =>
    route.fulfill({ status: 500, json: { message: "Statistics unavailable" } }),
  );

  await page.goto("/admin/statistics");

  await expect(
    page.getByRole("alert").getByText("Statistics unavailable"),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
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
