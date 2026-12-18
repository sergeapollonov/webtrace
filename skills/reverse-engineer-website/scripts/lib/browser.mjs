import { chromium } from 'playwright-core';
import { fail, parseCdpUrl } from './common.mjs';

/**
 * Opens a Chromium session: attaches to an existing browser over CDP when --cdp-url
 * is given, or launches installed Chrome/Edge/Playwright Chromium headlessly.
 */
export async function openBrowser({ cdpUrl } = {}) {
  const normalizedCdp = parseCdpUrl(cdpUrl);
  if (normalizedCdp) {
    try {
      const browser = await chromium.connectOverCDP(normalizedCdp);
      return {
        browser,
        attached: true,
        // Never kill a user-owned browser when disconnecting from CDP.
        close: async () => {},
      };
    } catch (error) {
      return fail(`could not connect to browser via --cdp-url ${normalizedCdp}: ${error.message.split('\n')[0]}`);
    }
  }

  const attempts = [{ channel: 'chrome' }, { channel: 'msedge' }, {}];
  const errors = [];
  for (const options of attempts) {
    try {
      const browser = await chromium.launch({ headless: true, ...options });
      return {
        browser,
        attached: false,
        close: () => browser.close(),
      };
    } catch (error) {
      errors.push(`${options.channel ?? 'bundled chromium'}: ${error.message.split('\n')[0]}`);
    }
  }
  return fail(
    `no Chromium-based browser could be started.\n${errors.join('\n')}\nInstall one with: npx playwright-core@1.50.0 install chromium`,
  );
}

/** Backward-compatible wrapper returning a standalone headless browser instance. */
export async function launchBrowser() {
  const session = await openBrowser();
  return session.browser;
}
