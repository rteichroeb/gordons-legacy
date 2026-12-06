/**
 * The maximum pressure a maker loads a cartridge to. Vihtavuori states that its maximum loads were set
 * against the lower of the CIP and SAAMI maximum pressures (Reloading Guide 2026, disclaimer); Hodgdon
 * loads to SAAMI's. Both come out as the lower of the two where a cartridge has both. Fork-only (Ryland).
 */
import type { CaliberDefinition } from '@gordons-legacy/formats';
import { PSI } from './catalogue-load.ts';

/**
 * SAAMI maximum average pressures (piezo), psi, by GRT definition name, from ANSI/SAAMI Z299.4 as
 * commonly published. Cartridges without a SAAMI standard (6.5 x 47 Lapua, 6.5-284 Norma) are not listed.
 */
const SAAMI_PSI: Record<string, number> = {
  '6.5 Creedmoor': 62000, '.260 Rem.': 60000, '6 mm Creedmoor': 62000, '.243 Win.': 60000, '.22 Creedmoor': 62000,
  '6.5 PRC': 65000, '.270 Win.': 65000, '.280 Rem.': 60000, '.284 Win.': 56000, '.30-06 Spring.': 60000,
  '.300 Win. Mag.': 64000, '.300 WSM': 65000, '.300 PRC': 65000, '7 mm Rem. Mag.': 61000,
};

/** Pa: the lower of the definition's maximum pressure (CIP for CIP cartridges) and SAAMI's, where listed. */
export function pressureLimit(caliber: CaliberDefinition): number {
  const saami = SAAMI_PSI[caliber.name];
  return saami === undefined ? caliber.maxPressure : Math.min(caliber.maxPressure, saami * PSI);
}
