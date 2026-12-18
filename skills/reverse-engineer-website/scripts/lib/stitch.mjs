import sharp from 'sharp';

/**
 * Captures a full-page PNG by scrolling the real, unmodified viewport band-by-band and
 * compositing with sharp. Unlike Playwright's un-clipped `fullPage: true` (which resizes
 * Chromium's internal layout viewport height and can break vh units, flexbox, or clip pages),
 * band stitching preserves exact live desktop/mobile layout geometry at any page height.
 */
export async function captureFullPagePng(page) {
  const metrics = await page.evaluate(() => ({
    scrollHeight: Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight || 0),
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
    dpr: window.devicePixelRatio || 1,
  }));

  let totalHeight = Math.max(metrics.scrollHeight, metrics.viewportHeight);
  const bandHeight = Math.max(metrics.viewportHeight, 400);
  const bands = [];
  let hiddenFixed = false;

  try {
    let y = 0;
    while (y < totalHeight) {
      const remaining = totalHeight - y;
      const takeHeight = Math.min(bandHeight, remaining);

      await page.evaluate(
        ({ targetY, hideFixed }) => {
          if (hideFixed) {
            for (const el of document.querySelectorAll('*')) {
              const style = getComputedStyle(el);
              if (style.position === 'fixed' || style.position === 'sticky') {
                if (!el.dataset.webtraceOrigVis) {
                  el.dataset.webtraceOrigVis = el.style.visibility || '__unset__';
                }
                el.style.visibility = 'hidden';
              }
            }
          }
          window.scrollTo({ top: targetY, left: 0, behavior: 'instant' });
        },
        { targetY: y, hideFixed: y > 0 && !hiddenFixed },
      );

      if (y > 0) hiddenFixed = true;
      await page.waitForTimeout(140);

      const state = await page.evaluate(() => ({
        scrollY: Math.round(window.scrollY),
        scrollHeight: Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight || 0),
      }));
      if (state.scrollHeight > totalHeight && y === 0) {
        totalHeight = state.scrollHeight;
      }

      const shot = await page.screenshot({ type: 'png' });
      const meta = await sharp(shot, { limitInputPixels: false }).metadata();
      const scale = meta.width / metrics.viewportWidth;

      const offsetInViewportCss = Math.max(0, y - state.scrollY);
      const topPx = Math.round(offsetInViewportCss * scale);
      const heightPx = Math.min(Math.round(takeHeight * scale), Math.max(1, meta.height - topPx));

      const cropped = await sharp(shot, { limitInputPixels: false })
        .extract({ left: 0, top: topPx, width: meta.width, height: heightPx })
        .png()
        .toBuffer();

      bands.push({
        input: cropped,
        left: 0,
        top: Math.round(y * scale),
        width: meta.width,
        height: heightPx,
      });

      y += takeHeight;
    }

    const finalWidth = bands[0]?.width ?? Math.round(metrics.viewportWidth * metrics.dpr);
    const finalHeight = bands.reduce((max, b) => Math.max(max, b.top + b.height), 1);

    const buffer = await sharp({
      create: {
        width: finalWidth,
        height: finalHeight,
        channels: 4,
        background: { r: 255, g: 255, b: 255, alpha: 1 },
      },
      limitInputPixels: false,
    })
      .composite(bands.map(({ input, left, top }) => ({ input, left, top })))
      .png()
      .toBuffer();

    return { buffer, stitched: bands.length > 1, bands: bands.length };
  } finally {
    await page.evaluate(() => {
      for (const el of document.querySelectorAll('[data-webtrace-orig-vis]')) {
        const orig = el.dataset.webtraceOrigVis;
        if (orig === '__unset__') el.style.removeProperty('visibility');
        else el.style.visibility = orig;
        delete el.dataset.webtraceOrigVis;
      }
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    });
  }
}
