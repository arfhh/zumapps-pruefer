import { istErlaubterHost } from './fetch-lesen';

export interface ListeZeile {
  id: string;
  titel: string;
  typ: string;
  autor: string;
  status: string;
  aktualisiertText: string;
  aktualisiert: Date | null;
  veroeffentlicht: boolean;
}

export interface ListeSeite {
  zeilen: ListeZeile[];
  /** absolute URL der nächsten Seite (Pager) */
  weiter: string | null;
  /** absolute URL der Sortierung nach „Aktualisiert“ (wie im Tabellenkopf verlinkt) */
  sortierLink: string | null;
}

const txt = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();

/** Tolerantes Datum: dd.mm.yyyy [hh:mm] oder yyyy-mm-dd[Thh:mm]; <time datetime> bevorzugt. */
export function parseDatum(text: string, datetimeAttr?: string | null): Date | null {
  if (datetimeAttr) {
    const d = new Date(datetimeAttr);
    if (!isNaN(d.getTime())) return d;
  }
  let m = text.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})(?:\D+(\d{1,2}):(\d{2}))?/);
  if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), Number(m[4] ?? 0), Number(m[5] ?? 0));
  m = text.match(/(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2}))?/);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] ?? 0), Number(m[5] ?? 0));
  m = text.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\D+(\d{1,2}):(\d{2}))?/); // US-Form als letzter Rückfall
  if (m) return new Date(Number(m[3]), Number(m[1]) - 1, Number(m[2]), Number(m[4] ?? 0), Number(m[5] ?? 0));
  return null;
}

function istVeroeffentlicht(status: string): boolean {
  const s = status.trim().toLowerCase();
  return /^(veröffentlicht|published)$/.test(s);
}

const SPALTEN: Record<string, RegExp> = {
  titel: /^(titel|title)/i,
  typ: /^(typ|type|inhaltstyp|content type)/i,
  autor: /^(autor|author|verfasser)/i,
  status: /^status/i,
  aktualisiert: /^(aktualisiert|updated|zuletzt|changed|geändert)/i,
};

function absolut(href: string, basis: string): string | null {
  try {
    const u = new URL(href, basis);
    return istErlaubterHost(u.hostname) ? u.href : null;
  } catch {
    return null;
  }
}

/** Wertet eine Seite von /admin/content aus. */
export function parseListe(html: string, basisUrl: string): ListeSeite {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  // Gin-Theme legt eine leere „sticky“-Kopie der Tabelle an: die Tabelle mit den meisten Datenzeilen nehmen.
  const tabelle =
    Array.from(doc.querySelectorAll('table')).sort((a, b) => b.querySelectorAll('tbody tr').length - a.querySelectorAll('tbody tr').length)[0] ?? null;
  const zeilen: ListeZeile[] = [];
  let sortierLink: string | null = null;

  if (tabelle) {
    const kopf = Array.from(tabelle.querySelectorAll('thead th'));
    const idx: Partial<Record<keyof typeof SPALTEN, number>> = {};
    kopf.forEach((th, i) => {
      const t = txt(th);
      for (const [name, re] of Object.entries(SPALTEN)) {
        if (idx[name as keyof typeof SPALTEN] === undefined && re.test(t)) idx[name as keyof typeof SPALTEN] = i;
      }
      if (SPALTEN.aktualisiert.test(t)) {
        const a = th.querySelector('a[href]');
        if (a) sortierLink = absolut(a.getAttribute('href') ?? '', basisUrl);
      }
    });

    for (const tr of Array.from(tabelle.querySelectorAll('tbody tr'))) {
      const zellen = Array.from(tr.querySelectorAll('td'));
      if (!zellen.length) continue;
      // Rückfall, falls Kopfzeile nicht erkannt: Reihenfolge Titel, Typ, Autor, Status, Aktualisiert (nach evtl. Auswahlspalte)
      const versatz = zellen[0].querySelector('input[type="checkbox"]') ? 1 : 0;
      const zelle = (name: keyof typeof SPALTEN, fallback: number) => zellen[idx[name] ?? fallback + versatz];
      const titelZelle = zelle('titel', 0);
      const link =
        titelZelle?.querySelector('a[href^="/apps/"], a[href*="/apps/"]') ??
        tr.querySelector('a[href^="/apps/"], a[href*="/apps/"]');
      let id = '';
      if (link) {
        const pfad = absolut(link.getAttribute('href') ?? '', basisUrl);
        const m = pfad ? new URL(pfad).pathname.match(/^\/apps\/(\d+)/) : null;
        if (m) id = m[1];
      }
      if (!id) {
        for (const a of Array.from(tr.querySelectorAll('a[href]'))) {
          const m = (a.getAttribute('href') ?? '').match(/\/(?:apps|node)\/(\d+)/);
          if (m) {
            id = m[1];
            break;
          }
        }
      }
      if (!id) continue;
      const status = txt(zelle('status', 3));
      const datumZelle = zelle('aktualisiert', 4);
      const t = datumZelle?.querySelector('time');
      const datumText = txt(datumZelle);
      zeilen.push({
        id,
        titel: txt(link ?? titelZelle),
        typ: txt(zelle('typ', 1)),
        autor: txt(zelle('autor', 2)),
        status,
        aktualisiertText: datumText,
        aktualisiert: parseDatum(datumText, t?.getAttribute('datetime')),
        veroeffentlicht: istVeroeffentlicht(status),
      });
    }
  }

  // Pager: nächste Seite aus dem Pager selbst lesen (nicht raten)
  let weiter: string | null = null;
  const kandidat =
    doc.querySelector('li.pager__item--next a[href]') ??
    doc.querySelector('a[rel="next"][href]') ??
    Array.from(doc.querySelectorAll('nav a[href], .pager a[href]')).find((a) => /^(nächste|next|›|»|weiter)/i.test(txt(a)) || /next|nächste/i.test(a.getAttribute('title') ?? '') || /next|nächste/i.test(a.getAttribute('aria-label') ?? ''));
  if (kandidat) weiter = absolut(kandidat.getAttribute('href') ?? '', basisUrl);

  return { zeilen, weiter, sortierLink };
}

/** Sortierung nach „Aktualisiert“ absteigend: Parameter aus dem Tabellenkopf-Link übernehmen. */
export function absteigend(link: string): string {
  const u = new URL(link);
  for (const k of ['sort', 'order_dir', 'direction']) {
    if (u.searchParams.has(k)) u.searchParams.set(k, 'desc');
  }
  if (![...u.searchParams.keys()].some((k) => ['sort', 'order_dir', 'direction'].includes(k))) u.searchParams.set('sort', 'desc');
  u.searchParams.delete('page');
  return u.href;
}

export function aufsteigendErkannt(zeilen: ListeZeile[]): boolean {
  const d = zeilen.map((z) => z.aktualisiert?.getTime()).filter((x): x is number => typeof x === 'number');
  return d.length >= 2 && d[0] < d[d.length - 1];
}
