import { describe, expect, it } from 'vitest';
import { bewerteMetadaten, fuegeMetaAbsatzEin, metaAbsatz, metadatenAus } from '../lib/metadaten';
import { gibtNeuere, istZuAlt, parseVersionsHinweis, vergleicheVersion } from '../lib/version';
import { ZIEL_STANDARD } from '../lib/straenge';
import { schlechtere } from '../lib/lauf';

const m = (license: string, extra: Record<string, unknown> = {}) => metadatenAus({ title: 'T', license, authors: [{ name: 'A', role: 'Author' }], ...extra });

describe('Metadaten-Bewertung', () => {
  it('zulässige Lizenzen sind unauffällig', () => {
    for (const l of ['CC0 1.0', 'CC BY', 'CC BY-SA']) expect(bewerteMetadaten(m(l))).toMatchObject({ ampel: null, fehlt: false });
  });
  it('C = rot, Vorschlag A1', () => {
    expect(bewerteMetadaten(m('C', { licenseExtras: 'Nur für den Unterricht' }))).toMatchObject({ ampel: 'rot', vorschlag: 'A1' });
  });
  it('NC/ND/GPL = gelb, Vorschlag B1', () => {
    for (const l of ['CC BY-NC', 'CC BY-ND', 'CC BY-NC-SA', 'GNU GPL']) expect(bewerteMetadaten(m(l))).toMatchObject({ ampel: 'gelb', vorschlag: 'B1' });
  });
  it('U oder leer = Lizenz fehlt, keine Ampel', () => {
    expect(bewerteMetadaten(m('U'))).toMatchObject({ ampel: null, fehlt: true });
    expect(bewerteMetadaten(m(''))).toMatchObject({ ampel: null, fehlt: true });
  });
  it('ohne lesbare Metadaten nichts behaupten', () => {
    expect(bewerteMetadaten(metadatenAus(undefined))).toMatchObject({ ampel: null, fehlt: false });
  });
  it('schlechtere Ampel', () => {
    expect(schlechtere('gruen', 'rot')).toBe('rot');
    expect(schlechtere(null, 'gelb')).toBe('gelb');
    expect(schlechtere('rot', null)).toBe('rot');
    expect(schlechtere(null, null)).toBe(null);
  });
});

describe('Hinweis-Absatz', () => {
  const text = 'Hallo,\n\nProblem.\n\nInfos: https://apps.zum.de/faq-urheberrecht\n\nViele Grüße,\nX vom Admin-Team von ZUMApps';
  it('steht vor der Infos-Zeile, mit Beispiel und Begriffen', () => {
    const t = fuegeMetaAbsatzEin(text, metaAbsatz('Max', 'https://apps.zum.de/apps/5'));
    expect(t.indexOf('Metadaten')).toBeLessThan(t.indexOf('Infos:'));
    expect(t).toContain("Author's name: Max");
    expect(t).toContain('License: CC BY-SA');
    expect(t).toContain('Source: https://apps.zum.de/apps/5');
  });
  it('nicht doppelt', () => {
    const a = metaAbsatz('Max', 'u');
    expect(fuegeMetaAbsatzEin(fuegeMetaAbsatzEin(text, a), a)).toBe(fuegeMetaAbsatzEin(text, a));
  });
  it('ohne Infos-Zeile vor der Signatur', () => {
    const t = fuegeMetaAbsatzEin('Hallo,\n\nOK.\n\nViele Grüße,\nX', metaAbsatz('', 'u'));
    expect(t.indexOf('Metadaten')).toBeLessThan(t.indexOf('Viele Grüße'));
  });
});

describe('Versionshinweis', () => {
  const h = parseVersionsHinweis('Text\nAktuelle Version: 0.10.0\nMindestversion: 0.9.3\nWas ist neu: Metadaten-Prüfung');
  it('liest die drei Zeilen', () => expect(h).toEqual({ aktuell: '0.10.0', mindest: '0.9.3', neu: 'Metadaten-Prüfung' }));
  it('vergleicht numerisch', () => {
    expect(vergleicheVersion('0.10.0', '0.9.3')).toBeGreaterThan(0);
    expect(vergleicheVersion('1.0', '1.0.0')).toBe(0);
  });
  it('sperrt nur unter der Mindestversion', () => {
    expect(istZuAlt('0.9.2', h)).toBe(true);
    expect(istZuAlt('0.9.3', h)).toBe(false);
    expect(gibtNeuere('0.9.3', h)).toBe(true);
  });
  it('fehlende Zeile sperrt nie', () => {
    const leer = parseVersionsHinweis('nichts');
    expect(istZuAlt('0.0.1', leer)).toBe(false);
    expect(gibtNeuere('0.0.1', leer)).toBe(false);
  });
});

it('Standard 5 Treffer', () => expect(ZIEL_STANDARD).toBe(5));
