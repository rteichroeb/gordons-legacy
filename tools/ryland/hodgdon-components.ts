/**
 * Hodgdon's component spellings mapped to GRT's catalogue: the cartridge names of its Reloading Data
 * Center, and its bullet abbreviations (maker code, model) to a catalogue product. Only confident
 * matches are listed; a row whose bullet or cartridge is not here is left out of comparisons rather
 * than guessed. Fork-only (Ryland). The mapping holds no load data.
 */
import type { CaliberDefinition, Projectile } from '@gordons-legacy/formats';
import { catalogueCaliber, GRAIN, INCH } from './catalogue-load.ts';
import catalogue from '../../packages/app/src/data/grt-catalogue.json' with { type: 'json' };

/** Hodgdon cartridge name → GRT definition name. */
export const CARTRIDGES: Record<string, string> = {
  '6.5 Creedmoor': '6.5 Creedmoor',
  '6.5 PRC': '6.5 PRC',
  '6mm Creedmoor': '6 mm Creedmoor',
  '243 Winchester': '.243 Win.',
  '260 Remington': '.260 Rem.',
  '270 Winchester': '.270 Win.',
  '7mm Remington Magnum': '7 mm Rem. Mag.',
  '300 PRC': '.300 PRC',
  // '7MM PRC': GRT's 2021 catalogue has no definition.
};

/** Hodgdon maker codes. */
const MAKERS: Record<string, RegExp> = {
  HDY: /^hornady$/i, SIE: /^sierra$/i, BER: /^berger/i, NOS: /^nosler$/i, BAR: /^barnes$/i, SPR: /^speer$/i, SFT: /^swift$/i,
};

/** Hodgdon bullet text (as printed, weight included) → catalogue product, by diameter in inches. */
export const BULLETS: Record<string, string> = {
  // .243
  '70 GR. SPR TNT-HP': 'HP TNT 1206', '80 GR. HDY GMX': 'GMX 24370', '85 GR. BAR TSX-BT': 'TSX BT 24341', '85 GR. NOS PART': 'Partition SP 16314',
  '90 GR. SFT SCIR': 'Scirocco', '95 GR. BER VLD-TGT': 'VLD', '100 GR. HDY I-LOCK': 'SP 2450', '105 GR. HDY BTHP': 'BTHP 2458',
  '108 GR. HDY ELD-M': 'ELD-M 24561', '110 GR. HDY A-TIP': 'A-TIP Match 24531', '115 GR. BER VLD-TGT': 'VLD 24430',
  // .264
  '95 GR. HDY V-MAX': 'V-MAX 22601', '107 GR. SIE HPBT-SMK': 'HPBT MK 1715', '120 GR. SPR SP': 'SP 1435', '125 GR. NOS PART': 'Partition SP 16320',
  '127 GR. BAR LRX-BT': 'LRX BT 30228', '130 GR. NOS AB': 'AccuBond 56902', '140 GR. NOS PART': 'Partition SP 16321', '142 GR. SIE HPBT-SMK': 'HPBT MK 1742',
  '143 GR. HDY ELD-X': 'ELD-X 2635', '147 GR. HDY ELD-M': 'ELD-M 26333', '153 GR. HDY A-TIP': 'A-TIP Match 2638', '160 GR. HDY RN': 'RN 2640',
  // .277
  '130 GR. BAR TSX-BT': 'TSX BT 30264',
  // .284
  '150 GR. NOS E-TIP': 'E-Tip', '162 GR. HDY ELD-X': 'ELD-X 2840', '168 GR. BAR LRX-BT': 'LRX BT 30284', '175 GR. NOS ABLR': 'Accubond LR 58517',
  '180 GR. HDY ELD-M': 'ELD-M 28503', '195 GR. BER EOL': 'ElHunt 28550', '150 GR. BAR TTSX-BT': 'TTSX BT 30303', '180 GR. BER VLD-HT': 'VLD Hunting 28502',
  // .308
  '150 GR. SFT SCIR': 'Scirocco', '168 GR. SIE TMK': 'TMK 7768', '175 GR. BAR LRX-BT': 'LRX BT 30318', '180 GR. NOS E-TIP': 'E-Tip 59180',
  '190 GR. NOS ABLR': 'AccuBond LR 58456', '200 GR. SFT AFRAME': 'A-Frame SS', '212 GR. HDY ELD-X': 'ELD-X 3077', '215 GR. BER HYB-TGT': 'Hybrid 30423',
  '220 GR. HDY ELD-X': 'ELD-X 3078', '230 GR. BER HYB-OTM': 'Hybrid OTM 30110', '230 GR. HDY A-TIP': 'A-TIP Match 3091', '250 GR. HDY A-TIP': 'A-TIP Match 3092',
};

const projectiles = (catalogue as unknown as Array<{ path: string; document: { value: unknown[] } }>)
  .filter((d) => /^grt\/projectiles\//.test(d.path))
  .flatMap((d) => d.document.value as Projectile[]);

/** The catalogue bullet for a Hodgdon bullet line, matched by maker, product, diameter and mass; undefined when unmapped. */
export function hodgdonBullet(text: string, diameterInches: number): Projectile | undefined {
  const product = BULLETS[text];
  const parsed = /^(\d+) GR\. (\w+) /.exec(text);
  if (!product || !parsed) return undefined;
  const grains = Number(parsed[1]);
  const maker = MAKERS[parsed[2]!];
  return projectiles.find(
    (p) => maker?.test(p.maker) && p.product === product && Math.abs(p.diameter - diameterInches * INCH) < 0.00008 && Math.abs(p.mass / GRAIN - grains) < 0.6,
  );
}

export function hodgdonCartridge(name: string): CaliberDefinition | undefined {
  const grt = CARTRIDGES[name];
  return grt ? catalogueCaliber(grt) : undefined;
}
