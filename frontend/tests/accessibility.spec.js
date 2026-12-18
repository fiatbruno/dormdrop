import { test, expect } from "@playwright/test";

test("login page images have an alt attribute", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  const images = page.locator("img");
  const count = await images.count();
  expect(count).toBeGreaterThan(0);

  for (let index = 0; index < count; index += 1) {
    const image = images.nth(index);
    const src = await image.getAttribute("src");
    // Empty alt text is valid for decorative images; the attribute must exist.
    expect(await image.getAttribute("alt"), `Image ${src} needs an alt attribute`).not.toBeNull();
  }
});

test("authentication fields have labels and no placeholder examples", async ({ page }) => {
  for (const [route, labels] of [
    ["/login", ["Campus Email (.edu)", "Password"]],
    ["/signup", ["Display name", "Campus Email (.edu)", "Password", "Confirm password"]],
  ]) {
    await page.goto(route);
    for (const label of labels) {
      const field = page.getByLabel(label, { exact: true });
      await expect(field).toBeVisible();
      await expect(field).not.toHaveAttribute("placeholder");
    }
    await expect(page.getByLabel("Campus Email (.edu)")).toHaveAccessibleDescription(/edu/);
  }
  await expect(page.getByLabel("Password", { exact: true })).toHaveAccessibleDescription(/8 characters/);
});

test("keyboard users can skip navigation and reopen help", async ({ page, browserName }) => {
  const tab = browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  const skip = page.getByRole("link", { name: "Skip to main content" });
  await page.keyboard.press(tab);
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  await page.keyboard.press(tab);
  await expect(page.getByLabel("Campus Email (.edu)")).toBeFocused();

  await skip.focus();
  await page.keyboard.press(tab);
  await expect(page.getByText("Keyboard help")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText(/Press Tab to move forward/)).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByText(/Press Tab to move forward/)).toBeHidden();
});

test("listing choices use native controls and preserve keyboard selection", async ({ page }) => {
  const payload = Buffer.from(JSON.stringify({
    id: "buyer-1",
    exp: Math.floor(Date.now() / 1000) + 3600,
  })).toString("base64url");
  await page.addInitScript((token) => localStorage.setItem("token", token), `test.${payload}.signature`);
  await page.route("**/api/v1/users/me", (route) =>
    route.fulfill({ json: { id: "buyer-1", capabilities: ["MARKETPLACE"] } }));
  await page.route("**/api/v1/me/notifications/unread-count", (route) => route.fulfill({ json: { count: 0 } }));
  await page.route("**/api/v1/conversations", (route) => route.fulfill({ json: [] }));
  await page.goto("/list-an-item");
  await page.getByRole("combobox", { name: "Category" }).selectOption("Other");
  await expect(page.getByLabel("Your category")).toBeVisible();
  await expect(page.getByLabel("Description")).toBeVisible();
  const types = page.getByRole("group", { name: "Listing type" });
  await types.getByRole("radio", { name: "For sale" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(types.getByRole("radio", { name: "Free / Donate" })).toBeChecked();
  await expect(page.getByLabel("Price (USD)")).toBeDisabled();
  await page.getByRole("combobox", { name: "Campus pickup spot" }).selectOption({ index: 1 });
  await expect(page.getByRole("combobox", { name: "Campus pickup spot" })).not.toHaveValue("");
});


test("photo descriptions follow the photo when a seller removes the cover", async ({ page }) => {
  const payload = Buffer.from(JSON.stringify({
    id: "seller-1",
    exp: Math.floor(Date.now() / 1000) + 3600,
  })).toString("base64url");
  await page.addInitScript(token => localStorage.setItem("token", token), `test.${payload}.signature`);
  const listing = {
    id: "desk", title: "Desk", description: "Wooden desk", category: "Furniture",
    condition: "Good", listingType: "For sale", price: 25, pickupArea: "Olin Center / Main entrance",
    ownerId: "seller-1", status: "AVAILABLE", imageUrls: ["/api/v1/images/old.png"],
    imageDescriptions: ["Front view of the desk"],
  };
  const picture = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lE8AAAAASUVORK5CYII=", "base64",
  );
  await page.route("**/api/v1/**", route => route.fulfill({ json: [] }));
  await page.route("**/api/v1/users/me", route =>
    route.fulfill({ json: { id: "seller-1", capabilities: ["MARKETPLACE"] } }));
  await page.route("**/api/v1/home/desk", route => route.fulfill({ json: listing }));
  await page.route("**/api/v1/images/old.png", route => route.fulfill({ contentType: "image/png", body: picture }));
  await page.route("**/api/v1/images/desk/photos", route => route.fulfill({ json: {} }));
  await page.goto("/edit-listing/desk");
  await expect(page.getByLabel("Cover photo description")).toHaveValue("Front view of the desk");
  await page.locator('input[type="file"]').setInputFiles({
    name: "private-filename.png", mimeType: "image/png", buffer: picture,
  });
  await expect(page.locator(".listing-photo-entry img").last()).toHaveAttribute("alt", "");
  await page.getByLabel("Photo 2 description").fill("Scratch on the left leg");
  await page.getByRole("button", { name: "Remove cover photo" }).click();
  await expect(page.getByLabel("Cover photo description")).toHaveValue("Scratch on the left leg");
  await expect(page.getByRole("img", { name: "Scratch on the left leg" })).toBeVisible();
  await expect(page.getByRole("img", { name: /private-filename/ })).toHaveCount(0);
  const upload = page.waitForRequest("**/api/v1/images/desk/photos");
  await page.getByRole("button", { name: "Save changes" }).click();
  expect((await upload).postData()).toContain('["Scratch on the left leg"]');
});
