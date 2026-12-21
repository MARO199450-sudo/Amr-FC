import { CardStats, CardTier, Position } from '../types/fifa';

export interface ExtractedCardDetails {
  name?: string;
  nationality?: string;
  club?: string;
  ovr: number;
  position: Position;
  tier: CardTier;
  stats: CardStats;
}

export class CardVisionError extends Error {
  code?: string;
  status?: number;

  constructor(message: string, code?: string, status?: number) {
    super(message);
    this.name = 'CardVisionError';
    this.code = code;
    this.status = status;
  }
}

const sessionExtractionCache = new Map<string, ExtractedCardDetails>();

async function normalizeImageForVision(imageSource: string): Promise<string> {
  const trimmed = imageSource.trim();
  const supportedMatch = trimmed.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
  if (supportedMatch && trimmed.length <= 4_500_000) {
    return trimmed;
  }

  if (typeof document === 'undefined') {
    return trimmed;
  }

  return new Promise((resolve) => {
    const img = new Image();
    if (!trimmed.startsWith('data:') && !trimmed.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      try {
        const maxDim = 720;
        const rawW = img.naturalWidth || img.width || 420;
        const rawH = img.naturalHeight || img.height || 580;
        const scale = Math.min(maxDim / rawW, maxDim / rawH, 1);
        const w = Math.max(1, Math.round(rawW * scale));
        const h = Math.max(1, Math.round(rawH * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(trimmed);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const pngOrJpeg = canvas.toDataURL('image/jpeg', 0.9);
        resolve(pngOrJpeg);
      } catch {
        resolve(trimmed);
      }
    };
    img.onerror = () => resolve(trimmed);
    img.src = trimmed;
  });
}

export async function extractCardDetailsFromImage(
  imageDataUrl: string
): Promise<ExtractedCardDetails> {
  const cached = sessionExtractionCache.get(imageDataUrl);
  if (cached) return cached;

  const preparedImageDataUrl = await normalizeImageForVision(imageDataUrl);

  const response = await fetch('/api/cards/extract-stats', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageDataUrl: preparedImageDataUrl }),
  });

  const rawText = await response.text();
  let data: (Partial<ExtractedCardDetails> & { error?: string; code?: string }) | null = null;
  if (rawText) {
    try {
      data = JSON.parse(rawText) as Partial<ExtractedCardDetails> & {
        error?: string;
        code?: string;
      };
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    throw new CardVisionError(
      data?.error || 'تعذر قراءة الطاقات من صورة الكارت.',
      data?.code || (response.status === 429 ? 'QUOTA_EXCEEDED' : undefined),
      response.status
    );
  }

  if (!data || !data.stats || typeof data.ovr !== 'number' || !data.position) {
    throw new CardVisionError('تعذر قراءة بيانات الكارت بشكل صحيح.', 'INVALID_RESPONSE', 502);
  }

  const result: ExtractedCardDetails = {
    name: data.name,
    nationality: data.nationality,
    club: data.club,
    ovr: data.ovr,
    position: data.position,
    tier: data.tier ?? 'gold',
    stats: data.stats,
  };
  sessionExtractionCache.set(imageDataUrl, result);
  return result;
}
