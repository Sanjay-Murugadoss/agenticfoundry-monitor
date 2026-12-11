export const MAX_PART_BYTES = 50 * 1024 * 1024; // 50 MB per RAM-safe part

export interface FilePartSlice {
  partIndex: number;
  totalParts: number;
  blob: Blob;
  filename: string;
  size: number;
}

/**
 * Zero-copy file splitter: slices files > 50 MB into 50 MB Blob parts
 * without loading the full file into browser memory.
 */
export function splitFileInto50MbParts(file: File, partBytes = MAX_PART_BYTES): FilePartSlice[] {
  if (file.size <= partBytes) {
    return [
      {
        partIndex: 1,
        totalParts: 1,
        blob: file,
        filename: file.name,
        size: file.size,
      },
    ];
  }
  const totalParts = Math.ceil(file.size / partBytes);
  const dot = file.name.lastIndexOf('.');
  const base = dot > 0 ? file.name.slice(0, dot) : file.name;
  const ext = dot > 0 ? file.name.slice(dot) : '';
  const parts: FilePartSlice[] = [];
  for (let i = 0; i < totalParts; i++) {
    const start = i * partBytes;
    const end = Math.min(file.size, start + partBytes);
    const blob = file.slice(start, end, file.type || 'application/octet-stream');
    parts.push({
      partIndex: i + 1,
      totalParts,
      blob,
      filename: `${base}_part${i + 1}of${totalParts}${ext}`,
      size: end - start,
    });
  }
  return parts;
}

export function isImageFile(file: File): boolean {
  const name = (file.name || '').toLowerCase();
  return (
    file.type.startsWith('image/') ||
    /\.(png|jpe?g|webp|bmp|tiff?)$/.test(name)
  );
}

export async function runBrowserOcr(
  file: File | Blob,
  filename: string,
  onProgress?: (pct: number, status: string) => void
): Promise<{ text: string; confidence: number; engine: string }> {
  const Tesseract = await import('tesseract.js');
  const res = await Tesseract.recognize(file, 'eng', {
    logger: (m: any) => {
      if (onProgress && typeof m?.progress === 'number') {
        onProgress(Math.round(m.progress * 100), m.status || 'Recognizing text in browser…');
      }
    },
  });

  const text = (res?.data?.text || '').trim();
  const rawConf = Number(res?.data?.confidence ?? 75);
  const confidence = Math.max(0.1, Math.min(0.99, rawConf / 100));

  return {
    text: text || `[Browser OCR processed ${filename} (${file.size} bytes), no clear text detected]`,
    confidence: Number(confidence.toFixed(3)),
    engine: 'browser-tesseract-js',
  };
}
