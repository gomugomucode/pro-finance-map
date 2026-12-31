import { test, expect } from "@playwright/test";

// Public-only tests: no credentials, no real data and no production writes.
// Authenticated staging checks live separately in authenticated-role-review.spec.ts.
test.describe("KhataFlow public and signed-out business workflows", () => {
  test("landing explains the product and links to business signup", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/KhataFlow/i);
    await expect(page.getByRole("heading", { name: /run your business/i })).toBeVisible();
    await page.getByRole("link", { name: /create business workspace/i }).click();
    await expect(page).toHaveURL(/\/auth\?mode=signup$/);
    await expect(
      page.getByRole("heading", { name: /create your business account/i }),
    ).toBeVisible();
  });

  test("sign-in form labels and invalid email validation", async ({ page }) => {
    await page.goto("/auth");
    await expect(page.locator("[data-auth-ready=true]")).toBeVisible();
    await expect(page.getByRole("heading", { name: /sign in to KhataFlow/i })).toBeVisible();
    const email = page.getByLabel("Email", { exact: true });
    const password = page.getByLabel("Password", { exact: true });
    await email.fill("invalid-email-format");
    await password.fill("example-password");
    expect(await email.evaluate((el: HTMLInputElement) => el.validity.typeMismatch)).toBe(true);
    await expect(password).toHaveAttribute("type", "password");
    await page.getByRole("button", { name: "Show password" }).click();
    await expect(password).toHaveAttribute("type", "text");
    await page.getByRole("button", { name: "Hide password" }).click();
    await expect(password).toHaveAttribute("type", "password");
  });

  test("Google, phone OTP and password recovery entry points render", async ({ page }) => {
    await page.goto("/auth");
    await expect(page.locator("[data-auth-ready=true]")).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
    await page.getByRole("button", { name: /Phone OTP/ }).click();
    await expect(page.getByPlaceholder("98XXXXXXXX")).toBeVisible();
    await page.getByRole("button", { name: "Email", exact: true }).click();
    await page.getByRole("button", { name: "Forgot password?" }).click();
    await expect(page.getByRole("heading", { name: "Reset your password" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Send Reset Link" })).toBeVisible();
    await page.getByRole("button", { name: "Back to sign in" }).click();
    await expect(page.getByRole("heading", { name: /sign in to KhataFlow/i })).toBeVisible();
  });

  for (const route of [
    "/business",
    "/sales",
    "/pos",
    "/purchases",
    "/expenses",
    "/inventory",
    "/parties",
    "/business-accounts",
    "/documents",
    "/reports",
    "/staff",
    "/business-settings",
  ]) {
    test(`signed-out access to ${route} redirects to sign-in and preserves the destination`, async ({
      page,
    }) => {
      await page.goto(route);
      await expect(page).toHaveURL(/\/auth\?/);
      expect(new URL(page.url()).searchParams.get("redirect")).toBe(route);
      await expect(page.getByRole("heading", { name: /sign in to KhataFlow/i })).toBeVisible();
    });
  }

  test("sales quick-action deep link preserves search through auth", async ({ page }) => {
    await page.goto("/sales?create=true");
    await expect(page).toHaveURL(/\/auth\?/);
    expect(new URL(page.url()).searchParams.get("redirect")).toBe("/sales?create=true");
  });

  for (const width of [320, 390, 768, 1440]) {
    test(`public pages fit ${width}px without horizontal overflow`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      for (const path of ["/", "/auth", "/auth?mode=signup"]) {
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect
          .poll(() =>
            page.evaluate(
              () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
            ),
          )
          .toBe(true);
      }
    });
  }
});
