import { describe, expect, it } from 'vitest';
import { anbieterHtml, anbieterText, ergaenze, entferne, parseAnbieter, pruefeEintrag, setzeAnbieterInBeschreibung, standardAnbieter, wendeAnbieterAn } from '../lib/anbieter';
import { parseEntscheidungen } from '../lib/entscheidung';
import { STANDARD_REGELN } from '../lib/regeln';
import { bewerteMedium } from '../lib/ampel';

const roh = (html: string) => html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>\s*<p>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&');

describe('Anbieterlisten', () => {
  it('Standardliste rundet über Text und HTML', () => {
    const l = standardAnbieter(STANDARD_REGELN);
    const t = anbieterText(l);
    const p = parseAnbieter(t)!;
    expect(p.warnungen).toEqual([]);
    expect(anbieterText(p)).toBe(t);
    const p2 = parseAnbieter(roh(anbieterHtml(l)))!;
    expect(anbieterText(p2)).toBe(t);
    expect(p.eintraege.find((e) => e.begriff === 'pngtree')?.gruppe).toBe('eigen');
  });
  it('Handeintrag mit URL, Groß/Klein, Leerzeilen und Fehlerzeile', () => {
    const t = `Einleitung\n▼ ANBIETER POSITIV ▼\nhttps://www.PxHere.com/; CC0\n\n▲ ENDE ANBIETER POSITIV ▲\n▼ ANBIETER NEGATIV ▼\nEigene Lizenz (nie CC):\npngtree.com; nie CC\nBezahl-Agenturen:\nshutterstock\n<<kaputt>>\nVerlage und Schulbuch-Plattformen:\nklett\n▲ ENDE ANBIETER NEGATIV ▲\n▼ STAND …`;
    const l = parseAnbieter(t)!;
    expect(l.eintraege.map((e) => `${e.gruppe}:${e.begriff}`)).toEqual(['positiv:pxhere.com', 'eigen:pngtree.com', 'bezahl:shutterstock', 'verlag:klett']);
    expect(l.warnungen.length).toBe(1);
  });
  it('ohne Blöcke: null', () => expect(parseAnbieter('nur Stand')).toBeNull());
  it('Einfügen vor dem Stand, Ersetzen ohne Verlust des Stands', () => {
    const html = '<p>Hallo Admins</p><p><strong>▼ STAND – wird …</strong></p><p>Format: ZPS2</p>';
    const l = standardAnbieter(STANDARD_REGELN);
    const h1 = setzeAnbieterInBeschreibung(html, l);
    expect(h1.startsWith('<p>Hallo Admins</p><p><strong>▼ ANBIETER POSITIV')).toBe(true);
    expect(h1.endsWith('<p><strong>▼ STAND – wird …</strong></p><p>Format: ZPS2</p>')).toBe(true);
    ergaenze(l, [pruefeEintrag({ begriff: 'freepik.com', gruppe: 'eigen' })]);
    const h2 = setzeAnbieterInBeschreibung(h1, l);
    expect(h2.match(/ANBIETER POSITIV ▼/g)!.length).toBe(1);
    expect(h2).toContain('freepik.com');
    expect(h2.endsWith('<p>Format: ZPS2</p>')).toBe(true);
    expect(() => setzeAnbieterInBeschreibung('<p>▼ ANBIETER POSITIV ▼</p>', l)).toThrow();
  });
  it('ergänzen verschiebt und entfernen', () => {
    const l = standardAnbieter(STANDARD_REGELN);
    expect(ergaenze(l, [pruefeEintrag({ begriff: 'pixabay', gruppe: 'eigen', hinweis: 'x' })])).toEqual(['pixabay: Hinweis geändert']);
    expect(ergaenze(l, [pruefeEintrag({ begriff: 'flickr.com', gruppe: 'eigen' })])[0]).toContain('nach negativ');
    expect(entferne(l, 'FLICKR.com')).toBe(true);
    expect(() => pruefeEintrag({ begriff: 'x', gruppe: 'gut' })).toThrow();
  });
  it('Regeln übernehmen die Liste (Ampel rot bei neuem Negativ-Anbieter)', () => {
    const l = standardAnbieter(STANDARD_REGELN);
    ergaenze(l, [pruefeEintrag({ begriff: 'freepik.com', gruppe: 'eigen' })]);
    const r = wendeAnbieterAn(STANDARD_REGELN, l);
    expect(r.eigenLizenzAnbieter).toContain('freepik.com');
    expect(Object.keys(r.offeneQuellen)).toContain('commons.wikimedia.org');
    const rechte = { license: 'CC BY', version: '4.0', author: 'xy', source: 'https://www.freepik.com/free-vector/abc_123.htm', title: 'Bild' };
    const m: any = { klasse: 'bild', pfad: 'images/a.png', besitzerLibrary: 'H5P.Image 1.1', besitzerTyp: 'H5P.Image', rechteQuelle: 'metadata', rechte, hinweise: [] };
    expect(bewerteMedium(m, r).ampel).toBe('rot');
    expect(bewerteMedium(m, STANDARD_REGELN).ampel).not.toBe('rot');
  });
  it('Entscheidungs-JSON mit anbieterNeu, auch ohne Entscheidungen', () => {
    const j = parseEntscheidungen(JSON.stringify({ schema: 'zps-entscheidung-1', paket: 'p', entscheidungen: [], anbieterNeu: [{ begriff: 'https://pngtree.com/', gruppe: 'eigen', hinweis: 'nie CC' }] }));
    expect(j.anbieterNeu).toEqual([{ begriff: 'pngtree.com', gruppe: 'eigen', hinweis: 'nie CC' }]);
    expect(() => parseEntscheidungen(JSON.stringify({ schema: 'zps-entscheidung-1', paket: 'p', entscheidungen: [], anbieterNeu: [{ begriff: 'a.de', gruppe: 'falsch' }] }))).toThrow();
    expect(() => parseEntscheidungen(JSON.stringify({ schema: 'zps-entscheidung-1', paket: 'p', entscheidungen: [] }))).toThrow();
  });
});

import { erkennung, kompakt, mitSignatur, mitZeilenumbruechen, textZuHtml } from '../lib/feedback';
describe('Feedback', () => {
  const text = 'Hallo,\n\nvielen Dank für deine App! Das Bild „Wald“ stammt von Pixabay und steht nicht unter CC.\n\nInfos: https://apps.zum.de/faq-urheberrecht';
  it('Text → HTML: nur <p>, kein Link-Tag, escaped', () => {
    const h = textZuHtml(text + '\n\n<b>x</b>');
    expect(h).toContain('<p>Hallo,</p>');
    expect(h).toContain('<p>Infos: https://apps.zum.de/faq-urheberrecht</p>');
    expect(h).not.toMatch(/<a |<br|<span|<em/);
    expect(h).toContain('&lt;b&gt;x&lt;/b&gt;');
  });
  it('Erkennung trifft den gerenderten Kommentar (ohne Leerzeichen zwischen Absätzen)', () => {
    const gerendert = textZuHtml(text).replace(/<[^>]+>/g, '');
    expect(kompakt(gerendert)).toContain(erkennung(text));
    expect(erkennung(text).length).toBe(40);
  });
  it('Signatur nur einmal', () => {
    expect(mitSignatur('Hallo', 'Arne Spielhoff')).toContain('Viele Grüße, Arne Spielhoff vom Admin-Team von ZUMApps');
    expect(mitSignatur('Hallo\n\nViele Grüße, Admin-Team', 'X')).toBe('Hallo\n\nViele Grüße, Admin-Team');
  });
  it('JSON: Feedback nicht bei Lösch-Codes', () => {
    const j = parseEntscheidungen(JSON.stringify({ schema: 'zps-entscheidung-1', paket: 'p', entscheidungen: [{ id: '48635', code: 'A1', notiz: 'Pixabay', feedback: 'Hallo\r\n\r\nText' }] }));
    expect(j.entscheidungen[0].feedback).toBe('Hallo\n\nText');
    expect(() => parseEntscheidungen(JSON.stringify({ schema: 'zps-entscheidung-1', paket: 'p', entscheidungen: [{ id: '1', code: 'A3', feedback: 'x' }] }))).toThrow();
  });
});
describe('FAQ-Zeile', () => {
  it('Umbruch vor Infos-Link', () => {
    expect(textZuHtml('Bitte bis 1.12. anpassen. Infos: https://apps.zum.de/faq-urheberrecht')).toBe('<p>Bitte bis 1.12. anpassen.</p><p>Infos: https://apps.zum.de/faq-urheberrecht</p>');
    expect(textZuHtml('Text\nInfos: https://apps.zum.de/faq-urheberrecht')).toBe('<p>Text</p><p>Infos: https://apps.zum.de/faq-urheberrecht</p>');
    expect(mitZeilenumbruechen('<p>a</p><p>b</p>')).toBe('<p>a</p>\n\n<p>b</p>');
  });
});
