import type { Engine, Simulation, SimulationResult } from '@gordons-legacy/engine';
import { ladderChargeMasses, type Load } from '@gordons-legacy/formats';
import { abovePublishedMaximum } from '../analysis/published-maximum.ts';
import { element, headerRow } from '../dom.ts';
import type { UiContext } from './context.ts';

/** One charge of a ladder and its simulation; the first is the load's own charge. */
export interface LadderShot {
  mass: number;
  result: SimulationResult;
}

/**
 * Which rung of the ladder the charts show in full, as in GRT, where clicking through the ladder's
 * diagram brings each charge forward. Kept by charge mass, so that it survives a re-simulation.
 */
export interface RungSelection {
  /** Charge mass of the rung shown, kg; undefined for the load's own charge. */
  mass: number | undefined;
  onSelect: (mass: number) => void;
}

export function simulateLadder(load: Load, engine: Engine): LadderShot[] {
  if (load.ladder === undefined) return [];
  return ladderChargeMasses(load).map((mass) => ({ mass, result: engine.simulate({ ...load, charge: { ...load.charge, mass } }) }));
}

/** Index of the selected rung: the one at the selected charge mass, or the load's own charge (0). */
export function selectedRung(ladder: LadderShot[], mass: number | undefined): number {
  if (mass === undefined) return 0;
  const index = ladder.findIndex((rung) => Math.abs(rung.mass - mass) < 1e-9);
  return index < 0 ? 0 : index;
}

/** The simulation the charts show in full: the selected rung's, or the load's own shot without one. */
export function shownSimulation(ladder: LadderShot[], rung: RungSelection, loadShot: Simulation): Simulation {
  const result = ladder[selectedRung(ladder, rung.mass)]?.result;
  return result?.ok ? result.simulation : loadShot;
}

/**
 * Opacity of a rung drawn behind the selected one: the nearer the selected charge, the stronger, so
 * that the neighbours on either side stay readable and the far ends fade.
 */
export function rungOpacity(index: number, selected: number, count: number): number {
  const distance = Math.abs(index - selected);
  return 0.55 - (0.35 * (distance - 1)) / Math.max(1, count - 2);
}

/** The charts' key: one button per charge, heaviest first; the one shown in full is pressed. */
export function renderLegend(ladder: LadderShot[], rung: RungSelection, context: UiContext): HTMLElement {
  const selected = selectedRung(ladder, rung.mass);
  return element('ul', { class: 'chart-legend', 'aria-label': context.t('results.ladder') }, ladder.map(({ mass }, index) => {
    const swatch = element('span', { class: 'swatch' });
    swatch.style.opacity = String(index === selected ? 1 : rungOpacity(index, selected, ladder.length));
    const button = element('button', { type: 'button', class: 'rung', 'aria-pressed': String(index === selected) }, [swatch, context.quantity(mass, 'chargeMass')]);
    button.addEventListener('click', () => rung.onSelect(mass));
    return element('li', index === selected ? { class: 'main' } : {}, [button]);
  }));
}

/** One row per charge of the load's ladder, heaviest first; a row's charge brings it forward in the charts. */
export function renderLadder(load: Load, ladder: LadderShot[], rung: RungSelection, context: UiContext): HTMLElement {
  const { t, quantity, number } = context;
  const selected = selectedRung(ladder, rung.mass);
  const rows = ladder.map(({ mass, result }, index) => {
    const charge = element('button', { type: 'button', class: 'rung', 'aria-pressed': String(index === selected) }, [quantity(mass, 'chargeMass')]);
    charge.addEventListener('click', () => rung.onSelect(mass));
    const attributes = index === selected ? { class: 'selected' } : {};
    if (!result.ok) {
      const cells = [t('results.notSimulated'), '', '', '', '', ''];
      return element('tr', attributes, [element('td', {}, [charge]), ...cells.map((cell) => element('td', {}, [cell]))]);
    }
    const shot = result.simulation;
    const share = shot.maxPressure / load.cartridge.maxPressure;
    // Above 100 % fill the powder is compressed: each rung's fill shows where the ladder crosses into it.
    const notes = [
      ...(share > 1 ? [element('span', { class: 'severity error' }, [t('results.aboveMaximum')])] : []),
      ...(abovePublishedMaximum(mass, load) ? [element('span', { class: 'severity error' }, [` ${t('results.abovePublishedMaximum')}`])] : []),
      ...(shot.caseFill > 1 ? [element('span', { class: 'note' }, [` ${t('results.compressed')}`])] : []),
    ];
    return element('tr', attributes, [
      element('td', {}, [charge]),
      ...[
        quantity(shot.maxPressure, 'pressure'),
        `${number(share * 100, 0)} %`,
        `${number(shot.caseFill * 100, 0)} %`,
        quantity(shot.muzzleVelocity, 'velocity'),
        quantity(shot.barrelTime, 'time'),
      ].map((cell) => element('td', {}, [cell])),
      element('td', {}, notes),
    ]);
  });
  const head = [t('field.chargeMass'), t('results.peakPressure'), '%', t('results.caseFill'), t('results.muzzleVelocity'), t('results.barrelTime'), ''];
  return element('section', { class: 'ladder' }, [
    element('h3', {}, [t('results.ladder')]),
    element('p', { class: 'warning' }, [t('safety.simulated')]),
    element('p', { class: 'note' }, [t('results.ladderSelect')]),
    element('table', { class: 'data-table' }, [
      element('thead', {}, [headerRow(head)]),
      element('tbody', {}, rows),
    ]),
  ]);
}
