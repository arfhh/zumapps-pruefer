import { defineConfig } from 'wxt';

// Version: Quelle der Versionsnummer ist diese Datei (siehe 1-webext-robustheit).
// Chrome: unverändert. Firefox (ab 0.15.5): ohne `offscreen` (gibt es dort nicht), mit Gecko-ID.
export default defineConfig({
  outDir: 'Erweiterung',
  manifestVersion: 3,
  zip: {
    // Quellcode-ZIP für die Firefox-Einreichung: nur, was zum Bauen nötig ist
    excludeSources: ['dist/**', 'AUFTRAG-stufe2.md', '_ANLEITUNG-GitHub.md', '.git/**', '.github/**', 'vitest.config.ts.timestamp-*', '**/.DS_Store'],
  },
  manifest: ({ browser }) => ({
    name: 'ZUMApps-Prüfer',
    version: '0.15.6',
    description:
      'Prüft H5P-Apps auf apps.zum.de (Lizenz-Vorsortierung), führt den Arbeitsstand und setzt bestätigte Entscheidungen um. Vorsortierung, keine Rechtsprüfung.',
    // Least Privilege (Auftrag Abschnitt 2): nur diese Rechte.
    permissions: browser === 'firefox' ? ['storage', 'downloads'] : ['storage', 'downloads', 'offscreen'], // offscreen (0.14.0): Pakete unsichtbar in den Projektordner schreiben (nur Chrome)
    host_permissions: ['https://apps.zum.de/*', 'https://my.apps.zum.de/*'],
    // KI im Panel (0.12.0): nur auf Anfrage in den Einstellungen – API-Anbieter, lokale KI, Internet-Werkzeuge der KI
    optional_host_permissions: ['https://api.anthropic.com/*', 'https://api.openai.com/*', 'http://localhost/*', 'http://127.0.0.1/*', '<all_urls>'],
    web_accessible_resources: [{ resources: ['panel.html', 'icon/*.png'], matches: ['https://apps.zum.de/*', 'https://my.apps.zum.de/*'] }],
    action: { default_title: 'ZUMApps-Prüfer' },
    ...(browser === 'firefox'
      ? {
          browser_specific_settings: {
            gecko: {
              id: 'zumapps-pruefer@spielhoff.de',
              strict_min_version: '128.0', // MAIN-Welt für Inhaltsskripte ab Firefox 128
              data_collection_permissions: { required: ['none'] },
            },
          },
        }
      : {}),
  }),
});
