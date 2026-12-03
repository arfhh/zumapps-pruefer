import { browser } from 'wxt/browser';
import { addHtml, setHtml } from '../../lib/html';
import { imEigenenTab, ladeProjektordner, ordnerUnterstuetzt, vergissProjektordner, waehleProjektordner } from '../../lib/ordner';
import { berichtHtml, datumKurz, ESC } from '../../lib/bericht';
import { erstellePlan, fuehrePlanAus, parseEntscheidungen, type EntscheidungsJson, type PlanZeile } from '../../lib/entscheidung';
import { LoginNoetigFehler } from '../../lib/fetch-lesen';
import type { AppErgebnis, LaufErgebnis, LaufOptionen } from '../../lib/lauf';
import { AUFRAEUM_PROMPT, CHAT_START_PROMPT, PANEL_ZUSATZ, baueKiPaket, erstellePrompt } from '../../lib/paket';
import { ANBIETER_NAME, benoetigteRechte, bilderFuerKi, findeEntscheidungsJson, kiBereit, KiSitzung, ladeKi, MODELL_VORSCHLAG, speichereKi, type KiAnbieter, type KiEinstellungen } from '../../lib/ki';
import { mischeRegeln, STANDARD_REGELN } from '../../lib/regeln';
import { haengeProtokoll, kontextGueltig, ladeEinstellungen, ladeOffen, ladeProtokoll, speichereEinstellungen, speichereOffen } from '../../lib/speicher';
import { ABSCHLUSS_KEY, fertig, ladeAbschluss, ladeFeedbackLauf, mitSignatur, naechsterOffener, SPEICHER_KEY as FEEDBACK_KEY, speichereAbschluss, speichereFeedbackLauf, type FeedbackLauf, type LaufAbschluss } from '../../lib/feedback';
import { fetchLesen } from '../../lib/fetch-lesen';
import { parseAppSeite } from '../../lib/app-seite';
import { bewerteMetadaten, fuegeMetaAbsatzEin, metaAbsatz } from '../../lib/metadaten';
import { leseZustand } from '../../lib/aktionen';
import { istZuAlt, gibtNeuere, type VersionsHinweis } from '../../lib/version';
import { aendereAnbieter, aendereStand, faelligAm, leseStand, leseStandApp, leererStand, standText, type Stand } from '../../lib/stand';
import { anbieterText, entferne, ergaenze, GRUPPEN, GRUPPEN_NAME, pruefeEintrag, standardAnbieter, wendeAnbieterAn, type AnbieterEintrag, type AnbieterListe } from '../../lib/anbieter';
import { begrenzeZiel, ZIEL_MAX, ZIEL_MIN, faelligeIds, schnellAktuell, schnellKomplett, type Offen, type SchnellErgebnis, type Strang } from '../../lib/straenge';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const MAX_BILD = 8 * 1024 * 1024;

let stand: Stand = leererStand();
let standId = '48601';
let offen: Offen | null = null;
let letzterLauf: SchnellErgebnis | null = null;
let abbruch: AbortController | null = null;
let plan: PlanZeile[] = [];
let planJson: EntscheidungsJson | null = null;
/** Anbieterlisten aus der Stand-App; null = Stand-App hat noch keine Liste (eingebaute gilt). */
let anbieter: AnbieterListe | null = null;
/** Versionszeilen aus der Stand-App */
let versionHinweis: VersionsHinweis = { aktuell: null, mindest: null, neu: '' };
const MEINE_VERSION = browser.runtime.getManifest().version;
const zuAlt = () => istZuAlt(MEINE_VERSION, versionHinweis);
const wirksameAnbieter = (): AnbieterListe => anbieter ?? standardAnbieter(STANDARD_REGELN);

/** Stand und Anbieterlisten frisch aus der Stand-App holen. */
async function frisch() {
  const r = await leseStandApp(standId);
  versionHinweis = r.version;
  stand = r.stand;
  anbieter = r.anbieter;
  zeigeAnbieter();
}

function zeigeAnbieter() {
  // Keine Anzeige mehr: Die Listen werden in der Stand-App von Hand gepflegt oder von der KI per JSON (anbieterNeu) ergänzt.
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;
/** Meldung oben im Panel UND als Hinweis am unteren Bildschirmrand (sichtbar, egal wo man gescrollt hat). */
function meldung(text: string, fehler = false) {
  const m = $('meldung');
  m.textContent = text;
  m.className = 'meldung' + (fehler ? ' fehler' : '');
  m.hidden = !text;
  const t = $('toast');
  clearTimeout(toastTimer);
  t.hidden = !text;
  if (!text) return;
  t.textContent = text;
  t.className = 'toast' + (fehler ? ' fehler' : '');
  if (!fehler) toastTimer = setTimeout(() => (t.hidden = true), Math.min(12000, 3500 + text.length * 40));
}
/** Knopf kurz mit Häkchen beschriften („✓ Kopiert“). */
function blitz(id: string, text: string) {
  const b = $(id);
  const alt = b.dataset.alt ?? b.textContent ?? '';
  b.dataset.alt = alt;
  b.textContent = '✓ ' + text;
  setTimeout(() => { b.textContent = b.dataset.alt ?? alt; }, 2500);
}
function kontextPruefen(): boolean {
  if (zuAlt()) {
    meldung(`Update benötigt: Diese Version (${MEINE_VERSION}) ist älter als die Mindestversion ${versionHinweis.mindest}. ${versionHinweis.neu ? 'Neu: ' + versionHinweis.neu + '. ' : ''}Die neue Version: https://github.com/arfhh/zumapps-pruefer (Download-Link in der README).`, true);
    return false;
  }
  if (kontextGueltig()) return true;
  meldung('Die Erweiterung wurde neu geladen. Bitte diese Seite einmal neu laden (F5).', true);
  return false;
}
/** Name des gewählten Projektordners (chrome.storage, damit auch das eingebettete Panel ihn kennt; das Handle liegt in IndexedDB). */
const ORDNER_KEY = 'projektordnerName';
/** Rückfrage als Knöpfe im Panel statt als Browser-Dialog. Löst mit true (erster Knopf) oder false auf. */
function wahl(text: string, ja: string, nein: string): Promise<boolean> {
  return new Promise((fertig) => {
    const m = $('meldung');
    m.className = 'meldung';
    m.hidden = false;
    m.textContent = text;
    const k = document.createElement('div');
    k.className = 'knoepfe';
    for (const [label, wert] of [[ja, true], [nein, false]] as const) {
      const b = document.createElement('button');
      b.textContent = label;
      if (wert) b.className = 'primaer';
      b.addEventListener('click', () => { m.hidden = true; fertig(wert); });
      k.append(b);
    }
    m.append(k);
    m.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
}
/**
 * Paket in <Projektordner>/Import ablegen und entpacken (0.14.0: immer über den Hintergrund,
 * der unsichtbar im Offscreen-Dokument schreibt; nur nach einem Chrome-Neustart ggf. ein Hilfs-Tab mit einem Klick).
 * Gibt den Ordnernamen zurück oder null (dann normaler Download).
 */
async function paketInProjektordner(dateiname: string, zip: Uint8Array): Promise<string | null> {
  const name = ((await browser.storage.local.get(ORDNER_KEY))[ORDNER_KEY] as string | undefined)
    ?? ((await browser.runtime.sendMessage({ typ: 'ordner-name' }).catch(() => null)) as string | null) ?? undefined;
  if (!name) return null; // kein Projektordner gewählt: normaler Download
  let s = '';
  for (let i = 0; i < zip.length; i += 0x8000) s += String.fromCharCode(...zip.subarray(i, i + 0x8000));
  const b64 = btoa(s);
  try {
    let r = (await browser.runtime.sendMessage({ typ: 'ablage-start', dateiname, zip: b64 })) as { ok: boolean; grund?: string; text: string; n?: number } | undefined;
    if (r && !r.ok && r.grund === 'voll') {
      const weiter = await wahl(`Im Ordner ${name}/Import liegen noch ${r.n} Einträge (letzter Lauf nicht aufgeräumt?).`, 'Trotzdem dort ablegen', 'In den Download-Ordner');
      if (!weiter) return null;
      r = (await browser.runtime.sendMessage({ typ: 'ablage-start', dateiname, zip: b64, trotzVoll: true })) as typeof r;
    }
    if (r?.ok) return r.text;
    meldung(`Ablegen in „${name}/Import“ nicht möglich (${r?.text || 'Tab geschlossen?'}) – Paket geht in den Download-Ordner.`, true);
  } catch (e) {
    meldung(`Ablegen in „${name}/Import“ fehlgeschlagen (${(e as Error).message}) – Paket geht in den Download-Ordner.`, true);
  }
  return null;
}
async function zeigeProjektordner() {
  let name = ((await browser.storage.local.get(ORDNER_KEY))[ORDNER_KEY] as string | undefined)
    ?? ((await browser.runtime.sendMessage({ typ: 'ordner-name' }).catch(() => null)) as string | null) ?? undefined;
  // Übergang: vor 0.13.2 gewählter Ordner steht nur in IndexedDB – Namen nachtragen (nur im eigenen Tab lesbar)
  if (!name && imEigenenTab() && ordnerUnterstuetzt()) {
    const alt = await ladeProjektordner();
    if (alt) { name = alt.name; await browser.storage.local.set({ [ORDNER_KEY]: name }); }
  }
  const h = name ? { name } : null;
  $('ordnerName').textContent = !ordnerUnterstuetzt() ? 'In diesem Browser nicht möglich – Pakete gehen in den Download-Ordner.' : h ? `Gewählt: ${h.name} (Pakete landen entpackt in ${h.name}/Import)` : 'Kein Ordner gewählt – Pakete gehen in den Download-Ordner (Unterordner zumapps-pruefer).';
  $('ordnerVergessenBtn').hidden = !h;
}
function laden(blob: Blob, dateiname: string) {
  const url = URL.createObjectURL(blob);
  void browser.downloads
    .download({ url, filename: `zumapps-pruefer/${dateiname}`, saveAs: false })
    .then(() => { if (!/^paket-/.test(dateiname)) meldung(`Datei „${dateiname}“ liegt im Download-Ordner (Unterordner zumapps-pruefer).`); })
    .catch(() => meldung('Download nicht möglich (Kontext verloren?). Bitte die Seite neu laden.', true))
    .finally(() => setTimeout(() => URL.revokeObjectURL(url), 60_000));
}
const fehlerText = (e: unknown) => (e instanceof LoginNoetigFehler ? 'Bitte einloggen: ' + e.message : (e as Error).name === 'AbortError' ? 'Abgebrochen.' : 'Fehler: ' + (e as Error).message);
const kurz = (iso: string) => datumKurz(new Date(iso));

async function laufOptionen(): Promise<LaufOptionen> {
  const e = await ladeEinstellungen();
  const liste = wirksameAnbieter();
  let regeln = wendeAnbieterAn(STANDARD_REGELN, liste);
  if (e.regelnUeberschreibung) {
    try {
      regeln = mischeRegeln(regeln, JSON.parse(e.regelnUeberschreibung));
    } catch {
      meldung('Die Regel-Überschreibung ist kein gültiges JSON; es gelten die Standardregeln.', true);
    }
  }
  const prog = $('fortschritt') as HTMLProgressElement;
  return {
    abDatum: null, anzahl: 50, pruefername: e.pruefername, meineNamen: e.meineNamen.split(',').map((s) => s.trim()).filter(Boolean), regeln, anbieter: liste,
    signal: abbruch?.signal, maxBildBytes: MAX_BILD,
    onFortschritt: (f) => {
      $('fortschrittText').textContent = f.text;
      if (f.gesamt) {
        prog.max = f.gesamt;
        prog.value = f.aktuell ?? 0;
      }
    },
  };
}

async function mitLauf<T>(arbeit: () => Promise<T>): Promise<T | undefined> {
  if (!kontextPruefen()) return undefined;
  meldung('');
  abbruch = new AbortController();
  document.querySelectorAll('button').forEach((b) => b.id !== 'abbrechen' && b.setAttribute('disabled', ''));
  $('abbrechen').removeAttribute('disabled');
  const prog = $('fortschritt') as HTMLProgressElement;
  prog.hidden = false;
  prog.removeAttribute('value');
  try {
    return await arbeit();
  } catch (e) {
    meldung(fehlerText(e), (e as Error).name !== 'AbortError');
    return undefined;
  } finally {
    abbruch = null;
    prog.hidden = true;
    document.querySelectorAll('button').forEach((b) => b.removeAttribute('disabled'));
    $('abbrechen').setAttribute('disabled', '');
    aktualisiereAnzeige();
  }
}

function aktualisiereAnzeige() {
  const alt = zuAlt();
  for (const id of ['startAktuell', 'startKomplett', 'startKomplettC', 'paketLaden', 'chatPaketLaden', 'kiPaketLaden']) {
    const b = document.getElementById(id);
    if (b && !b.dataset.text) b.dataset.text = b.textContent ?? '';
    if (b) b.textContent = alt ? 'Update benötigt' : b.dataset.text ?? '';
  }
  const vb = $('versionBox');
  vb.hidden = !(alt || gibtNeuere(MEINE_VERSION, versionHinweis));
  vb.className = 'meldung' + (alt ? ' fehler' : '');
  vb.textContent = alt
    ? `Update benötigt: Version ${MEINE_VERSION} ist zu alt (Mindestversion ${versionHinweis.mindest}). ${versionHinweis.neu ? 'Neu: ' + versionHinweis.neu + '. ' : ''}Die neue Version: https://github.com/arfhh/zumapps-pruefer (Download-Link in der README).`
    : `Es gibt eine neuere Version (${versionHinweis.aktuell}, du hast ${MEINE_VERSION}). ${versionHinweis.neu ? 'Neu: ' + versionHinweis.neu + '. ' : ''}Du kannst weiterarbeiten.`;
  const f = faelligeIds(stand).length;
  const nA = stand.ausstehend.length;
  setHtml($('zaehler'), `Apps geprüft: <b class="ok">${stand.geprueft.komplett + stand.geprueft.aktuell}</b> · Aktuell geprüft: <b class="ok">${stand.geprueft.aktuell}</b> · Ausstehend: <b class="offen">${nA}</b>${f ? ` <span class="faellig">(davon fällig ${f})</span>` : ''}`);
  $('standText').textContent = `Stand-App ${standId}: Komplett bis ID ${stand.komplett} · nur © bis ID ${stand.komplettC} · Aktuell bis ${stand.aktuell ? kurz(stand.aktuell.iso) + ' (ID ' + stand.aktuell.id + ')' : '–'}`;
  $('aktuellInfo').textContent = stand.aktuell ? `Aktueller Stand: ${kurz(stand.aktuell.iso)}. Fällige Altfälle (${f}) kommen zuerst ins nächste Paket.` : 'Der Stand ist noch leer. Bitte ein Startdatum wählen.';
  $('startDatumBox').hidden = !!stand.aktuell;
  $('komplettInfo').textContent = `Stand: alle IDs bis ${stand.komplett} geprüft. Fällige Altfälle (${f}) kommen zuerst ins nächste Paket.`;
  $('komplettCInfo').textContent = `„Komplett nur ©“ steht bei ID ${stand.komplettC} (${stand.geprueft.komplettC} Apps gelesen).`;
  $('offenBox').hidden = !offen;
  if (offen) {
    setHtml($('offenText'), `<strong>Offen (${offen.strang}):</strong> ${offen.ids.length} Fälle zu klären. ${ESC(offen.zusammenfassung)}`);
    $('paketLaden').toggleAttribute('hidden', offen.ids.length === 0);
    $('chatPaketLaden').toggleAttribute('hidden', offen.ids.length === 0);
    $('kiPaketLaden').toggleAttribute('hidden', offen.ids.length === 0 || !kiBereit(kiEinst));
  }
  const gesperrt = !!offen && offen.ids.length > 0;
  // Solange Fälle offen sind, gibt es nur den Weg über Paket und das Feld „Ergebnis der KI einfügen“.
  document.querySelectorAll<HTMLElement>('.reiter button[data-tab="aktuell"], .reiter button[data-tab="komplett"]').forEach((b) => (b.hidden = gesperrt));
  if (gesperrt && (!$('tab-aktuell').hidden || !$('tab-komplett').hidden)) wechsleTab('keiner');
  if (!gesperrt && !document.querySelector('.tab:not([hidden])')) wechsleTab('aktuell');
  einfuegenSichtbar();
}

async function standLaden() {
  const e = await ladeEinstellungen();
  standId = e.standAppId;
  const url = `https://my.apps.zum.de/apps/${encodeURIComponent(standId)}`;
  ($('standLink') as HTMLAnchorElement).href = url;
  $('standLink').textContent = url;
  ($('standEditLink') as HTMLAnchorElement).href = url + '/edit';
  try {
    await frisch();
  } catch (err) {
    $('standText').textContent = '';
    meldung('Stand-App nicht lesbar: ' + fehlerText(err), true);
  }
  offen = await ladeOffen();
  aktualisiereAnzeige();
}

/** Zeiger im Stand nachziehen (nur vorwärts), wenn nichts mehr zu klären ist. */
async function zeigerWeiterschieben(o: Offen) {
  stand = await aendereStand(standId, (s) => {
    if (o.zeiger.komplett && o.zeiger.komplett > s.komplett) s.komplett = o.zeiger.komplett;
    if (o.zeiger.komplettC && o.zeiger.komplettC > s.komplettC) s.komplettC = o.zeiger.komplettC;
    const a = o.zeiger.aktuell;
    if (a && (!s.aktuell || new Date(a.iso) > new Date(s.aktuell.iso))) s.aktuell = a;
    if (o.geprueft) s.geprueft = { ...s.geprueft, [o.strang]: (s.geprueft[o.strang] ?? 0) + o.geprueft };
  });
  await speichereOffen(null);
  offen = null;
}

/** beide Eingabefelder auf denselben Wert setzen */
function zielAnzeigen(n: number) {
  ($('anzahlAktuell') as HTMLInputElement).value = String(n);
  ($('anzahlKomplett') as HTMLInputElement).value = String(n);
}

async function lauf(art: Strang) {
  if (offen && offen.ids.length) return meldung('Es sind noch Apps offen. Bitte zuerst das KI-Paket abarbeiten (oder die offene Liste verwerfen).', true);
  const erg = await mitLauf(async () => {
    await frisch(); // frischen Stand und Anbieterliste holen
    const o = await laufOptionen();
    const feld = $(art === 'aktuell' ? 'anzahlAktuell' : 'anzahlKomplett') as HTMLInputElement;
    const roh = Number(feld.value);
    const n = begrenzeZiel(roh);
    if (roh !== n) { feld.value = String(n); meldung(`Die Zahl muss zwischen ${ZIEL_MIN} und ${ZIEL_MAX} liegen. Es wird mit ${n} geprüft.`); }
    zielAnzeigen(n);
    void speichereEinstellungen({ ziel: n });
    if (art !== 'aktuell') return schnellKomplett(stand, n, o, new Date(), art === 'komplettC');
    const sd = ($('startDatum') as HTMLInputElement).value;
    if (!stand.aktuell && !sd) throw new Error('Der Stand „Aktuell“ ist leer: Bitte unter „Einstellungen“ ein Startdatum eintragen.');
    return schnellAktuell(stand, sd ? new Date(sd + 'T00:00:00') : null, n, o);
  });
  if (!erg) return;
  letzterLauf = erg;
  offen = erg.offen;
  await speichereOffen(offen);
  $('zusammenfassung').textContent = offen.zusammenfassung;
  $('ergebnis').hidden = false;
  if (offen.ids.length === 0) {
    await mitLauf(async () => zeigerWeiterschieben(offen!));
    meldung('Nichts zu klären. Der Stand wurde weitergeschoben.');
  }
  aktualisiereAnzeige();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (offen.ids.length) meldung(`Prüfung fertig: ${offen.ids.length} Fälle zur manuellen Prüfung. Weiter mit „Paket laden + Claude-Prompt (Cowork)“ oder „Paket laden + Chat-Prompt (ChatGPT/Claude.ai)“.`);
}

/** In die Zwischenablage kopieren (muss direkt im Klick geschehen, bevor etwas Langes läuft). */
async function kopiere(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const t = document.createElement('textarea');
    t.value = text;
    t.style.position = 'fixed';
    t.style.opacity = '0';
    document.body.appendChild(t);
    t.select();
    const ok = document.execCommand('copy');
    t.remove();
    return ok;
  }
}

/** Paket bauen. Cowork: ZIP + Prompt in der Zwischenablage. Chat (ChatGPT, Claude.ai …): nur CHAT-PAKET-….txt herunterladen und kopieren. */
/** Gelöschte Apps (404, nicht im Stand) aus der offenen Liste nehmen – sonst bleibt der Zeiger hängen. */
async function geloeschteAustragen(geloescht: string[]) {
  if (!offen || !geloescht.length) return;
  offen.ids = offen.ids.filter((i) => !geloescht.includes(i));
  await speichereOffen(offen);
  meldung(`Gelöscht und deshalb erledigt: ${geloescht.join(', ')}.`);
}

async function paketLaden(modus: 'cowork' | 'chat' = 'cowork') {
  if (!offen || !offen.ids.length) return;
  const o = offen;
  if (modus === 'chat') {
    const p = await mitLauf(async () => {
      await frisch();
      return baueKiPaket(o, stand, await laufOptionen());
    });
    if (!p) return;
    await geloeschteAustragen(p.geloescht);
    laden(new Blob([p.chatZip as unknown as BlobPart], { type: 'application/zip' }), p.chatDateiname);
    letztesChatPaket = p.chatPaket;
    $('chatPaketBtn').hidden = false;
    window.__paketIds = p.ids;
    const kopiert = await kopiere(CHAT_START_PROMPT);
    meldung(`Chat-Paket „${p.name}“ (${p.ids.length} Apps) als ${p.chatDateiname} heruntergeladen (nur Anleitung, Daten und Bilder mit Bedenken)${kopiert ? ', Startprompt kopiert' : ''}. In einem neuen Chat (ChatGPT, Claude.ai …) das ZIP hochladen, ${kopiert ? 'Startprompt einfügen' : 'schreiben: „Lies CHAT-PAKET.txt im ZIP und folge dem Ablauf.“'} und abschicken. Kann der Chat keine ZIPs: „Chat-Paket als Text kopieren“ und einfügen. Das Feld für das Ergebnis der KI steht unten.`);
    einfuegenSichtbar();
    setTimeout(() => $('einfuegenBox').scrollIntoView({ behavior: 'smooth', block: 'start' }), 1500);
    return;
  }
  const kopiert = await kopiere(erstellePrompt((await ladeEinstellungen()).pruefername, wirksameAnbieter()));
  const p = await mitLauf(async () => {
    await frisch();
    return baueKiPaket(o, stand, await laufOptionen());
  });
  if (!p) return;
  await geloeschteAustragen(p.geloescht);
  const imOrdner = await paketInProjektordner(p.dateiname, p.zip);
  if (!imOrdner) laden(new Blob([p.zip as unknown as BlobPart], { type: 'application/zip' }), p.dateiname);
  letztesChatPaket = p.chatPaket;
  $('chatPaketBtn').hidden = false;
  window.__paketIds = p.ids;
  if (imOrdner) meldung(`Paket „${p.name}“ (${p.ids.length} Apps) liegt entpackt in ${imOrdner}/Import${kopiert ? ', Prompt kopiert' : ' (Prompt konnte nicht kopiert werden: er liegt als PROMPT.txt in Import)'}. Jetzt den Prompt in Cowork einfügen. Das Feld für das Ergebnis der KI steht unten.`);
  else meldung(`Paket „${p.name}“ (${p.ids.length} Apps) heruntergeladen${kopiert ? ', Prompt kopiert' : ' (Prompt konnte nicht kopiert werden: er liegt als PROMPT.txt im ZIP)'}. ZIP in den Ordner Import legen und entpacken, dann den Prompt in Cowork einfügen. Das Feld für das Ergebnis der KI steht unten.`);
  einfuegenSichtbar();
  setTimeout(() => $('einfuegenBox').scrollIntoView({ behavior: 'smooth', block: 'start' }), 1500);
}

// ---------- KI im Panel (API-Schlüssel oder Offline-KI) ----------
let kiEinst: KiEinstellungen = { anbieter: 'aus', modell: '', schluessel: '', url: '', internet: true };
let kiSitzung: KiSitzung | null = null;
let kiAbbruch: AbortController | null = null;
const kiMitschrift: string[] = [];

function kiZeile(art: 'ki' | 'ich' | 'wz', text: string) {
  const d = document.createElement('div');
  d.className = art;
  d.textContent = text;
  $('kiLog').appendChild(d);
  d.scrollIntoView({ block: 'end' });
  kiMitschrift.push(`${art === 'ki' ? 'KI' : art === 'ich' ? 'ADMIN' : 'WERKZEUG'}: ${text}`);
}

function kiFormularZeigen() {
  const a = ($('kiAnbieter') as HTMLSelectElement).value as KiAnbieter;
  $('kiSchluesselBox').hidden = a === 'aus' || a === 'lokal';
  $('kiUrlBox').hidden = a !== 'lokal';
  const m = $('kiModell') as HTMLInputElement;
  if (a !== 'aus') m.placeholder = 'z. B. ' + MODELL_VORSCHLAG[a];
}

function kiFormularLesen(): KiEinstellungen {
  const a = ($('kiAnbieter') as HTMLSelectElement).value as KiAnbieter;
  const modell = ($('kiModell') as HTMLInputElement).value.trim() || (a !== 'aus' ? MODELL_VORSCHLAG[a] : '');
  return { anbieter: a, modell, schluessel: ($('kiSchluessel') as HTMLInputElement).value.trim(), url: ($('kiUrl') as HTMLInputElement).value.trim() || 'http://localhost:11434/v1', internet: ($('kiInternet') as HTMLInputElement).checked };
}

/** Rechte anfragen (muss direkt im Klick passieren). */
async function kiRechte(k: KiEinstellungen): Promise<boolean> {
  const origins = benoetigteRechte(k);
  if (!origins.length) return true;
  try {
    if (await browser.permissions.contains({ origins })) return true;
    return await browser.permissions.request({ origins });
  } catch {
    return false;
  }
}

async function kiSpeichern() {
  const k = kiFormularLesen();
  if (k.anbieter !== 'aus' && !(await kiRechte(k))) return meldung('Ohne das Zugriffsrecht kann die Erweiterung die KI nicht erreichen. Nichts gespeichert.', true);
  await speichereKi(k);
  kiEinst = k;
  ($('kiModell') as HTMLInputElement).value = k.modell;
  aktualisiereAnzeige();
  meldung(k.anbieter === 'aus' ? 'KI im Panel ausgeschaltet.' : `Gespeichert: ${ANBIETER_NAME[k.anbieter]}, Modell ${k.modell}${k.internet ? ', mit Internet' : ', ohne Internet'}.${kiBereit(k) ? '' : ' Es fehlt noch der API-Schlüssel bzw. die Adresse.'}`, !kiBereit(k) && k.anbieter !== 'aus');
}

async function kiTesten() {
  const k = kiFormularLesen();
  if (!kiBereit(k)) return meldung('Bitte KI, Modell und Schlüssel bzw. Adresse ausfüllen.', true);
  if (!(await kiRechte(k))) return meldung('Zugriffsrecht abgelehnt.', true);
  meldung('Teste die Verbindung …');
  try {
    const t = await new KiSitzung({ ...k, internet: false }, 'Antworte knapp auf Deutsch.').sende('Antworte nur mit: Verbindung steht.');
    meldung(`Antwort der KI: „${t.slice(0, 120)}“`);
  } catch (e) {
    meldung(`Verbindung fehlgeschlagen: ${(e as Error).message}${k.anbieter === 'lokal' ? ' – läuft Ollama/LM Studio? Bei Ollama ggf. OLLAMA_ORIGINS="chrome-extension://*" setzen.' : ''}`, true);
  }
}

async function kiSchritt(text: string, bilder: ReturnType<typeof bilderFuerKi>['bilder'] = []) {
  if (!kiSitzung) return;
  kiAbbruch = new AbortController();
  ($('kiSenden') as HTMLButtonElement).disabled = true;
  const warte = document.createElement('div');
  warte.className = 'wz';
  warte.textContent = 'KI denkt nach …';
  $('kiLog').appendChild(warte);
  try {
    const antwort = await kiSitzung.sende(text, bilder, { signal: kiAbbruch.signal, onEreignis: (e) => kiZeile('wz', 'Werkzeug – ' + e.text) });
    warte.remove();
    kiZeile('ki', antwort || '(leere Antwort – schreib „weiter“)');
    const json = findeEntscheidungsJson(antwort);
    if (json) {
      setHtml($('planBox'), '');
      $('aufraeumBox').hidden = true;
      $('eingabeTeil').hidden = false;
      ($('jsonText') as HTMLTextAreaElement).value = json;
      einfuegenSichtbar();
      meldung('Die KI hat das Entscheidungs-JSON geliefert. Es steht jetzt unten im Feld – prüfen und „Ausführen und speichern“.');
    }
  } catch (e) {
    warte.remove();
    kiZeile('wz', 'Fehler: ' + (e as Error).message + ' – du kannst es mit „weiter“ erneut versuchen.');
  } finally {
    ($('kiSenden') as HTMLButtonElement).disabled = false;
    kiAbbruch = null;
  }
}

async function kiPaketLaden() {
  if (!offen || !offen.ids.length) return;
  if (!kiBereit(kiEinst)) return meldung('Erst unter „Einstellungen“ die KI einrichten.', true);
  if (!(await kiRechte(kiEinst))) return meldung('Zugriffsrecht für die KI fehlt.', true);
  const o = offen;
  const p = await mitLauf(async () => {
    await frisch();
    return baueKiPaket(o, stand, await laufOptionen());
  });
  if (!p) return;
  await geloeschteAustragen(p.geloescht);
  letztesChatPaket = p.chatPaket;
  $('chatPaketBtn').hidden = false;
  window.__paketIds = p.ids;
  const { bilder, weggelassen } = bilderFuerKi(p.bilder);
  kiSitzung = new KiSitzung(kiEinst, p.chatPaket + PANEL_ZUSATZ);
  $('kiLog').textContent = '';
  kiMitschrift.length = 0;
  $('kiName').textContent = `· ${ANBIETER_NAME[kiEinst.anbieter]} · ${kiEinst.modell}${kiEinst.internet ? ' · mit Internet' : ''}`;
  $('kiBox').hidden = false;
  einfuegenSichtbar();
  $('kiBox').scrollIntoView({ behavior: 'smooth', block: 'start' });
  meldung(`Paket „${p.name}“ (${p.ids.length} Apps, ${bilder.length} Bilder) an die KI übergeben.${weggelassen.length ? ` Nicht mitgeschickt (Format/Größe): ${weggelassen.length} Bild(er) – in der App ansehen.` : ''}`);
  kiZeile('ich', `[Paket ${p.name}: ${p.ids.length} Apps, ${bilder.length} Bilder] Fang mit der Übersicht an.`);
  await kiSchritt('Hier sind die Bilder mit Bedenken aus dem Paket. Fang mit der Übersicht an.', bilder);
}

function kiSendenKlick() {
  const f = $('kiEingabe') as HTMLTextAreaElement;
  const t = f.value.trim();
  if (!t || !kiSitzung || kiAbbruch) return;
  f.value = '';
  kiZeile('ich', t);
  void kiSchritt(t);
}

function planTabelle() {
  const z = plan.map((p) => {
    const aktion = p.abgelehnt ? `abgelehnt: ${p.abgelehnt}` : { online: 'WIEDER ONLINE stellen + aus Stand entfernen', offline: 'offline nehmen', loeschen: 'LÖSCHEN', 'nur-stand': 'im Stand vermerken', 'stand-entfernen': 'aus Stand entfernen' }[p.aktion!];
    const fb = p.feedback ? `<details><summary>ja (${p.feedback.length} Zeichen)</summary><div class="fbtext">${ESC(p.feedback).replace(/\n/g, '<br>')}</div></details>` : '–';
    return `<tr class="${p.abgelehnt ? 'abgelehnt' : p.aktion === 'loeschen' ? 'loeschen' : ''}"><td><a href="https://apps.zum.de/apps/${p.id}" target="_blank" rel="noreferrer">${p.id}</a></td><td>${ESC(p.code)}</td><td>${ESC(aktion ?? '')}</td><td>${ESC(p.notiz)}</td><td>${fb}</td></tr>`;
  });
  setHtml($('planBox'), `<table><thead><tr><th>App</th><th>Code</th><th>Aktion</th><th>Notiz</th><th>Feedback</th></tr></thead><tbody>${z.join('')}</tbody></table>`);
}

async function planPruefen(): Promise<boolean> {
  const text = ($('jsonText') as HTMLTextAreaElement).value;
  if (!offen) { meldung('Es gibt kein offenes Paket. Erst unter „Aktuell“ oder „Komplett“ prüfen.', true); return false; }
  let j: EntscheidungsJson;
  try {
    j = parseEntscheidungen(text);
  } catch (e) {
    meldung((e as Error).message, true);
    return false;
  }
  const o = offen;
  const p = await mitLauf(async () => {
    await frisch();
    // erlaubt: die IDs des zuletzt heruntergeladenen Pakets (oder, falls unbekannt, die ersten 15 der offenen Liste)
    const erlaubt = window.__paketIds ?? o.ids;
    return erstellePlan(j, erlaubt, stand);
  });
  if (!p) return false;
  planJson = j;
  plan = p;
  planTabelle();
  const neuA = j.anbieterNeu ?? [];
  if (neuA.length) {
    addHtml($('planBox'), `<p><b>Neue Anbieter für die gemeinsame Liste (werden beim Ausführen eingetragen):</b></p><table><thead><tr><th>Anbieter</th><th>Liste</th><th>Hinweis</th></tr></thead><tbody>${neuA
      .map((a) => `<tr><td>${ESC(a.begriff)}</td><td>${ESC(GRUPPEN_NAME[a.gruppe])}</td><td>${ESC(a.hinweis)}</td></tr>`).join('')}</tbody></table>`);
  }
  const ok = plan.filter((x) => x.aktion).length;
  meldung(`${ok} von ${plan.length} Einträgen ausführbar${ok < plan.length ? ', der Rest ist abgelehnt (rot)' : ''}${neuA.length ? `, ${neuA.length} neue(r) Anbieter` : ''}.`, ok === 0 && !neuA.length);
  return ok > 0 || neuA.length > 0;
}

/** Anzeige des Feedback-Laufs im Kasten „Ergebnis der KI einfügen“. */
function zeigeFeedbackLauf(l: FeedbackLauf | null) {
  const box = $('feedbackBox');
  if (!l) { box.hidden = true; einfuegenSichtbar(); return; }
  const n = (st: string) => l.eintraege.filter((e) => e.status === st).length;
  const naechster = naechsterOffener(l);
  box.hidden = false;
  einfuegenSichtbar();
  setHtml($('feedbackText'), `<b>Feedback-Schritt (Paket ${ESC(l.paket)})</b>: ${n('gesendet')} gespeichert · ${n('uebersprungen')} übersprungen · ${n('offen')} offen.<br>`
    + (naechster ? `Als Nächstes: <a href="https://apps.zum.de/apps/${naechster.id}" target="_blank" rel="noreferrer">App ${naechster.id}</a>. Der Text ist dort schon eingetragen, du klickst selbst auf „Speichern“.` : 'Alle Feedbacks erledigt – jetzt werden Apps offline genommen und der Stand geschrieben.'));
  $('feedbackWeiterBtn').textContent = naechster ? 'Nächste App öffnen' : 'Ausführung fortsetzen';
}

async function starteFeedback(fb: PlanZeile[]) {
  const name = (await ladeEinstellungen()).pruefername;
  let panelTabId: number | undefined;
  try { panelTabId = (await browser.tabs.getCurrent())?.id; } catch { panelTabId = undefined; }
  // Eingebettetes Fenster (Rahmen auf admin/content): getCurrent() liefert nichts – der Hintergrund kennt den Tab des Absenders (0.15.4)
  if (panelTabId === undefined) {
    try { const t = await browser.runtime.sendMessage({ typ: 'eigener-tab' }); if (typeof t === 'number') panelTabId = t; } catch { /* dann öffnet der Hintergrund am Ende den Prüfer-Tab */ }
  }
  // Fehlt die Lizenzangabe der App (Metadaten „U“), hängen wir an jedes Feedback (außer OK) den Hinweis-Absatz an.
  const texte = new Map<string, string>();
  for (const p of fb) {
    let t = mitSignatur(p.feedback!, name);
    if (p.code !== 'OK') {
      try {
        const s = parseAppSeite(await fetchLesen(`https://my.apps.zum.de/apps/${p.id}`), p.id);
        if (bewerteMetadaten(s.metadaten).fehlt) {
          const z = await leseZustand(p.id).catch(() => null);
          t = fuegeMetaAbsatzEin(t, metaAbsatz(z?.autor ?? '', `https://apps.zum.de/apps/${p.id}`));
        }
      } catch { /* Metadaten nicht lesbar: Feedback bleibt ohne Zusatz */ }
    }
    texte.set(p.id, t);
  }
  const l: FeedbackLauf = {
    paket: planJson?.paket ?? '', gestartet: new Date().toISOString(),
    eintraege: fb.map((p) => ({ id: p.id, code: p.code, text: texte.get(p.id)!, status: 'offen' as const })),
    plan, json: planJson!, ...(panelTabId !== undefined ? { panelTabId } : {}),
  };
  await speichereFeedbackLauf(l);
  zeigeFeedbackLauf(l);
  await browser.tabs.create({ url: `https://my.apps.zum.de/apps/${fb[0].id}`, active: true });
  meldung(`Feedback-Schritt gestartet: ${fb.length} App(s) öffnen sich nacheinander. Jeweils Text prüfen und auf „Speichern“ klicken. Danach geht es hier automatisch weiter.`);
}

let weiterLaeuft = false;
let letztesChatPaket = '';
const PANEL_KENNUNG = Math.random().toString(36).slice(2);
/** Nach dem Feedback: übersprungene Apps nicht ausführen, Rest wie bisher. */
async function weiterNachFeedback() {
  const l = await ladeFeedbackLauf();
  if (!l || !fertig(l) || weiterLaeuft || (l.ausfuehrer && l.ausfuehrer !== PANEL_KENNUNG)) return;
  weiterLaeuft = true;
  try {
    // Ausführung für diese Panel-Instanz beanspruchen und nach kurzer Pause prüfen, ob niemand anderes schneller war
    await speichereFeedbackLauf({ ...l, ausfuehrer: PANEL_KENNUNG });
    await new Promise((r) => setTimeout(r, 300 + Math.random() * 300));
    const k = await ladeFeedbackLauf();
    if (!k || k.ausfuehrer !== PANEL_KENNUNG) return;
    const ueber = new Set(l.eintraege.filter((e) => e.status === 'uebersprungen').map((e) => e.id));
    plan = l.plan.map((p) => (ueber.has(p.id) && p.aktion ? { ...p, aktion: undefined, abgelehnt: 'Feedback übersprungen – nichts ausgeführt' } : p));
    planJson = l.json;
    const ok = await ausfuehren();
    if (ok) await speichereFeedbackLauf(null);
    zeigeFeedbackLauf(ok ? null : l);
  } finally {
    weiterLaeuft = false;
  }
}

async function feedbackWeiter() {
  const l = await ladeFeedbackLauf();
  if (!l) return zeigeFeedbackLauf(null);
  const n = naechsterOffener(l);
  if (n) { await browser.tabs.create({ url: `https://my.apps.zum.de/apps/${n.id}`, active: true }); meldung(`App ${n.id} ist in einem neuen Tab geöffnet. Text prüfen und selbst auf „Speichern“ klicken.`); }
  else { meldung('Alle Feedbacks erledigt – die Ausführung läuft jetzt.'); await weiterNachFeedback(); }
}

async function feedbackAbbrechen() {
  if (!window.confirm('Feedback-Schritt abbrechen? Bereits gespeicherte Kommentare bleiben unter den Apps stehen; offline genommen und im Stand eingetragen wird NICHTS. Danach das JSON neu einfügen.')) return meldung('Feedback-Schritt läuft weiter.');
  await speichereFeedbackLauf(null);
  zeigeFeedbackLauf(null);
  meldung('Feedback-Schritt abgebrochen.');
}

async function planAusfuehren() {
  if (await ladeFeedbackLauf()) return meldung('Es läuft noch ein Feedback-Schritt. Bitte erst abschließen oder abbrechen (Kasten oben).', true);
  const todo = plan.filter((p) => p.aktion);
  const l = todo.filter((p) => p.aktion === 'loeschen').length;
  const off = todo.filter((p) => p.aktion === 'offline').length;
  const fb = todo.filter((p) => p.feedback);
  const neuA = planJson?.anbieterNeu ?? [];
  const text = `Jetzt ausführen?\n\n${fb.length ? `${fb.length} Feedback(s) unter die Apps setzen – die Apps öffnen sich nacheinander, du klickst jeweils selbst auf „Speichern“ (zuerst)\n` : ''}${off} App(s) offline nehmen\n${l} App(s) ENDGÜLTIG LÖSCHEN\n${todo.length - off - l} Einträge nur im Stand ändern${neuA.length ? `\n${neuA.length} Anbieter in die gemeinsame Liste eintragen:\n` + neuA.map((a) => `  ${a.begriff} (${GRUPPEN_NAME[a.gruppe]})`).join('\n') : ''}`;
  if (!window.confirm(text)) return meldung('Nicht ausgeführt (abgebrochen). Es wurde nichts geändert.');
  if (l > 0 && !window.confirm(`Wirklich ${l} App(s) endgültig löschen? Das kann nicht rückgängig gemacht werden.`)) return meldung('Nicht ausgeführt (abgebrochen). Es wurde nichts geändert.');
  if (fb.length) return starteFeedback(fb);
  await ausfuehren();
}

/** Ausführen (offline/löschen/Stand, neue Anbieter). Gibt true zurück, wenn ausgeführt wurde. */
async function ausfuehren(): Promise<boolean> {
  const neuA = planJson?.anbieterNeu ?? [];
  const paketName = planJson?.paket ?? '';
  const erg = await mitLauf(() => fuehrePlanAus(plan, standId, { signal: abbruch?.signal, pauseMs: 400, onFortschritt: (t) => ($('fortschrittText').textContent = t) }));
  if (!erg) return false;
  const zeit = new Date().toISOString();
  await haengeProtokoll(erg.map((e) => ({ zeit, paket: planJson?.paket ?? '', id: e.id, code: e.code, ok: e.ok, text: e.text })));
  const erledigt = new Set(erg.filter((e) => e.ok).map((e) => e.id));
  if (offen) {
    offen.ids = offen.ids.filter((i) => !erledigt.has(i));
    await speichereOffen(offen);
  }
  stand = await leseStand(standId).catch(() => stand);
  // Backup des Stands (auch für Admins ohne Cowork): Textdatei in den Download-Ordner
  try {
    const t = (await leseStandApp(standId)).anbieter;
    const datum = new Date().toISOString().slice(0, 10);
    laden(new Blob([standText(stand) + (t ? '\n\n' + anbieterText(t) : '')], { type: 'text/plain;charset=utf-8' }), `zumapps-stand-backup-${datum}.txt`);
  } catch { /* Backup ist Komfort, kein Abbruchgrund */ }
  zeigeErgebnisTabelle(erg);
  plan = [];
  planJson = null;
  let anbieterMeldung = '';
  if (neuA.length) {
    let aenderungen: string[] = [];
    const neu = await mitLauf(() => aendereAnbieter(standId, standardAnbieter(STANDARD_REGELN), (al) => { aenderungen = ergaenze(al, neuA); }, { signal: abbruch?.signal }));
    if (neu) {
      anbieter = neu;
      zeigeAnbieter();
      anbieterMeldung = ` Anbieterliste: ${aenderungen.join(' · ') || 'keine Änderung'}.`;
    } else anbieterMeldung = ' ACHTUNG: Anbieterliste NICHT gespeichert, bitte von Hand in der Stand-App nachtragen.';
  }
  $('aufraeumBox').hidden = !erg.some((e) => e.ok);
  // Erledigt: Eingabe leeren und einklappen; es bleiben Ergebnis, Aufräum-Prompt und „Kasten schließen“
  if (!$('aufraeumBox').hidden) {
    ($('jsonText') as HTMLTextAreaElement).value = '';
    $('eingabeTeil').hidden = true;
  }
  if (offen && offen.ids.length === 0) {
    await mitLauf(async () => zeigerWeiterschieben(offen!));
    meldung('Alles erledigt. Der Stand wurde weitergeschoben.' + anbieterMeldung, anbieterMeldung.includes('ACHTUNG'));
  } else {
    meldung(`${erg.filter((e) => e.ok).length} von ${erg.length} ausgeführt. Nächstes Paket über „KI-Paket herunterladen“.${anbieterMeldung}`, erg.some((e) => !e.ok) || anbieterMeldung.includes('ACHTUNG'));
  }
  // Abschluss für alle anderen Prüfer-Fenster ablegen (0.15.4)
  eigenerAbschluss = zeit;
  await speichereAbschluss({
    zeit, paket: paketName, zeilen: erg.map((e) => ({ id: e.id, code: e.code, ok: e.ok, text: e.text })),
    meldung: $('meldung').textContent ?? '', fehler: $('meldung').classList.contains('fehler'), aufraeumen: !$('aufraeumBox').hidden,
  });
  aktualisiereAnzeige();
  return true;
}

let eigenerAbschluss = '';
function zeigeErgebnisTabelle(zeilen: { id: string; code: string; ok: boolean; text: string }[]) {
  setHtml($('planBox'), `<table><thead><tr><th>App</th><th>Code</th><th>Ergebnis</th></tr></thead><tbody>${zeilen
    .map((e) => `<tr class="${e.ok ? '' : 'abgelehnt'}"><td><a href="https://apps.zum.de/apps/${e.id}" target="_blank" rel="noreferrer">${e.id}</a></td><td>${ESC(e.code)}</td><td>${ESC(e.text)}</td></tr>`)
    .join('')}</tbody></table>`);
}

/** Ergebnis eines Laufs zeigen, den ein anderes Prüfer-Fenster ausgeführt hat (0.15.4). */
async function zeigeAbschluss(a: LaufAbschluss) {
  zeigeErgebnisTabelle(a.zeilen);
  plan = [];
  planJson = null;
  $('feedbackBox').hidden = true;
  $('aufraeumBox').hidden = !a.aufraeumen;
  if (a.aufraeumen) {
    ($('jsonText') as HTMLTextAreaElement).value = '';
    $('eingabeTeil').hidden = true;
  }
  offen = await ladeOffen();
  stand = await leseStand(standId).catch(() => stand);
  const uhr = new Date(a.zeit).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  meldung(`Lauf ${a.paket ? `„${a.paket}“ ` : ''}abgeschlossen (${uhr} Uhr). ${a.meldung}`, a.fehler);
  aktualisiereAnzeige();
}

/** Das Feld „Ergebnis der KI einfügen“ steht nur da, wo es gebraucht wird: bei offenem Paket, laufendem Feedback oder frischem Ergebnis. */
/** Ergebnis und Aufräum-Hinweis entfernen; der Kasten blendet sich aus, wenn kein Paket mehr offen ist. */
function kastenSchliessen() {
  kastenAnzeigeZu();
  void speichereAbschluss(null); // auch in den anderen Prüfer-Fenstern schließen
}
function kastenAnzeigeZu() {
  setHtml($('planBox'), '');
  $('aufraeumBox').hidden = true;
  $('eingabeTeil').hidden = false;
  einfuegenSichtbar();
}

function einfuegenSichtbar() {
  if ($('aufraeumBox').hidden) $('eingabeTeil').hidden = false;
  $('einfuegenBox').hidden = !((offen && offen.ids.length > 0) || !$('feedbackBox').hidden || $('planBox').innerHTML !== '' || !$('aufraeumBox').hidden);
}

function wechsleTab(name: string) {
  document.querySelectorAll<HTMLElement>('.tab').forEach((t) => (t.hidden = t.id !== `tab-${name}`));
  document.querySelectorAll<HTMLElement>('.reiter button').forEach((b) => b.classList.toggle('aktiv', b.dataset.tab === name));
}

async function nameSpeichern() {
  const n = ($('prueferName') as HTMLInputElement).value.trim();
  await speichereEinstellungen({ pruefername: n });
  meldung(n ? `Name gespeichert: ${n}. Er steht in der Signatur der Mail-Entwürfe.` : 'Name gelöscht. Die Signatur lautet „Admin Team von ZUMApps“.');
}

/** Stand-App-ID ändern: doppelte Eingabe, Kontrolle des Inhalts und eine Rückfrage. */
async function standIdAendern() {
  const a = ($('neueStandId') as HTMLInputElement).value.trim();
  const b = ($('neueStandId2') as HTMLInputElement).value.trim();
  if (!/^\d{1,9}$/.test(a)) return meldung('Die ID besteht nur aus Ziffern.', true);
  if (a !== b) return meldung('Die beiden Eingaben stimmen nicht überein.', true);
  if (a === standId) return meldung('Das ist schon die aktuelle Stand-App.', true);
  const ok = await mitLauf(async () => {
    try {
      const neu = await leseStand(a);
      return { ok: true as const, neu };
    } catch (e) {
      return { ok: false as const, text: fehlerText(e) };
    }
  });
  if (!ok) return;
  if (!ok.ok) return meldung(`App ${a} enthält keinen gültigen Stand (${ok.text}). Zuerst den Stand-Text aus dem Backup in die App eintragen.`, true);
  const t = `Die Stand-App liegt wirklich an einem NEUEN Ort?\n\nalt: ${standId}\nneu: ${a} (Komplett bis ID ${ok.neu.komplett}, ${ok.neu.ausstehend.length} Ausstehend)\n\nAlle Admins müssen danach dieselbe ID eintragen.`;
  if (!window.confirm(t)) return meldung('Stand-App-ID nicht geändert.');
  await speichereEinstellungen({ standAppId: a });
  ($('neueStandId') as HTMLInputElement).value = '';
  ($('neueStandId2') as HTMLInputElement).value = '';
  await mitLauf(standLaden);
  meldung(`Stand-App ist jetzt ${a}.`);
}

async function init() {
  $('version').textContent = 'v' + (browser.runtime?.getManifest ? browser.runtime.getManifest().version : '');
  if (!kontextPruefen()) return;
  const e = await ladeEinstellungen();
  document.querySelectorAll<HTMLElement>('.reiter button').forEach((b) => b.addEventListener('click', () => wechsleTab(b.dataset.tab!)));
  ($('prueferName') as HTMLInputElement).value = e.pruefername;
  kiEinst = await ladeKi();
  ($('kiAnbieter') as HTMLSelectElement).value = kiEinst.anbieter;
  ($('kiModell') as HTMLInputElement).value = kiEinst.modell;
  ($('kiSchluessel') as HTMLInputElement).value = kiEinst.schluessel;
  ($('kiUrl') as HTMLInputElement).value = kiEinst.url;
  ($('kiInternet') as HTMLInputElement).checked = kiEinst.internet;
  kiFormularZeigen();
  zielAnzeigen(begrenzeZiel(e.ziel));
  $('nameBtn').addEventListener('click', () => void nameSpeichern());
  $('standIdBtn').addEventListener('click', () => void standIdAendern());
  $('chatPaketBtn').addEventListener('click', async () => {
    if (!letztesChatPaket) return meldung('Erst „Paket laden“ – das Chat-Paket entsteht zusammen mit dem ZIP (liegt dort als CHAT-PAKET.txt).', true);
    const ok = await kopiere(letztesChatPaket);
    if (ok) blitz('chatPaketBtn', 'Kopiert');
    meldung(ok ? 'Chat-Paket kopiert. In einen neuen Chat (ChatGPT, Claude.ai …) einfügen und abschicken.' : 'Kopieren nicht möglich – CHAT-PAKET.txt aus dem ZIP öffnen und den Inhalt kopieren.', !ok);
  });
  $('feedbackWeiterBtn').addEventListener('click', () => void feedbackWeiter());
  $('feedbackAbbrechenBtn').addEventListener('click', () => void feedbackAbbrechen());
  browser.storage.onChanged.addListener((ch, bereich) => {
    if (bereich !== 'local' || !(FEEDBACK_KEY in ch)) return;
    const l = (ch[FEEDBACK_KEY].newValue as FeedbackLauf | undefined) ?? null;
    zeigeFeedbackLauf(l);
    if (l && fertig(l)) void weiterNachFeedback();
  });
  void ladeFeedbackLauf().then((l) => zeigeFeedbackLauf(l));
  // Abschluss eines Laufs aus einem anderen Prüfer-Fenster übernehmen (0.15.4)
  browser.storage.onChanged.addListener((ch, bereich) => {
    if (bereich !== 'local' || !(ABSCHLUSS_KEY in ch)) return;
    const a = (ch[ABSCHLUSS_KEY].newValue as LaufAbschluss | undefined) ?? null;
    if (a && a.zeit !== eigenerAbschluss) void zeigeAbschluss(a);
    else if (!a && !$('aufraeumBox').hidden) kastenAnzeigeZu();
  });
  void ladeAbschluss().then((a) => { if (a && Date.now() - Date.parse(a.zeit) < 24 * 3600e3) void zeigeAbschluss(a); });
  $('ordnerBtn').addEventListener('click', async () => {
    if (!imEigenenTab()) {
      void browser.runtime.sendMessage({ typ: 'panel-oeffnen' });
      return meldung('Im eingebetteten Fenster lässt Chrome keine Ordnerauswahl zu. Ich habe das Panel als eigenen Tab geöffnet: dort unter „Einstellungen“ auf „Projektordner wählen …“ klicken. Pakete am besten auch dort herunterladen.', true);
    }
    const r = await waehleProjektordner();
    if (r.ok) await browser.storage.local.set({ [ORDNER_KEY]: r.name });
    meldung(r.ok ? `Projektordner gespeichert: ${r.name}. Neue Pakete landen entpackt in ${r.name}/Import.` : r.text, !r.ok);
    await zeigeProjektordner();
  });
  $('ordnerVergessenBtn').addEventListener('click', async () => {
    if (!imEigenenTab()) {
      void browser.runtime.sendMessage({ typ: 'panel-oeffnen' });
      return meldung('Vergessen geht nur im eigenen Tab: Panel ist geöffnet, dort unter „Einstellungen“ klicken.', true);
    }
    await vergissProjektordner();
    await browser.storage.local.remove(ORDNER_KEY);
    meldung('Projektordner vergessen. Pakete gehen wieder in den Download-Ordner.');
    await zeigeProjektordner();
  });
  void zeigeProjektordner();
  $('aufraeumBtn').addEventListener('click', async () => {
    const ok = await kopiere(AUFRAEUM_PROMPT);
    if (ok) kastenSchliessen(); // Aufräum-Prompt kopiert = Durchlauf fertig
    meldung(ok ? 'Aufräum-Prompt kopiert. Jetzt in Cowork einfügen und abschicken; die KI leert dann Import und Output (Backup bleibt).' : 'Kopieren nicht möglich. Bitte den Prompt aus der Datei im Paket verwenden.', !ok);
  });
  // Nach getaner Arbeit: Ergebnis wegklicken, der Kasten verschwindet (kommt beim nächsten Paket wieder)
  $('schliessenBtn').addEventListener('click', () => kastenSchliessen());
  $('startAktuell').addEventListener('click', () => void lauf('aktuell'));
  $('startKomplett').addEventListener('click', () => void lauf('komplett'));
  $('startKomplettC').addEventListener('click', () => void lauf('komplettC'));
  $('standNeu').addEventListener('click', async () => { if ((await mitLauf(async () => { await standLaden(); return true; })) ) meldung('Stand und Anbieterlisten neu geladen.'); });
  $('abbrechen').addEventListener('click', () => { abbruch?.abort(); meldung('Abbruch angefordert – die laufende Aktion wird beendet.'); });
  $('paketLaden').addEventListener('click', () => void paketLaden('cowork'));
  $('chatPaketLaden').addEventListener('click', () => void paketLaden('chat'));
  $('kiPaketLaden').addEventListener('click', () => void kiPaketLaden());
  $('kiSenden').addEventListener('click', kiSendenKlick);
  $('kiEingabe').addEventListener('keydown', (ev) => { const k = ev as KeyboardEvent; if (k.key === 'Enter' && (k.ctrlKey || k.metaKey)) { k.preventDefault(); kiSendenKlick(); } });
  $('kiStopp').addEventListener('click', () => { kiAbbruch?.abort(); });
  $('kiProtokoll').addEventListener('click', () => laden(new Blob([kiMitschrift.join('\n\n')], { type: 'text/plain;charset=utf-8' }), `ki-unterhaltung-${new Date().toISOString().slice(0, 10)}.txt`));
  $('kiAnbieter').addEventListener('change', kiFormularZeigen);
  $('kiSpeichern').addEventListener('click', () => void kiSpeichern());
  $('kiTesten').addEventListener('click', () => void kiTesten());
  $('offenVerwerfen').addEventListener('click', async () => {
    if (!window.confirm('Offene Liste verwerfen? Der Stand wird nicht weitergeschoben.')) return meldung('Nichts verworfen.');
    await speichereOffen(null);
    offen = null;
    aktualisiereAnzeige();
    meldung('Offene Liste verworfen. Der Stand wurde nicht weitergeschoben; du kannst neu prüfen.');
  });
  // Ein Knopf: JSON prüfen, Vorschau zeigen, dann Rückfrage mit allen Aktionen und ausführen
  $('ausfuehrenBtn').addEventListener('click', async () => {
    if (await ladeFeedbackLauf()) return meldung('Es läuft noch ein Feedback-Schritt. Bitte erst abschließen oder abbrechen (Kasten oben).', true);
    if (await planPruefen()) await planAusfuehren();
  });
  $('protokollBtn').addEventListener('click', async () => laden(new Blob([JSON.stringify(await ladeProtokoll(), null, 2)], { type: 'application/json' }), 'protokoll.json'));
  $('dlBericht').addEventListener('click', () => {
    if (!letzterLauf) return;
    const l: LaufErgebnis = { start: new Date(), abDatum: null, anzahlGewuenscht: letzterLauf.apps.length, apps: letzterLauf.apps.filter((a: AppErgebnis) => a.status === 'ok'), nichtLesbar: letzterLauf.apps.filter((a: AppErgebnis) => a.status !== 'ok'), angeschautBis: null, uebersprungenNichtVeroeffentlicht: letzterLauf.uebersprungen.length, abgebrochen: false, listeDoku: [] };
    laden(new Blob([berichtHtml(l)], { type: 'text/html' }), `bericht-${new Date().toISOString().slice(0, 10)}.html`);
  });
  document.addEventListener('click', (ev) => {
    const b = (ev.target as HTMLElement).closest('button');
    if (!b || b.disabled) return;
    b.classList.add('geklickt');
    setTimeout(() => b.classList.remove('geklickt'), 700);
  });
  $('toast').addEventListener('click', () => ($('toast').hidden = true));
  await mitLauf(standLaden);
}

declare global {
  interface Window {
    __paketIds?: string[];
  }
}
void init();
