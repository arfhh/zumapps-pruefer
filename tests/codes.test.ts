import { describe, expect, it } from 'vitest';
import { erstellePlan, parseEntscheidungen } from '../lib/entscheidung';
import { fristTage, leererStand, parseStand, standText, type Code } from '../lib/stand';

const stand = (code: Code, datum: string, stempel = 100) => { const s = leererStand(); s.ausstehend.push({ id: '5', code, datum, stempel }); return s; };
const json = (code: string) => parseEntscheidungen(JSON.stringify({ schema: 'zps-entscheidung-1', paket: 'p', entscheidungen: [{ id: '5', code }] }));
const zu = (veroeffentlicht: boolean, stempel = 100) => async () => ({ vorhanden: true, veroeffentlicht, stempel } as any);
const heute = new Date('2026-12-31T12:00:00');

describe('Codes 0.9', () => {
  it('Fristen', () => {
    expect([fristTage('B1'), fristTage('B2'), fristTage('B3'), fristTage('A1'), fristTage('AX')]).toEqual([84, 84, 84, 84, 56]);
  });
  it('Stand mit neuen Codes rundet', () => {
    const s = stand('BX', '2026-12-01');
    expect(parseStand(standText(s)).ausstehend[0].code).toBe('BX');
    expect(standText(s)).toContain('Offline bis 26.01.2027, dann Löschung | BX');
    expect(standText(stand('B2', '2026-12-01'))).toContain('Bearbeitungsfrist');
  });
  it('Aktionen', async () => {
    for (const [c, a] of [['B3', 'offline'], ['B2', 'nur-stand'], ['OK', 'stand-entfernen']] as const) {
      const p = await erstellePlan(json(c), ['5'], stand('B2', '2026-01-01'), zu(true), heute);
      expect(p[0].aktion).toBe(a);
    }
  });
  it('X nur nach A1/B3/C1', async () => {
    expect((await erstellePlan(json('AX'), ['5'], stand('A1', '2026-12-20'), zu(true), heute))[0].aktion).toBe('offline');
    expect((await erstellePlan(json('BX'), ['5'], stand('B1', '2026-12-20'), zu(true), heute))[0].abgelehnt).toContain('BX nur nach B3');
  });
  it('Löschen: B4 nach B3 abgelaufen+offline+unverändert; nach X und wieder online sofort', async () => {
    expect((await erstellePlan(json('B4'), ['5'], stand('B3', '2026-10-01'), zu(false), heute))[0].aktion).toBe('loeschen');
    expect((await erstellePlan(json('B4'), ['5'], stand('B2', '2026-10-01'), zu(false), heute))[0].abgelehnt).toContain('erst B3 oder BX');
    expect((await erstellePlan(json('A3'), ['5'], stand('A1', '2026-10-01'), zu(true), heute))[0].abgelehnt).toContain('erst A2 oder AX');
    expect((await erstellePlan(json('A3'), ['5'], stand('AX', '2026-12-28'), zu(true, 999), heute))[0].aktion).toBe('loeschen');
    expect((await erstellePlan(json('A3'), ['5'], stand('AX', '2026-12-28'), zu(false), heute))[0].abgelehnt).toContain('8 Wochen');
  });
  it('A-Strang: A1 → A2 → A3 (12 Wochen je Stufe)', async () => {
    expect((await erstellePlan(json('A2'), ['5'], stand('A1', '2026-10-01'), zu(false), heute))[0].aktion).toBe('offline');
    expect((await erstellePlan(json('A3'), ['5'], stand('A2', '2026-10-01'), zu(false), heute))[0].aktion).toBe('loeschen');
    expect((await erstellePlan(json('A3'), ['5'], stand('A2', '2026-11-01'), zu(false), heute))[0].abgelehnt).toContain('12 Wochen');
    expect((await erstellePlan(json('AX'), ['5'], stand('A2', '2026-12-20'), zu(true), heute))[0].aktion).toBe('offline');
  });
});
