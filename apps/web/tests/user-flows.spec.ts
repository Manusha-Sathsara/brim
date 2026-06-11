import { expect, test } from "@playwright/test";

test.describe("Brim Complete SaaS Flows (Landing, Auth, Persistence, CRUD & Mobile)", () => {
  test("Landing 3D/Circuit + Signup + Onboarding + New-Tab Session + CRUD + RAG Investigation", async ({
    browser,
    page,
  }) => {
    // 1. Public Landing Page (/) + Interactive Circuit + Dark Footer + Legal link check
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Hard spending limits for production AI" })).toBeVisible();

    await page.getByRole("button", { name: /Switch to light theme/i }).click();
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    await page.getByRole("button", { name: /Switch to dark theme/i }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);

    // Interactive Circuit Scenario Switcher
    await page.getByRole("button", { name: "Runaway Loop" }).click();
    await expect(page.getByText(/429 LOOP_DETECTED -> Upstream never hit/)).toBeVisible();

    // Interactive Edge Playground: simulate 7 calls -> trips 429 LOOP_DETECTED
    for (let i = 0; i < 7; i++) {
      await page.getByRole("button", { name: /Simulate agent retry|Reset loop simulator/i }).click();
    }
    await expect(page.getByText(/Sliding window \(6 \/ 20s\) tripped/)).toBeVisible();

    // 2. Signup (/signup)
    const email = `founder-${Date.now()}@acmerobotics.com`;
    await page.getByRole("link", { name: "Start free" }).first().click();
    await expect(page).toHaveURL(/\/signup/);

    await page.getByLabel("Full Name").fill("Maya Patel");
    await page.getByLabel("Work Email").fill(email);
    await page.getByLabel(/Password/).fill("correct-horse-battery");
    await page.getByLabel("Company Name").fill("Acme Robotics");
    await page.getByRole("button", { name: "Create account" }).click();

    // 3. Guided 3-Step Business Onboarding (/onboarding)
    await expect(page).toHaveURL(/\/onboarding/);
    await expect(page.getByRole("heading", { name: "Select your custody architecture" })).toBeVisible();
    await page.getByLabel("Upstream API Key").fill("sk-live-secret-super-sensitive-9988");
    await page.getByRole("button", { name: "Continue" }).click();

    await expect(page.getByRole("heading", { name: "Mint your first API key" })).toBeVisible();
    await page.getByLabel("Key Name").fill("support-bot-prod");
    await page.getByLabel("Daily Cap (USD)").fill("50");
    await page.getByRole("button", { name: /Create Key/i }).click();

    const quickstart = page.getByTestId("quickstart-card");
    await expect(quickstart).toContainText("brm_vk_");
    await page.getByRole("link", { name: /Open Overview Dashboard/i }).click();

    // 4. Dashboard Overview (/app) + Header User Name & Email
    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
    await expect(page.getByTestId("header-user-profile")).toContainText("Maya Patel");
    await expect(page.getByTestId("header-user-profile")).toContainText(email);
    await expect(page.getByTestId("kpi-net-spend")).toBeVisible();
    await expect(page.getByTestId("brim-meter-list")).toContainText("support-bot-prod");

    // 5. New Tab Session Persistence: opening /login or / in same context stays signed in!
    const tab2 = await page.context().newPage();
    await tab2.goto("/login");
    await expect(tab2).toHaveURL(/\/app/);
    await tab2.goto("/");
    await expect(tab2.getByRole("link", { name: /Open Console/i })).toBeVisible();
    await tab2.close();

    // 6. API Keys Page (/app/keys) - Edit Cap + Rotate Key without leaking Vault secret
    await page.getByRole("link", { name: "API Keys" }).click();
    await expect(page).toHaveURL(/\/app\/keys/);
    const vaultList = page.getByTestId("vault-keys-list");
    await expect(vaultList).toContainText("openai-primary");
    await expect(vaultList).not.toContainText("sk-live-secret-super-sensitive-9988");

    await page.getByRole("button", { name: "Edit support-bot-prod" }).click();
    await page.getByRole("button", { name: "Save Changes" }).click();
    await page.getByRole("button", { name: "Rotate support-bot-prod" }).click();

    // 7. Spike Assistant (/app/investigate) - Flow 4 RAG Citations
    await page.getByRole("link", { name: "Spike Assistant" }).click();
    await expect(page).toHaveURL(/\/app\/investigate/);
    await page.getByLabel("Spike Source Ref").fill("PR #118");
    await page
      .getByLabel("Incident Context")
      .fill("Loop originated on session_id=s_981 hitting gpt-4o after deploy sha:a81f2 retry_max increased from 2 to 50.");
    await page.getByRole("button", { name: "Index Context" }).click();
    await expect(page.getByTestId("rag-indexed-status")).toContainText("PR #118");

    await page
      .getByLabel("Ask RAG Spike Assistant")
      .fill("Why did coding-agent trigger loop alerts after deploy sha:a81f2?");
    await page.getByRole("button", { name: "Investigate Spike" }).click();
    await expect(page.getByTestId("rag-answer-card")).toContainText("PR #118");
    await expect(page.getByTestId("rag-citations")).toContainText("session_id=s_981");

    // 8. Company & Team Page (/app/team) - Invite, Role Change & Remove
    await page.getByRole("link", { name: "Company & Team" }).click();
    await expect(page).toHaveURL(/\/app\/team/);
    await page.getByLabel("Work Email").fill("finops@acmerobotics.com");
    await page.getByRole("button", { name: "Add Member" }).click();
    await expect(page.getByText("finops@acmerobotics.com")).toBeVisible();
    await page.getByLabel("Role for finops@acmerobotics.com").selectOption("ADMIN");
    await page.getByRole("button", { name: "Remove finops@acmerobotics.com" }).click();
    await expect(page.getByText("finops@acmerobotics.com")).toHaveCount(0);
    void browser;
  });

  test("Mobile viewport (390x844), Custom 404, Status, Security, Docs & Legal pages", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Hard spending limits for production AI" })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
    expect(overflow).toBe(false);

    await page.getByRole("button", { name: "Toggle menu" }).click();
    await expect(page.getByTestId("mobile-nav-drawer").getByRole("link", { name: "Log in" })).toBeVisible();

    await page.goto("/missing-route-check");
    await expect(page.getByRole("heading", { name: "404 — Page not found" })).toBeVisible();

    await page.goto("/status");
    await expect(page.getByRole("heading", { name: "System Status" })).toBeVisible();

    await page.goto("/security");
    await expect(page.getByRole("heading", { name: "Keep complete ownership of your AI keys" })).toBeVisible();

    await page.goto("/docs");
    await expect(page.getByRole("heading", { name: "Connect Brim in two lines" })).toBeVisible();

    for (const legal of [
      { path: "/privacy", title: "Your prompts belong to you" },
      { path: "/terms", title: "Clear rules for running Brim" },
      { path: "/cookies", title: "Zero ad trackers. Strictly essential cookies only." },
      { path: "/compliance", title: "Built for strict security teams from day one" },
    ]) {
      await page.goto(legal.path);
      await expect(page.getByRole("heading", { name: legal.title })).toBeVisible();
    }
  });
});
