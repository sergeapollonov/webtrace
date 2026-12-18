export const DEFAULT_VIEWPORTS = {
  desktop: '1440x900',
  tablet: '834x1112',
  mobile: '390x844',
};

export function fail(message, code = 1) {
  console.error(`error: ${message}`);
  process.exit(code);
}

export function parseSize(value, label) {
  const match = /^(\d{2,5})x(\d{2,5})$/.exec(String(value).trim());
  if (!match) fail(`${label} must look like 1440x900, got "${value}"`);
  return { width: Number(match[1]), height: Number(match[2]) };
}

/** Turns "desktop,mobile" plus per-name size overrides into [{ name, width, height }]. */
export function resolveViewports(list, overrides = {}) {
  const names = String(list)
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean);
  if (names.length === 0) fail('--viewports needs at least one of: desktop, tablet, mobile');
  return names.map((name) => {
    if (!(name in DEFAULT_VIEWPORTS)) {
      fail(`unknown viewport "${name}". Use desktop, tablet, or mobile.`);
    }
    return { name, ...parseSize(overrides[name] ?? DEFAULT_VIEWPORTS[name], `--${name}`) };
  });
}

export function parseHttpUrl(value, label = 'URL') {
  let url;
  try {
    url = new URL(value);
  } catch {
    fail(`${label} is not a valid URL: "${value}". Include the scheme, for example https://example.com`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    fail(`${label} must start with http:// or https://`);
  }
  return url;
}

export function parseCdpUrl(value) {
  if (!value) return null;
  let url;
  try {
    url = new URL(value);
  } catch {
    fail(`--cdp-url is not a valid URL: "${value}"`);
  }
  if (!['ws:', 'wss:', 'http:', 'https:'].includes(url.protocol)) {
    fail('--cdp-url must start with ws://, wss://, http://, or https://');
  }
  return url.href;
}

/**
 * Reads the optional Context.dev key strictly from the process environment (never reads files or prints it).
 */
export function loadApiKey() {
  const fromEnv = process.env.CONTEXT_DEV_API_KEY?.trim();
  if (fromEnv) return { key: fromEnv, source: 'CONTEXT_DEV_API_KEY environment variable' };
  return null;
}

export function pngSize(buffer) {
  const signature = '89504e470d0a1a0a';
  if (buffer.length < 24 || buffer.subarray(0, 8).toString('hex') !== signature) return null;
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
