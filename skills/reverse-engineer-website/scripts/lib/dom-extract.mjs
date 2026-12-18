/**
 * Extracts clean Markdown copy, page metadata, structural section geometry (sections.json),
 * and full visual asset inventory (img/srcset, CSS background-image, inline SVG) from a live page.
 */
export async function extractPageEvidence(page, baseUrl) {
  return page.evaluate((originBase) => {
    const resolveAbs = (raw) => {
      if (!raw || raw.startsWith('data:') || raw.startsWith('blob:')) return null;
      try {
        const u = new URL(raw, originBase);
        return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
      } catch {
        return null;
      }
    };

    const isVisible = (el) => {
      if (!el || el.nodeType !== 1) return false;
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };

    const buildSelector = (el) => {
      if (el.id) return `#${CSS.escape(el.id)}`;
      const parts = [];
      let cur = el;
      while (cur && cur.nodeType === 1 && cur !== document.body && parts.length < 4) {
        let seg = cur.tagName.toLowerCase();
        const cls = typeof cur.className === 'string'
          ? cur.className.trim().split(/\s+/).filter((c) => c && !c.includes(':') && c.length < 32).slice(0, 2)
          : [];
        if (cls.length) seg += `.${cls.map((c) => CSS.escape(c)).join('.')}`;
        parts.unshift(seg);
        cur = cur.parentElement;
      }
      return parts.join(' > ') || el.tagName.toLowerCase();
    };

    // 1. Metadata
    const metaContent = (sel) => document.querySelector(sel)?.getAttribute('content')?.trim() || null;
    const metadata = {
      title: document.title?.trim() || null,
      description: metaContent('meta[name="description"]'),
      canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') || null,
      lang: document.documentElement.getAttribute('lang') || null,
      ogTitle: metaContent('meta[property="og:title"]'),
      ogDescription: metaContent('meta[property="og:description"]'),
      ogImage: resolveAbs(metaContent('meta[property="og:image"]')),
      themeColor: metaContent('meta[name="theme-color"]'),
      favicon: resolveAbs(document.querySelector('link[rel~="icon"]')?.getAttribute('href')),
    };

    // 2. Clean Markdown copy
    const mdLines = [];
    const seenText = new Set();
    const walkCopy = (node) => {
      if (!node || node.nodeType !== 1) return;
      const tag = node.tagName.toLowerCase();
      if (['script', 'style', 'noscript', 'template', 'svg', 'iframe'].includes(tag)) return;
      if (!isVisible(node)) return;

      if (/^h[1-6]$/.test(tag)) {
        const text = (node.innerText || '').trim().replace(/\s+/g, ' ');
        if (text) {
          mdLines.push('', `${'#'.repeat(Number(tag[1]))} ${text}`, '');
          seenText.add(text);
        }
        return;
      }
      if (tag === 'li') {
        const text = (node.innerText || '').trim().replace(/\s+/g, ' ');
        if (text && !seenText.has(text)) {
          mdLines.push(`- ${text}`);
          seenText.add(text);
        }
        return;
      }
      if (tag === 'p' || tag === 'blockquote') {
        const text = (node.innerText || '').trim().replace(/\s+/g, ' ');
        if (text && !seenText.has(text)) {
          mdLines.push(tag === 'blockquote' ? `> ${text}` : text, '');
          seenText.add(text);
        }
        return;
      }
      if (tag === 'button' || (tag === 'a' && node.children.length === 0)) {
        const text = (node.innerText || '').trim().replace(/\s+/g, ' ');
        if (text && !seenText.has(text)) {
          const href = tag === 'a' ? node.getAttribute('href') : null;
          mdLines.push(href ? `[${text}](${href})` : `[Button: ${text}]`);
          seenText.add(text);
        }
        return;
      }
      for (const child of node.children) walkCopy(child);
    };
    walkCopy(document.body);
    const markdown = mdLines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';

    // 3. Section geometry (landmarks + large visual blocks)
    const sectionCandidates = [];
    const seenEls = new Set();
    const addCandidate = (el) => {
      if (!el || seenEls.has(el) || !isVisible(el)) return;
      const rect = el.getBoundingClientRect();
      if (rect.height < 48 || rect.width < 200) return;
      seenEls.add(el);
      sectionCandidates.push(el);
    };

    for (const el of document.querySelectorAll('header, nav, main > section, main > article, main > div, section, footer')) {
      const rect = el.getBoundingClientRect();
      const tag = el.tagName.toLowerCase();
      if (tag === 'div' && rect.height < 120) continue;
      if (tag === 'nav' && el.closest('header')) continue;
      addCandidate(el);
    }
    if (sectionCandidates.length === 0 && document.body) {
      for (const child of document.body.children) addCandidate(child);
    }

    const sections = sectionCandidates
      .map((el) => {
        const rect = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        const headingEl = el.querySelector('h1, h2, h3');
        return {
          tag: el.tagName.toLowerCase(),
          role: el.getAttribute('role') || null,
          id: el.id || null,
          heading: headingEl ? headingEl.innerText.trim().replace(/\s+/g, ' ').slice(0, 120) : null,
          selector: buildSelector(el),
          rect: {
            x: Math.round(rect.left + window.scrollX),
            y: Math.round(rect.top + window.scrollY),
            width: Math.round(rect.width),
            height: Math.round(rect.height),
          },
          layout: {
            display: style.display,
            flexDirection: style.display.includes('flex') ? style.flexDirection : null,
            gridTemplateColumns: style.display.includes('grid') ? style.gridTemplateColumns : null,
            gap: style.gap && style.gap !== 'normal' ? style.gap : null,
            padding: style.padding,
            backgroundColor: style.backgroundColor,
          },
        };
      })
      .sort((a, b) => a.rect.y - b.rect.y)
      .slice(0, 60)
      .map((section, index) => ({ index: index + 1, ...section }));

    // 4. Visual assets: img/srcset, CSS background-image, inline SVG
    const pickBestSrcset = (srcset) => {
      if (!srcset) return null;
      let bestUrl = null;
      let bestScore = -1;
      for (const part of srcset.split(',')) {
        const tokens = part.trim().split(/\s+/);
        const url = tokens[0];
        if (!url) continue;
        const descriptor = tokens[1] || '1x';
        const score = descriptor.endsWith('w')
          ? parseFloat(descriptor)
          : descriptor.endsWith('x')
            ? parseFloat(descriptor) * 1000
            : 1;
        if (score > bestScore) {
          bestScore = score;
          bestUrl = url;
        }
      }
      return bestUrl;
    };

    const imageMap = new Map();
    const recordImage = (rawUrl, entry) => {
      const url = resolveAbs(rawUrl);
      if (!url || imageMap.has(url)) return;
      imageMap.set(url, { url, ...entry });
    };

    for (const img of document.querySelectorAll('img')) {
      const picture = img.closest('picture');
      let best = img.currentSrc || img.getAttribute('src');
      const imgSrcset = pickBestSrcset(img.getAttribute('srcset'));
      if (imgSrcset) best = imgSrcset;
      if (picture) {
        for (const source of picture.querySelectorAll('source[srcset]')) {
          const candidate = pickBestSrcset(source.getAttribute('srcset'));
          if (candidate) {
            best = candidate;
            break;
          }
        }
      }
      const rect = img.getBoundingClientRect();
      recordImage(best, {
        kind: 'img',
        alt: img.getAttribute('alt') || '',
        width: img.naturalWidth || Math.round(rect.width),
        height: img.naturalHeight || Math.round(rect.height),
      });
    }

    for (const el of document.querySelectorAll('*')) {
      if (!isVisible(el)) continue;
      const bg = getComputedStyle(el).backgroundImage;
      if (!bg || bg === 'none' || !bg.includes('url(')) continue;
      const matches = bg.matchAll(/url\((['"]?)(.*?)\1\)/g);
      const rect = el.getBoundingClientRect();
      for (const match of matches) {
        recordImage(match[2], {
          kind: 'background-image',
          alt: '',
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        });
      }
    }

    const svgSeen = new Set();
    const inlineSvgs = [];
    for (const svg of document.querySelectorAll('svg')) {
      if (!isVisible(svg)) continue;
      const rect = svg.getBoundingClientRect();
      if (rect.width < 16 || rect.height < 16) continue;
      const clone = svg.cloneNode(true);
      if (!clone.getAttribute('xmlns')) clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      if (!clone.getAttribute('viewBox') && rect.width > 0 && rect.height > 0) {
        clone.setAttribute('viewBox', `0 0 ${Math.round(rect.width)} ${Math.round(rect.height)}`);
      }
      const markup = clone.outerHTML.replace(/\s+/g, ' ').trim();
      if (markup.length > 120000) continue;
      const key = markup.slice(0, 500) + ':' + markup.length;
      if (svgSeen.has(key)) continue;
      svgSeen.add(key);
      inlineSvgs.push({
        kind: 'inline-svg',
        selector: buildSelector(svg),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        ariaLabel: svg.getAttribute('aria-label') || null,
        markup,
      });
      if (inlineSvgs.length >= 60) break;
    }

    return {
      markdown,
      metadata,
      sections,
      images: Array.from(imageMap.values()),
      inlineSvgs,
    };
  }, baseUrl);
}
