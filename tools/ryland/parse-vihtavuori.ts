/**
 * Parses the text of Vihtavuori's Reloading Guide (the PDF read with `pdftotext -layout`) into rows of
 * published loads: one row per cartridge, bullet and powder, with the starting and maximum charge and
 * the velocity of each. Vihtavuori publishes no pressures; it states that its maximum loads were set by
 * piezo measurement against the lower of the CIP and SAAMI maximum pressures, and marks maxima that are
 * compressed (C) or fill the case (F).
 *
 *     node tools/ryland/parse-vihtavuori.ts loads/ryland/private/raw/vihtavuori-guide-2026-fra.txt loads/ryland/private/vihtavuori-rows.json
 *
 * Layout observed in the 2026 French edition: each cartridge opens with a "Test barrel: 650 mm (25½”), 1 in
 * 8” twist" line, then the cartridge name followed by "Primers: …", then "Cases: …". A bullet line starts
 * with its mass in grams (decimal comma) and grains, then maker and type, COL in mm and inches, and the
 * first powder; each following line holds one more powder for that bullet. A bullet type may run onto
 * the next line, before that line's powder. Masses are printed in grams with a decimal comma and in
 * grains with a decimal point.
 *
 * Fork-only (Ryland). Input and output stay in the git-ignored private folder: makers' tables are not
 * ours to publish.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export interface VihtavuoriCharge {
  /** Charge, grains, as printed. */
  charge: number;
  /** Muzzle velocity in the test barrel, ft/s, as printed. */
  velocity: number;
}
export interface VihtavuoriMaximum extends VihtavuoriCharge {
  /** Printed with C: a compressed load. */
  compressed: boolean;
  /** Printed with F: the powder fills the case. */
  caseFull: boolean;
}
export interface VihtavuoriRow {
  /** Cartridge heading as printed, for example `6,5 Creedmoor`. */
  cartridge: string;
  /** Test barrel length, inches. */
  barrelLength: number;
  /** Test barrel twist, inches per turn. */
  twist: number;
  /** Case line as printed, for example `Lapua, trim-to length 48,50 mm (1.909”)`. */
  case: string;
  /** Primer line as printed. */
  primer: string;
  /** Bullet mass, grains, as printed. */
  bulletMass: number;
  /** Bullet maker and type as printed, for example `Hornady ELD-X`. */
  bullet: string;
  /** Cartridge overall length, inches. */
  col: number;
  powder: string;
  start: VihtavuoriCharge;
  maximum: VihtavuoriMaximum;
}

const FRACTIONS: Record<string, number> = { '¼': 0.25, '½': 0.5, '¾': 0.75 };
/** `24¾` → 24.75. */
function inches(text: string): number {
  const match = /^(\d+(?:\.\d+)?)([¼½¾]?)$/.exec(text);
  if (!match) return Number.NaN;
  return Number(match[1]) + (FRACTIONS[match[2]!] ?? 0);
}

/** Powder columns at the end of a line: type, start g, gr, m/s, ft/s, maximum g (flag), gr (flag), m/s, ft/s. */
const POWDER = /(N\d{3}|3N\d{2})\s+\d+,\d+\s+([\d.]+)\s+\d+\s+(\d+)\s+\d+,\d+([CF]?)\s+([\d.]+)([CF]?)\s+\d+\s+(\d+)\s*$/;
/** Start of a bullet line: g, gr, then maker and type, then COL mm (a footnote may follow it) and inches. */
const BULLET = /^\s*\d+,\d+\s+(\d+(?:\.\d+)?)\s+(.+?)\s+\d+,\d+\S*\s+(\d\.\d{3})\s+/;

export function parseVihtavuoriText(text: string): VihtavuoriRow[] {
  const rows: VihtavuoriRow[] = [];
  let barrelLength = Number.NaN;
  let twist = Number.NaN;
  let cartridge = '';
  let primer = '';
  let casing = '';
  let bullet: { mass: number; name: string; col: number } | undefined;
  for (const line of text.split('\n')) {
    const barrel = /Test barrel:\s+\d+ mm \(([\d.¼½¾]+)”\), 1 in ([\d.¼½¾]+)” twist/.exec(line);
    if (barrel) { barrelLength = inches(barrel[1]!); twist = inches(barrel[2]!); bullet = undefined; continue; }
    const heading = /^\s*(\S.*?)\s{2,}Primers:\s+(.*\S)\s*$/.exec(line);
    if (heading) { cartridge = heading[1]!; primer = heading[2]!; bullet = undefined; continue; }
    const cases = /Cases:\s+(.*\S)\s*$/.exec(line);
    if (cases) { casing = cases[1]!; continue; }
    const powder = POWDER.exec(line);
    if (!powder) continue;
    const head = BULLET.exec(line);
    if (head) bullet = { mass: Number(head[1]), name: head[2]!.replace(/\s+/g, ' '), col: Number(head[3]) };
    if (!bullet || !cartridge) continue;
    rows.push({
      cartridge, barrelLength, twist, case: casing, primer, bulletMass: bullet.mass, bullet: bullet.name, col: bullet.col, powder: powder[1]!,
      start: { charge: Number(powder[2]), velocity: Number(powder[3]) },
      maximum: { charge: Number(powder[5]), velocity: Number(powder[7]), compressed: powder[4] === 'C' || powder[6] === 'C', caseFull: powder[4] === 'F' || powder[6] === 'F' },
    });
  }
  return rows;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [input, output] = process.argv.slice(2);
  if (!input || !output) { console.error('Usage: parse-vihtavuori.ts <guide.txt> <rows.json>'); process.exit(2); }
  const rows = parseVihtavuoriText(readFileSync(input, 'utf8'));
  writeFileSync(output, `${JSON.stringify({ source: 'Vihtavuori Reloading Guide 2026 (French edition), pdftotext -layout', loads: rows }, null, 1)}\n`);
  const powders = new Map<string, number>();
  for (const r of rows) powders.set(r.powder, (powders.get(r.powder) ?? 0) + 1);
  console.log(`${rows.length} rows, ${new Set(rows.map((r) => r.cartridge)).size} cartridges; ${[...powders].sort((a, b) => b[1] - a[1]).map(([p, n]) => `${p} ${n}`).join(', ')}`);
}
