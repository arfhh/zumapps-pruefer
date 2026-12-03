import regelnStandard from '../regeln.json';
import type { Regeln } from './typen';

export const STANDARD_REGELN = regelnStandard as unknown as Regeln;

/** Überschreibung aus den Einstellungen: oberste Schlüssel ersetzen die Standardwerte. */
export function mischeRegeln(standard: Regeln, ueberschreibung: unknown): Regeln {
  if (typeof ueberschreibung !== 'object' || ueberschreibung === null || Array.isArray(ueberschreibung)) return standard;
  return { ...standard, ...(ueberschreibung as Partial<Regeln>) } as Regeln;
}
