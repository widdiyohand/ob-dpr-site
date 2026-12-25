import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRobotsTxt,
  buildSitemapXml,
  escapeXml,
  injectAbsoluteSeoUrls,
  resolveSiteOrigin,
} from './seo';

test('resolveSiteOrigin prefers valid APP_URL and rejects malformed host headers', () => {
  assert.equal(
    resolveSiteOrigin({
      appUrl: 'https://ob-dpr.example.com/some/path?x=1',
      host: 'evil.example.com',
    }),
    'https://ob-dpr.example.com',
  );

  assert.equal(
    resolveSiteOrigin({
      forwardedProto: 'https, http',
      host: 'ais-pre-demo.run.app',
    }),
    'https://ais-pre-demo.run.app',
  );

  assert.equal(
    resolveSiteOrigin({
      protocol: 'http',
      host: 'localhost:3000',
    }),
    'http://localhost:3000',
  );

  assert.equal(
    resolveSiteOrigin({
      host: 'bad-host"><script>alert(1)</script>',
    }),
    '',
  );
});

test('buildRobotsTxt and buildSitemapXml output valid crawlable metadata', () => {
  const robots = buildRobotsTxt('https://ob-dpr.example.com');
  assert.ok(robots.includes('User-agent: *'));
  assert.ok(robots.includes('Allow: /'));
  assert.ok(robots.includes('Sitemap: https://ob-dpr.example.com/sitemap.xml'));

  const sitemap = buildSitemapXml('https://ob-dpr.example.com', '2026-12-25');
  assert.ok(sitemap.includes('<loc>https://ob-dpr.example.com/</loc>'));
  assert.ok(sitemap.includes('<lastmod>2026-12-25</lastmod>'));
  assert.equal(escapeXml('<a&"b">'), '&lt;a&amp;&quot;b&quot;&gt;');
});

test('injectAbsoluteSeoUrls rewrites canonical, OpenGraph, Twitter, and JSON-LD URLs safely', () => {
  const sampleHtml = [
    '<head>',
    '<meta property="og:url" content="/" />',
    '<meta property="og:image" content="/assets/aistudio/pinggiran_rel_d02f55c5.jpg" />',
    '<meta name="twitter:image" content="/assets/aistudio/pinggiran_rel_d02f55c5.jpg" />',
    '{"url": "/", "logo": "/assets/aistudio/logo_OB-DPR_879c93a1.jpeg"}',
    '</head>',
  ].join('\n');

  const out = injectAbsoluteSeoUrls(sampleHtml, 'https://ob-dpr.example.com');
  assert.ok(out.includes('<link rel="canonical" id="canonicalLink" href="https://ob-dpr.example.com/" />'));
  assert.ok(out.includes('property="og:url" content="https://ob-dpr.example.com/"'));
  assert.ok(out.includes('property="og:image" content="https://ob-dpr.example.com/assets/aistudio/pinggiran_rel_d02f55c5.jpg"'));
  assert.ok(out.includes('name="twitter:image" content="https://ob-dpr.example.com/assets/aistudio/pinggiran_rel_d02f55c5.jpg"'));
  assert.ok(out.includes('"url": "https://ob-dpr.example.com/"'));
  assert.ok(out.includes('"logo": "https://ob-dpr.example.com/assets/aistudio/logo_OB-DPR_879c93a1.jpeg"'));
});
