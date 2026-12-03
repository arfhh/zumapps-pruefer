/**
 * Die EINZIGE Netzfunktion der Erweiterung (Auftrag Abschnitt 2/12).
 * Nur GET, nur https://apps.zum.de/*, keine Zugangsdaten außer den normalen Browser-Cookies.
 */
// Seit Nov 2026 leitet ZUMApps auf my.apps.zum.de um; beide Hosts sind erlaubt, gearbeitet wird auf my.apps.zum.de.
export const ERLAUBTER_HOST = 'my.apps.zum.de';
export const ERLAUBTE_HOSTS = ['my.apps.zum.de', 'apps.zum.de'];
export const istErlaubterHost = (h: string) => ERLAUBTE_HOSTS.includes(h);

export class NichtErlaubtFehler extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = 'NichtErlaubtFehler';
  }
}
export class LoginNoetigFehler extends Error {
  constructor() {
    super('Bitte bei my.apps.zum.de einloggen (Weiterleitung auf die Anmeldeseite) und den Lauf neu starten.');
    this.name = 'LoginNoetigFehler';
  }
}
export class HttpFehler extends Error {
  constructor(public status: number, url: string) {
    super(`HTTP ${status} bei ${url}`);
    this.name = 'HttpFehler';
  }
}
export class ZuGrossFehler extends Error {
  constructor(public bytes: number) {
    super(`Datei zu groß (${Math.round(bytes / 1024 / 1024)} MB)`);
    this.name = 'ZuGrossFehler';
  }
}

export interface LesenOptionen {
  method?: string;
  signal?: AbortSignal;
  /** Obergrenze in Bytes (nur für Binärdateien) */
  maxBytes?: number;
  /** Test-Hook: ersetzt fetch */
  fetchImpl?: typeof fetch;
  pauseMs?: number;
  maxWiederholungen?: number;
  /** Basis der Wartezeit bei 429/5xx (ms); Standard 1000, verdoppelt je Versuch */
  backoffMs?: number;
}

export function pruefeAnfrage(url: string, method: string = 'GET'): URL {
  if (method.toUpperCase() !== 'GET') {
    throw new NichtErlaubtFehler(`Methode ${method} ist nicht erlaubt (nur GET).`);
  }
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    throw new NichtErlaubtFehler(`Ungültige URL: ${url}`);
  }
  if (u.protocol !== 'https:' || !istErlaubterHost(u.hostname)) {
    throw new NichtErlaubtFehler(`Nur https://${ERLAUBTER_HOST}/* ist erlaubt, nicht ${u.origin}.`);
  }
  if (u.username || u.password) throw new NichtErlaubtFehler('URL mit Zugangsdaten ist nicht erlaubt.');
  return u;
}

const schlafen = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((res, rej) => {
    if (signal?.aborted) return rej(new DOMException('Abgebrochen', 'AbortError'));
    const t = setTimeout(res, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      rej(new DOMException('Abgebrochen', 'AbortError'));
    }, { once: true });
  });

function istLogin(u: string): boolean {
  try {
    return /^\/user\/login\/?$/.test(new URL(u).pathname);
  } catch {
    return false;
  }
}

async function rohLesen(url: string, o: LesenOptionen): Promise<Response> {
  const u = pruefeAnfrage(url, o.method ?? 'GET');
  const f = o.fetchImpl ?? fetch;
  const maxW = o.maxWiederholungen ?? 3;
  let versuch = 0;
  for (;;) {
    const res = await f(u.href, {
      method: 'GET',
      credentials: 'include',
      redirect: 'follow',
      cache: 'no-store',
      signal: o.signal,
    });
    // Weiterleitung nach /user/login erkennen
    if (istLogin(res.url) && !istLogin(u.href)) throw new LoginNoetigFehler();
    if ((res.status === 429 || res.status >= 500) && versuch < maxW) {
      versuch++;
      const retry = Number(res.headers.get('retry-after'));
      await schlafen(Number.isFinite(retry) && retry > 0 ? retry * 1000 : (o.backoffMs ?? 1000) * 2 ** (versuch - 1), o.signal);
      continue;
    }
    if (res.status === 403 && /\/(admin|node)\b/.test(u.pathname)) throw new LoginNoetigFehler();
    if (!res.ok) throw new HttpFehler(res.status, u.href);
    return res;
  }
}

/** Text/HTML lesen. */
export async function fetchLesen(url: string, o: LesenOptionen = {}): Promise<string> {
  const res = await rohLesen(url, o);
  return await res.text();
}

/** Binärdatei lesen, mit Größenobergrenze (Content-Length und gelesene Bytes). */
export async function fetchLesenBinaer(url: string, o: LesenOptionen = {}): Promise<Uint8Array> {
  const res = await rohLesen(url, o);
  const max = o.maxBytes ?? 8 * 1024 * 1024;
  const cl = Number(res.headers.get('content-length'));
  if (Number.isFinite(cl) && cl > max) {
    await res.body?.cancel();
    throw new ZuGrossFehler(cl);
  }
  if (!res.body) {
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.length > max) throw new ZuGrossFehler(buf.length);
    return buf;
  }
  const reader = res.body.getReader();
  const teile: Uint8Array[] = [];
  let summe = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    summe += value.length;
    if (summe > max) {
      await reader.cancel();
      throw new ZuGrossFehler(summe);
    }
    teile.push(value);
  }
  const aus = new Uint8Array(summe);
  let p = 0;
  for (const t of teile) {
    aus.set(t, p);
    p += t.length;
  }
  return aus;
}

/** Drosselung: höchstens `parallel` gleichzeitig, `pauseMs` Pause nach jeder Aufgabe. */
export async function mitDrosselung<T, R>(
  items: T[],
  arbeit: (item: T, index: number) => Promise<R>,
  opt: { parallel?: number; pauseMs?: number; signal?: AbortSignal } = {},
): Promise<R[]> {
  const parallel = Math.max(1, opt.parallel ?? 2);
  const pause = opt.pauseMs ?? 300;
  const ergebnisse = new Array<R>(items.length);
  let naechster = 0;
  const arbeiter = async () => {
    for (;;) {
      if (opt.signal?.aborted) return;
      const i = naechster++;
      if (i >= items.length) return;
      ergebnisse[i] = await arbeit(items[i], i);
      if (pause) await schlafen(pause, opt.signal).catch(() => undefined);
    }
  };
  await Promise.all(Array.from({ length: Math.min(parallel, items.length) }, arbeiter));
  return ergebnisse;
}
