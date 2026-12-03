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

async function mockProfile(page) {
  const token = Buffer.from(JSON.stringify({
    id: profile.id,
    exp: Math.floor(Date.now() / 1000) + 3600,
  })).toString("base64url");
  await page.addInitScript((value) => localStorage.setItem("token", value), `test.${token}.signature`);
  await page.route("**/api/v1/users/me/listings", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/v1/conversations", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/v1/me/notifications/unread-count", (route) => route.fulfill({ json: { count: 0 } }));
  await page.route(`**${photoUrl}`, (route) => route.fulfill({ contentType: "image/png", body: picture }));
}

test("persists a custom or default photo and bio on both profile views", async ({ page }) => {
  let saved = { ...profile };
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
      return route.fulfill({ status: 204 });
    }
    expect(route.request().method()).toBe("PUT");
    expect(route.request().headers()["content-type"]).toContain("multipart/form-data");
    expect(route.request().postDataBuffer().toString()).toContain('name="file"; filename="avatar.png"');
    saved = { ...saved, profilePictureUrl: photoUrl };
    return route.fulfill({ json: { profilePictureUrl: photoUrl } });
  });
  await page.route("**/api/v1/users/alex/seller-reviews?*", (route) => route.fulfill({ json: {
    sellerName: saved.name,
    sellerBio: saved.aboutYou,
    profilePictureUrl: saved.profilePictureUrl,
    reviews: [],
    reviewCount: 0,
    hasMore: false,
  } }));

  await page.goto("/profile");
  await expect(page.locator(".profile-avatar")).toHaveText("AM");
  await expect(page.getByLabel("About you")).toHaveValue(profile.aboutYou);
  await page.getByLabel("About you").fill("New campus bio");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Change photo" }).click();
  await (await chooser).setFiles({ name: "avatar.png", mimeType: "image/png", buffer: picture });
  await expect(page.getByText("Profile photo updated.")).toBeVisible();
  await expect(page.getByRole("img", { name: "Profile photo" })).toBeVisible();
  await expect(page.getByLabel("About you")).toHaveValue("New campus bio");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Profile updated successfully!")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("About you")).toHaveValue("New campus bio");
  await expect(page.getByRole("img", { name: "Profile photo" })).toBeVisible();

  await page.goto("/sellers/alex");
  const seller = page.getByRole("complementary", { name: "About the seller" });
  await expect(seller.getByRole("img", { name: "Profile photo" })).toBeVisible();
  await expect(seller.getByText("New campus bio")).toBeVisible();
  await expect(page.getByRole("button", { name: "Change photo" })).toHaveCount(0);

  await page.goto("/profile");
  await page.getByRole("button", { name: "Use default photo" }).click();
  await expect(page.getByText("Default profile photo restored.")).toBeVisible();
  await expect(page.locator(".profile-avatar")).toHaveText("AM");
  await page.reload();
  await expect(page.locator(".profile-avatar")).toHaveText("AM");
  await expect(page.getByRole("button", { name: "Use default photo" })).toHaveCount(0);

  await page.goto("/sellers/alex");
  await expect(seller.locator(".seller-profile__avatar")).toHaveText("AM");
  await expect(seller.getByText("New campus bio")).toBeVisible();
});

test("preserves the default photo and reports invalid or failed uploads", async ({ page }) => {
  await mockProfile(page);
  await page.route("**/api/v1/users/me", (route) => route.fulfill({ json: profile }));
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
