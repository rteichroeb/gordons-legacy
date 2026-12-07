import type { Load } from '@gordons-legacy/formats';
import { html, LitElement, nothing } from 'lit';
import { abovePublishedMaximum } from '../analysis/published-maximum.ts';
import { groupStatistics } from '../analysis/shot-group.ts';
import { icon } from '../icons/icons.ts';
import { readGarminFit } from '../measurements/garmin-fit.ts';
import { groupAt, measuredAt, placeStrings, rangeCharges, stringsAt, withString, type RangeString } from '../measurements/range-session.ts';
import { loadChangeEvent } from '../state/load-change.ts';
import { displayUnit } from '../units/units.ts';
import type { UiContext } from './context.ts';
import { renderShotList } from './shot-list.ts';
import './shot-group-dialog.ts';

/**
 * The range screen, made for a phone: one card per charge of the load (its ladder's rungs, lightest
 * first, or its own charge), each with the simulated velocity, the strings fired with it and its
 * target group. Strings come from the Garmin Xero's session files; groups from a photo of the target.
 * Changes go out as `load-change` events, like the editor's.
 */
export class RangeView extends LitElement {
  static override properties = {
    load: { attribute: false },
    context: { attribute: false },
    editing: { state: true },
    preset: { state: true },
    messages: { state: true },
  };

  declare load: Load;
  declare context: UiContext;
  /** The group open in the photo dialog: its index, -1 for a new one, undefined when none. */
  declare editing: number | undefined;
  /** The title and charge of a new group. */
  declare preset: { title: string; chargeMass: number; distance: number } | undefined;
  /** What the last files added left to say: files not read, strings not placed. */
  declare messages: string[];

  constructor() {
    super();
    this.editing = undefined;
    this.preset = undefined;
    this.messages = [];
  }

  protected override createRenderRoot(): HTMLElement {
    return this;
  }

  protected override render() {
    const { t, quantity } = this.context;
    const { load } = this;
    return html`
      <section class="range-view">
        <h2>${icon('target')} ${t('range.title')}</h2>
        <p class="range-load">
          ${[
            load.title,
            load.barrel.name,
            `${load.propellant.maker} ${load.propellant.product}`.trim(),
            t('range.simulatedAt', { temperature: quantity(load.charge.temperature, 'temperature', 0) }),
          ]
            .filter((part) => part !== '')
            .join(' · ')}
        </p>
        <p class="warning">${t('safety.simulated')}</p>
        <p class="note">${t('range.help')}</p>
        <label class="button range-add-all">
          ${icon('open')} ${t('range.addStrings')}
          <input type="file" multiple class="file-input" @change=${this.addStrings} />
        </label>
        ${this.messages.length > 0 ? html`<ul class="issues">${this.messages.map((message) => html`<li class="warning">${message}</li>`)}</ul>` : nothing}
        <ol class="range-rungs">${rangeCharges(load).map((chargeMass) => this.renderRung(chargeMass))}</ol>
        <gl-shot-group-dialog
          .load=${load}
          .context=${this.context}
          .groupIndex=${this.editing}
          .preset=${this.preset}
          @load-change=${() => (this.editing = undefined)}
          @close=${() => (this.editing = undefined)}
        ></gl-shot-group-dialog>
      </section>
    `;
  }

  private renderRung(chargeMass: number) {
    const { t, quantity, number } = this.context;
    const { load } = this;
    const result = this.context.engine.simulate({ ...load, charge: { ...load.charge, mass: chargeMass } });
    const simulation = result.ok ? result.simulation : undefined;
    const measured = measuredAt(load, chargeMass);
    const target = groupAt(load, chargeMass);
    const group = target ? groupStatistics(target.group.hits) : undefined;
    const flags = [
      ...(abovePublishedMaximum(chargeMass, load) ? [t('results.abovePublishedMaximum')] : []),
      ...(simulation && simulation.maxPressure > load.cartridge.maxPressure ? [t('results.aboveMaximum')] : []),
      ...(simulation && simulation.caseFill > 1 ? [t('results.compressed')] : []),
    ];
    const charge = quantity(chargeMass, 'chargeMass');
    return html`
      <li class="range-rung ${measured ? 'measured' : ''}">
        <h3>
          <span>${charge}</span>
          ${flags.length > 0 ? html`<span class="severity error">${flags.join(' · ')}</span>` : nothing}
        </h3>
        <p>
          ${simulation
            ? t('range.simulated', { velocity: quantity(simulation.muzzleVelocity, 'velocity'), fill: number(simulation.caseFill * 100, 0) })
            : t('results.notSimulated')}
        </p>
        <p class="range-measured">
          ${measured
            ? html`<strong>${quantity(measured.mean, 'velocity')}</strong>
                · ${t('range.shots', { count: String(measured.count) })}
                ${measured.standardDeviation === undefined ? nothing : html`· SD ${quantity(measured.standardDeviation, 'velocity', 1)}`}
                · ES ${quantity(measured.extremeSpread, 'velocity', 1)}
                ${simulation ? html`· ${t('range.difference', { difference: signedPercent((measured.mean - simulation.muzzleVelocity) / simulation.muzzleVelocity, number) })}` : nothing}`
            : t('range.noString')}
        </p>
        ${stringsAt(load, chargeMass).map((string) => renderShotList(string, load.projectile.mass, this.context))}
        ${target && group
          ? html`<p>
              ${t('range.group', {
                size: quantity(group.extremeSpread, 'length'),
                angle: quantity(Math.atan2(group.extremeSpread, target.group.distance), 'angle'),
                distance: quantity(target.group.distance, 'distance'),
                count: String(group.count),
              })}
            </p>`
          : nothing}
        <div class="range-actions">
          <label class="button">
            ${icon('open')} ${t('range.addString')}
            <!-- No accept filter: iOS greys out file types it doesn't know, .fit among them. -->
            <input type="file" multiple class="file-input" @change=${(event: Event) => this.addStringTo(chargeMass, event)} />
          </label>
          <button type="button" @click=${() => this.openTarget(chargeMass, target?.index)}>
            ${icon('target')} ${t(target ? 'range.editTarget' : 'range.targetPhoto')}
          </button>
        </div>
      </li>
    `;
  }

  /** Strings for several charges at once: placed lightest first, in the order fired. */
  private addStrings = async (event: Event) => {
    const input = event.target as HTMLInputElement;
    const { strings, messages } = await readStrings(input.files ?? [], this.context);
    input.value = '';
    const { placed, leftOver } = placeStrings(this.load, strings);
    let load = this.load;
    for (const entry of placed) load = withString(load, entry.chargeMass, entry.session, entry.fileName);
    const known = placed.filter((entry) => entry.known);
    if (known.length > 0) messages.push(this.context.t('range.timesAdded', { files: known.map((entry) => entry.fileName).join(', ') }));
    if (leftOver.length > 0) messages.push(this.context.t('range.leftOver', { files: leftOver.map((entry) => entry.fileName).join(', ') }));
    this.messages = messages;
    if (placed.length > 0) this.dispatchEvent(loadChangeEvent(load));
  };

  /** Strings fired with one charge: all of the files chosen go on it. */
  private async addStringTo(chargeMass: number, event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const { strings, messages } = await readStrings(input.files ?? [], this.context);
    input.value = '';
    let load = this.load;
    for (const entry of strings) load = withString(load, chargeMass, entry.session, entry.fileName);
    this.messages = messages;
    if (strings.length > 0) this.dispatchEvent(loadChangeEvent(load));
  }

  private openTarget(chargeMass: number, index: number | undefined): void {
    // The distance of the last group shot, else a round 100 in the user's unit (yards or metres).
    const lastDistance = this.load.shotGroups?.at(-1)?.distance;
    const hundred = displayUnit('distance', this.context.units).symbol === 'yd' ? 100 * YARD : 100;
    this.preset = { title: this.context.quantity(chargeMass, 'chargeMass'), chargeMass, distance: lastDistance ?? hundred };
    this.editing = index ?? -1;
  }
}

const YARD = 0.9144;

/** The Garmin sessions of some files; a file that isn't one is reported by name. */
async function readStrings(files: Iterable<File>, context: UiContext): Promise<{ strings: RangeString[]; messages: string[] }> {
  const strings: RangeString[] = [];
  const messages: string[] = [];
  for (const file of files) {
    let session;
    try {
      session = readGarminFit(await file.arrayBuffer());
    } catch {
      session = undefined;
    }
    if (session) strings.push({ fileName: file.name, session });
    else messages.push(context.t('chronograph.nothing', { file: file.name }));
  }
  return { strings, messages };
}

function signedPercent(share: number, number: UiContext['number']): string {
  return `${share > 0 ? '+' : share < 0 ? '−' : ''}${number(Math.abs(share) * 100, 1)} %`;
}

customElements.define('gl-range-view', RangeView);
