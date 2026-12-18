<div align="center">

# webtrace

**Local-first AI agent skills & Playwright/CDP toolkit to reverse engineer any live website into clean, interactive Next.js/React code — zero API keys required.**

[![CI](https://github.com/sergeapollonov/webtrace/actions/workflows/ci.yml/badge.svg)](https://github.com/sergeapollonov/webtrace/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-2563eb?style=flat-square)](LICENSE)
[![Node >=20](https://img.shields.io/badge/node-%3E%3D20-16a34a?style=flat-square)](skills/reverse-engineer-website/scripts/package.json)
[![Engine: Local Playwright + CDP](https://img.shields.io/badge/engine-Playwright%20%2B%20CDP-0f172a?style=flat-square)](skills/reverse-engineer-website/scripts/capture.mjs)
[![Tokens: W3C DTCG + Tailwind v4](https://img.shields.io/badge/tokens-W3C%20DTCG%20%2B%20Tailwind%20v4-38bdf8?style=flat-square)](skills/reverse-engineer-website/scripts/tokens.mjs)
[![Security: SkillSpector Audited](https://img.shields.io/badge/security-SkillSpector%20audited-7c3aed?style=flat-square)](#security--verification)

</div>

## Live Proof (Real Run — `4.62%` Pixel Diff, `+21px` Height Delta)


https://github.com/user-attachments/assets/f2d77ecd-e00e-444d-a6fc-63fe903d50f9


Original live site on the left, rebuilt Next.js + Tailwind v4 app on the right — captured, tokenized, probed, and verified 100% locally with **zero API keys**:

![Original site (left) vs rebuilt Next.js build (right) — 3.78% hero mismatch](docs/showcase/comparison-hero.jpg)

```text
Reference 1440x4593  Build 1440x4614   |  probe.mjs --against parity:
Height delta: +21px (0.45%)            |  onLoadAnimations         9  vs  9
Overall mismatch: 4.62%                |  preloader (0% -> 100%)   1  vs  1
                                       |  loopingAnimations        4  vs  4
  Tile 1 (0–900)     3.78%             |  customInteractiveGroups  1  vs  1  (horizontal hover-accordion)
  Tile 3 (1800–2700) 3.56%             |  customCursorFollowers    7  vs  7  (6-dot trail + HOVER pill)
  Tile 5 (3600–4500) 2.39%             |  textAnimationLoops       1  vs  1  (width-locked scramble)
                                       |  smoothNavigation (Lenis) 1  vs  1
```

<details>
<summary>View full-page side-by-side comparison (hero to footer, 1440×4593)</summary>

![Full-page desktop comparison](docs/showcase/comparison-overview.jpg)

</details>

---

## Quick Install

Install all 6 focused skills into your AI coding agent (Antigravity, Claude Code, Cursor, Codex, GitHub Copilot) with one command:

```bash
npx skills add sergeapollonov/webtrace
```

Then give your agent a URL:

```text
Reverse engineer https://example.com into Next.js
```

No paid scraper API keys, no 14-skill bloat, no Python or Remotion dependencies — just **Node.js 20+** and your local Chrome/Edge/Chromium.

---

## Why `webtrace`?

| Capability | Cloud-scraper workflows | `webtrace` (Local-First) |
|---|---|---|
| **API Keys / Cost** | Requires external scraper API key; lazy-load scrolling gated behind paid plan | **100% local Playwright** — zero API keys, free lazy-load auto-scroll (`img.decode()` + `IntersectionObserver`) |
| **Tall Page Screenshots** | Hard 40 MP (~27k px) ceiling; `fullPage: true` resizes viewport and breaks flex/`vh` layouts | Viewport-preserving band-by-band **Sharp stitching** at any height — never deforms live layout |
| **Design Tokens** | Agent guesses colors, radii, and typography from PNGs | **`tokens.mjs`** extracts clustered **W3C DTCG (`tokens.json`)** + drop-in **Tailwind v4 `@theme` & `:root` (`tokens.css`)** |
| **Layout Accuracy** | One wrong section height shifts the entire page diff | **`sections.json`** maps landmark bounding boxes (`x, y, width, height`, `grid`/`flex`, `gap`, `padding`) |
| **Deep Asset Recovery** | Basic `<img>` list only | Highest-res `srcset`/`<picture>`, CSS `background-image`, and deduplicated **inline `.svg` export** |
| **SPA & Rich Media Intel** | Blind to Lottie, Rive, GLB, sourcemaps | **`artifacts.json`** passively records Lottie `.json`, `.riv`, `.glb`/`.gltf`, public `*.map`, and API origins |
| **Motion & Widget Probing** | Misses plain-`<div>` tabs, hover-accordions, custom cursors, preloaders, and `<canvas>` | **`probe.mjs` v2** detects **CDP non-ARIA & horizontal hover-accordions**, **custom pixel/trail cursors**, **self-removing preloaders at `t=0`**, **repeating text scrambles**, **Lenis smooth navigation**, **`pointerSweep`**, and **3-frame canvas/video activity** |
| **Live Browser Attach** | Isolated headless browser only | Optional **`--cdp-url`** flag on all browser scripts to attach to an existing Chrome DevTools session |
| **Workflow Modes** | Single-page 1:1 copy only | Supports **1:1 Clone**, **Multi-Page (`--routes`)**, **Rebrand (`--rebrand`)**, and **Interactive Demo-State** |
| **Package Footprint** | 14 skills (~1.2 MB, Python + Remotion templates) | **6 Focused Core skills (~316 KB)** — single Node.js runtime, zero context bloat |

---

## Architecture

```text
URL / --routes (+ optional --cdp-url)
  ├─► capture.mjs ──► .webtrace/reference/ (PNGs, page.md, sections.json, artifacts.json, assets/*.svg)
  ├─► tokens.mjs  ──► .webtrace/reference/ (tokens.json [W3C DTCG], tokens.css [Tailwind v4 @theme], tokens.md)
  ├─► slice.mjs   ──► 900px overlapping tiles + overview.png
  └─► probe.mjs   ──► .webtrace/motion/reference/ (animations, CDP non-ARIA widgets, pointerSweep, canvas activity)
         │
         ▼
  design-to-code ──► snapshot.mjs + compare.mjs (tile-by-tile pixelmatch loop, ≥2 passes desktop & mobile)
         │
         ▼
  interactive-showcases + web-animations + micro-interactions ──► probe.mjs --against + ui-review (break-ui)
```

---

## Included Skills (6 Focused Core Skills)

| Skill | Purpose | Standalone? |
|---|---|---|
| [`reverse-engineer-website`](skills/reverse-engineer-website/SKILL.md) | Main 9-step local-first workflow orchestrator + Playwright/CDP CLI toolkit | Needs `design-to-code` |
| [`design-to-code`](skills/design-to-code/SKILL.md) | Turns visual references, `tokens.css`, and `sections.json` into responsive, mobile-native code | Yes |
| [`interactive-showcases`](skills/interactive-showcases/SKILL.md) | Working tabs, accordions, carousels, filters, pricing toggles, and Demo-State forms | Yes |
| [`web-animations`](skills/web-animations/SKILL.md) | Compositor-only (`transform`, `opacity`, `clip-path`) load, scroll, sticky, and loop choreography | Yes |
| [`micro-interactions`](skills/micro-interactions/SKILL.md) | Touch-safe `@media (hover: hover)` states, tactile `:active` press feedback, and `pointerSweep` effects | Yes |
| [`ui-review`](skills/ui-review/SKILL.md) | Final accessibility, mobile-native hygiene, reduced-motion, and `break-ui` stress-test audit | Yes |

The last five skills also work directly on any existing project:

```text
Add compositor-safe scroll animations to this landing page
Polish micro-interactions on buttons and cards with mobile-safe hover guards
Run a ui-review and break-ui stress test on http://localhost:3000
```

---

## CLI Toolkit Reference

Install dependencies once inside `skills/reverse-engineer-website/scripts`:

```bash
npm install --prefix skills/reverse-engineer-website/scripts
```

| Script | What it does | Example |
|---|---|---|
| `capture.mjs` | Local Playwright full-page capture, auto-scroll, stitching, `sections.json`, `artifacts.json`, SVG/image assets, and automatic tokens | `node capture.mjs https://example.com` |
| `tokens.mjs` | Standalone W3C DTCG (`tokens.json`) + Tailwind v4 `@theme` (`tokens.css`) extractor | `node tokens.mjs https://example.com` |
| `slice.mjs` | Cuts tall screenshots into overlapping 900 px tiles + overview | `node slice.mjs .webtrace/reference/desktop.png` |
| `probe.mjs` | Read-only motion, hover/press, ARIA + CDP non-ARIA widget, `pointerSweep`, and canvas activity probe | `node probe.mjs https://example.com` |
| `snapshot.mjs` | Full-page screenshots of the local build + console/network/overflow diagnostics | `node snapshot.mjs http://localhost:3000` |
| `compare.mjs` | Side-by-side reference vs. build tiles, diff heatmap, and ranked mismatch report | `node compare.mjs .webtrace/reference/desktop.png .webtrace/build/desktop.png` |

Every browser script supports `--cdp-url <ws://...|http://...>` to attach to an already-open Chromium instance without closing it when finished. An optional `--provider context-dev` fallback is also supported if you need geo-routed captures (`--country`) via `CONTEXT_DEV_API_KEY`.

---

## Optional Companion Skills

`webtrace` intentionally omits heavy design-system, font-fitting, logo, and video skills to keep your agent's context clean and dependency-free. If you ever need them on demand, install them directly from [design.how](https://design.how):

```bash
npx skills add https://design.how --skill make-font --skill build-design-system --skill token-mapping
```

---

## Security & Verification

- **Read-only probing:** `probe.mjs` blocks all non-GET requests after initial load, never submits forms, and never reads cookies or storage.
- **Zero dependency vulnerabilities:** Audited with `npm audit` (`0 vulnerabilities`, `sharp >= 0.35.6`, `playwright-core`, `pixelmatch`).
- **Audited with NVIDIA SkillSpector:** Scanned recursively across all 6 skills (`skillspector scan skills/ --recursive --no-llm`) with zero CVEs, zero credential-file harvesting, zero prompt-injection findings, and zero YARA hits.
- **CI Verified:** GitHub Actions validates syntax (`node --check`), CLI `--help` output, and `SKILL.md` YAML frontmatter on every push.

## Limits & Responsible Use

- **Public pages only:** Pages behind logins, paywalls, or anti-bot challenges are strictly out of scope.
- **No backend recreation:** Interactive client widgets and Demo-State UI work; authentication, databases, and payments remain inert.
- **Rights & licensing:** Only clone sites whose brand, copy, and assets you have the right to reuse — or use **Rebrand Mode** (`references/modes.md`) to build an original site inspired by a layout.

## Credits & License

Licensed under the [MIT License](LICENSE).

- Derived from [`REA-Web`](https://github.com/Atharvsinh-codez/REA-Web) and [`design-to-code`](https://github.com/Atharvsinh-codez/skills) by Atharv Jadav (MIT).
- `ui-review` derived from [`design.how`](https://github.com/arla6ka/design.how) by Arlan Marat (MIT).
- Architectural inspirations: W3C/Tailwind token clustering from [`dembrandt`](https://github.com/dembrandt/dembrandt), section-geometry guidance from [`screenshot-to-code`](https://github.com/abi/screenshot-to-code), deep asset extraction from [`SingleFile`](https://github.com/gildas-lormeau/SingleFile), SPA artifact discovery from [`morluto/rea`](https://github.com/morluto/rea), and motion/mobile-native craft principles from Emil Kowalski.
