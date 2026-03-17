import { expect, test } from "@playwright/test";

test.describe("Brim End-to-End User Flows", () => {
  test("Flow 1 & Flow 4: Custody Onboarding, Brim Meter, 2-Line Quickstart & RAG Spike Investigation", async ({
    page,
  }) => {
    await page.goto("/");

    // Brand precision check
    await expect(page.getByText("Never spill past your limit.")).toBeVisible();
    await expect(page.getByTestId("kpi-net-spend")).toBeVisible();
    await expect(page.getByTestId("kpi-prevented-waste")).toBeVisible();

    // Flow 1 Step 1: Create Workspace & Select ENVELOPE_VAULT Custody Mode
    const slug = `acme-${Date.now().toString().slice(-6)}`;
    await page.getByLabel("Workspace Slug").fill(slug);
    await page.getByLabel("Workspace Name").fill("Acme Robotics");
    await page.getByRole("button", { name: /Envelope Vault/i }).click();
    await page.getByRole("button", { name: "Create Workspace" }).click();

    await expect(page.getByTestId("active-workspace-badge")).toContainText(slug);

    // Flow 1 Step 2: Store encrypted upstream key & verify masked preview (zero plaintext leak)
    await page.getByLabel("Key Label").fill("openai-primary");
    await page.getByLabel("Upstream API Key").fill("sk-live-secret-super-sensitive-9988");
    await page.getByRole("button", { name: "Encrypt & Store Key" }).click();

