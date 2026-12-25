const DEFAULT_OG_IMAGE_PATH = '/assets/aistudio/pinggiran_rel_d02f55c5.jpg';
const DEFAULT_LOGO_PATH = '/assets/aistudio/logo_OB-DPR_879c93a1.jpeg';

const SAFE_HOST_PATTERN = /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/;

export function escapeXml(value: string): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function resolveSiteOrigin(options: {
  appUrl?: string;
  protocol?: string;
  forwardedProto?: string;
  host?: string;
}): string {
  const rawAppUrl = typeof options.appUrl === 'string' ? options.appUrl.trim() : '';
  if (rawAppUrl) {
    try {
      const parsed = new URL(rawAppUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // Fall through to validated request host
    }
  }

  const candidateProto = (options.forwardedProto || options.protocol || 'https')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const safeProto = candidateProto === 'http' ? 'http' : 'https';

  const rawHost = (options.host || '').split(',')[0].trim();
  if (rawHost && SAFE_HOST_PATTERN.test(rawHost) && !rawHost.includes('..')) {
    return `${safeProto}://${rawHost}`;
  }

  return '';
}

export function buildRobotsTxt(siteOrigin: string): string {
  const lines = ['User-agent: *', 'Allow: /'];
  if (siteOrigin) {
    lines.push('', `Sitemap: ${siteOrigin}/sitemap.xml`);
  }
  return `${lines.join('\n')}\n`;
}

export function buildSitemapXml(
  siteOrigin: string,
  lastModifiedIso: string = new Date().toISOString().slice(0, 10),
): string {
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(lastModifiedIso)
    ? lastModifiedIso
    : new Date().toISOString().slice(0, 10);
  const homeUrl = escapeXml(siteOrigin ? `${siteOrigin}/` : '/');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    '  <url>',
    `    <loc>${homeUrl}</loc>`,
    `    <lastmod>${safeDate}</lastmod>`,
    '    <changefreq>daily</changefreq>',
    '    <priority>1.0</priority>',
    '  </url>',
    '</urlset>',
    '',
  ].join('\n');
}

export function injectAbsoluteSeoUrls(html: string, siteOrigin: string): string {
  if (!siteOrigin) {
    return html;
  }

  const safeOrigin = escapeXml(siteOrigin);
  const homeUrl = `${safeOrigin}/`;
  const ogImageUrl = `${safeOrigin}${DEFAULT_OG_IMAGE_PATH}`;
  const logoUrl = `${safeOrigin}${DEFAULT_LOGO_PATH}`;

  const hasCanonical = /<link\s+rel="canonical"[^>]*>/i.test(html);
  const withCanonical = hasCanonical
    ? html.replace(
        /(<link\s+rel="canonical"[^>]*\shref=")[^"]*(")/i,
        `$1${homeUrl}$2`,
      )
    : html.replace(
        '</head>',
        `    <link rel="canonical" id="canonicalLink" href="${homeUrl}" />\n  </head>`,
      );

  return withCanonical
    .replace(
      /(<meta\s+property="og:url"\s+content=")[^"]*(")/i,
      `$1${homeUrl}$2`,
    )
    .replace(
      /(<meta\s+property="og:image"\s+content=")[^"]*(")/i,
      `$1${ogImageUrl}$2`,
    )
    .replace(
      /(<meta\s+name="twitter:image"\s+content=")[^"]*(")/i,
      `$1${ogImageUrl}$2`,
    )
    .replace(
      /("logo"\s*:\s*")\/assets\/aistudio\/logo_OB-DPR_879c93a1\.jpeg(")/,
      `$1${logoUrl}$2`,
    )
    .replace(
      /("url"\s*:\s*")\/(")/g,
      `$1${homeUrl}$2`,
    );
}
