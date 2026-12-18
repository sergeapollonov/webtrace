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
        if (!['div', 'span', 'li', 'button', 'article', 'section'].includes(tag)) return false;
        const style = getComputedStyle(child);
        return (
          style.cursor === 'pointer' ||
          tag === 'button' ||
          child.hasAttribute('onclick') ||
          child.hasAttribute('tabindex') ||
          child.hasAttribute('data-open')
        );
      });

      if (clickable.length < 2) continue;
      // Avoid giant full-page wrappers, while allowing showcase cards up to 520px tall.
      if (clickable.some((el) => el.getBoundingClientRect().height > 520)) continue;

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
            if (listeners?.some((l) => ['click', 'mousedown', 'pointerdown', 'mouseup', 'mouseenter', 'mouseover', 'pointerenter'].includes(l.type))) {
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
      const beforeRect = el.getBoundingClientRect();
      const beforeItemHeight = beforeRect.height;
      const beforeItemWidth = beforeRect.width;
      const beforeScopeHeight = scope.getBoundingClientRect().height;

      let mutations = 0;
      const observer = new MutationObserver((records) => {
        mutations += records.length;
      });
      observer.observe(scope, { childList: true, subtree: true, attributes: true, characterData: true });

      el.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }));
      el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      el.click();
      await new Promise((done) => setTimeout(done, 450));
      observer.disconnect();

      const afterText = (scope.innerText || '').trim();
      const afterRect = el.getBoundingClientRect();
      const afterItemHeight = afterRect.height;
      const afterItemWidth = afterRect.width;
      const afterScopeHeight = scope.getBoundingClientRect().height;

      return {
        mutations,
        textChanged: afterText !== beforeText,
        itemHeightDelta: Math.round(afterItemHeight - beforeItemHeight),
        itemWidthDelta: Math.round(afterItemWidth - beforeItemWidth),
        scopeHeightDelta: Math.round(afterScopeHeight - beforeScopeHeight),
      };
    }, { groupId: group.groupId, itemId: targetItem.itemId });

    if (!outcome) continue;
    const widthExpanded = Math.abs(outcome.itemWidthDelta) >= 40;
    const changed = outcome.mutations > 0 || outcome.textChanged || Math.abs(outcome.scopeHeightDelta) >= 16 || widthExpanded;
    if (!changed) continue;

    if (!widthExpanded && (Math.abs(outcome.itemHeightDelta) >= 20 || (outcome.scopeHeightDelta >= 24 && !outcome.textChanged))) {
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
        trigger: widthExpanded ? 'hover-or-click (horizontal accordion)' : 'click',
        widthDeltaPx: outcome.itemWidthDelta,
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


/**
 * Enhancement D: Detects global custom cursors / pointer trails (cursor: none on root
 * plus position: fixed, pointer-events: none follower elements whose transform/position tracks the mouse).
 */
export async function probeCustomCursor(page) {
  const hidesSystemCursor = await page.evaluate(() => {
    const htmlCursor = getComputedStyle(document.documentElement).cursor;
    const bodyCursor = document.body ? getComputedStyle(document.body).cursor : '';
    return htmlCursor === 'none' || bodyCursor === 'none';
  });

  const snapshotFixed = async () =>
    page.evaluate(() => {
      const list = [];
      let idx = 0;
      for (const el of document.querySelectorAll('*')) {
        const s = getComputedStyle(el);
        if (s.position !== 'fixed' || s.pointerEvents !== 'none') continue;
        const r = el.getBoundingClientRect();
        if (r.width > 400 || r.height > 400) continue;
        const key = el.dataset.wtCurKey || `wt-cur-${idx++}`;
        el.dataset.wtCurKey = key;
        list.push({
          key,
          tag: el.tagName.toLowerCase(),
          cls: typeof el.className === 'string' ? el.className.trim().slice(0, 60) : '',
          transform: s.transform,
          left: s.left,
          top: s.top,
          text: (el.innerText || '').trim().slice(0, 30),
        });
        if (list.length >= 40) break;
      }
      return list;
    });

  await page.mouse.move(140, 140, { steps: 4 });
  await pause(120);
  const before = await snapshotFixed();

  await page.mouse.move(540, 340, { steps: 8 });
  await pause(120);
  await page.mouse.move(820, 460, { steps: 8 });
  await pause(120);
  const after = await snapshotFixed();

  const beforeMap = new Map(before.map((item) => [item.key, item]));
  const followers = after.filter((item) => {
    const prev = beforeMap.get(item.key);
    if (!prev) return false;
    return prev.transform !== item.transform || prev.left !== item.left || prev.top !== item.top;
  });

  const labels = await page.evaluate(() => {
    const found = [];
    for (const el of document.querySelectorAll('[data-cursor-label], [class*="cursor" i]')) {
      const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (txt && txt.length <= 24 && !found.includes(txt)) found.push(txt);
    }
    for (const el of document.querySelectorAll('[data-wt-cur-key]')) {
      delete el.dataset.wtCurKey;
    }
    return found;
  }).catch(() => []);

  return {
    detected: hidesSystemCursor || followers.length > 0,
    hidesSystemCursor,
    followerCount: followers.length,
    selectors: [...new Set(followers.map((f) => (f.cls ? `${f.tag}.${f.cls.split(/\s+/)[0]}` : f.tag)))].slice(0, 6),
    labels,
  };
}

/**
 * Enhancement E: Observes idle text mutations (characterData / childList) in headings and hero
 * elements over a 3s window to detect repeating text-scramble, typewriter, or cycling-word loops.
 */
export async function probeTextLoops(page, { durationMs = 3000 } = {}) {
  return page.evaluate(async (ms) => {
    const counts = new Map();
    const samples = new Map();
    const findBucket = (node) => {
      let el = node.nodeType === 1 ? node : node.parentElement;
      if (!el) return null;
      const anchor = el.closest('[data-scramble], [class*="scramble" i], [class*="typewriter" i], h1, h2, h3');
      return anchor || null;
    };

    const observer = new MutationObserver((records) => {
      for (const rec of records) {
        const bucket = findBucket(rec.target);
        if (!bucket) continue;
        counts.set(bucket, (counts.get(bucket) || 0) + 1);
        const text = (bucket.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        if (text) samples.set(bucket, text);
      }
    });

    if (document.body) {
      observer.observe(document.body, { characterData: true, childList: true, subtree: true });
    }
    await new Promise((done) => setTimeout(done, ms));
    observer.disconnect();

    const loops = [];
    for (const [el, mutations] of counts.entries()) {
      if (mutations < 4) continue;
      const tag = el.tagName.toLowerCase();
      const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/)[0] : '';
      loops.push({
        selector: cls ? `${tag}.${cls}` : tag,
        tag,
        sampleText: samples.get(el) || '',
        mutations,
      });
    }
    return loops;
  }, durationMs);
}


/**
 * Enhancement F: Detects smooth scroll & animated in-page anchor navigation (Lenis, Locomotive,
 * ScrollSmoother, CSS scroll-behavior: smooth, or JS-interpolated anchor scrolling).
 */
export async function probeSmoothNavigation(page, detectedLibraries = []) {
  const libMatch = detectedLibraries.find((lib) => /lenis|locomotive|scrollsmoother|smooth/i.test(lib)) ?? null;
  const result = await page.evaluate(async (lib) => {
    const html = document.documentElement;
    const hasLenisClass = html.classList.contains('lenis') || Boolean(window.Lenis || window.__lenis);
    const cssSmooth = getComputedStyle(html).scrollBehavior === 'smooth';
    const mechanism = lib || (hasLenisClass ? 'Lenis smooth scroll' : cssSmooth ? 'CSS scroll-behavior: smooth' : null);

    let anchorInterpolates = false;
    const startY = Math.round(window.scrollY);
    const links = Array.from(document.querySelectorAll('a[href^="#"]')).filter((a) => {
      const href = a.getAttribute('href');
      if (!href || href === '#' || href === '#top') return false;
      const target = document.querySelector(href);
      if (!target) return false;
      const rect = target.getBoundingClientRect();
      return Math.abs(rect.top + window.scrollY - startY) >= 250;
    });

    if (links.length > 0) {
      const link = links[0];
      const y0 = window.scrollY;
      link.click();
      await new Promise((done) => setTimeout(done, 70));
      const yMid = window.scrollY;
      await new Promise((done) => setTimeout(done, 260));
      const yLater = window.scrollY;
      if (Math.abs(yMid - y0) > 4 && Math.abs(yLater - yMid) > 10) {
        anchorInterpolates = true;
      }
      window.__lenis?.scrollTo?.(0, { immediate: true });
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    }

    return {
      detected: Boolean(mechanism || anchorInterpolates),
      mechanism: mechanism || (anchorInterpolates ? 'JS anchor smooth scroll' : null),
      anchorInterpolates,
    };
  }, libMatch);

  return result;
}
