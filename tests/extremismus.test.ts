import { describe, expect, it } from 'vitest';
import { sucheVerdacht, alleEintraege } from '../lib/extremismus';
import { parseStand, serialisiereStand, standText, faelligAm, istFaellig, istOfflineCode, heuteIso, fristText } from '../lib/stand';
import { erstellePlan, parseEntscheidungen } from '../lib/entscheidung';
import { ordneIds } from '../lib/straenge';

const b = (t: string) => sucheVerdacht(t).map((x) => x.begriff);

describe('Wortliste', () => {
  it('findet Begriffe mit Fundstelle, auch Beugungen', () => {
    const r = sucheVerdacht('Der Text enthält die Volksverräter-Parole in der Mitte eines Satzes.');
    expect(r[0].begriff).toBe('volksverräter');
    expect(r[0].stelle).toContain('Parole');
    expect(b('Ein Untermensch? Untermenschen gibt es nicht.')).toContain('untermensch');
  });
  it('Zahlencodes nur mit Umfeld', () => {
    expect(b('Die molare Masse beträgt 88 g/mol.')).toEqual([]);
    expect(b('Er schrieb 88 und Heil darunter.')).toContain('88');
  });
  it('exakt: kein Treffer im Wortinneren', () => {
    expect(b('Das Wort Weltrekord und Misisis')).toEqual([]);
    expect(b('ISIS im Nahen Osten')).toContain('isis');
    expect(b('Tod den Verrätern!')).toContain('tod den');
    expect(b('Tod denkt niemand')).not.toContain('tod den');
  });
  it('nahe-Bedingung', () => {
    expect(b('Wir müssen das Unkraut ausrotten.')).toEqual([]);
    expect(b('Sie wollen die Juden ausrotten.')).toContain('ausrotten');
  });
  it('harmloser Chemietext bleibt leer', () => {
    expect(b('Natriumchlorid löst sich in Wasser; die Titration von Salzsäure mit Natronlauge ergibt einen Neutralpunkt.')).toEqual([]);
  });
  it('Liste ist gefüllt', () => expect(alleEintraege().length).toBeGreaterThan(100));
});

describe('Alarm-Codes im Stand', () => {
  const text = 'ZPS1\nKOMPLETT 5\nAKTUELL -\nGEPRUEFT 1 0\nAUSSTEHEND\n11 EX 2026-10-23 111\n12 E1 2026-10-23 222';
  it('parst, serialisiert und liest ZPS2 zurück', () => {
    const s = parseStand(text);
    expect(s.ausstehend.map((e) => e.code)).toEqual(['EX', 'E1']);
    expect(parseStand(serialisiereStand(s)).ausstehend.length).toBe(2);
    s.ausstehend[0].notiz = 'Hetze gegen Gruppe in Aufgabe 3';
    const z2 = parseStand(standText(s));
    expect(z2.ausstehend.map((e) => e.code)).toEqual(['EX', 'E1']);
    expect(z2.ausstehend[0].notiz).toBe('Hetze gegen Gruppe in Aufgabe 3');
  });
  it('immer fällig, keine Frist', () => {
    const e = parseStand(text).ausstehend[0];
    expect(faelligAm(e)).toBe('2026-10-23');
    expect(istFaellig(e, new Date('2026-10-23T12:00:00'))).toBe(true);
    expect(fristText(e)).toContain('ALARM');
    expect(istOfflineCode('E1')).toBe(true);
    expect(istOfflineCode('EX')).toBe(false);
  });
  it('Reihenfolge: Alarm zuerst', () => {
    const s = parseStand(text);
    expect(ordneIds(s, ['11', '12', '30'], ['40', '50'], []).slice(0, 2)).toEqual(['11', '12']);
    const ex = { id: '50', extremismus: { treffer: [{ begriff: 'x', gruppe: '', stelle: '' }] } } as never;
    expect(ordneIds(s, ['30'], ['40', '50'], [ex])).toEqual(['11', '12', '50', '30', '40']);
  });
});

describe('Entscheidungen EX/E1/E2/OK', () => {
  const stand = parseStand('ZPS1\nKOMPLETT 5\nAKTUELL -\nGEPRUEFT 1 0\nAUSSTEHEND\n12 E1 2026-10-23 222');
  const zu = async (id: string) => ({ id, vorhanden: true, veroeffentlicht: false, stempel: 222, titel: '', autor: '', uid: '' });
  const j = (code: string, id = '12') => parseEntscheidungen(JSON.stringify({ schema: 'zps-entscheidung-1', paket: 'p', entscheidungen: [{ id, code }] }));
  it('Ex (auch klein geschrieben) = nur Stand', async () => {
    const p = await erstellePlan(parseEntscheidungen(JSON.stringify({ schema: 'zps-entscheidung-1', paket: 'p', entscheidungen: [{ id: '9', code: 'Ex', notiz: 'x' }] })), ['9'], stand, zu);
    expect(p[0]).toMatchObject({ code: 'EX', aktion: 'nur-stand' });
  });
  it('E1 = offline, E2 = löschen ohne Vorstufe', async () => {
    expect((await erstellePlan(j('E1', '9'), ['9'], stand, zu))[0].aktion).toBe('offline');
    expect((await erstellePlan(j('E2', '9'), ['9'], stand, zu))[0].aktion).toBe('loeschen');
  });
  it('OK nach E1 = wieder online, sonst nur Stand entfernen', async () => {
    expect((await erstellePlan(j('OK'), ['12'], stand, zu))[0].aktion).toBe('online');
    expect((await erstellePlan(j('OK', '9'), ['9'], stand, zu))[0].aktion).toBe('stand-entfernen');
  });
  it('kein Feedback bei Alarm-Codes', () => {
    expect(() => parseEntscheidungen(JSON.stringify({ schema: 'zps-entscheidung-1', paket: 'p', entscheidungen: [{ id: '1', code: 'E1', feedback: 'Hallo' }] }))).toThrow();
  });
});

describe('Begleitwörter als ganzes Wort (0.14.0)', () => {
  it('18 schlägt nicht an, wenn „ah“ nur in Jahr/Zahl/nahe steckt', () => {
    expect(sucheVerdacht('Ab dem Jahr 18 nach der Zahl, nahe 18 Grad').map((t) => t.begriff)).not.toContain('18');
  });
  it('18 schlägt mit echtem Begleitwort an', () => {
    expect(sucheVerdacht('Gruß an die Kameradschaft 18').map((t) => t.begriff)).toContain('18');
    expect(sucheVerdacht('AH 18 forever').map((t) => t.begriff)).toContain('18');
  });
  it('lange Begleitwörter dürfen Endungen haben', () => {
    expect(sucheVerdacht('Hitlers Zahl 18').map((t) => t.begriff)).toContain('18');
  });
});
