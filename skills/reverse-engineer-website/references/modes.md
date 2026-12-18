# Extended Workflow Modes

Beyond single-page 1:1 cloning, `webtrace` supports three structured modes.

## 1. Multi-Page Mode (`--routes`)

When rebuilding multiple pages of the same site (for example `/`, `/pricing`, `/about`):

1. Capture each route into its own subdirectory under `.webtrace/reference/`:
   ```bash
   node capture.mjs https://example.com/ --out .webtrace/reference/home
   node capture.mjs https://example.com/pricing --out .webtrace/reference/pricing
   node capture.mjs https://example.com/about --out .webtrace/reference/about
   ```
2. Compare `sections.json` across routes to identify the shared app shell (`<header>`, `<nav>`, `<footer>`).
3. Build the shared layout (`app/layout.tsx` or `Layout.tsx`) **once**, wiring real client-side `<Link>` navigation between all captured routes.
4. Build each route's unique body sections and run `snapshot.mjs` + `compare.mjs` per route.

## 2. Rebrand / Inspiration Mode (`--rebrand`)

When the user wants a legal, original site inspired by a reference's layout, rhythm, and motion choreography without copying third-party brand assets or copy:

1. Run the normal `capture.mjs` and `probe.mjs` passes on the reference URL.
2. Read the user's brand specification (`brand.json` or prompt details: brand name, primary/accent colors, font pairing, logo, and replacement copy).
3. Keep the structural grid, section proportions (`sections.json`), responsive breakpoints, and animation timings (`probe.mjs`), but override `tokens.css` variables with the user's palette/fonts and replace all copy, logos, and imagery.
4. During `compare.mjs`, evaluate **structural alignment and height delta** rather than raw color-pixel mismatch, and verify motion parity with `probe.mjs --against`.

## 3. Interactive Demo-State

For non-authentication interactive UI (search bars, category filters, pricing interval toggles, newsletter/contact forms, interactive calculators):

- Implement clean client-side React/JS state with realistic mock data so visitors can filter, search, toggle, and validate inputs.
- For non-auth forms (newsletter, waitlist, contact), validate required fields and display an inline confirmation or toast stating `"Submitted in demo mode"`.
- **Hard boundary:** Never build functional login, account creation, checkout, or payment submission flows — keep those strictly inert.
