/**
 * Anbieterlisten (positiv/negativ) in der Aufgabenbeschreibung der Stand-App.
 * Stehen VOR dem Stand-Block (der Stand wird beim Schreiben bis zum Ende ersetzt).
 * Format je Zeile: „begriff; Hinweis“ (Hinweis optional). Negativ-Liste mit drei Unterüberschriften.
 * Reine Textfunktionen (ohne DOM), damit sie testbar sind.
 */
import type { Regeln } from './typen';

export type Gruppe = 'positiv' | 'eigen' | 'bezahl' | 'verlag';
export const GRUPPEN: Gruppe[] = ['positiv', 'eigen', 'bezahl', 'verlag'];
export interface AnbieterEintrag { begriff: string; hinweis: string; gruppe: Gruppe }
export interface AnbieterListe { eintraege: AnbieterEintrag[]; warnungen: string[]; quelle: 'stand-app' | 'eingebaut' }

export const POS_START = '▼ ANBIETER POSITIV ▼';
export const POS_ENDE = '▲ ENDE ANBIETER POSITIV ▲';
export const NEG_START = '▼ ANBIETER NEGATIV ▼';
export const NEG_ENDE = '▲ ENDE ANBIETER NEGATIV ▲';
export const UEBERSCHRIFT: Record<Exclude<Gruppe, 'positiv'>, string> = {
  eigen: 'Eigene Lizenz (nie CC):',
  bezahl: 'Bezahl-Agenturen:',
  verlag: 'Verlage und Schulbuch-Plattformen:',
};
export const GRUPPEN_NAME: Record<Gruppe, string> = { positiv: 'positiv', eigen: 'negativ – eigene Lizenz', bezahl: 'negativ – Bezahl-Agentur', verlag: 'negativ – Verlag' };

/** Begriff vereinheitlichen: klein, ohne Protokoll und www., ohne Schrägstrich am Ende (außer bei Pfaden wie apps.zum.de/apps/). */
export function normalisiere(b: string): string {
  let t = b.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '');
  if (!t.includes('/') || t.split('/').filter(Boolean).length === 1) t = t.replace(/\/+$/, '');
  return t;
}
export const begriffGueltig = (b: string) => /^[a-z0-9äöüß][a-z0-9äöüß.\- /]{1,59}$/.test(b);
const saubererHinweis = (h: string) => h.replace(/[\r\n]+/g, ' ').replace(/;/g, ',').replace(/\s+/g, ' ').trim().slice(0, 120);

const STANDARD_HINWEISE: Record<string, string> = {
  pixabay: 'vor 01.01.2019 CC0 (nur B1), danach Pixabay-Lizenz, nie CC',
  pngtree: 'Pngtree-Lizenz, nie CC',
  canva: 'Canva-Lizenz, eigene Zeichnung/KI: App-URL als Quelle',
};

/** Eingebaute Liste aus regeln.json (Rückfall und Vorlage zum Anlegen). */
export function standardAnbieter(r: Regeln): AnbieterListe {
  const e: AnbieterEintrag[] = [
    ...Object.entries(r.offeneQuellen).map(([b, h]) => ({ begriff: b, hinweis: h, gruppe: 'positiv' as const })),
    { begriff: 'apps.zum.de/apps/', hinweis: 'eigenes Werk oder KI-Bild mit App-ID', gruppe: 'positiv' },
    ...r.eigenLizenzAnbieter.map((b) => ({ begriff: b, hinweis: STANDARD_HINWEISE[b] ?? '', gruppe: 'eigen' as const })),
    ...r.bezahlAnbieter.map((b) => ({ begriff: b, hinweis: '', gruppe: 'bezahl' as const })),
    ...r.verlageUndPlattformen.map((b) => ({ begriff: b, hinweis: '', gruppe: 'verlag' as const })),
  ];
  return { eintraege: e.map((x) => ({ ...x, begriff: normalisiere(x.begriff), hinweis: saubererHinweis(x.hinweis) })), warnungen: [], quelle: 'eingebaut' };
}

/** Liest die beiden Blöcke aus dem Text der Aufgabenbeschreibung. null, wenn keiner da ist. */
export function parseAnbieter(text: string): AnbieterListe | null {
  const z = text.split(/\r?\n/).map((s) => s.replace(/ /g, ' ').trim());
  const iPos = z.findIndex((l) => l.startsWith(POS_START));
  const iNeg = z.findIndex((l) => l.startsWith(NEG_START));
  if (iPos < 0 && iNeg < 0) return null;
  const liste: AnbieterListe = { eintraege: [], warnungen: [], quelle: 'stand-app' };
  const gesehen = new Set<string>();
  const block = (start: number, ende: string, neg: boolean) => {
    if (start < 0) {
      liste.warnungen.push(`Block „${neg ? NEG_START : POS_START}“ fehlt.`);
      return;
    }
    let gruppe: Gruppe | null = neg ? null : 'positiv';
    let i = start + 1;
    for (; i < z.length && !z[i].startsWith(ende); i++) {
      const l = z[i];
      if (!l) continue;
      if (neg) {
        const g = (Object.keys(UEBERSCHRIFT) as Array<keyof typeof UEBERSCHRIFT>).find((k) => l.toLowerCase().startsWith(UEBERSCHRIFT[k].split(' ')[0].toLowerCase()) && l.endsWith(':'));
        if (g) { gruppe = g; continue; }
      }
      if (l.endsWith(':') && !l.includes(';')) { liste.warnungen.push(`Unbekannte Überschrift übersprungen: ${l.slice(0, 60)}`); gruppe = neg ? null : gruppe; continue; }
      if (!gruppe) { liste.warnungen.push(`Zeile ohne Überschrift übersprungen: ${l.slice(0, 60)}`); continue; }
      const [roh, ...rest] = l.split(';');
      const begriff = normalisiere(roh);
      if (!begriffGueltig(begriff)) { liste.warnungen.push(`Ungültige Zeile übersprungen: ${l.slice(0, 60)}`); continue; }
      const k = `${gruppe}|${begriff}`;
      if (gesehen.has(k)) continue;
      gesehen.add(k);
      liste.eintraege.push({ begriff, hinweis: saubererHinweis(rest.join(';')), gruppe });
    }
    if (i >= z.length) liste.warnungen.push(`Endmarke „${ende}“ fehlt.`);
  };
  block(iPos, POS_ENDE, false);
  block(iNeg, NEG_ENDE, true);
  return liste;
}

const zeile = (e: AnbieterEintrag) => (e.hinweis ? `${e.begriff}; ${e.hinweis}` : e.begriff);

/** Blöcke als Zeilen (Text für Prompt/Backup und Grundlage für das HTML). */
export function anbieterZeilen(l: AnbieterListe): string[] {
  const z = [POS_START, ...l.eintraege.filter((e) => e.gruppe === 'positiv').map(zeile), POS_ENDE, NEG_START];
  for (const g of ['eigen', 'bezahl', 'verlag'] as const) {
    z.push(UEBERSCHRIFT[g], ...l.eintraege.filter((e) => e.gruppe === g).map(zeile));
  }
  z.push(NEG_ENDE);
  return z;
}
export const anbieterText = (l: AnbieterListe) => anbieterZeilen(l).join('\n');

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const istMarke = (t: string) => [POS_START, POS_ENDE, NEG_START, NEG_ENDE].includes(t);
const istUeberschrift = (t: string) => Object.values(UEBERSCHRIFT).includes(t);

export function anbieterHtml(l: AnbieterListe): string {
  const teile: string[] = [];
  let absatz: string[] = [];
  const flush = () => { if (absatz.length) teile.push(`<p>${absatz.join('<br>')}</p>`); absatz = []; };
  for (const t of anbieterZeilen(l)) {
    if (istMarke(t)) { flush(); teile.push(`<p><strong>${esc(t)}</strong></p>`); }
    else if (istUeberschrift(t)) { flush(); absatz.push(`<strong>${esc(t)}</strong>`); }
    else absatz.push(esc(t));
  }
  flush();
  return teile.join('');
}

/**
 * Ersetzt die Anbieterblöcke in der Aufgabenbeschreibung (HTML) oder fügt sie direkt vor dem Stand-Block ein.
 * Text der Admins davor bleibt erhalten.
 */
export function setzeAnbieterInBeschreibung(html: string, l: AnbieterListe): string {
  const neu = anbieterHtml(l);
  const a = html.indexOf('▼ ANBIETER POSITIV');
  const b = html.indexOf('ENDE ANBIETER NEGATIV ▲');
  if (a >= 0 && b > a) {
    const start = html.lastIndexOf('<p', a);
    const endeP = html.indexOf('</p>', b);
    if (start >= 0 && endeP > 0) return html.slice(0, start) + neu + html.slice(endeP + 4);
  }
  if (a >= 0 || b >= 0) throw new Error('Anbieterblöcke in der Stand-App sind unvollständig (Marke fehlt). Bitte im Editor prüfen.');
  const m = /(<p\b[^>]*>)(\s|&nbsp;|<strong>|<b>)*▼ STAND/i.exec(html);
  if (m) return html.slice(0, m.index) + neu + html.slice(m.index);
  return html + neu;
}

/** Liste auf die Regeln anwenden: ersetzt die vier Anbieterlisten. Leere Gruppen behalten den eingebauten Stand nicht – leer ist leer. */
export function wendeAnbieterAn(r: Regeln, l: AnbieterListe): Regeln {
  const g = (x: Gruppe) => l.eintraege.filter((e) => e.gruppe === x);
  return {
    ...r,
    offeneQuellen: Object.fromEntries(g('positiv').map((e) => [e.begriff, e.hinweis || 'Lizenz auf der Quellseite abgleichen'])),
    eigenLizenzAnbieter: g('eigen').map((e) => e.begriff),
    bezahlAnbieter: g('bezahl').map((e) => e.begriff),
    verlageUndPlattformen: g('verlag').map((e) => e.begriff),
  };
}

/** Neue Einträge prüfen (aus JSON oder Eingabefeld). Wirft Error mit verständlicher Meldung. */
export function pruefeEintrag(x: any): AnbieterEintrag {
  const gruppe = String(x?.gruppe ?? '') as Gruppe;
  if (!GRUPPEN.includes(gruppe)) throw new Error(`Unbekannte Gruppe „${String(x?.gruppe).slice(0, 20)}“ (erlaubt: ${GRUPPEN.join(', ')}).`);
  const begriff = normalisiere(String(x?.begriff ?? ''));
  if (!begriffGueltig(begriff)) throw new Error(`Ungültiger Anbieter „${String(x?.begriff).slice(0, 40)}“.`);
  return { begriff, hinweis: saubererHinweis(String(x?.hinweis ?? '')), gruppe };
}

/** Fügt Einträge hinzu (gleicher Begriff in anderer Gruppe wird verschoben). Gibt die Änderungen zurück. */
export function ergaenze(l: AnbieterListe, neue: AnbieterEintrag[]): string[] {
  const aenderungen: string[] = [];
  for (const n of neue) {
    const alt = l.eintraege.find((e) => e.begriff === n.begriff);
    if (alt && alt.gruppe === n.gruppe) {
      if (n.hinweis && n.hinweis !== alt.hinweis) { alt.hinweis = n.hinweis; aenderungen.push(`${n.begriff}: Hinweis geändert`); }
      continue;
    }
    if (alt) { l.eintraege = l.eintraege.filter((e) => e !== alt); aenderungen.push(`${n.begriff}: von ${GRUPPEN_NAME[alt.gruppe]} nach ${GRUPPEN_NAME[n.gruppe]}`); }
    else aenderungen.push(`${n.begriff}: neu (${GRUPPEN_NAME[n.gruppe]})`);
    l.eintraege.push(n);
  }
  return aenderungen;
}

export function entferne(l: AnbieterListe, begriff: string): boolean {
  const b = normalisiere(begriff);
  const vor = l.eintraege.length;
  l.eintraege = l.eintraege.filter((e) => e.begriff !== b);
  return l.eintraege.length < vor;
}
