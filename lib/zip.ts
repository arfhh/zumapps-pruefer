import { zipSync, strToU8 } from 'fflate';
import { angabenJson, berichtMd, exportDateiname } from './bericht';
import type { LaufErgebnis } from './lauf';

/** ZIP „Bilder“: je Gelb/Rot-Bild <ID>_<Nr>_<Dateiname>, angaben.json, bericht.md. Gedacht für Import/ im Projektordner. */
export function bilderZip(l: LaufErgebnis): Uint8Array {
  const dateien: Record<string, Uint8Array> = {};
  for (const a of l.apps) {
    for (const m of a.medien) {
      if (m.bewertung.ampel !== 'gruen' && m.daten) dateien[exportDateiname(a.id, m)] = m.daten;
    }
  }
  dateien['angaben.json'] = strToU8(JSON.stringify(angabenJson(l), null, 2));
  dateien['bericht.md'] = strToU8(berichtMd(l));
  dateien['LIESMICH.txt'] = strToU8('Gedacht für Import/ im ZUMApps-Projektordner (KI-Nachprüfung in Cowork). Zuordnung immer über ID und Nr in angaben.json.\nVorsortierung, keine Rechtsprüfung.\n');
  return zipSync(dateien, { level: 0 });
}
