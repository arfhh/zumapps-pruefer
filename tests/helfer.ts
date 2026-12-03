import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { bewerteMedium } from '../lib/ampel';
import { findeMedien } from '../lib/bilder';
import { STANDARD_REGELN } from '../lib/regeln';

export const lies = (name: string): unknown => JSON.parse(readFileSync(join(__dirname, '..', 'testdaten', name), 'utf8'));
export const bewerteDatei = (name: string, lib = '') =>
  findeMedien(lies(name), lib).map((m) => ({ m, b: bewerteMedium(m, STANDARD_REGELN) }));
