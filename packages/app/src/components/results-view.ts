import type { Simulation } from '@gordons-legacy/engine';
import type { Load } from '@gordons-legacy/formats';
import { html, render } from 'lit';
import { pressureLimits } from '../analysis/load-assessment.ts';
import type { Review } from '../analysis/review.ts';
import { element } from '../dom.ts';
import { assessmentView } from './assessment-view.ts';
import { renderAxisSwitch, renderCharts, type ChartAxis } from './charts-view.ts';
import type { UiContext } from './context.ts';
import { renderTable } from './curve-table.ts';
import { renderDetails, renderFitNotice } from './figures-view.ts';
import { keyFigures } from './key-figures.ts';
import { renderLadder, renderLegend, shownSimulation, simulateLadder, type RungSelection } from './ladder-view.ts';
import { renderMeasurements } from './measurements-view.ts';
import { renderObtNodes } from './obt-view.ts';
import { renderSensitivity } from './sensitivity-view.ts';
import { renderTemperatures } from './temperature-view.ts';

export type { ChartAxis } from './charts-view.ts';
export { renderProblems } from './problems-view.ts';

/**
 * The simulated shot, built as plain DOM from the sections in the neighbouring modules: safety notice,
 * the load's review, key figures and details, charts, curve table, ladder, powder temperature, bench
 * variations, OBT nodes and measurements.
 *
 * `review` comes from the review worker; until it arrives for this load, `stale` is true and the
 * previous review (if any) is shown dimmed and marked as updating.
 */
export function renderResults(
  load: Load,
  shot: Simulation,
  review: Review | undefined,
  stale: boolean,
  context: UiContext,
  /** The charts' x axis, and the ladder rung they show in full; the editor keeps both. */
  view: { axis: ChartAxis; onAxis: (axis: ChartAxis) => void; rung: RungSelection },
  /** The review of this load could not be computed: say so instead of "reviewing". */
  reviewFailed = false,
): HTMLElement {
  const { axis, onAxis, rung } = view;
  const { t } = context;
  const container = element('section', { class: 'simulation' });
  const fit = load.propellant.calibration;
  if (fit) container.append(renderFitNotice(fit, context));
  const reviewPanel = element('div', stale ? { class: 'updating', 'aria-busy': 'true' } : {});
  if (review) render(assessmentView(review.assessment, load.charge.temperature, context), reviewPanel);
  else render(html`<section class="assessment">
    <p class="assessment-disclaimer">${t('safety.simulated')}</p>
    <p class=${reviewFailed ? 'warning' : 'note'}>${t(reviewFailed ? 'assessment.failed' : 'assessment.updating')}</p>
  </section>`, reviewPanel);
  const figures = element('div');
  render(keyFigures(load, shot, pressureLimits(load), context, renderDetails(load, shot, context)), figures);
  container.append(reviewPanel, figures);
  if (shot.warnings.length > 0) {
    container.append(
      element('ul', { class: 'issues' }, shot.warnings.map((warning) =>
        element('li', { class: 'warning' }, [element('span', { class: 'severity' }, ['!']), ` ${t(`warning.${warning}`)}`]),
      )),
    );
  }
  // The key figures above stay the load's own; the charts and the curve table follow the ladder rung chosen.
  const ladder = simulateLadder(load, context.engine);
  const shown = shownSimulation(ladder, rung, shot);
  container.append(renderAxisSwitch(axis, onAxis, context), ...renderCharts(shown, ladder, axis, context, load, rung));
  if (ladder.length > 1) container.append(renderLegend(ladder, rung, context));
  container.append(renderTable(shown, context));
  if (ladder.length > 1) container.append(renderLadder(load, ladder, rung, context));
  if (review) {
    container.append(renderTemperatures(load, review.temperatures, context));
    const sensitivity = renderSensitivity(load, review.sensitivities, context);
    if (sensitivity) container.append(sensitivity);
  }
  const obtNodes = renderObtNodes(load, shot, context);
  if (obtNodes) container.append(obtNodes);
  const measurements = renderMeasurements(load, context);
  if (measurements) container.append(measurements);
  return container;
}
