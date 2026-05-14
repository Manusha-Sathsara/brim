# Phase 7 Revisions, Session Persistence, 3D Sculta Vessel & Full CRUD Plan

> **For agentic workers:** Divide independent backend/CAD/UI tasks across parallel implementers, verify every API contract and visual artifact, and run Playwright + pytest + Docker live QA before merging to `main`.

**Goal:** Resolve every item in the 18-point user revision list—fixing multi-tab/restart session persistence and auth/RBAC/CRUD gaps end to end, modeling the Brim 3D containment vessel via Sculta B-rep CAD + Three.js, upgrading Landing/Security/Architecture/Pricing/FAQ/Footer/Auth/Dashboard visuals and animations, adding regulatory pages, and shipping across clean May–June 2026 branches.

**Architecture:** Dual-layer coherence across backend persistence (`PostgreSQL` write-through + persisted RS256 JWKS + `jti` revocation + sliding `/auth/refresh`) and frontend reactive UX (`BroadcastChannel` cross-tab session sync, unified `CursorGlow` + `FluidAuraBg`, Sculta-modeled `.glb` vessel in Three.js, interactive SVG circuit diagram, Motion microinteractions, dark `SiteFooter`, and complete `/app/*` CRUD + `/app/profile`).

**Tech Stack:** FastAPI, SQLAlchemy + Alembic (`005_crud_and_sessions`), PostgreSQL, Valkey, Next.js 15 App Router, React 19, Tailwind CSS v4, Motion (`motion/react`), `@react-three/fiber`, `@react-three/drei`, Three.js, Recharts, Sculta (`wrong-nebula/sculta`), Playwright, pytest.

---

## Global Constraints
- Dark footer (`#0B0C0E`) across Landing and all public/legal pages.
- Landing hero background uses organic fluid emerald glow (`FluidAuraBg`) + cursor-reactive green aura (`CursorGlow`), matching Auth split panels and subtle Dashboard ambient glow.
- Security & Architecture copy must be >=70% plain-English value-first language and <=30% technical jargon, paired with bold typographic hierarchy and visual illustrations / interactive circuit.
- Zero `TiltedCard` `300x300` fixed clipping defects on Pricing or Hero HUD cards.
- Every logged-in tab shares session state (`HttpOnly` cookie + `BroadcastChannel` + persisted Postgres/JWKS) without asking already-authenticated users to re-log in when opening a new tab.
- Git commit history continues cleanly from `2026-05-06` through `2026-06-14` (`3–7` commits per active day).

## Review Focus (Likely Failure Modes)
1. **New tab / container restart session drop:** Signing key rotation or in-memory-only user/company dicts breaking `brim_session` cookies; `Secure` cookie flag dropping cookies over `http://localhost:8000`; `/`, `/login`, `/signup` failing to recognize active sessions.
2. **Pre-invited member UUID mismatch:** Inviting an email before signup (`uuid5`) vs user registration (`uuid4`) stranding memberships.
3. **BFF `PATCH`/`PUT` 405 errors:** Missing HTTP method handlers in `apps/web/src/app/api/brim/[...path]/route.ts` breaking inline edits to keys, team roles, company settings, and user profile.
4. **Pricing / Hero HUD card clipping:** Any fixed height/width card wrapper clipping CTAs or causing vertical stagger collision.
5. **3D model visual/performance regression:** Unoptimized `.glb` or missing Drei environment lighting making metal look flat gray instead of dark anodized steel + glowing emerald glass chamber.

---

## Branch 1: `feat/session-persistence-and-crud` (`2026-05-06 .. 2026-05-11`)
- [ ] **Task 1.1: Migration `005_crud_and_sessions.py` & Persisted JWKS**
  - Add `expires_at`, `rotated_at` on `virtual_keys` and create `revoked_jwts` (`jti`, `user_id`, `expires_at`, `revoked_at`) + `system_signing_keys` (or persisted JWKS on volume/DB) so restarts/replicas verify every cookie cleanly.
  - Fix `auth.py` cookie `secure` check: set `Secure` only when `app_env == "production" and request.url.scheme == "https"`.
- [ ] **Task 1.2: Postgres Write-Through Persistence (`store.py`, `auth.py`, `tenants.py`, `vault.py`)**
  - Hydrate & persist `users`, `tenants`, `tenant_memberships`, `vault_keys`, `virtual_keys`, and `revoked_jwts` in PostgreSQL whenever `pg_session_factory` is present, keeping in-memory test compatibility clean.
  - Add `jti` to `issue_session_jwt`, implement `POST /api/v1/auth/refresh`, `POST /api/v1/auth/logout-all`, `PATCH /api/v1/auth/me`, `POST /api/v1/auth/change-password`.
  - Fix RBAC: prevent `ADMIN -> OWNER` self-escalation, merge `uuid5` pre-invited memberships on signup by normalized email, allow any authenticated user to create a new company (`POST /api/v1/tenants`).
- [ ] **Task 1.3: Complete CRUD Endpoints (`tenants.py`, `vault.py`) & BFF `PATCH`/`PUT`**
  - Company: `PATCH /api/v1/tenants/current` (name, custody_mode, payload_retention), `DELETE /api/v1/tenants/current`.
  - Team: `PATCH /api/v1/tenants/members/{user_id}` (role update, last-OWNER guard), `DELETE /api/v1/tenants/members/{user_id}`.
  - Vault & Virtual Keys: `PATCH /api/v1/vault/keys/{key_id}` (label, secret rotation), `PATCH /api/v1/virtual-keys/{vk_id}` (label, caps, rpm/tpm, loop window, cache ttl, expiry, active state), `POST /api/v1/virtual-keys/{vk_id}/rotate`, `DELETE /api/v1/virtual-keys/{vk_id}`.
  - Extend `apps/web/src/app/api/brim/[...path]/route.ts` with `PATCH` and `PUT` + `Cache-Control: no-store`.
- [ ] **Task 1.4: Cross-Tab `SessionContext` & Smart Auth Redirects**
  - Add `BroadcastChannel("brim_session_sync")` + `localStorage` fallback + `visibilitychange` refresh + clean status-aware error handling (401 -> `/login`, 502/503 -> retry toast).
  - Auto-redirect already-authenticated users on `/login` & `/signup` to `/app` (or `/onboarding`), and add `useOptionalSession` so `/` Landing Navbar & Hero CTA recognize signed-in tabs (`"Open Console"`).

## Branch 2: `feat/sculta-3d-hero-and-cursors` (`2026-05-13 .. 2026-05-18`)
- [ ] **Task 2.1: Sculta B-rep CAD Modeling of Containment Vessel Housing**
  - Build precision gunmetal top cap (stepped crown, radial segmented shroud grooves, inner recessed lip) and heavy beveled bottom base flange with Sculta CLI (`wrong-nebula/sculta`), export to `apps/web/public/models/brim-vessel-housing.glb`, and inspect rendered preview.
- [ ] **Task 2.2: `HeroVessel3D` Shader & Lighting Upgrade**
  - Load `brim-vessel-housing.glb` in `@react-three/fiber` with Drei `<Environment>` reflections, dark anodized steel PBR materials, 4 machined tension struts, refractive thick crystal cylinder wall, glowing volumetric emerald GLSL liquid & meniscus ring, floating bubbles, internal core point light bloom, and crisp fixed-proportion floating glass telemetry HUD cards (no 300x300 `TiltedCard` distortion!).
- [ ] **Task 2.3: Global `CursorGlow`, `FluidAuraBg` & AI Provider Logos**
  - Create smooth cursor-tracking emerald glow (`CursorGlow.tsx`) + organic interactive canvas background (`FluidAuraBg.tsx`) + SVG brand logo bar (OpenAI, Anthropic, Google Gemini, Groq, Ollama).

## Branch 3: `feat/landing-v2-architecture-security-footer` (`2026-05-21 .. 2026-05-28`)
- [ ] **Task 3.1: `SiteNavbar` & Always-Dark `SiteFooter` + Legal/Regulatory Pages**
  - Build `SiteNavbar.tsx` (animated `layoutId` underline hover, button spring microinteractions, session-aware Console button, `AnimatePresence` mobile drawer).
  - Build dark `SiteFooter.tsx` (`#0B0C0E`) and wire `/privacy`, `/terms`, `/cookies`, `/compliance`.
- [ ] **Task 3.2: Smooth `FaqAccordion`, Balanced Pricing Cards & Fixed Buttons**
  - Replace snapshot FAQ with smooth animated `AnimatePresence` accordion (`aria-expanded`).
  - Fix Pricing wrapper height/flex layout so all 3 tier cards match cleanly with crisp bottom CTAs and spring `Monthly / Annual` pill toggle.
- [ ] **Task 3.3: Interactive Simulated Circuit (`ArchitectureCircuit`) & Plain-English Security Upgrades**
  - Align the 4 Architecture Bento cards cleanly (remove mismatched vertical stagger) and integrate `ArchitectureCircuit.tsx` (clickable traffic modes: Normal, Loop Intercept, Semantic Cache Hit, Provider Failover with animated SVG packet traces).
  - Enlarge/embolden Security headlines across Landing & `/security`, rewrite jargon-heavy copy to clear plain English (<=30% jargon), and add custom SVG custody illustrations.

## Branch 4: `feat/auth-split-and-dashboard-crud` (`2026-06-02 .. 2026-06-14`)
- [ ] **Task 4.1: Split Interactive `/login` & `/signup` Showcase**
  - Dual-column layout with matching interactive green glow + animated Brim containment showcase on the left and clean Name/Email/Password form on the right.
- [ ] **Task 4.2: Polished `DashboardShell`, Top Profile Header & `/app/profile`**
  - Add sleek `64px` top header showing Breadcrumb/Page title + User Profile chip (`Full Name`, `Email`, `Role` badge) + `ThemeToggle` + `Log out` button, plus subtle dashboard ambient aura and `motion` `layoutId` sidebar indicator.
  - Add `/app/profile` for editing name/email, changing password, and revoking active sessions.
- [ ] **Task 4.3: Full Key, Vault & Team Management UI + `/app/*` Polish**
  - Complete `/app/keys` (create with all providers & custom base URL, edit limits/expiry/TTL, rotate key, revoke/reactivate, delete) and `/app/team` (company rename/custody switch/delete, invite, change member role, remove member).
  - Upgrade Recharts dark/light tooltips and subtle hover/reveal microinteractions across `/app`, `/app/logs`, `/app/investigate`.
- [ ] **Task 4.4: QA Suite (`pytest` + Playwright + Live Docker Rebuild) & Phase 7 Report**
  - Test every user flow & edge case, rebuild `docker compose up -d --build`, run live HTTP + Playwright QA, update `INTERVIEW-PREP.local.md`, and author `docs/reports/phase-7-report.md`.
