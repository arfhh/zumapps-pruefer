import type { AnbieterListe } from './anbieter';
import { appAmpel, bewerteMedium } from './ampel';
import { parseAppSeite, KeineH5PDatenFehler } from './app-seite';
import { findeMedien } from './bilder';
import {
  fetchLesen, fetchLesenBinaer, HttpFehler, LoginNoetigFehler, mitDrosselung, ZuGrossFehler, type LesenOptionen,
} from './fetch-lesen';
import { vorschau } from './hash';
import { absteigend, aufsteigendErkannt, parseListe, type ListeZeile } from './liste';
import { bewerteMetadaten, type AppMetadaten, type MetaBewertung } from './metadaten';
import { verdachtInApp, hatVerdacht, type ExTreffer } from './extremismus';
import { mehrwertHinweise, mehrwertVerdacht, typKurz } from './mehrwert';
import type { Ampel, Bewertung, Medium, Regeln } from './typen';

export const BASIS = 'https://my.apps.zum.de';

export interface LaufOptionen {
  abDatum: Date | null;
  anzahl: number;
  /** Bilder mit Bedenken (Gelb/Rot) laden und für den Export vorhalten; sonst nur Texte lesen */
  bilder?: boolean;
  bilderExport?: boolean;
  meineNamen: string[];
  /** Name des Admins für die Mail-Signatur (nur für das KI-Paket) */
  pruefername?: string;
  regeln: Regeln;
  /** Anbieterlisten (aus der Stand-App oder eingebaut); gehen in Prompt und Backup des KI-Pakets */
  anbieter?: AnbieterListe;
  signal?: AbortSignal;
  maxBildBytes?: number;
  onFortschritt?: (f: Fortschritt) => void;
  fetchImpl?: typeof fetch;
  pauseMs?: number;
  maxSeiten?: number;
}

export interface Fortschritt {
  phase: 'liste' | 'apps' | 'bilder' | 'fertig';
  aktuell?: number;
  gesamt?: number;
  id?: string;
  text: string;
}

export interface MediumErgebnis {
  nr: number;
  medium: Medium;
  bewertung: Bewertung;
  url: string; // Bild-URL (leer bei Einbettung)
  dateiname: string;
  bytesGroesse: number;
  zuGross: boolean;
  fehler?: string;
  vorschau?: string;
  daten?: Uint8Array; // nur Gelb/Rot, für Export
}

export interface AppErgebnis {
  id: string;
  link: string;
  titel: string;
  autor: string;
  aktualisiertText: string;
  aktualisiert: Date | null;
  status: 'ok' | 'nicht-lesbar';
  grund?: string;
  library: string;
  typ: string;
  fach: string;
  schulstufe: string;
  tags: string;
  eigeneApp: boolean;
  medien: MediumErgebnis[];
  ampel: Ampel | null; // null = nur Text
  mehrwert: string[];
  /** Ab N Mehrwert-Indizien: „Mehrwert?“ – kommt ins Prüf-Paket (Vorschlag C1). */
  mehrwertVerdacht?: boolean;
  /** Metadaten der ganzen App (Lizenz neben dem Titel) und ihre Bewertung */
  metadaten?: AppMetadaten;
  metaBewertung?: MetaBewertung;
  /** Extremismus-Verdacht (Wortliste): nur Treffer zum Ansehen, nie eine Einstufung */
  extremismus?: { treffer: ExTreffer[] };
}

const RANG: Record<string, number> = { rot: 3, gelb: 2, gruen: 1 };
/** Schlechtere der beiden Ampeln (null = nur Text / nichts). */
export const schlechtere = (a: Ampel | null, b: Ampel | null): Ampel | null => ((RANG[a ?? ''] ?? 0) >= (RANG[b ?? ''] ?? 0) ? a : b);

export interface LaufErgebnis {
  start: Date;
  abDatum: Date | null;
  anzahlGewuenscht: number;
  apps: AppErgebnis[];
  nichtLesbar: AppErgebnis[];
  /** neuestes „Aktualisiert“ der geprüften Apps = Vorschlag für „angeschaut bis“ */
  angeschautBis: Date | null;
  uebersprungenNichtVeroeffentlicht: number;
  abgebrochen: boolean;
  listeDoku: string[];
}

export function bildUrl(id: string, pfad: string): string {
  return `${BASIS}/sites/default/files/h5p/content/${id}/${encodeURI(pfad)}`;
}
export const appLink = (id: string) => `${BASIS}/apps/${id}`;
const dateiNameVon = (pfad: string) => decodeURIComponent(pfad.split('/').pop() ?? pfad);

/** Liste lesen: nur Veröffentlichte, H5P; nach „Aktualisiert“ absteigend, Seiten per Pager. */
export async function sammleKandidaten(o: LaufOptionen): Promise<{ zeilen: ListeZeile[]; uebersprungen: number; doku: string[] }> {
  const lo: LesenOptionen = { signal: o.signal, fetchImpl: o.fetchImpl, pauseMs: o.pauseMs };
  const doku: string[] = [];
  let url = `${BASIS}/admin/content`;
  let html = await fetchLesen(url, lo);
  let seite = parseListe(html, url);
  if (seite.sortierLink) {
    const sortiert = absteigend(seite.sortierLink);
    doku.push(`Sortierlink im Tabellenkopf: ${seite.sortierLink} → verwendet: ${sortiert}`);
    url = sortiert;
    html = await fetchLesen(url, lo);
    seite = parseListe(html, url);
    if (aufsteigendErkannt(seite.zeilen)) {
      const u = new URL(url);
      for (const k of ['sort', 'order_dir', 'direction']) if (u.searchParams.has(k)) u.searchParams.set(k, u.searchParams.get(k) === 'desc' ? 'asc' : 'desc');
      doku.push('Reihenfolge war aufsteigend, Sortierrichtung umgekehrt.');
      url = u.href;
      html = await fetchLesen(url, lo);
      seite = parseListe(html, url);
    }
  } else {
    doku.push('Kein Sortierlink für „Aktualisiert“ im Tabellenkopf gefunden; Standardreihenfolge von /admin/content verwendet.');
  }
  const maxSeiten = o.maxSeiten ?? 700;
  const alle: ListeZeile[] = [];
  let uebersprungen = 0;
  let seiteNr = 1;
  for (;;) {
    o.onFortschritt?.({ phase: 'liste', aktuell: seiteNr, text: `Liste, Seite ${seiteNr} (${alle.length} gefunden)` });
    let ältesterAufSeite: Date | null = null;
    for (const z of seite.zeilen) {
      if (z.aktualisiert && (!ältesterAufSeite || z.aktualisiert < ältesterAufSeite)) ältesterAufSeite = z.aktualisiert;
      if (!z.veroeffentlicht) {
        uebersprungen++;
        continue;
      }
      if (z.typ && !/h5p/i.test(z.typ)) continue; // anderer Inhaltstyp
      if (o.abDatum && z.aktualisiert && z.aktualisiert < o.abDatum) continue;
      alle.push(z);
    }
    const genug = !o.abDatum && alle.length >= o.anzahl;
    const zuAlt = !!o.abDatum && !!ältesterAufSeite && ältesterAufSeite < o.abDatum;
    if (genug || zuAlt || !seite.weiter || seiteNr >= maxSeiten) break;
    if (o.signal?.aborted) break;
    url = seite.weiter;
    html = await fetchLesen(url, lo);
    seite = parseListe(html, url);
    seiteNr++;
    if (seite.zeilen.length === 0) break;
  }
  if (seiteNr >= maxSeiten) doku.push(`Seitenobergrenze (${maxSeiten}) erreicht.`);
  // Auswahl: ohne Datum die neuesten N; mit Datum die ältesten N ab dem Datum (lückenloses Weitergehen)
  const nachDatum = (a: ListeZeile, b: ListeZeile) => (b.aktualisiert?.getTime() ?? 0) - (a.aktualisiert?.getTime() ?? 0);
  alle.sort(nachDatum);
  const ausgewaehlt = o.abDatum ? alle.slice(-o.anzahl) : alle.slice(0, o.anzahl);
  return { zeilen: ausgewaehlt, uebersprungen, doku };
}

/** Eine App einzeln prüfen (Fehler → Ergebnis „nicht lesbar“, Lauf läuft weiter). */
export async function pruefeApp(z: ListeZeile, o: LaufOptionen, vorgeladen?: string): Promise<AppErgebnis> {
  const basis: AppErgebnis = {
    id: z.id, link: appLink(z.id), titel: z.titel, autor: z.autor,
    aktualisiertText: z.aktualisiertText, aktualisiert: z.aktualisiert,
    status: 'ok', library: '', typ: '', fach: '', schulstufe: '', tags: '',
    eigeneApp: o.meineNamen.some((n) => n && n.toLowerCase() === z.autor.trim().toLowerCase()),
    medien: [], ampel: null, mehrwert: [],
  };
  const lo: LesenOptionen = { signal: o.signal, fetchImpl: o.fetchImpl };
  try {
    const html = vorgeladen ?? (await fetchLesen(appLink(z.id), lo));
    const s = parseAppSeite(html, z.id);
    basis.titel = s.titel || z.titel;
    basis.library = s.library;
    basis.typ = typKurz(s.library);
    basis.fach = s.fach;
    basis.schulstufe = s.schulstufe;
    basis.tags = s.tags;
    basis.extremismus = { treffer: verdachtInApp(basis.titel, s.tags, s.content) };
    const exVerdacht = hatVerdacht(basis);
    const medien = findeMedien(s.content, s.library);
    const max = o.maxBildBytes ?? 8 * 1024 * 1024;
    let nr = 0;
    for (const m of medien) {
      nr++;
      const e: MediumErgebnis = {
        nr, medium: m, bewertung: bewerteMedium(m, o.regeln),
        url: m.externHost ? '' : bildUrl(z.id, m.pfad),
        dateiname: m.externHost ? m.pfad : dateiNameVon(m.pfad),
        bytesGroesse: 0, zuGross: false,
      };
      if ((o.bilder ?? true) && m.klasse === 'bild' && !m.externHost && (e.bewertung.ampel !== 'gruen' || (exVerdacht && nr <= 12))) {
        try {
          const bytes = await fetchLesenBinaer(e.url, { ...lo, maxBytes: max });
          e.bytesGroesse = bytes.length;
          e.daten = bytes;
          e.vorschau = await vorschau(bytes, e.dateiname);
        } catch (err) {
          if (err instanceof LoginNoetigFehler || (err as Error).name === 'AbortError') throw err;
          if (err instanceof ZuGrossFehler) {
            e.zuGross = true;
            e.bytesGroesse = err.bytes;
            e.bewertung.hinweise.push(`Bilddatei größer als ${Math.round(max / 1048576)} MB, nicht geladen`);
          } else {
            e.fehler = (err as Error).message;
            e.bewertung.hinweise.push(`Bilddatei nicht lesbar: ${e.fehler}`);
          }
        }
      }
      basis.medien.push(e);
    }
    basis.mehrwert = mehrwertHinweise(
      { titel: basis.titel, library: s.library, content: s.content, fach: s.fach, schulstufe: s.schulstufe, tags: s.tags, anzahlBilder: medien.length },
      o.regeln,
    );
    basis.mehrwertVerdacht = mehrwertVerdacht(basis.mehrwert, o.regeln);
    basis.metadaten = s.metadaten;
    basis.metaBewertung = bewerteMetadaten(s.metadaten);
    basis.ampel = schlechtere(appAmpel(basis.medien.map((x) => x.bewertung)), basis.metaBewertung.ampel);
  } catch (err) {
    if (err instanceof LoginNoetigFehler || (err as Error).name === 'AbortError') throw err;
    basis.status = 'nicht-lesbar';
    basis.grund = err instanceof KeineH5PDatenFehler ? err.message
      : err instanceof HttpFehler && err.status === 404 ? 'App nicht mehr vorhanden (HTTP 404, vermutlich gelöscht)'
      : `nicht lesbar: ${(err as Error).message}`;
  }
  return basis;
}

export async function fuehreLaufAus(o: LaufOptionen): Promise<LaufErgebnis> {
  const start = new Date();
  const ergebnis: LaufErgebnis = {
    start, abDatum: o.abDatum, anzahlGewuenscht: o.anzahl, apps: [], nichtLesbar: [],
    angeschautBis: null, uebersprungenNichtVeroeffentlicht: 0, abgebrochen: false, listeDoku: [],
  };
  const { zeilen, uebersprungen, doku } = await sammleKandidaten(o);
  ergebnis.uebersprungenNichtVeroeffentlicht = uebersprungen;
  ergebnis.listeDoku = doku;
  let fertig = 0;
  const alle = await mitDrosselung(
    zeilen,
    async (z, i) => {
      o.onFortschritt?.({ phase: 'apps', aktuell: i + 1, gesamt: zeilen.length, id: z.id, text: `App ${i + 1} von ${zeilen.length} (ID ${z.id})` });
      const a = await pruefeApp(z, o);
      fertig++;
      return a;
    },
    { parallel: 2, pauseMs: o.pauseMs ?? 300, signal: o.signal },
  );
  const gelesen = alle.filter(Boolean);
  ergebnis.abgebrochen = !!o.signal?.aborted || gelesen.length < zeilen.length;
  ergebnis.apps = gelesen.filter((a) => a.status === 'ok');
  ergebnis.nichtLesbar = gelesen.filter((a) => a.status !== 'ok');

  const daten = [...ergebnis.apps, ...ergebnis.nichtLesbar].map((a) => a.aktualisiert).filter((d): d is Date => !!d);
  ergebnis.angeschautBis = daten.length ? new Date(Math.max(...daten.map((d) => d.getTime()))) : null;
  o.onFortschritt?.({ phase: 'fertig', text: 'Fertig' });
  return ergebnis;
}
