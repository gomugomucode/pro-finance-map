import { test, expect } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";

// Read-only staging walkthrough. Each state file must contain a disposable
// account, already onboarded into a seeded test business. Never commit states.
const origin = process.env.LEDGERLY_QA_ORIGIN;
const checks = [
  {
    role: "owner",
    allowed: [
      "/business",
      "/sales",
      "/pos",
      "/purchases",
      "/inventory",
      "/parties",
      "/reports",
      "/business-accounts",
      "/staff",
      "/business-settings",
      "/expenses",
      "/documents",
    ],
    denied: [],
  },
  {
    role: "manager",
    allowed: ["/sales", "/pos", "/purchases", "/inventory", "/reports"],
    denied: ["/staff", "/business-settings"],
  },
  {
    role: "cashier",
    allowed: ["/sales", "/pos", "/parties", "/inventory"],
    denied: ["/staff", "/reports", "/business-accounts", "/purchases"],
  },
  {
    role: "accountant",
    allowed: ["/sales", "/purchases", "/reports", "/business-accounts"],
    denied: ["/staff", "/pos", "/business-settings"],
  },
  {
    role: "custom",
    allowed: ["/inventory"],
    denied: ["/staff", "/sales", "/reports", "/business-accounts"],
  },
] as const;

for (const { role, allowed, denied } of checks) {
  test(`staging ${role}: authorized routes, responsive layout and forbidden routes`, async ({
    browser,
  }) => {
    const storageState = process.env[`LEDGERLY_QA_${role.toUpperCase()}_STATE`];
    test.skip(
      !origin || !storageState,
      "Provide an isolated QA origin and local role storage-state file.",
    );
    const base = new URL(origin!);
    expect(base.protocol).toBe("https:");
    expect(base.origin).toBe(origin);
    test.setTimeout(240_000);
    const context = await browser.newContext({ storageState });
    try {
      const page = await context.newPage();
      for (const width of [390, 768, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        for (const path of allowed) {
          await page.goto(base.origin + path);
          await expect(page).toHaveURL(new RegExp(path + "$"));
          await expect(page.locator("main h1, main h2").first()).toBeVisible();
          await expect(page.getByText("Access restricted", { exact: true })).toHaveCount(0);
          await expect(page.getByText("Something went wrong", { exact: true })).toHaveCount(0);
          await expect
            .poll(() =>
              page.evaluate(
                () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
              ),
            )
            .toBe(true);
        }
      }
      for (const path of denied) {
        await page.goto(base.origin + path);
        await expect(page.getByText("Access restricted", { exact: true })).toBeVisible();
      }
      // Full route/a11y testing is opt-in rather than dependent on production data.
      await page.setViewportSize({ width: 390, height: 900 });
      await page.goto(base.origin + allowed[0]);
      await expect(page.locator("main h1, main h2").first()).toBeVisible();
      const result = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(result.violations).toEqual([]);
    } finally {
      await context.close();
    }
  });
}
