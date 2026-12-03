import { describe, expect, it } from 'vitest';
import { fetchLesen, fetchLesenBinaer, LoginNoetigFehler, NichtErlaubtFehler, pruefeAnfrage, ZuGrossFehler } from '../lib/fetch-lesen';
import { mehrwertHinweise, mehrwertVerdacht, sammleInhalt } from '../lib/mehrwert';
import { STANDARD_REGELN } from '../lib/regeln';

describe('Mehrwert (nur Hinweise)', () => {
  const basis = { titel: 'Zellaufbau', library: 'H5P.Column 1.18', content: { content: [{ content: { params: { text: '<p>' + 'Lorem ipsum '.repeat(2) + '</p>' } } }] }, fach: 'Biologie', schulstufe: 'Sek I', tags: 'Zelle', anzahlBilder: 0 };
  it('Platzhalter und wenig Text bei Typen mit freiem Text', () => {
    const h = mehrwertHinweise(basis, STANDARD_REGELN);
    expect(h.join(' ')).toMatch(/Platzhalter/);
    expect(h.join(' ')).toMatch(/sehr wenig Text/);
  });
  it('Lückentext: kein Mengenurteil, auch bei kurzem Text', () => {
    const h = mehrwertHinweise({ ...basis, library: 'H5P.Blanks 1.14', content: { questions: ['<p>Ein *Satz*.</p>'] } }, STANDARD_REGELN);
    expect(h.join(' ')).not.toMatch(/wenig Text/);
  });
  it('App 48634: DragText mit einer Lücke → Verdacht „Mehrwert?“', () => {
    const c = { taskDescription: 'Ziehe die Wörter in die richtigen Felder!', textField: 'Chemie ist *super*.', checkAnswer: 'Überprüfen', showSolution: 'Lösung anzeigen', overallFeedback: [{ from: 0, to: 100 }], behaviour: { enableRetry: true } };
    const h = mehrwertHinweise({ ...basis, titel: 'Chemie', library: 'H5P.DragText 1.10', content: c }, STANDARD_REGELN);
    expect(h.join(' ')).toMatch(/wenige Aufgaben \(1 Lücke/);
    expect(h.join(' ')).toMatch(/kaum Inhalt/);
    expect(sammleInhalt(c)).toBe('Chemie ist *super*.');
    expect(mehrwertVerdacht(h, STANDARD_REGELN)).toBe(true);
  });
  it('ordentlicher Lückentext: kein Verdacht', () => {
    const q = ['<p>Bei einer *chemischen Reaktion* entstehen *neue Stoffe* mit neuen Eigenschaften.</p>', '<p>Beim *Schmelzen* bleibt der Stoff *erhalten*, nur der *Aggregatzustand* ändert sich.</p>'];
    const h = mehrwertHinweise({ ...basis, library: 'H5P.Blanks 1.14', content: { questions: q } }, STANDARD_REGELN);
    expect(mehrwertVerdacht(h, STANDARD_REGELN)).toBe(false);
  });
  it('generischer Titel und keine Zuordnung', () => {
    const h = mehrwertHinweise({ ...basis, titel: 'Test', fach: '', schulstufe: '', tags: '' }, STANDARD_REGELN);
    expect(h.join(' ')).toMatch(/generischer Titel/);
    expect(h.join(' ')).toMatch(/keine Zuordnung/);
  });
});

describe('fetchLesen: einzige Netzfunktion', () => {
  it('lehnt andere Methoden ab', () => {
    for (const m of ['POST', 'PUT', 'DELETE', 'PATCH']) expect(() => pruefeAnfrage('https://apps.zum.de/apps/1', m)).toThrow(NichtErlaubtFehler);
  });
  it('lehnt andere Hosts, http, Zugangsdaten und Müll ab', () => {
    for (const u of ['https://example.org/', 'http://apps.zum.de/', 'https://apps.zum.de.evil.org/', 'https://user:pw@apps.zum.de/', 'nonsense', 'https://zum.de/'])
      expect(() => pruefeAnfrage(u)).toThrow(NichtErlaubtFehler);
  });
  it('erlaubt GET auf apps.zum.de', () => {
    expect(pruefeAnfrage('https://apps.zum.de/apps/48570').pathname).toBe('/apps/48570');
  });
  it('ruft bei verbotenem Ziel fetch gar nicht erst auf', async () => {
    let n = 0;
    const f = (async () => { n++; return new Response('x'); }) as typeof fetch;
    await expect(fetchLesen('https://example.org/', { fetchImpl: f })).rejects.toThrow(NichtErlaubtFehler);
    await expect(fetchLesen('https://apps.zum.de/apps/1', { fetchImpl: f, method: 'POST' })).rejects.toThrow(NichtErlaubtFehler);
    expect(n).toBe(0);
  });
  it('sendet nur GET mit Cookies', async () => {
    let init: RequestInit | undefined;
    const f = (async (_u: string, i?: RequestInit) => { init = i; return new Response('ok'); }) as unknown as typeof fetch;
    expect(await fetchLesen('https://apps.zum.de/apps/1', { fetchImpl: f })).toBe('ok');
    expect(init?.method).toBe('GET');
    expect(init?.credentials).toBe('include');
  });
  it('erkennt Weiterleitung auf /user/login', async () => {
    const f = (async () => { const r = new Response('login'); Object.defineProperty(r, 'url', { value: 'https://apps.zum.de/user/login?destination=/admin/content' }); return r; }) as unknown as typeof fetch;
    await expect(fetchLesen('https://apps.zum.de/admin/content', { fetchImpl: f })).rejects.toThrow(LoginNoetigFehler);
  });
  it('wiederholt bei 503 höchstens 3-mal und gibt dann auf', async () => {
    let n = 0;
    const f = (async () => { n++; return new Response('x', { status: 503 }); }) as unknown as typeof fetch;
    await expect(fetchLesen('https://apps.zum.de/apps/1', { fetchImpl: f, maxWiederholungen: 3, backoffMs: 1 })).rejects.toThrow(/HTTP 503/);
    expect(n).toBe(4);
  });
  it('meldet zu große Bilder, ohne sie zu laden', async () => {
    const f = (async () => new Response(new Uint8Array(10), { headers: { 'content-length': String(9 * 1024 * 1024) } })) as unknown as typeof fetch;
    await expect(fetchLesenBinaer('https://apps.zum.de/x.jpg', { fetchImpl: f })).rejects.toThrow(ZuGrossFehler);
  });
});
