/**
 * Versionshinweis aus der Stand-App (Beschreibung), drei Zeilen, alle optional:
 *   Aktuelle Version: 0.10.0
 *   Mindestversion: 0.10.0
 *   Was ist neu: Metadaten-Prüfung ...
 * Fehlt „Mindestversion“, wird nie gesperrt.
 */
export interface VersionsHinweis { aktuell: string | null; mindest: string | null; neu: string }

const NUM = '(\\d+(?:\\.\\d+){0,3})';
export function parseVersionsHinweis(text: string): VersionsHinweis {
  const g = (re: RegExp) => re.exec(text)?.[1]?.trim() ?? null;
  return {
    aktuell: g(new RegExp(`(?:^|\\n)[ \\t]*aktuelle Version[ \\t]*:[ \\t]*v?${NUM}`, 'i')),
    mindest: g(new RegExp(`(?:^|\\n)[ \\t]*Mindestversion[ \\t]*:[ \\t]*v?${NUM}`, 'i')),
    neu: g(/(?:^|\n)[ \t]*Was ist neu[ \t]*:[ \t]*([^\n]+)/i) ?? '',
  };
}
/** <0, 0, >0 wie compare; fehlende Teile = 0 */
export function vergleicheVersion(a: string, b: string): number {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d) return d;
  }
  return 0;
}
export const istZuAlt = (eigene: string, h: VersionsHinweis) => !!h.mindest && vergleicheVersion(eigene, h.mindest) < 0;
export const gibtNeuere = (eigene: string, h: VersionsHinweis) => !!h.aktuell && vergleicheVersion(eigene, h.aktuell) < 0;
