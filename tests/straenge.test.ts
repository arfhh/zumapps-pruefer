// @vitest-environment jsdom
import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { AUFRAEUM_PROMPT, baueKiPaket, erstellePrompt } from '../lib/paket';
import { STANDARD_REGELN } from '../lib/regeln';
import { parseStand } from '../lib/stand';
import { schnellAktuell, schnellKomplett, faelligeIds } from '../lib/straenge';

// Genug echter Inhalt, damit die Mehrwert-Prüfung (ab 0.5.6) hier nicht anschlägt.
const TEXTE = [1, 2].map((i) => ({ content: { library: 'H5P.AdvancedText 1.1', params: { text: `<p>Absatz ${i}: Bei einer chemischen Reaktion entstehen neue Stoffe mit neuen Eigenschaften.</p>` } } }));
const bild = (autor: string, quelle: string, lic = 'CC BY') => ({ content: [{ content: { library: 'H5P.Image 1.1', metadata: { title: 'B', license: lic, licenseVersion: '4.0', authors: [{ name: autor }], source: quelle }, params: { file: { path: 'images/pic.jpg', copyright: { license: 'U' } } } } }, ...TEXTE] });
const seite = (id: string, content: unknown, unveroeffentlicht = false) =>
  `<html><head><title>T${id} | ZUM</title></head><body><article class="node node--type-h5p${unveroeffentlicht ? ' node--unpublished' : ''}"><h1>T${id}</h1></article><script type="application/json" data-drupal-selector="drupal-settings-json">${JSON.stringify({ h5p: { H5PIntegration: { contents: { ['cid-' + id]: { library: 'H5P.Column 1.18', jsonContent: JSON.stringify(content) } } } } })}</script></body></html>`;
const edit = (id: string, changed: number) => `<form id="node-h5p-edit-form" action="/apps/${id}/edit"><input type="hidden" name="changed" value="${changed}"><input name="title[0][value]" value="T${id}"><input name="uid[0][target_id]" value="Anna (77)"><input type="checkbox" name="status[value]" value="1"></form>`;

const seiten: Record<string, string> = {
  'https://my.apps.zum.de/apps/1': seite('1', bild('Anna', 'https://a.org/1')),
  'https://my.apps.zum.de/apps/2': seite('2', bild('Ben', 'https://pixabay.com/photos/x-1/')),
  'https://my.apps.zum.de/apps/3': seite('3', bild('Cem', 'https://c.org/3'), true),
  'https://my.apps.zum.de/apps/9': seite('9', bild('Dora', 'https://pixabay.com/photos/y-2/')),
  'https://my.apps.zum.de/apps/9/edit': edit('9', 500),
  'https://my.apps.zum.de/apps/2/edit': edit('2', 400),
};
const anfragen: string[] = [];
const f = (async (u: string, init?: RequestInit) => {
  anfragen.push(`${init?.method} ${u}`);
  if (u.includes('/files/h5p/')) return new Response(new Uint8Array([1, 2, 3]));
  return seiten[u] ? new Response(seiten[u]) : new Response('nf', { status: 404 });
}) as unknown as typeof fetch;
const o = { abDatum: null, anzahl: 4, meineNamen: [], regeln: STANDARD_REGELN, fetchImpl: f, pauseMs: 0 };

describe('Komplett-Strang', () => {
  it('geht ab Stand+1 aufwärts, überspringt unveröffentlichte und fehlende, nur Rot/Gelb kommt in die KI-Liste', async () => {
    const stand = parseStand('ZPS1\nKOMPLETT 0\nAKTUELL -\nAUSSTEHEND');
    const r = await schnellKomplett(stand, 5, o); // Ziel 5, aber nur 1 Fall vorhanden: läuft bis zum Ende der IDs
    expect(r.apps.map((a) => a.id)).toEqual(['1', '2', '9']);
    expect(r.uebersprungen[0]).toEqual({ id: '3', grund: 'unveröffentlicht' });
    expect(r.offen.ids).toEqual(['2', '9']);
    expect(r.offen.zeiger.komplett).toBe(9); // Zeiger bleibt bei der letzten vorhandenen ID
    expect(r.offen.zusammenfassung).toContain('Ende der IDs');
    expect(anfragen.some((a) => a.includes('/files/h5p/'))).toBe(false); // Schnellprüfung lädt keine Bilder
    expect(anfragen.every((a) => a.startsWith('GET'))).toBe(true);
  });
  it('fällige Altfälle stehen vorn in der Liste', async () => {
    const stand = parseStand('ZPS1\nKOMPLETT 0\nAKTUELL -\nAUSSTEHEND\n9 A1 2026-06-01 500');
    expect(faelligeIds(stand, new Date('2026-10-07T12:00:00'))).toEqual(['9']);
    const r = await schnellKomplett(stand, 5, o, new Date('2026-10-07T12:00:00'));
    expect(r.offen.ids).toEqual(['9', '2']);
  });
});

describe('Ziel', () => {
  it('hört auf, sobald genug Fälle für die manuelle Prüfung da sind (grüne zählen nicht)', async () => {
    const viele = (async (u: string) => {
      const id = Number(u.split('/').pop());
      if (!id || id > 60) return new Response('nf', { status: 404 });
      return new Response(id % 2 ? seite(String(id), bild('X', 'https://a.org/' + id)) : seite(String(id), bild('Y', 'https://pixabay.com/photos/x-' + id + '/')));
    }) as unknown as typeof fetch;
    const r = await schnellKomplett(parseStand('ZPS1\nKOMPLETT 0\nAKTUELL -\nAUSSTEHEND'), 5, { ...o, fetchImpl: viele });
    expect(r.offen.ids).toEqual(['2', '4', '6', '8', '10']);
    expect(r.offen.zeiger.komplett).toBe(10);
    expect(r.apps).toHaveLength(10);
  });
});

describe('Aktuell ohne Startdatum', () => {
  it('verlangt ein Startdatum, wenn der Stand leer ist', async () => {
    await expect(schnellAktuell(parseStand('ZPS1\nKOMPLETT 0\nAKTUELL -\nAUSSTEHEND'), null, 5, o)).rejects.toThrow(/Startdatum/);
  });
});

describe('KI-Paket', () => {
  it('ZIP mit Prompt, Angaben, Bild und Vermerk „unverändert“ bei fälligem Altfall', async () => {
    const stand = parseStand('ZPS1\nKOMPLETT 0\nAKTUELL -\nAUSSTEHEND\n9 A1 2026-06-01 500');
    const offen = { strang: 'komplett' as const, ids: ['9', '2'], zeiger: {}, erstellt: '', zusammenfassung: '' };
    const p = await baueKiPaket(offen, stand, o, new Date('2026-10-07T12:00:00'));
    const z = unzipSync(p.zip);
    expect(Object.keys(z).sort()).toEqual(['2_1_pic.jpg', '9_1_pic.jpg', 'CHAT-PAKET.txt', 'LIESMICH.txt', 'PROMPT.txt', 'angaben.json', 'backup/stand-2026-10-07.txt', 'bericht.md']);
    const chat = new TextDecoder().decode(z["CHAT-PAKET.txt"]);
    expect(chat).toContain("ANGABEN (JSON");
    expect(chat).toContain("keine Dateien");
    expect(chat).not.toContain("\"uid\"");
    expect(new TextDecoder().decode(z["PROMPT.txt"])).toContain("Projektordner");
    expect(new TextDecoder().decode(z['backup/stand-2026-10-07.txt'])).toContain('9 | 500 | 01.06.2026 · Offline bis 24.08.2026, dann Löschung | A1');
    expect(new TextDecoder().decode(z['backup/stand-2026-10-07.txt'])).not.toContain('@');
    const a = JSON.parse(new TextDecoder().decode(z['angaben.json']));
    expect(a.apps[0]).toMatchObject({ id: '9', autor: 'Anna', uid: '77', faellig: { code: 'A1', istFaellig: true, unveraendert: true } });
    expect(a.apps[1].faellig).toBeNull();
    expect(new TextDecoder().decode(z['PROMPT.txt'])).toContain('zps-entscheidung-1');
    expect(anfragen.filter((x) => x.startsWith('POST'))).toHaveLength(0);
  });
});

describe('Prompt', () => {
  it('Ablauf, Signatur mit Namen und Aufräum-Prompt', () => {
    const p = erstellePrompt('Arne');
    expect(p).toContain('ABLAUF');
    expect(p).toContain('Ich warte.');
    expect(p).toContain('Viele Grüße, Arne vom Admin-Team von ZUMApps');
    expect(erstellePrompt('')).toContain('"Admin Team von ZUMApps"');
    expect(AUFRAEUM_PROMPT).toContain('Import und Output');
    expect(AUFRAEUM_PROMPT).toContain('Backup nicht'.slice(0, 6) === 'Backup' ? 'Backup' : 'x');
  });
});

import { begrenzeZiel, ZIEL_MIN, ZIEL_MAX } from '../lib/straenge';
import { it as it2, expect as expect2 } from 'vitest';
it2('Anzahl Fälle: 1 bleibt 1, Grenzen 1–30', () => {
  expect2(ZIEL_MIN).toBe(1);
  expect2(begrenzeZiel(1)).toBe(1);
  expect2(begrenzeZiel(-3)).toBe(1);
  expect2(begrenzeZiel(0)).toBe(5); // leer/0 = Standard
  expect2(begrenzeZiel(99)).toBe(ZIEL_MAX);
});
