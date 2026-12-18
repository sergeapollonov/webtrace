---
name: web-animations
description: Adds or matches page-level animation on a website, including load entrances, scroll reveals, staggered lists, sticky header changes, logo marquees, looping ambient motion, counters, text reveals, and parallax. Use when asked to "add animations", "animate this page", "add scroll animations", "make it feel like the original", "the clone is static", or to reproduce the motion of an original site during a website clone. Measures the reference's real animations (durations, easings, keyframes, scroll triggers, libraries) with a probe script when a reference URL exists, writes a motion spec, implements it with the cheapest tool that works, and verifies the build without breaking the static screenshot match. Not for hover and press feedback (use micro-interactions) or for making demos functional (use interactive-showcases).
---

# Web animations

Motion that plays on load, on scroll, or continuously. In a clone, the goal is the original's motion, not more motion.

- **IS:** entrances, scroll reveals, staggers, sticky bar changes, marquees, ambient loops, counters, text reveals, scroll-linked movement.
- **IS NOT:** hover or press feedback, or widgets that need to function.

General motion rules live in `../design-to-code/references/motion.md`. Read it first. Where a reference was measured, the measurement outranks every default there and here.

## Workflow

Copy this checklist:

```text
Web animations progress:
- [ ] 1. Collect evidence from the reference, if there is one
- [ ] 2. Write the motion spec
- [ ] 3. Choose the tool per animation
- [ ] 4. Implement, visible by default
- [ ] 5. Confirm the static comparison still passes
- [ ] 6. Verify with the probe and with reduced motion
```

### 1. Collect evidence

`SCRIPTS` is `../reverse-engineer-website/scripts` relative to this file.

```bash
node "$SCRIPTS/probe.mjs" "<reference-url>" --out .rea/motion/reference
```

Skip this if `.rea/motion/reference/summary.md` already exists. Read these sections and open the images:

| Section in `summary.md` | Image | Tells you |
|---|---|---|
| On load | `load-filmstrip.png` | What enters in the first 3 seconds: property, from and to, duration, delay, easing |
| Looping | none | Infinite animations: marquees, pulses, floats, and their period |
| Triggered by scrolling | `scroll-reveals.png` | Reveals: what changes, how long, and at which scroll positions |
| Script-driven motion | none | Elements moved from JavaScript every frame: parallax, scroll-linked, library-driven |
| Sticky bars | none | How the header changes after scrolling |
| Libraries detected | none | GSAP, Motion, Lenis, Swiper, Lottie, and others |

The full keyframes for every animation are in `report.json`.

What the probe cannot see: motion inside `<canvas>`, WebGL, Lottie, and video; pointer-follow effects; anything that needs a real user gesture. Find those in the screenshots and the widget list, and treat them as media unless rebuilding them is in scope.

If the probe cannot open the site, do not work around the block. Infer motion from the screenshots and record it as inferred.

### 2. Write the motion spec

One row per distinct animation, not per element:

| Animation | Elements | Trigger | From -> to | Duration | Delay or stagger | Easing | Repeats | Source |
|---|---|---|---|---|---|---|---|---|
| Hero rise | h1, subhead, CTA | load | `opacity 0, y 24px -> none` | 700ms | 100ms, +80ms each | `cubic-bezier(0.23,1,0.32,1)` | once | observed |
| Logo ticker | logo row | always | `x 0 -> -50%` | 18s | none | linear | infinite | observed |

`Source` is `observed`, `inferred`, or `default`. With no reference, justify each row: name what it explains or draws attention to. Drop rows that have no purpose.

### 3. Choose the tool

Use the first option that can do the job:

| Need | Tool |
|---|---|
| Entrance on load | CSS `@keyframes` with `animation-fill-mode: both` |
| Reveal when scrolled into view | CSS class toggled once by one shared `IntersectionObserver` |
| Progress tied to scroll position | CSS scroll-driven animation (`animation-timeline: view()`), inside `@supports`, with a static fallback |
| Marquee, pulse, float | CSS `@keyframes`, `infinite` |
| Counter, typewriter | Small client component with `requestAnimationFrame` |
| Springs, layout animation, exit animation, shared-element moves | Motion (`motion` package). Only when the reference needs it |
| Timeline choreography or pinned scroll scenes the reference clearly uses | GSAP with ScrollTrigger. Confirm the dependency with the user first |

Do not add a library because the original used one. Add it only when the motion cannot be reproduced without it. Smooth-scroll libraries (Lenis, Locomotive) change native scrolling: add one only if the user asks for it.

Recipes: [recipes.md](references/recipes.md).

### 4. Implement, visible by default

- Content is visible without JavaScript. Hide elements for a reveal only after a script has confirmed it is running, for example under `html.js-ready`.
- Reveals fire once. Do not replay when scrolling back up unless the reference does.
- The end state of every animation is the resting layout. No leftover transforms.
- Animate `transform` and `opacity`. `clip-path` and `filter` only when the reference uses them.
- Stagger 30 to 80ms per item. Never block interaction while a stagger plays.
- Marquees: duplicate the content, hide the copy from assistive technology, pause on hover and focus, stop under reduced motion.
- Loops stop when off screen if they cost anything (canvas, video, large blurs).
- Keep client boundaries small in Next.js: a `Reveal` wrapper is a client component; the section inside stays a server component.
- Every animation has a reduced-motion path: opacity only, or nothing.

### 5. Confirm the static comparison still passes

Animation must not change the resting page. If the project has a static reference comparison, run it again:

```bash
node "$SCRIPTS/snapshot.mjs" http://localhost:3000
node "$SCRIPTS/compare.mjs" .rea/reference/desktop.png .rea/build/desktop.png --out .rea/compare/desktop
```

`snapshot.mjs` scrolls through the page once and then freezes CSS animations at their end state. If a section is now blank or shifted in the build screenshot, a reveal did not fire or an end state is wrong. Fix the animation, not the comparison.

### 6. Verify

```bash
node "$SCRIPTS/probe.mjs" http://localhost:3000 --out .rea/motion/build \
  --against .rea/motion/reference/report.json
```

- Compare `onLoadAnimations`, `loopingAnimations`, `scrollTriggeredAnimations`, `scriptDrivenElements`, and `stickyBarsThatChange` with the reference. Counts can differ slightly when one animation is implemented with fewer properties; missing categories cannot.
- Compare durations, delays, and easings in the two `summary.md` files against the motion spec.
- Open `load-filmstrip.png` and `scroll-reveals.png` from both runs side by side.
- Run once more with `--reduced-motion --out .rea/motion/build-reduced`: movement is gone or replaced by fades, and all content is visible.
- Check the console for errors and watch one full scroll for dropped frames.

## Exit gate

- Every row of the motion spec is implemented or explicitly dropped with a reason.
- Observed timing and easing were used where they were measured.
- The page is complete and readable with JavaScript disabled and with reduced motion.
- The static comparison did not get worse.
- No new dependency was added without a need the spec shows.
- The probe was run on the build and remaining differences are reported.


## Compositor Performance & Easing Discipline (`webtrace`)

- **Never use `transition: all`.** Specify exact animated properties to avoid layout thrashing and unexpected property transitions.
- **Animate compositor-friendly properties only** (`transform`, `opacity`, `clip-path`). Avoid animating `width`, `height`, `top`, `left`, `margin`, or `padding` on scroll or hover.
- **Directional easing:**
  - Entering elements: `ease-out` (snappy start, gentle settle).
  - Exiting elements: `ease-in` (leaves quickly without stealing focus).
  - Morphing / layout movement: `ease-in-out` or physics-based springs.
- **No `scale(0)` pops:** Start subtle entrances from `scale(0.95); opacity: 0` rather than `scale(0)`.
- **Respect `prefers-reduced-motion: reduce`:** Disable spatial travel and continuous loops, keeping state changes visible via instant switches or gentle opacity fades.

- **Repeating text / scramble loops (`textLoops`):** When `.webtrace/motion/reference/report.json` reports `textAnimationLoops > 0` (character scramble, typewriter, or cycling headline words), lock each character or word slot to its measured pixel width (applying `scaleX` compression on wider transient glyphs) so surrounding copy never jitters horizontally, and render static final text under `prefers-reduced-motion: reduce`.
- **Avoid Tailwind v4 `translate` + `@keyframes transform` double-offset:** Tailwind CSS v4's `-translate-x-1/2` emits the individual CSS `translate` property, which stacks additively with `@keyframes` `transform: translate3d(-50%, ...)` (resulting in `-100%`). Center floating bars with a flex wrapper (`fixed inset-x-0 flex justify-center pointer-events-none`) and animate vertical Y only.
- **Transient page loaders / intro curtains (`preloader: 1`):** When `.webtrace/motion/reference/report.json` reports `preloader: 1` (`## Page loader / intro curtain`), reproduce the full-screen loading counter / progress bar / exit curtain on initial load (unmounting or setting `pointer-events: none` after exit, and shortening to a gentle fade under `prefers-reduced-motion: reduce`) — note that self-removing preloaders detach before `capture.mjs` saves `page.html`.
- **Smooth scroll & anchor navigation (`smoothNavigation: 1`):** When `.webtrace/motion/reference/report.json` reports `smoothNavigation: 1` (or `Lenis smooth scroll` in `libraries`), implement smooth eased anchor navigation (`lenis.scrollTo(target, { offset })` with `scroll-margin-top` for fixed navbars) and inertial wheel scrolling instead of instant `#hash` jumps — disabled under `prefers-reduced-motion: reduce`, and without putting raw `scroll-behavior: smooth` on `html` where it interferes with programmatic instant scroll resets.
