import { defineConfig } from 'wxt';

// Version: 0.4.7 – Quelle der Versionsnummer ist diese Datei (siehe 1-webext-robustheit).
export default defineConfig({
  outDir: 'Erweiterung',
  manifestVersion: 3,
  manifest: {
    name: 'ZUMApps-Prüfer',
    version: '0.15.5',
    description:
      'Prüft H5P-Apps auf apps.zum.de (Lizenz-Vorsortierung), führt den Arbeitsstand und setzt bestätigte Entscheidungen um. Vorsortierung, keine Rechtsprüfung.',
    // Least Privilege (Auftrag Abschnitt 2): nur diese Rechte.
    permissions: ['storage', 'downloads', 'offscreen'], // offscreen (0.14.0): Pakete unsichtbar in den Projektordner schreiben
    host_permissions: ['https://apps.zum.de/*', 'https://my.apps.zum.de/*'],
    // KI im Panel (0.12.0): nur auf Anfrage in den Einstellungen – API-Anbieter, lokale KI, Internet-Werkzeuge der KI
    optional_host_permissions: ['https://api.anthropic.com/*', 'https://api.openai.com/*', 'http://localhost/*', 'http://127.0.0.1/*', '<all_urls>'],
    web_accessible_resources: [{ resources: ['panel.html', 'icon/*.png'], matches: ['https://apps.zum.de/*', 'https://my.apps.zum.de/*'] }],
    action: { default_title: 'ZUMApps-Prüfer' },
  },
});
