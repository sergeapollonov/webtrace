# Showcase patterns

React and TypeScript examples. The same structure applies in any framework. Class names are examples.

## Contents

- Tabs
- Accordion
- Carousel
- Pricing toggle
- Before and after slider
- Scripted product demo
- Disclosure menu
- Dialog
- Video section
- Pitfalls

## Tabs

```tsx
"use client";
import { useId, useRef, useState } from "react";

type Tab = { label: string; content: React.ReactNode };

export function Tabs({ tabs, label }: { tabs: Tab[]; label: string }) {
  const [active, setActive] = useState(0);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const id = useId();

  const move = (index: number) => {
    const next = (index + tabs.length) % tabs.length;
    setActive(next);
    refs.current[next]?.focus();
  };

  return (
    <div>
      <div role="tablist" aria-label={label}>
        {tabs.map((tab, index) => (
          <button
            key={tab.label}
            ref={(node) => { refs.current[index] = node; }}
            role="tab"
            type="button"
            id={`${id}-tab-${index}`}
            aria-selected={index === active}
            aria-controls={`${id}-panel-${index}`}
            tabIndex={index === active ? 0 : -1}
            onClick={() => setActive(index)}
            onKeyDown={(event) => {
              if (event.key === "ArrowRight") move(index + 1);
              else if (event.key === "ArrowLeft") move(index - 1);
              else if (event.key === "Home") move(0);
              else if (event.key === "End") move(tabs.length - 1);
              else return;
              event.preventDefault();
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div className="tab-panels">
        {tabs.map((tab, index) => (
          <div
            key={tab.label}
            role="tabpanel"
            id={`${id}-panel-${index}`}
            aria-labelledby={`${id}-tab-${index}`}
            hidden={index !== active}
            tabIndex={0}
          >
            {tab.content}
          </div>
        ))}
      </div>
    </div>
  );
}
```

Stack the panels in one grid cell so the container keeps the height of the tallest panel and nothing jumps:

```css
.tab-panels { display: grid; }
.tab-panels > [role="tabpanel"] { grid-area: 1 / 1; }
.tab-panels > [role="tabpanel"][hidden] { display: block; visibility: hidden; }
```

For a crossfade, transition `opacity` on the panels in addition to `visibility`. For vertical tabs, set `aria-orientation="vertical"` and use the up and down arrows.

Auto-advancing tabs (a progress bar under the active label): advance on a timer, stop for good on the first click or key press, pause on hover and focus, and do not advance under reduced motion.

## Accordion

Native, with no JavaScript:

```html
<details name="faq">
  <summary>Is there a free plan?</summary>
  <p>Yes.</p>
</details>
```

`name` makes the group exclusive: opening one closes the others. Use this when no height animation is needed.

With an animated height:

```tsx
"use client";
import { useId, useState } from "react";

export function Accordion({ items }: { items: { question: string; answer: React.ReactNode }[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const id = useId();

  return (
    <div>
      {items.map((item, index) => {
        const expanded = open === index;
        return (
          <div key={item.question}>
            <h3>
              <button
                type="button"
                aria-expanded={expanded}
                aria-controls={`${id}-${index}`}
                onClick={() => setOpen(expanded ? null : index)}
              >
                {item.question}
                <ChevronIcon aria-hidden="true" />
              </button>
            </h3>
            <div id={`${id}-${index}`} className="accordion-panel" data-open={expanded} inert={!expanded}>
              <div>{item.answer}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
```

```css
.accordion-panel { display: grid; grid-template-rows: 0fr; transition: grid-template-rows 300ms cubic-bezier(0.23, 1, 0.32, 1); }
.accordion-panel[data-open="true"] { grid-template-rows: 1fr; }
.accordion-panel > div { overflow: hidden; }
button[aria-expanded] svg { transition: transform 200ms ease; }
button[aria-expanded="true"] svg { transform: rotate(180deg); }
```

Animating `grid-template-rows` from `0fr` to `1fr` handles unknown heights without measuring. `inert` keeps closed content out of the tab order. Match the reference: one open at a time, or several.

## Carousel

Native scrolling with snap points. Swipe, trackpad, and keyboard scrolling work without code.

```tsx
"use client";
import { useRef } from "react";

export function Carousel({ children, label }: { children: React.ReactNode; label: string }) {
  const track = useRef<HTMLUListElement>(null);

  const step = (direction: 1 | -1) => {
    const node = track.current;
    if (!node) return;
    const slide = node.firstElementChild as HTMLElement | null;
    const distance = slide ? slide.offsetWidth + parseFloat(getComputedStyle(node).columnGap || "0") : node.clientWidth;
    node.scrollBy({ left: direction * distance, behavior: "smooth" });
  };

  return (
    <section aria-roledescription="carousel" aria-label={label}>
      <ul ref={track} className="carousel-track" tabIndex={0}>
        {children}
      </ul>
      <button type="button" aria-label="Previous slide" onClick={() => step(-1)}><ArrowLeftIcon /></button>
      <button type="button" aria-label="Next slide" onClick={() => step(1)}><ArrowRightIcon /></button>
    </section>
  );
}
```

```css
.carousel-track {
  display: flex;
  gap: 24px;
  overflow-x: auto;
  scroll-snap-type: x mandatory;
  scrollbar-width: none;
  overscroll-behavior-x: contain;
}
.carousel-track > li { flex: 0 0 min(100%, 480px); scroll-snap-align: start; list-style: none; }

@media (prefers-reduced-motion: reduce) {
  .carousel-track { scroll-behavior: auto; }
}
```

- Each slide is an `<li>`. Slide width and gap come from the reference.
- Dots: one button per slide that calls `scrollTo` for that slide; mark the current one with `aria-current="true"`, tracked by an `IntersectionObserver` on the slides.
- Disable the previous button at the start and the next button at the end, unless the reference loops.
- Autoplay only if the reference autoplays. Pause on hover, focus, and when off screen; stop permanently after the first manual interaction; no autoplay under reduced motion.
- Add a carousel library only for behavior native scrolling cannot give, such as infinite looping with drag momentum.

## Pricing toggle

```tsx
"use client";
import { useState } from "react";

export function Pricing({ plans }: { plans: { name: string; monthly: number; yearly: number }[] }) {
  const [yearly, setYearly] = useState(false);

  return (
    <div>
      <div className="billing-toggle">
        <span id="billing-label">Bill yearly</span>
        <button type="button" role="switch" aria-checked={yearly} aria-labelledby="billing-label" className="switch" onClick={() => setYearly(!yearly)}>
          <span className="switch-thumb" />
        </button>
      </div>
      {plans.map((plan) => (
        <article key={plan.name}>
          <h3>{plan.name}</h3>
          <p style={{ fontVariantNumeric: "tabular-nums" }}>
            ${yearly ? plan.yearly : plan.monthly}
            <span> / month</span>
          </p>
        </article>
      ))}
    </div>
  );
}
```

Prices come from the reference for both periods. If the screenshot shows only one period, find the other in `page.html`; if it is not there, show one period and report the toggle as not reproduced. Never invent prices. `tabular-nums` stops the layout from shifting when the number changes.

When the reference uses a two-option pill instead of a switch, use a radio group: `role="radiogroup"` with two `role="radio"` buttons and arrow-key movement.

## Before and after slider

A native range input gives pointer, touch, and keyboard control for free.

```tsx
"use client";
import { useState } from "react";

export function Compare({ before, after }: { before: string; after: string }) {
  const [position, setPosition] = useState(50);

  return (
    <div className="compare" style={{ "--position": `${position}%` } as React.CSSProperties}>
      <img src={after} alt="After" />
      <img src={before} alt="Before" className="compare-before" />
      <input
        type="range"
        min={0}
        max={100}
        value={position}
        aria-label="Reveal before and after"
        onChange={(event) => setPosition(Number(event.target.value))}
      />
    </div>
  );
}
```

```css
.compare { position: relative; }
.compare img { display: block; width: 100%; }
.compare-before { position: absolute; inset: 0; clip-path: inset(0 calc(100% - var(--position)) 0 0); }
.compare input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: ew-resize; }
.compare::after { content: ""; position: absolute; inset-block: 0; left: var(--position); width: 2px; background: #fff; }
```

Keep the input focusable and give the wrapper a visible focus style with `.compare:focus-within`.

## Scripted product demo

A mockup that plays a short script: text types into a field, a result appears, a cursor moves. Build it as real DOM driven by one timeline.

```tsx
"use client";
import { useEffect, useRef, useState } from "react";

type Step = { at: number; state: Partial<DemoState> };
type DemoState = { typed: string; showResult: boolean };

const INITIAL: DemoState = { typed: "", showResult: false };
const FINAL: DemoState = { typed: "Summarize this contract", showResult: true };
const SCRIPT: Step[] = [
  ...FINAL.typed.split("").map((_, index) => ({ at: 600 + index * 45, state: { typed: FINAL.typed.slice(0, index + 1) } })),
  { at: 2200, state: { showResult: true } },
];
const LOOP_AFTER = 6000;

export function Demo() {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<DemoState>(FINAL);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node || paused || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let timers: ReturnType<typeof setTimeout>[] = [];
    const play = () => {
      setState(INITIAL);
      timers = SCRIPT.map((step) => setTimeout(() => setState((current) => ({ ...current, ...step.state })), step.at));
      timers.push(setTimeout(play, LOOP_AFTER));
    };
    const stop = () => timers.forEach(clearTimeout);
    const observer = new IntersectionObserver(([entry]) => {
      stop();
      if (entry.isIntersecting) play();
    }, { threshold: 0.4 });
    observer.observe(node);
    return () => {
      observer.disconnect();
      stop();
    };
  }, [paused]);

  return (
    <div
      ref={ref}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="demo-input" aria-hidden="true">{state.typed}<span className="caret" /></div>
      <div className="demo-result" data-visible={state.showResult}>...</div>
      <p className="sr-only">Demo: typing "{FINAL.typed}" produces a summary of the contract.</p>
    </div>
  );
}
```

- The initial render is the finished state, so the server HTML, static screenshots, and reduced-motion users see a complete mockup.
- It plays only while on screen and pauses on hover and focus.
- A text alternative describes what the demo shows. The animated parts are hidden from assistive technology.
- Reserve the mockup's full size so typing and results do not move the page.
- The demo's copy comes from the reference. Do not invent product claims.

## Disclosure menu

```tsx
"use client";
import { useEffect, useRef, useState } from "react";

export function NavMenu({ label, children }: { label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  return (
    <div ref={root}>
      <button ref={button} type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {label}
      </button>
      <div className="menu-panel" data-open={open} inert={!open}>
        {children}
      </div>
    </div>
  );
}
```

Site navigation is a list of links in a disclosure, not `role="menu"`. Open on click. If the reference also opens on hover, add that behind `(hover: hover)` and keep click working. The mobile menu is the same pattern with the panel covering the screen and page scroll locked while it is open.

## Dialog

```tsx
"use client";
import { useRef } from "react";

export function VideoDialog({ src }: { src: string }) {
  const dialog = useRef<HTMLDialogElement>(null);

  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()}>Watch the video</button>
      <dialog ref={dialog} aria-label="Product video" onClick={(event) => event.target === dialog.current && dialog.current.close()}>
        <video src={src} controls />
        <button type="button" aria-label="Close" onClick={() => dialog.current?.close()}><CloseIcon /></button>
      </dialog>
    </>
  );
}
```

`showModal()` traps focus, closes on Escape, makes the rest of the page inert, and returns focus to the trigger. Pause the video in the dialog's `close` event.

## Video section

```html
<video autoplay muted loop playsinline poster="/media/hero-poster.jpg" width="1280" height="720">
  <source src="/media/hero.webm" type="video/webm" />
  <source src="/media/hero.mp4" type="video/mp4" />
</video>
```

- Autoplay requires `muted` and `playsinline`.
- Always set a poster and the intrinsic size, so the layout is stable and static screenshots show a real frame.
- Take `autoplay`, `loop`, and `controls` from the probe's video list.
- Under reduced motion, do not autoplay: show the poster with a play button.
- Use the reference's video file only if the user has the right to it. Otherwise use the poster frame and record the substitution.

## Pitfalls

| Problem | Fix |
|---|---|
| The page jumps when a tab or slide changes | Stack states in one grid cell, or reserve the tallest height |
| Tabs work by mouse only | Add roving `tabIndex` and arrow-key handling |
| Closed accordion content is reachable with Tab | `inert` on the closed panel, or `hidden` |
| The carousel cannot be swiped on touch | Use native scroll snapping, not a transform-only track |
| Autoplay keeps running off screen or cannot be stopped | `IntersectionObserver`, pause on hover and focus, a visible pause control for anything longer than 5 seconds |
| The section is empty before JavaScript loads | Render the first or final state on the server |
| The static screenshot comparison broke | The default state must equal the reference screenshot's state |
| Hydration warning from random or time-based values | Derive state in `useEffect`, not during render |
| Hidden states have placeholder text | Find the real content in `page.html`, or report the state as not reproduced |
