/**
 * Aktionen an einzelnen Apps (nur nach bestätigtem Plan, siehe lib/entscheidung.ts):
 * Zustand lesen, unveröffentlichen, löschen. Jede Aktion prüft ihr Ergebnis durch erneutes Lesen.
 */
import { HttpFehler, fetchLesen, type LesenOptionen } from './fetch-lesen';
import { fehlermeldungen, holeFormular, sendeFormular, sendeToggle } from './schreiben';

const FORM = 'node-h5p-edit-form';
const base = (id: string) => `https://my.apps.zum.de/apps/${id}`;

export interface AppZustand {
  id: string;
  vorhanden: boolean;
  veroeffentlicht: boolean;
  /** „changed“ (Sekunden) aus dem Bearbeiten-Formular */
  stempel: number;
  titel: string;
  /** Autor laut Feld „Verfasst von“ (Name) und Benutzer-ID */
  autor: string;
  uid: string;
}

/** „Name (123)“ → Name und uid */
function autorVon(v: string): { autor: string; uid: string } {
  const m = v.trim().match(/^(.*?)\s*\((\d+)\)$/);
  return m ? { autor: m[1], uid: m[2] } : { autor: v.trim(), uid: '' };
}

export async function leseZustand(id: string, o: LesenOptionen = {}): Promise<AppZustand> {
  try {
    const { form } = await holeFormular(`${base(id)}/edit`, FORM, o);
    // Das Häkchen „Veröffentlichen“ liegt in der Gin-Leiste AUSSERHALB des Formulars (gesperrt, nur Anzeige): im ganzen Dokument suchen.
    const st = form.ownerDocument.querySelector<HTMLInputElement>('input[name="status[value]"]');
    return {
      id,
      vorhanden: true,
      veroeffentlicht: !!st?.checked,
      stempel: Number(form.querySelector<HTMLInputElement>('input[name="changed"]')?.value) || 0,
      titel: (form.querySelector<HTMLInputElement>('input[name="title[0][value]"]')?.value ?? '').trim(),
      ...autorVon(form.querySelector<HTMLInputElement>('input[name="uid[0][target_id]"]')?.value ?? ''),
    };
  } catch (e) {
    if (e instanceof HttpFehler && (e.status === 404 || e.status === 403)) return { id, vorhanden: false, veroeffentlicht: false, stempel: 0, titel: '', autor: '', uid: '' };
    throw e;
  }
}

export class AktionFehler extends Error {
  constructor(m: string) {
    super(m);
    this.name = 'AktionFehler';
  }
}

/**
 * Veröffentlichung zurücknehmen über den Drupal-Link „Veröffentlichung zurücknehmen“ (/apps/<ID>/toggleStatus?token=…),
 * den die App-Seite für Admins anbietet. Der Link wird nur benutzt, wenn er wirklich „zurücknehmen“ heißt;
 * so kann nie versehentlich eine unveröffentlichte App veröffentlicht werden.
 */
export async function offlineNehmen(id: string, o: { signal?: AbortSignal; fetchImpl?: typeof fetch } = {}): Promise<AppZustand> {
  const lo: LesenOptionen = { signal: o.signal, fetchImpl: o.fetchImpl };
  const vorher = await leseZustand(id, lo);
  if (!vorher.vorhanden) throw new AktionFehler(`App ${id} nicht gefunden.`);
  if (!vorher.veroeffentlicht) return vorher; // schon offline
  const html = await fetchLesen(`${base(id)}`, lo);
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const link = Array.from(doc.querySelectorAll<HTMLAnchorElement>('a[href*="/toggleStatus"]')).find((a) => /zurücknehmen/i.test(a.textContent ?? ''));
  if (!link) throw new AktionFehler(`App ${id}: Der Link „Veröffentlichung zurücknehmen“ wurde nicht gefunden (fehlende Rechte?).`);
  const href = new URL(link.getAttribute('href') ?? '', base(id));
  if (!new RegExp(`^/apps/${id}/toggleStatus/?$`).test(href.pathname)) throw new AktionFehler(`App ${id}: Der Umschalt-Link gehört zu einer anderen App.`);
  await sendeToggle(href.href, o);
  const z = await leseZustand(id, lo);
  if (z.veroeffentlicht) throw new AktionFehler(`App ${id} ist nach dem Zurücknehmen weiterhin veröffentlicht.`);
  return z;
}

/**
 * Veröffentlichen (nach falschem Verdacht): nur über den Link, der wirklich „veröffentlichen“ heißt und nicht „zurücknehmen“ enthält.
 */
export async function onlineNehmen(id: string, o: { signal?: AbortSignal; fetchImpl?: typeof fetch } = {}): Promise<AppZustand> {
  const lo: LesenOptionen = { signal: o.signal, fetchImpl: o.fetchImpl };
  const vorher = await leseZustand(id, lo);
  if (!vorher.vorhanden) throw new AktionFehler(`App ${id} nicht gefunden.`);
  if (vorher.veroeffentlicht) return vorher; // schon online
  const html = await fetchLesen(`${base(id)}`, lo);
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const link = Array.from(doc.querySelectorAll<HTMLAnchorElement>('a[href*="/toggleStatus"]')).find((a) => /ver(ö|oe)ffentlichen|publish/i.test(a.textContent ?? '') && !/zurücknehmen|unpublish/i.test(a.textContent ?? ''));
  if (!link) throw new AktionFehler(`App ${id}: Der Link zum Veröffentlichen wurde nicht gefunden (fehlende Rechte?).`);
  const href = new URL(link.getAttribute('href') ?? '', base(id));
  if (!new RegExp(`^/apps/${id}/toggleStatus/?$`).test(href.pathname)) throw new AktionFehler(`App ${id}: Der Umschalt-Link gehört zu einer anderen App.`);
  await sendeToggle(href.href, o);
  const z = await leseZustand(id, lo);
  if (!z.veroeffentlicht) throw new AktionFehler(`App ${id} ist nach dem Veröffentlichen weiterhin offline.`);
  return z;
}

/** Endgültig löschen (Drupal-Bestätigungsformular). */
export async function loescheApp(id: string, o: { signal?: AbortSignal; fetchImpl?: typeof fetch } = {}): Promise<void> {
  const lo: LesenOptionen = { signal: o.signal, fetchImpl: o.fetchImpl };
  const { form, action } = await holeFormular(`${base(id)}/delete`, 'node-h5p-delete-form', lo);
  const fd = new FormData(form);
  const knopf = form.querySelector<HTMLInputElement>('input[type="submit"][name="op"], button[name="op"]');
  fd.set('op', knopf?.value || 'Löschen');
  const r = await sendeFormular(action, fd, o);
  const z = await leseZustand(id, lo);
  if (z.vorhanden) throw new AktionFehler(`App ${id} ist nach dem Löschen noch vorhanden (${fehlermeldungen(r.html).join(' / ') || 'keine Meldung'}).`);
}


/** E-Mail-Adresse eines Autors (nur lesen, nur für den Mail-Schritt): Profil-Bearbeitungsseite, Feld „mail“. */
export async function leseMailadresse(uid: string, o: LesenOptionen = {}): Promise<string> {
  if (!/^\d{1,9}$/.test(uid)) return '';
  const html = await fetchLesen(`https://my.apps.zum.de/user/${uid}/edit`, o);
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return (doc.querySelector<HTMLInputElement>('input[name="mail"]')?.value ?? '').trim();
}
