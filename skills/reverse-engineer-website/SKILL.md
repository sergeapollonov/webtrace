---
name: reverse-engineer-website
description: Rebuilds any public website as responsive, interactive code from nothing but its URL — 100% locally via Playwright and CDP with zero API keys required. Extracts full-page screenshots (with free lazy-load auto-scroll and >40MP stitching), W3C Design Tokens + Tailwind v4 @theme, section geometry (sections.json), deep assets (img/srcset, CSS backgrounds, inline SVGs), SPA artifacts, and CDP motion/widget probes, then rebuilds with design-to-code, verifies tile by tile with pixelmatch, brings interactions and animations to life, and runs a final UI/mobile-native/break-ui audit.
---

# Reverse engineer a website (`webtrace`)

Turn one URL (or a route list) into a working, responsive codebase that matches the original page in layout, tokens, motion, and interactivity — **100% locally, with zero API keys required**.

```text
URL -> local capture + tokens + sections -> slice -> CDP motion probe -> build -> compare + fix -> bring to life -> review -> hand over
```

- **IS:** a local-first, URL-driven pipeline powered by Playwright, CDP, and Sharp that extracts real visual and structural evidence (`.webtrace/reference/`), rebuilds clean semantic code with `design-to-code`, verifies pixel parity tile by tile, and reproduces animations and working widgets.
- **IS NOT:** a scraper that copies raw HTML/CSS verbatim, a screenshot pasted behind a page, or a tool to bypass logins, paywalls, or anti-bot challenges.

## Companion skills

Read each companion skill when its step begins and follow it in full:

| Skill | Path | Used in |
|---|---|---|
| `design-to-code` | `../design-to-code/SKILL.md` | Step 5, responsive semantic build |
| `interactive-showcases` | `../interactive-showcases/SKILL.md` | Step 8, tabs, accordions, carousels, Demo-State |
| `web-animations` | `../web-animations/SKILL.md` | Step 8, compositor-safe load/scroll/loop motion |
| `micro-interactions` | `../micro-interactions/SKILL.md` | Step 8, hover, press, focus, and pointer effects |
| `ui-review` | `../ui-review/SKILL.md` | Step 9, final accessibility, mobile-native, and `break-ui` stress-test |

Requirements: **Node.js 20+** and any local Chromium browser (Chrome, Edge, or `npx playwright-core@1.50.0 install chromium`). Install script dependencies once:

```bash
npm install --prefix "$SKILL_DIR/scripts"
```

Run all scripts from the project root so `.webtrace/` lands there. Every script supports `--help`.

## Progress checklist

```text
webtrace progress:
- [ ] 1. Confirm URL (or --routes), mode (1:1 / Rebrand / Demo-State), and stack
- [ ] 2. Capture reference locally (screenshots, sections.json, tokens.css/json, assets, artifacts.json)
- [ ] 3. Slice and inspect every reference tile + sections.json + tokens.md
- [ ] 4. Probe motion, CDP non-ARIA widgets, pointer effects, and canvas/video activity
- [ ] 5. Scaffold project and build with design-to-code using tokens.css and sections.json
- [ ] 6. Screenshot local build (snapshot.mjs) and compare side by side (compare.mjs)
- [ ] 7. Fix visible differences and re-compare (at least two passes per viewport)
- [ ] 8. Bring it to life: showcases, animations, micro-interactions, and probe --against check
- [ ] 9. Run project checks + ui-review (accessibility, mobile-native, break-ui) and hand over
```

## 1. Confirm URL, mode, and stack

- Take the URL (or list of routes) as given. Ask which stack to use in one brief question, with **Next.js as the recommended default** (Vite + React or another stack on request). Setup details: [build-stack.md](references/build-stack.md).
- Supported modes (details in [modes.md](references/modes.md)):
  - **1:1 Clone (default):** Recreate the page accurately as clean semantic code with working widgets and motion.
  - **Multi-Page (`--routes /,/pricing,/about`):** Capture each route into `.webtrace/reference/<slug>/`, extract the shared `<header>`/`<nav>`/`<footer>` into a single app shell layout first, then build per-route views.
  - **Rebrand / Inspiration (`--rebrand brand.json`):** Keep the reference's layout geometry (`sections.json`), responsive grids, and motion choreography (`probe.mjs`), while mapping colors, typography, logos, and copy to the user's brand specification.
  - **Interactive Demo-State:** Give search boxes, filters, pricing toggles, and non-auth forms (newsletter/contact) working local UI state (mock filtering, validation, "Submitted in demo mode" toast) while keeping login/checkout/payment screens strictly inert.
- Refuse pages behind logins, paywalls, or bot challenges. Remind the user briefly that they are responsible for rights to reuse third-party brand assets and copy.

## 2. Capture the reference locally (zero API keys)

Run `capture.mjs` directly — **do not ask for any API key**:

```bash
node "$SKILL_DIR/scripts/capture.mjs" "https://example.com" --out .webtrace/reference
```

This single command:
- Launches local Chrome/Edge/Chromium headlessly (or attaches to an existing session via `--cdp-url`),
- Dismisses common cookie banners and runs free lazy-load auto-scroll with `img.decode()`,
- Captures full-page `desktop.png` (`1440x900`) and `mobile.png` (`390x844`) — automatically stitching bands for pages taller than 14,000 px with no 40 MP cap,
- Exports `page.md`, `page.html`, `metadata.json`, `sections.json` (exact landmark heights and grid/flex layouts), `artifacts.json` (Lottie/Rive/GLB/sourcemaps/API origins), remote images (`srcset` + CSS `background-image`), and deduplicated inline `.svg` files into `.webtrace/reference/assets/`,
- Automatically extracts W3C Design Tokens (`tokens.json`), drop-in Tailwind v4 `@theme` + `:root` (`tokens.css`), and `tokens.md`.

Provider options (including `--cdp-url` and optional `--provider context-dev` fallback): [providers.md](references/providers.md).

## 3. Slice and inspect every tile

```bash
node "$SKILL_DIR/scripts/slice.mjs" .webtrace/reference/desktop.png
node "$SKILL_DIR/scripts/slice.mjs" .webtrace/reference/mobile.png
```

Inspect every tile in `.webtrace/reference/desktop-tiles/` and `mobile-tiles/`, plus read `.webtrace/reference/sections.json`, `tokens.md`, and `artifacts.json`. Never rely on `overview.png` alone.

## 4. Probe motion, custom non-ARIA widgets, pointer effects, and canvas activity

```bash
node "$SKILL_DIR/scripts/probe.mjs" "https://example.com" --out .webtrace/motion/reference
```

Read `.webtrace/motion/reference/summary.md` and inspect generated contact sheets. `probe.mjs` v2 captures:
- Load, looping, and scroll-triggered CSS/WAAPI/script animations,
- Sticky bar changes on scroll, hover/press state transitions,
- Standard ARIA tabs, accordions, carousels, AND **plain-`<div>` non-ARIA interactive groups** (detected via CDP `DOMDebugger.getEventListeners` + `MutationObserver`),
- Cursor-following **`pointerSweep`** effects (spotlight, 3D tilt, `--x`/`--y` vars),
- **`richMediaRegions`** (3-frame `pixelmatch` activity check on `<canvas>`/WebGL/`<video>`/large `<svg>`).

## 5. Scaffold and build with `design-to-code`

Read `../design-to-code/SKILL.md`. Before writing components:
1. Import or adapt `.webtrace/reference/tokens.css` (`@theme` / `:root` variables) so exact colors, type scales, radii, shadows, and easing curves are wired from the start.
2. Match the section heights and `grid`/`flex` structures recorded in `.webtrace/reference/sections.json` so vertical rhythm aligns on the first pass.
3. Reuse downloaded assets and exported inline SVGs from `.webtrace/reference/assets/` (or substitute cleanly in Rebrand mode).
4. Keep the static layout clean first; do not add scroll/load animations until Step 8.

## 6. Screenshot build and compare side by side

```bash
node "$SKILL_DIR/scripts/snapshot.mjs" http://localhost:3000 --out .webtrace/build
node "$SKILL_DIR/scripts/compare.mjs" .webtrace/reference/desktop.png .webtrace/build/desktop.png --out .webtrace/compare/desktop
node "$SKILL_DIR/scripts/compare.mjs" .webtrace/reference/mobile.png .webtrace/build/mobile.png --out .webtrace/compare/mobile
```

Also inspect `.webtrace/build/snapshot.json` and fix every console error, failed request, or horizontal overflow. Details: [comparison-loop.md](references/comparison-loop.md).

## 7. Fix differences and re-compare

Always start at the **first diverging tile** (a single section height mismatch shifts everything below it). Use `--crop x,y,w,h` for full-resolution close-ups. Complete **at least two** full compare-and-fix passes on both desktop and mobile (stop after six passes without progress and report what remains).

## 8. Bring it to life

Only after the static layout matches:
1. Run `../interactive-showcases/SKILL.md` (ARIA and custom non-ARIA tabs, accordions, carousels, Demo-State filters/forms).
2. Run `../web-animations/SKILL.md` (measured load, scroll, sticky, and looping animations using compositor-only properties).
3. Run `../micro-interactions/SKILL.md` (hover wrapped in `@media (hover: hover) and (pointer: fine)`, `:active` press scale, focus rings, and any measured `pointerSweep` effects).

Verify against the reference probe and reduced motion:

```bash
node "$SKILL_DIR/scripts/probe.mjs" http://localhost:3000 --out .webtrace/motion/build --against .webtrace/motion/reference/report.json
node "$SKILL_DIR/scripts/probe.mjs" http://localhost:3000 --reduced-motion --out .webtrace/motion/build-reduced
```

Re-run Step 6 afterwards to confirm resting visual parity did not regress.

## 9. Review and hand over

1. Run project checks (`lint`, `typecheck`, production `build`).
2. Read `../ui-review/SKILL.md` and audit desktop + mobile for accessibility, mobile-native polish, and `break-ui` stress-testing. Fix blocking functional/accessibility/overflow defects while keeping the original design as the visual spec.
3. Report: project path, stack, start command, URLs/viewports compared, final mismatch % and height delta per viewport, probe `--against` count summary, all substitutions (fonts, media, canvas scenes), open review findings, and exactly one verdict: **READY**, **READY WITH SUBSTITUTIONS**, **NOT READY**, or **UNVERIFIED**.
