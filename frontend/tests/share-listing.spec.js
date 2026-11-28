// @ts-check
import { expect, test } from "@playwright/test";

const makeToken = () => {
  const payload = Buffer.from(
    JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600, id: "buyer-1" }),
  ).toString("base64url");
  return `test.${payload}.signature`;
};

async function mockListingPage(page, listingId = "shared-listing") {
  await page.addInitScript((token) => localStorage.setItem("token", token), makeToken());
  await page.route("**/api/v1/users/me", (route) =>
    route.fulfill({
      status: 200,
      json: {
        id: "buyer-1",
        name: "Test Buyer",
        email: "buyer@augustana.edu",
      },
    }),
  );

  await page.route("**/api/v1/conversations", (route) =>
    route.fulfill({ status: 200, json: [] }),
  );
  await page.route("**/api/v1/home/*/my-offer", (route) =>
    route.fulfill({
      status: 200,
      json: null,
    }),
  );
  await page.route("**/api/v1/me/notifications/unread-count", (route) =>
    route.fulfill({ json: { count: 0 } }),
  );
  await page.route(`**/api/v1/home/${listingId}`, (route) =>
    route.fulfill({
      json: {
        id: listingId,
        title: "Shared desk",
        description: "A useful desk",
        category: "Furniture",
        ownerId: "seller-1",
        price: 35,
        status: "AVAILABLE",
        condition: "Good",
        listingType: "For Sale",
      },
    }),
  );
  await page.route("**/api/v1/home", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/v1/favorites", (route) => route.fulfill({ json: [] }));
}

test("copies the canonical listing URL and confirms success accessibly", async ({
  page,
}) => {
  await mockListingPage(page);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (value) => {
          globalThis.__copiedListingUrl = value;
        },
      },
    });
  });
  await page.goto("/items/shared-listing?campaign=ignored#details");

  await page.getByRole("button", { name: /share listing/i }).click();
  await expect(page.getByText("Listing link copied!")).toBeVisible();
  const copied = await page.evaluate(() => globalThis.__copiedListingUrl);
  const url = new URL(copied);
  expect(url.pathname).toBe("/items/shared-listing");
  expect(url.search).toBe("");
  expect(url.hash).toBe("");
});
test("clipboard failure is announced without claiming the link was copied", async ({
  page,
}) => {
  await mockListingPage(page);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async () => {
          throw new DOMException("Permission denied", "NotAllowedError");
        },
      },
    });
  });
  await page.goto("/items/shared-listing");

  await page.getByRole("button", { name: /share listing/i }).click();
  await expect(page.getByText(/Couldn't copy the link/)).toBeVisible();
  await expect(page.getByText("Listing link copied!")).toHaveCount(0);
});

test("a missing shared listing shows a safe unavailable state", async ({
  page,
}) => {
  await mockListingPage(page);
  await page.route("**/api/v1/home/missing-listing", (route) =>
    route.fulfill({ status: 404, json: { message: "Not found" } }),
  );
  await page.goto("/items/missing-listing");

  await expect(page.getByText(/no longer available or the link is invalid/i)).toBeVisible();
  await expect(page.getByText("A useful desk")).toHaveCount(0);
});

test("a prospective buyer can read seller reviews from a listing", async ({ page }) => {
  await mockListingPage(page);
  await page.route("**/api/v1/users/seller-1/seller-reviews?*", (route) => {
    const firstPage = new URL(route.request().url()).searchParams.get("page") === "0";
    return route.fulfill({ json: {
      sellerName: "Alex Morgan",
      reviews: [{
        rating: firstPage ? 5 : 4,
        comment: firstPage ? "Exactly as described" : "",
        submittedAt: firstPage ? "2025-11-12T21:00:00Z" : "2025-11-11T21:00:00Z",
      }],
      hasMore: firstPage,
    } });
  });

  await page.goto("/items/shared-listing");
  await page.getByRole("link", { name: "View seller reviews" }).click();
  await expect(page.getByRole("heading", { name: "Alex Morgan" })).toBeVisible();
  const reviews = page.getByRole("region", { name: "Seller reviews" });
  await expect(reviews).toContainText("5 out of 5 stars");
  await expect(reviews).toContainText("Exactly as described");

  await reviews.getByRole("link", { name: "Next reviews" }).click();
  await expect(reviews).toContainText("4 out of 5 stars");
  await expect(reviews).not.toContainText("Exactly as described");
  await reviews.getByRole("link", { name: "Previous reviews" }).click();
  await expect(reviews).toContainText("Exactly as described");
});
