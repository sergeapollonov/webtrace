#!/usr/bin/env node
// Extracts W3C Design Tokens (tokens.json), Tailwind v4 @theme / CSS variables (tokens.css),
// and an agent-readable summary (tokens.md) from a live DOM.
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { openBrowser } from './lib/browser.mjs';
import { fail, parseHttpUrl, parseSize } from './lib/common.mjs';

const HELP = `Usage: node tokens.mjs <url> [options]

Extracts live design tokens into W3C DTCG (tokens.json), Tailwind v4 @theme / CSS vars
(tokens.css), and a Markdown summary (tokens.md).

Options:
  --out <dir>            Output directory (default: .webtrace/reference)
  --viewport <WxH>       Viewport size (default: 1440x900)
  --theme <light|dark>   Force prefers-color-scheme
  --wait-for <ms>        Extra settle wait in milliseconds (default: 1500)
  --cdp-url <url>        Attach to an existing Chromium browser over CDP
  -h, --help             Show this help
`;

function rgbToHex(r, g, b) {
  const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${[clamp(r), clamp(g), clamp(b)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function parseColor(raw) {
  if (!raw || raw === 'transparent' || raw === 'none') return null;
  const rgba = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/i.exec(raw.trim());
  if (!rgba) return null;
  const r = Number(rgba[1]);
  const g = Number(rgba[2]);
  const b = Number(rgba[3]);
  let a = 1;
  if (rgba[4] !== undefined) {
    a = rgba[4].endsWith('%') ? parseFloat(rgba[4]) / 100 : parseFloat(rgba[4]);
  }
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) || a <= 0.01) return null;
  const value = a < 0.99 ? `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${Number(a.toFixed(2))})` : rgbToHex(r, g, b);
  return { r, g, b, a, value };
}

/** Clusters near-identical colors (Euclidean RGB distance < threshold) to remove anti-aliasing noise. */
function clusterColors(entries, limit = 10, threshold = 8) {
  const sorted = [...entries].sort((a, b) => b.weight - a.weight);
  const clusters = [];
  for (const item of sorted) {
    const parsed = parseColor(item.raw);
    if (!parsed) continue;
    const match = clusters.find(
      (c) =>
        Math.abs(c.a - parsed.a) < 0.08 &&
        Math.hypot(c.r - parsed.r, c.g - parsed.g, c.b - parsed.b) < threshold,
    );
    if (match) {
      match.weight += item.weight;
      match.count += item.count;
    } else {
      clusters.push({ ...parsed, weight: item.weight, count: item.count });
    }
  }
  return clusters
    .sort((a, b) => b.weight - a.weight)
    .slice(0, limit)
    .map(({ value, count, weight }) => ({ value, count, weight: Math.round(weight) }));
}

function slugifyToken(name) {
  return String(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'token';
}

/** Extracts raw computed styles, CSS variables, fonts, radii, shadows, transitions, and keyframes from a Playwright Page. */
export async function extractDesignTokens(page) {
  const raw = await page.evaluate(() => {
    const rootVars = {};
    const fontFaces = [];
    const keyframes = [];

    for (const sheet of Array.from(document.styleSheets)) {
      let rules;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      if (!rules) continue;
      for (const rule of Array.from(rules)) {
        if (rule.type === CSSRule.STYLE_RULE) {
          const sel = rule.selectorText || '';
          if (sel === ':root' || sel === 'html' || sel === 'body' || sel.includes(':root')) {
            for (const prop of Array.from(rule.style)) {
              if (prop.startsWith('--')) {
                const val = rule.style.getPropertyValue(prop).trim();
                if (val && !(prop in rootVars)) rootVars[prop] = val;
              }
            }
          }
        } else if (rule.type === CSSRule.FONT_FACE_RULE) {
          const family = rule.style.getPropertyValue('font-family')?.replace(/^['"]|['"]$/g, '').trim();
          const weight = rule.style.getPropertyValue('font-weight')?.trim() || '400';
          const style = rule.style.getPropertyValue('font-style')?.trim() || 'normal';
          if (family) fontFaces.push({ family, weight, style });
        } else if (rule.type === CSSRule.KEYFRAMES_RULE && keyframes.length < 25) {
          keyframes.push({ name: rule.name, cssText: rule.cssText.slice(0, 1500) });
        }
      }
    }

    const bgMap = new Map();
    const textMap = new Map();
    const borderMap = new Map();
    const accentMap = new Map();
    const radiusMap = new Map();
    const shadowMap = new Map();
    const spacingMap = new Map();
    const transitionMap = new Map();
    const fontFamilyMap = new Map();
    const typeRoles = {};

    const bump = (map, key, weight = 1) => {
      if (!key || key === 'none' || key === 'normal' || key === '0px') return;
      const cur = map.get(key) || { raw: key, count: 0, weight: 0 };
      cur.count += 1;
      cur.weight += weight;
      map.set(key, cur);
    };

    const all = Array.from(document.querySelectorAll('body, body *')).slice(0, 1800);
    for (const el of all) {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) continue;

      const area = Math.min(rect.width * rect.height, 1440 * 900);
      const areaWeight = Math.max(1, Math.sqrt(area));
      const tag = el.tagName.toLowerCase();
      const isInteractive = tag === 'button' || tag === 'a' || el.getAttribute('role') === 'button';

      bump(bgMap, style.backgroundColor, areaWeight);
      if (el.childNodes.length && Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim())) {
        bump(textMap, style.color, areaWeight);
        bump(fontFamilyMap, style.fontFamily, areaWeight);
      }
      if (parseFloat(style.borderTopWidth) > 0) bump(borderMap, style.borderTopColor, areaWeight);
      if (isInteractive) {
        bump(accentMap, style.backgroundColor, areaWeight * 2);
        bump(accentMap, style.color, areaWeight);
      }

      if (style.borderRadius && style.borderRadius !== '0px') {
        bump(radiusMap, style.borderRadius.split(' ')[0], 1);
      }
      if (style.boxShadow && style.boxShadow !== 'none') {
        bump(shadowMap, style.boxShadow, 1);
      }
      for (const gapVal of [style.gap, style.paddingTop, style.paddingLeft]) {
        if (gapVal && /^\d+(\.\d+)?px$/.test(gapVal) && parseFloat(gapVal) >= 4 && parseFloat(gapVal) <= 160) {
          bump(spacingMap, gapVal, 1);
        }
      }
      if (style.transitionDuration && style.transitionDuration !== '0s') {
        const firstTopLevel = (str) => {
          let depth = 0;
          for (let i = 0; i < str.length; i += 1) {
            if (str[i] === '(') depth += 1;
            else if (str[i] === ')') depth = Math.max(0, depth - 1);
            else if (str[i] === ',' && depth === 0) return str.slice(0, i).trim();
          }
          return str.trim();
        };
        bump(
          transitionMap,
          `${firstTopLevel(style.transitionDuration)} | ${firstTopLevel(style.transitionTimingFunction)}`,
          1,
        );
      }

      const role = /^h[1-6]$/.test(tag)
        ? tag
        : tag === 'body'
          ? 'body'
          : tag === 'button'
            ? 'button'
            : tag === 'code' || tag === 'pre'
              ? 'code'
              : null;
      if (role && !typeRoles[role]) {
        typeRoles[role] = {
          fontFamily: style.fontFamily,
          fontSize: style.fontSize,
          fontWeight: style.fontWeight,
          lineHeight: style.lineHeight,
          letterSpacing: style.letterSpacing,
        };
      }
    }

    const topValues = (map, n) =>
      Array.from(map.values())
        .sort((a, b) => b.weight - a.weight)
        .slice(0, n)
        .map(({ raw, count }) => ({ value: raw, count }));

    return {
      url: location.href,
      rootVars,
      fontFaces: fontFaces.slice(0, 30),
      keyframes,
      backgrounds: Array.from(bgMap.values()),
      text: Array.from(textMap.values()),
      borders: Array.from(borderMap.values()),
      accents: Array.from(accentMap.values()),
      fontFamilies: topValues(fontFamilyMap, 6),
      typeRoles,
      radii: topValues(radiusMap, 8),
      shadows: topValues(shadowMap, 6),
      spacing: topValues(spacingMap, 12),
      transitions: topValues(transitionMap, 8),
    };
  });

  const colors = {
    background: clusterColors(raw.backgrounds, 8),
    text: clusterColors(raw.text, 8),
    border: clusterColors(raw.borders, 6),
    accent: clusterColors(raw.accents, 8),
  };

  return {
    sourceUrl: raw.url,
    extractedAt: new Date().toISOString(),
    colors,
    typography: {
      families: raw.fontFamilies,
      roles: raw.typeRoles,
      fontFaces: raw.fontFaces,
    },
    radii: raw.radii,
    shadows: raw.shadows,
    spacing: raw.spacing,
    motion: {
      transitions: raw.transitions.map((t) => {
        const [duration, easing] = t.value.split(' | ');
        return { duration, easing, count: t.count };
      }),
      keyframes: raw.keyframes,
    },
    cssVariables: raw.rootVars,
  };
}

/** Converts extracted tokens into W3C DTCG JSON, Tailwind v4 @theme CSS, and Markdown summary. */
export async function writeTokenFiles(tokens, outDir) {
  await mkdir(outDir, { recursive: true });

  // 1. W3C Design Tokens Community Group (DTCG) format
  const dtcg = {
    $extensions: {
      webtrace: {
        sourceUrl: tokens.sourceUrl,
        extractedAt: tokens.extractedAt,
        format: 'W3C DTCG',
      },
    },
    color: {},
    fontFamily: {},
    typography: {},
    radius: {},
    shadow: {},
    spacing: {},
    motion: {},
  };

  for (const [group, items] of Object.entries(tokens.colors)) {
    dtcg.color[group] = {};
    items.forEach((item, i) => {
      dtcg.color[group][i === 0 ? 'primary' : `${i + 1}`] = {
        $type: 'color',
        $value: item.value,
        $extensions: { webtrace: { count: item.count, weight: item.weight } },
      };
    });
  }

  tokens.typography.families.forEach((fam, i) => {
    const key = i === 0 ? 'sans' : i === 1 ? 'display' : `font-${i + 1}`;
    dtcg.fontFamily[key] = { $type: 'fontFamily', $value: fam.value };
  });

  for (const [role, spec] of Object.entries(tokens.typography.roles)) {
    dtcg.typography[role] = { $type: 'typography', $value: spec };
  }

  tokens.radii.forEach((r, i) => {
    dtcg.radius[`r${i + 1}`] = { $type: 'dimension', $value: r.value };
  });

  tokens.shadows.forEach((s, i) => {
    dtcg.shadow[`s${i + 1}`] = { $type: 'shadow', $value: s.value };
  });

  tokens.spacing.forEach((sp, i) => {
    dtcg.spacing[`space-${i + 1}`] = { $type: 'dimension', $value: sp.value };
  });

  tokens.motion.transitions.forEach((tr, i) => {
    dtcg.motion[`transition-${i + 1}`] = {
      duration: { $type: 'duration', $value: tr.duration },
      easing: { $type: 'cubicBezier', $value: tr.easing },
    };
  });

  // 2. Drop-in CSS Variables + Tailwind v4 @theme block
  const themeLines = [];
  for (const [group, items] of Object.entries(tokens.colors)) {
    items.slice(0, 5).forEach((item, i) => {
      const suffix = i === 0 ? '' : `-${i + 1}`;
      themeLines.push(`  --color-${group}${suffix}: ${item.value};`);
    });
  }
  tokens.typography.families.slice(0, 3).forEach((fam, i) => {
    const key = i === 0 ? 'sans' : i === 1 ? 'display' : 'mono';
    themeLines.push(`  --font-${key}: ${fam.value};`);
  });
  tokens.radii.slice(0, 5).forEach((r, i) => {
    themeLines.push(`  --radius-ref-${i + 1}: ${r.value};`);
  });
  tokens.shadows.slice(0, 4).forEach((s, i) => {
    themeLines.push(`  --shadow-ref-${i + 1}: ${s.value};`);
  });
  tokens.motion.transitions.slice(0, 4).forEach((tr, i) => {
    themeLines.push(`  --ease-ref-${i + 1}: ${tr.easing};`);
  });

  const rootVarEntries = Object.entries(tokens.cssVariables).slice(0, 80);
  const cssParts = [
    `/* Generated by webtrace tokens.mjs from ${tokens.sourceUrl} */`,
    '/* Ready for Tailwind CSS v4 (@theme) and plain CSS custom properties (:root) */',
    '',
    '@theme {',
    ...themeLines,
    '}',
    '',
    ':root {',
    ...themeLines,
  ];
  if (rootVarEntries.length) {
    cssParts.push('', '  /* Original :root custom properties */');
    for (const [prop, val] of rootVarEntries) {
      cssParts.push(`  ${prop}: ${val};`);
    }
  }
  cssParts.push('}', '');

  if (tokens.motion.keyframes.length) {
    cssParts.push('/* Extracted @keyframes */');
    for (const kf of tokens.motion.keyframes.slice(0, 12)) {
      cssParts.push(kf.cssText, '');
    }
  }

  // 3. Human / agent Markdown summary
  const md = [
    '# Extracted Design Tokens',
    '',
    `- **Source:** ${tokens.sourceUrl}`,
    `- **Extracted:** ${tokens.extractedAt}`,
    `- **Files:** \`tokens.json\` (W3C DTCG), \`tokens.css\` (Tailwind v4 \`@theme\` + \`:root\`)`,
    '',
    '## Color Palette',
    '',
    '| Role | Values (ordered by visual weight) |',
    '|---|---|',
  ];
  for (const [group, items] of Object.entries(tokens.colors)) {
    md.push(`| ${group} | ${items.map((i) => `\`${i.value}\``).join(', ') || '_none_'} |`);
  }
  md.push('', '## Typography Scale', '', '| Role | Font Family | Size | Weight | Line Height |', '|---|---|---|---|---|');
  for (const [role, spec] of Object.entries(tokens.typography.roles)) {
    md.push(`| ${role} | \`${spec.fontFamily.slice(0, 60)}\` | ${spec.fontSize} | ${spec.fontWeight} | ${spec.lineHeight} |`);
  }
  if (tokens.radii.length || tokens.shadows.length) {
    md.push('', '## Radii & Shadows', '');
    if (tokens.radii.length) md.push(`- **Border radii:** ${tokens.radii.map((r) => `\`${r.value}\``).join(', ')}`);
    if (tokens.shadows.length) md.push(`- **Box shadows:** ${tokens.shadows.slice(0, 4).map((s) => `\`${s.value}\``).join(' ; ')}`);
  }
  if (tokens.motion.transitions.length) {
    md.push('', '## Transitions & Keyframes', '');
    for (const tr of tokens.motion.transitions.slice(0, 6)) {
      md.push(`- \`${tr.duration}\` \`${tr.easing}\` (${tr.count} elements)`);
    }
    if (tokens.motion.keyframes.length) {
      md.push(`- **@keyframes:** ${tokens.motion.keyframes.map((k) => `\`${slugifyToken(k.name)}\``).join(', ')}`);
    }
  }

  await Promise.all([
    writeFile(join(outDir, 'tokens.json'), `${JSON.stringify(dtcg, null, 2)}\n`),
    writeFile(join(outDir, 'tokens.css'), `${cssParts.join('\n')}`),
    writeFile(join(outDir, 'tokens.md'), `${md.join('\n')}\n`),
  ]);

  return { json: 'tokens.json', css: 'tokens.css', markdown: 'tokens.md' };
}

async function runCli() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: 'string', default: '.webtrace/reference' },
      viewport: { type: 'string', default: '1440x900' },
      theme: { type: 'string' },
      'wait-for': { type: 'string', default: '1500' },
      'cdp-url': { type: 'string' },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });

  if (values.help || positionals.length === 0) {
    console.log(HELP);
    process.exit(values.help ? 0 : 1);
  }

  const target = parseHttpUrl(positionals[0], 'The website URL');
  const viewport = parseSize(values.viewport, '--viewport');
  const waitMs = Number(values['wait-for']);
  if (!Number.isFinite(waitMs) || waitMs < 0 || waitMs > 30000) fail('--wait-for must be 0-30000 ms');
  if (values.theme && !['light', 'dark'].includes(values.theme)) fail('--theme must be light or dark');

  const session = await openBrowser({ cdpUrl: values['cdp-url'] });
  try {
    const context = await session.browser.newContext({
      viewport,
      colorScheme: values.theme ?? 'light',
    });
    try {
      const page = await context.newPage();
      await page.goto(target.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
      await page.evaluate(() => document.fonts?.ready).catch(() => {});
      if (waitMs > 0) await page.waitForTimeout(waitMs);

      const tokens = await extractDesignTokens(page);
      const written = await writeTokenFiles(tokens, values.out);
      console.log(`Extracted tokens from ${target.href}`);
      console.log(`Wrote ${written.json}, ${written.css}, and ${written.markdown} to ${values.out}`);
    } finally {
      await context.close();
    }
  } finally {
    await session.close();
  }
}

const isEntry = process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;
if (isEntry) {
  await runCli();
}
