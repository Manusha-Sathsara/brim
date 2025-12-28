# Brim — Brand Identity, Visual Design System & Investor Persona

> **Brand Name:** **Brim**  
> **Tagline:** *"Never spill past your limit."*  
> **Positioning:** Calm, financial-grade infrastructure that controls AI spend, routing, and reliability before waste happens.

---

## 1. Brand Persona & Voice
- **Archetype:** *The Precision Regulator* (inspired by **Stripe**, **Linear**, and **Datadog**—zero cheesy robot/brain mascots, zero neon purple AI gradients).
- **Voice Attributes:**
  - **Calm & Quantified:** Speaks in milliseconds, dollars saved, and exact ratios (`$1,840 saved · 12 ms cache hit`).
  - **Preventive, Not Alarmist:** Highlights blocked risks cleanly (*"Loop intercepted at call #6 — $42.10 saved"*) rather than screaming red banners everywhere.
  - **Developer-Respectful:** Leads with copy-pasteable 2-line diffs and curl commands, never marketing fluff.

---

## 2. Visual Identity & Logo Concept
- **Primary Mark:** A minimal geometric vessel/horizon emblem—two crisp horizontal containment lines with a precise liquid-level meniscus bar just below the upper rim ("right up to the brim, never spilling over").
- **SVG Concept (24×24 Grid):**
  ```svg
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M4 6H20" stroke="#10B981" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M5 10H19L17.5 19H6.5L5 10Z" stroke="#E2E8F0" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M6.2 13.5H17.8" stroke="#10B981" stroke-width="2" stroke-linecap="round"/>
  </svg>
  ```

---

## 3. Color System (Dark-First Financial Telemetry)

| Token | Hex | Usage |
| :--- | :--- | :--- |
| `--bg-canvas` | `#0B0F14` | Primary app background (obsidian slate, easy on eyes) |
| `--bg-surface` | `#121821` | Cards, navigation rail, code panels |
| `--bg-elevated` | `#1A222E` | Modals, hover rows, dropdowns |
| `--border-subtle` | `#243040` | Crisp 1px structural dividers |
| `--text-primary` | `#F1F5F9` | Headings, metric figures |
| `--text-secondary` | `#94A3B8` | Labels, secondary descriptions |
| `--brand-emerald` | `#10B981` | Savings, cache hits, healthy capacity, primary CTAs |
| `--signal-amber` | `#F59E0B` | 80% budget warning, fallback model active |
| `--signal-crimson` | `#EF4444` | Blocked runaway loop, hard budget exceeded, key revoked |
| `--signal-cyan` | `#06B6D4` | RAG citation badges & trace IDs |

---

## 4. Typography & Data Display
- **UI Sans:** `Inter` (clean geometric legibility for navigation and copy).
- **Monospace / Financial Figures:** `JetBrains Mono` with `font-variant-numeric: tabular-nums` so live dollar counters, token counts, and latency tables never jitter as numbers update.

---

## 5. Dashboard UX Principles ("3-Second Clarity")
1. **Top KPI Strip (Always Visible):** *Net Spend Today*, *Prevented Waste (Loops + Cache)*, *Cache Hit Ratio (%)*, *P95 Gateway Overhead (ms)*.
2. **Hero Component — The "Brim Meter":** Each Virtual Key shows a crisp horizontal gauge filling toward its daily/monthly cap (`#10B981` -> `#F59E0B` at 80% -> `#EF4444` hard stop at 100%).
3. **2-Line Quickstart Card:** New workspaces show an interactive language switcher (`Python` / `TypeScript` / `curl`) pre-filled with their `base_url` and virtual key so time-to-first-request is `< 2 minutes`.
