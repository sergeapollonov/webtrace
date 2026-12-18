# Web animation recipes

Starting points. Replace timing and distances with observed values when the reference was measured.

## Contents

- Visible-by-default switch
- Load entrance with stagger
- Scroll reveal
- Scroll-driven reveal without JavaScript
- Sticky header change
- Marquee
- Counter
- Word-by-word reveal
- Parallax
- Ambient float
- SVG line drawing
- Reduced motion
- Using Motion

## Visible-by-default switch

Hidden start states apply only once a script has run. Put this inline in `<head>` so it runs before paint:

```html
<script>document.documentElement.classList.add("js-ready");</script>
```

Every hidden start state below is scoped to `.js-ready`. Without JavaScript the page is simply static.

## Load entrance with stagger

```css
@keyframes rise {
  from { opacity: 0; transform: translateY(24px); }
  to { opacity: 1; transform: none; }
}

.enter {
  animation: rise 700ms cubic-bezier(0.23, 1, 0.32, 1) both;
  animation-delay: calc(100ms + var(--i, 0) * 80ms);
}
```

```tsx
<h1 className="enter" style={{ "--i": 0 } as React.CSSProperties}>...</h1>
<p className="enter" style={{ "--i": 1 } as React.CSSProperties}>...</p>
```

CSS keyframes start without waiting for hydration, so the entrance is not delayed by JavaScript.

## Scroll reveal

One observer for the whole page. The element is revealed once and then unobserved.

```tsx
"use client";
import { useEffect, useRef } from "react";

export function Reveal({ children, delay = 0, className = "" }: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        node.dataset.visible = "true";
        observer.disconnect();
      },
      { threshold: 0.15, rootMargin: "0px 0px -10% 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className={`reveal ${className}`} style={{ transitionDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}
```

```css
.js-ready .reveal {
  opacity: 0;
  transform: translateY(24px);
  transition: opacity 600ms ease-out, transform 600ms cubic-bezier(0.23, 1, 0.32, 1);
}
.js-ready .reveal[data-visible="true"] {
  opacity: 1;
  transform: none;
}
```

For a staggered grid, pass `delay={index * 60}`. Do not wrap every section in `Reveal` by reflex. Reveal what the reference reveals.

## Scroll-driven reveal without JavaScript

```css
@supports (animation-timeline: view()) {
  .scroll-rise {
    animation: rise linear both;
    animation-timeline: view();
    animation-range: entry 0% entry 60%;
  }
}
```

Browsers without support show the element in its final state. Use this for progress tied to scroll position; use the observer recipe for a timed reveal that plays once.

## Sticky header change

```tsx
"use client";
import { useEffect, useState } from "react";

export function useScrolled(threshold = 24) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > threshold);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [threshold]);
  return scrolled;
}
```

```css
.site-header {
  position: sticky;
  top: 0;
  transition: background-color 300ms ease, box-shadow 300ms ease, backdrop-filter 300ms ease;
}
.site-header[data-scrolled="true"] {
  background-color: color-mix(in srgb, var(--surface) 85%, transparent);
  box-shadow: 0 1px 0 var(--border);
  backdrop-filter: blur(12px);
}
```

Take the threshold and the changed properties from the probe's **Sticky bars** section.

## Marquee

```tsx
export function Marquee({ children }: { children: React.ReactNode }) {
  return (
    <div className="marquee">
      <div className="marquee-track">
        <div className="marquee-group">{children}</div>
        <div className="marquee-group" aria-hidden="true">{children}</div>
      </div>
    </div>
  );
}
```

```css
.marquee { overflow: hidden; mask-image: linear-gradient(90deg, transparent, #000 10%, #000 90%, transparent); }
.marquee-track { display: flex; width: max-content; animation: marquee 30s linear infinite; }
.marquee-group { display: flex; gap: 64px; padding-right: 64px; }
.marquee:hover .marquee-track,
.marquee:focus-within .marquee-track { animation-play-state: paused; }

@keyframes marquee { to { transform: translateX(-50%); } }

@media (prefers-reduced-motion: reduce) {
  .marquee-track { animation: none; flex-wrap: wrap; width: auto; }
  .marquee-group[aria-hidden="true"] { display: none; }
}
```

The two groups must be identical in width, so the loop is seamless at -50%. Set the period from the probe's **Looping** table. Add the edge mask only if the reference fades the edges.

## Counter

```tsx
"use client";
import { useEffect, useRef, useState } from "react";

export function Counter({ to, duration = 1200 }: { to: number; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [value, setValue] = useState(to);

  useEffect(() => {
    const node = ref.current;
    if (!node || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      const start = performance.now();
      const tick = (now: number) => {
        const progress = Math.min(1, (now - start) / duration);
        setValue(Math.round(to * (1 - Math.pow(1 - progress, 3))));
        if (progress < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    });
    observer.observe(node);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [to, duration]);

  return <span ref={ref} style={{ fontVariantNumeric: "tabular-nums" }}>{value.toLocaleString()}</span>;
}
```

The server renders the final number, so the page is correct without JavaScript and in static screenshots. Count once, when first seen.

## Word-by-word reveal

```tsx
export function WordReveal({ text }: { text: string }) {
  return (
    <span aria-label={text}>
      {text.split(" ").map((word, index) => (
        <span key={index} aria-hidden="true" className="word" style={{ "--i": index } as React.CSSProperties}>
          {word}{" "}
        </span>
      ))}
    </span>
  );
}
```

```css
.js-ready .word {
  display: inline-block;
  white-space: pre;
  animation: rise 600ms cubic-bezier(0.23, 1, 0.32, 1) both;
  animation-delay: calc(var(--i) * 40ms);
}
```

The `aria-label` keeps the sentence whole for screen readers. Check that line wrapping still matches the reference: `inline-block` words wrap the same as text only when the spaces are preserved.

## Parallax

Prefer CSS where supported:

```css
@supports (animation-timeline: scroll()) {
  .parallax {
    animation: drift linear both;
    animation-timeline: view();
  }
  @keyframes drift { from { transform: translateY(-8%); } to { transform: translateY(8%); } }
}
```

Fallback in JavaScript, writing straight to the element and never through React state:

```ts
const update = () => {
  node.style.transform = `translate3d(0, ${window.scrollY * 0.12}px, 0)`;
};
window.addEventListener("scroll", () => requestAnimationFrame(update), { passive: true });
```

Take the factor from the probe's **Script-driven motion** table: it lists the inline transform at a known scroll position. Disable parallax under reduced motion.

## Ambient float

```css
@keyframes float { 50% { transform: translateY(-8px); } }
.float { animation: float 6s ease-in-out infinite; }
```

Use only where the reference has a loop. A persistent loop that the reference does not have is a regression.

## SVG line drawing

```css
.draw path {
  stroke-dasharray: var(--length);
  stroke-dashoffset: var(--length);
  transition: stroke-dashoffset 1200ms cubic-bezier(0.77, 0, 0.175, 1);
}
.draw[data-visible="true"] path { stroke-dashoffset: 0; }
```

Set `--length` from `path.getTotalLength()`. Scope the hidden start state to `.js-ready`.

## Reduced motion

```css
@media (prefers-reduced-motion: reduce) {
  .js-ready .reveal,
  .enter,
  .js-ready .word {
    animation: none;
    transition: opacity 300ms ease;
    transform: none;
  }
  .float, .parallax { animation: none; transform: none; }
}
```

Fades may stay. Movement goes. Content is never left hidden.

## Using Motion

Add `motion` only for springs, layout animation, exit animation, or gesture-driven values.

```tsx
"use client";
import { motion, useReducedMotion } from "motion/react";

export function Card({ children }: { children: React.ReactNode }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ type: "spring", duration: 0.5, bounce: 0 }}
    >
      {children}
    </motion.div>
  );
}
```

`initial` hides the element in the server HTML, so content is invisible until hydration. For anything above the fold, prefer the CSS entrance recipe.
