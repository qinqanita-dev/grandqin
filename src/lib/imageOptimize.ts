import type { MediaCategory } from '../types';

function getMaxDimensionForCategory(category: MediaCategory): number {
  switch (category) {
    case 'bgImage':
      return 1600;
    case 'avatar':
    case 'brandLogo':
      return 800;
    case 'linkThumb':
    case 'socialIcon':
      return 512;
    default:
      return 1280;
  }
}

export function fileToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Gagal membaca file media.'));
      }
    };
    reader.onerror = () => reject(new Error('Gagal membaca file media.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('File gambar tidak dapat dibaca.'));
    img.src = src;
  });
}

export async function optimizeImageToDataUrl(
  file: File,
  category: MediaCategory,
  maxChars = 680_000
): Promise<{ dataUrl: string; contentType: string; approxBytes: number }> {
  const originalDataUrl = await fileToDataUrl(file);
  if (originalDataUrl.length <= maxChars && file.size <= 450_000) {
    return {
      dataUrl: originalDataUrl,
      contentType: file.type || 'image/jpeg',
      approxBytes: file.size,
    };
  }

  let objectUrl = '';
  try {
    objectUrl = URL.createObjectURL(file);
    const img = await loadImageElement(objectUrl);
    const maxDim = getMaxDimensionForCategory(category);

    let width = img.naturalWidth || img.width || maxDim;
    let height = img.naturalHeight || img.height || maxDim;
    if (width > maxDim || height > maxDim) {
      const ratio = Math.min(maxDim / width, maxDim / height);
      width = Math.max(1, Math.round(width * ratio));
      height = Math.max(1, Math.round(height * ratio));
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        dataUrl: originalDataUrl,
        contentType: file.type || 'image/jpeg',
        approxBytes: file.size,
      };
    }

    ctx.drawImage(img, 0, 0, width, height);

    const isPng = file.type === 'image/png';
    if (isPng) {
      const pngDataUrl = canvas.toDataURL('image/png');
      if (pngDataUrl.length <= maxChars) {
        return {
          dataUrl: pngDataUrl,
          contentType: 'image/png',
          approxBytes: Math.round((pngDataUrl.length * 3) / 4),
        };
      }
      // WebP preserves transparency at much smaller size than PNG
      for (const quality of [0.88, 0.78, 0.65, 0.5]) {
        const webpUrl = canvas.toDataURL('image/webp', quality);
        if (webpUrl.startsWith('data:image/webp') && webpUrl.length <= maxChars) {
          return {
            dataUrl: webpUrl,
            contentType: 'image/webp',
            approxBytes: Math.round((webpUrl.length * 3) / 4),
          };
        }
      }
    }

    const preferredMime =
      file.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
    for (const quality of [0.86, 0.76, 0.66, 0.55]) {
      const candidate = canvas.toDataURL(preferredMime, quality);
      if (candidate.length <= maxChars) {
        return {
          dataUrl: candidate,
          contentType: preferredMime,
          approxBytes: Math.round((candidate.length * 3) / 4),
        };
      }
    }

    // Final downscale fallback if image had extreme detail
    canvas.width = Math.max(1, Math.round(width * 0.65));
    canvas.height = Math.max(1, Math.round(height * 0.65));
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const fallbackUrl = canvas.toDataURL('image/jpeg', 0.72);
    return {
      dataUrl: fallbackUrl,
      contentType: 'image/jpeg',
      approxBytes: Math.round((fallbackUrl.length * 3) / 4),
    };
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

export function splitDataUrlPayload(
  dataUrl: string,
  chunkLength = 500_000
): string[] {
  const commaIdx = dataUrl.indexOf(',');
  const base64Body = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const chunks: string[] = [];
  for (let i = 0; i < base64Body.length; i += chunkLength) {
    chunks.push(base64Body.slice(i, i + chunkLength));
  }
  return chunks;
}

export function dataUrlToBlobUrl(dataUrl: string): string {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx < 0) return dataUrl;
    const header = dataUrl.slice(0, commaIdx);
    const mimeMatch = header.match(/^data:([^;]+);base64$/i);
    const contentType = mimeMatch?.[1] || 'application/octet-stream';
    const base64 = dataUrl.slice(commaIdx + 1);
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: contentType });
    return URL.createObjectURL(blob);
  } catch {
    return dataUrl;
  }
}
