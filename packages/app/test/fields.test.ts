import { readFileSync } from 'node:fs';
import { importGrtLoad, ladderChargeMasses, parseLoad, serializeLoad, seatingDepth, type Load } from '@gordons-legacy/formats';
import { expect, test } from 'vitest';
import { FIELD_GROUPS, type ChoiceField, type NumberField, type ToggleField } from '../src/editor/fields.ts';

const load: Load = (() => {
  const result = importGrtLoad(
    readFileSync(new URL('../../formats/test/fixtures/cc0/loads/327_Federal_Magnum_by_dpeppe01_2022.12.12.grtload', import.meta.url), 'utf8'),
  );
  if (!result.ok) throw new Error('fixture');
  return result.value;
})();

const numberFields = FIELD_GROUPS.flatMap((group) => group.fields).filter((field): field is NumberField => field.type === 'number');

test('every field reads back what it writes, and leaves a valid load', () => {
  for (const field of numberFields) {
    // Fields hidden for this load (a flat base has no tail dimensions) don't apply to it.
    if (field.visible && !field.visible(load)) continue;
    const current = field.get(load) ?? 1;
    const changed = field.label === 'field.ladderSteps' ? 4 : current * 1.01 + (current === 0 ? 0.001 : 0);
    const edited = field.set(load, changed);
    if (field.label !== 'field.ladderSteps' && field.label !== 'field.ladderStep') {
      expect(field.get(edited), field.label).toBeCloseTo(changed, 12);
    }
    expect(parseLoad(serializeLoad(edited)).ok, field.label).toBe(true);
  }
});

test('editing does not mutate the original load', () => {
  const before = serializeLoad(load);
  for (const field of numberFields) field.set(load, 1);
  expect(serializeLoad(load)).toBe(before);
});

test('setting the seating depth moves the overall length', () => {
  const field = numberFields.find((f) => f.label === 'field.seatingDepth')!;
  const edited = field.set(load, 0.006);
  expect(seatingDepth(edited)).toBeCloseTo(0.006, 12);
  expect(edited.cartridge.overallLength).toBeCloseTo(load.cartridge.overallLength - (0.006 - seatingDepth(load)), 12);
});

test('a boat-tail gets editable tail dimensions; back to flat, it loses them', () => {
  const base = FIELD_GROUPS.flatMap((group) => group.fields).find((field): field is ChoiceField => field.type === 'choice' && field.label === 'field.base')!;
  const tailLength = numberFields.find((field) => field.label === 'field.baseLength')!;
  const boattail = tailLength.set(base.set(load, 'boattail'), 0.004);
  expect(tailLength.visible!(boattail)).toBe(true);
  expect(boattail.projectile.base).toEqual({ shape: 'boattail', length: 0.004, diameterA: 0, diameterB: 0 });
  expect(parseLoad(serializeLoad(boattail)).ok).toBe(true);
  expect(base.set(boattail, 'flat').projectile.base).toEqual({ shape: 'flat' });
});

const GRAIN = 6.479891e-5;
const fields = FIELD_GROUPS.flatMap((group) => group.fields);
const ladderToggle = fields.find((field): field is ToggleField => field.type === 'toggle' && field.label === 'field.ladder')!;
const fieldNamed = (label: string) => numberFields.find((field) => field.label === label)!;

/**
 * The ladder is planned as a reloader plans one: a start charge, an interval and a number of charges.
 * The load keeps GRT's form, its own charge the top of the ladder, stepping down.
 */
test('the ladder toggle turns a ladder on below the charge, and off again', () => {
  const noLadder: Load = { ...load, charge: { ...load.charge, mass: 40 * GRAIN } };
  delete (noLadder as { ladder?: unknown }).ladder;
  expect(ladderToggle.get(noLadder)).toBe(false);
  const on = ladderToggle.set(noLadder, true);
  // Switching it on never raises the charge: it is the top of a 5-charge ladder, 1 % apart.
  expect(on.charge.mass).toBeCloseTo(40 * GRAIN, 12);
  expect(on.ladder).toEqual({ steps: 5, massStep: expect.closeTo(0.4 * GRAIN, 12) });
  expect(fieldNamed('field.ladderStart').get(on)! / GRAIN).toBeCloseTo(38.4, 9);
  expect(ladderToggle.set(on, false).ladder).toBeUndefined();
});

test('the start charge stays put when the interval or the number of charges changes; the top follows', () => {
  const ladder = ladderToggle.set(load, true);
  const start = fieldNamed('field.ladderStart');
  const fromStart = start.set(ladder, 38.0 * GRAIN);
  const stepped = fieldNamed('field.ladderStep').set(fromStart, 0.3 * GRAIN);
  const counted = fieldNamed('field.ladderSteps').set(stepped, 6);
  expect(start.get(counted)! / GRAIN).toBeCloseTo(38.0, 9);
  expect(counted.charge.mass / GRAIN).toBeCloseTo(39.5, 9);
  expect(ladderChargeMasses(counted).map((mass) => Number((mass / GRAIN).toFixed(2)))).toEqual([39.5, 39.2, 38.9, 38.6, 38.3, 38.0]);
  // GRT's limits: 2 to 10 charges.
  expect(fieldNamed('field.ladderSteps').set(counted, 1).ladder!.steps).toBe(2);
  expect(fieldNamed('field.ladderSteps').set(counted, 25).ladder!.steps).toBe(10);
});
