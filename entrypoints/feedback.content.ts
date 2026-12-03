// ZUMApps-Prüfer – Inhaltsskript auf apps.zum.de/apps/<ID> (nur aktiv, wenn für diese App ein Feedback-Schritt offen ist):
// blendet oben eine Leiste ein, lässt den Feedback-Text ins Kommentarfeld eintragen (feedback-main) und erkennt,
// wann der Admin den Kommentar mit „Speichern“ abgeschickt hat. Danach öffnet es die nächste App.
// Es klickt nicht selbst auf „Speichern“ (Antibot-Schutz bleibt unangetastet).
import { erkennung, feedbackHtml, kompakt, ladeFeedbackLauf, naechsterOffener, setzeStatus, type FeedbackEintrag } from '../lib/feedback';
import { setHtml } from '../lib/html';

export default defineContentScript({
  matches: ['https://apps.zum.de/apps/*', 'https://my.apps.zum.de/apps/*'],
  runAt: 'document_idle',
  async main() {
    if (window.top !== window) return;
    const m = location.pathname.match(/^\/apps\/(\d{1,9})\/?$/);
    if (!m) return;
    const id = m[1];
    const lauf = await ladeFeedbackLauf();
    const eintrag = lauf?.eintraege.find((e) => e.id === id && e.status === 'offen');
    if (!lauf || !eintrag) return;
    const nr = lauf.eintraege.indexOf(eintrag) + 1;
    const gesamt = lauf.eintraege.length;

    // ---- Leiste ----
    const host = document.createElement('div');
    const root = host.attachShadow({ mode: 'closed' });
    setHtml(root, `<style>
      .l{position:fixed;top:0;left:0;right:0;z-index:2147483000;background:#0b57d0;color:#fff;font:14px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif;
        padding:8px 12px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;box-shadow:0 2px 10px rgba(0,0,0,.3)}
      .l.ok{background:#1e7d43}.l.fehler{background:#b3261e}
      .t{flex:1;min-width:240px}
      button{font:600 13px system-ui;border:0;border-radius:6px;padding:6px 10px;cursor:pointer;background:#fff;color:#0b57d0}
      button.leise{background:transparent;color:#fff;border:1px solid rgba(255,255,255,.7)}
    </style>
    <div class="l" id="l"><div class="t" id="t"></div>
      <button id="hin">Zum Feedback-Feld</button>
      <button id="erl" class="leise" title="Nur benutzen, wenn der Kommentar sicher gespeichert ist">Ist gespeichert – weiter</button>
      <button id="ueb" class="leise">Diese App überspringen</button></div>`);
    document.documentElement.appendChild(host);
    const leiste = root.getElementById('l')!;
    const t = root.getElementById('t')!;
    const zeige = (html: string, art: '' | 'ok' | 'fehler' = '') => { setHtml(t, html); leiste.className = 'l ' + art; };
    zeige(`<b>ZUMApps-Prüfer – Feedback ${nr} von ${gesamt} (App ${id}, ${eintrag.code})</b><br>Text wird eingetragen …`);

    // ---- Text eintragen (über das MAIN-Welt-Skript) ----
    const html = feedbackHtml(eintrag.text);
    let eingetragen = false;
    window.addEventListener('message', (ev) => {
      if (ev.source !== window || (ev.data as { zps?: string })?.zps !== 'gefuellt') return;
      if ((ev.data as { ok?: boolean }).ok && !eingetragen) {
        eingetragen = true;
        zeige(`<b>ZUMApps-Prüfer – Feedback ${nr} von ${gesamt} (App ${id}, ${eintrag.code})</b><br>Der Text steht im Feld „Feedback zur App“. Bitte lesen, bei Bedarf direkt dort ändern und auf <b>„Speichern“</b> klicken. Danach geht es automatisch weiter.`);
      }
    });
    const fuellen = () => window.postMessage({ zps: 'fuellen', nr, html }, location.origin);

    // ---- Erkennen, ob der Kommentar gespeichert ist ----
    const muster = erkennung(eintrag.text);
    const bereich = () => document.getElementById('node-h5p-field-comment') ?? document.body;
    const sichtbar = (): string => {
      const k = bereich().cloneNode(true) as HTMLElement;
      k.querySelectorAll('form, .ck, textarea, script, style').forEach((x) => x.remove());
      return kompakt(k.textContent ?? '');
    };
    // Grundlinie beim Laden: Der Admin darf den Text vor dem Speichern ändern. Erkannt wird darum
    // entweder der ursprüngliche Textanfang ODER ein neuer Kommentar (Kommentarbereich wächst deutlich).
    const grundlinie = sichtbar().length;
    let anfangGeprueft = false;
    const gespeichert = (): boolean => {
      const t = sichtbar();
      if (t.includes(muster)) return true;
      if (!anfangGeprueft) return false;
      return t.length > grundlinie + 30 && !fehler();
    };
    const fehler = () => /Submission failed|ensure JavaScript is enabled/i.test(document.querySelector('.messages--error, [role="alert"]')?.textContent ?? '');

    let fertig = false;
    const weiter = async (status: 'gesendet' | 'uebersprungen', text: string) => {
      if (fertig) return;
      fertig = true;
      const l = await setzeStatus(id, status);
      const n: FeedbackEintrag | undefined = l ? naechsterOffener(l) : undefined;
      if (n) {
        zeige(`${text} Gleich öffnet sich App ${n.id} …`, status === 'gesendet' ? 'ok' : '');
        setTimeout(() => { location.href = `/apps/${n.id}`; }, 1500);
      } else {
        zeige(`${text} <b>Alle Feedbacks erledigt.</b> Der Prüfer nimmt jetzt die Apps offline und schreibt den Stand; gleich springst du zum Prüfer zurück (Ergebnis und Aufräum-Prompt).`, 'ok');
        try { await browser.runtime.sendMessage({ typ: 'feedback-fertig', panelTabId: l?.panelTabId }); } catch { /* Panel macht über den Speicher weiter */ }
      }
    };

    if (gespeichert()) {
      // z. B. nach Neuladen der Seite: Kommentar steht schon da – nicht doppelt schreiben
      void weiter('gesendet', 'Dieses Feedback steht bereits unter der App.');
      return;
    }
    anfangGeprueft = true;
    let versuche = 0;
    const tFuellen = setInterval(() => {
      if (eingetragen || ++versuche > 30) {
        clearInterval(tFuellen);
        if (!eingetragen) zeige(`<b>Feedback ${nr} von ${gesamt}</b><br>Der Text ließ sich nicht automatisch eintragen. Bitte Seite neu laden (F5) oder überspringen.`, 'fehler');
        return;
      }
      fuellen();
    }, 500);
    const tPruefen = setInterval(() => {
      if (fertig) return clearInterval(tPruefen);
      if (gespeichert()) { clearInterval(tPruefen); void weiter('gesendet', 'Feedback gespeichert ✓'); }
      else if (fehler()) zeige(`<b>Speichern hat nicht geklappt.</b> Bitte die Seite neu laden (F5) – der Text wird erneut eingetragen – und noch einmal auf „Speichern“ klicken.`, 'fehler');
    }, 1000);

    root.getElementById('hin')!.addEventListener('click', () => { fuellen(); document.querySelector('form[data-action*="/comment/reply/"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); });
    root.getElementById('erl')!.addEventListener('click', () => {
      if (window.confirm('Ist der Kommentar wirklich unter der App gespeichert? Dann geht es mit der nächsten App weiter.')) void weiter('gesendet', 'Als gespeichert markiert.');
    });
    root.getElementById('ueb')!.addEventListener('click', () => {
      if (window.confirm('Diese App überspringen? Für sie wird dann auch NICHTS ausgeführt (nicht offline genommen, kein Stand-Eintrag).')) void weiter('uebersprungen', 'Übersprungen.');
    });
  },
});
