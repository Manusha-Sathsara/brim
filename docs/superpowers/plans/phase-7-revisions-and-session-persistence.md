# Phase 7 Revisions, Session Persistence, 3D Sculta Vessel & Full CRUD Plan

> **For agentic workers:** Divide independent backend/CAD/UI tasks across parallel implementers, verify every API contract and visual artifact, and run Playwright + pytest + Docker live QA before merging to `main`.

**Goal:** Resolve every item in the 18-point user revision list—fixing multi-tab/restart session persistence and auth/RBAC/CRUD gaps end to end, modeling the Brim 3D containment vessel via Sculta B-rep CAD + Three.js, upgrading Landing/Security/Architecture/Pricing/FAQ/Footer/Auth/Dashboard visuals and animations, adding regulatory pages, and shipping across clean May–June 2026 branches.

**Architecture:** Dual-layer coherence across backend persistence (`PostgreSQL` write-through + persisted RS256 JWKS + `jti` revocation + sliding `/auth/refresh`) and frontend reactive UX (`BroadcastChannel` cross-tab session sync, unified `CursorGlow` + `FluidAuraBg`, Sculta-modeled `.glb` vessel in Three.js, interactive SVG circuit diagram, Motion microinteractions, dark `SiteFooter`, and complete `/app/*` CRUD + `/app/profile`).

**Tech Stack:** FastAPI, SQLAlchemy + Alembic (`005_crud_and_sessions`), PostgreSQL, Valkey, Next.js 15 App Router, React 19, Tailwind CSS v4, Motion (`motion/react`), `@react-three/fiber`, `@react-three/drei`, Three.js, Recharts, Sculta (`wrong-nebula/sculta`), Playwright, pytest.

---

