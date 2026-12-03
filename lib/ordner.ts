/**
 * Projektordner (mit Unterordnern Import, Output, Backup) über die File System Access API.
 * Der Ordner wird einmal in den Einstellungen gewählt; der Zugriffsschlüssel (Handle) liegt in IndexedDB,
 * weil chrome.storage keine Handles speichern kann. Geschrieben wird ab 0.14.0 im unsichtbaren Offscreen-Dokument;
 * nur wenn Chrome nach einem Neustart neu fragt, öffnet sich der Hilfs-Tab (dort „Bei jedem Besuch zulassen“ wählen).
 */
import { unzipSync } from 'fflate';

type Recht = 'granted' | 'denied' | 'prompt';
interface DirHandle extends FileSystemDirectoryHandle {
  queryPermission(o: { mode: 'readwrite' }): Promise<Recht>;
  requestPermission(o: { mode: 'readwrite' }): Promise<Recht>;
  values(): AsyncIterable<FileSystemHandle>;
}

const DB = 'zumapps-pruefer';
const STORE = 'ordner';
const KEY = 'projekt';

function db(): Promise<IDBDatabase> {
  return new Promise((ok, fehler) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fehler(r.error);
  });
}
async function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((ok, fehler) => {
    const r = f(d.transaction(STORE, mode).objectStore(STORE));
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fehler(r.error);
  });
}

export const ordnerUnterstuetzt = () => typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';
/** Im eingebetteten Fenster auf apps.zum.de (iframe) sperrt Chrome Ordnerauswahl und Ordnerzugriff; nur im eigenen Panel-Tab möglich. */
export const imEigenenTab = () => { try { return window.top === window; } catch { return false; } };

export async function ladeProjektordner(): Promise<DirHandle | null> {
  try { return ((await tx('readonly', (s) => s.get(KEY))) as DirHandle | undefined) ?? null; } catch { return null; }
}
export async function vergissProjektordner(): Promise<void> {
  await tx('readwrite', (s) => s.delete(KEY));
}

/** Ordner wählen (braucht einen Klick). Muss einen Unterordner „Import“ haben. */
export async function waehleProjektordner(): Promise<{ ok: true; name: string } | { ok: false; text: string }> {
  const pick = (window as unknown as { showDirectoryPicker: (o: object) => Promise<DirHandle> }).showDirectoryPicker;
  let h: DirHandle;
  try { h = await pick({ id: 'zumapps-projekt', mode: 'readwrite' }); } catch (e) {
    const n = (e as Error).name;
    if (n === 'AbortError') return { ok: false, text: 'Keine Auswahl (Dialog abgebrochen).' };
    return { ok: false, text: `Ordnerauswahl nicht möglich: ${n}: ${(e as Error).message}` };
  }
  try { await h.getDirectoryHandle('Import'); } catch {
    return { ok: false, text: `Im Ordner „${h.name}“ gibt es keinen Unterordner „Import“. Bitte den Projektordner wählen, der Import, Output und Backup enthält.` };
  }
  await tx('readwrite', (s) => s.put(h, KEY));
  return { ok: true, name: h.name };
}

/** Schreibrecht sicherstellen; `fragen` nur aus einem Klick heraus (Chrome verlangt eine Nutzeraktion). */
export async function hatRecht(h: DirHandle, fragen: boolean): Promise<boolean> {
  if ((await h.queryPermission({ mode: 'readwrite' })) === 'granted') return true;
  if (!fragen) return false;
  try { return (await h.requestPermission({ mode: 'readwrite' })) === 'granted'; } catch { return false; }
}

async function schreibe(dir: FileSystemDirectoryHandle, pfad: string, daten: Uint8Array): Promise<void> {
  const teile = pfad.split('/').filter(Boolean);
  const name = teile.pop()!;
  let d = dir;
  for (const t of teile) d = await d.getDirectoryHandle(t, { create: true });
  const w = await (await d.getFileHandle(name, { create: true })).createWritable();
  await w.write(daten as unknown as BlobPart);
  await w.close();
}

/** Anzahl der Einträge in Import (zur Warnung vor einem nicht aufgeräumten Ordner). */
export async function importEintraege(h: DirHandle): Promise<number> {
  const imp = (await h.getDirectoryHandle('Import')) as DirHandle;
  let n = 0;
  for await (const e of imp.values()) if (e.name !== '.DS_Store') n++;
  return n;
}

/** Paket-ZIP in Import ablegen und daneben entpacken. Gibt die Zahl der entpackten Dateien zurück. */
export async function legePaketAb(h: DirHandle, dateiname: string, zip: Uint8Array): Promise<number> {
  const imp = await h.getDirectoryHandle('Import');
  await schreibe(imp, dateiname, zip);
  const inhalt = unzipSync(zip);
  let n = 0;
  for (const [pfad, daten] of Object.entries(inhalt)) {
    if (pfad.endsWith('/') || pfad.includes('..')) continue;
    await schreibe(imp, pfad, daten);
    n++;
  }
  return n;
}

/** Ergebnis einer Ablage: ok mit Ordnername, oder Grund ('kein-ordner' | 'recht' | 'voll' | 'fehler'). */
export type AblageErgebnis = { ok: true; text: string } | { ok: false; grund: 'kein-ordner' | 'recht' | 'voll' | 'fehler'; text: string; n?: number };

/** Gemeinsamer Ablauf für Offscreen-Dokument und Hilfs-Tab. `fragen` nur aus einem Klick heraus. */
export async function legeAbWennErlaubt(dateiname: string, zip: Uint8Array, trotzVoll: boolean, fragen: boolean): Promise<AblageErgebnis> {
  const h = await ladeProjektordner();
  if (!h) return { ok: false, grund: 'kein-ordner', text: 'Kein Projektordner gewählt.' };
  try {
    if (!(await hatRecht(h, fragen))) return { ok: false, grund: 'recht', text: `Kein Zugriff auf „${h.name}“.` };
    if (!trotzVoll) {
      const n = await importEintraege(h);
      if (n > 0) return { ok: false, grund: 'voll', n, text: h.name };
    }
    await legePaketAb(h, dateiname, zip);
    return { ok: true, text: h.name };
  } catch (e) {
    return { ok: false, grund: 'fehler', text: (e as Error).message };
  }
}
