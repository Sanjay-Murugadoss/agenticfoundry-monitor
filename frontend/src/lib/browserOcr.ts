export function isImageFile(file: File): boolean {
  const name = (file.name || '').toLowerCase();
  return (
    file.type.startsWith('image/') ||
    /\.(png|jpe?g|webp|bmp|tiff?)$/.test(name)
  );
}

export async function runBrowserOcr(
  file: File,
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
    text: text || `[Browser OCR processed ${file.name} (${file.size} bytes), no clear text detected]`,
    confidence: Number(confidence.toFixed(3)),
    engine: 'browser-tesseract-js',
  };
}
