import { expect, test } from "@playwright/test";

const photoUrl = "/api/v1/images/profile-test.png";
const picture = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lE8AAAAASUVORK5CYII=",
  "base64",
);
const profile = {
  id: "alex",
  name: "Alex Morgan",
  email: "alex@augustana.edu",
  campus: "Augustana College",
  aboutYou: "Old campus bio",
  emailVerified: true,
  profilePictureUrl: null,
  capabilities: ["MARKETPLACE"],
};

async function mockProfile(page, userId = profile.id) {
  const token = Buffer.from(JSON.stringify({
    id: userId,
    exp: Math.floor(Date.now() / 1000) + 3600,
  })).toString("base64url");
  await page.addInitScript((value) => localStorage.setItem("token", value), `test.${token}.signature`);
  await page.route("**/api/v1/users/me", (route) => route.fulfill({ json: { ...profile, id: userId } }));
  await page.route("**/api/v1/users/me/listings", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/v1/conversations", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/v1/me/notifications/unread-count", (route) => route.fulfill({ json: { count: 0 } }));
  await page.route(`**${photoUrl}`, (route) => route.fulfill({ contentType: "image/png", body: picture }));
}

async function openNavbarProfile(page) {
  const navbar = page.locator(".dormdrop-navbar");
  const toggle = navbar.getByRole("button", { name: "Open navigation" });
  if (await toggle.isVisible()) await toggle.click();
  return navbar.getByRole("link", { name: "Your profile" });
}

test("persists profile edits and updates another account's open seller profile", async ({ page, browser, baseURL }) => {
  let saved = { ...profile };
  let notifyViewer;
  await mockProfile(page);
  await page.route("**/api/v1/users/me", (route) => {
    if (route.request().method() === "PUT") {
      const update = route.request().postDataJSON();
      expect(update).toEqual({ name: "Alex Morgan", aboutYou: "New campus bio" });
      saved = { ...saved, ...update };
    }
    return route.fulfill({ json: saved });
  });
  await page.route("**/api/v1/users/me/profile-picture", (route) => {
    if (route.request().method() === "DELETE") {
      saved = { ...saved, profilePictureUrl: null };
      notifyViewer();
      return route.fulfill({ status: 204 });
    }
    expect(route.request().method()).toBe("PUT");
    expect(route.request().headers()["content-type"]).toContain("multipart/form-data");
    expect(route.request().postDataBuffer().toString()).toContain('name="file"; filename="avatar.png"');
    saved = { ...saved, profilePictureUrl: photoUrl };
    notifyViewer();
    return route.fulfill({ json: { profilePictureUrl: photoUrl } });
  });

  const viewer = await browser.newPage({ baseURL });
  await mockProfile(viewer, "taylor");
  await viewer.route("**/api/v1/users/alex/seller-reviews?*", (route) => route.fulfill({ json: {
    sellerName: saved.name,
    sellerBio: saved.aboutYou,
    profilePictureUrl: saved.profilePictureUrl,
    reviews: [],
    reviewCount: 0,
    hasMore: false,
  } }));
  await viewer.routeWebSocket("**/api/v1/ws", (socket) => {
    socket.onMessage((data) => {
      const frame = String(data);
      if (frame.startsWith("CONNECT\n")) socket.send("CONNECTED\nversion:1.2\nheart-beat:0,0\n\n\0");
      if (frame.startsWith("SUBSCRIBE\n") && frame.includes("destination:/topic/profile-pictures")) {
        const subscription = frame.match(/^id:(.+)$/m)[1];
        let messageId = 0;
        notifyViewer = () => socket.send(
          `MESSAGE\nsubscription:${subscription}\nmessage-id:profile-${++messageId}\ndestination:/topic/profile-pictures\n\nalex\0`,
        );
      }
    });
  });
  await viewer.goto("/sellers/alex");
  const seller = viewer.getByRole("complementary", { name: "About the seller" });
  const viewerNavbarProfile = await openNavbarProfile(viewer);
  await expect(seller.locator(".seller-profile__avatar")).toHaveText("AM");
  await expect.poll(() => Boolean(notifyViewer)).toBe(true);

  await page.goto("/profile");
  const navbarProfile = await openNavbarProfile(page);
  await expect(navbarProfile.locator("svg")).toBeVisible();
  await expect(page.locator(".profile-avatar")).toHaveText("AM");
  await expect(page.getByLabel("About you")).toHaveValue(profile.aboutYou);
  await page.getByLabel("About you").fill("New campus bio");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Change photo" }).click();
  await (await chooser).setFiles({ name: "avatar.png", mimeType: "image/png", buffer: picture });
  await expect(page.getByText("Profile photo updated.")).toBeVisible();
  await expect(page.getByRole("img", { name: "Profile photo" })).toBeVisible();
  await expect(navbarProfile.locator("img")).toHaveJSProperty("naturalWidth", 1);
  await expect(seller.locator(".seller-profile__avatar img[alt='']")).toBeVisible();
  await expect(viewerNavbarProfile.locator("svg")).toBeVisible();
  await expect(page.getByLabel("About you")).toHaveValue("New campus bio");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Profile updated successfully!")).toBeVisible();
  await page.reload();
  await openNavbarProfile(page);
  await expect(page.getByLabel("About you")).toHaveValue("New campus bio");
  await expect(page.getByRole("img", { name: "Profile photo" })).toBeVisible();
  await expect(navbarProfile.locator("img")).toHaveJSProperty("naturalWidth", 1);

  await expect(viewer.getByRole("button", { name: "Change photo" })).toHaveCount(0);

  await page.getByRole("button", { name: "Use default photo" }).click();
  await expect(page.getByText("Default profile photo restored.")).toBeVisible();
  await expect(navbarProfile.locator("svg")).toBeVisible();
  await expect(page.locator(".profile-avatar")).toHaveText("AM");
  await expect(seller.locator(".seller-profile__avatar")).toHaveText("AM");
  await expect(seller.getByText("New campus bio")).toBeVisible();
  await page.reload();
  await expect(page.locator(".profile-avatar")).toHaveText("AM");
  await expect(page.getByRole("button", { name: "Use default photo" })).toHaveCount(0);

  await viewer.close();
});

test("shows the admin's photo in the marketplace and dashboard profile links", async ({ page }) => {
  await mockProfile(page, "admin");
  await page.route("**/api/v1/users/me", (route) => route.fulfill({ json: {
    ...profile,
    id: "admin",
    role: "ADMIN",
    capabilities: ["MARKETPLACE", "VIEW_MEMBER_DIRECTORY"],
    profilePictureUrl: photoUrl,
  } }));
  await page.route("**/api/v1/home", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/v1/favorites", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/v1/admin/statistics", (route) => route.fulfill({ json: {
    totalRegisteredUsers: 1, availableListings: 0, completedTransactions: 0, verifiedMembers: 1,
  } }));
  await page.route("**/api/v1/admin/reports**", (route) => route.fulfill({ json: { items: [], total: 0 } }));

  await page.goto("/home");
  const navbarProfile = await openNavbarProfile(page);
  await expect(navbarProfile.locator("img")).toHaveJSProperty("naturalWidth", 1);
  await expect(page.getByRole("link", { name: "Admin Dashboard" })).toBeVisible();

  await page.goto("/admin/statistics");
  const adminProfile = page.locator(".admin-topbar").getByRole("link", { name: "Your profile" });
  await expect(adminProfile.locator("img")).toHaveJSProperty("naturalWidth", 1);
  await adminProfile.click();
  await expect(page).toHaveURL(/\/profile$/);
});

test("preserves the default photo and reports invalid or failed uploads", async ({ page }) => {
  await mockProfile(page);
  let attempts = 0;
  await page.route("**/api/v1/users/me/profile-picture", (route) => {
    attempts++;
    return route.fulfill({ status: 500, json: {} });
  });
  await page.goto("/profile");
  const photoButton = page.getByRole("button", { name: "Change photo" });
  const input = page.locator('input[type="file"]');

  await expect(photoButton).toBeVisible();
  await input.setInputFiles({ name: "wrong.txt", mimeType: "text/plain", buffer: Buffer.from("text") });
  await expect(page.getByRole("alert")).toContainText("Choose a JPG or PNG image.");
  await input.setInputFiles({ name: "large.png", mimeType: "image/png", buffer: Buffer.alloc(5 * 1024 * 1024 + 1) });
  await expect(page.getByRole("alert")).toContainText("Choose a profile photo up to 5 MB.");
  expect(attempts).toBe(0);

  await input.setInputFiles({ name: "avatar.png", mimeType: "image/png", buffer: picture });
  await expect(page.getByRole("alert")).toContainText("Unable to upload your photo. Please try again.");
  await expect(page.locator(".profile-avatar")).toHaveText("AM");
  await expect(photoButton).toBeEnabled();
  const box = await photoButton.boundingBox();
  expect(box.x + box.width).toBeLessThanOrEqual(await page.evaluate(() => globalThis.innerWidth));
  expect(attempts).toBe(1);
});
