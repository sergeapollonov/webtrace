#!/usr/bin/env node
// Local-first capture engine for webtrace: captures full-page screenshots per viewport via
// Playwright (with free lazy-load auto-scroll, cookie banner dismissal, tall-page stitching,
// W3C/Tailwind token extraction, section geometry, deep SVG/bg assets, and passive SPA artifact
// discovery). Optionally supports --provider context-dev as a cloud fallback.
import { mkdir, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { autoScrollPage } from './lib/autoscroll.mjs';
import { openBrowser } from './lib/browser.mjs';
import {
  fail,
  formatBytes,
  loadApiKey,
  parseHttpUrl,
  pngSize,
  resolveViewports,
} from './lib/common.mjs';
import { dismissCookieBanners } from './lib/cookie-dismiss.mjs';
import { extractPageEvidence } from './lib/dom-extract.mjs';
import { captureFullPagePng } from './lib/stitch.mjs';
import { extractDesignTokens, writeTokenFiles } from './tokens.mjs';

const HELP = `Usage: node capture.mjs <url> [options]

Captures full-page reference screenshots, section geometry, W3C/Tailwind design tokens,
copy, rendered HTML, assets (img/srcset, CSS backgrounds, inline SVGs), and SPA artifacts.
Runs 100% locally via Playwright by default — no API key required.

Options:
  --out <dir>            Output directory (default: .webtrace/reference)
  --provider <mode>      Capture engine: local (default) or context-dev
  --viewports <list>     Comma list of desktop,tablet,mobile (default: desktop,mobile)
  --desktop <WxH>        Desktop viewport (default: 1440x900)
  --tablet <WxH>         Tablet viewport (default: 834x1112)
  --mobile <WxH>         Mobile viewport (default: 390x844)
  --theme <light|dark>   Force a color scheme
  --wait-for <ms|css>    Milliseconds (0-30000) or a CSS selector to wait for (default: 1500)
  --no-scroll            Skip lazy-load auto-scroll before screenshot
  --dismiss-popups       Also close non-cookie modal popups
  --keep-cookie-banner   Leave cookie banners in the screenshot
  --cdp-url <url>        Attach to an existing Chromium browser over CDP
  --no-assets            Do not download images or export inline SVGs
  --max-assets <n>       Maximum remote images to download (default: 80)
  --no-tokens            Skip automatic W3C/Tailwind design token extraction
  --country <code>       Country code (context-dev provider only)
  --timeout <ms>         Page/API timeout in ms (default: 90000)
  --env-file <path>      Optional env file holding CONTEXT_DEV_API_KEY (context-dev only)
  -h, --help             Show this help
`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: 'string', default: '.webtrace/reference' },
    provider: { type: 'string', default: 'local' },
    viewports: { type: 'string', default: 'desktop,mobile' },
    desktop: { type: 'string' },
    tablet: { type: 'string' },
    mobile: { type: 'string' },
    theme: { type: 'string' },
    'wait-for': { type: 'string', default: '1500' },
    'no-scroll': { type: 'boolean', default: false },
    'dismiss-popups': { type: 'boolean', default: false },
    'keep-cookie-banner': { type: 'boolean', default: false },
    'cdp-url': { type: 'string' },
    'no-assets': { type: 'boolean', default: false },
    'max-assets': { type: 'string', default: '80' },
    'no-tokens': { type: 'boolean', default: false },
    country: { type: 'string' },
    timeout: { type: 'string', default: '90000' },
    'env-file': { type: 'string' },
    help: { type: 'boolean', short: 'h', default: false },
  },
});

if (values.help || positionals.length === 0) {
  console.log(HELP);
  process.exit(values.help ? 0 : 1);
}

if (!['local', 'context-dev'].includes(values.provider)) {
  fail('--provider must be local or context-dev');
}
if (values.theme && !['light', 'dark'].includes(values.theme)) {
  fail('--theme must be light or dark');
}

function toInteger(value, label, min, max) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) {
    fail(`${label} must be a whole number between ${min} and ${max}`);
  }
  return number;
}

const target = parseHttpUrl(positionals[0], 'The website URL');
const viewports = resolveViewports(values.viewports, {
  desktop: values.desktop,
  tablet: values.tablet,
  mobile: values.mobile,
});
const timeoutMs = toInteger(values.timeout, '--timeout', 5000, 300000);
const maxAssets = toInteger(values['max-assets'], '--max-assets', 0, 500);
const waitFor = /^\d+$/.test(values['wait-for'])
  ? toInteger(values['wait-for'], '--wait-for', 0, 30000)
  : values['wait-for'];

const MAX_ASSET_BYTES = 15 * 1024 * 1024;
const MIME_EXT = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/avif': '.avif',
  'image/gif': '.gif',
  'image/svg+xml': '.svg',
  'image/x-icon': '.ico',
};

function assetExtension(url, contentType) {
  const cleanType = (contentType || '').split(';')[0].trim().toLowerCase();
  if (cleanType in MIME_EXT) return MIME_EXT[cleanType];
  try {
    const ext = extname(new URL(url).pathname).toLowerCase();
    if (/^\.(png|jpe?g|webp|avif|gif|svg|ico)$/.test(ext)) return ext;
  } catch {
    // Ignore malformed paths.
  }
  return '.bin';
}

async function downloadAsset(image, index, assetsDir) {
  try {
    const response = await fetch(image.url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(20000),
      headers: { 'User-Agent': 'webtrace/1.0' },
    });
    if (!response.ok) return { ...image, file: null, error: `HTTP ${response.status}` };
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length === 0 || buffer.length > MAX_ASSET_BYTES) {
      return { ...image, file: null, error: buffer.length === 0 ? 'empty body' : 'exceeds 15 MB limit' };
    }
    const ext = assetExtension(image.url, response.headers.get('content-type'));
    const filename = `asset-${String(index + 1).padStart(3, '0')}${ext}`;
    await writeFile(join(assetsDir, filename), buffer);
    return { ...image, file: `assets/${filename}`, bytes: buffer.length };
  } catch (error) {
    return { ...image, file: null, error: error.message };
  }
}

async function downloadAssets(images, outDir) {
  const assetsDir = join(outDir, 'assets');
  await mkdir(assetsDir, { recursive: true });
  const selected = images.slice(0, maxAssets);
  const queue = selected.map((image, index) => ({ image, index }));
  const results = new Array(queue.length);
  const workers = Array.from({ length: Math.min(6, queue.length) }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      results[job.index] = await downloadAsset(job.image, job.index, assetsDir);
    }
  });
  await Promise.all(workers);
  return results;
}

const outDir = values.out;
await mkdir(outDir, { recursive: true });
const workspace = dirname(resolve(outDir));
if (basename(workspace) === '.webtrace') {
  await writeFile(join(workspace, '.gitignore'), '.env\n', { flag: 'wx' }).catch(() => {});
}

const manifest = {
  sourceUrl: target.href,
  finalUrl: null,
  capturedAt: new Date().toISOString(),
  provider: values.provider === 'local' ? 'Playwright Local Engine (webtrace)' : 'Context.dev POST /v1/web/scrape',
  options: {
    waitFor,
    theme: values.theme ?? null,
    scroll: !values['no-scroll'],
    dismissCookies: !values['keep-cookie-banner'],
    dismissPopups: values['dismiss-popups'],
    cdpUrl: values['cdp-url'] ? 'attached' : null,
  },
  viewports: [],
  evidence: {},
  warnings: [],
};

if (values.provider === 'context-dev') {
  const credentials = loadApiKey(values['env-file']);
  if (!credentials) {
    fail(
      'no Context.dev API key found for --provider context-dev. Set CONTEXT_DEV_API_KEY in the environment or .webtrace/.env, or run without --provider context-dev to use the free local engine.',
      2,
    );
  }
  const apiBase = (process.env.CONTEXT_DEV_API_URL ?? 'https://api.context.dev/v1').replace(/\/+$/, '');
  console.log(`Capturing ${target.href} via Context.dev (${credentials.source})`);

  for (const [index, viewport] of viewports.entries()) {
    const withEvidence = index === 0;
    process.stdout.write(`- ${viewport.name} ${viewport.width}x${viewport.height} full page ... `);
    const body = {
      url: target.href,
      formats: withEvidence
        ? { screenshot: true, markdown: true, html: true, images: true }
        : { screenshot: true },
      screenshotParams: { area: 'fullPage', format: 'png' },
      sharedParams: {
        viewport: { width: viewport.width, height: viewport.height },
        waitFor,
        dismissCookies: !values['keep-cookie-banner'],
        dismissPopups: values['dismiss-popups'],
        ...(values.theme ? { theme: values.theme } : {}),
        ...(values.country ? { country: values.country } : {}),
      },
      timeoutOpts: { milliseconds: timeoutMs, behavior: 'fail' },
    };
    const res = await fetch(`${apiBase}/web/scrape`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${credentials.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs + 15000),
    });
    const payload = await res.json().catch(() => null);
    if (!res.ok || !payload?.screenshot?.success) {
      console.log('failed');
      fail(`Context.dev capture failed (HTTP ${res.status}): ${payload?.message ?? 'unknown error'}`);
    }
    const bytes = Buffer.from(payload.screenshot.data.slice(payload.screenshot.data.indexOf(',') + 1), 'base64');
    const size = pngSize(bytes);
    if (!size) fail(`${viewport.name} screenshot is not a valid PNG`);
    const file = `${viewport.name}.png`;
    await writeFile(join(outDir, file), bytes);
    console.log(`${size.width}x${size.height}, ${formatBytes(bytes.length)}`);
    manifest.finalUrl ??= payload.url ?? target.href;
    manifest.viewports.push({
      name: viewport.name,
      width: viewport.width,
      height: viewport.height,
      file,
      imageWidth: size.width,
      imageHeight: size.height,
      scale: Number((size.width / viewport.width).toFixed(3)),
    });
    if (withEvidence) {
      if (payload.markdown?.success) {
        await writeFile(join(outDir, 'page.md'), payload.markdown.data);
        manifest.evidence.markdown = 'page.md';
      }
      if (payload.html?.success) {
        await writeFile(join(outDir, 'page.html'), payload.html.data);
        manifest.evidence.html = 'page.html';
      }
      await writeFile(join(outDir, 'metadata.json'), `${JSON.stringify(payload.metadata ?? {}, null, 2)}\n`);
      manifest.evidence.metadata = 'metadata.json';
      if (payload.images?.success && Array.isArray(payload.images.data)) {
        const imgs = !values['no-assets'] && maxAssets > 0 ? await downloadAssets(payload.images.data, outDir) : payload.images.data;
        await writeFile(join(outDir, 'images.json'), `${JSON.stringify(imgs, null, 2)}\n`);
        manifest.evidence.images = 'images.json';
      }
    }
  }
} else {
  console.log(`Capturing ${target.href} (local Playwright engine — zero API keys)`);
  const session = await openBrowser({ cdpUrl: values['cdp-url'] });
  const artifacts = {
    sourcemaps: [],
    vectorAnd3dAssets: [],
    apiOrigins: [],
  };
  const seenSourcemaps = new Set();
  const seenRichAssets = new Set();
  const seenApiOrigins = new Set();

  try {
    for (const [index, viewport] of viewports.entries()) {
      const withEvidence = index === 0;
      process.stdout.write(`- ${viewport.name} ${viewport.width}x${viewport.height} full page ... `);
      const context = await session.browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        colorScheme: values.theme ?? 'light',
        deviceScaleFactor: 1,
      });
      try {
        const page = await context.newPage();

        if (withEvidence) {
          page.on('response', async (res) => {
            const url = res.url();
            const req = res.request();
            const type = req.resourceType();
            const headers = res.headers();

            if (/\.map(\?|$)/i.test(url) && !seenSourcemaps.has(url)) {
              seenSourcemaps.add(url);
              artifacts.sourcemaps.push({ url, status: res.status() });
            } else if (headers['sourcemap'] || headers['x-sourcemap']) {
              const mapRef = headers['sourcemap'] || headers['x-sourcemap'];
              if (!seenSourcemaps.has(mapRef)) {
                seenSourcemaps.add(mapRef);
                artifacts.sourcemaps.push({ url: mapRef, from: url });
              }
            }

            if (/\.(riv|glb|gltf|wasm)(\?|$)/i.test(url) && !seenRichAssets.has(url)) {
              seenRichAssets.add(url);
              artifacts.vectorAnd3dAssets.push({ kind: extname(new URL(url).pathname).slice(1).toLowerCase(), url });
            } else if (/\.json(\?|$)/i.test(url) && res.ok() && !seenRichAssets.has(url)) {
              const len = Number(headers['content-length'] || 0);
              if (len <= 2 * 1024 * 1024) {
                try {
                  const text = await res.text();
                  if (text.includes('"layers"') && text.includes('"fr"') && text.includes('"ip"') && text.includes('"op"')) {
                    seenRichAssets.add(url);
                    artifacts.vectorAnd3dAssets.push({ kind: 'lottie-json', url });
                  }
                } catch {
                  // Ignore unreadable responses.
                }
              }
            }

            if (type === 'fetch' || type === 'xhr') {
              try {
                const origin = new URL(url).origin;
                if (origin !== target.origin && !seenApiOrigins.has(origin)) {
                  seenApiOrigins.add(origin);
                  artifacts.apiOrigins.push(origin);
                }
              } catch {
                // Ignore non-URL strings.
              }
            }
          });
        }

        await page.goto(target.href, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
        await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
        await page.evaluate(() => document.fonts?.ready).catch(() => {});

        if (typeof waitFor === 'number' && waitFor > 0) {
          await page.waitForTimeout(waitFor);
        } else if (typeof waitFor === 'string') {
          await page.waitForSelector(waitFor, { timeout: 15000 }).catch(() => {
            manifest.warnings.push(`${viewport.name}: --wait-for selector "${waitFor}" did not appear within 15s`);
          });
        }

        if (!values['keep-cookie-banner']) {
          await dismissCookieBanners(page, { dismissPopups: values['dismiss-popups'] });
        }

        if (!values['no-scroll']) {
          await autoScrollPage(page);
        }

        const { buffer, stitched, bands } = await captureFullPagePng(page);
        const size = pngSize(buffer);
        if (!size) fail(`${viewport.name} screenshot is not a valid PNG`);
        const file = `${viewport.name}.png`;
        await writeFile(join(outDir, file), buffer);
        console.log(`${size.width}x${size.height}, ${formatBytes(buffer.length)}${stitched ? ` (stitched ${bands} bands)` : ''}`);

        manifest.finalUrl ??= page.url();
        manifest.viewports.push({
          name: viewport.name,
          width: viewport.width,
          height: viewport.height,
          file,
          imageWidth: size.width,
          imageHeight: size.height,
          scale: Number((size.width / viewport.width).toFixed(3)),
          stitched,
        });

        if (size.height <= viewport.height) {
          manifest.warnings.push(`${viewport.name}: the screenshot is only one viewport tall. Confirm the page really is that short.`);
        }

        if (!withEvidence) continue;

        const html = await page.content();
        await writeFile(join(outDir, 'page.html'), html);
        manifest.evidence.html = 'page.html';

        const evidence = await extractPageEvidence(page, page.url());
        await writeFile(join(outDir, 'page.md'), evidence.markdown);
        manifest.evidence.markdown = 'page.md';

        await writeFile(join(outDir, 'metadata.json'), `${JSON.stringify(evidence.metadata, null, 2)}\n`);
        manifest.evidence.metadata = 'metadata.json';

        await writeFile(join(outDir, 'sections.json'), `${JSON.stringify(evidence.sections, null, 2)}\n`);
        manifest.evidence.sections = 'sections.json';

        await writeFile(join(outDir, 'artifacts.json'), `${JSON.stringify(artifacts, null, 2)}\n`);
        manifest.evidence.artifacts = 'artifacts.json';

        let imageEntries = evidence.images;
        let savedRemote = 0;
        let savedSvgs = 0;

        if (!values['no-assets']) {
          const assetsDir = join(outDir, 'assets');
          await mkdir(assetsDir, { recursive: true });

          if (maxAssets > 0 && evidence.images.length > 0) {
            process.stdout.write(`- downloading up to ${Math.min(evidence.images.length, maxAssets)} of ${evidence.images.length} images ... `);
            const downloaded = await downloadAssets(evidence.images, outDir);
            imageEntries = [
              ...downloaded,
              ...evidence.images.slice(maxAssets).map((img) => ({ ...img, file: null, error: 'over --max-assets' })),
            ];
            savedRemote = downloaded.filter((img) => img.file).length;
            console.log(`${savedRemote} saved, ${downloaded.length - savedRemote} skipped`);
          }

          if (evidence.inlineSvgs.length > 0) {
            for (const [svgIdx, svg] of evidence.inlineSvgs.entries()) {
              const svgFile = `inline-svg-${String(svgIdx + 1).padStart(2, '0')}.svg`;
              await writeFile(join(assetsDir, svgFile), `${svg.markup}\n`);
              imageEntries.push({
                kind: 'inline-svg',
                selector: svg.selector,
                width: svg.width,
                height: svg.height,
                ariaLabel: svg.ariaLabel,
                file: `assets/${svgFile}`,
              });
              savedSvgs += 1;
            }
            console.log(`- exported ${savedSvgs} inline SVG asset(s) to assets/`);
          }

          manifest.evidence.assets = {
            directory: 'assets',
            savedRemote,
            savedInlineSvgs: savedSvgs,
          };
        }

        await writeFile(join(outDir, 'images.json'), `${JSON.stringify(imageEntries, null, 2)}\n`);
        manifest.evidence.images = 'images.json';

        if (!values['no-tokens']) {
          process.stdout.write('- extracting W3C design tokens & Tailwind v4 @theme ... ');
          const tokens = await extractDesignTokens(page);
          const tokenFiles = await writeTokenFiles(tokens, outDir);
          manifest.evidence.tokens = tokenFiles;
          console.log('done (tokens.json, tokens.css, tokens.md)');
        }
      } finally {
        await context.close();
      }
    }
  } finally {
    await session.close();
  }
}

await writeFile(join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

console.log(`\nReference saved to ${outDir}`);
console.log(`Final URL: ${manifest.finalUrl ?? target.href}`);
for (const warning of manifest.warnings) console.log(`warning: ${warning}`);
console.log('Next: slice each screenshot with slice.mjs and probe motion with probe.mjs.');
