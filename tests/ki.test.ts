import { describe, expect, it, vi } from 'vitest';
import { KiSitzung, findeEntscheidungsJson, bilderFuerKi, benoetigteRechte } from '../lib/ki';

describe('KI im Panel', () => {
  it('Claude: Werkzeug-Runde und Antwort', async () => {
    const antworten = [
      { content: [{ type: 'tool_use', id: 't1', name: 'seite_lesen', input: { url: 'https://example.org/bild' } }], stop_reason: 'tool_use' },
      { content: [{ type: 'text', text: 'Fertig.\n```json\n{"schema":"zps-entscheidung-1","entscheidungen":[]}\n```' }], stop_reason: 'end_turn' },
    ];
    const f = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('anthropic')) {
        const h = init!.headers as Record<string, string>;
        expect(h['anthropic-dangerous-direct-browser-access']).toBe('true');
        return new Response(JSON.stringify(antworten.shift()), { status: 200 });
      }
      return new Response('<html><title>Bild</title><body>CC BY-SA 4.0</body></html>', { status: 200, headers: { 'content-type': 'text/html' } });
    });
    vi.stubGlobal('fetch', f);
    const ev: string[] = [];
    const s = new KiSitzung({ anbieter: 'anthropic', modell: 'm', schluessel: 'k', url: '', internet: true }, 'sys');
    const t = await s.sende('los', [], { onEreignis: (e) => ev.push(e.text) });
    expect(ev[0]).toContain('seite_lesen');
    expect(findeEntscheidungsJson(t)).toContain('entscheidungen');
    const zweiter = JSON.parse((f.mock.calls[2][1] as RequestInit).body as string);
    expect(JSON.stringify(zweiter.messages.at(-1))).toContain('CC BY-SA');
    vi.unstubAllGlobals();
  });
  it('OpenAI-kompatibel (lokal): tool_calls', async () => {
    const antworten = [
      { choices: [{ message: { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'suchen', arguments: '{"anfrage":"x"}' } }] } }] },
      { choices: [{ message: { role: 'assistant', content: 'Übersicht …' } }] },
    ];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => url.includes('/chat/completions') ? new Response(JSON.stringify(antworten.shift())) : new Response('<div class="result"><a class="result__a" href="/l/?uddg=https%3A%2F%2Fa.de">A</a></div>', { headers: { 'content-type': 'text/html' } })));
    const s = new KiSitzung({ anbieter: 'lokal', modell: 'm', schluessel: '', url: 'http://localhost:11434/v1/', internet: true }, 'sys');
    expect(await s.sende('los', [{ name: '1_1_a.png', mime: 'image/png', base64: 'AA==' }])).toBe('Übersicht …');
    vi.unstubAllGlobals();
  });
  it('Bilder und Rechte', () => {
    const { bilder, weggelassen } = bilderFuerKi({ '1_1_a.png': new Uint8Array([1, 2]), '1_2_b.svg': new Uint8Array([1]) });
    expect(bilder.length).toBe(1);
    expect(weggelassen).toEqual(['1_2_b.svg']);
    expect(benoetigteRechte({ anbieter: 'lokal', modell: 'm', schluessel: '', url: 'http://localhost:1234/v1', internet: false })).toEqual(['http://localhost/*']);
  });
});
