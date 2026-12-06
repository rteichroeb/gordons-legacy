/**
 * Vihtavuori's Reloading Guide spellings mapped to GRT's catalogue: cartridge headings to definitions,
 * and bullets (maker, type, mass) to catalogue products.
 *
 * Bullets are matched, never guessed: the catalogue product must have the same maker, a diameter within
 * 0.003" of the cartridge's bullet diameter, a mass within 0.6 gr, and a product name containing the
 * guide's type (letters and digits only, after the aliases below). When several products match, they are
 * accepted only if they are the same bullet (same mass and length within 0.5 mm); otherwise the row is
 * left out. Fork-only (Ryland). The mapping holds no load data.
 */
import type { CaliberDefinition, Projectile } from '@gordons-legacy/formats';
import { GRAIN, catalogueCaliber } from './catalogue-load.ts';
import catalogue from '../../packages/app/src/data/grt-catalogue.json' with { type: 'json' };

/** Guide heading → GRT definition name. Headings not listed are left out. */
export const CARTRIDGES: Record<string, string> = {
  '6,5 Creedmoor': '6.5 Creedmoor',
  '.260 Remington': '.260 Rem.',
  '6 mm Creedmoor': '6 mm Creedmoor',
  '.243 Winchester': '.243 Win.',
  '.22 Creedmoor': '.22 Creedmoor',
  '6,5 x 47 Lapua': '6.5 x 47 Lapua',
  '6,5 - 284 Norma': '6.5 - 284 Norma',
  '6,5 PRC': '6.5 PRC',
  '.270 Winchester': '.270 Win.',
  '.280 Remington': '.280 Rem.',
  '.284 Winchester': '.284 Win.',
  '.30-06 Springfield': '.30-06 Spring.',
  '.300 Winchester Magnum': '.300 Win. Mag.',
  '.300 WSM': '.300 WSM',
  '.300 PRC': '.300 PRC',
  // '6,5 x 55 SE /' and '6,5 x 55 Swedish Mauser': two pressure levels under one definition; left out.
};

/** Guide type spelling → the catalogue's, both reduced to lower-case letters and digits. */
const TYPE_ALIASES: Record<string, string> = { eldmatch: 'eldm', hpbtmatchking: 'hpbtmk', matchking: 'mk' };

const projectiles = (catalogue as unknown as Array<{ path: string; document: { value: unknown[] } }>)
  .filter((d) => /^grt\/projectiles\//.test(d.path))
  .flatMap((d) => d.document.value as Projectile[]);

const letters = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');

export function vihtavuoriCartridge(heading: string): CaliberDefinition | undefined {
  const name = CARTRIDGES[heading];
  return name ? catalogueCaliber(name) : undefined;
}

/** The catalogue bullet for a guide bullet ("Hornady ELD-X", 143 gr), or a reason it is left out. */
export function vihtavuoriBullet(text: string, grains: number, caliber: CaliberDefinition): Projectile | string {
  const diameter = caliber.caseDimensions?.projectileDiameter;
  if (diameter === undefined) return 'no bullet diameter in the definition';
  const maker = projectiles.find((p) => text.toLowerCase().startsWith(`${p.maker.toLowerCase()} `))?.maker;
  if (!maker) return 'maker not in the catalogue';
  const raw = letters(text.slice(maker.length));
  const type = TYPE_ALIASES[raw] ?? raw;
  const matches = projectiles.filter((p) => p.maker === maker && Math.abs(p.diameter - diameter) < 0.0000762
    && Math.abs(p.mass / GRAIN - grains) < 0.6 && letters(p.product).includes(type));
  if (matches.length === 0) return 'no catalogue product';
  const first = matches[0]!;
  const same = matches.every((p) => Math.abs(p.mass - first.mass) < 1e-6 && Math.abs(p.length - first.length) < 0.0005);
  return same ? first : `ambiguous: ${matches.map((p) => p.product).join(', ')}`;
}
