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

