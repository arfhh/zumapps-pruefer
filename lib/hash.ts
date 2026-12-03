/** SHA-256 (WebCrypto), erste 16 Hexzeichen. */
export async function sha16(daten: Uint8Array): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', daten as unknown as BufferSource);
  return Array.from(new Uint8Array(buf))
    .slice(0, 8)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

const MIME: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', webp: 'image/webp',
};

/** Vorschaubild (max. 300 px) als Data-URI; nur im Browser, sonst leer. */
export async function vorschau(daten: Uint8Array, dateiname: string): Promise<string> {
  try {
    const endung = dateiname.split('.').pop()?.toLowerCase() ?? '';
    const mime = MIME[endung] ?? 'application/octet-stream';
    if (typeof createImageBitmap !== 'function' || typeof OffscreenCanvas === 'undefined') return '';
    const bmp = await createImageBitmap(new Blob([daten as unknown as BlobPart], { type: mime }));
    const faktor = Math.min(1, 300 / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * faktor));
    const h = Math.max(1, Math.round(bmp.height * faktor));
    const c = new OffscreenCanvas(w, h);
    const ctx = c.getContext('2d');
    if (!ctx) return '';
    ctx.drawImage(bmp, 0, 0, w, h);
    const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.7 });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return 'data:image/jpeg;base64,' + btoa(s);
  } catch {
    return '';
  }
}
