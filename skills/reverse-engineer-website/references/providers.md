# Capture Providers and Browser Attachment

`webtrace` runs **100% locally by default** using `playwright-core` and any Chromium-based browser on your machine (Chrome, Edge, or Playwright's bundled Chromium). No external API key is needed.

## 1. Local Playwright Engine (Default)

```bash
node capture.mjs https://example.com --out .webtrace/reference
```

Included out of the box for free:
- Full-page desktop (`1440x900`) and mobile (`390x844`) PNG screenshots (plus optional `--viewports desktop,tablet,mobile`).
- Automatic lazy-load scrolling (`--no-scroll` to disable) with `IntersectionObserver` triggers and `img.decode()`.
- Automatic band-by-band stitching (`sharp`) for very tall pages (>14,000 px) with no 40 MP screenshot cap.
- Cookie banner dismissal (`--keep-cookie-banner` to leave banners visible).
- W3C Design Tokens (`tokens.json`) + Tailwind v4 `@theme` (`tokens.css`) + `tokens.md`.
- Structural landmark geometry (`sections.json`), deep asset extraction (`srcset`, CSS `background-image`, inline `.svg`), and passive SPA artifact discovery (`artifacts.json`).

## 2. Attaching to a Live Browser (`--cdp-url`)

All browser-driven scripts (`capture.mjs`, `tokens.mjs`, `probe.mjs`, `snapshot.mjs`) accept `--cdp-url <ws://...|http://...>`:

```bash
node capture.mjs https://example.com --cdp-url http://127.0.0.1:9222
node probe.mjs https://example.com --cdp-url http://127.0.0.1:9222
```

When attached via CDP, `webtrace` opens isolated contexts for its work and **never closes your running browser** when finishing.

## 3. Optional Cloud Fallback (`--provider context-dev`)

If you specifically need geo-routed captures (`--country us`) via Context.dev:

1. Set `CONTEXT_DEV_API_KEY` in your shell or `.webtrace/.env` (git-ignored).
2. Run:

```bash
node capture.mjs https://example.com --provider context-dev --country us
```
