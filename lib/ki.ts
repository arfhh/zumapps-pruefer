/**
 * KI direkt im Panel: Claude-API, OpenAI-API oder lokale KI (Ollama, LM Studio – OpenAI-kompatibel).
 * Die KI bekommt zwei Werkzeuge, die die Erweiterung ausführt: seite_lesen (URL öffnen) und suchen (Websuche),
 * damit sie Quellenangaben nachprüfen kann wie in Cowork. Schlüssel liegen nur lokal (storage.local).
 */
import { browser } from 'wxt/browser';

export type KiAnbieter = 'aus' | 'anthropic' | 'openai' | 'lokal';

export interface KiEinstellungen {
  anbieter: KiAnbieter;
  modell: string;
  schluessel: string;
  /** nur lokal (OpenAI-kompatibel), z. B. http://localhost:11434/v1 (Ollama) oder http://localhost:1234/v1 (LM Studio) */
  url: string;
  /** Werkzeuge seite_lesen/suchen erlauben */
  internet: boolean;
}

export const KI_STANDARD: KiEinstellungen = { anbieter: 'aus', modell: '', schluessel: '', url: 'http://localhost:11434/v1', internet: true };

export const MODELL_VORSCHLAG: Record<Exclude<KiAnbieter, 'aus'>, string> = {
  anthropic: 'claude-sonnet-4-5',
  openai: 'gpt-4.1',
  lokal: 'qwen2.5vl:7b',
};

export const ANBIETER_NAME: Record<KiAnbieter, string> = {
  aus: 'aus (nur Cowork/Chat-Paket)',
  anthropic: 'Claude (API-Schlüssel)',
  openai: 'OpenAI / ChatGPT (API-Schlüssel)',
  lokal: 'Offline-KI (Ollama, LM Studio …)',
};

const KEY = 'ki';

export async function ladeKi(): Promise<KiEinstellungen> {
  try {
    const r = await browser.storage.local.get(KEY);
    return { ...KI_STANDARD, ...(r[KEY] as Partial<KiEinstellungen> | undefined) };
  } catch {
    return { ...KI_STANDARD };
  }
}

export async function speichereKi(k: KiEinstellungen): Promise<void> {
  await browser.storage.local.set({ [KEY]: k });
}

export function kiBereit(k: KiEinstellungen): boolean {
  if (k.anbieter === 'aus' || !k.modell.trim()) return false;
  if (k.anbieter === 'lokal') return !!k.url.trim();
  return !!k.schluessel.trim();
}

/** Benötigte Host-Rechte (optional_host_permissions) für Anbieter und Internet-Werkzeuge. */
export function benoetigteRechte(k: KiEinstellungen): string[] {
  if (k.internet) return ['<all_urls>'];
  if (k.anbieter === 'anthropic') return ['https://api.anthropic.com/*'];
  if (k.anbieter === 'openai') return ['https://api.openai.com/*'];
  if (k.anbieter === 'lokal') {
    try {
      const u = new URL(k.url);
      return [`${u.protocol}//${u.hostname}/*`];
    } catch {
      return [];
    }
  }
  return [];
}

export interface KiBild {
  name: string;
  mime: string;
  base64: string;
}

const BILD_MIME: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp' };
const BILD_MAX_BYTES = 3_500_000;
const BILD_MAX_ANZAHL = 40;

/** Bilder aus dem Paket für die KI aufbereiten (nur jpg/png/gif/webp, begrenzt). */
export function bilderFuerKi(dateien: Record<string, Uint8Array>): { bilder: KiBild[]; weggelassen: string[] } {
  const bilder: KiBild[] = [];
  const weggelassen: string[] = [];
  for (const [name, daten] of Object.entries(dateien)) {
    const mime = BILD_MIME[name.split('.').pop()?.toLowerCase() ?? ''];
    if (!mime || daten.length > BILD_MAX_BYTES || bilder.length >= BILD_MAX_ANZAHL) {
      weggelassen.push(name);
      continue;
    }
    bilder.push({ name, mime, base64: zuBase64(daten) });
  }
  return { bilder, weggelassen };
}

function zuBase64(d: Uint8Array): string {
  let s = '';
  for (let i = 0; i < d.length; i += 0x8000) s += String.fromCharCode(...d.subarray(i, i + 0x8000));
  return btoa(s);
}

// ---------- Werkzeuge ----------

const WERKZEUGE = [
  {
    name: 'seite_lesen',
    beschreibung:
      'Öffnet eine Webseite (z. B. die angegebene Bildquelle) und liefert den lesbaren Text (gekürzt). Nutze das, um Quellen, Lizenz und Veröffentlichungsdatum (z. B. Pixabay vor/ab 2019) zu prüfen.',
    parameter: { type: 'object', properties: { url: { type: 'string', description: 'vollständige URL mit https://' } }, required: ['url'] },
  },
  {
    name: 'suchen',
    beschreibung: 'Websuche (DuckDuckGo). Liefert bis zu 8 Treffer mit Titel, URL und Ausschnitt. Nutze das, um die Herkunft eines Bildes oder Textes zu finden (z. B. Schulbuchverlag, Stockfoto).',
    parameter: { type: 'object', properties: { anfrage: { type: 'string' } }, required: ['anfrage'] },
  },
];

const TEXT_MAX = 6000;

function htmlZuText(html: string): string {
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('script,style,noscript,svg,iframe').forEach((e) => e.remove());
    const titel = doc.title ? `Titel: ${doc.title}\n` : '';
    const meta = [...doc.querySelectorAll('meta[name="description"],meta[property^="og:"],meta[name="license"],link[rel="license"]')]
      .map((m) => `${m.getAttribute('name') ?? m.getAttribute('property') ?? m.getAttribute('rel')}: ${m.getAttribute('content') ?? m.getAttribute('href')}`)
      .join('\n');
    const text = (doc.body?.textContent ?? '').replace(/\s+/g, ' ').trim();
    return `${titel}${meta ? meta + '\n' : ''}${text}`;
  } catch {
    return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  }
}

async function seiteLesen(url: string, signal?: AbortSignal): Promise<string> {
  if (!/^https?:\/\//i.test(url)) return 'Fehler: nur http(s)-URLs.';
  try {
    const r = await fetch(url, { signal, credentials: 'omit', redirect: 'follow' });
    const typ = r.headers.get('content-type') ?? '';
    if (!r.ok) return `HTTP ${r.status} für ${r.url}`;
    if (typ.startsWith('image/')) return `Bilddatei (${typ}, ${r.headers.get('content-length') ?? '?'} Bytes) unter ${r.url} – Link führt direkt auf ein Bild.`;
    if (!typ.includes('html') && !typ.includes('text') && !typ.includes('json')) return `Datei vom Typ ${typ} unter ${r.url}.`;
    const t = htmlZuText(await r.text());
    return `URL: ${r.url}\n${t.slice(0, TEXT_MAX)}${t.length > TEXT_MAX ? ' …(gekürzt)' : ''}`;
  } catch (e) {
    return `Fehler beim Laden: ${(e as Error).message}`;
  }
}

async function suchen(anfrage: string, signal?: AbortSignal): Promise<string> {
  try {
    const r = await fetch('https://html.duckduckgo.com/html/?q=' + encodeURIComponent(anfrage), { signal, credentials: 'omit' });
    const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
    const treffer = [...doc.querySelectorAll('.result')].slice(0, 8).map((el, i) => {
      const a = el.querySelector<HTMLAnchorElement>('a.result__a');
      let href = a?.getAttribute('href') ?? '';
      const m = href.match(/[?&]uddg=([^&]+)/);
      if (m) href = decodeURIComponent(m[1]);
      const snip = el.querySelector('.result__snippet')?.textContent?.trim() ?? '';
      return `${i + 1}. ${a?.textContent?.trim() ?? ''}\n   ${href}\n   ${snip}`;
    });
    return treffer.length ? treffer.join('\n') : 'Keine Treffer (oder die Suche wurde blockiert).';
  } catch (e) {
    return `Fehler bei der Suche: ${(e as Error).message}`;
  }
}

async function fuehreWerkzeugAus(name: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
  if (name === 'seite_lesen') return seiteLesen(String(args.url ?? ''), signal);
  if (name === 'suchen') return suchen(String(args.anfrage ?? ''), signal);
  return `Unbekanntes Werkzeug ${name}`;
}

// ---------- Sitzung ----------

export interface KiEreignis {
  art: 'werkzeug';
  text: string;
}

const MAX_RUNDEN = 12;

/** Eine Unterhaltung mit der KI; der Verlauf liegt im Format des jeweiligen Anbieters. */
export class KiSitzung {
  private verlauf: unknown[] = [];
  constructor(private k: KiEinstellungen, private system: string) {}

  async sende(text: string, bilder: KiBild[] = [], o: { signal?: AbortSignal; onEreignis?: (e: KiEreignis) => void } = {}): Promise<string> {
    if (this.k.anbieter === 'anthropic') return this.sendeAnthropic(text, bilder, o);
    return this.sendeOpenAi(text, bilder, o);
  }

  private async sendeAnthropic(text: string, bilder: KiBild[], o: { signal?: AbortSignal; onEreignis?: (e: KiEreignis) => void }): Promise<string> {
    const inhalt: unknown[] = [];
    for (const b of bilder) {
      inhalt.push({ type: 'text', text: `Bild ${b.name}:` });
      inhalt.push({ type: 'image', source: { type: 'base64', media_type: b.mime, data: b.base64 } });
    }
    inhalt.push({ type: 'text', text });
    this.verlauf.push({ role: 'user', content: inhalt });
    const tools = this.k.internet ? WERKZEUGE.map((w) => ({ name: w.name, description: w.beschreibung, input_schema: w.parameter })) : undefined;
    for (let runde = 0; runde < MAX_RUNDEN; runde++) {
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        signal: o.signal,
        headers: {
          'content-type': 'application/json',
          'x-api-key': this.k.schluessel.trim(),
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify({ model: this.k.modell.trim(), max_tokens: 8000, system: this.system, messages: this.verlauf, ...(tools ? { tools } : {}) }),
      });
      const j = (await r.json().catch(() => ({}))) as { content?: Array<{ type: string; text?: string; id?: string; name?: string; input?: Record<string, unknown> }>; stop_reason?: string; error?: { message?: string } };
      if (!r.ok) throw new Error(`Claude-API ${r.status}: ${j.error?.message ?? 'Fehler'}`);
      const content = j.content ?? [];
      this.verlauf.push({ role: 'assistant', content });
      const aufrufe = content.filter((c) => c.type === 'tool_use');
      if (j.stop_reason !== 'tool_use' || !aufrufe.length) return content.filter((c) => c.type === 'text').map((c) => c.text).join('\n').trim();
      const ergebnisse = [];
      for (const a of aufrufe) {
        o.onEreignis?.({ art: 'werkzeug', text: `${a.name}: ${JSON.stringify(a.input)}` });
        ergebnisse.push({ type: 'tool_result', tool_use_id: a.id, content: await fuehreWerkzeugAus(a.name ?? '', a.input ?? {}, o.signal) });
      }
      this.verlauf.push({ role: 'user', content: ergebnisse });
    }
    return '(Abbruch: zu viele Werkzeug-Runden hintereinander. Schreib „weiter“.)';
  }

  private async sendeOpenAi(text: string, bilder: KiBild[], o: { signal?: AbortSignal; onEreignis?: (e: KiEreignis) => void }): Promise<string> {
    if (!this.verlauf.length) this.verlauf.push({ role: 'system', content: this.system });
    const inhalt: unknown[] = [];
    for (const b of bilder) {
      inhalt.push({ type: 'text', text: `Bild ${b.name}:` });
      inhalt.push({ type: 'image_url', image_url: { url: `data:${b.mime};base64,${b.base64}` } });
    }
    inhalt.push({ type: 'text', text });
    this.verlauf.push({ role: 'user', content: bilder.length ? inhalt : text });
    const basis = this.k.anbieter === 'openai' ? 'https://api.openai.com/v1' : this.k.url.trim().replace(/\/+$/, '');
    const tools = this.k.internet ? WERKZEUGE.map((w) => ({ type: 'function', function: { name: w.name, description: w.beschreibung, parameters: w.parameter } })) : undefined;
    for (let runde = 0; runde < MAX_RUNDEN; runde++) {
      const r = await fetch(basis + '/chat/completions', {
        method: 'POST',
        signal: o.signal,
        headers: { 'content-type': 'application/json', ...(this.k.schluessel.trim() ? { authorization: 'Bearer ' + this.k.schluessel.trim() } : {}) },
        body: JSON.stringify({ model: this.k.modell.trim(), messages: this.verlauf, ...(tools ? { tools } : {}) }),
      });
      const j = (await r.json().catch(() => ({}))) as {
        choices?: Array<{ message: { content?: string | null; tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }> } }>;
        error?: { message?: string } | string;
      };
      if (!r.ok) throw new Error(`${this.k.anbieter === 'openai' ? 'OpenAI-API' : 'Lokale KI'} ${r.status}: ${typeof j.error === 'string' ? j.error : j.error?.message ?? 'Fehler'}`);
      const m = j.choices?.[0]?.message;
      if (!m) throw new Error('Leere Antwort der KI.');
      this.verlauf.push(m);
      if (!m.tool_calls?.length) return (m.content ?? '').trim();
      for (const a of m.tool_calls) {
        let args: Record<string, unknown> = {};
        try {
          args = JSON.parse(a.function.arguments || '{}');
        } catch {
          /* leer lassen */
        }
        o.onEreignis?.({ art: 'werkzeug', text: `${a.function.name}: ${JSON.stringify(args)}` });
        this.verlauf.push({ role: 'tool', tool_call_id: a.id, content: await fuehreWerkzeugAus(a.function.name, args, o.signal) });
      }
    }
    return '(Abbruch: zu viele Werkzeug-Runden hintereinander. Schreib „weiter“.)';
  }
}

/** JSON-Block mit Entscheidungen aus einer KI-Antwort herauslösen. */
export function findeEntscheidungsJson(text: string): string | null {
  const bloecke = [...text.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)].map((m) => m[1].trim());
  for (const b of bloecke.reverse()) if (b.includes('"entscheidungen"')) return b;
  return null;
}
