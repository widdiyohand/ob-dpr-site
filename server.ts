import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import {
  buildRobotsTxt,
  buildSitemapXml,
  injectAbsoluteSeoUrls,
  resolveSiteOrigin,
} from './src/utils/seo.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Dedicated v1beta client for Nano Banana 3 Advanced Capabilities (svg_layering)
function getImageBetaClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      timeout: 300_000,
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Server-side Nano Banana 3 Layered SVG endpoint (v1beta, single-turn, no tools)
  app.post('/api/generate-layers', async (req, res) => {
    try {
      const rawPrompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
      if (rawPrompt.length < 3 || rawPrompt.length > 500) {
        return res.status(400).json({
          error: 'Masukkan deskripsi grafis antara 3 hingga 500 karakter.',
        });
      }

      const imageBetaAi = getImageBetaClient();
      if (!imageBetaAi) {
        return res.status(503).json({
          error:
            'Kunci API Gemini berbayar belum aktif. Gunakan template lapisan SVG bawaan atau tambahkan kunci API di panel Settings > Secrets.',
        });
      }

      const fullPrompt = [
        'Create a clean, modern minimalist corporate vector illustration with distinct, well-organized SVG <g> layers and editable <text> labels.',
        'Use a harmonious Mint Green (#3EB489), Deep Mint (#217D5B), Soft Mint (#AAF0D1), White (#FFFFFF), and Dark Charcoal (#26332E) visual palette.',
        `Subject request: ${rawPrompt}`,
      ].join(' ');

      const interaction = await imageBetaAi.interactions.create({
        model: 'gemini-nano-banana-3',
        input: fullPrompt,
        generation_config: {
          image_config: {
            task: 'svg_layering',
          },
          thinking_level: 'medium',
        },
        store: false,
      });

      let svgContent = '';
      let previewUrl = '';

      for (const step of interaction.steps ?? []) {
        if (step.type === 'model_output') {
          for (const block of step.content ?? []) {
            if (block.type === 'image' && block.data) {
              const mimeType = block.mime_type || '';
              if (mimeType === 'image/svg+xml') {
                svgContent = Buffer.from(block.data, 'base64').toString('utf-8');
              } else if (!previewUrl && mimeType.startsWith('image/')) {
                previewUrl = `data:${mimeType};base64,${block.data}`;
              }
            }
          }
        }
      }

      if (!svgContent) {
        return res.status(502).json({
          error: 'Model tidak mengembalikan blok image/svg+xml. Silakan coba deskripsi yang lebih spesifik.',
        });
      }

      return res.json({
        svg: svgContent,
        previewUrl: previewUrl || null,
      });
    } catch (error) {
      const status =
        typeof (error as { status?: number })?.status === 'number'
          ? (error as { status: number }).status
          : 500;
      const message =
        error instanceof Error
          ? error.message
          : 'Gagal menghasilkan lapisan SVG dari server.';

      if (status === 403 || status === 400 || message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')) {
        return res.status(status).json({
          error:
            'Kunci API tidak valid atau tidak memiliki izin untuk model Nano Banana 3. Periksa kunci API berbayar di panel Settings > Secrets.',
        });
      }
      if (status === 429 || message.includes('RESOURCE_EXHAUSTED')) {
        return res.status(429).json({
          error:
            'Kuota API tercapai atau model memerlukan kunci API berbayar. Periksa pengaturan billing di panel Settings > Secrets.',
        });
      }
      return res.status(status >= 400 && status < 600 ? status : 500).json({
        error: `Gagal menghasilkan lapisan SVG: ${message}`,
      });
    }
  });

  const getRequestOrigin = (req: express.Request) =>
    resolveSiteOrigin({
      appUrl: process.env.APP_URL,
      protocol: req.protocol,
      forwardedProto:
        typeof req.headers['x-forwarded-proto'] === 'string'
          ? req.headers['x-forwarded-proto']
          : undefined,
      host: req.get('host'),
    });

  app.get('/robots.txt', (req, res) => {
    res.type('text/plain').send(buildRobotsTxt(getRequestOrigin(req)));
  });

  app.get('/sitemap.xml', (req, res) => {
    res.type('application/xml').send(buildSitemapXml(getRequestOrigin(req)));
  });

  if (isProduction) {
    const distDir = path.resolve(__dirname, 'dist');
    const indexHtmlTemplate = fs.readFileSync(path.join(distDir, 'index.html'), 'utf-8');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (req, res) => {
      const origin = getRequestOrigin(req);
      res.type('text/html').send(injectAbsoluteSeoUrls(indexHtmlTemplate, origin));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`OB-DPR server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start OB-DPR server:', err);
  process.exit(1);
});
