---
name: interactive-showcases
description: Makes the interactive parts of a website actually work, such as feature tabs, accordions and FAQs, carousels and testimonial sliders, pricing toggles, before/after sliders, code blocks with tabs and copy buttons, product demo mockups, auto-playing demos, menus, and video sections. Use when asked to "make the showcase work", "make the tabs and sliders functional", "add working demos", "the clone is just pictures", "build an interactive product demo", or to reproduce the working widgets of an original site during a website clone. Inventories the reference's widgets and records each state with a probe script when a reference URL exists, rebuilds each one as real accessible DOM with keyboard support, and verifies that every widget switches, opens, and advances. Not for hover feedback (use micro-interactions) or scroll and load animation (use web-animations).
---

# Interactive showcases

A showcase is any section a visitor can operate: click a tab and see another view, open a question, slide between testimonials, flip a pricing toggle, watch a product demo play. A static picture of a showcase is not a showcase.

- **IS:** widgets that change what is shown, built as real DOM with native semantics and keyboard support.
- **IS NOT:** a backend, real accounts, real payments, or a rebuild of the product behind the page.

Motion rules live in `../design-to-code/references/motion.md`. Patterns with code are in [patterns.md](references/patterns.md).

## Workflow

Copy this checklist:

```text
Interactive showcases progress:
- [ ] 1. Inventory every showcase and its states
- [ ] 2. Decide for each: working widget or media
- [ ] 3. Collect the content of every state
- [ ] 4. Build with the right pattern
- [ ] 5. Verify that each one works, by probe and by keyboard
```

### 1. Inventory

When a reference URL exists, record what it has. `SCRIPTS` is `../reverse-engineer-website/scripts` relative to this file.

```bash
node "$SCRIPTS/probe.mjs" "<reference-url>" --out .rea/motion/reference
```

Skip this if `.rea/motion/reference/summary.md` already exists. Read **Interactive widgets** and open `tabs-N.png`, `accordion-N.png`, and `carousel-N.png`: they show each state the probe reached by clicking.

The probe finds widgets that use ARIA roles, native elements, or known carousel libraries. Many sites build tabs and sliders from plain `div`s, which it cannot see. So also walk the reference screenshots tile by tile and list anything that looks operable: a row of labels above a panel, arrows or dots, a plus or chevron beside a question, a monthly/yearly switch, a play button, a draggable handle, a mockup with a cursor.

Write the inventory:

| Showcase | Location | Pattern | States | Trigger | Auto-plays | Source |
|---|---|---|---|---|---|---|
| Feature switcher | y 1600 | tabs | Editor, Preview, Deploy | click, arrow keys | no | observed |
| Testimonials | y 3200 | carousel | 4 slides | next button, swipe | no | observed |
| FAQ | y 4100 | accordion | 6 items, one open at a time | click | no | inferred |

### 2. Working widget or media

- If a visitor can operate it on the original, it must operate in the build.
- A product screenshot, device frame, or dashboard picture that nobody can operate stays an image.
- A looping product demo (typing, a cursor clicking through an app) is rebuilt as DOM only when it is the centerpiece of the section or the user asks. Otherwise use the captured media and record the substitution.
- Canvas, WebGL, Lottie, and Spline scenes are media unless rebuilding them is explicitly in scope.
- Third-party embeds (video players, calendars, chat) keep their embed, loaded lazily. Never copy their scripts by hand.

### 3. Collect the content of every state

A screenshot shows one state. The others still exist:

- Hidden tab panels and closed accordion answers are usually present in the captured `page.html` and `page.md`. Search there first.
- The probe's contact sheets show the states it clicked through.
- Carousel slides beyond the first are usually in the DOM too, with their images in `images.json`.
- What cannot be found is written as inferred, kept minimal, and reported. Never invent testimonials, prices, customer names, or metrics.

Put the content in a typed data array next to the component, one entry per state.

### 4. Build

Pick the pattern and follow it in [patterns.md](references/patterns.md):

| Showcase | Pattern | Element and roles | Keyboard |
|---|---|---|---|
| Feature or code switcher | Tabs | `role="tablist"`, `tab`, `tabpanel` | Arrow keys move, Home and End jump, Tab leaves |
| FAQ, expandable rows | Accordion | `<button aria-expanded aria-controls>` or `<details>` | Enter and Space toggle |
| Testimonials, galleries, logos | Carousel | Scroll-snap list plus previous and next buttons | Buttons focusable, arrow keys when the list is focused |
| Monthly or yearly pricing | Toggle | `role="switch"` or a radio group | Space toggles, arrows in a radio group |
| Before and after | Comparison slider | `<input type="range">` over two stacked images | Arrow keys move the handle |
| Code sample | Copy button | `<button>` with a live status | Enter and Space |
| Product demo loop | Scripted demo | Real DOM driven by a timeline | Pause control, pauses on hover and focus |
| Navigation dropdown, mobile menu | Disclosure or menu | `<button aria-expanded>` plus a panel | Escape closes, focus returns |
| Lightbox, video modal | Dialog | `<dialog>` with `showModal()` | Escape closes, focus trapped and returned |
| Video section | Native video | `<video>` with poster and controls | Native |

Rules for all of them:

- Use the project's accessible primitives if it has them (Radix, Base UI, Headless UI, shadcn/ui). Otherwise write the pattern from `patterns.md`. Do not hand-roll focus trapping when a native element does it.
- Reserve the height of the tallest state so the page does not jump when the state changes.
- State lives in one place. The URL hash or query holds it only if the reference does that.
- The first state is rendered on the server, so the section is complete before JavaScript loads and in static screenshots.
- Anything that plays by itself has a way to pause, pauses on hover and focus, stops off screen, and shows a fixed state under reduced motion.
- Forms and sign-up fields are inert or clearly mocked unless the user supplied a backend. Never collect real credentials or payment details.
- Transitions between states follow the reference: crossfade, slide, or instant. Keep them under 300ms unless measured otherwise.
- Icons are SVG. Arrow and chevron buttons have accessible names.

### 5. Verify

```bash
node "$SCRIPTS/probe.mjs" http://localhost:3000 --out .rea/motion/build \
  --against .rea/motion/reference/report.json
```

In the build's `summary.md`, **Interactive widgets** must show:

- every tab set `WORKS`, with `Arrow keys move focus: yes`
- every accordion item `OPENS and closes`
- every carousel with a working next button, or autoplay where the reference autoplays
- the same number of tab sets, accordion items, carousels, and videos as the reference, or more when the reference used plain `div`s and the build uses proper roles

Because the build uses real roles, the probe can verify widgets in the build that it could not even detect on the original.

Then check by hand what the probe does not: operate every showcase with the keyboard only; resize to mobile width and operate it by tap; confirm nothing jumps when states change; confirm autoplay pauses on hover and focus; confirm the page is complete with JavaScript disabled.

If the project has a static reference comparison, run it again. The default state of every showcase must still match the reference screenshot.

## Exit gate

- Every row in the inventory is a working widget or a recorded media substitution.
- Every state has real content from the reference, or is labelled inferred.
- The probe reports each widget as working, and the keyboard pass is done.
- No layout shift on state change, no autoplay without a pause path.
- No invented proof: testimonials, logos, prices, and numbers come from the reference or the user.
