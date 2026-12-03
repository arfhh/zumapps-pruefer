// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { berichtHtml, berichtMd, padZeile } from '../lib/bericht';
import { parseAppSeite } from '../lib/app-seite';
import { fuehreLaufAus } from '../lib/lauf';
import { parseListe, parseDatum } from '../lib/liste';
import { STANDARD_REGELN } from '../lib/regeln';
import { unzipSync } from 'fflate';
import { bilderZip } from '../lib/zip';

const zeile = (id: string, titel: string, typ: string, autor: string, status: string, datum: string) =>
  `<tr><td><input type="checkbox"></td><td><a href="/apps/${id}">${titel}</a></td><td>${typ}</td><td>${autor}</td><td>${status}</td><td><time datetime="${datum}">x</time></td><td><a href="/apps/${id}/edit">Bearbeiten</a></td></tr>`;
const liste = (zeilen: string[], weiter = '') => `<html><body><table><thead><tr><th></th><th><a href="/admin/content?order=title&sort=asc">Titel</a></th><th>Inhaltstyp</th><th>Autor</th><th>Status</th><th><a href="/admin/content?order=changed&sort=asc">Aktualisiert</a></th><th>Aktionen</th></tr></thead><tbody>${zeilen.join('')}</tbody></table>${weiter ? `<nav><ul><li class="pager__item--next"><a href="${weiter}" rel="next">Weiter</a></li></ul></nav>` : ''}</body></html>`;

const appSeite = (id: string, lib: string, content: unknown, titel = 'Titel ' + id) =>
  `<html><head><title>${titel} | ZUM-Apps</title></head><body><h1>${titel}</h1><div class="side"><div><span>Fach</span> Biologie</div><div><span>Schulstufe</span> Sek I</div><div><span>Tags</span> Zelle</div></div><script type="application/json" data-drupal-selector="drupal-settings-json">${JSON.stringify({ h5p: { H5PIntegration: { contents: { ['cid-' + id]: { library: lib, jsonContent: JSON.stringify(content) } } } } })}</script></body></html>`;

const bildInhalt = (autor: string, quelle: string, lic = 'CC BY') => ({
  content: [{ content: { library: 'H5P.Image 1.1', metadata: { title: 'B', license: lic, licenseVersion: '4.0', authors: [{ name: autor }], source: quelle }, params: { file: { path: 'images/pic.jpg', copyright: { license: 'U' } } } } }],
});

describe('Parser', () => {
  it('Liste: Spalten nach Kopfzeile, Status, ID, <time>, Pager, Sortierlink', () => {
    const s = parseListe(liste([zeile('1', 'A', 'H5P App', 'x', 'Veröffentlicht', '2026-10-05T10:00:00+02:00'), zeile('2', 'B', 'H5P App', 'y', 'Nicht veröffentlicht', '2026-10-04T10:00:00+02:00')], '/admin/content?page=1'), 'https://my.apps.zum.de/admin/content');
    expect(s.zeilen.map((z) => [z.id, z.veroeffentlicht, z.autor])).toEqual([['1', true, 'x'], ['2', false, 'y']]);
    expect(s.weiter).toBe('https://my.apps.zum.de/admin/content?page=1');
    expect(s.sortierLink).toBe('https://my.apps.zum.de/admin/content?order=changed&sort=asc');
  });
  it('Liste: leere Sticky-Kopf-Kopie der Tabelle (Gin-Theme) stört nicht', () => {
    const h = liste([zeile('9', 'Z', 'H5P App', 'q', 'Veröffentlicht', '2026-10-05T10:00:00+02:00')]);
    const s = parseListe(h.replace('<table>', '<table class="gin--sticky-table-header"><thead><tr><th>Titel</th></tr></thead></table><table>'), 'https://my.apps.zum.de/admin/content');
    expect(s.zeilen.map((z) => z.id)).toEqual(['9']);
  });
  it('Datum: deutsche und ISO-Formen', () => {
    expect(parseDatum('Mi, 07.10.2026 - 14:32')?.getHours()).toBe(14);
    expect(parseDatum('2026-10-07 09:05')?.getMinutes()).toBe(5);
  });
  it('App-Seite: Einstellungen, jsonContent als String, Seitenleiste', () => {
    const a = parseAppSeite(appSeite('7', 'H5P.Column 1.18', { content: [] }), '7');
    expect(a.library).toBe('H5P.Column 1.18');
    expect(a.fach).toBe('Biologie');
    expect(a.schulstufe).toBe('Sek I');
    expect(a.tags).toBe('Zelle');
    expect(a.titel).toBe('Titel 7');
  });
  it('Seitenleiste: Werkzeugleisten-Menüpunkte „Fach“/„Tags“ werden ignoriert (live gefunden)', () => {
    const html = appSeite('8', 'H5P.Column 1.18', { content: [] }).replace('<div class="side">', '<div id="toolbar-administration"><ul class="toolbar-menu"><li class="menu-item"><a class="toolbar-icon">Fach</a> Berechtigungen verwalten</li></ul></div><div class="side">').replace('<span>Fach</span> Biologie', '<div class="views-field"><span class="views-label">Fach</span> Sonstiges</div>');
    const a = parseAppSeite(html.replace('<body>', '<body class="toolbar-tray-open toolbar-fixed">'), '8');
    expect(a.fach).toBe('Sonstiges');
  });
  it('App ohne drupal-settings-json → „keine H5P-Daten“', () => {
    expect(() => parseAppSeite('<html><body>nix</body></html>', '1')).toThrow(/keine H5P-Daten/);
  });
});

describe('Gesamtlauf mit simuliertem Server (ohne Netz)', () => {
  const pngA = new Uint8Array([1, 2, 3, 4, 5]);
  const pngB = new Uint8Array([9, 9, 9]);
  const anfragen: string[] = [];
  const seiten: Record<string, string> = {
    'https://my.apps.zum.de/admin/content': liste([zeile('1', 'Eigene', 'H5P App', 'arne', 'Veröffentlicht', '2026-10-06T09:00:00+02:00'), zeile('2', 'Entwurf', 'H5P App', 'z', 'Nicht veröffentlicht', '2026-10-06T08:00:00+02:00')], '/admin/content?order=changed&sort=desc&page=1'),
    'https://my.apps.zum.de/admin/content?order=changed&sort=desc': liste([zeile('1', 'Eigene', 'H5P App', 'arne', 'Veröffentlicht', '2026-10-06T09:00:00+02:00'), zeile('2', 'Entwurf', 'H5P App', 'z', 'Nicht veröffentlicht', '2026-10-06T08:00:00+02:00')], '/admin/content?order=changed&sort=desc&page=1'),
    'https://my.apps.zum.de/admin/content?order=changed&sort=desc&page=1': liste([zeile('3', 'Fremd', 'H5P App', 'anna', 'Veröffentlicht', '2026-10-05T09:00:00+02:00'), zeile('4', 'Fremd2', 'H5P App', 'ben', 'Veröffentlicht', '2026-10-04T09:00:00+02:00'), zeile('5', 'Text', 'H5P App', 'cem', 'Veröffentlicht', '2026-10-03T09:00:00+02:00'), zeile('6', 'Kaputt', 'H5P App', 'dora', 'Veröffentlicht', '2026-10-02T09:00:00+02:00')]),
    'https://my.apps.zum.de/apps/1': appSeite('1', 'H5P.Column 1.18', bildInhalt('arne', 'https://my.apps.zum.de/apps/1')),
    'https://my.apps.zum.de/apps/3': appSeite('3', 'H5P.Column 1.18', bildInhalt('Anna', 'https://a.org/b/1')),
    'https://my.apps.zum.de/apps/4': appSeite('4', 'H5P.Column 1.18', bildInhalt('Ben', 'https://pixabay.com/photos/x-5000001/')),
    'https://my.apps.zum.de/apps/5': appSeite('5', 'H5P.Blanks 1.14', { questions: ['<p>*A*</p>'] }),
    'https://my.apps.zum.de/apps/6': '<html><body>kein h5p</body></html>',
  };
  const f = (async (u: string, init?: RequestInit) => {
    anfragen.push(`${init?.method} ${u}`);
    if (u.includes('/sites/default/files/h5p/content/')) return new Response(u.includes('/content/4/') ? pngB : pngA);
    const html = seiten[u];
    return html ? new Response(html) : new Response('nf', { status: 404 });
  }) as unknown as typeof fetch;

  it('liest nur GET auf apps.zum.de, prüft Besitzer/Ampel/Doppelt/Text/nicht lesbar, Bericht mit Link in jeder Zeile', async () => {
    const l = await fuehreLaufAus({ abDatum: null, anzahl: 20, bilderExport: true, meineNamen: ['arne'], regeln: STANDARD_REGELN, fetchImpl: f, pauseMs: 0 });
    expect(anfragen.every((a) => a.startsWith('GET https://my.apps.zum.de/'))).toBe(true);
    expect(l.uebersprungenNichtVeroeffentlicht).toBe(1);
    expect(l.apps.find((a) => a.id === '2')).toBeUndefined(); // nicht veröffentlicht: nie im Lauf
    const ids = Object.fromEntries(l.apps.map((a) => [a.id, a]));
    expect(ids['1'].ampel).toBe('gruen'); // eigenes Werk mit App-Link
    expect(ids['1'].eigeneApp).toBe(true);
    expect(ids['3'].ampel).toBe('gruen'); // vollständig (keine Doppelbild-Prüfung mehr)
    expect(ids['4'].ampel).toBe('rot'); // Pixabay
    expect(ids['5'].ampel).toBeNull();
    expect(l.nichtLesbar.map((a) => a.id)).toEqual(['6']);
    // Reihenfolge: Rot → Gelb → Text
    const html = berichtHtml(l);
    expect(html.indexOf('/apps/4')).toBeLessThan(html.indexOf('/apps/5'));
    for (const id of ['1', '3', '4', '5', '6']) expect(html).toContain(`https://my.apps.zum.de/apps/${id}`);
    expect(html).not.toContain('/apps/2<');
    expect(html).not.toMatch(/<(script|link)\b[^>]*(src|href)=["']https?:/); // keine externen Ressourcen
    expect(padZeile(l)).toMatch(/^ZUM-Apps angeschaut bis 06\.10\.26\n/);
    expect(berichtMd(l)).toContain('https://my.apps.zum.de/apps/3');
    const zip = unzipSync(bilderZip(l));
    expect(Object.keys(zip)).toEqual(expect.arrayContaining(['4_1_pic.jpg', 'angaben.json', 'bericht.md']));
    expect(zip['3_1_pic.jpg']).toBeUndefined(); // Grün: kein Bildexport
    const angaben = JSON.parse(new TextDecoder().decode(zip['angaben.json']));
    expect(angaben.map((a: { id: string; nr: number }) => `${a.id}_${a.nr}`).sort()).toEqual(['4_1']);
  });

  it('Mit „Prüfen ab Datum“: die ältesten N ab dem Datum, lückenlos', async () => {
    const l = await fuehreLaufAus({ abDatum: new Date('2026-10-03T00:00:00'), anzahl: 2, bilderExport: false, meineNamen: [], regeln: STANDARD_REGELN, fetchImpl: f, pauseMs: 0 });
    const ids = [...l.apps, ...l.nichtLesbar].map((a) => a.id).sort();
    expect(ids).toEqual(['4', '5']);
    expect(l.angeschautBis?.getDate()).toBe(4);
  });
});
