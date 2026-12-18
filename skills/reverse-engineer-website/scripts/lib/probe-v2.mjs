import pixelmatch from 'pixelmatch';
import sharp from 'sharp';

const pause = (ms) => new Promise((done) => setTimeout(done, ms));

/**
 * Enhancement A: Detects interactive widgets built from plain <div>/<span> elements (without ARIA roles)
 * using CDP DOMDebugger.getEventListeners + cursor:pointer sibling heuristics + MutationObserver click tests.
 */
export async function probeCustomWidgets(page, context, { interact = true } = {}) {
  const customTabGroups = [];
  const customDisclosures = [];
  let cdp = null;

  try {
    cdp = await context.newCDPSession(page);
    await cdp.send('DOM.enable').catch(() => {});
  } catch {
    cdp = null;
  }

  // Find sibling groups of non-ARIA clickable containers.
  const candidates = await page.evaluate(() => {
    const isVisible = (el) => {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
      const r = el.getBoundingClientRect();
      return r.width >= 24 && r.height >= 18;
    };

    const hasAriaWidgetRole = (el) =>
      Boolean(
        el.closest('[role="tablist"], [role="menu"], nav, header, footer') ||
          el.hasAttribute('aria-expanded') ||
          el.getAttribute('role') === 'tab' ||
          el.tagName === 'SUMMARY' ||
          (el.tagName === 'A' && el.getAttribute('href') && !el.getAttribute('href').startsWith('#')),
      );

    const groups = [];
    const visitedParents = new Set();

    for (const parent of document.querySelectorAll('main *, section *, article *, body > div *')) {
      if (visitedParents.has(parent)) continue;
      const children = Array.from(parent.children).filter(isVisible);
      if (children.length < 2 || children.length > 8) continue;

      const clickable = children.filter((child) => {
        if (hasAriaWidgetRole(child)) return false;
        const tag = child.tagName.toLowerCase();
        if (!['div', 'span', 'li', 'button'].includes(tag)) return false;
        const style = getComputedStyle(child);
        return style.cursor === 'pointer' || tag === 'button' || child.hasAttribute('onclick');
      });

      if (clickable.length < 2) continue;
      // Avoid giant page-section wrappers.
      if (clickable.some((el) => el.getBoundingClientRect().height > 260)) continue;

      visitedParents.add(parent);
      const groupId = `wt-group-${groups.length}`;
      parent.setAttribute('data-webtrace-group', groupId);
      const items = clickable.slice(0, 4).map((el, idx) => {
        const itemId = `${groupId}-item-${idx}`;
        el.setAttribute('data-webtrace-item', itemId);
        const r = el.getBoundingClientRect();
        return {
          itemId,
          tag: el.tagName.toLowerCase(),
          label: (el.innerText || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 50),
          rect: { x: Math.round(r.left), y: Math.round(r.top + window.scrollY), width: Math.round(r.width), height: Math.round(r.height) },
        };
      });

      const pr = parent.getBoundingClientRect();
      groups.push({
        groupId,
        rect: { x: Math.round(pr.left), y: Math.round(pr.top + window.scrollY), width: Math.round(pr.width), height: Math.round(pr.height) },
        items,
      });
      if (groups.length >= 6) break;
    }
    return groups;
  });

  // Verify real click/pointerdown listeners via CDP when available.
  for (const group of candidates) {
    let cdpListenerConfirmed = false;
    if (cdp) {
      for (const item of group.items.slice(0, 2)) {
        try {
          const evalRes = await cdp.send('Runtime.evaluate', {
            expression: `document.querySelector('[data-webtrace-item="${item.itemId}"]')`,
            returnByValue: false,
          });
          const objectId = evalRes?.result?.objectId;
          if (objectId) {
            const { listeners } = await cdp.send('DOMDebugger.getEventListeners', { objectId });
            if (listeners?.some((l) => ['click', 'mousedown', 'pointerdown', 'mouseup'].includes(l.type))) {
              cdpListenerConfirmed = true;
              break;
            }
          }
        } catch {
          // Graceful fallback to cursor:pointer heuristic.
        }
      }
    }

    if (!interact) {
      if (cdpListenerConfirmed) {
        customTabGroups.push({
          rect: group.rect,
          labels: group.items.map((i) => i.label),
          cdpListenerConfirmed,
          tested: false,
          works: false,
        });
      }
      continue;
    }

    // Test clicking the 2nd item (index 1) and observe DOM mutations + geometry changes.
    const targetItem = group.items[1] ?? group.items[0];
    const outcome = await page.evaluate(async ({ groupId, itemId }) => {
      const parent = document.querySelector(`[data-webtrace-group="${groupId}"]`);
      const el = document.querySelector(`[data-webtrace-item="${itemId}"]`);
      if (!parent || !el) return null;

      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      const scope = parent.parentElement || document.body;
      const beforeText = (scope.innerText || '').trim();
      const beforeItemHeight = el.getBoundingClientRect().height;
      const beforeScopeHeight = scope.getBoundingClientRect().height;

      let mutations = 0;
      const observer = new MutationObserver((records) => {
        mutations += records.length;
      });
      observer.observe(scope, { childList: true, subtree: true, attributes: true, characterData: true });

      el.click();
      await new Promise((done) => setTimeout(done, 280));
      observer.disconnect();

      const afterText = (scope.innerText || '').trim();
      const afterItemHeight = el.getBoundingClientRect().height;
      const afterScopeHeight = scope.getBoundingClientRect().height;

      return {
        mutations,
        textChanged: afterText !== beforeText,
        itemHeightDelta: Math.round(afterItemHeight - beforeItemHeight),
        scopeHeightDelta: Math.round(afterScopeHeight - beforeScopeHeight),
      };
    }, { groupId: group.groupId, itemId: targetItem.itemId });

    if (!outcome) continue;
    const changed = outcome.mutations > 0 || outcome.textChanged || Math.abs(outcome.scopeHeightDelta) >= 16;
    if (!changed) continue;

    if (Math.abs(outcome.itemHeightDelta) >= 20 || (outcome.scopeHeightDelta >= 24 && !outcome.textChanged)) {
      customDisclosures.push({
        rect: group.rect,
        labels: group.items.map((i) => i.label),
        cdpListenerConfirmed,
        tested: true,
        opens: true,
        heightDeltaPx: outcome.scopeHeightDelta || outcome.itemHeightDelta,
      });
    } else {
      customTabGroups.push({
        rect: group.rect,
        labels: group.items.map((i) => i.label),
        cdpListenerConfirmed,
        tested: true,
        works: true,
        mutations: outcome.mutations,
      });
    }
  }

  // Clean up temporary data attributes.
  await page.evaluate(() => {
    for (const el of document.querySelectorAll('[data-webtrace-group]')) el.removeAttribute('data-webtrace-group');
    for (const el of document.querySelectorAll('[data-webtrace-item]')) el.removeAttribute('data-webtrace-item');
  }).catch(() => {});

  if (cdp) await cdp.detach().catch(() => {});
  return { customTabGroups, customDisclosures };
}

/**
 * Enhancement B: Sweeps the mouse pointer across prominent cards/hero/buttons to detect
 * cursor-following effects (spotlight gradients, 3D tilt transforms, magnetic shift, --x/--y CSS vars).
 */
export async function probePointerSweep(page) {
  const targets = await page.evaluate(() => {
    const selectors = '[class*="card" i], [class*="hero" i], [class*="spotlight" i], [class*="magnetic" i], button, article, [data-pointer]';
    const picked = [];
    for (const el of document.querySelectorAll(selectors)) {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width < 60 || r.height < 36 || r.width > 1440 || r.height > 900) continue;
      const id = `wt-ptr-${picked.length}`;
      el.setAttribute('data-webtrace-ptr', id);
      picked.push({
        id,
        tag: el.tagName.toLowerCase(),
        label: (el.getAttribute('aria-label') || el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 50),
        y: Math.round(r.top + window.scrollY),
      });
      if (picked.length >= 6) break;
    }
    return picked;
  });

  const readState = async (id) =>
    page.evaluate((targetId) => {
      const el = document.querySelector(`[data-webtrace-ptr="${targetId}"]`);
      if (!el) return null;
      const s = getComputedStyle(el);
      const vars = {};
      for (const name of ['--x', '--y', '--mouse-x', '--mouse-y', '--cursor-x', '--cursor-y', '--mx', '--my']) {
        const val = s.getPropertyValue(name).trim() || el.style.getPropertyValue(name).trim();
        if (val) vars[name] = val;
      }
      return {
        transform: s.transform,
        backgroundImage: s.backgroundImage,
        vars,
      };
    }, id);

  const effects = [];
  for (const target of targets) {
    const box = await page.evaluate((targetId) => {
      const el = document.querySelector(`[data-webtrace-ptr="${targetId}"]`);
      if (!el) return null;
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      const r = el.getBoundingClientRect();
      return { x: r.left, y: r.top, width: r.width, height: r.height };
    }, target.id);
    if (!box || box.width < 20 || box.height < 20) continue;

    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.25, { steps: 3 });
    await pause(80);
    const stateA = await readState(target.id);

    await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.75, { steps: 6 });
    await pause(80);
    const stateB = await readState(target.id);

    if (!stateA || !stateB) continue;
    const changed = [];
    if (stateA.transform !== stateB.transform) changed.push('transform');
    if (stateA.backgroundImage !== stateB.backgroundImage) changed.push('backgroundImage');
    if (JSON.stringify(stateA.vars) !== JSON.stringify(stateB.vars)) changed.push('cssVars');

    if (changed.length > 0) {
      effects.push({
        tag: target.tag,
        label: target.label,
        y: target.y,
        changed,
        varsSample: stateB.vars,
      });
    }
  }

  await page.evaluate(() => {
    for (const el of document.querySelectorAll('[data-webtrace-ptr]')) el.removeAttribute('data-webtrace-ptr');
  }).catch(() => {});

  return effects;
}

/**
 * Enhancement C: Samples visible <canvas>, <video>, <lottie-player>, and large complex <svg> regions
 * across 3 frames using pixelmatch to determine whether they actively animate, plus WebGL detection.
 */
export async function probeRichMediaRegions(page, networkRichAssets = []) {
  const regions = await page.evaluate(() => {
    const list = [];
    const nodes = document.querySelectorAll('canvas, video, lottie-player, dotlottie-player, svg');
    for (const el of nodes) {
      const tag = el.tagName.toLowerCase();
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 120 || r.height < 80) continue;
      if (tag === 'svg' && el.querySelectorAll('path, circle, rect, polygon, line, g').length < 4) continue;

      let canvasContext = null;
      if (tag === 'canvas') {
        try {
          if (el.getContext('webgl2')) canvasContext = 'webgl2';
          else if (el.getContext('webgl')) canvasContext = 'webgl';
          else canvasContext = '2d-or-locked';
        } catch {
          canvasContext = 'locked';
        }
      }

      const id = `wt-media-${list.length}`;
      el.setAttribute('data-webtrace-media', id);
      list.push({
        id,
        tag,
        canvasContext,
        rect: { x: Math.round(r.left), y: Math.round(r.top + window.scrollY), width: Math.round(r.width), height: Math.round(r.height) },
      });
      if (list.length >= 6) break;
    }
    return list;
  });

  const results = [];
  for (const region of regions) {
    const locator = page.locator(`[data-webtrace-media="${region.id}"]`).first();
    try {
      await locator.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
      const f1 = await locator.screenshot({ type: 'png' });
      await pause(220);
      const f2 = await locator.screenshot({ type: 'png' });
      await pause(220);
      const f3 = await locator.screenshot({ type: 'png' });

      const toRaw = async (buf) => {
        const { data, info } = await sharp(buf, { limitInputPixels: false })
          .resize({ width: Math.min(region.rect.width, 320), withoutEnlargement: true })
          .ensureAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true });
        return { data, width: info.width, height: info.height };
      };

      const [r1, r2, r3] = await Promise.all([toRaw(f1), toRaw(f2), toRaw(f3)]);
      let activePixelRatio = 0;
      if (r1.width === r2.width && r1.height === r2.height && r1.width === r3.width && r1.height === r3.height) {
        const total = r1.width * r1.height;
        const d12 = pixelmatch(r1.data, r2.data, null, r1.width, r1.height, { threshold: 0.1 });
        const d23 = pixelmatch(r2.data, r3.data, null, r1.width, r1.height, { threshold: 0.1 });
        activePixelRatio = Number((Math.max(d12, d23) / Math.max(1, total)).toFixed(4));
      }

      results.push({
        tag: region.tag,
        canvasContext: region.canvasContext,
        rect: region.rect,
        activePixelRatio,
        animating: activePixelRatio >= 0.002,
      });
    } catch {
      results.push({
        tag: region.tag,
        canvasContext: region.canvasContext,
        rect: region.rect,
        activePixelRatio: 0,
        animating: false,
      });
    }
  }

  await page.evaluate(() => {
    for (const el of document.querySelectorAll('[data-webtrace-media]')) el.removeAttribute('data-webtrace-media');
  }).catch(() => {});

  return {
    regions: results,
    networkRichAssets,
  };
}
