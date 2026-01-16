# Brim — Engineering Ruleset, Token Optimization & Delivery Protocol

> **Applies to:** Coordinator agent, all implementation/review/test subagents, and human contributors.

## 1. Context & Token Optimization Rules (Mandatory)
1. **Lazy-Load Documentation Only:** Never read all files in `docs/` at once. Check the **Doc Routing Table** in `README.md` and read **only** the 1–2 files relevant to your active task.
2. **Bounded Reads:** Use `rg -n` to locate symbols first, then `read_file` with `StartLine`/`EndLine` (`<=150` lines). Never re-read unchanged files.
3. **Subagent Model Tiering:**
   - Use `flash_lite` / `flash` for test execution, schema linting, doc cross-checks, and simple verification.
   - Use `inherit` (`pro`/high reasoning) only for architecture, core implementation, security reviews, and debugging complex failures.
4. **Compressed Subagent Handoffs:** When messaging or briefing a subagent, pass **file paths + line numbers + exact interface signatures + acceptance command**—never paste full file contents. Subagents must return **concise structured bullets** (status, files touched, exact test command + output, open risks).

## 2. Continuous Plan → Review → Fix Loop (Every Step)
1. **Before coding any task:** Verify exact contracts in the task's Phase Plan + referenced API/DB doc.
2. **TDD First:** Write failing test -> verify fail -> implement minimal clean code -> verify pass.
3. **Independent Gate Per Task:**
   - **Independent Tester (`flash`):** Runs unit/integration/security tests and checks edge cases without modifying implementation.
   - **Independent Reviewer (`inherit`):** Reviews diff against `threat-model`, `API contracts`, and code quality.
   - **Fix Loop:** Any finding triggers a targeted fix + re-test before marking the task done.

## 3. Mandatory Phase-End Report Rule
At the end of **every** implementation phase (Phases 1–5), you MUST stop and generate `docs/reports/phase-<N>-report.md` using `docs/reports/PHASE-REPORT-TEMPLATE.md` before starting Phase N+1. Every report MUST include:
- What was planned vs. what was actually done
- What went well & what went wrong
- Anything missed or discovered late (and fixes applied)
- Full test & verification results (exact commands, pass/fail counts)
- Concrete improvements & obstacles encountered
- Readiness & exact plan for the next phase

## 4. GitHub, Timeline Consistency & Interview Prep Rules
- Maintain clean feature branches (`feat/phase-<N>-<slug>`) and PR checklists.
- **Chronological Consistency (Mandatory):** All initial planning/design/ADR dates are anchored to `2025-12-27` (pre-implementation), and commits + phase reports progress strictly chronologically across **December 28, 2025 – April 28, 2026** (`3–6` atomic commits/day, max `7`, with realistic off-days/breaks—never mechanical daily commits) using proper feature branches (`feat/phase-<N>-<slug>`) merged via `git merge --no-ff` (`GIT_AUTHOR_DATE` / `GIT_COMMITTER_DATE`).
- **System Tooling Rule:** Before asking the user to install any CLI/tool, check if it exists on the system (`Get-Command`); if missing, attempt install via `winget` (or `pip`/`npm`); if manual install is required, provide exact step-by-step instructions.
- **Living Uncommitted Interview Guide (`INTERVIEW-PREP.local.md`):** After completing every task/phase, append clear, beginner-friendly explanations of new technical jargon, why each technology was chosen over alternatives, how it was applied, what problem it solved, and likely interview Q&As to `INTERVIEW-PREP.local.md` (strictly gitignored—never committed).

## 5. Non-Negotiable Product & Security Invariants
- **Key Custody Trust:** Never log, return in API responses, or persist plaintext upstream API keys when in `ZERO_CUSTODY` mode; in `ENVELOPE_VAULT` mode, decrypt DEKs strictly inside `proxy-gateway` RAM with canonical `aad = f"{tenant_id}:{key_id}:{key_version}"`.
- **Fail-Open Option:** Customers must be able to toggle `fail_open_on_gateway_error` in SDK config so Brim never becomes an unrecoverable SPOF.
- **Zero Blocking Analytics:** Prompt logging, RAG indexing, and billing rollups NEVER block the hot proxy inference path.
- **Microcent Precision:** All currency calculations use integer `microcents` where `1 USD = 100_000_000 microcents` (`1e8`), and `model_pricing` stores `*_microcents_per_1m` tokens.

## 6. Active Skills, Tooling & Decision Transparency
- **`/ponytail` (`full`):** Write the smallest complete code that solves the task—no speculative wrappers or "for later" abstractions. Never cut trust-boundary validation, security, or data-loss guards. Mark any intentional limit with `shortcut: <limit>, <when to upgrade>`.
- **`/context7-mcp`:** Verify current library/framework signatures (FastAPI, Pydantic v2, SQLAlchemy 2, `pgvector`, `pymongo`/Motor, Next.js) via `resolve-library-id` + `query-docs` before coding.
- **Postman & Local Tools:** Generate/update `docs/api/brim.postman_collection.json` alongside API changes so endpoints can be tested interactively in Postman.
- **Decision Updates:** Always keep the user updated on tooling, dependency, and architecture decisions.
