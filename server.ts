import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const VALID_POSITIONS = [
  'GK',
  'CB',
  'LB',
  'RB',
  'CDM',
  'CM',
  'CAM',
  'LM',
  'RM',
  'LW',
  'RW',
  'CF',
  'ST',
] as const;

type ValidPosition = (typeof VALID_POSITIONS)[number];

interface ExtractedCardResponse {
  name?: string;
  nationality?: string;
  club?: string;
  ovr: number;
  position: ValidPosition;
  tier: string;
  stats: {
    pac: number;
    sho: number;
    pas: number;
    dri: number;
    def: number;
    phy: number;
  };
}

const extractionCache = new Map<string, ExtractedCardResponse>();
const MAX_CACHE_ENTRIES = 250;

function isQuotaOrRateError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const anyErr = err as { status?: number; message?: string };
  if (anyErr.status === 429) return true;
  const msg = String(anyErr.message ?? '');
  return msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('quota');
}

function isApiKeyError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const anyErr = err as { status?: number; message?: string };
  if (anyErr.status === 400 || anyErr.status === 403) {
    const msg = String(anyErr.message ?? '');
    return msg.includes('API_KEY') || msg.includes('PERMISSION_DENIED');
  }
  return false;
}

function normalizePosition(rawPos: string): ValidPosition {
  const upper = rawPos.trim().toUpperCase();
  if ((VALID_POSITIONS as readonly string[]).includes(upper)) {
    return upper as ValidPosition;
  }
  const map: Record<string, ValidPosition> = {
    LWB: 'LB',
    RWB: 'RB',
    LF: 'LW',
    RF: 'RW',
    SW: 'CB',
  };
  return map[upper] ?? 'CM';
}

function clampStat(val: unknown, fallback = 75, min = 1, max = 99): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function isValidStatInt(val: unknown, min = 1, max = 99): boolean {
  const num = Number(val);
  return Number.isFinite(num) && num >= min && num <= max;
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('MISSING_GEMINI_API_KEY');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.post('/api/cards/extract-stats', async (req, res) => {
    try {
      const { imageDataUrl } = req.body as { imageDataUrl?: string };
      if (!imageDataUrl || typeof imageDataUrl !== 'string') {
        res.status(400).json({ error: 'صورة الكارت مطلوبة لقراءة الطاقات.' });
        return;
      }

      const match = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (!match) {
        res.status(400).json({ error: 'صيغة الصورة غير مدعومة.' });
        return;
      }

      const mimeType = match[1].toLowerCase();
      const base64Data = match[2];
      const supportedMimeTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
      if (!supportedMimeTypes.includes(mimeType)) {
        res.status(400).json({ error: 'صيغة الصورة غير مدعومة لقراءة الطاقات.' });
        return;
      }

      const cacheKey = crypto.createHash('sha256').update(base64Data).digest('hex');
      const cached = extractionCache.get(cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }

      const ai = getAiClient();

      const prompt = [
        'You are reading a FIFA / EA FC player card image.',
        'Extract the exact information printed directly on the card:',
        '1. readable: Set true if this image shows a FIFA/EA FC player card with readable overall rating and 6 stats digits; set false ONLY if it is a blank image or portrait without printed card stats.',
        '2. name: The player name printed on the card.',
        '3. nationality: The player nationality in Arabic identified from the national flag printed on the card (e.g. مصر, فرنسا, الأرجنتين, البرازيل, البرتغال, إسبانيا, إنجلترا, ألمانيا, المغرب, السعودية). Leave empty string if unclear.',
        '4. club: The football club name in Arabic identified from the club crest/badge/logo printed on the card (e.g. ريال مدريد, برشلونة, ليفربول, مانشستر سيتي, مانشستر يونايتد, أرسنال, تشيلسي, بايرن ميونخ, باريس سان جيرمان, إنتر ميلان, ميلان, يوفنتوس, الهلال, النصر, الاتحاد, الأهلي). If it is an Icon or Hero card without a club crest, return "أيقونة" or "هيرو" respectively. Leave empty string if unclear.',
        '5. ovr: The large overall rating number at the top-left of the card (40-99).',
        '6. position: The position code printed under the overall rating (e.g. ST, LW, RW, CAM, CM, CDM, LB, RB, CB, GK, LM, RM, CF, LWB, RWB).',
        '7. The 6 face stats printed at the bottom of the card:',
        '   - For outfield players: pac (PAC), sho (SHO), pas (PAS), dri (DRI), def (DEF), phy (PHY).',
        '   - For goalkeepers (GK): map DIV -> pac, HAN -> sho, KIC -> pas, REF -> dri, SPD -> def, POS -> phy.',
        '8. tier: Best matching card style from: gold, icon, silver, bronze, totw, toty, hero.',
        'Read the exact digits printed on the card image without guessing or modifying them.',
      ].join('\n');

      const responseSchema = {
        type: 'object',
        properties: {
          readable: { type: 'boolean' },
          name: { type: 'string' },
          nationality: { type: 'string' },
          club: { type: 'string' },
          ovr: { type: 'integer' },
          position: { type: 'string' },
          tier: { type: 'string' },
          pac: { type: 'integer' },
          sho: { type: 'integer' },
          pas: { type: 'integer' },
          dri: { type: 'integer' },
          def: { type: 'integer' },
          phy: { type: 'integer' },
        },
        required: ['readable', 'name', 'ovr', 'position', 'pac', 'sho', 'pas', 'dri', 'def', 'phy'],
      };

      const callModel = (model: string, thinkingLevel: 'low' | 'minimal' = 'low') =>
        ai.interactions.create({
          model,
          input: [
            {
              type: 'image',
              mime_type: mimeType === 'image/jpg' ? 'image/jpeg' : mimeType,
              data: base64Data,
            },
            {
              type: 'text',
              text: prompt,
            },
          ],
          generation_config: {
            thinking_level: thinkingLevel,
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: responseSchema,
          },
          store: false,
        });

      let interaction;
      try {
        interaction = await callModel('gemini-3.5-flash-lite', 'low');
      } catch (primaryErr: unknown) {
        if (isQuotaOrRateError(primaryErr)) {
          await new Promise((r) => setTimeout(r, 900));
          interaction = await callModel('gemini-4-hydrogen', 'low');
        } else {
          throw primaryErr;
        }
      }

      const rawText = (interaction.output_text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'لم يتمكن النموذج من قراءة بيانات الكارت من الصورة.' });
        return;
      }

      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      const hasAnyReadableStats =
        isValidStatInt(parsed.ovr, 40, 99) &&
        isValidStatInt(parsed.pac, 1, 99) &&
        isValidStatInt(parsed.sho, 1, 99) &&
        isValidStatInt(parsed.pas, 1, 99) &&
        isValidStatInt(parsed.dri, 1, 99) &&
        isValidStatInt(parsed.def, 1, 99) &&
        isValidStatInt(parsed.phy, 1, 99);

      if (parsed.readable === false || !hasAnyReadableStats) {
        res.status(422).json({
          code: 'UNREADABLE_CARD_STATS',
          error: 'تعذر قراءة أرقام الطاقات من هذه الصورة. تأكد أنها صورة كارت فيفا واضحة.',
        });
        return;
      }

      const validTiers = ['gold', 'icon', 'silver', 'bronze', 'totw', 'toty', 'hero'];
      const rawTier = String(parsed.tier ?? 'gold').toLowerCase();
      const tier = validTiers.includes(rawTier) ? rawTier : 'gold';

      const result: ExtractedCardResponse = {
        name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : undefined,
        nationality:
          typeof parsed.nationality === 'string' && parsed.nationality.trim()
            ? parsed.nationality.trim()
            : undefined,
        club:
          typeof parsed.club === 'string' && parsed.club.trim()
            ? parsed.club.trim()
            : undefined,
        ovr: clampStat(parsed.ovr, 85, 40, 99),
        position: normalizePosition(String(parsed.position ?? 'CM')),
        tier,
        stats: {
          pac: clampStat(parsed.pac, 75, 1, 99),
          sho: clampStat(parsed.sho, 75, 1, 99),
          pas: clampStat(parsed.pas, 75, 1, 99),
          dri: clampStat(parsed.dri, 75, 1, 99),
          def: clampStat(parsed.def, 75, 1, 99),
          phy: clampStat(parsed.phy, 75, 1, 99),
        },
      };

      if (extractionCache.size >= MAX_CACHE_ENTRIES) {
        const firstKey = extractionCache.keys().next().value;
        if (firstKey) extractionCache.delete(firstKey);
      }
      extractionCache.set(cacheKey, result);

      res.json(result);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      if (message === 'MISSING_GEMINI_API_KEY') {
        res.status(500).json({
          code: 'MISSING_KEY',
          error: 'مفتاح Gemini API غير مضبوط في إعدادات الخادم (Settings > Secrets).',
        });
        return;
      }
      if (isQuotaOrRateError(err)) {
        console.warn('Card stats extraction quota reached (429).');
        res.status(429).json({
          code: 'QUOTA_EXCEEDED',
          error:
            'تم بلوغ الحد اليومي المجاني لقراءة الكروت عبر الذكاء الاصطناعي. يمكنك تعديل الطاقات يدوياً أو تفعيل مفتاح مدفوع في Settings > Secrets لزيادة الحد.',
        });
        return;
      }
      if (isApiKeyError(err)) {
        console.warn('Card stats extraction API key/permission error.');
        res.status(403).json({
          code: 'API_KEY_INVALID',
          error: 'يرجى التحقق من صلاحية مفتاح Gemini API في Settings > Secrets.',
        });
        return;
      }
      console.warn('Card stats extraction failed:', message);
      res.status(500).json({
        code: 'EXTRACTION_FAILED',
        error: 'تعذر قراءة الطاقات من صورة الكارت حالياً. تأكد من وضوح الصورة أو أدخلها يدوياً.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
      plugins: [
        {
          name: 'disable-vite-client-ws',
          enforce: 'post',
          transform(code, id) {
            if (
              id.endsWith('/vite/dist/client/client.mjs') ||
              id.endsWith('\\vite\\dist\\client\\client.mjs') ||
              id === '/@vite/client'
            ) {
              return {
                code: code.replace(
                  'transport.connect(createHMRHandler(handleMessage));',
                  'transport.connect = async () => {}; transport.disconnect = async () => {}; transport.send = async () => {}; transport.invoke = async () => ({});'
                ),
                map: null,
              };
            }
          },
        },
      ],
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Amr FC server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
