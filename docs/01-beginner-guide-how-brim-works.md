# Beginner's Guide: How Brim Works (Zero AI/ML Background Needed)

## 1. What Brim Does in One Minute
When companies build AI features inside their apps (support bots, invoice parsers, coding agents), their code calls OpenAI/Anthropic/Gemini APIs and pays **per token (per word)**. One buggy `while` loop, one spammy user, or using an expensive model for a simple yes/no question can burn **\$10,000 overnight**.

**Brim** sits silently between the company's app and OpenAI/Gemini/Anthropic (via a **2-line `base_url` change**):
1. **Prevention:** Stops infinite loops mid-flight, enforces per-team/per-customer dollar budgets, scrubs leaked passwords/credit cards, and answers repeated questions from a fast **Semantic Cache** for **\$0**.
2. **Routing & Load Balancing:** Sends easy tasks to cheap/free models, hard tasks to flagship models, and automatically switches providers if OpenAI goes down.
3. **Detection + RAG Explainer:** Records every cent spent and uses **RAG** (reading the company's own docs + PR changes + spike logs) to answer *"Why did Team Alpha's AI bill triple at 3 AM?"*

## 2. How the AI Pieces Work Simply
- **Semantic Cache (Meaning Memory):** Instead of matching exact letters, Brim turns each prompt into **384 numbers (a vector)** using a tiny local CPU model (`bge-small-en-v1.5`). If two users ask *"How do I reset my password?"* and *"I forgot my login password"*, their number lists are ~94% identical—so Brim returns the cached reply in **15 ms for \$0**.
- **Loop Detection:** If an AI agent sends 6+ nearly identical requests in 20 seconds on the same session, Brim realizes it's stuck in an infinite loop and cuts it off before it drains the wallet.
- **RAG Root-Cause Assistant:** When a bill spikes, Brim pulls the matching billing logs + recent deploy notes and hands them to an LLM as an **open-book exam** so engineers get an exact, cited root cause instead of guessing.

## 3. Why Investors & Companies Trust Brim With API Keys
Companies hate handing over master OpenAI keys. Brim gives them **3 trust modes**:
1. **Zero-Custody Pass-Through:** Company sends its key per request; Brim keeps it only in RAM for milliseconds and **never saves it**.
2. **Envelope-Encrypted Vault:** Keys are locked with two keys (a per-company key + a cloud KMS master key) and decrypted only inside the proxy's RAM.
3. **Self-Host / BYOC Proxy:** Company runs Brim's tiny stateless proxy inside *their own* cloud; keys and prompts never even leave their network.

## 4. How the Pieces Fit Together
- **`api-gateway` (Traefik LB):** Splits traffic across healthy proxy copies and blocks DDoS floods.
- **`proxy-gateway` (Fast Hot Path):** Handles `/v1/chat/completions`, streaming (SSE), budget checks, loop detection, semantic cache, and smart model routing in `<15 ms` overhead.
- **`control-plane` (Dashboard & Management):** Login, team/customer virtual keys, Vault setup, CI/CD PR cost simulator, and RAG explainer API.
- **`worker-cron` (Background & Alarm Clocks):** Counts async billing logs, syncs model pricing tables nightly, checks budgets, and indexes deploy/architecture docs for RAG.
