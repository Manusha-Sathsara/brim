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

    const vaultList = page.getByTestId("vault-keys-list");
    await expect(vaultList).toContainText("openai-primary");
    await expect(vaultList).not.toContainText("sk-live-secret-super-sensitive-9988");

    // Flow 1 Step 3: Mint Virtual Key with Loop Breaker + Semantic Cache + $50 Daily Cap
    await page.getByLabel("Virtual Key Name").fill("support-bot-prod");
    await page.getByLabel("Daily Cap (USD)").fill("50");
    await page.getByRole("button", { name: "Mint Virtual Key" }).click();

    const quickstart = page.getByTestId("quickstart-card");
    await expect(quickstart).toContainText("brm_vk_");
    await expect(quickstart).toContainText("OpenAI(");

    // Switch Quickstart language tabs (Python -> TypeScript -> curl)
    await page.getByRole("button", { name: "TypeScript" }).click();
    await expect(quickstart).toContainText("new OpenAI({");
    await page.getByRole("button", { name: "curl" }).click();
    await expect(quickstart).toContainText("curl ");

    // Hero component: Brim Meter visible for minted Virtual Key
    const meter = page.getByTestId("brim-meter-list");
    await expect(meter).toContainText("support-bot-prod");
    await expect(meter).toContainText("$50.00");

    // Flow 4: Index incident summary and query RAG Spike Assistant with verifiable citation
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

    const answerBox = page.getByTestId("rag-answer-card");
    await expect(answerBox).toContainText("PR #118");
    await expect(page.getByTestId("rag-citations")).toContainText("PR #118");
    await expect(page.getByTestId("rag-citations")).toContainText("session_id=s_981");
  });
});
