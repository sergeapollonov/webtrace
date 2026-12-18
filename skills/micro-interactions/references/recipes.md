# Micro-interaction recipes

Starting points. Replace durations, curves, distances, and colors with observed values when the reference was measured. Class names are examples; use the project's conventions.

## Contents

- Shared setup
- Button
- Link with arrow
- Text link underline
- Navigation link
- Clickable card
- Icon button
- Input
- Switch
- Checkbox
- Copy button
- Tooltip
- Tab indicator
- Tailwind notes

## Shared setup

```css
:root {
  --ease-out: cubic-bezier(0.23, 1, 0.32, 1);
  --duration-press: 160ms;
  --duration-hover: 180ms;
}

:focus-visible {
  outline: 2px solid var(--focus-ring, currentColor);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    transition-property: color, background-color, border-color, opacity, box-shadow !important;
  }
}
```

The reduced-motion block keeps color and opacity feedback and drops movement.

## Button

```css
.button {
  transition:
    background-color var(--duration-hover) ease,
    border-color var(--duration-hover) ease,
    transform var(--duration-press) var(--ease-out);
}
.button:active { transform: scale(0.97); }
.button:disabled { opacity: 0.5; pointer-events: none; }

@media (hover: hover) and (pointer: fine) {
  .button:hover { background-color: var(--button-hover); }
}
```

## Link with arrow

The arrow moves; the text does not.

```css
.arrow-link svg { transition: transform 200ms ease; }

@media (hover: hover) and (pointer: fine) {
  .arrow-link:hover svg { transform: translateX(3px); }
}
```

## Text link underline

Animate a background, not `text-decoration`, so the line can grow.

```css
.link {
  background: linear-gradient(currentColor, currentColor) no-repeat 0 100% / 0 1px;
  transition: background-size 200ms var(--ease-out);
}

@media (hover: hover) and (pointer: fine) {
  .link:hover { background-size: 100% 1px; }
}
```

For a plain color change: `transition: color 150ms ease`.

## Navigation link

```css
.nav-link { color: var(--text-muted); transition: color 150ms ease; }
.nav-link[aria-current="page"] { color: var(--text); }

@media (hover: hover) and (pointer: fine) {
  .nav-link:hover { color: var(--text); }
}
```

## Clickable card

The whole card must be a link or contain one stretched link. A card that is not clickable gets no hover.

```css
.card {
  transition: border-color 200ms ease, box-shadow 200ms ease, transform 200ms var(--ease-out);
}

@media (hover: hover) and (pointer: fine) {
  .card:hover { border-color: var(--border-strong); box-shadow: var(--shadow-raised); }
  /* Only when the reference lifts: */
  .card--lift:hover { transform: translateY(-2px); }
}
```

For an image that zooms inside the card, scale the image and clip the wrapper:

```css
.card-media { overflow: hidden; }
.card-media img { transition: transform 400ms var(--ease-out); }

@media (hover: hover) and (pointer: fine) {
  .card:hover .card-media img { transform: scale(1.03); }
}
```

## Icon button

```css
.icon-button {
  border-radius: 8px;
  transition: background-color 150ms ease, transform var(--duration-press) var(--ease-out);
}
.icon-button:active { transform: scale(0.94); }

@media (hover: hover) and (pointer: fine) {
  .icon-button:hover { background-color: var(--surface-hover); }
}
```

Give every icon-only button an `aria-label`.

## Input

```css
.input {
  border: 1px solid var(--border);
  transition: border-color 150ms ease, box-shadow 150ms ease;
}
.input:focus-visible {
  outline: none;
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-ring);
}
.input[aria-invalid="true"] { border-color: var(--danger); }
```

Keep input text at 16px or larger so mobile Safari does not zoom. Error text appears without moving the field: reserve its space or let it push content below, never above.

## Switch

```html
<button type="button" role="switch" aria-checked="false" class="switch">
  <span class="switch-thumb"></span>
</button>
```

```css
.switch { width: 40px; height: 24px; border-radius: 999px; background: var(--track); transition: background-color 200ms ease; }
.switch-thumb { display: block; width: 20px; height: 20px; margin: 2px; border-radius: 50%; background: #fff; transition: transform 200ms var(--ease-out); }
.switch[aria-checked="true"] { background: var(--accent); }
.switch[aria-checked="true"] .switch-thumb { transform: translateX(16px); }
```

Toggle `aria-checked` on click. Space and Enter work for free on a `<button>`.

## Checkbox

Use a native `<input type="checkbox">` and style it. Draw the check as an SVG whose stroke animates:

```css
.check path { stroke-dasharray: 16; stroke-dashoffset: 16; transition: stroke-dashoffset 180ms var(--ease-out); }
input:checked + .check path { stroke-dashoffset: 0; }
```

## Copy button

```tsx
"use client";
import { useEffect, useState } from "react";

export function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <button
      type="button"
      className="icon-button"
      aria-label={copied ? "Copied" : "Copy"}
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
      }}
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
      <span className="sr-only" aria-live="polite">{copied ? "Copied" : ""}</span>
    </button>
  );
}
```

Both icons are SVG and the same size, so the button does not move. Crossfade them with opacity if the reference does.

## Tooltip

Use the project's accessible tooltip primitive when it has one. Otherwise:

```css
.tooltip {
  opacity: 0;
  transform: translateY(4px) scale(0.97);
  transform-origin: bottom center;
  transition: opacity 150ms var(--ease-out), transform 150ms var(--ease-out);
  transition-delay: 0ms;
  pointer-events: none;
}
.has-tooltip:hover .tooltip,
.has-tooltip:focus-visible .tooltip {
  opacity: 1;
  transform: none;
  transition-delay: 300ms;
}
```

The tooltip text must also be reachable without hover, as the control's accessible name or visible label.

## Tab indicator

Move one indicator instead of fading each tab:

```css
.tab-indicator {
  position: absolute;
  inset-block-end: 0;
  height: 2px;
  width: var(--indicator-width);
  transform: translateX(var(--indicator-x));
  transition: transform 250ms var(--ease-out), width 250ms var(--ease-out);
}
```

Set `--indicator-x` and `--indicator-width` from the active tab's `offsetLeft` and `offsetWidth` on change and on resize. Animating `width` is acceptable here because the indicator is absolutely positioned and moves nothing else.

## Tailwind notes

- `transition-colors duration-200` and `active:scale-[0.97] transition-transform` cover most buttons. Combine properties explicitly with `transition-[background-color,transform]`.
- Tailwind 4 gates `hover:` behind `(hover: hover)` by default. In Tailwind 3, set `future: { hoverOnlyWhenSupported: true }`.
- Use `motion-reduce:transform-none` and `motion-reduce:transition-none` where movement should stop.
- Use `group` and `group-hover:translate-x-1` for inner parts such as arrows.
