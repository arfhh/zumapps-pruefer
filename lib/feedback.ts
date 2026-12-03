/**
 * Feedback-Schritt: freigegebene Texte als Kommentar („Feedback zur App“) unter die Apps setzen.
 * Halbautomatisch: Die Erweiterung öffnet jede App nacheinander in einem Tab und trägt den Text ein;
 * der Admin klickt selbst auf „Speichern“ (das Formular ist mit Antibot geschützt und wird nicht umgangen).
 * Reine Hilfsfunktionen + Speicher (testbar ohne DOM).
 */
import { browser } from 'wxt/browser';
import type { EntscheidungsJson, PlanZeile } from './entscheidung';

export type FeedbackStatus = 'offen' | 'gesendet' | 'uebersprungen';
export interface FeedbackEintrag { id: string; code: string; text: string; status: FeedbackStatus }
export interface FeedbackLauf {
  paket: string;
  gestartet: string; // ISO
  eintraege: FeedbackEintrag[];
  /** gespeicherter Plan und JSON, damit nach dem Feedback weitergemacht werden kann (auch nach Neuladen des Panels) */
  plan: PlanZeile[];
  json: EntscheidungsJson;
  /** Tab, in dem das Prüfer-Panel läuft (zum Zurückspringen am Ende), falls bekannt */
  panelTabId?: number;
  /** Kennung der Panel-Instanz, die nach dem Feedback ausführt (gegen doppelte Ausführung bei zwei offenen Panels) */
  ausfuehrer?: string;
}
export const SPEICHER_KEY = 'feedbackLauf';

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Reiner Text → möglichst wenig HTML: jede Zeile ein <p> (kein <br>, keine Link-Tags, keine Formatierung).
 * ZUMApps verschickt den Kommentar unverändert als Mail; weniger Tags = besser lesbare Mail.
 * Web-Links werden von der Seite selbst anklickbar gemacht, in der Mail stehen sie als reine Adresse.
 */
export function textZuHtml(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    // FAQ-Hinweis immer in eine eigene Zeile
    .replace(/[ \t]*((?:(?:Mehr )?Infos?|Hinweise?|Siehe)[ \t]*:?[ \t]*)?(https?:\/\/apps\.zum\.de\/faq-urheberrecht)/gi, (m, vor: string | undefined, url: string, pos: number, ganz: string) =>
      pos === 0 || ganz[pos - 1] === '\n' ? m.trimStart() : `\n${vor ?? ''}${url}`)
    .trim()
    .split(/\n/)
    .map((z) => z.trim())
    .filter(Boolean)
    .map((z) => `<p>${esc(z)}</p>`)
    .join('');
}

/** Hinweis am Ende jedes Feedbacks (klein, grau, kursiv; der Editor lässt evtl. nur Teile der Formatierung zu). */
export const KI_HINWEIS = 'Dieses Feedback wurde mit Unterstützung einer KI formuliert und vom Admin-Team geprüft.';
export const KI_HINWEIS_HTML = `<p>${KI_HINWEIS}</p>`;

/** Zeilenumbrüche zwischen die Absätze (HTML ignoriert sie, in der Mail machen sie den Text lesbar). */
export const mitZeilenumbruechen = (html: string) => html.replace(/<\/p>\s*(?=<p)/g, '</p>\n\n');
export const feedbackHtml = (text: string) => textZuHtml(text) + KI_HINWEIS_HTML;

/** Signatur anhängen, wenn der Text keine enthält. */
export function mitSignatur(text: string, name: string): string {
  if (/Admin[- ]Team/i.test(text)) return text;
  const n = name.trim();
  return `${text.trim()}\n\n${n ? `Viele Grüße, ${n} vom Admin-Team von ZUMApps` : 'Viele Grüße, das Admin-Team von ZUMApps'}`;
}

/** Ohne Leerraum (Absätze werden im HTML ohne Leerzeichen aneinandergehängt). */
export const kompakt = (t: string) => t.replace(/\s+/g, '');
/**
 * Erkennungs-Ausschnitt, um den gespeicherten Kommentar auf der Seite wiederzufinden:
 * der erste Absatz ohne Link mit mindestens 30 Zeichen (kompakt), davon 40 Zeichen.
 */
export function erkennung(text: string): string {
  const absaetze = text.replace(/\r\n?/g, '\n').split(/\n\s*\n/).map((a) => a.trim());
  const a = absaetze.find((x) => !/https?:\/\//.test(x) && kompakt(x).length >= 30) ?? text.replace(/https?:\/\/\S+/g, '');
  return kompakt(a).slice(0, 40);
}

export function naechsterOffener(l: FeedbackLauf): FeedbackEintrag | undefined {
  return l.eintraege.find((e) => e.status === 'offen');
}
export const fertig = (l: FeedbackLauf) => !naechsterOffener(l);

export async function ladeFeedbackLauf(): Promise<FeedbackLauf | null> {
  try {
    const r = await browser.storage.local.get(SPEICHER_KEY);
    return (r[SPEICHER_KEY] as FeedbackLauf | undefined) ?? null;
  } catch {
    return null;
  }
}
export async function speichereFeedbackLauf(l: FeedbackLauf | null): Promise<void> {
  if (l) await browser.storage.local.set({ [SPEICHER_KEY]: l });
  else await browser.storage.local.remove(SPEICHER_KEY);
}
export async function setzeStatus(id: string, status: FeedbackStatus): Promise<FeedbackLauf | null> {
  const l = await ladeFeedbackLauf();
  if (!l) return null;
  const e = l.eintraege.find((x) => x.id === id);
  if (e) e.status = status;
  await speichereFeedbackLauf(l);
  return l;
}

/**
 * Abschluss des zuletzt ausgeführten Laufs (0.15.4). Liegt im Speicher, damit JEDE Prüfer-Instanz
 * (eigener Tab, eingebettetes Fenster) Ergebnis und Aufräum-Kasten zeigt – nicht nur die, die ausgeführt hat.
 */
export interface LaufAbschluss {
  zeit: string; // ISO
  paket: string;
  zeilen: { id: string; code: string; ok: boolean; text: string }[];
  meldung: string;
  fehler: boolean;
  aufraeumen: boolean;
}
export const ABSCHLUSS_KEY = 'laufAbschluss';
export async function ladeAbschluss(): Promise<LaufAbschluss | null> {
  try {
    const r = await browser.storage.local.get(ABSCHLUSS_KEY);
    return (r[ABSCHLUSS_KEY] as LaufAbschluss | undefined) ?? null;
  } catch {
    return null;
  }
}
export async function speichereAbschluss(a: LaufAbschluss | null): Promise<void> {
  try {
    if (a) await browser.storage.local.set({ [ABSCHLUSS_KEY]: a });
    else await browser.storage.local.remove(ABSCHLUSS_KEY);
  } catch { /* Kontext weg: Anzeige ist Komfort */ }
}
