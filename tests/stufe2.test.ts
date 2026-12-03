// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { leseZustand, loescheApp, offlineNehmen } from '../lib/aktionen';
import { erstellePlan, fuehrePlanAus, parseEntscheidungen } from '../lib/entscheidung';
import { NichtErlaubtFehler } from '../lib/fetch-lesen';
import { pruefeSchreibAnfrage, pruefeToggleAnfrage } from '../lib/schreiben';
import { aendereStand, faelligAm, istFaellig, leseStand, parseStand, serialisiereStand, standText, StandFormatFehler } from '../lib/stand';

// ---- einfacher Drupal-Server: Stand-App 48601, App 100 (veröffentlicht), App 101 (unveröffentlicht, wird gelöscht)
interface Node { status: boolean; changed: number; title: string; questions?: string[]; text?: string }
function server(start: Record<string, Node>) {
  const knoten = start;
  const log: string[] = [];
  const editForm = (id: string, n: Node) => {
    const params = JSON.stringify({ params: { questions: n.questions ?? [], text: n.text ?? '<p>Einleitung der Admins</p>' }, metadata: { title: n.title } });
    return `<html><body><form id="node-h5p-edit-form" method="post" action="/apps/${id}/edit">
      <input type="hidden" name="changed" value="${n.changed}"><input type="text" name="title[0][value]" value="${n.title}">
      <input type="hidden" name="field_h5p[0][h5p_content][parameters]" value='${params.replace(/'/g, '&#39;')}'>
      <input type="text" name="uid[0][target_id]" value="Anna (77)">
      <input type="submit" name="op" value="Speichern"><input type="submit" name="op" value="Vorschau"></form>
      <div class="gin-sticky-form-actions"><input form="node-h5p-edit-form" disabled="disabled" type="checkbox" name="status[value]" value="1"${n.status ? ' checked="checked"' : ''}></div></body></html>`;
  };
  const f = (async (u: string, init?: RequestInit) => {
    const url = new URL(u);
    const m = url.pathname.match(/^\/apps\/(\d+)(?:\/(edit|delete|toggleStatus))?$/);
    log.push(`${init?.method ?? 'GET'} ${url.pathname}`);
    if (url.pathname === '/user/77/edit') return new Response('<form><input name="mail" value="anna@example.org"></form>');
    if (!m) return new Response('nf', { status: 404 });
    const [, id, art = ''] = m;
    const n = knoten[id];
    if (!n) return new Response('nf', { status: 404 });
    if (art === 'toggleStatus') {
      if (url.searchParams.get('token') !== 'T' + id) return new Response('denied', { status: 403 });
      n.status = !n.status;
      n.changed += 5;
      return new Response('ok');
    }
    if (art === '') return new Response(`<html><body><a href="/apps/${id}/edit">Bearbeiten</a><a href="/apps/${id}/toggleStatus?token=T${id}">${n.status ? 'Veröffentlichung zurücknehmen' : 'Veröffentlichen'}</a></body></html>`);
    if (init?.method === 'POST') {
      const fd = init.body as FormData;
      if (art === 'delete') {
        delete knoten[id];
        return new Response('ok');
      }
      const p = JSON.parse(String(fd.get('field_h5p[0][h5p_content][parameters]')));
      if (Number(fd.get('changed')) !== n.changed) return new Response('<div role="alert">veraltet</div>');
      n.questions = p.params.questions;
      n.text = p.params.text;
      n.changed += 5;
      return new Response('<div role="alert">aktualisiert</div>');
    }
    if (art === 'delete') return new Response(`<form id="node-h5p-delete-form" action="/apps/${id}/delete"><input type="hidden" name="confirm" value="1"><input type="submit" name="op" value="Löschen"></form>`);
    return new Response(editForm(id, n));
  }) as unknown as typeof fetch;
  return { f, knoten, log };
}
const STAND0 = 'ZPS1\nKOMPLETT 0\nAKTUELL -\nAUSSTEHEND';
const q = (t: string) => '<p>' + t.split('\n').join('<br>') + '</p>';

describe('Umstellung ZPS1 → ZPS2 in der Stand-App', () => {
  it('liest alt, schreibt neu oben, Einleitung bleibt, Link gesetzt', async () => {
    const s = server({ '48601': { status: false, changed: 100, title: 'Stand', questions: [q('ZPS1\nKOMPLETT 0\nAKTUELL -\nAUSSTEHEND\n5 B1 2026-10-06 9')], text: '<p><strong>Einleitung</strong> mit <a href="https://apps.zum.de/faq-urheberrecht">Link</a></p><p>Zwischen den Markierungen ▼ STAND und ▲ ENDE STAND schreibt die Erweiterung.</p>' } });
    await aendereStand('48601', (x) => (x.komplett = 3), { fetchImpl: s.f });
    const n = s.knoten['48601'];
    expect(n.text!.startsWith('<p><strong>Einleitung</strong> mit <a href="https://apps.zum.de/faq-urheberrecht">Link</a></p>')).toBe(true);
    expect(n.text).toContain('schreibt die Erweiterung.</p><p><strong>▼ STAND');
    expect(n.text).toContain('<a href="https://apps.zum.de/apps/5" target="_blank">5</a>');
    expect(n.questions![0]).not.toContain('ZPS1');
    const st = await leseStand('48601', { fetchImpl: s.f });
    expect(st.komplett).toBe(3);
    expect(st.ausstehend[0].id).toBe('5');
    await aendereStand('48601', (x) => (x.komplett = 4), { fetchImpl: s.f });
    expect((n.text!.match(/<strong>▼ STAND/g) ?? []).length).toBe(1); // Bereich ersetzt, nicht doppelt
    expect(n.text).toContain('Zwischen den Markierungen ▼ STAND und ▲ ENDE STAND schreibt');
    expect(n.text).toContain('Einleitung');
  });
});

describe('Von Hand eingefügter ZPS2-Stand (Absätze, keine Links)', () => {
  it('Einleitung erwähnt die Marke; Stand nach <br> im selben Absatz', async () => {
    const einl = '<p>Den Bereich zwischen den Markierungen ▼ STAND und ▲ ENDE STAND schreibt die Erweiterung</p><p>Codes</p><p>Kontakt: Admin-Team';
    const st = '<br>▼ STAND – wird von der Erweiterung geschrieben, bitte nicht von Hand ändern ▼<br>Format: ZPS2<br>Komplettprüfung bis ID: 0<br>Aktuellprüfung bis: 09.10.2026 16:34 (ID 48634) [2026-10-09T14:34:45.000Z]<br>Anzahl Komplettprüfung: 0<br>Anzahl Aktuellprüfung: 22<br>AUSSTEHEND (1, nächste Frist zuerst):<br>47905 | 1791383492 | 09.10.2026 · Bearbeitungsfrist: 01.01.2027 | B1<br>&nbsp;&nbsp; ↳ Mail – Collage<br>▲ ENDE STAND ▲</p>';
    const s = server({ '48601': { status: false, changed: 100, title: 'Stand', questions: [q('ZPS1\nKOMPLETT 0\nAKTUELL -\nAUSSTEHEND')], text: einl + st } });
    const gelesen = await leseStand('48601', { fetchImpl: s.f });
    expect(gelesen.geprueft.aktuell).toBe(22);
    expect(gelesen.ausstehend[0].notiz).toBe('Collage');
    await aendereStand('48601', () => {}, { fetchImpl: s.f });
    const n = s.knoten['48601'];
    expect(n.text!.startsWith('<p>Den Bereich zwischen den Markierungen ▼ STAND')).toBe(true);
    expect(n.text).toContain('<p>Kontakt: Admin-Team</p><p><strong>▼ STAND');
    expect(n.text).toContain('<a href="https://apps.zum.de/apps/47905" target="_blank">47905</a>');
  });
});

describe('Stand-Format', () => {
  it('Rundlauf mit allen Feldern', () => {
    const t = 'ZPS1\nKOMPLETT 160\nAKTUELL 2026-10-03T12:05:00.000Z:47351\nGEPRUEFT 2500 45\nAUSSTEHEND\n45663 A1 2026-10-06 1791354659\n47336 B1 2026-10-06 1791354700';
    expect(serialisiereStand(parseStand(t))).toBe(t);
  });
  it('überspringt unbekannte Kopfzeilen (0.14.0), lehnt fremdes Format ab', () => {
    expect(parseStand('ZPS1\nHALLO\nKOMPLETT 5').komplett).toBe(5);
    expect(() => parseStand('XYZ')).toThrow(StandFormatFehler);
  });
  it('Frist: 12 Wochen (A/B/C) bzw. 8 Wochen (X) nach der Aktion', () => {
    const e = { id: '1', code: 'A1' as const, datum: '2026-10-06', stempel: 1 };
    expect(faelligAm(e)).toBe('2026-12-29');
    expect(faelligAm({ ...e, code: 'B1' })).toBe('2026-12-29');
    expect(faelligAm({ ...e, code: 'AX' })).toBe('2026-12-01'); // X: 8 Wochen
    expect(istFaellig(e, new Date('2026-12-28T12:00:00'))).toBe(false);
    expect(istFaellig(e, new Date('2026-12-29T12:00:00'))).toBe(true);
  });
});

describe('Stand-Format ZPS2 (lesbar, oben in der Beschreibung)', () => {
  const alt = 'ZPS1\nKOMPLETT 0\nAKTUELL 2026-10-09T14:34:45.000Z:48634\nGEPRUEFT 0 22\nAUSSTEHEND\n23139 B1 2026-10-07 1790627162\n47905 B1 2026-10-09 1791383492\n48634 C1 2026-10-10 1791400000';
  it('Rundlauf mit Notiz, Fristen und Sortierung nach Frist', () => {
    const st = parseStand(alt);
    st.ausstehend.find((e) => e.id === '47905')!.notiz = 'Collage | Quelle *nur* creazilla.com';
    const t = standText(st);
    expect(t).toContain('47905 | 1791383492 | 09.10.2026 · Bearbeitungsfrist: 01.01.2027 | B1');
    expect(t).toContain('↳ Feedback – Collage / Quelle nur creazilla.com');
    expect(t).toContain('48634 | 1791400000 | 10.10.2026 · Offline bis 02.01.2027, dann Löschung | C1');
    expect(t).toContain('↳ Feedback – offline – keine Notiz');
    expect(t.indexOf('48634')).toBeLessThan(t.indexOf('23139')); // nächste Frist zuerst
    const zurueck = parseStand(t);
    expect(standText(zurueck)).toBe(t);
    expect(serialisiereStand(zurueck)).toBe(alt);
  });
  it('Frist-Text von Hand verändert: zählt trotzdem das Aktionsdatum', () => {
    const t = standText(parseStand(alt)).replace('Bearbeitungsfrist: 04.12.2026', 'Bearbeitungsfrist: 99.99.9999');
    expect(serialisiereStand(parseStand(t))).toBe(alt);
  });
});

describe('Schreib-Erlaubnis', () => {
  it('nur edit/delete einer ID auf apps.zum.de', () => {
    expect(() => pruefeSchreibAnfrage('https://apps.zum.de/apps/12/edit')).not.toThrow();
    expect(() => pruefeSchreibAnfrage('https://apps.zum.de/apps/12/delete')).not.toThrow();
    for (const u of ['https://apps.zum.de/user/1/edit', 'https://apps.zum.de/apps/12/toggleStatus', 'https://evil.example/apps/12/edit', 'http://apps.zum.de/apps/12/edit', 'https://apps.zum.de/admin/content']) {
      expect(() => pruefeSchreibAnfrage(u), u).toThrow(NichtErlaubtFehler);
    }
  });
});

describe('Stand-App lesen und schreiben (simulierter Drupal-Server)', () => {
  it('liest, ändert, kontrolliert neu; zweiter Admin-Schreibvorgang überschreibt nichts', async () => {
    const s = server({ '48601': { status: false, changed: 100, title: 'Stand', questions: [q(STAND0)] } });
    const st = await aendereStand('48601', (x) => (x.komplett = 160), { fetchImpl: s.f });
    expect(st.komplett).toBe(160);
    const st2 = await aendereStand('48601', (x) => x.ausstehend.push({ id: '5', code: 'A1', datum: '2026-10-06', stempel: 9 }), { fetchImpl: s.f });
    expect(st2.komplett).toBe(160); // Änderung des „ersten Admins“ bleibt erhalten
    expect(st2.ausstehend).toHaveLength(1);
    expect((await leseStand('48601', { fetchImpl: s.f })).komplett).toBe(160);
  });
  it('veraltetes Formular (Konflikt) wird erneut versucht', async () => {
    const s = server({ '48601': { status: false, changed: 100, title: 'Stand', questions: [q(STAND0)] } });
    let n = 0;
    const f2 = (async (u: string, init?: RequestInit) => {
      if (init?.method === 'POST' && n++ === 0) {
        s.knoten['48601'].changed += 1; // anderer Admin war schneller
        return s.f(u, init);
      }
      return s.f(u, init);
    }) as unknown as typeof fetch;
    const st = await aendereStand('48601', (x) => (x.komplett = 7), { fetchImpl: f2 });
    expect(st.komplett).toBe(7);
  });
});

describe('Aktionen: offline nehmen und löschen', () => {
  it('offline nehmen lässt Titel und Inhalt, nimmt nur den Status', async () => {
    const s = server({ '100': { status: true, changed: 10, title: 'App', questions: ['x'] } });
    const z = await offlineNehmen('100', { fetchImpl: s.f });
    expect(z.veroeffentlicht).toBe(false);
    expect(s.knoten['100'].questions).toEqual(['x']);
    expect(z.stempel).toBe(15);
  });
  it('offline nehmen: nur über den Link „zurücknehmen“; eine offline App wird nie veröffentlicht', async () => {
    const s = server({ '100': { status: true, changed: 10, title: 'App' }, '102': { status: false, changed: 10, title: 'Schon offline' } });
    expect((await leseZustand('100', { fetchImpl: s.f })).veroeffentlicht).toBe(true); // Häkchen außerhalb des Formulars wird gelesen
    await offlineNehmen('102', { fetchImpl: s.f });
    expect(s.log.some((l) => l.includes('toggleStatus'))).toBe(false);
    expect(s.knoten['102'].status).toBe(false);
    await offlineNehmen('100', { fetchImpl: s.f });
    expect(s.log.filter((l) => l.includes('toggleStatus'))).toEqual(['GET /apps/100/toggleStatus']);
  });
  it('Schreib-Erlaubnis für den Umschalt-Link: nur toggleStatus mit Token', () => {
    expect(() => pruefeToggleAnfrage('https://apps.zum.de/apps/12/toggleStatus?token=abc')).not.toThrow();
    for (const u of ['https://apps.zum.de/apps/12/toggleStatus', 'https://apps.zum.de/apps/12/edit?token=a', 'https://x.org/apps/12/toggleStatus?token=a', 'https://apps.zum.de/node/12/toggleStatus?token=a']) expect(() => pruefeToggleAnfrage(u), u).toThrow(NichtErlaubtFehler);
  });
  it('Zustand liefert Autor und uid; löschen entfernt die App', async () => {
    const s = server({ '101': { status: false, changed: 10, title: 'Weg' } });
    expect(await leseZustand('101', { fetchImpl: s.f })).toMatchObject({ autor: 'Anna', uid: '77', vorhanden: true });
    await loescheApp('101', { fetchImpl: s.f });
    expect((await leseZustand('101', { fetchImpl: s.f })).vorhanden).toBe(false);
  });
});

describe('Entscheidungs-JSON', () => {
  const ok = (e: unknown[]) => JSON.stringify({ schema: 'zps-entscheidung-1', paket: 'p1', entscheidungen: e });
  it('prüft Schema, IDs, Codes und Duplikate', () => {
    expect(parseEntscheidungen('```json\n' + ok([{ id: '5', code: 'A1' }]) + '\n```').entscheidungen).toHaveLength(1);
    expect(() => parseEntscheidungen('kein json')).toThrow();
    expect(() => parseEntscheidungen(ok([{ id: '5; DROP', code: 'A1' }]))).toThrow(/ID/);
    expect(() => parseEntscheidungen(ok([{ id: '5', code: 'Z9' }]))).toThrow(/Code/);
    expect(() => parseEntscheidungen(ok([{ id: '5', code: 'A1' }, { id: '5', code: 'B1' }]))).toThrow(/doppelt/);
    expect(() => parseEntscheidungen(JSON.stringify({ schema: 'x', paket: 'p', entscheidungen: [] }))).toThrow(/schema/);
  });
  it('Plan: fremde IDs und ungeschütztes Löschen werden abgelehnt', async () => {
    const heute = new Date('2026-12-01T12:00:00');
    const stand = parseStand('ZPS1\nKOMPLETT 0\nAKTUELL -\nAUSSTEHEND\n10 A2 2026-08-06 100\n11 A2 2026-11-25 100\n12 A2 2026-08-06 100\n13 A2 2026-08-06 100');
    const zust = async (id: string) => ({ id, vorhanden: true, veroeffentlicht: id === '12', stempel: id === '13' ? 999 : 100, titel: '', autor: '', uid: '' });
    const j = parseEntscheidungen(ok([{ id: '10', code: 'A3' }, { id: '11', code: 'A3' }, { id: '12', code: 'A3' }, { id: '13', code: 'A3' }, { id: '99', code: 'A1' }, { id: '10', code: 'A3' }].slice(0, 5)));
    const plan = await erstellePlan(j, ['10', '11', '12', '13'], stand, zust, heute);
    const p = Object.fromEntries(plan.map((x) => [x.id, x]));
    expect(p['10'].aktion).toBe('loeschen'); // Frist abgelaufen, offline, unverändert
    expect(p['11'].abgelehnt).toMatch(/Frist/);
    expect(p['12'].abgelehnt).toMatch(/veröffentlicht/);
    expect(p['13'].abgelehnt).toMatch(/verändert/);
    expect(p['99'].abgelehnt).toMatch(/nicht im offenen Paket/);
  });
  it('Ausführen: offline nehmen + Stand vermerken, später löschen + aus dem Stand entfernen', async () => {
    const s = server({
      '48601': { status: false, changed: 100, title: 'Stand', questions: [q(STAND0)] },
      '200': { status: true, changed: 10, title: 'Pixabay-App' },
    });
    const heute = new Date('2026-10-06T12:00:00');
    let j = parseEntscheidungen(ok([{ id: '200', code: 'C1' }]));
    let stand = await leseStand('48601', { fetchImpl: s.f });
    let plan = await erstellePlan(j, ['200'], stand, (id) => leseZustand(id, { fetchImpl: s.f }), heute);
    let erg = await fuehrePlanAus(plan, '48601', { fetchImpl: s.f, heute });
    expect(erg[0].ok).toBe(true);
    stand = await leseStand('48601', { fetchImpl: s.f });
    expect(stand.ausstehend[0]).toMatchObject({ id: '200', code: 'C1', datum: '2026-10-06', stempel: 15 });
    expect(s.knoten['200'].status).toBe(false);
    // nach 13 Wochen: Löschen
    const spaeter = new Date('2027-01-05T12:00:00');
    j = parseEntscheidungen(ok([{ id: '200', code: 'C2' }]));
    plan = await erstellePlan(j, ['200'], stand, (id) => leseZustand(id, { fetchImpl: s.f }), spaeter);
    expect(plan[0].aktion).toBe('loeschen');
    erg = await fuehrePlanAus(plan, '48601', { fetchImpl: s.f, heute: spaeter });
    expect(erg[0].ok).toBe(true);
    expect(s.knoten['200']).toBeUndefined();
    expect((await leseStand('48601', { fetchImpl: s.f })).ausstehend).toHaveLength(0);
  });
});

describe('Prüfzähler im Stand', () => {
  it('wird gespeichert und gelesen; ältere Stände ohne Zähler lesen sich als 0', async () => {
    const { parseStand, serialisiereStand } = await import('../lib/stand');
    const s = parseStand('ZPS1\nKOMPLETT 160\nAKTUELL -\nGEPRUEFT 2500 45\nAUSSTEHEND');
    expect(s.geprueft).toEqual({ komplett: 2500, aktuell: 45, komplettC: 0 });
    expect(serialisiereStand(s)).toContain('GEPRUEFT 2500 45');
    const alt = parseStand('ZPS1\nKOMPLETT 160\nAKTUELL -\nAUSSTEHEND');
    expect(alt.geprueft).toEqual({ komplett: 0, aktuell: 0, komplettC: 0 });
    expect(parseStand(serialisiereStand(alt))).toEqual(alt);
  });
});

describe('Strang „Komplett nur ©“ (0.14.0)', () => {
  it('Position und Zähler: ZPS1 und ZPS2 hin und zurück', async () => {
    const { parseStand, serialisiereStand, standText } = await import('../lib/stand');
    const s = parseStand('ZPS1\nKOMPLETT 160\nAKTUELL -\nGEPRUEFT 2500 45\nKOMPLETTC 77 70\nAUSSTEHEND');
    expect(s.komplettC).toBe(77);
    expect(s.geprueft.komplettC).toBe(70);
    expect(parseStand(serialisiereStand(s))).toEqual(s);
    const t = standText(s);
    expect(t).toContain('©-Prüfung bis ID: 77');
    expect(parseStand(t).komplettC).toBe(77);
    expect(parseStand(t).geprueft.komplettC).toBe(70);
  });
  it('ZPS2 einer neueren Version mit unbekannter Kopfzeile bleibt lesbar', async () => {
    const { parseStand, standText, leererStand } = await import('../lib/stand');
    const t = standText({ ...leererStand(), komplett: 9 }).replace('Format: ZPS2', 'Format: ZPS2\nNeue Zeile: 123');
    expect(parseStand(t).komplett).toBe(9);
  });
  it('istCopyrightFall: A1-Regeln ja, NC/ND und fehlende Angaben nein', async () => {
    const { istCopyrightFall } = await import('../lib/straenge');
    const app = (id: string, license: string, ampel = 'rot') => ({ status: 'ok', medien: [{ medium: { rechte: { license } }, bewertung: { befunde: [{ id, ampel, text: '' }] } }] }) as never;
    expect(istCopyrightFall(app('eigenLizenzAnbieterAlsQuelle', 'CC BY'))).toBe(true);
    expect(istCopyrightFall(app('verlagOderLehrwerkMitOffenerLizenz', 'CC BY'))).toBe(true);
    expect(istCopyrightFall(app('bezahlAnbieterOderWasserzeichen', 'CC0'))).toBe(true);
    expect(istCopyrightFall(app('pixabayVor2019Moeglich', 'CC BY', 'gelb'))).toBe(true);
    expect(istCopyrightFall(app('lizenzUnzulaessig', 'C'))).toBe(true);
    expect(istCopyrightFall(app('lizenzUnzulaessig', 'CC BY-NC'))).toBe(false);
    expect(istCopyrightFall(app('pflichtangabeFehltInVeroeffentlichterApp', 'U'))).toBe(false);
    expect(istCopyrightFall({ status: 'ok', medien: [], metaBewertung: { vorschlag: 'A1' } } as never)).toBe(true);
  });
});
