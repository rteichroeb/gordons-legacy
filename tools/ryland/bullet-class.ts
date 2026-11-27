/**
 * A bullet's construction class, read from its maker and product name in GRT's catalogue. The engines
 * start every bullet moving at one initial pressure (GRT's manual: 250 bar for jacketed rifle bullets);
 * solid copper bullets engrave harder and, against published tables, read 20 to 67 % high at that
 * value (PROGRESS.md, 2026-11-27). The class lets a fit give them their own initial pressure.
 * Fork-only (Ryland). The names are the catalogue's; a bullet not recognised is jacketed by default.
 */
import type { Projectile } from '@gordons-legacy/formats';

export type BulletClass = 'jacketed' | 'monolithic';

/** Product-name patterns of solid copper or gilding-metal bullets, by maker. */
const MONOLITHIC: Array<{ maker: RegExp; product: RegExp }> = [
  // Barnes: every X-family bullet and solid; its cup-and-core lines are the RNSP, FNSP, Varminator and Match Burner.
  { maker: /^barnes$/i, product: /^(X|XLC|XPB|TSX|TTSX|TSXBT|TTSXBT|LRX|MRX|MRXBT|TAC-X|TAC-XP|TAC-TX|VG|LR Solid|Solid|BND|Buster|MZ)\b/i },
  { maker: /^hornady$/i, product: /\b(GMX|CX|MonoFlex|NTX)\b/i },
  { maker: /^nosler$/i, product: /\b(E-Tip|Solid|Expansion Tip)\b/i },
  { maker: /^(lehigh|hammer|cutting edge|cutting|cebr?)$/i, product: /./ },
  { maker: /^federal$/i, product: /\b(Trophy Copper|TC)\b/i },
  { maker: /^winchester$/i, product: /\b(E-Tip|Copper Impact|XP3|Razor)\b/i },
  { maker: /^sako$/i, product: /\bPowerhead\b/i },
  { maker: /^lapua$/i, product: /\bNaturalis\b/i },
  { maker: /^rws$/i, product: /\b(EVO Green|HIT)\b/i },
  { maker: /^norma$/i, product: /\b(Ecostrike|Kalahari)\b/i },
];

export function bulletClass(projectile: Pick<Projectile, 'maker' | 'product'>): BulletClass {
  return MONOLITHIC.some((m) => m.maker.test(projectile.maker.trim()) && m.product.test(projectile.product)) ? 'monolithic' : 'jacketed';
}
