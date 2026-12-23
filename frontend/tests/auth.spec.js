// @ts-check
import { test, expect } from "@playwright/test";

/**
 * @param {import('@playwright/test').Page} page
 */
const fillSignupForm = async (page) => {
  await page.getByLabel("Display name").fill("Sample User");
  await page.getByLabel("email").fill("sample@augustana.edu");
  await page.getByLabel("Password", { exact: true }).fill("passwordsample");
  await page.getByLabel("Confirm password").fill("passwordsample");
};
/** @param {number} expiresAt */
const makeSessionToken = (expiresAt) => {
  const payload = Buffer.from(JSON.stringify({ exp: expiresAt })).toString(
    "base64url",
  );
  return `test.${payload}.signature`;
};

/** @param {import('@playwright/test').Page} page */
const mockMarketplace = async (page) => {
  await page.route("**/api/v1/users/me", (route) =>
    route.fulfill({
      status: 200,
      json: {
        id: "buyer-1",
        name: "Sample User",
        email: "sample@augustana.edu",
      },
    }),
  );
  await page.route("**/api/v1/conversations", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route("**/api/v1/home", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/v1/favorites", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route("**/api/v1/me/notifications/unread-count", (route) =>
    route.fulfill({ json: { count: 0 } }),
  );
};

/** @param {import('@playwright/test').Page} page */
const openVerificationAfterSignup = async (page) => {
  await page.route("**/api/v1/auth/register", (route) =>
    route.fulfill({ status: 201 }),
  );
  await page.goto("/signup");
  await fillSignupForm(page);
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await expect(page).toHaveURL("/verify-email");
};

test.describe("Authentication", () => {
  test.describe("Login", () => {
    test.beforeEach(async ({ page }) => {
      await page.goto("/login");
    });

    test("signup link opens the registration page", async ({ page }) => {
      await page.getByRole("link", { name: "Create an account" }).click();
      await expect(page).toHaveURL("/signup");
      await expect(
        page.getByRole("heading", { name: "Create your account" }),
      ).toBeVisible();
    });

    test("login rejects a non-campus email", async ({ page }) => {
      await page.getByLabel("email").fill("sample@gmail.com");
      await page.getByLabel("Password", { exact: true }).fill("samplepassword");
      await page.getByRole("button", { name: "Log In" }).click();
      await expect(
        page.getByText("Campus email must end with .edu"),
      ).toBeVisible();
      await expect(page).toHaveURL("/login");
    });

    test("rejected login shows the server error message", async ({ page }) => {
      await page.route("**/api/v1/auth/login", async (route) => {
        await route.fulfill({ status: 401 });
      });

      await page.getByLabel("email").fill("sample@augustana.edu");
      await page.getByLabel("Password", { exact: true }).fill("passwordsample");
      await page.getByRole("button", { name: "Log in" }).click();
      await expect(page.getByText("Invalid email or password")).toBeVisible();
      await expect(page).toHaveURL("/login");
      await expect(page.getByRole("button", { name: "Log In" })).toBeEnabled();
    });

    test("suspended login shows remaining days and allows a later login", async ({ page }) => {
      let suspended = true;
      await page.route("**/api/v1/auth/login", (route) =>
        route.fulfill(suspended
          ? { status: 403, json: { code: "ACCOUNT_SUSPENDED", daysRemaining: 2 } }
          : { json: { token: makeSessionToken(Math.floor(Date.now() / 1000) + 3600) } }),
      );
      await page.route("**/api/v1/users/me", (route) =>
        route.fulfill({ json: { capabilities: ["MARKETPLACE"] } }),
      );
      await mockMarketplace(page);
      await page.getByLabel("email").fill("sample@augustana.edu");
      await page.getByLabel("Password", { exact: true }).fill("passwordsample");
      await page.getByRole("button", { name: "Log In" }).click();

      const dialog = page.getByRole("dialog", { name: "Account suspended" });
      await expect(dialog).toContainText("2 more days or less");
      await expect(dialog).toHaveCSS("border-radius", "12px");
      await expect(dialog).toHaveCSS("background-color", "rgb(255, 255, 255)");
      const bounds = await dialog.boundingBox();
      expect(bounds).not.toBeNull();
      const viewport = page.viewportSize();
      expect(Math.abs(bounds.x + bounds.width / 2 - viewport.width / 2)).toBeLessThan(2);
      expect(Math.abs(bounds.y + bounds.height / 2 - viewport.height / 2)).toBeLessThan(2);
      await expect(page).toHaveURL("/login");
      expect(await page.evaluate(() => localStorage.getItem("token"))).toBeNull();
      await dialog.getByRole("button", { name: "Close" }).click();
      suspended = false;
      await page.getByRole("button", { name: "Log In" }).click();
      await expect(page).toHaveURL("/home");
    });

    test("login prevents another submission while waiting", async ({
      page,
    }) => {
      /** @type {() => void} */
      let releaseResponse = () => {};

      /** @type {Promise<void>} */
      const responseGate = new Promise((resolve) => {
        releaseResponse = () => resolve();
      });

      await page.route("**/api/v1/auth/login", async (route) => {
        await responseGate;
        await route.fulfill({ status: 401 });
      });

      await page.getByLabel("email").fill("sample@augustana.edu");
      await page.getByLabel("Password", { exact: true }).fill("passwordsample");

      await page.getByRole("button", { name: "Log In" }).click();

      await expect(
        page.getByRole("button", { name: "Logging in..." }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Logging in..." }),
      ).toBeDisabled();

      releaseResponse();

      const error = page.getByRole("alert");

      await expect(error).toBeVisible();
      await expect(error).toHaveText("Invalid email or password.");
      await expect(page.getByRole("button", { name: "Log In" })).toBeEnabled();
    });
  });

  test.describe("Signup", () => {
    test.beforeEach(async ({ page }) => {
      await page.goto("/signup");
    });

    test("empty signup form shows required field errors", async ({ page }) => {
      await page.getByRole("button", { name: "Create Account" }).click();
      await expect(page.getByText("Display name is required")).toBeVisible();
      await expect(page.getByText("Enter a valid email address")).toBeVisible();
      await expect(
        page.getByText("Password must be at least 8 characters long"),
      ).toBeVisible();
      await expect(
        page.getByText("Please confirm your password"),
      ).toBeVisible();
      await expect(page).toHaveURL("/signup");
    });

    test("fixing mismatched passwords clears the error", async ({ page }) => {
      await page.getByLabel("Display name").fill("Sample User");
      await page.getByLabel("email").fill("sample@augustana.edu");
      await page.getByLabel("Password", { exact: true }).fill("passwordsample");
      await page.getByLabel("Confirm password").fill("passwordsample2");

      await page.getByRole("button", { name: "Create Account" }).click();
      await expect(page.getByText("Passwords do not match")).toBeVisible();
      await page.getByLabel("confirm password").fill("passwordsample");
      await page.keyboard.press("Tab");
      await expect(page.getByText("Passwords do not match")).toBeHidden();
      await expect(page).toHaveURL("/signup");
    });

    test("successful signup sends the right data", async ({ page }) => {
      await page.route("**/api/v1/auth/register", async (route) => {
        await route.fulfill({ status: 201 });
      });

      await fillSignupForm(page);

      const requestPromise = page.waitForRequest("**/api/v1/auth/register");

      await page.getByRole("button", { name: "Create Account" }).click();

      const request = await requestPromise;
      const data = request.postDataJSON();

      expect(request.method()).toEqual("POST");
      expect(data.email).toEqual("sample@augustana.edu");
      expect(data.name).toEqual("Sample User");
      expect(data.password).toEqual("passwordsample");
      expect(data).not.toHaveProperty("confirmPassword");
      await expect(page).toHaveURL("/verify-email");
    });

    test("an existing email shows a helpful error", async ({ page }) => {
      await page.route("**/api/v1/auth/register", async (route) => {
        await route.fulfill({ status: 409 });
      });

      await fillSignupForm(page);

      await page.getByRole("button", { name: "Create Account" }).click();

      await expect(page.getByRole("alert")).toHaveText(
        "An account with this email already exists. Please log in.",
      );
      await expect(page.getByRole("alert")).toBeVisible();
      await expect(page).toHaveURL("/signup");
      await expect(
        page.getByRole("button", { name: "Create Account" }),
      ).toBeEnabled();
      await expect(page.getByLabel("email")).toHaveValue(
        "sample@augustana.edu",
      );
      await expect(page.getByLabel("Display name")).toHaveValue("Sample User");
    });
  });

  test("logged out user can't open marketplace", async ({ page }) => {
    await page.goto("/home");
    await expect(page).toHaveURL("/login");
    await expect(
      page.getByRole("heading", { name: "Welcome back" }),
    ).toBeVisible();
  });
});

test.describe("Authentication gaps", () => {
  test("password reset explains when the new password matches the old one", async ({ page }) => {
    await page.route("**/api/v1/auth/reset-password", (route) =>
      route.fulfill({
        status: 400,
        json: { message: "Your new password must be different from your current password." },
      }),
    );
    await page.goto("/reset-password?token=valid-reset-token");
    await page.getByLabel("New password", { exact: true }).fill("existing-password");
    await page.getByLabel("Confirm new password").fill("existing-password");
    await page.getByRole("button", { name: "Reset password" }).click();
    await expect(page.getByRole("alert")).toHaveText("Your new password must be different from your current password.");
    await expect(page).toHaveURL(/reset-password/);
  });

  test("password reset sends both password fields and accepts a valid token", async ({
    page,
  }) => {
    await page.route("**/api/v1/auth/reset-password", (route) =>
      route.fulfill({ json: { success: true } }),
    );
    await page.goto("/reset-password?token=valid-reset-token");
    await page
      .getByLabel("New password", { exact: true })
      .fill("new-password-123");
    await page.getByLabel("Confirm new password").fill("new-password-123");

    const requestPromise = page.waitForRequest(
      "**/api/v1/auth/reset-password",
    );
    await page.getByRole("button", { name: "Reset password" }).click();

    const request = await requestPromise;
    expect(request.method()).toBe("POST");
    expect(request.postDataJSON()).toEqual({
      token: "valid-reset-token",
      newPassword: "new-password-123",
      confirmPassword: "new-password-123",
    });
    await expect(page).toHaveURL("/password-updated");
    await expect(
      page.getByRole("heading", { name: "Password updated" }),
    ).toBeVisible();
  });

  test("expired password reset links allow requesting a replacement", async ({
    page,
  }) => {
    await page.route("**/api/v1/auth/reset-password", (route) =>
      route.fulfill({
        status: 400,
        json: { message: "Invalid or expired password reset link." },
      }),
    );
    await page.route("**/api/v1/auth/forgot-password", (route) =>
      route.fulfill({ json: { message: "If an account exists, a link will be sent." } }),
    );

    await page.goto("/reset-password?token=expired-reset-token");
    await page
      .getByLabel("New password", { exact: true })
      .fill("new-password-123");
    await page.getByLabel("Confirm new password").fill("new-password-123");
    await page.getByRole("button", { name: "Reset password" }).click();

    await expect(page).toHaveURL("/password-reset-expired");
    await expect(
      page.getByRole("heading", { name: "Password reset link expired" }),
    ).toBeVisible();

    await page.getByLabel("Campus email").fill(" SAMPLE@Augustana.edu ");
    const requestPromise = page.waitForRequest(
      "**/api/v1/auth/forgot-password",
    );
    await page
      .getByRole("button", { name: "Send a new password reset link" })
      .click();

    const request = await requestPromise;
    expect(request.method()).toBe("POST");
    expect(request.postDataJSON()).toEqual({
      email: "sample@augustana.edu",
    });
    await expect(page.getByRole("status")).toHaveText(
      "If a verified account exists, a new password-reset link will be sent.",
    );
  });

  test("empty login is rejected without sending credentials", async ({
    page,
  }) => {
    /** @type {import('@playwright/test').Request[]} */
    const requests = [];
    await page.route("**/api/v1/auth/login", (route) => {
      requests.push(route.request());
      return route.fulfill({ status: 401 });
    });
    await page.goto("/login");
    await page.getByRole("button", { name: "Log In", exact: true }).click();
    await expect(
      page.getByText("Enter a valid email address", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("Password is required", { exact: true }),
    ).toBeVisible();
    expect(requests).toHaveLength(0);
  });

  test("login sends trimmed credentials, persists its session, and survives reload", async ({
    page,
  }) => {
    const token = makeSessionToken(Math.floor(Date.now() / 1000) + 3600);
    await mockMarketplace(page);
    await page.route("**/api/v1/auth/login", (route) =>
      route.fulfill({ json: { token } }),
    );
    await page.goto("/login");
    await page.getByLabel("email").fill("  sample@augustana.edu  ");
    await page.getByLabel("Password", { exact: true }).fill("passwordsample");
    const requestPromise = page.waitForRequest("**/api/v1/auth/login");
    await page.getByRole("button", { name: "Log In", exact: true }).click();
    const request = await requestPromise;
    expect(request.method()).toBe("POST");
    expect(request.postDataJSON()).toEqual({
      email: "sample@augustana.edu",
      password: "passwordsample",
    });
    await expect(page).toHaveURL("/home");
    await expect(
      page.getByRole("searchbox", { name: "Search the marketplace" }),
    ).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("token"))).toBe(
      token,
    );
    await page.reload();
    await expect(
      page.getByRole("searchbox", { name: "Search the marketplace" }),
    ).toBeVisible();
    await expect(page).toHaveURL("/home");
  });

  test("login returns a verified user to the shared item they requested", async ({
    page,
  }) => {
const token = makeSessionToken(Math.floor(Date.now() / 1000) + 3600);
    await mockMarketplace(page);
    await page.route("**/api/v1/auth/login", (route) =>
      route.fulfill({ json: { token } }),
    );
    await page.route("**/api/v1/home/shared-item/my-offer", (route) =>
      route.fulfill({
        status: 200,
        json: null,
      }),
    );
    await page.route("**/api/v1/home/shared-item", (route) =>
      route.fulfill({
        json: {
          id: "shared-item",
          title: "Shared listing",
          category: "Furniture",
          price: 25,
          status: "AVAILABLE",
          condition: "Good",
          description: "A listing shared with you.",
        },
      }),
    );
    await page.goto("/items/shared-item?source=share#details");
    await expect(page).toHaveURL("/login");
    await page.getByLabel("email").fill("sample@augustana.edu");
    await page.getByLabel("Password", { exact: true }).fill("passwordsample");
    await page.getByRole("button", { name: "Log In" }).click();

    await expect(page).toHaveURL("/items/shared-item?source=share#details");
    await expect(
      page.getByRole("heading", { name: "Shared listing" }),
    ).toBeVisible();
  });

  test("a shared item does not bypass backend verification denial", async ({
    page,
  }) => {
    let listingRequests = 0;
    await page.route("**/api/v1/auth/login", (route) =>
      route.fulfill({
        status: 403,
        json: { message: "Please verify your email before logging in." },
      }),
    );
    await page.route("**/api/v1/home/shared-item", (route) => {
      listingRequests += 1;
      return route.fulfill({
        json: { id: "shared-item", title: "Private shared listing" },
      });
    });

    await page.goto("/items/shared-item");
    await expect(page).toHaveURL("/login");
    await page.getByLabel("email").fill("unverified@augustana.edu");
    await page.getByLabel("Password", { exact: true }).fill("passwordsample");
    await page.getByRole("button", { name: "Log In", exact: true }).click();

    await expect(page.getByRole("alert")).toHaveText(
      "Please verify your email before logging in.",
    );
    await expect(page).toHaveURL("/login");
    expect(await page.evaluate(() => localStorage.getItem("token"))).toBeNull();
    expect(listingRequests).toBe(0);
  });

  test("a failed login can be corrected and retried successfully", async ({
    page,
  }) => {
    const token = makeSessionToken(Math.floor(Date.now() / 1000) + 3600);
    await mockMarketplace(page);
    let attempts = 0;
    await page.route("**/api/v1/auth/login", (route) => {
      attempts += 1;
      return attempts === 1
        ? route.fulfill({ status: 401 })
        : route.fulfill({ json: { token } });
    });
    await page.goto("/login");
    await page.getByLabel("email").fill("sample@augustana.edu");
    await page.getByLabel("Password", { exact: true }).fill("wrong-password");
    await page.getByRole("button", { name: "Log In", exact: true }).click();
    await expect(page.getByRole("alert")).toHaveText(
      "Invalid email or password.",
    );
    await expect(page.getByLabel("email")).toHaveValue("sample@augustana.edu");
    await page.getByLabel("Password", { exact: true }).fill("passwordsample");
    await page.getByRole("button", { name: "Log In", exact: true }).click();
    await expect(page).toHaveURL("/home");
    expect(attempts).toBe(2);
  });

  for (const [label, token] of [
    ["malformed", "not-a-token"],
    ["expired", makeSessionToken(1)],
  ]) {
    test(`${label} login tokens do not establish a session`, async ({
      page,
    }) => {
      await page.route("**/api/v1/auth/login", (route) =>
        route.fulfill({ json: { token } }),
      );
      await page.goto("/login");
      await page.getByLabel("email").fill("sample@augustana.edu");
      await page.getByLabel("Password", { exact: true }).fill("passwordsample");
      await page.getByRole("button", { name: "Log In", exact: true }).click();
      await expect(page.getByRole("alert")).toBeVisible();
      await expect(page).toHaveURL("/login");
      expect(
        await page.evaluate(() => localStorage.getItem("token")),
      ).toBeNull();
    });

    test(`${label} stored sessions are cleared before opening protected pages`, async ({
      page,
    }) => {
      await page.addInitScript((value) => {
        localStorage.setItem("token", value);
        localStorage.setItem("user", JSON.stringify({ name: "Old user" }));
      }, token);
      await page.goto("/home");
      await expect(page).toHaveURL("/login");
      expect(
        await page.evaluate(() => [
          localStorage.getItem("token"),
          localStorage.getItem("user"),
        ]),
      ).toEqual([null, null]);
    });
  }

  for (const path of [
    "/",
    "/profile",
    "/saved-item",
    "/list-an-item",
    "/items/sample",
    "/edit-listing/sample",
    "/messages",
    "/messages/sample",
    "/notifications",
  ]) {
    test(`logged-out access to ${path} redirects to login`, async ({
      page,
    }) => {
      await page.goto(path);
      await expect(page).toHaveURL("/login");
      await expect(
        page.getByRole("heading", { name: "Welcome back" }),
      ).toBeVisible();
    });
  }

  for (const [field, value, message] of [
    ["email", "not-an-email", "Enter a valid email address"],
    ["email", "sample@gmail.com", "Campus email must end with .edu"],
    ["Password", "1234567", "Password must be at least 8 characters long"],
  ]) {
    test(`signup rejects ${value} without a registration request`, async ({
      page,
    }) => {
      /** @type {import('@playwright/test').Request[]} */
      const requests = [];
      await page.route("**/api/v1/auth/register", (route) => {
        requests.push(route.request());
        return route.fulfill({ status: 201 });
      });
      await page.goto("/signup");
      await fillSignupForm(page);
      await page.getByLabel(field, { exact: field === "Password" }).fill(value);
      if (field === "Password")
        await page.getByLabel("Confirm password").fill(value);
      await page
        .getByRole("button", { name: "Create account", exact: true })
        .click();
      await expect(page.getByText(message, { exact: true })).toBeVisible();
      await expect(page).toHaveURL("/signup");
      expect(requests).toHaveLength(0);
    });
  }

  test("signup accepts the eight-character password boundary and trims email", async ({
    page,
  }) => {
    await page.route("**/api/v1/auth/register", (route) =>
      route.fulfill({ status: 201 }),
    );
    await page.goto("/signup");
    await fillSignupForm(page);
    await page.getByLabel("email").fill("  sample@augustana.edu  ");
    await page.getByLabel("Password", { exact: true }).fill("12345678");
    await page.getByLabel("Confirm password").fill("12345678");
    const requestPromise = page.waitForRequest("**/api/v1/auth/register");
    await page
      .getByRole("button", { name: "Create account", exact: true })
      .click();
    expect((await requestPromise).postDataJSON()).toEqual({
      name: "Sample User",
      email: "sample@augustana.edu",
      password: "12345678",
    });
    await expect(page).toHaveURL("/verify-email");
    await expect(
      page.getByText("sample@augustana.edu", { exact: true }),
    ).toBeVisible();
  });

  for (const failure of ["server", "network"]) {
    test(`signup recovers from a ${failure} failure and allows retry`, async ({
      page,
    }) => {
      let attempts = 0;
      await page.route("**/api/v1/auth/register", (route) => {
        attempts += 1;
        if (attempts > 1) return route.fulfill({ status: 201 });
        return failure === "network"
          ? route.abort()
          : route.fulfill({ status: 500 });
      });
      await page.goto("/signup");
      await fillSignupForm(page);
      await page
        .getByRole("button", { name: "Create account", exact: true })
        .click();
      await expect(page.getByRole("alert")).toHaveText(
        "Unable to create your account. Please try again.",
      );
      await expect(page.getByLabel("email")).toHaveValue(
        "sample@augustana.edu",
      );
      await expect(
        page.getByRole("button", { name: "Create account", exact: true }),
      ).toBeEnabled();
      await page
        .getByRole("button", { name: "Create account", exact: true })
        .click();
      await expect(page).toHaveURL("/verify-email");
      expect(attempts).toBe(2);
    });
  }

  test("verification without signup state disables resend and offers navigation", async ({
    page,
  }) => {
    await page.goto("/verify-email");
    await expect(
      page.getByRole("button", { name: "Resend verification email" }),
    ).toBeDisabled();
    await page.getByRole("button", { name: "Use a different email" }).click();
    await expect(page).toHaveURL("/signup");
    await page.goto("/verify-email");
    await page
      .getByRole("button", { name: "Already verified? Continue" })
      .click();
    await expect(page).toHaveURL("/login");
  });

  test("resend uses the signup email and recovers from failure", async ({
    page,
  }) => {
    let attempts = 0;
    await page.route("**/api/v1/auth/resend-verification", (route) => {
      expect(route.request().method()).toBe("POST");
      expect(route.request().postDataJSON()).toEqual({
        email: "sample@augustana.edu",
      });
      attempts += 1;
      return route.fulfill({ status: attempts === 1 ? 500 : 200 });
    });
    await openVerificationAfterSignup(page);
    const resend = page.getByRole("button", {
      name: "Resend verification email",
    });
    await resend.click();
    await expect(page.getByRole("alert")).toHaveText(
      "Unable to process the request. Please try again later.",
    );
    await expect(resend).toBeEnabled();
    await resend.click();
    await expect(page.getByRole("status")).toHaveText(
      "If your account needs verification, a new link will be sent.",
    );
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(resend).toBeEnabled();
    expect(attempts).toBe(2);
  });

  test("expired verification links allow requesting a replacement", async ({
    page,
  }) => {
    await page.route("**/api/v1/auth/resend-verification", (route) =>
      route.fulfill({ status: 200 }),
    );
    await page.goto("/verification-expired");
    const resend = page.getByRole("button", {
      name: "Request a New Verification Link",
    });
    await expect(resend).toBeDisabled();
    await page.getByLabel("Campus email").fill("sample@augustana.edu");
    const requestPromise = page.waitForRequest(
      "**/api/v1/auth/resend-verification",
    );
    await resend.click();
    expect((await requestPromise).postDataJSON()).toEqual({
      email: "sample@augustana.edu",
    });
    await expect(page.getByRole("status")).toHaveText(
      "If your account requires verification, a new link will be sent.",
    );
    await page.getByRole("button", { name: "Back to Log In" }).click();
    await expect(page).toHaveURL("/login");
  });
});
