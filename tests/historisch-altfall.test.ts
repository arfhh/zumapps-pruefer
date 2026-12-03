import { describe, expect, it } from 'vitest';
import { bewerteMedium } from '../lib/ampel';
import { findeMedien } from '../lib/bilder';
import { STANDARD_REGELN } from '../lib/regeln';
import { PROMPT } from '../lib/paket';

const bild = (license: string, licenseVersion: string, author: string, source: string) =>
  bewerteMedium(findeMedien({ x: { library: 'H5P.Image 1.1', metadata: { license, licenseVersion, authors: [{ name: author }], source }, params: { file: { path: 'images/a.jpg' } } } })[0], STANDARD_REGELN);

describe('Historische Werke (0.12.1)', () => {
  it('PD + Autor „Unbekannt“ + Wikipedia-Dateiseite → kein Gelb, nur Hinweis', () => {
    const b = bild('PD', 'CC0 1.0', 'Unbekannt', 'https://de.wikipedia.org/wiki/Datei:Robespierre_guillotinant.jpg');
    expect(b.befunde.some((x) => x.id === 'autorNurUrlOderUnbekannt')).toBe(false);
    expect(b.hinweise.join()).toContain('historischen Werken');
  });
  it('CC BY + Autor „Unbekannt“ bleibt Gelb', () => {
    const b = bild('CC BY', '4.0', 'Unbekannt', 'https://commons.wikimedia.org/wiki/File:X.jpg');
    expect(b.befunde.some((x) => x.id === 'autorNurUrlOderUnbekannt')).toBe(true);
  });
  it('PD + „Unbekannt“ ohne Dateiseite bleibt Gelb', () => {
    const b = bild('PD', 'CC0 1.0', 'Unbekannt', 'https://www.google.de/');
    expect(b.befunde.some((x) => x.id === 'autorNurUrlOderUnbekannt')).toBe(true);
  });
});

describe('Prompt Altfälle (0.12.1)', () => {
  it('stellt klar, dass die Notiz den Zustand von damals beschreibt', () => {
    expect(PROMPT).toContain('NICHT den heutigen');
    expect(PROMPT).toContain('aktuellerBefund');
    expect(PROMPT).toContain('Historische Werke');
  });
});
