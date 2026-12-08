export const ALLOWED_LOGO_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
] as const;

export type AllowedLogoMimeType = (typeof ALLOWED_LOGO_MIME_TYPES)[number];

export const MAX_RAW_LOGO_BYTES = 5 * 1024 * 1024; // 5 MB raw upload cap
export const MAX_LOGO_DIMENSION = 360;
export const MAX_LOGO_DATA_URL_LENGTH = 220_000;

export function validateLogoFileMeta(params: {
  name: string;
  type: string;
  size: number;
}): { ok: true } | { ok: false; error: string } {
  const ext = params.name.split('.').pop()?.toLowerCase() ?? '';
  const validExt = ['png', 'jpg', 'jpeg', 'webp'].includes(ext);
  const validMime = ALLOWED_LOGO_MIME_TYPES.includes(params.type as AllowedLogoMimeType);

  if (!validMime && !validExt) {
    return {
      ok: false,
      error: 'Unsupported image format. Please upload a PNG, JPG, JPEG, or WebP logo file.',
    };
  }
  if (params.size <= 0) {
    return { ok: false, error: 'Selected image file is empty.' };
  }
  if (params.size > MAX_RAW_LOGO_BYTES) {
    return {
      ok: false,
      error: 'Logo file is too large (max 5 MB). Please choose a smaller image.',
    };
  }
  return { ok: true };
}

export function detectImageMagicBytes(bytes: Uint8Array): AllowedLogoMimeType | null {
  if (bytes.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }

  return null;
}

export interface ProcessedLogoResult {
  ok: true;
  dataUrl: string;
  mimeType: AllowedLogoMimeType;
  width: number;
  height: number;
}

export async function processLogoImageFile(
  file: File
): Promise<ProcessedLogoResult | { ok: false; error: string }> {
  const metaCheck = validateLogoFileMeta({
    name: file.name,
    type: file.type,
    size: file.size,
  });
  if (!metaCheck.ok) {
    return metaCheck;
  }

  const buffer = await file.arrayBuffer();
  const detectedMime = detectImageMagicBytes(new Uint8Array(buffer.slice(0, 16)));
  if (!detectedMime) {
    return {
      ok: false,
      error: 'File contents do not match a valid PNG, JPEG, or WebP image.',
    };
  }

  const objectUrl = URL.createObjectURL(new Blob([buffer], { type: detectedMime }));
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Unable to decode image file.'));
      image.src = objectUrl;
    });

    const naturalW = Math.max(1, img.naturalWidth || img.width);
    const naturalH = Math.max(1, img.naturalHeight || img.height);
    const scale = Math.min(1, MAX_LOGO_DIMENSION / Math.max(naturalW, naturalH));
    let targetW = Math.max(1, Math.round(naturalW * scale));
    let targetH = Math.max(1, Math.round(naturalH * scale));

    // Preserve transparent PNGs as image/png (and WebP as PNG/WebP); JPEG stays JPEG
    const preferredMime: AllowedLogoMimeType =
      detectedMime === 'image/jpeg' ? 'image/jpeg' : 'image/png';

    const renderToDataUrl = (w: number, h: number, mime: AllowedLogoMimeType, quality: number) => {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Browser canvas is unavailable for image processing.');
      }
      ctx.clearRect(0, 0, w, h);
      if (mime === 'image/jpeg') {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, w, h);
      return canvas.toDataURL(mime, quality);
    };

    let outputMime: AllowedLogoMimeType = preferredMime;
    let dataUrl = renderToDataUrl(targetW, targetH, outputMime, 0.9);

    // If transparent PNG exceeds storage limit at full size, step down dimensions smoothly
    let attempts = 0;
    while (dataUrl.length > MAX_LOGO_DATA_URL_LENGTH && attempts < 4) {
      attempts += 1;
      targetW = Math.max(64, Math.round(targetW * 0.78));
      targetH = Math.max(64, Math.round(targetH * 0.78));
      if (outputMime === 'image/png' && attempts >= 3) {
        // Fallback to lossy WebP (still supports alpha transparency!) if PNG stays oversized
        outputMime = 'image/webp';
      }
      dataUrl = renderToDataUrl(targetW, targetH, outputMime, 0.84);
    }

    if (dataUrl.length > MAX_LOGO_DATA_URL_LENGTH) {
      return {
        ok: false,
        error: 'Processed logo still exceeds cloud storage limit (220 KB). Please use a simpler graphic.',
      };
    }

    return {
      ok: true,
      dataUrl,
      mimeType: outputMime,
      width: targetW,
      height: targetH,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to process company logo.',
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
