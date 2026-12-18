---
name: micro-interactions
description: Adds or matches micro-interactions on a website, the small feedback animations on hover, press, focus, toggle, copy, and input. Use when asked to "add micro animations", "add hover effects", "make the buttons feel alive", "polish the interactions", "it feels static", or to match the hover and press states of an original site during a website clone. Measures the reference's real hover and press behavior with a probe script when a reference URL exists, implements each state with cheap CSS transitions, and verifies the build responds the same way. Not for scroll or page-load animation (use web-animations) or for making demos functional (use interactive-showcases).
---

# Micro-interactions

Small, fast feedback that tells the user the interface heard them. Every interactive element gets a defined rest, hover, press, and focus state.

- **IS:** hover, press, focus-visible, selected, toggled, copied, input focus and validation, tooltip and menu open.
- **IS NOT:** entrance or scroll animation, decorative loops, or behavior changes.

General motion rules (easing, duration, properties, reduced motion) live in `../design-to-code/references/motion.md`. Read it first. This skill adds the workflow and the per-element recipes.

## Workflow

Copy this checklist:

```text
Micro-interactions progress:
- [ ] 1. Collect evidence from the reference, if there is one
- [ ] 2. Inventory every interactive element type in the build
- [ ] 3. Write the state table
- [ ] 4. Add motion tokens
- [ ] 5. Implement the states
- [ ] 6. Verify with the probe, the keyboard, and reduced motion
```

### 1. Collect evidence

When a reference URL exists (a clone, a redesign, "like this site"), measure it instead of guessing. `SCRIPTS` is `../reverse-engineer-website/scripts` relative to this file.

```bash
node "$SCRIPTS/probe.mjs" "<reference-url>" --out .rea/motion/reference
```

Skip this if `.rea/motion/reference/summary.md` already exists. Read its **Hover and press** table and open `hover-states.png`. Each row gives the properties that change, the transition duration and easing, the inner parts that move (an arrow, an icon), and the press change.

If the probe cannot open the site, do not work around the block. Use the screenshots and mark every state as inferred.

With no reference at all, every state is a design decision: use the defaults below.

### 2. Inventory

List each *type* of interactive element once: primary button, secondary button, text link, nav link, icon button, card link, input, select, checkbox, switch, tab, accordion trigger, menu item, copy button. Find them in the code, not from memory.

### 3. State table

| Element | Rest | Hover | Press | Focus-visible | Disabled | Source |
|---|---|---|---|---|---|---|
| Primary button | `bg #2563eb` | `bg #1d4ed8`, arrow +4px, 180ms ease | `scale(0.97)` 160ms | 2px ring, offset 2px | 50% opacity, no hover | observed |

Fill one row per element type. `Source` is `observed` (from the probe), `inferred`, or `default`. Observed values win over every default.

### 4. Tokens

Put durations and curves in one place and reuse them. Extend the project's existing tokens if it has them.

```css
:root {
  --ease-out: cubic-bezier(0.23, 1, 0.32, 1);
  --duration-press: 160ms;
  --duration-hover: 180ms;
  --duration-reveal: 220ms;
}
```

Replace these with the reference's measured values when they were observed.

### 5. Implement

Recipes for each element are in [recipes.md](references/recipes.md). Rules that apply to all of them:

- Use CSS transitions. They retarget when the pointer leaves halfway. Do not use keyframes or a JavaScript library for hover and press.
- Name the properties: `transition: background-color 180ms ease, transform 160ms var(--ease-out)`. Never `transition: all`.
- Move things with `transform` and `opacity`. Never animate `width`, `height`, `margin`, `padding`, or `top` for feedback.
- Gate hover: `@media (hover: hover) and (pointer: fine)`. Touch devices get the press state instead.
- Press feedback on pointer-down, 100 to 160ms. Exits are as fast or faster than entrances.
- The element's box never changes size between states. No hover that shifts neighbors.
- Focus rings appear instantly and are never removed. Use `:focus-visible`.
- No animation on anything triggered from the keyboard.
- Disabled elements have no hover or press response.

Defaults when nothing was observed:

| Interaction | Default |
|---|---|
| Button hover | Background or border color shift, 150 to 200ms `ease` |
| Button press | `scale(0.97)`, 160ms `var(--ease-out)` |
| Link with arrow | Arrow `translateX(3px)`, 200ms `ease` |
| Text link | Underline or color change, 150ms `ease` |
| Card that is a link | Border or shadow change, 200ms. Lift only if the reference lifts |
| Icon button | Background tint, 150ms |
| Input focus | Border and ring color, 150ms |
| Switch | Thumb `translateX`, 200ms `var(--ease-out)` |
| Copy button | Swap to a check icon for 1.5s, then back |
| Tooltip | 300ms open delay, 150ms fade; instant for the next tooltip in the same group |

Restraint matters. Hover on a card that is not clickable, a pulse on a persistent badge, or a bounce on a button that is pressed all day are defects, not polish.

### 6. Verify

```bash
node "$SCRIPTS/probe.mjs" http://localhost:3000 --out .rea/motion/build \
  --against .rea/motion/reference/report.json
```

- `hoverResponding` and `pressResponding` should match the reference, or equal the number of rows in your state table when there is no reference.
- Open the build's `hover-states.png` next to the reference's. Compare what changes, not only that something changes.
- Compare durations and easings in the two `summary.md` tables.
- Tab through the page: every interactive element shows a focus ring, and nothing animates on key presses.
- Run once with `--reduced-motion`: color and opacity feedback stays, movement is gone.
- If a static screenshot comparison exists for this project, run it again. Micro-interactions must not change the resting page.

## Exit gate

- Every element type in the inventory has a row in the state table and matches it in the browser.
- Observed reference states are matched; the rest are labelled inferred or default.
- No `transition: all`, no layout-property animation, no ungated hover.
- Focus-visible works on every interactive element.
- The reduced-motion path exists.
- The probe was run on the build and its results are reported, including anything that still differs.


## Tactile & Touch-Safe Micro-Interaction Rules (`webtrace`)

- **Guard hover styles for pointer devices:** Wrap all `:hover` rules in `@media (hover: hover) and (pointer: fine)` so hover states never stick after a tap on touch screens.
- **Tactile press feedback:** Give clickable buttons and cards an immediate `:active` response (for example `transform: scale(0.97)`) and `touch-action: manipulation` to remove tap delay.
- **Popover / menu origin:** Scale popovers and menus from their trigger (`transform-origin`) rather than center, starting from `scale(0.95); opacity: 0`.
- **Pointer-following effects (`pointerSweep`):** When `.webtrace/motion/reference/report.json` reports `pointerEffects`, reproduce spotlight gradients, magnetic shifts, or subtle 3D tilts using CSS custom properties (`--x`, `--y`) updated via `requestAnimationFrame`, and disable them on coarse touch pointers or `prefers-reduced-motion: reduce`.

- **Custom cursors & pointer trails (`customCursor`):** When `.webtrace/motion/reference/report.json` reports `customCursor.detected` (`customCursorFollowers > 0`), reproduce the custom cursor follower, trail snapping/lerp, brand-surface contrast inversion, and contextual hover labels strictly inside `@media (pointer: fine)` and disable both the custom cursor and `cursor: none` under `prefers-reduced-motion: reduce`.
