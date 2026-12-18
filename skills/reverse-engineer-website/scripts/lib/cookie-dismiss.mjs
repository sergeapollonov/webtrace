const CONSENT_BUTTON_SELECTORS = [
  '#onetrust-accept-btn-handler',
  '#CybotCookiebotDialogBodyLevelButtonLevelOptinAllowAll',
  '#CybotCookiebotDialogBodyButtonAccept',
  '[data-testid="cookie-policy-dialog-accept-button"]',
  '[data-cookiefirst-action="accept"]',
  'button[id*="accept-cookie" i]',
  'button[id*="cookie-accept" i]',
  'button[class*="cookie-accept" i]',
  'button[aria-label*="accept cookies" i]',
  'button[aria-label*="accept all" i]',
  '.qc-cmp2-summary-buttons button[mode="primary"]',
  '.cc-btn.cc-allow',
  '.cc-btn.cc-dismiss',
];

const POPUP_CLOSE_SELECTORS = [
  '[role="dialog"] button[aria-label*="close" i]',
  '[aria-modal="true"] button[aria-label*="close" i]',
  '[role="dialog"] button[class*="close" i]',
];

/**
 * Safely dismisses common cookie consent banners without navigating away from the origin.
 * Falls back to hiding obstructing fixed CMP containers when no safe button matches.
 */
export async function dismissCookieBanners(page, { dismissPopups = false } = {}) {
  const clicked = await page.evaluate(
    ({ consentSelectors, popupSelectors, closePopups }) => {
      const safeClick = (selectors) => {
        for (const selector of selectors) {
          const el = document.querySelector(selector);
          if (!el) continue;
          const tag = el.tagName.toLowerCase();
          const role = el.getAttribute('role');
          if (tag !== 'button' && role !== 'button') continue;
          if (el.hasAttribute('href')) continue;
          const rect = el.getBoundingClientRect();
          if (rect.width < 10 || rect.height < 10) continue;
          el.click();
          return selector;
        }
        return null;
      };

      const matched = safeClick(consentSelectors);
      const popupMatched = closePopups ? safeClick(popupSelectors) : null;
      return { matched, popupMatched };
    },
    {
      consentSelectors: CONSENT_BUTTON_SELECTORS,
      popupSelectors: POPUP_CLOSE_SELECTORS,
      closePopups: dismissPopups,
    },
  );

  if (clicked.matched || clicked.popupMatched) {
    await page.waitForTimeout(350);
  }

  // Hide residual fixed cookie overlays that still obstruct the viewport.
  const hiddenCount = await page.evaluate(() => {
    const candidates = document.querySelectorAll(
      '#onetrust-banner-sdk, #CybotCookiebotDialog, .qc-cmp2-container, [id*="cookie-banner" i], [class*="cookie-banner" i], [id*="cookie-consent" i], [class*="cookie-consent" i]',
    );
    let hidden = 0;
    for (const el of candidates) {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      if (style.position === 'fixed' || style.position === 'sticky' || Number(style.zIndex) >= 999) {
        el.style.setProperty('display', 'none', 'important');
        hidden += 1;
      }
    }
    return hidden;
  });

  return { ...clicked, hiddenCount };
}
