/**
 * Scrolls the page down viewport-by-viewport to trigger IntersectionObserver reveals
 * and lazy-loaded media, decodes visible images, then returns smoothly to top.
 */
export async function autoScrollPage(page, { maxSteps = 45, stepDelayMs = 140 } = {}) {
  const steps = await page.evaluate(
    async ({ maxSteps: limit, stepDelayMs: delay }) => {
      const pause = (ms) => new Promise((done) => setTimeout(done, ms));
      const viewportHeight = Math.max(window.innerHeight || 900, 300);
      let step = 0;
      let y = 0;
      let lastHeight = document.documentElement.scrollHeight;

      while (step < limit) {
        y += Math.round(viewportHeight * 0.85);
        window.scrollTo(0, y);
        step += 1;
        await pause(delay);

        const currentHeight = document.documentElement.scrollHeight;
        if (window.scrollY + viewportHeight >= currentHeight - 4 && currentHeight === lastHeight) {
          break;
        }
        lastHeight = currentHeight;
      }

      // Trigger decoding for loaded images without mutating lazy sources.
      const images = Array.from(document.images);
      const decodeWork = images.map(async (img) => {
        if (img.loading === 'lazy') {
          try {
            img.loading = 'eager';
          } catch {
            // Ignore read-only environments.
          }
        }
        if (img.complete && img.naturalWidth > 0 && typeof img.decode === 'function') {
          await img.decode().catch(() => {});
        }
      });
      await Promise.race([Promise.allSettled(decodeWork), pause(2500)]);
      // Let late IntersectionObserver footer reveals finish before returning to top.
      await pause(750);

      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      await pause(450);
      return step;
    },
    { maxSteps, stepDelayMs },
  );

  // Brief settle for any network fetches triggered on the final viewport.
  await page.waitForLoadState('networkidle', { timeout: 2500 }).catch(() => {});
  return { steps };
}
