import type { Regeln } from './typen';

const OHNE_TEXT_SCHLUESSEL = new Set([
  'path', 'mime', 'library', 'subContentId', 'copyright', 'metadata', 'license', 'licenseVersion',
  'contentType', 'extraTitle', 'authors', 'changes', 'source', 'width', 'height', 'fieldName', 'id',
]);

function entferneTags(s: string): string {
  return s
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/** Sammelt freien Text aus der content.json (ohne Metadaten, Pfade, Lizenzfelder, Koordinaten). */
export function sammleText(content: unknown): string {
  const teile: string[] = [];
  const gehe = (k: unknown) => {
    if (typeof k === 'string') {
      const t = entferneTags(k);
      if (t.length < 2) return;
      if (/^[\w./-]+\.(png|jpe?g|gif|svg|webp|mp3|mp4|webm|ogg|wav)$/i.test(t)) return;
      if (/^https?:\/\//i.test(t)) return;
      if (/^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(t)) return;
      teile.push(t);
    } else if (Array.isArray(k)) {
      k.forEach(gehe);
    } else if (typeof k === 'object' && k !== null) {
      for (const [key, v] of Object.entries(k)) {
        if (OHNE_TEXT_SCHLUESSEL.has(key)) continue;
        gehe(v);
      }
    }
  };
  gehe(content);
  return teile.join(' ');
}

export function typKurz(library: string): string {
  return (library.split(/\s+/)[0] ?? '').replace(/^H5P\./, '');
}

export interface MehrwertEingabe {
  titel: string;
  library: string;
  content: unknown;
  fach: string;
  schulstufe: string;
  tags: string;
  anzahlBilder: number;
}

/** Nur Hinweise (Indizien), nie Auslöser einer Ampel. */
export function mehrwertHinweise(e: MehrwertEingabe, regeln: Regeln): string[] {
  const h: string[] = [];
  const typ = typKurz(e.library);
  const titel = e.titel.trim().toLowerCase();
  if (regeln.mehrwert.generischeTitel.includes(titel) || titel === typ.toLowerCase()) {
    h.push(`generischer Titel („${e.titel.trim()}“)`);
  }
  const text = sammleText(e.content);
  const tl = text.toLowerCase();
  const platz = regeln.mehrwert.platzhalterTexte.filter((p) => tl.includes(p.toLowerCase()));
  if (platz.length) h.push(`Platzhaltertext („${platz.join('“, „')}“)`);
  if (!e.fach.trim() && !e.schulstufe.trim() && !e.tags.trim()) h.push('keine Zuordnung (kein Fach, keine Schulstufe, keine Tags)');
  // Textmenge nur bei Typen mit freiem Text (bei Listen-Typen stehen die Texte in Listen)
  if (regeln.mehrwert.freiTextTypen.includes(typ) && text.length < regeln.mehrwert.wenigTextZeichen) {
    h.push(`sehr wenig Text (${text.length} Zeichen)`);
  }
  for (const x of mengenIndizien(e.library, e.content, regeln)) h.push(x);
  return h;
}

/** Schlüssel, unter denen in H5P der eigentliche Inhalt steht (nicht die UI-Beschriftungen). */
const INHALT_SCHLUESSEL = new Set([
  'text', 'textField', 'question', 'questions', 'answer', 'answers', 'alternatives', 'words', 'wordList',
  'statement', 'statements', 'summary', 'summaries', 'tip', 'clue', 'term', 'definition', 'header', 'title', 'label',
]);

/** Nur Inhaltstext (ohne UI-Texte wie „Überprüfen“, „Lösung anzeigen“, Feedback-Bausteine). */
export function sammleInhalt(content: unknown): string {
  const teile: string[] = [];
  const nimm = (v: unknown) => {
    if (typeof v === 'string') {
      const t = entferneTags(v);
      if (t.length >= 2 && !/^https?:\/\//i.test(t)) teile.push(t);
    } else if (Array.isArray(v)) v.forEach(nimm);
    else if (typeof v === 'object' && v !== null) gehe(v);
  };
  const gehe = (k: unknown) => {
    if (Array.isArray(k)) { k.forEach(gehe); return; }
    if (typeof k !== 'object' || k === null) return;
    for (const [key, v] of Object.entries(k)) {
      if (OHNE_TEXT_SCHLUESSEL.has(key) || key === 'l10n' || key === 'UI' || key === 'a11y' || key === 'behaviour' || key === 'overallFeedback') continue;
      if (INHALT_SCHLUESSEL.has(key)) nimm(v);
      else gehe(v);
    }
  };
  gehe(content);
  return teile.join(' ');
}

const laenge = (v: unknown) => (Array.isArray(v) ? v.length : 0);
const sterne = (s: unknown) => (typeof s === 'string' ? (s.match(/\*[^*\n]+\*/g) ?? []).length : 0);

/** Anzahl der Aufgaben/Elemente je Inhaltstyp; null = Typ wird nicht gezählt. */
export function zaehleAufgaben(typ: string, c: any): { anzahl: number; was: string } | null {
  if (!c || typeof c !== 'object') return null;
  switch (typ) {
    case 'DragText': return { anzahl: sterne(c.textField), was: 'Lücke(n)' };
    case 'MarkTheWords': return { anzahl: sterne(c.textField), was: 'markierbare(s) Wort/Wörter' };
    case 'Blanks': return { anzahl: (c.questions ?? []).reduce((n: number, q: unknown) => n + sterne(q), 0), was: 'Lücke(n)' };
    case 'QuestionSet': return { anzahl: laenge(c.questions), was: 'Frage(n)' };
    case 'SingleChoiceSet': return { anzahl: laenge(c.choices), was: 'Frage(n)' };
    case 'MemoryGame': return { anzahl: laenge(c.cards), was: 'Kartenpaar(e)' };
    case 'Dialogcards': case 'DialogCards': return { anzahl: laenge(c.dialogs), was: 'Karte(n)' };
    case 'Flashcards': return { anzahl: laenge(c.cards), was: 'Karte(n)' };
    case 'Summary': return { anzahl: laenge(c.summaries), was: 'Aussage(n)' };
    case 'Crossword': return { anzahl: laenge(c.words), was: 'Wort/Wörter' };
    case 'FindTheWords': return { anzahl: typeof c.wordList === 'string' ? c.wordList.split(',').filter((w: string) => w.trim()).length : 0, was: 'Wort/Wörter' };
    case 'DragQuestion': return { anzahl: laenge(c.question?.task?.dropZones), was: 'Ablagefeld(er)' };
    case 'ImageHotspots': return { anzahl: laenge(c.hotspots), was: 'Hotspot(s)' };
    case 'CoursePresentation': return { anzahl: laenge(c.presentation?.slides), was: 'Folie(n)' };
    case 'InteractiveBook': return { anzahl: laenge(c.chapters), was: 'Kapitel' };
    case 'Column': return { anzahl: laenge(c.content), was: 'Element(e)' };
    case 'Accordion': return { anzahl: laenge(c.panels), was: 'Abschnitt(e)' };
    default: return null;
  }
}

/** Stärkere Mengen-Indizien (A: zu wenige Aufgaben, B: kaum Inhalt). */
export function mengenIndizien(library: string, content: unknown, regeln: Regeln): string[] {
  const m = regeln.mehrwert;
  const minAufgaben = m.aufgabenMin ?? 3;
  const minInhalt = m.inhaltMinZeichen ?? 80;
  const h: string[] = [];
  const z = zaehleAufgaben(typKurz(library), content);
  if (z && z.anzahl < minAufgaben) h.push(`wenige Aufgaben (${z.anzahl} ${z.was})`);
  const inhalt = sammleInhalt(content);
  if (inhalt.length < minInhalt) h.push(`kaum Inhalt (${inhalt.length} Zeichen ohne Bedientexte)`);
  return h;
}

const STARK = /^(wenige Aufgaben|kaum Inhalt|Platzhaltertext|generischer Titel)/;

/** Verdacht „Mehrwert?“: ab N Indizien, davon mindestens eines stark (Menge, Platzhalter, generischer Titel).
 *  Dann kommt die App ins Prüf-Paket (Vorschlag C1, Entscheidung beim Admin). Schwache Indizien allein
 *  („keine Zuordnung“, „sehr wenig Text“) reichen nicht. */
export function mehrwertVerdacht(hinweise: string[], regeln: Regeln): boolean {
  return hinweise.length >= (regeln.mehrwert.verdachtAbIndizien ?? 2) && hinweise.some((h) => STARK.test(h));
}
