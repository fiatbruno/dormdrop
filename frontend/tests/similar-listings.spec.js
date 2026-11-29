import { expect, test } from "@playwright/test";

const listing = {
  id: "desk",
  title: "Campus desk",
  ownerId: "seller",
  category: "Furniture",
  status: "AVAILABLE",
  price: 30,
};
const lamp = { ...listing, id: "lamp", title: "Desk lamp", price: 8 };
const chair = { ...listing, id: "chair", title: "Desk chair", price: 15 };

async function mockItemPage(page, source = listing) {
  const token = Buffer.from(JSON.stringify({
    id: "buyer",
    exp: Math.floor(Date.now() / 1000) + 3600,
  })).toString("base64url");
  await page.addInitScript((value) => localStorage.setItem("token", value), `test.${token}.signature`);
  await page.route("**/api/v1/users/me", (route) => route.fulfill({ json: { id: "buyer" } }));
  await page.route("**/api/v1/conversations", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/v1/me/notifications/unread-count", (route) => route.fulfill({ json: { count: 0 } }));
  await page.route("**/api/v1/favorites", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/v1/home/*/my-offer", (route) => route.fulfill({ json: null }));
  await page.route("**/api/v1/home/desk", (route) => route.fulfill({ json: source }));
  await page.route("**/api/v1/home/lamp", (route) => route.fulfill({ json: lamp }));
  await page.route("**/api/v1/home/lamp/similar", (route) => route.fulfill({ json: [] }));
}

test("loads recommendations and opens their item pages on desktop and mobile", async ({ page }) => {
  await mockItemPage(page);
  let fullCatalogRequests = 0;
  await page.route("**/api/v1/home", (route) => {
    fullCatalogRequests++;
    return route.fulfill({ json: [] });
  });
  await page.route("**/api/v1/home/desk/similar", (route) => route.fulfill({ json: [lamp, chair] }));

  await page.goto("/items/desk");
  const section = page.getByRole("region", { name: "More campus finds" });
  const cards = section.getByRole("article");
  await expect(cards).toHaveCount(2);
  const [first, second] = await Promise.all([cards.nth(0).boundingBox(), cards.nth(1).boundingBox()]);
  const width = await page.evaluate(() => globalThis.innerWidth);
  if (width <= 700) {
    expect(second.y).toBeGreaterThan(first.y);
    expect(first.x + first.width).toBeLessThanOrEqual(width);
  } else {
    expect(second.x).toBeGreaterThan(first.x);
    expect(second.y).toBe(first.y);
  }
  await section.getByRole("link", { name: "Desk lamp", exact: true }).click();
  await expect(page).toHaveURL("/items/lamp");
  await expect(page.getByRole("heading", { name: "Desk lamp", exact: true })).toBeVisible();
  await expect(section.getByText("No similar listings are available right now.")).toBeVisible();
  expect(fullCatalogRequests).toBe(0);
});

test("shows loading, retries after an error, and shows no matches", async ({ page }) => {
  await mockItemPage(page);
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  let requests = 0;
  await page.route("**/api/v1/home/desk/similar", async (route) => {
    if (++requests === 1) {
      await pending;
      return route.fulfill({ status: 500, json: { message: "Unavailable" } });
    }
    return route.fulfill({ json: [] });
  });

  await page.goto("/items/desk");
  const section = page.getByRole("region", { name: "More campus finds" });
  await expect(section.getByRole("status")).toHaveText("Loading similar listings…");
  release();
  await expect(section.getByRole("alert")).toContainText("Couldn’t load similar listings.");
  await section.getByRole("button", { name: "Try again" }).click();
  await expect(section.getByText("No similar listings are available right now.")).toBeVisible();
  await expect(section.getByRole("article")).toHaveCount(0);
});

test("does not ask for recommendations about a seller-hidden listing", async ({ page }) => {
  await mockItemPage(page, { ...listing, sellerHidden: true });
  let requested = false;
  await page.route("**/api/v1/home/desk/similar", (route) => {
    requested = true;
    return route.fulfill({ json: [lamp] });
  });
  await page.goto("/items/desk");
  await expect(page.getByRole("heading", { name: "Campus desk", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "More campus finds" })).toHaveCount(0);
  expect(requested).toBe(false);
});
