/**
 * Parses the text of Hodgdon's Reloading Data Center result pages (saved by hand, one file per
 * cartridge and powder, in a private folder) into the published-table format `compare-published.ts`
 * and `fit-published.ts` read. Rows whose pressure is in CUP are kept but flagged: CUP does not
 * compare with a simulated pressure.
 *
 *     node tools/ryland/parse-hodgdon.ts loads/ryland/private/raw loads/ryland/private/hodgdon-rows.json
 *
 * Fork-only (Ryland). The input and output stay in the git-ignored private folder: makers' tables are
 * not ours to publish.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export interface PublishedCharge {
  charge: number;
  compressed: boolean;
  velocity: number;
  pressure: number;
  loadDensity: number;
}
export interface PublishedRow {
  cartridge: string;
  bullet: string;
  bulletDiameter: number;
  case: string;
  primer: string;
  barrelLength: number;
  twist: number;
  trimLength: number;
  powder: string;
  col: number;
  pressureUnit: 'PSI' | 'CUP';
  start: PublishedCharge;
  maximum: PublishedCharge;
}

const number = (text: string) => Number(text.replace(/,/g, ''));

export function parseHodgdonText(text: string): PublishedRow[] {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const cartridge = lines.find((l) => l.startsWith('Cartridge:'))?.slice('Cartridge:'.length).trim();
  const barrelLine = lines.find((l) => l.startsWith('Twist:'));
  if (!cartridge || !barrelLine) throw new Error('no cartridge or barrel line');
  const barrel = /Twist: 1:([\d.]+)" Barrel Length: ([\d.]+)" Trim Length: ([\d.]+)"/.exec(barrelLine);
  if (!barrel) throw new Error(`unreadable barrel line: ${barrelLine}`);
  const rows: PublishedRow[] = [];
  let bullet: RegExpExecArray | null = null;
  for (const line of lines) {
    if (line.startsWith('Bullet:')) {
      bullet = /Bullet: (.+?) Diameter: ([\d.]+)" Case: (.+?) Primer: (.+)$/.exec(line);
      if (!bullet) throw new Error(`unreadable bullet line: ${line}`);
      continue;
    }
    const data = /^(\w+) (\S+) ([\d.]+)" ([\d.]+)(C?) ([\d,]+) ([\d,]+) (PSI|CUP) (\d+)% ([\d.]+)(C?) ([\d,]+) ([\d,]+) (PSI|CUP) (\d+)%/.exec(line);
    if (!data || !bullet) continue;
    const [, , powder, col, c1, comp1, v1, p1, unit1, d1, c2, comp2, v2, p2, unit2, d2] = data;
    if (unit1 !== unit2) throw new Error(`mixed pressure units: ${line}`);
    rows.push({
      cartridge,
      bullet: bullet[1]!,
      bulletDiameter: Number(bullet[2]),
      case: bullet[3]!,
      primer: bullet[4]!,
      barrelLength: Number(barrel[2]),
      twist: Number(barrel[1]),
      trimLength: Number(barrel[3]),
      powder: powder!,
      col: Number(col),
      pressureUnit: unit1 as 'PSI' | 'CUP',
      start: { charge: Number(c1), compressed: comp1 === 'C', velocity: number(v1!), pressure: number(p1!), loadDensity: Number(d1) },
      maximum: { charge: Number(c2), compressed: comp2 === 'C', velocity: number(v2!), pressure: number(p2!), loadDensity: Number(d2) },
    });
  }
  return rows;
}

if (process.argv[1]?.endsWith('parse-hodgdon.ts')) {
  const [folder, out] = process.argv.slice(2);
  if (!folder || !out) { console.error('Usage: parse-hodgdon.ts <raw folder> <out.json>'); process.exit(2); }
  const rows = readdirSync(folder).filter((f) => f.endsWith('.txt')).sort().flatMap((f) => parseHodgdonText(readFileSync(join(folder, f), 'utf8')));
  const psi = rows.filter((r) => r.pressureUnit === 'PSI').length;
  writeFileSync(out, JSON.stringify({
    source: 'Hodgdon Reloading Data Center, https://hodgdonreloading.com/rldc/, read by hand 2026-11-27. Private: not for publication.',
    units: 'charge gr, velocity ft/s, pressure psi or CUP as flagged, lengths in inches',
    loads: rows,
  }, null, 2));
  console.log(`${rows.length} rows (${psi} PSI, ${rows.length - psi} CUP) from ${folder} → ${out}`);
  const byPowder = new Map<string, number>();
  for (const r of rows.filter((r) => r.pressureUnit === 'PSI')) byPowder.set(r.powder, (byPowder.get(r.powder) ?? 0) + 1);
  for (const [p, n] of byPowder) console.log(`  ${p}: ${n} PSI rows`);
}
