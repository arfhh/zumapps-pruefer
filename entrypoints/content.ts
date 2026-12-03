import { setHtml } from '../lib/html';
// ZUMApps-Prüfer – Inhaltsskript: oben rechts auf der Übersichtsseite apps.zum.de/admin/content ein schmaler Icon-Reiter (nur dort). Ein Klick blendet das Prüfer-Fenster
// (die Panel-Seite der Erweiterung in einem Rahmen, ca. 1/3 der Breite) über der Seite ein oder aus.
// Es liest nichts von der Seite, ändert nichts an ihr und stellt keine Anfragen; alle Netzzugriffe macht das Panel.
export default defineContentScript({
  matches: ['https://apps.zum.de/admin/content*', 'https://my.apps.zum.de/admin/content*'],
  allFrames: false,
  main() {
    if (window.top !== window || document.getElementById('zumapps-pruefer-knopf')) return;
    const SVG = `<svg viewBox="0 0 128 128" aria-hidden="true">
          <defs><linearGradient id="g2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1a73e8"/><stop offset="1" stop-color="#0b3d91"/></linearGradient></defs>
          <rect x="4" y="4" width="120" height="120" rx="26" fill="url(#g2)"/>
          <rect x="16" y="22" width="76" height="62" rx="9" fill="#fff"/><circle cx="36" cy="40" r="7" fill="#f2b705"/>
          <path d="M16 78 L40 52 L56 68 L68 56 L92 80 L92 75 Q92 84 83 84 L25 84 Q16 84 16 75 Z" fill="#9bb7e8"/>
          <g transform="translate(80 82) rotate(-90)" fill="none" stroke-width="11">
            <circle r="25" stroke="#2e9e5b" stroke-dasharray="52.4 104.7"/>
            <circle r="25" stroke="#f2b705" stroke-dasharray="52.4 104.7" stroke-dashoffset="-52.4"/>
            <circle r="25" stroke="#e53935" stroke-dasharray="52.4 104.7" stroke-dashoffset="-104.7"/>
          </g>
          <circle cx="80" cy="82" r="19.5" fill="#fff" fill-opacity=".92"/>
          <path d="M71 83 l7 7 l13 -15" fill="none" stroke="#0b3d91" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
          <line x1="98" y1="100" x2="112" y2="114" stroke="#fff" stroke-width="12" stroke-linecap="round"/>
        </svg>`;
    const KEY = 'zumapps-pruefer-offen';
    let offen = true; // beim ersten Mal offen
    try { offen = localStorage.getItem(KEY) !== '0'; } catch { /* egal: dann offen */ }
    const host = document.createElement('div');
    host.id = 'zumapps-pruefer-knopf';
    const root = host.attachShadow({ mode: 'closed' });
    setHtml(root, `
      <style>
        *{box-sizing:border-box}
        .reiter{all:initial;position:fixed;top:0;right:0;z-index:2147483000;width:34px;height:48px;cursor:pointer;
          background:#fff;border:1px solid #0b57d0;border-right:none;border-radius:0 0 0 12px;
          box-shadow:0 2px 8px rgba(0,0,0,.28);display:flex;align-items:center;justify-content:center}
        .reiter:hover{background:#e8effc}
        .reiter:focus-visible{outline:3px solid #f2b705}
        .reiter svg{width:24px;height:24px;display:block}
        .fenster{position:fixed;top:56px;right:10px;z-index:2147483000;width:clamp(380px,33vw,640px);height:min(80vh,780px);
          display:none;flex-direction:column;background:#fff;border:1px solid #b9c2cc;border-radius:10px;
          box-shadow:0 6px 28px rgba(0,0,0,.25);overflow:hidden;font:13px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif}
        .fenster.auf{display:flex}
        .kopf{display:flex;align-items:center;gap:8px;background:#0b57d0;color:#fff;padding:6px 8px;flex:0 0 auto}
        .kopf svg{width:20px;height:20px;display:block;flex:0 0 20px}
        .kopf b{flex:1;font-size:13px}
        .kopf button{all:initial;cursor:pointer;color:#fff;font:700 16px/1 system-ui;padding:2px 7px;border-radius:4px}
        .kopf button:hover{background:rgba(255,255,255,.22)}
        iframe{flex:1;width:100%;border:0;background:#fff}
      </style>
      <button type="button" class="reiter" id="r" title="ZUMApps-Prüfer ein-/ausblenden" aria-label="ZUMApps-Prüfer ein-/ausblenden">${SVG}</button>
      <div class="fenster" id="f" role="dialog" aria-label="ZUMApps-Prüfer">
        <div class="kopf">${SVG}<b>ZUMApps-Prüfer</b><button type="button" id="z" title="Schließen" aria-label="Schließen">×</button></div>
      </div>`);
    const fenster = root.getElementById('f') as HTMLElement;
    let rahmen: HTMLIFrameElement | undefined;
    const setze = (o: boolean) => {
      offen = o;
      if (o && !rahmen) {
        rahmen = document.createElement('iframe');
        rahmen.src = browser.runtime.getURL('/panel.html');
        rahmen.title = 'ZUMApps-Prüfer';
        rahmen.allow = 'clipboard-write';
        fenster.appendChild(rahmen);
      }
      fenster.classList.toggle('auf', o);
      try { localStorage.setItem(KEY, o ? '1' : '0'); } catch { /* egal */ }
    };
    const sicher = (f: () => void) => {
      try { f(); } catch { alert('Die Erweiterung wurde neu geladen. Bitte diese Seite einmal neu laden (F5).'); }
    };
    root.getElementById('r')!.addEventListener('click', () => sicher(() => setze(!offen)));
    root.getElementById('z')!.addEventListener('click', () => setze(false));
    try {
      browser.runtime.onMessage.addListener((msg) => {
        if ((msg as { typ?: string })?.typ === 'panel-umschalten') setze(!offen);
      });
    } catch { /* Kontext ungültig */ }
    document.documentElement.appendChild(host);
    if (offen) sicher(() => setze(true));
  },
});
