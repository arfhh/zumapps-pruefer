import { lizenzSchluessel } from './ampel';
import type { AppErgebnis, LaufErgebnis, MediumErgebnis } from './lauf';
import type { Ampel } from './typen';

export const ESC = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export const ampelText: Record<Ampel, string> = { rot: 'Rot', gelb: 'Gelb', gruen: 'Grün' };

export function datumKurz(d: Date | null): string {
  if (!d) return '–';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${String(d.getFullYear()).slice(2)}`;
}
export function datumLang(d: Date | null): string {
  if (!d) return '–';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`;
}
export function datumZeit(d: Date | null): string {
  if (!d) return '–';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${datumLang(d)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const nachDatumAb = (a: AppErgebnis, b: AppErgebnis) => (b.aktualisiert?.getTime() ?? 0) - (a.aktualisiert?.getTime() ?? 0);

export interface Gruppen {
  rot: AppErgebnis[];
  gelb: AppErgebnis[];
  gruen: AppErgebnis[];
  mehrwert: AppErgebnis[];
  text: AppErgebnis[];
}

export function gruppiere(apps: AppErgebnis[]): Gruppen {
  const g: Gruppen = { rot: [], gelb: [], gruen: [], mehrwert: [], text: [] };
  for (const a of apps) (a.ampel === 'rot' ? g.rot : a.ampel === 'gelb' ? g.gelb : a.mehrwertVerdacht ? g.mehrwert : a.ampel === 'gruen' ? g.gruen : g.text).push(a);
  for (const l of Object.values(g)) l.sort(nachDatumAb);
  return g;
}

export function lensLink(url: string): string {
  return `https://lens.google.com/uploadbyurl?url=${encodeURIComponent(url)}`;
}
export function tineyeLink(url: string): string {
  return `https://tineye.com/search?url=${encodeURIComponent(url)}`;
}

/** Kurzbefund für Pad-Zeile / Übersicht. */
export function kurzbefund(a: AppErgebnis): string {
  const probleme = a.medien.filter((m) => m.bewertung.ampel !== 'gruen');
  if (a.extremismus?.treffer.length) return `EXTREMISMUS-VERDACHT (Wortliste): ${a.extremismus.treffer.map((t) => t.begriff).join(', ')}. Bitte ansehen, nicht automatisch einstufen.`;
  if (a.metaBewertung?.ampel) return a.metaBewertung.text + (probleme.length ? ` Außerdem ${probleme.length} Medium/Medien mit Bedenken.` : '');
  if (a.mehrwertVerdacht && a.ampel !== 'rot' && a.ampel !== 'gelb') return `Mehrwert? ${a.mehrwert.join(', ')}`;
  if (a.ampel === null) return 'nur Text, quer lesen';
  if (!probleme.length) return `${a.medien.length} Medium/Medien ohne Auffälligkeit${a.mehrwert.length ? '; Mehrwert: ' + a.mehrwert.join(', ') : ''}`;
  const t = probleme.map((m) => `${m.dateiname}: ${m.bewertung.befunde.filter((b) => b.ampel !== 'gruen').map((b) => b.text).join(' ')}`);
  return t.join(' | ');
}

export function padZeile(l: LaufErgebnis): string {
  const g = gruppiere(l.apps);
  const zeilen = [`ZUM-Apps angeschaut bis ${datumKurz(l.angeschautBis)}`];
  for (const a of [...g.rot, ...g.gelb]) {
    const kurz = a.medien
      .filter((m) => m.bewertung.ampel !== 'gruen')
      .map((m) => m.bewertung.befunde.find((b) => b.ampel !== 'gruen')?.text.replace(/\.$/, '') ?? '')
      .filter(Boolean)[0];
    zeilen.push(`${a.link} – ${ampelText[a.ampel as Ampel]}: ${kurz ?? 'siehe Prüfbericht'}`);
  }
  for (const a of g.mehrwert) zeilen.push(`${a.link} – Mehrwert?: ${a.mehrwert.join(', ')}`);
  for (const n of l.nichtLesbar) zeilen.push(`${n.link} – nicht lesbar: ${n.grund ?? ''}`);
  return zeilen.join('\n');
}

const zaehle = (l: LaufErgebnis) => {
  const g = gruppiere(l.apps);
  return { geprueft: l.apps.length + l.nichtLesbar.length, rot: g.rot.length, gelb: g.gelb.length, gruen: g.gruen.length, text: g.text.length, nichtLesbar: l.nichtLesbar.length };
};

function quelleLink(url: string): string {
  const u = url.trim();
  if (!/^https?:\/\//i.test(u)) {
    return /^[\w-]+(\.[\w-]+)+(\/|$)\S*$/.test(u) ? `<a href="${ESC('https://' + u)}" target="_blank" rel="noopener noreferrer">${ESC(u)}</a>` : ESC(u);
  }
  return `<a href="${ESC(u)}" target="_blank" rel="noopener noreferrer">${ESC(u)}</a>`;
}

function mediumHtml(a: AppErgebnis, m: MediumErgebnis): string {
  const r = m.medium.rechte;
  const klasse = m.medium.klasse === 'bild' ? 'Bild' : 'Video/Audio';
  const lizenz = [lizenzSchluessel(r) || '–', r.license !== 'PD' && r.version ? r.version : ''].filter(Boolean).join(' ');
  const such = m.url
    ? `<a href="${ESC(lensLink(m.url))}" target="_blank" rel="noopener noreferrer">Google Lens</a> · <a href="${ESC(tineyeLink(m.url))}" target="_blank" rel="noopener noreferrer">TinEye</a>`
    : '–';
  const hinweise = [...m.bewertung.hinweise];
  return `<div class="medium ${m.bewertung.ampel}">
    <div class="vorschau">${m.vorschau ? `<img src="${ESC(m.vorschau)}" alt="Vorschau ${ESC(m.dateiname)}">` : '<span class="keine">keine Vorschau</span>'}</div>
    <div class="daten">
      <div><strong>${ESC(klasse)} ${m.nr}</strong> · ${ESC(m.dateiname)} <span class="pill ${m.bewertung.ampel}">${ampelText[m.bewertung.ampel]}</span></div>
      <div>Titel: ${ESC(r.title || '–')}</div>
      <div>Lizenz: ${ESC(lizenz)} · Autor: ${ESC(r.author || '–')}</div>
      <div>Quelle: ${r.source ? quelleLink(r.source) : '–'}</div>
      <div>Besitzer: ${ESC(m.medium.besitzerTyp || '–')} (Rechte aus ${m.medium.rechteQuelle === 'metadata' ? 'metadata des Elements' : 'copyright am Bild'})</div>
      <ul class="gruende">${m.bewertung.befunde.map((b) => `<li><code>${ESC(b.id)}</code> ${ESC(b.text)}</li>`).join('')}</ul>
      ${hinweise.length ? `<ul class="hinweise">${hinweise.map((h) => `<li>${ESC(h)}</li>`).join('')}</ul>` : ''}
      <div class="such">Rückwärtssuche: ${such}${m.url ? ` · <a href="${ESC(m.url)}" target="_blank" rel="noopener noreferrer">Bilddatei</a>` : ''}</div>
    </div>
  </div>`;
}

function appKarte(a: AppErgebnis): string {
  const probleme = a.medien.filter((m) => m.bewertung.ampel !== 'gruen');
  const ampel = a.ampel ?? 'text';
  return `<article class="app ${ampel}">
    <header>
      <span class="pill ${ampel}">${a.ampel ? ampelText[a.ampel] : 'nur Text'}</span>
      <a class="applink" href="${ESC(a.link)}" target="_blank" rel="noopener noreferrer">${ESC(a.link)}</a>
      <strong>${ESC(a.titel)}</strong>${a.eigeneApp ? ' <span class="eigene">eigene App</span>' : ''}
    </header>
    <div class="meta">Autor: ${ESC(a.autor || '–')} · Typ: ${ESC(a.typ || '–')} · Aktualisiert: ${ESC(a.aktualisiertText || datumZeit(a.aktualisiert))} · ${a.medien.length} Medium/Medien${a.fach ? ' · Fach: ' + ESC(a.fach) : ''}${a.schulstufe ? ' · ' + ESC(a.schulstufe) : ''}</div>
    <div class="befund">${ESC(kurzbefund(a))}</div>
    ${a.mehrwert.length ? `<div class="mehrwert">Mehrwert (nur Hinweis): ${ESC(a.mehrwert.join('; '))}</div>` : ''}
    ${probleme.map((m) => mediumHtml(a, m)).join('')}
  </article>`;
}

export function berichtHtml(l: LaufErgebnis): string {
  const z = zaehle(l);
  const g = gruppiere(l.apps);
  const abschnitt = (titel: string, liste: AppErgebnis[]) =>
    liste.length ? `<section><h2>${ESC(titel)} (${liste.length})</h2>${liste.map(appKarte).join('\n')}</section>` : '';
  const textZeilen = g.text.length
    ? `<section><h2>Nur Text, quer lesen (${g.text.length})</h2><table><thead><tr><th>ID/Link</th><th>Titel</th><th>Autor</th><th>Typ</th><th>Aktualisiert</th><th>Mehrwert (Hinweis)</th></tr></thead><tbody>${g.text
        .map((a) => `<tr><td><a href="${ESC(a.link)}" target="_blank" rel="noopener noreferrer">${ESC(a.link)}</a></td><td>${ESC(a.titel)}${a.eigeneApp ? ' <span class="eigene">eigene App</span>' : ''}</td><td>${ESC(a.autor)}</td><td>${ESC(a.typ)}</td><td>${ESC(a.aktualisiertText)}</td><td>${ESC(a.mehrwert.join('; '))}</td></tr>`)
        .join('')}</tbody></table></section>`
    : '';
  const nichtLesbar = l.nichtLesbar.length
    ? `<section><h2>Nicht lesbar (${l.nichtLesbar.length})</h2><ul>${l.nichtLesbar.map((a) => `<li><a href="${ESC(a.link)}" target="_blank" rel="noopener noreferrer">${ESC(a.link)}</a> ${ESC(a.titel)}: ${ESC(a.grund ?? '')}</li>`).join('')}</ul></section>`
    : '';
  return `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>ZUMApps-Prüfbericht ${ESC(datumLang(l.start))}</title>
<style>
:root{color-scheme:light dark;--bg:#fff;--fg:#1b1f23;--muted:#5b6670;--card:#f6f8fa;--line:#d0d7de;--rot:#c62828;--gelb:#b26a00;--gruen:#2e7d32;--text:#546e7a;--link:#0b57d0}
@media (prefers-color-scheme:dark){:root{--bg:#14171a;--fg:#e6e9ec;--muted:#9aa5ae;--card:#1d2226;--line:#333b42;--rot:#ef5350;--gelb:#ffb74d;--gruen:#66bb6a;--text:#90a4ae;--link:#8ab4f8}}
body{background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,sans-serif;margin:0;padding:16px;max-width:1100px;margin-inline:auto}
a{color:var(--link)}h1{font-size:1.5rem;margin:.2em 0}h2{font-size:1.15rem;margin:1.6em 0 .6em;border-bottom:1px solid var(--line);padding-bottom:.2em}
.kopf{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:12px 16px}
.zahlen span{display:inline-block;margin-right:14px}
.app{border:1px solid var(--line);border-left:6px solid var(--text);border-radius:6px;background:var(--card);padding:10px 14px;margin:10px 0}
.app.rot{border-left-color:var(--rot)}.app.gelb{border-left-color:var(--gelb)}.app.gruen{border-left-color:var(--gruen)}
.pill{display:inline-block;padding:0 8px;border-radius:10px;font-size:.8rem;font-weight:600;color:#fff;background:var(--text)}
.pill.rot{background:var(--rot)}.pill.gelb{background:var(--gelb)}.pill.gruen{background:var(--gruen)}
.applink{margin:0 8px;font-weight:600}.meta{color:var(--muted);font-size:.9rem;margin:4px 0}.befund{margin:4px 0}.mehrwert{color:var(--muted);font-size:.9rem}
.eigene{background:var(--line);padding:0 6px;border-radius:8px;font-size:.8rem}
.medium{display:flex;gap:12px;border-top:1px dashed var(--line);margin-top:10px;padding-top:10px}
.vorschau{flex:0 0 160px}.vorschau img{max-width:160px;max-height:160px;border:1px solid var(--line);border-radius:4px}.keine{color:var(--muted);font-size:.85rem}
.gruende,.hinweise{margin:4px 0;padding-left:18px}.hinweise{color:var(--muted)}code{font-size:.8rem;color:var(--muted)}
table{border-collapse:collapse;width:100%;font-size:.9rem}th,td{border:1px solid var(--line);padding:4px 8px;text-align:left;vertical-align:top}
pre{background:var(--card);border:1px solid var(--line);border-radius:6px;padding:10px;white-space:pre-wrap;word-break:break-all}
.hinweisbox{color:var(--muted);font-size:.9rem}
@media (max-width:640px){.medium{flex-direction:column}}
</style></head><body>
<h1>ZUMApps-Prüfbericht</h1>
<div class="kopf">
  <div>Erstellt: ${ESC(datumZeit(l.start))} · Zeitraum: ${l.abDatum ? 'ab ' + ESC(datumLang(l.abDatum)) : 'neueste Apps'} bis ${ESC(datumLang(l.angeschautBis))} · gewünschte Anzahl: ${l.anzahlGewuenscht}${l.abgebrochen ? ' · <strong>Lauf abgebrochen/unvollständig</strong>' : ''}</div>
  <div class="zahlen"><span>geprüft: <strong>${z.geprueft}</strong></span><span style="color:var(--rot)">Rot: <strong>${z.rot}</strong></span><span style="color:var(--gelb)">Gelb: <strong>${z.gelb}</strong></span><span style="color:var(--gruen)">Grün: <strong>${z.gruen}</strong></span><span>Text: <strong>${z.text}</strong></span><span>nicht lesbar: <strong>${z.nichtLesbar}</strong></span></div>
  <div class="hinweisbox">Vorsortierung, keine Rechtsprüfung: „verdächtig“ und „unklar“ sind Hinweise, die Entscheidung trifft ein Mensch. Nur veröffentlichte Apps; ${l.uebersprungenNichtVeroeffentlicht} nicht veröffentlichte Zeilen der gelesenen Listenseiten wurden übersprungen.</div>
</div>
${abschnitt('Rot', g.rot)}${abschnitt('Gelb', g.gelb)}${abschnitt('Mehrwert? (wenig Inhalt, Vorschlag C1)', g.mehrwert)}${abschnitt('Grün', g.gruen)}${textZeilen}${nichtLesbar}
<section><h2>Pad-Zeile</h2><pre>${ESC(padZeile(l))}</pre></section>
<section class="hinweisbox"><h2>Technik</h2><ul>${l.listeDoku.map((d) => `<li>${ESC(d)}</li>`).join('')}</ul></section>
</body></html>`;
}

export function berichtMd(l: LaufErgebnis): string {
  const z = zaehle(l);
  const g = gruppiere(l.apps);
  const out: string[] = [];
  out.push(`# ZUMApps-Prüfbericht ${datumLang(l.start)}`, '');
  out.push(`Zeitraum: ${l.abDatum ? 'ab ' + datumLang(l.abDatum) : 'neueste Apps'} bis ${datumLang(l.angeschautBis)}. Geprüft: ${z.geprueft}, Rot: ${z.rot}, Gelb: ${z.gelb}, Grün: ${z.gruen}, nur Text: ${z.text}, nicht lesbar: ${z.nichtLesbar}.`);
  out.push('', '_Vorsortierung, keine Rechtsprüfung._', '');
  const tabelle = (titel: string, liste: AppErgebnis[]) => {
    if (!liste.length) return;
    out.push(`## ${titel} (${liste.length})`, '', '| Ampel | ID | Link | Titel | Autor | Typ | Aktualisiert | Befund |', '|---|---|---|---|---|---|---|---|');
    for (const a of liste) {
      out.push(`| ${a.mehrwertVerdacht && a.ampel !== 'rot' && a.ampel !== 'gelb' ? 'Mehrwert?' : a.ampel ? ampelText[a.ampel] : 'Text'} | ${a.id} | ${a.link} | ${md(a.titel)}${a.eigeneApp ? ' (eigene App)' : ''} | ${md(a.autor)} | ${md(a.typ)} | ${md(a.aktualisiertText)} | ${md(kurzbefund(a))} |`);
    }
    out.push('');
    for (const a of liste) {
      for (const m of a.medien.filter((x) => x.bewertung.ampel !== 'gruen')) {
        const r = m.medium.rechte;
        out.push(`- **${a.link}** Bild ${m.nr} \`${m.dateiname}\` (${ampelText[m.bewertung.ampel]}): ${lizenzSchluessel(r) || '–'} ${r.version}, Autor ${r.author || '–'}, Quelle ${r.source || '–'}, Besitzer ${m.medium.besitzerTyp}. ${m.bewertung.befunde.map((b) => `[${b.id}] ${b.text}`).join(' ')} ${m.bewertung.hinweise.join('; ')}`);
      }
    }
    if (liste.some((a) => a.medien.some((m) => m.bewertung.ampel !== 'gruen'))) out.push('');
  };
  tabelle('Rot', g.rot);
  tabelle('Gelb', g.gelb);
  tabelle('Mehrwert? (wenig Inhalt, Vorschlag C1)', g.mehrwert);
  tabelle('Grün', g.gruen);
  tabelle('Nur Text, quer lesen', g.text);
  if (l.nichtLesbar.length) {
    out.push(`## Nicht lesbar (${l.nichtLesbar.length})`, '');
    for (const a of l.nichtLesbar) out.push(`- ${a.link} ${a.titel}: ${a.grund ?? ''}`);
    out.push('');
  }
  out.push('## Pad-Zeile', '', '```', padZeile(l), '```', '');
  return out.join('\n');
}

const md = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');

/** angaben.json für die KI-Nachprüfung: je Gelb/Rot-Bild, Zuordnung über ID und Nr. */
/** Medien mit Bedenken; für IDs in `alleFuer` (Altfälle) ALLE Medien, damit die KI den heutigen Zustand mit der alten Notiz vergleichen kann. */
export function angabenJson(l: LaufErgebnis, alleFuer?: Set<string>): unknown[] {
  const aus: unknown[] = [];
  for (const a of l.apps) {
    for (const m of a.medien) {
      if (m.bewertung.ampel === 'gruen' && !(a.extremismus?.treffer.length && m.daten) && !alleFuer?.has(a.id)) continue;
      const r = m.medium.rechte;
      aus.push({
        id: a.id,
        nr: m.nr,
        datei: m.daten ? exportDateiname(a.id, m) : null,
        originalDatei: m.dateiname,
        titel: r.title,
        lizenz: lizenzSchluessel(r),
        version: r.version,
        autor: r.author,
        quelle: r.source,
        besitzer: m.medium.besitzerTyp,
        klasse: m.medium.klasse,
        ampel: ampelText[m.bewertung.ampel],
        begruendung: m.bewertung.befunde.map((b) => `${b.id}: ${b.text}`),
        hinweise: m.bewertung.hinweise,
        appLink: a.link,
        bildUrl: m.url,
      });
    }
  }
  return aus;
}

export function exportDateiname(id: string, m: MediumErgebnis): string {
  const sauber = m.dateiname.replace(/[^\w.\-äöüÄÖÜß]+/g, '_');
  return `${id}_${m.nr}_${sauber}`;
}
