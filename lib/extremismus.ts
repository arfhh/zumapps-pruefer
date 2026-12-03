/**
 * Extremismus-Scan (Verdacht): sucht im Text einer App nach Begriffen der Wortliste (extremismus.json).
 * Die Erweiterung SORTIERT NIE SELBST in Ex/E1/E2: Treffer sind nur „bitte ansehen“; die KI prüft den Zusammenhang
 * und entscheidet mit dem Admin. Aufklärung (Geschichts-, Politikunterricht) löst oft Fehlalarme aus.
 */
import liste from '../extremismus.json';
import { sammleText } from './mehrwert';

export interface ExEintrag { begriff: string; exakt?: boolean; nahe?: string[]; gruppe?: string }
export interface ExTreffer { begriff: string; gruppe: string; stelle: string }

const WORT = '[\\p{L}\\p{N}]';
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function alleEintraege(): ExEintrag[] {
  return (liste as { gruppen: Array<{ name: string; eintraege: ExEintrag[] }> }).gruppen.flatMap((g) => g.eintraege.map((e) => ({ ...e, gruppe: g.name })));
}

/** Muster für einen Begriff: Wortanfang, Leerzeichen/Bindestrich flexibel, Wortende nur bei „exakt“. */
export function musterFuer(e: ExEintrag): RegExp {
  const k = e.begriff.toLowerCase().split(/[\s-]+/).map(esc).join('[\\s\\-]*');
  return new RegExp(`(?<!${WORT})${k}${e.exakt ? `(?!${WORT})` : ''}`, 'iu');
}

/**
 * Begleitwort („nahe“) als eigenes Wort suchen, nicht als Teilstring (0.14.0): sonst löste z. B. „ah“
 * in „Jahr“, „Zahl“ oder „nahe“ den Alarm bei „18“ aus. Kurze Begleitwörter (bis 3 Zeichen) müssen ganz
 * dastehen, längere dürfen Endungen haben („hitlers“).
 */
export function naheMuster(n: string): RegExp {
  const k = n.toLowerCase().split(/[\s-]+/).map(esc).join('[\\s\\-]*');
  return new RegExp(`(?<!${WORT})${k}${n.length <= 3 ? `(?!${WORT})` : ''}`, 'iu');
}

const KOMPILIERT = alleEintraege().map((e) => ({ e, re: musterFuer(e), nahe: (e.nahe ?? []).map(naheMuster) }));
const UMKREIS = 80;
const STELLE = 70;
export const MAX_TREFFER = 10;

export function sucheVerdacht(text: string): ExTreffer[] {
  const t = text.replace(/\s+/g, ' ');
  const low = t.toLowerCase();
  const aus: ExTreffer[] = [];
  for (const { e, re, nahe } of KOMPILIERT) {
    if (aus.length >= MAX_TREFFER) break;
    const g = new RegExp(re.source, 'giu');
    let m: RegExpExecArray | null;
    while ((m = g.exec(t))) {
      if (nahe.length) {
        const fenster = low.slice(Math.max(0, m.index - UMKREIS), m.index + m[0].length + UMKREIS);
        if (!nahe.some((n) => n.test(fenster))) {
          if (m[0].length === 0) g.lastIndex++;
          continue;
        }
      }
      aus.push({ begriff: e.begriff, gruppe: e.gruppe ?? '', stelle: t.slice(Math.max(0, m.index - STELLE), m.index + m[0].length + STELLE).trim() });
      break; // je Begriff die erste Fundstelle
    }
  }
  return aus;
}

/** Text einer App: Titel, Tags und der freie Text der content.json. */
export const verdachtInApp = (titel: string, tags: string, content: unknown): ExTreffer[] => sucheVerdacht(`${titel} ${tags} ${sammleText(content)}`);
export const hatVerdacht = (a: { extremismus?: { treffer: ExTreffer[] } }) => (a.extremismus?.treffer.length ?? 0) > 0;
