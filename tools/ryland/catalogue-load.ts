/**
 * Builds a load from GRT's catalogue as bundled with the app: a cartridge definition, a bullet and a
 * powder by name, with the measured or assumed values a load needs on top (barrel, case capacity, COL,
 * charge). Fork-only helper (Ryland) for fixtures and comparisons; results are simulations, not load data.
 */
import type { CaliberDefinition, Load, Projectile, Propellant } from '@gordons-legacy/formats';
import catalogue from '../../packages/app/src/data/grt-catalogue.json' with { type: 'json' };

export const GRAIN = 0.00006479891;
export const INCH = 0.0254;
export const FOOT = 0.3048;
export const PSI = 6894.757293168;
/** 21 °C, the temperature published load data is given at. */
export const ROOM_TEMPERATURE = 294.15;

interface CatalogueDocument {
  path: string;
  document: { value: unknown[] };
}
const documents = catalogue as unknown as CatalogueDocument[];

function records<T>(pathPattern: RegExp): T[] {
  return documents.filter((d) => pathPattern.test(d.path)).flatMap((d) => d.document.value as T[]);
}

export function catalogueCaliber(name: string): CaliberDefinition {
  const found = records<CaliberDefinition>(/^grt\/calibers\//).find((c) => c.name === name);
  if (!found) throw new Error(`cartridge not in the catalogue: ${name}`);
  return found;
}

export function catalogueProjectile(product: string): Projectile {
  const found = records<Projectile>(/^grt\/projectiles\//).find((p) => p.product === product);
  if (!found) throw new Error(`bullet not in the catalogue: ${product}`);
  return found;
}

export function cataloguePropellant(product: string): Propellant {
  const found = records<Propellant>(/^grt\/powders\//).find((p) => p.product === product);
  if (!found) throw new Error(`powder not in the catalogue: ${product}`);
  return found;
}

export interface LoadSpecification {
  title: string;
  cartridge: string;
  bullet: string;
  powder: string;
  /** m */
  barrelLength: number;
  /** m per turn */
  twistLength: number;
  /** m */
  overallLength: number;
  /** kg */
  chargeMass: number;
  /** m³; the catalogue's typical capacity when not given. */
  caseCapacity?: number;
  /** kg, recoil only. */
  gunMass?: number;
  gunName?: string;
}

export function loadFromCatalogue(spec: LoadSpecification): Load {
  return loadFromDefinitions({
    ...spec, caliber: catalogueCaliber(spec.cartridge), projectile: catalogueProjectile(spec.bullet), propellant: cataloguePropellant(spec.powder),
  });
}

/** The same load built from definitions already in hand (a matched catalogue bullet, a fitted powder). */
export function loadFromDefinitions(spec: Omit<LoadSpecification, 'cartridge' | 'bullet' | 'powder'> & {
  caliber: CaliberDefinition; projectile: Projectile; propellant: Propellant;
}): Load {
  const caliber = spec.caliber;
  if (!caliber.rifling || !caliber.caseDimensions) throw new Error(`${caliber.name}: the definition has no rifling or case dimensions`);
  const capacity = spec.caseCapacity ?? caliber.typicalCaseCapacity;
  if (capacity === undefined) throw new Error(`${caliber.name}: no case capacity given and none in the catalogue`);
  return {
    format: 'gordons-legacy.load',
    schemaVersion: 1,
    title: spec.title,
    cartridge: {
      name: caliber.name,
      grooveDiameter: caliber.rifling.grooveDiameter,
      effectiveBoreArea: caliber.rifling.effectiveBoreArea,
      maxPressure: caliber.maxPressure,
      pressureMeasurementMethod: 'Piezo CIP',
      caseLength: caliber.caseDimensions.caseLength,
      caseCapacity: capacity,
      overallLength: spec.overallLength,
      sebertFactor: caliber.sebertFactor,
      shotshell: false,
      definition: caliber,
    },
    barrel: {
      name: spec.gunName ?? '',
      length: spec.barrelLength,
      twistLength: spec.twistLength,
      ...(spec.gunMass === undefined ? {} : { gunMass: spec.gunMass }),
      gasLeaks: [],
    },
    projectile: spec.projectile,
    propellant: spec.propellant,
    charge: { mass: spec.chargeMass, temperature: ROOM_TEMPERATURE },
    measurements: [],
    notes: [],
    pictures: [],
  };
}
