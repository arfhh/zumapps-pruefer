import { describe, expect, it } from 'vitest';
import { bewerteMedium } from '../lib/ampel';
import { findeMedien } from '../lib/bilder';
import { STANDARD_REGELN } from '../lib/regeln';
import { bewerteDatei } from './helfer';

describe('Besitzer-Regel', () => {
  it('Hintergrundbild in Course Presentation: Rechte aus copyright am Bild (Besitzer = Inhaltstyp der App)', () => {
    const [x] = bewerteDatei('rot-westermann-hintergrund.json', 'H5P.CoursePresentation 1.26');
    expect(x.m.besitzerTyp).toBe('H5P.CoursePresentation');
    expect(x.m.rechteQuelle).toBe('copyright');
    expect(x.m.rechte.author).toContain('Westermann');
    expect(x.m.rechte.source).toBe('https://bibox2.westermann.de/buecher/1234/seite/56?x=1&y=2'); // vollständig, mit Parametern
  });

  it('Besitzer H5P.Image: Rechte aus metadata, copyright am Pfad (U) wird ignoriert', () => {
    const [x] = bewerteDatei('gruen-image-metadata.json');
    expect(x.m.besitzerTyp).toBe('H5P.Image');
    expect(x.m.rechteQuelle).toBe('metadata');
    expect(x.m.rechte).toMatchObject({ license: 'CC BY-SA', version: '3.0', author: 'TUBS' });
  });

  it('Besitzer Hotspots: copyright am Bild zählt, metadata des Besitzers (U) nicht', () => {
    const [x] = bewerteDatei('gruen-ki-hotspots.json');
    expect(x.m.besitzerTyp).toBe('H5P.ImageHotspots');
    expect(x.m.rechte).toMatchObject({ license: 'CC BY', version: '4.0', author: 'ChatGPT' });
  });

  it('Besitzer hat Lizenz, Bild nur „U“, Quelle ist kein Direktlink → „Bild ohne eigene Lizenz, Element-Lizenz vorhanden“ (Gelb)', () => {
    const [x] = bewerteDatei('gelb-bild-ohne-lizenz-element-lizenz.json');
    expect(x.m.hinweise.join()).toContain('Bild ohne eigene Lizenz, Element-Lizenz vorhanden');
    expect(x.b.ampel).toBe('gelb');
    expect(x.b.befunde.some((b) => b.id === 'bildOhneEigeneLizenzElementLizenzVorhanden')).toBe(true);
  });

  it('YouTube-Einbettung = Klasse Video, keine eigenen Angaben nötig, und Pixabay-Bild bleibt Rot', () => {
    const r = bewerteDatei('video-und-pixabay.json');
    const video = r.find((x) => x.m.klasse === 'video')!;
    expect(video.m.externHost).toBe('www.youtube.com');
    expect(video.b.ampel).toBe('gruen');
    const bild = r.find((x) => x.m.klasse === 'bild')!;
    expect(bild.b.ampel).toBe('rot');
    expect(bild.b.befunde.some((b) => b.id === 'eigenLizenzAnbieterAlsQuelle')).toBe(true);
  });

  it('Lückentext ohne Medien', () => {
    expect(bewerteDatei('nur-text-lueckentext.json')).toHaveLength(0);
  });
});

describe('Ampel', () => {
  it('Westermann + CC BY 4.0 + BiBox → Rot (verlagOderLehrwerkMitOffenerLizenz)', () => {
    const [x] = bewerteDatei('rot-westermann-hintergrund.json', 'H5P.CoursePresentation 1.26');
    expect(x.b.ampel).toBe('rot');
    expect(x.b.befunde[0].id).toBe('verlagOderLehrwerkMitOffenerLizenz');
    expect(x.b.befunde[0].text).toMatch(/Verdächtig/);
  });

  it('KI-Bild mit privatem Chat-Link → Grün mit Hinweis „ideal CC0 und Link der App“', () => {
    const [x] = bewerteDatei('gruen-ki-hotspots.json');
    expect(x.b.ampel).toBe('gruen');
    expect(x.b.befunde[0].id).toBe('kiBildMitHinweis');
    expect(x.b.hinweise.join(' ')).toMatch(/Ideal CC0/);
  });

  it('Menschlicher Autor, aber privater Chat-Link als Quelle → KI-Bild, Grün mit Hinweis (App 48519)', () => {
    const b = bewerteMedium(findeMedien({ x: { library: 'H5P.Image 1.1', metadata: { license: 'CC BY', licenseVersion: '4.0', authors: [{ name: 'Johanna Muster' }], source: 'https://chatgpt.com/c/6abb7e3c-4200' }, params: { file: { path: 'images/a.png' } } } })[0], STANDARD_REGELN);
    expect(b.ampel).toBe('gruen');
    expect(b.befunde[0].id).toBe('kiBildMitHinweis');
  });

  it('Wikipedia/Commons-Dateilink, CC BY-SA 3.0, TUBS → Grün mit Abgleichs-Hinweis', () => {
    const [x] = bewerteDatei('gruen-image-metadata.json');
    expect(x.b.ampel).toBe('gruen');
    expect(x.b.hinweise.join(' ')).toMatch(/Dateiseite mit Lizenz abgleichen/);
  });

  it('Lizenz U in veröffentlichter App → Rot (Pflichtangabe fehlt); CC BY-NC → Rot (unzulässig)', () => {
    const r = bewerteDatei('rot-pflicht-und-nc.json');
    expect(r[0].b.ampel).toBe('rot');
    expect(r[0].b.befunde.some((b) => b.id === 'pflichtangabeFehltInVeroeffentlichterApp')).toBe(true);
    expect(r[1].b.ampel).toBe('rot');
    expect(r[1].b.befunde.some((b) => b.id === 'lizenzUnzulaessig')).toBe(true);
  });

  const mk = (rechte: Record<string, string>, lib = 'H5P.Image 1.1') =>
    findeMedien({ x: { library: lib, metadata: { license: rechte.l, licenseVersion: rechte.v ?? '', authors: rechte.a ? [{ name: rechte.a }] : [], source: rechte.s ?? '', title: 't' }, params: { file: { path: 'images/a.jpg' } } } })[0];
  const amp = (r: Record<string, string>) => bewerteMedium(mk(r), STANDARD_REGELN);

  it('Vollständig mit Direktlink → Grün', () => {
    expect(amp({ l: 'CC BY', v: '4.0', a: 'Max', s: 'https://example.org/bild/123' }).ampel).toBe('gruen');
  });
  it('Quelle fehlt → Gelb; nur Startseite → Gelb; Freitext → Gelb', () => {
    expect(amp({ l: 'CC BY', v: '4.0', a: 'Max', s: '' }).ampel).toBe('gelb');
    expect(amp({ l: 'CC BY', v: '4.0', a: 'Max', s: 'https://example.org/' }).ampel).toBe('gelb');
    expect(amp({ l: 'CC BY', v: '4.0', a: 'Max', s: 'Internet' }).ampel).toBe('gelb');
  });
  it('Quellenregel: nur Domain/Startseite oder Suchmaschine ist keine Quelle → Gelb; Direktlink auf Bilddatei → zuordenbar', () => {
    for (const s of ['https://example.org', 'example.org', 'https://www.google.de/', 'https://apps.zum.de/', 'https://www.google.com/search?q=Hubschrauber']) {
      expect(amp({ l: 'CC BY', v: '4.0', a: 'Max', s }).ampel, s).toBe('gelb');
    }
    for (const s of [
      'https://de.wikipedia.org/wiki/Mil_Mi-24#/media/Datei:Russian_Air_Force_Mil_Mi-24P_Dvurekov-4.jpg',
      'https://upload.wikimedia.org/wikipedia/commons/a/ab/Bild.PNG',
      'https://example.org/bilder/foto.jpg?size=large',
      'https://apps.zum.de/apps/48519',
    ]) {
      const b = amp({ l: 'CC BY', v: '4.0', a: 'Max', s });
      expect(b.ampel, s).toBe('gruen');
    }
    expect(amp({ l: 'CC BY', v: '4.0', a: 'Max', s: 'https://example.org/foto.jpg' }).hinweise.join()).toContain('Bilddatei');
  });
  it('Autorname mit Punkt („A.Spielhoff“) ist keine URL (live gefunden: App 30997)', () => {
    expect(amp({ l: 'CC BY', v: '4.0', a: 'A.Spielhoff', s: 'https://apps.zum.de/apps/30997' }).ampel).toBe('gruen');
  });
  it('Autor nur URL → Gelb; Version fehlt → Rot', () => {
    expect(amp({ l: 'CC BY', v: '4.0', a: 'https://x.org', s: 'https://example.org/a' }).ampel).toBe('gelb');
    expect(amp({ l: 'CC BY', v: '', a: 'Max', s: 'https://example.org/a' }).ampel).toBe('rot');
  });
  it('Pixabay, Unsplash, Canva, Pexels → Rot (egal welche Lizenz); „Canvas“ im Titel nicht', () => {
    for (const h of ['pixabay.com', 'unsplash.com', 'www.canva.com', 'pexels.com']) {
      expect(amp({ l: 'CC0 1.0', a: 'Max', s: `https://${h}/foto/1` }).ampel).toBe('rot');
    }
    expect(amp({ l: 'CC BY', v: '4.0', a: 'Max', s: 'https://example.org/html-canvas/1' }).ampel).toBe('gruen');
  });
  it('Pixabay mit kleiner Bild-ID (vor 2019 wahrscheinlich) → Gelb statt Rot; große ID oder ohne ID → Rot', () => {
    const alt = amp({ l: 'CC0 1.0', a: 'Ronile', s: 'https://pixabay.com/photos/statue-of-liberty-new-york-ny-nyc-267948/' });
    expect(alt.ampel).toBe('gelb');
    expect(alt.befunde.some((b) => b.id === 'pixabayVor2019Moeglich')).toBe(true);
    expect(amp({ l: 'CC0 1.0', a: 'Max', s: 'https://pixabay.com/photos/hund-4500000/' }).ampel).toBe('rot');
    expect(amp({ l: 'CC0 1.0', a: 'Max', s: 'https://pixabay.com/' }).ampel).toBe('rot');
  });
  it('Bezahlanbieter → Rot; GNU GPL → Rot; „C“ → Rot', () => {
    expect(amp({ l: 'CC BY', v: '4.0', a: 'Max', s: 'https://www.shutterstock.com/x/1' }).ampel).toBe('rot');
    expect(amp({ l: 'GNU GPL', v: '3', a: 'Max', s: 'https://example.org/a' }).ampel).toBe('rot');
    expect(amp({ l: 'C', a: 'Max', s: 'https://example.org/a' }).ampel).toBe('rot');
  });
  it('PxHere mit anderer Lizenz als CC0 → Gelb; mit CC0 → Grün', () => {
    expect(amp({ l: 'CC BY', v: '2.0', a: 'Max', s: 'https://pxhere.com/de/photo/1' }).ampel).toBe('gelb');
    expect(amp({ l: 'CC0 1.0', a: 'Max', s: 'https://pxhere.com/de/photo/1' }).ampel).toBe('gruen');
  });
  it('Eigenes Werk mit App-Link → Grün', () => {
    const b = amp({ l: 'CC BY', v: '4.0', a: 'arne', s: 'https://apps.zum.de/apps/12345' });
    expect(b.ampel).toBe('gruen');
    expect(b.befunde[0].id).toBe('eigenesWerkMitAppLink');
  });
  it('Gemeinfrei (PD + CC0 1.0) wird als zulässig behandelt', () => {
    expect(amp({ l: 'PD', v: 'CC0 1.0', a: 'Max', s: 'https://example.org/a' }).ampel).toBe('gruen');
  });
});

describe('Element-Lizenz statt Bildlizenz', () => {
  const hot = (meta: Record<string, unknown>) => {
    const m = findeMedien({ x: { library: 'H5P.ImageHotspots 1.10', metadata: { license: 'CC BY', licenseVersion: '4.0', authors: [{ name: 'Frau Muster' }], ...meta }, params: { image: { path: 'images/x.png', copyright: { license: 'U' } } } } }, 'H5P.InteractiveBook 1.11')[0];
    return bewerteMedium(m, STANDARD_REGELN);
  };
  it('offene Lizenz, Autor und Direktlink (eigene App oder z. B. Wikimedia Commons) → Grün, mit Hinweis', () => {
    for (const source of ['https://apps.zum.de/apps/48519/', 'https://commons.wikimedia.org/wiki/File:Beispiel.jpg']) {
      const b = hot({ source });
      expect(b.ampel, source).toBe('gruen');
      expect(b.hinweise.join()).toContain('gilt nur, wenn der Link zum Bild führt');
    }
  });
  it('Startseite oder keine Quelle → Gelb (privater Chat-Link gilt wie bisher als KI-Bild)', () => {
    expect(hot({ source: 'https://commons.wikimedia.org/' }).ampel).toBe('gelb');
    expect(hot({ source: '' }).ampel).not.toBe('gruen');
  });
  it('Verlag oder Bezahl-/Eigenlizenz-Anbieter bleibt Rot, auch mit Link', () => {
    expect(hot({ source: 'https://apps.zum.de/apps/48519/', authors: [{ name: 'Westermann Verlag' }] }).ampel).toBe('rot');
    expect(hot({ source: 'https://pixabay.com/de/illustrations/x-5000001/' }).ampel).toBe('rot');
  });
  it('kein Autor oder keine offene Lizenz → nie Grün', () => {
    expect(hot({ source: 'https://apps.zum.de/apps/48519/', authors: [] }).ampel).not.toBe('gruen');
    expect(hot({ source: 'https://apps.zum.de/apps/48519/', license: 'U', licenseVersion: '' }).ampel).not.toBe('gruen');
  });
});
