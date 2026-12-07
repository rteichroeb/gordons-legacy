import type { MeasuredCharge } from '@gordons-legacy/formats';
import { element, headerRow } from '../dom.ts';
import { clockDuration, stringDetails } from '../measurements/shot-details.ts';
import type { UiContext } from './context.ts';

/**
 * A string's shots one by one, folded under a summary: number, velocity, distance from the string's
 * mean, energy with the load's bullet, time and time since the shot before, measured peak when there is
 * one, and each shot's note. Velocity comes first: on a phone the columns after it scroll. Below the
 * table: when the string was fired, the chronograph and file it came from, and a warning when the
 * device's bullet weight isn't the load's.
 */
export function renderShotList(charge: MeasuredCharge, bulletMass: number, context: UiContext): HTMLDetailsElement {
  const { t, quantity, language } = context;
  const details = stringDetails(charge, bulletMass);
  const withTimes = details.start !== undefined;
  const withPressure = details.shots.some((shot) => shot.pressure !== undefined);
  const withNotes = details.shots.some((shot) => shot.note !== '');
  const clock = (time: Date) => time.toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  const table = element('table', { class: 'data-table shot-list' }, [
    element('thead', {}, [
      headerRow([
        '#',
        t('results.velocity'),
        t('shots.fromMean'),
        t('quantity.energy'),
        ...(withTimes ? [t('shots.time'), t('shots.interval')] : []),
        ...(withPressure ? [t('measurements.measuredPeak')] : []),
        ...(withNotes ? [t('measurements.note')] : []),
      ]),
    ]),
    element(
      'tbody',
      {},
      details.shots.map((shot) => {
        const velocity: Array<Node | string> = [quantity(shot.velocity, 'velocity', 1)];
        if (shot.extreme) velocity.push(' ', element('span', { class: `shot-extreme ${shot.extreme}` }, [t(shot.extreme === 'highest' ? 'shots.highest' : 'shots.lowest')]));
        const cells: Array<Array<Node | string>> = [
          [String(shot.number)],
          velocity,
          [`${sign(shot.fromMean)}${quantity(Math.abs(shot.fromMean), 'velocity', 1)}`],
          [quantity(shot.energy, 'energy')],
          ...(withTimes ? [[shot.time ? clock(shot.time) : ''], [shot.interval === undefined ? '' : `+${clockDuration(shot.interval)}`]] : []),
          ...(withPressure ? [[shot.pressure === undefined ? '' : quantity(shot.pressure, 'pressure')]] : []),
          ...(withNotes ? [[shot.note]] : []),
        ];
        return element('tr', shot.extreme ? { class: shot.extreme } : {}, cells.map((cell) => element('td', {}, cell)));
      }),
    ),
  ]);

  const notes: HTMLElement[] = [];
  if (details.start && details.end) {
    notes.push(element('p', { class: 'note' }, [t('shots.span', {
      day: details.start.toLocaleDateString(language, { year: 'numeric', month: 'short', day: 'numeric' }),
      start: clock(details.start),
      end: clock(details.end),
      duration: clockDuration((details.end.getTime() - details.start.getTime()) / 1000),
    })]));
  } else if (charge.chronograph) {
    notes.push(element('p', { class: 'note' }, [t('shots.noTimes')]));
  }
  const source = charge.chronograph;
  if (source) {
    notes.push(element('p', { class: 'note' }, [
      source.file ? t('shots.source', { device: source.device, file: source.file }) : t('shots.sourceDevice', { device: source.device }),
    ]));
  }
  if (details.bulletMismatch && source?.bulletMass !== undefined) {
    notes.push(element('p', { class: 'warning' }, [t('shots.bulletMismatch', {
      device: quantity(source.bulletMass, 'projectileMass'),
      load: quantity(bulletMass, 'projectileMass'),
    })]));
  }

  return element('details', { class: 'shot-details' }, [
    element('summary', {}, [t('shots.show', { count: String(details.shots.length) })]),
    element('div', { class: 'table-scroll' }, [table]),
    ...notes,
  ]);
}

/** The sign of a difference: + above the mean, − below, none on it. */
function sign(value: number): string {
  return value > 0 ? '+' : value < 0 ? '−' : '';
}
