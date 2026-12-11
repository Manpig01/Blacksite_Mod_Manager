const ALLOWED_IMAGE_DOMAINS = [
  'sp-mod.com',
  'sp-tarkov.com',
  'github.com',
  'githubusercontent.com',
  'cloudflarestorage.com',
];

function isPrivateOrLoopbackHost(hostname) {
  if (!hostname) return true;
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h === '::1' || h === '0.0.0.0' || h.endsWith('.local')) {
    return true;
  }
  // IPv4 private / loopback / link-local / metadata ranges
  const ipv4Match = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }
  // IPv6 unique local (fc00::/7) and link-local (fe80::/10)
  if (/^(fc|fd|fe[89ab])/i.test(h)) {
    return true;
  }
  return false;
}

function isAllowedImageUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || isPrivateOrLoopbackHost(host)) return false;
    return ALLOWED_IMAGE_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`));
  } catch (_) {
    return false;
  }
}

function isSpModHost(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return host === 'sp-mod.com' || host.endsWith('.sp-mod.com');
  } catch (_) {
    return false;
  }
}

module.exports = {
  ALLOWED_IMAGE_DOMAINS,
  isPrivateOrLoopbackHost,
  isAllowedImageUrl,
  isSpModHost,
};
