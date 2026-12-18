import sharp from 'sharp';

/**
 * Captures a full-page PNG. Uses Playwright's native fullPage screenshot for standard pages
 * and seamlessly falls back to band-by-band stitching with sharp for tall pages (>14,000px)
 * or when Chromium's texture/40MP cap throws.
 */
export async function captureFullPagePng(page, { maxSingleHeight = 14000 } = {}) {
  const metrics = await page.evaluate(() => ({
    scrollHeight: Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight || 0),
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
    dpr: window.devicePixelRatio || 1,
  }));

  if (metrics.scrollHeight <= maxSingleHeight) {
    try {
      const buffer = await page.screenshot({ fullPage: true, type: 'png' });
      return { buffer, stitched: false, bands: 1 };
    } catch {
      // Fall through to band-by-band stitching when Chromium refuses single-pass capture.
    }
  }

  const totalHeight = metrics.scrollHeight;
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
          window.scrollTo(0, targetY);
        },
        { targetY: y, hideFixed: y > 0 && !hiddenFixed },
      );

      if (y > 0) hiddenFixed = true;
      await page.waitForTimeout(120);

      const actualScrollY = await page.evaluate(() => Math.round(window.scrollY));
      const shot = await page.screenshot({ type: 'png' });
      const meta = await sharp(shot, { limitInputPixels: false }).metadata();
      const scale = meta.width / metrics.viewportWidth;

      // When near the bottom of the page, scrollY clamps and the requested band lives lower in the viewport.
      const offsetInViewportCss = Math.max(0, y - actualScrollY);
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

    return { buffer, stitched: true, bands: bands.length };
  } finally {
    await page.evaluate(() => {
      for (const el of document.querySelectorAll('[data-webtrace-orig-vis]')) {
        const orig = el.dataset.webtraceOrigVis;
        if (orig === '__unset__') el.style.removeProperty('visibility');
        else el.style.visibility = orig;
        delete el.dataset.webtraceOrigVis;
      }
      window.scrollTo(0, 0);
    });
  }
}
