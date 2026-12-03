// Unsichtbares Offscreen-Dokument (0.14.0): schreibt Pakete in <Projektordner>/Import, ohne einen Tab zu öffnen.
// Klappt nur, wenn Chrome den Zugriff schon erteilt hat (z. B. „Bei jedem Besuch zulassen“).
// Fehlt das Recht, antwortet es mit grund 'recht' – dann übernimmt der Hilfs-Tab (ablage.html) mit einem Klick.
import { browser } from 'wxt/browser';
import { legeAbWennErlaubt } from '../../lib/ordner';

const b64zuBytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

browser.runtime.onMessage.addListener((msg, sender) => {
  if (sender.id !== browser.runtime.id) return;
  const m = msg as { typ?: string; dateiname?: string; zip?: string; trotzVoll?: boolean };
  if (m?.typ !== 'offscreen-ablegen' || !m.dateiname || !m.zip) return;
  return legeAbWennErlaubt(m.dateiname, b64zuBytes(m.zip), !!m.trotzVoll, false);
});
