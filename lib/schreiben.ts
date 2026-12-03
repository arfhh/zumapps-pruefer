/**
 * Die EINZIGE Stelle, an der die Erweiterung auf apps.zum.de schreibt (ab Stufe 2).
 * Erlaubt sind nur
 *   POST /apps/<ID>/edit    (Stand-App beschreiben)
 *   POST /apps/<ID>/delete  (App löschen)
 *   GET  /apps/<ID>/toggleStatus?token=…  (App offline nehmen; der Link mit Token stammt von der App-Seite)
 * Alles andere wird abgelehnt. Aufgerufen wird sie nur aus lib/stand.ts und lib/aktionen.ts,
 * und nur nach Bestätigung durch den Admin im Panel.
 */
import { ERLAUBTER_HOST, istErlaubterHost, HttpFehler, LoginNoetigFehler, NichtErlaubtFehler, fetchLesen, type LesenOptionen } from './fetch-lesen';

const ERLAUBT = /^\/apps\/\d{1,9}\/(edit|delete)\/?$/;
const ERLAUBT_TOGGLE = /^\/apps\/\d{1,9}\/toggleStatus\/?$/;

export function pruefeSchreibAnfrage(url: string): URL {
  let u: URL;
  try {
    u = new URL(url, `https://${ERLAUBTER_HOST}`);
  } catch {
    throw new NichtErlaubtFehler(`Ungültige URL: ${url}`);
  }
  if (u.protocol !== 'https:' || !istErlaubterHost(u.hostname)) throw new NichtErlaubtFehler(`Schreiben nur auf https://${ERLAUBTER_HOST}, nicht ${u.origin}.`);
  if (u.username || u.password) throw new NichtErlaubtFehler('URL mit Zugangsdaten ist nicht erlaubt.');
  if (!ERLAUBT.test(u.pathname)) throw new NichtErlaubtFehler(`Schreiben nur an /apps/<ID>/edit und /apps/<ID>/delete, nicht an ${u.pathname}.`);
  return u;
}

/** Offline nehmen: der Drupal-Link „Veröffentlichung zurücknehmen“ (GET mit Token). Nur diese eine Adresse, nur mit Token. */
export function pruefeToggleAnfrage(url: string): URL {
  let u: URL;
  try {
    u = new URL(url, `https://${ERLAUBTER_HOST}`);
  } catch {
    throw new NichtErlaubtFehler(`Ungültige URL: ${url}`);
  }
  if (u.protocol !== 'https:' || !istErlaubterHost(u.hostname) || u.username || u.password) throw new NichtErlaubtFehler('Umschalten nur auf https://' + ERLAUBTER_HOST + '.');
  if (!ERLAUBT_TOGGLE.test(u.pathname)) throw new NichtErlaubtFehler(`Umschalten nur an /apps/<ID>/toggleStatus, nicht an ${u.pathname}.`);
  if (!u.searchParams.get('token')) throw new NichtErlaubtFehler('Der Umschalt-Link hat kein Token.');
  return u;
}

export async function sendeToggle(url: string, o: { signal?: AbortSignal; fetchImpl?: typeof fetch } = {}): Promise<{ status: number; url: string }> {
  const u = pruefeToggleAnfrage(url);
  const f = o.fetchImpl ?? fetch;
  const res = await f(u.href, { method: 'GET', credentials: 'include', redirect: 'follow', signal: o.signal });
  if (/^\/user\/login\/?$/.test(new URL(res.url || u.href).pathname)) throw new LoginNoetigFehler();
  await res.text();
  return { status: res.status, url: res.url };
}

/** Formular abschicken; liefert den Antworttext (zur Prüfung des Ergebnisses). */
export async function sendeFormular(url: string, daten: FormData, o: { signal?: AbortSignal; fetchImpl?: typeof fetch } = {}): Promise<{ status: number; url: string; html: string }> {
  const u = pruefeSchreibAnfrage(url);
  const f = o.fetchImpl ?? fetch;
  const res = await f(u.href, { method: 'POST', body: daten, credentials: 'include', redirect: 'follow', signal: o.signal });
  if (/^\/user\/login\/?$/.test(new URL(res.url || u.href).pathname)) throw new LoginNoetigFehler();
  const html = await res.text();
  return { status: res.status, url: res.url, html };
}

export interface FormularAnsicht {
  doc: Document;
  form: HTMLFormElement;
  action: string;
}

/** Formular per GET holen (nur lesen) und parsen. */
export async function holeFormular(url: string, formId: string, o: LesenOptionen = {}): Promise<FormularAnsicht> {
  const html = await fetchLesen(url, o);
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const form = doc.getElementById(formId) as HTMLFormElement | null;
  if (!form) throw new HttpFehler(0, `${url} (Formular ${formId} nicht gefunden)`);
  return { doc, form, action: form.getAttribute('action') ?? new URL(url).pathname };
}

export function fehlermeldungen(html: string): string[] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return Array.from(doc.querySelectorAll('[role="alert"], .messages--error, .messages.error'))
    .map((e) => (e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 200))
    .filter(Boolean);
}
