// @ts-check
import { expect, test } from "@playwright/test";

const makeToken = () => {
  const payload = Buffer.from(
    JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600, id: "buyer-1" }),
  ).toString("base64url");
  return `test.${payload}.signature`;
};

async function mockListingPage(page, listingId = "shared-listing", photos = {}) {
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
        ...photos,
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
      sellerBio: "Keeping good finds on campus.",
      sellerVerified: true,
      memberSince: "2026-09-15T16:00:00Z",
      averageRating: 4.857,
      reviewCount: 21,
      reviews: [{
        rating: firstPage ? 5 : 4,
        comment: firstPage ? "Exactly as described" : "",
        submittedAt: firstPage ? "2025-11-12T21:00:00Z" : "2025-11-11T21:00:00Z",
      }],
      hasMore: firstPage,
    } });
  });
  await page.route("**/api/v1/conversations", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    expect(route.request().postDataJSON()).toEqual({ listingId: "shared-listing" });
    return route.fulfill({ json: { id: "seller-conversation" } });
  });

  await page.goto("/items/shared-listing");
  await page.getByRole("link", { name: "View seller reviews" }).click();
  await expect(page.getByRole("heading", { name: "Alex Morgan" })).toBeVisible();
  await expect(page.getByText("Verified campus seller · Member since September 2026")).toBeVisible();
  const seller = page.getByRole("complementary", { name: "About the seller" });
  await expect(seller).toContainText("Keeping good finds on campus.");
  await expect(seller).toContainText("Based on 21 reviews");
  const reviews = page.getByRole("region", { name: "Reviews from buyers" });
  await expect(reviews).toContainText("4.9 out of 5 · 21 reviews");
  await expect(reviews).toContainText("5 out of 5 stars");
  await expect(reviews).toContainText("Exactly as described");
  await expect(reviews.locator("time")).toHaveAttribute("datetime", "2025-11-12T21:00:00Z");

  const reviewCard = await reviews.boundingBox();
  const sellerCard = await seller.boundingBox();
  const viewportWidth = await page.evaluate(() => globalThis.innerWidth);
  if (viewportWidth <= 700) {
    expect(reviewCard.y).toBeGreaterThanOrEqual(sellerCard.y + sellerCard.height);
    expect(reviewCard.x + reviewCard.width).toBeLessThan(viewportWidth);
  } else {
    expect(reviewCard.x).toBeGreaterThanOrEqual(sellerCard.x + sellerCard.width);
  }

  await reviews.getByRole("link", { name: "Next reviews" }).click();
  await expect(reviews).toContainText("4 out of 5 stars");
  await expect(reviews).toContainText("4.9 out of 5 · 21 reviews");
  await expect(reviews).not.toContainText("Exactly as described");
  await reviews.getByRole("link", { name: "Previous reviews" }).click();
  await expect(reviews).toContainText("Exactly as described");
  await seller.getByRole("button", { name: "Message seller" }).click();
  await expect(page).toHaveURL(/\/messages\/seller-conversation$/);
});

test("seller reviews show loading, failed retrieval, and an empty result on retry", async ({ page }) => {
  await mockListingPage(page);
  let releaseFailure = () => {};
  const pending = new Promise((resolve) => { releaseFailure = () => resolve(undefined); });
  let shouldFail = true;
  await page.route("**/api/v1/users/seller-1/seller-reviews?*", async (route) => {
    if (shouldFail) {
      await pending;
      await route.fulfill({ status: 503, json: {} });
      return;
    }
    await route.fulfill({ json: {
      sellerName: "Alex Morgan", averageRating: null, reviewCount: 0, reviews: [], hasMore: false,
    } });
  });

  await page.goto("/sellers/seller-1");
  const reviews = page.getByRole("region", { name: "Reviews from buyers" });
  await expect(reviews.getByRole("status")).toHaveText("Loading seller reviews…");
  releaseFailure();
  await expect(reviews.getByRole("alert")).toContainText("Could not load seller reviews");
  shouldFail = false;
  await reviews.getByRole("button", { name: "Try again" }).click();
  await expect(reviews).toContainText("0 reviews");
  await expect(reviews).toContainText("No buyer reviews yet.");
  await expect(reviews.getByRole("link", { name: "Next reviews" })).toHaveCount(0);
});

test("buyers hear the photo description and get one position update", async ({ page }) => {
  await mockListingPage(page, "shared-listing", {
    imageUrls: ["/api/v1/images/front.png", "/api/v1/images/back.png"],
    imageDescriptions: ["Scratch on the left leg", ""],
  });
  await page.route("**/api/v1/images/*.png", route => route.fulfill({
    contentType: "image/png",
    body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lE8AAAAASUVORK5CYII=", "base64"),
  }));
  await page.goto("/items/shared-listing");
  const gallery = page.getByRole("region", { name: "Seller photos" });
  await expect(gallery.getByRole("img", { name: "Scratch on the left leg" })).toBeVisible();
  await gallery.getByRole("button", { name: "Next photo" }).click();
  await expect(gallery.getByRole("img", { name: "Shared desk - photo 2" })).toBeVisible();
  await expect(gallery.locator('[aria-live="polite"]')).toHaveText(/2 of 2/);
  await expect(gallery.getByRole("status")).toHaveCount(0);
});
