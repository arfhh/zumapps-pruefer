// Hilfs-Tab: legt ein Paket aus dem eingebetteten Panel (iframe auf apps.zum.de) in <Projektordner>/Import ab.
// Ab 0.14.0 nur noch der Notfall, wenn das Offscreen-Dokument kein Recht hat (Chrome fragt nach einem Neustart).
// Der Tab holt das Paket vom Hintergrund,
// schreibt es und meldet sich zurück; der Hintergrund schließt ihn und holt den Ursprungs-Tab nach vorn.
import { browser } from 'wxt/browser';
import { ladeProjektordner, legeAbWennErlaubt, type AblageErgebnis } from '../../lib/ordner';

const $ = (id: string) => document.getElementById(id)!;
const id = new URLSearchParams(location.search).get('id') ?? '';
const b64zuBytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function fertig(r: AblageErgebnis) {
  $('text').textContent = r.ok ? `Abgelegt in ${r.text}/Import. Dieser Tab schließt sich.` : r.text;
  await browser.runtime.sendMessage({ typ: 'ablage-ergebnis', id, ...r });
}

async function start() {
  const daten = (await browser.runtime.sendMessage({ typ: 'ablage-holen', id })) as { dateiname: string; zip: string; trotzVoll?: boolean } | null;
  if (!daten) return fertig({ ok: false, grund: 'fehler', text: 'Paketdaten nicht mehr vorhanden.' });
  const zip = b64zuBytes(daten.zip);
  const h = await ladeProjektordner();
  // Nach einem Chrome-Neustart: Chrome verlangt für den Zugriff einen Klick
  $('text').textContent = `Chrome fragt nach dem Zugriff auf „${h?.name ?? 'den Projektordner'}“. Bitte einmal klicken und im Chrome-Dialog „Bei jedem Besuch zulassen“ wählen – dann erscheint diese Seite künftig nicht mehr.`;
  const btn = $('erlaubenBtn');
  btn.hidden = false;
  btn.addEventListener('click', async () => {
    btn.hidden = true;
    await fertig(await legeAbWennErlaubt(daten.dateiname, zip, !!daten.trotzVoll, true));
  });
}
void start();
