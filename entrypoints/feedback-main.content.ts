// ZUMApps-Prüfer – Seiten-Skript (MAIN-Welt) auf apps.zum.de/apps/<ID>:
// trägt auf Anforderung des Inhaltsskripts den freigegebenen Feedback-Text in den CKEditor des Kommentarfelds ein.
// Es sendet NICHTS ab – gespeichert wird nur durch den Klick des Admins auf „Speichern“.
export default defineContentScript({
  matches: ['https://apps.zum.de/apps/*', 'https://my.apps.zum.de/apps/*'],
  world: 'MAIN',
  runAt: 'document_idle',
  main() {
    window.addEventListener('message', (ev) => {
      if (ev.source !== window || ev.origin !== location.origin) return;
      const d = ev.data as { zps?: string; html?: string; nr?: number };
      if (d?.zps !== 'fuellen' || typeof d.html !== 'string') return;
      let ok = false;
      let grund = '';
      try {
        const w = window as unknown as { Drupal?: { CKEditor5Instances?: Map<string, any> } };
        const editoren = w.Drupal?.CKEditor5Instances ? [...w.Drupal.CKEditor5Instances.values()] : [];
        const ed = editoren.find((e) => e?.sourceElement?.name === 'comment_body[0][value]') ?? editoren.find((e) => e?.sourceElement?.closest?.('form[data-action*="/comment/reply/"]'));
        if (!ed) grund = 'Kommentar-Editor noch nicht bereit';
        else {
          ed.setData(d.html);
          // Beim Speichern Leerzeilen zwischen die Absätze setzen: ZUMApps schickt den Kommentar als Mail,
          // dort steht sonst alles in einer Zeile. Im Browser sieht man keinen Unterschied.
          if (!ed.data.__zpsUmbruch) {
            const orig = ed.data.get.bind(ed.data);
            ed.data.get = (...a: unknown[]) => String(orig(...a)).replace(/<\/p>\s*(?=<p)/g, '</p>\n\n');
            ed.data.__zpsUmbruch = true;
          }
          const el = (ed.ui?.view?.editable?.element as HTMLElement | undefined) ?? ed.sourceElement;
          el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          ok = true;
        }
      } catch (e) {
        grund = (e as Error).message;
      }
      window.postMessage({ zps: 'gefuellt', nr: d.nr, ok, grund }, location.origin);
    });
  },
});
