/**
 * Metadaten der ganzen H5P-App (Button „Metadaten“ neben dem Titel): Lizenz, Autor, Quelle.
 * Gelesen aus H5PIntegration.contents["cid-<ID>"].metadata (steht auf der App-Seite, kein Download nötig).
 * Zulässig: CC0, CC BY, CC BY-SA (und gemeinfrei). „C“ (alle Rechte vorbehalten) = Rot (Vorschlag A1),
 * NC/ND/GPL/unbekannt = Gelb (Vorschlag B1). „U“/leer = Angabe fehlt (nur Hinweis im Feedback, keine Ampel).
 */
import type { Ampel } from './typen';

export interface AppMetadaten {
  /** Metadaten-Objekt war auf der Seite lesbar */
  gelesen: boolean;
  titel: string;
  lizenz: string; // roh, z. B. "CC BY-SA", "C", "U"
  version: string;
  autoren: string[];
  quelle: string;
  jahr: string;
  extras: string;
}
export interface MetaBewertung {
  ampel: Ampel | null;
  /** Lizenzangabe fehlt (U / leer) */
  fehlt: boolean;
  /** Klartext für Bericht/KI, leer bei unauffällig */
  text: string;
  vorschlag?: 'A1' | 'B1';
}

const s = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');

export function metadatenAus(roh: unknown): AppMetadaten {
  const m = roh && typeof roh === 'object' ? (roh as Record<string, unknown>) : null;
  if (!m) return { gelesen: false, titel: '', lizenz: '', version: '', autoren: [], quelle: '', jahr: '', extras: '' };
  const autoren = Array.isArray(m.authors) ? m.authors.map((a) => s((a as Record<string, unknown>)?.name)).filter(Boolean) : [];
  const von = s(m.yearFrom), bis = s(m.yearTo);
  return {
    gelesen: true,
    titel: s(m.title),
    lizenz: s(m.license),
    version: s(m.licenseVersion),
    autoren,
    quelle: s(m.source),
    jahr: von && bis && von !== bis ? `${von}–${bis}` : von || bis,
    extras: s(m.licenseExtras),
  };
}

const norm = (l: string) => l.toUpperCase().replace(/\s+/g, ' ').replace(/ 1\.0$/, '').trim();

export function bewerteMetadaten(m: AppMetadaten): MetaBewertung {
  if (!m.gelesen) return { ampel: null, fehlt: false, text: '' };
  const l = norm(m.lizenz);
  if (!l || l === 'U') return { ampel: null, fehlt: true, text: 'Metadaten der App: keine Lizenzangabe (U).' };
  if (['CC0', 'CC BY', 'CC BY-SA', 'PD', 'CC PDM'].includes(l)) return { ampel: null, fehlt: false, text: '' };
  if (l === 'C')
    return { ampel: 'rot', fehlt: false, vorschlag: 'A1', text: `Metadaten der App: „C“ (alle Rechte vorbehalten)${m.extras ? `, Zusatz: ${m.extras}` : ''}. Als freie Lizenz nicht zulässig.` };
  return { ampel: 'gelb', fehlt: false, vorschlag: 'B1', text: `Metadaten der App: Lizenz ${m.lizenz}${m.version ? ' ' + m.version : ''}${m.extras ? `, Zusatz: ${m.extras}` : ''}. Zulässig sind nur CC0, CC BY, CC BY-SA.` };
}

export const META_MARKE = 'Metadaten';

/** Absatz für Feedbacks, wenn die Lizenzangabe der App fehlt (U). */
export function metaAbsatz(konto: string, appUrl: string): string {
  const name = konto.trim() || 'dein Name';
  return `Außerdem wäre es schön, wenn du neben dem Titel deiner H5P auf den Button „Metadaten“ klickst. Dort fehlen die Lizenzangaben zu deiner App. Sie sorgen dafür, dass andere die App rechtssicher weiterverwenden dürfen und die Angaben nicht verloren gehen, wenn die H5P außerhalb von ZUMApps genutzt wird. Bitte trage dort zum Beispiel ein:\nAuthor's name: ${name}\nLicense: CC BY-SA\nSource: ${appUrl}\n(Als Quelle kannst du einfach die URL deiner App angeben.)`;
}

/** Fügt den Absatz vor der „Infos:“-Zeile (sonst vor der Signatur, sonst am Ende) ein; nichts doppelt. */
export function fuegeMetaAbsatzEin(text: string, absatz: string): string {
  if (text.includes('Button „Metadaten“')) return text;
  const t = text.replace(/\r\n?/g, '\n');
  const i = t.search(/(^|\n)[ \t]*(?:Mehr )?Infos?[ \t]*:/i);
  if (i >= 0) return `${t.slice(0, i).trimEnd()}\n\n${absatz}\n\n${t.slice(i).trimStart()}`;
  const j = t.search(/(^|\n)[ \t]*Viele Grüße/i);
  if (j >= 0) return `${t.slice(0, j).trimEnd()}\n\n${absatz}\n\n${t.slice(j).trimStart()}`;
  return `${t.trim()}\n\n${absatz}`;
}
