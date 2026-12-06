import { describe, expect, it } from 'vitest';
import { catalogueCaliber } from '../../../tools/ryland/catalogue-load.ts';
import { parseVihtavuoriText } from '../../../tools/ryland/parse-vihtavuori.ts';
import { pressureLimit } from '../../../tools/ryland/pressure-limit.ts';
import { vihtavuoriBullet, vihtavuoriCartridge } from '../../../tools/ryland/vihtavuori-components.ts';

/*
 * Fork (Ryland): reading Vihtavuori's Reloading Guide and mapping it to the catalogue (tools/ryland/).
 * The guide's tables are not ours to publish, so the excerpt below copies the guide's layout with
 * invented numbers: it is a format sample, not load data.
 */
const EXCERPT = [
  '                                                                          Test barrel:   600 mm (23½”), 1 in 9” twist',
  '',
  '                 Sample Cartridge                                         Primers:       Large Rifle',
  '                                                                          Cases:         Sample, trim-to length 50,00 mm (1.969”)',
  ' 8,0     123       Maker            Type One       70,0     2.756     N550   2,00     30.9    700        2297    2,20     34.0     760       2493',
  '                                                                      N555   2,10     32.4    705        2313    2,30C 35.5C       770       2526',
  '                                 Continued                            N560   2,20     34.0    710        2329    2,40F    37.0F    775       2543',
  ' 9,0     139       Maker           Type Two        71,0     2.795     N555   2,05     31.6    690        2264    2,25     34.7     750       2461',
].join('\n');

describe("Vihtavuori's Reloading Guide text", () => {
  const rows = parseVihtavuoriText(EXCERPT);

  it('reads one row per bullet and powder, with the test conditions of the cartridge above it', () => {
    expect(rows).toHaveLength(4);
    expect(rows[0]).toMatchObject({
      cartridge: 'Sample Cartridge', barrelLength: 23.5, twist: 9, primer: 'Large Rifle', bulletMass: 123, bullet: 'Maker Type One', col: 2.756, powder: 'N550',
      start: { charge: 30.9, velocity: 2297 }, maximum: { charge: 34.0, velocity: 2493, compressed: false, caseFull: false },
    });
  });

  it('keeps the bullet for the powder lines under it, including a type that runs onto the next line', () => {
    expect(rows.slice(1, 3).map((r) => [r.bullet, r.powder])).toEqual([['Maker Type One', 'N555'], ['Maker Type One', 'N560']]);
    expect(rows[3]).toMatchObject({ bulletMass: 139, bullet: 'Maker Type Two', col: 2.795 });
  });

  it('reads the compressed and case-full flags of a maximum', () => {
    expect(rows[1]!.maximum).toMatchObject({ charge: 35.5, compressed: true, caseFull: false });
    expect(rows[2]!.maximum).toMatchObject({ charge: 37.0, compressed: false, caseFull: true });
  });
});

describe('guide components in the catalogue', () => {
  const creedmoor = vihtavuoriCartridge('6,5 Creedmoor')!;

  it('maps cartridge headings to definitions and leaves unknown ones out', () => {
    expect(creedmoor.name).toBe('6.5 Creedmoor');
    expect(vihtavuoriCartridge('6,5 x 55 SE /')).toBeUndefined();
  });

  it('matches a bullet by maker, type, mass and diameter', () => {
    expect(vihtavuoriBullet('Hornady ELD-X', 143, creedmoor)).toMatchObject({ maker: 'Hornady', product: 'ELD-X 2635' });
    expect(vihtavuoriBullet('Hornady ELD Match', 140, creedmoor)).toMatchObject({ product: 'ELD-M 26331' });
  });

  it('gives a reason instead of guessing when the catalogue has no such bullet', () => {
    expect(vihtavuoriBullet('Hornady CX', 130, creedmoor)).toBe('no catalogue product');
    expect(vihtavuoriBullet('CopperBear EXHBT', 166, creedmoor)).toBe('maker not in the catalogue');
  });
});

describe('the pressure limit a maker loads to', () => {
  it('is the lower of CIP and SAAMI where both exist', () => {
    expect(pressureLimit(catalogueCaliber('6.5 Creedmoor')) / 6894.757293168).toBeCloseTo(62000, 0);
    expect(pressureLimit(catalogueCaliber('.284 Win.')) / 6894.757293168).toBeCloseTo(56000, 0);
  });

  it("is CIP's alone for a cartridge without a SAAMI standard", () => {
    const lapua = catalogueCaliber('6.5 x 47 Lapua');
    expect(pressureLimit(lapua)).toBe(lapua.maxPressure);
  });
});
