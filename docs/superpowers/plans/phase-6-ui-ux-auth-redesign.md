# Phase 6 Master Plan — Interactive Landing Page (3D + Parallax + Light/Dark Sections), Auth, Business Workspaces & Multi-Page Dashboard

> **Status:** Planning & Visual Confirmation (awaiting user sign-off before coding).
> **Commit Window:** `2026-03-31` .. `2026-04-16` (`3–7` atomic commits/active day across 4 `--no-ff` feature branches).

---

## 1. Visual Critique Fixes & Final Enhancements Applied
1. **No eyebrow pill above the hero headline:** Removed `"BRIM SPEND GATEWAY"` / `"API EDGE BUDGETS"` above `"Hard spending limits for production AI"`. Headline leads immediately.
2. **Architectural Polygonal Sections (No Plain Rectangles):** Alternating Dark ↔ Light sections use crisp chamfered/angled CSS `clip-path: polygon(...)` bevel dividers and notched technical container corners matching Brim's geometric containment vessel.
3. **Scroll-Driven Word-by-Word Reading Highlight:** Scroll-linked `motion/react` reading block transitions each word smoothly from muted grey to high-contrast ink/white as the user scrolls (`useScroll` + `useTransform`), paired with ReactBits `SplitText`, `DecryptedText`, and `CountUp`.
4. **Subtle Cursor-Reactive Ambient Glow & `SpotlightCard`:** Low-opacity radial spotlight tracks mouse coordinates across the Dark Hero dot-grid and Architecture Bento cards without neon purple slop.
5. **Fully Mobile Responsive (`375px` → `1440px+`):** Collapsible mobile navigation drawer on `/`, responsive stacked Hero + 3D preview, responsive Pricing/FAQ, and a slide-out mobile sidebar drawer inside `/app/*`.
6. **Alternating Dark ↔ Light Section Polarity + Global Theme Toggle:** (`Dark Hero` → `Light Playground` → `Dark Bento` → `Light Security` → `Dark Pricing` → `Light FAQ & Footer`) plus persistent `next-themes` Dark/Light toggle across all routes.
7. **Deliberate Loading Animations:** Brim **Liquid Meniscus Preloader** (`0% → 100%` fill + `ldrs` `ring2` + `DecryptedText`), `nextjs-toploader` route bar, and button/skeleton loading states.

---

## 2. Researched Library & Component Stack (`apps/web/`)
| Layer | Packages / Registry | Purpose & Usage |
| :--- | :--- | :--- |
| **UI Primitives** | `shadcn/ui` (`npx shadcn@latest init`), `lucide-react` | `Button`, `Card`, `Dialog`, `DropdownMenu`, `Tabs`, `Accordion` (FAQ), `Select`, `Switch`, `Table`, `Toast/Sonner`; 1.5px stroke icons |
| **ReactBits (`@react-bits/*-TS-TW`)** | `SplitText`, `BlurText`, `DecryptedText`, `CountUp`, `TiltedCard`, `SpotlightCard`, `Stepper`, `DotGrid` | Installed directly into `src/components/reactbits/` via `npx shadcn@latest add @react-bits/...` |
| **3D & Spatial** | `three`, `@types/three`, `@react-three/fiber`, `@react-three/drei` | Dynamically imported (`ssr: false`) 3D Brim Containment Vessel Prism (brushed titanium & emerald glass meniscus reacting to mouse + scroll) |
| **Scroll & Motion** | `lenis`, `motion` (`motion/react`), `@number-flow/react` | Momentum scrolling, `useScroll`/`useTransform` parallax depth layers, smooth numeric counter transitions |
| **Loaders & Charts** | `ldrs`, `nextjs-toploader`, `recharts`, `next-themes` | Preloader micro-rings, route bar, Overview Spend vs. Prevented Waste chart, persistent Light/Dark switching |

---

## 3. Complete Route Map (Active Build + Backlog)
### Active Phase 6 Routes
1. **`/` — Public Landing Page (Alternating Dark ↔ Light Scroll Narrative):**
   - **Navbar:** Brim geometric meniscus SVG + wordmark, `How it works`, `Architecture`, `Security`, `Pricing`, `FAQ`, Dark/Light toggle, quiet `Log in`, primary `Start free`.
   - **Section 1 — Hero (Dark `#0E0F11` + subtle `DotGrid`):** Clean `SplitText` headline (*"Hard spending limits for production AI"* — zero eyebrow pill), calm 2-line subhead, `Start free` + `Try live demo`, beside interactive **R3F 3D Vessel Prism + Z-layered Parallax Tool Cards** (SDK 2-line wrapper, `DecryptedText` Loop Shield, live `CountUp` Brim Meter).
   - **Section 2 — Interactive Edge Playground (Light `#FAFAFA` contrast band):** Tabbed `Python` / `TypeScript` / `curl` playground + **"Simulate Runaway Loop"** button firing real simulated calls `1..6` (`200`, `11 ms`) and blocking `#7` (`429 LOOP_DETECTED`, `$42.10` saved).
   - **Section 3 — Core Architecture Bento (Dark `#111214` band):** Asymmetric `SpotlightCard` grid with scroll parallax showing *Atomic Redis Lua Caps*, *Two-Tier ONNX Semantic Cache*, *Circuit-Breaker Multi-Provider Failover*, and *Hybrid RAG Root-Cause Assistant*.
   - **Section 4 — Key Custody & Trust (Light `#FFFFFF` band):** Plain-English 3-mode comparison (`Zero-Custody Pass-Through`, `Envelope Vault RSA-OAEP`, `Self-Hosted BYOC Proxy`) with zero-plaintext guarantees.
   - **Section 5 — Pricing (Dark `#0F1012` band):** Monthly/Annual switch + `TiltedCard` plans: **Starter (`$0`)**, **Growth (`$49/mo`)**, **Enterprise (`Custom`)**.
   - **Section 6 — FAQ + Bottom CTA + Footer (Light `#FAFAFA` band):** `shadcn` `Accordion` (7 buyer questions: gateway latency overhead, Fail-Open SLA, OpenAI/Anthropic ToS, key custody, loop false positives, self-hosting, BYOC), final CTA, and full sitemap footer.
2. **`/login` & `/signup` — Auth Module:**
   - Work Email + Password + Full Name (`/signup`), company invite token support, error states, auto-redirect to `/onboarding` (if no company yet) or `/app`.
3. **`/onboarding` — 3-Step Company Setup Wizard (ReactBits `Stepper`):**
   - Step 1: **Name your company** (auto-generates slug quietly behind the scenes).
   - Step 2: **Choose provider key mode** (Pass-Through / Managed Vault / Self-Hosted).
   - Step 3: **Mint first API key + Copy 2-line SDK diff + Run Live Verification Ping** → lands on `/app`.
4. **`/app` — Multi-Page Dashboard (`240px` Left Sidebar + Top Company Switcher + Dark/Light Toggle):**
   - `/app` (**Overview**): 4 compact `tabular-nums` KPIs + `2/3` wide Spend vs. Prevented Waste Recharts area graph + `1/3` Active Brim Meters + Recent Blocked Loops table.
   - `/app/keys` (**API Keys & Vault**): Create/revoke Virtual Keys (`Brim Meter` caps), add encrypted upstream keys, open 2-line Quickstart modal.
   - `/app/logs` (**Live Traffic**): Filterable stream of gateway requests, cache hits, and `429` loop blocks.
   - `/app/investigate` (**Spike Assistant**): Focused RAG root-cause chat + indexed PR/deploy docs with verifiable citations.
   - `/app/team` (**Company & Team**): Company profile, custody switcher, teammate invites & roles (`OWNER`, `ADMIN`, `FINOPS`, `DEVELOPER`, `AUDITOR`).

### Backlog Routes (Planned & Scoped Cleanly)
- **`/404` (`src/app/not-found.tsx`) & `/error` (`error.tsx`):** Custom Brim empty-vessel 404 page with command-palette quick link back to `/` or `/app`.
- **`/status`:** Public gateway SLA & region latency board (US East proxy/Valkey/Postgres health).
- **`/security`:** Dedicated architecture breakdown of RSA-OAEP RAM unwrapping, RLS, and BYOC deployment.
- **`/docs` & `/changelog`:** Interactive Quickstart + OpenAI compatibility matrix + release log.

---

## 4. Backend Auth & Business Workspace Extension (`services/control-plane`)
- **Migration `004_user_auth.py`:** Add `full_name TEXT`, `password_hash TEXT` (Argon2id/PBKDF2-SHA256 via `cryptography` / `hashlib.scrypt`) to `users`; keep `oidc_issuer`/`oidc_subject` compatible with OIDC.
- **Endpoints (`/api/v1/auth/*`):**
  - `POST /api/v1/auth/register` → creates User (`scrypt` salted password hash), issues JWT + `HttpOnly` session cookie.
  - `POST /api/v1/auth/login` → verifies password hash, returns active user + list of company memberships (`tenants` + `role`).
  - `POST /api/v1/auth/switch-company` → issues tenant-scoped JWT cleanly when switching organizations in the UI.
  - `GET /api/v1/auth/me` → returns authenticated User profile & companies list.
- **Postgres Sync for Companies (`tenants` & `tenant_memberships`):** Persist companies, memberships, vault keys, and virtual keys in Postgres alongside `InMemoryStore` fallback so UI-created companies survive page reloads and container restarts.

---

## 5. Branching & Backdated Commit Plan (`2026-03-31` .. `2026-04-16`)
*(Rebuilt onto `main` after March end with `3–7` atomic commits per active day and `--no-ff` merges):*
1. **`feat/auth-and-orgs` (`2026-03-31` – `2026-04-04`):** Migration `004_user_auth.py`, `scrypt` password auth, `/api/v1/auth/{register,login,me,switch-company}`, Postgres tenant/key persistence, unit & integration tests.
2. **`feat/landing-3d-themes` (`2026-04-05` – `2026-04-10`):** Install `shadcn`, ReactBits components (`SplitText`, `DecryptedText`, `TiltedCard`, `SpotlightCard`, `DotGrid`, `Stepper`, `CountUp`), `lenis`, `motion`, `@react-three/fiber`, `ldrs`, `next-themes`, liquid meniscus `PageLoader`, alternating Dark↔Light 6-section Landing Page (no pill above headline, Pricing, FAQ), `/login`, `/signup`.
3. **`feat/dashboard-shell-and-flows` (`2026-04-11` – `2026-04-14`):** `/onboarding` wizard, `/app/*` 5-page shell + Recharts + Brim Meters, Playwright E2E across Landing → Signup → Onboarding → Dashboard.
4. **`feat/backlog-minor-pages` (`2026-04-15` – `2026-04-16`):** Branded `not-found.tsx` (404), `/status`, `/security`, `/docs`, full verification & Phase 6 completion report.
