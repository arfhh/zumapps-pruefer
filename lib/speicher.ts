import { browser } from 'wxt/browser';

export interface Einstellungen {
  angeschautBis: string; // ISO-Datum (YYYY-MM-DD) oder ''
  anzahl: number;
  bilderExport: boolean;
  meineNamen: string;
  regelnUeberschreibung: string; // JSON-Text oder ''
  standAppId: string;
  /** Name der prüfenden Person (Admin), erscheint in der Mail-Signatur */
  pruefername: string;
  /** zuletzt benutzte Zahl „Fälle zur manuellen Prüfung“ */
  ziel: number;
}

export const STANDARD: Einstellungen = {
  angeschautBis: '',
  anzahl: 20,
  bilderExport: true,
  meineNamen: '',
  regelnUeberschreibung: '',
  standAppId: '48601',
  pruefername: '',
  ziel: 5,
};

/** Toter Erweiterungskontext (nach Neuladen der Erweiterung) – siehe 1-webext-robustheit Abschnitt 6. */
export function kontextGueltig(): boolean {
  try {
    return !!(browser && browser.runtime && browser.runtime.id);
  } catch {
    return false;
  }
}

export async function ladeEinstellungen(): Promise<Einstellungen> {
  try {
    if (!kontextGueltig()) return { ...STANDARD };
    const r = await browser.storage.local.get('einstellungen');
    return { ...STANDARD, ...(r.einstellungen as Partial<Einstellungen> | undefined) };
  } catch {
    return { ...STANDARD };
  }
}

export async function speichereEinstellungen(teil: Partial<Einstellungen>): Promise<void> {
  try {
    if (!kontextGueltig()) return;
    const alt = await ladeEinstellungen();
    await browser.storage.local.set({ einstellungen: { ...alt, ...teil } });
  } catch {
    /* Speicher nicht erreichbar: still ignorieren, UI funktioniert weiter */
  }
}

import type { Offen } from './straenge';

export async function ladeOffen(): Promise<Offen | null> {
  try {
    if (!kontextGueltig()) return null;
    const r = await browser.storage.local.get('offen');
    return (r.offen as Offen | undefined) ?? null;
  } catch {
    return null;
  }
}
export async function speichereOffen(o: Offen | null): Promise<void> {
  try {
    if (!kontextGueltig()) return;
    if (o) await browser.storage.local.set({ offen: o });
    else await browser.storage.local.remove('offen');
  } catch {
    /* ignorieren */
  }
}

export interface ProtokollZeile {
  zeit: string;
  paket: string;
  id: string;
  code: string;
  ok: boolean;
  text: string;
}
export async function ladeProtokoll(): Promise<ProtokollZeile[]> {
  try {
    if (!kontextGueltig()) return [];
    const r = await browser.storage.local.get('protokoll');
    return (r.protokoll as ProtokollZeile[] | undefined) ?? [];
  } catch {
    return [];
  }
}
export async function haengeProtokoll(z: ProtokollZeile[]): Promise<void> {
  try {
    if (!kontextGueltig()) return;
    const alt = await ladeProtokoll();
    await browser.storage.local.set({ protokoll: [...alt, ...z].slice(-1000) });
  } catch {
    /* ignorieren */
  }
}
