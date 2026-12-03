import { ladeProjektordner } from '../lib/ordner';
// ZUMApps-Prüfer 0.3.0 – Hintergrund: öffnet nur die Panel-Seite der Erweiterung
// (Klick auf das Symbol in der Chrome-Leiste oder auf die Schaltfläche auf apps.zum.de).
// Es werden hier keine Anfragen gestellt. Alle Netzzugriffe laufen über lib/fetch-lesen.ts und lib/schreiben.ts.
export default defineBackground(() => {
  let panelTab: number | undefined;

  async function oeffnePanel() {
    // vorhandenen Panel-Tab wieder nach vorn holen, sonst neuen öffnen (kein „tabs“-Recht nötig)
    if (panelTab !== undefined) {
      try {
        const t = await browser.tabs.update(panelTab, { active: true });
        if (t?.windowId !== undefined) await browser.windows.update(t.windowId, { focused: true });
        return;
      } catch {
        panelTab = undefined;
      }
    }
    const t = await browser.tabs.create({ url: browser.runtime.getURL('/panel.html') });
    panelTab = t.id;
  }

  browser.action.onClicked.addListener(async (tab) => {
    // auf apps.zum.de/admin/content: Fenster in der Seite ein-/ausblenden, sonst eigener Tab
    if (tab?.id !== undefined && (tab.url?.startsWith('https://apps.zum.de/admin/content') || tab.url?.startsWith('https://my.apps.zum.de/admin/content'))) {
      try {
        await browser.tabs.sendMessage(tab.id, { typ: 'panel-umschalten' });
        return;
      } catch {
        /* Inhaltsskript fehlt (Seite vor dem Laden der Erweiterung geöffnet) */
      }
    }
    void oeffnePanel();
  });

  // Paket in den Projektordner legen (0.14.0): zuerst unsichtbar im Offscreen-Dokument,
  // nur wenn Chrome den Zugriff neu erfragen will, über den Hilfs-Tab (Ordnerzugriff braucht dann einen Klick).
  type Ergebnis = { ok: boolean; grund?: string; text: string; n?: number };
  const ablagen = new Map<string, { dateiname: string; zip: string; trotzVoll: boolean; zurueck?: number; tab?: number; erledigt: (r: Ergebnis) => void }>();

  async function offscreenAblegen(dateiname: string, zip: string, trotzVoll: boolean): Promise<Ergebnis | null> {
    try {
      const o = browser.offscreen;
      if (!o) return null;
      try {
        await o.createDocument({ url: browser.runtime.getURL('/offscreen.html'), reasons: ['BLOBS' as never], justification: 'Prüfpaket in den vom Nutzer gewählten Projektordner schreiben' });
      } catch { /* existiert schon */ }
      const r = (await browser.runtime.sendMessage({ typ: 'offscreen-ablegen', dateiname, zip, trotzVoll })) as Ergebnis | undefined;
      void o.closeDocument().catch(() => undefined);
      return r ?? null;
    } catch {
      return null;
    }
  }

  function hilfsTab(dateiname: string, zip: string, trotzVoll: boolean, zurueck?: number): Promise<Ergebnis> {
    const id = crypto.randomUUID();
    return new Promise((erledigt) => {
      const a = { dateiname, zip, trotzVoll, zurueck, erledigt } as { dateiname: string; zip: string; trotzVoll: boolean; zurueck?: number; tab?: number; erledigt: (r: Ergebnis) => void };
      ablagen.set(id, a);
      void browser.tabs.create({ url: browser.runtime.getURL(`/ablage.html?id=${id}`), active: true }).then((t) => { a.tab = t.id; });
    });
  }

  browser.runtime.onMessage.addListener((msg, sender) => {
    // nur Nachrichten der eigenen Erweiterung (Inhaltsskripte auf apps.zum.de)
    if (sender.id !== browser.runtime.id) return;
    const m = msg as { typ?: string; panelTabId?: number; id?: string; dateiname?: string; zip?: string; trotzVoll?: boolean; ok?: boolean; grund?: string; text?: string; n?: number };
    if (m?.typ === 'ablage-start' && m.dateiname && m.zip) {
      const { dateiname, zip } = m;
      const trotzVoll = !!m.trotzVoll;
      return (async () => {
        const r = await offscreenAblegen(dateiname, zip, trotzVoll);
        if (r && (r.ok || r.grund === 'voll' || r.grund === 'kein-ordner')) return r;
        return hilfsTab(dateiname, zip, trotzVoll, sender.tab?.id);
      })();
    }
    // Das eingebettete Panel (iframe) sieht IndexedDB nur partitioniert; der Hintergrund liest das echte Handle
    if (m?.typ === 'ordner-name') {
      return ladeProjektordner().then(async (h) => {
        if (h) await browser.storage.local.set({ projektordnerName: h.name });
        return h?.name ?? null;
      }).catch(() => null);
    }
    if (m?.typ === 'ablage-holen' && m.id) {
      const a = ablagen.get(m.id);
      return Promise.resolve(a ? { dateiname: a.dateiname, zip: a.zip, trotzVoll: a.trotzVoll } : null);
    }
    if (m?.typ === 'ablage-ergebnis' && m.id) {
      const a = ablagen.get(m.id);
      if (!a) return;
      ablagen.delete(m.id);
      a.erledigt({ ok: !!m.ok, grund: m.grund, text: m.text ?? '', n: m.n });
      const tabId = sender.tab?.id ?? a.tab;
      if (a.zurueck !== undefined) void browser.tabs.update(a.zurueck, { active: true }).catch(() => undefined);
      if (tabId !== undefined) setTimeout(() => void browser.tabs.remove(tabId).catch(() => undefined), m.ok ? 300 : 2500);
      return;
    }
    if (m?.typ === 'panel-oeffnen') void oeffnePanel();
    // Eingebettetes Prüfer-Fenster fragt nach seinem Tab (tabs.getCurrent() liefert dort nichts) – 0.15.4
    if (m?.typ === 'eigener-tab') return Promise.resolve(sender.tab?.id ?? null);
    if (m?.typ === 'feedback-fertig') {
      // Feedback-Schritt beendet: zurück zum Prüfer (bekannter Tab, sonst Prüfer-Tab öffnen), Feedback-Tab nach kurzer Zeit schließen
      const tabId = sender.tab?.id;
      const ziel = m.panelTabId;
      const zurueck = typeof ziel === 'number' && ziel !== tabId
        ? browser.tabs.update(ziel, { active: true }).then((t) => (t?.windowId !== undefined ? browser.windows.update(t.windowId, { focused: true }) : undefined))
        : Promise.reject(new Error('kein Prüfer-Tab'));
      void zurueck.catch(() => oeffnePanel()).catch(() => undefined);
      if (tabId !== undefined && tabId !== ziel) setTimeout(() => void browser.tabs.remove(tabId).catch(() => undefined), 4000);
    }
  });
});
