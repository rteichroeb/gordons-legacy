/**
 * Pressure-aware fit of a GRT powder model to a maker's published table: velocity AND pressure at the
 * starting and the maximum charge, under the maker's test conditions (four targets per powder). GRT's
 * own calibration fits k and Ba to one velocity and says nothing about pressure; this one asks which
 * burn-model coefficients, if any, reproduce both columns of the table, and what that does to Ryland's
 * own load.
 *
 *     node tools/ryland/fit-published.ts loads/ryland/private/hodgdon-published.json [--params Ba,k,a0,z1]
 *     node tools/ryland/fit-published.ts <table.json> --engine r1 [--covolume] --params Ba,k,alpha
 *
 * `--engine r1` fits with the research engine, where `alpha` (the pressure exponent of Vieille's law,
 * ResearchOptions.pressureExponent) can be fitted too; `--covolume` switches its Noble-Abel covolume on.
 *
 * The parameters fitted (default Ba, k, a0, z1) are searched by Nelder-Mead on the sum of squared log
 * ratios, simulated/published, of the four targets; the physical constants of the powder (heat of
 * explosion, densities) are left alone, and the fit is refused as implausible when a coefficient leaves
 * the range GRT's own catalogue spans. Exploratory, fork-only (Ryland). Results are simulations, not
 * load data; a fit to two published points proves nothing about a third.
 */
import { readFileSync } from 'node:fs';
import { grtTraditional, simulateResearch, type ResearchOptions, type Simulation } from '@gordons-legacy/engine';
import type { Load, Propellant } from '@gordons-legacy/formats';
import { FOOT, GRAIN, INCH, PSI, loadFromCatalogue } from './catalogue-load.ts';

interface PublishedCharge { charge: number; velocity: number; pressure: number }
interface PublishedLoad {
  cartridge: string; bullet: string; barrelLength: number; twist: number; powder: string; col: number;
  start: PublishedCharge; maximum: PublishedCharge;
}
const BULLETS: Record<string, string> = { '143 GR. HDY ELD-X': 'ELD-X 2635' };

/** Ryland's own loads, to show what the fit does to them. */
const OWN_LOADS: Record<string, { charge: number; barrels: number[]; col: number }> = {
  '6.5 PRC': { charge: 54.2, barrels: [26, 24, 22], col: 2.955 },
  '6.5 Creedmoor': { charge: 38.0, barrels: [20], col: 2.8 },
};

type ParameterName = 'Ba' | 'k' | 'a0' | 'z1' | 'z2' | 'ps' | 'alpha';
/**
 * Plausible ranges: the span of GRT's catalogue for the coefficients, GRT's manual for p_s (100–400 bar),
 * the literature for Vieille's exponent (0.5 to 1.1 covers published rifle powders with margin).
 */
const RANGES: Record<ParameterName, [number, number]> = {
  // Ba's unit changes with α (per atmosphere to the α): at 3,000 atm an α of 0.65 needs a Ba about 15 times GRT's, so its range is wide.
  Ba: [0.05, 50], k: [1.15, 1.35], a0: [-1, 1.5], z1: [0.2, 0.95], z2: [0.3, 0.99], ps: [10e6, 40e6], alpha: [0.4, 1.5],
};

/** Which engine simulates, and with which research switches; `alpha` lives here, not in the load. */
interface EngineChoice {
  research: boolean;
  covolume: boolean;
  alpha: number;
}
let engineChoice: EngineChoice = { research: false, covolume: false, alpha: 1 };

function readParameter(load: Load, name: ParameterName): number {
  const p = load.propellant;
  switch (name) {
    case 'alpha': return engineChoice.alpha;
    case 'Ba': return p.burnModel.vivacity;
    case 'k': return p.heatCapacityRatio;
    case 'a0': return p.burnModel.a0;
    case 'z1': return p.burnModel.z1;
    case 'z2': return p.burnModel.z2;
    case 'ps': return load.projectile.shotStartPressure;
  }
}
function withParameters(load: Load, names: ParameterName[], values: number[]): Load {
  let propellant: Propellant = { ...load.propellant, burnModel: { ...load.propellant.burnModel } };
  let projectile = { ...load.projectile };
  names.forEach((name, i) => {
    const v = values[i]!;
    if (name === 'alpha') engineChoice = { ...engineChoice, alpha: v };
    else if (name === 'Ba') propellant.burnModel.vivacity = v;
    else if (name === 'k') propellant.heatCapacityRatio = v;
    else if (name === 'a0') propellant.burnModel.a0 = v;
    else if (name === 'z1') propellant.burnModel.z1 = v;
    else if (name === 'z2') propellant.burnModel.z2 = v;
    else projectile.shotStartPressure = v;
  });
  return { ...load, propellant, projectile };
}
function withCharge(load: Load, grains: number): Load {
  return { ...load, charge: { ...load.charge, mass: grains * GRAIN } };
}
function simulate(load: Load): Simulation | undefined {
  if (!engineChoice.research) {
    const r = grtTraditional.simulate(load);
    return r.ok ? r.simulation : undefined;
  }
  const options: ResearchOptions = { vivacityAveraging: false, covolume: engineChoice.covolume, pressureExponent: engineChoice.alpha };
  const r = simulateResearch(load, options);
  return r.ok ? r.simulation : undefined;
}

/** Sum of squared log ratios over the four targets; a large penalty outside the ranges or when unsimulable. */
function objective(base: Load, names: ParameterName[], values: number[], published: PublishedLoad): number {
  for (let i = 0; i < names.length; i++) {
    const [low, high] = RANGES[names[i]!];
    if (values[i]! < low || values[i]! > high) return 1e3;
  }
  const load = withParameters(base, names, values);
  let sum = 0;
  for (const point of [published.start, published.maximum]) {
    const shot = simulate(withCharge(load, point.charge));
    if (!shot) return 1e3;
    sum += Math.log(shot.muzzleVelocity / FOOT / point.velocity) ** 2;
    sum += Math.log(shot.maxPressure / PSI / point.pressure) ** 2;
  }
  return sum;
}

/** Nelder-Mead (Lagarias et al. coefficients), with a simplex scaled to each parameter's range. */
function nelderMead(f: (x: number[]) => number, start: number[], scales: number[], iterations = 600): { x: number[]; value: number } {
  const n = start.length;
  let simplex = [start, ...start.map((_, i) => start.map((v, j) => (i === j ? v + scales[j]! : v)))];
  let values = simplex.map(f);
  for (let it = 0; it < iterations; it++) {
    const order = values.map((_, i) => i).sort((a, b) => values[a]! - values[b]!);
    simplex = order.map((i) => simplex[i]!);
    values = order.map((i) => values[i]!);
    if (values[0]! < 1e-10) break;
    const centroid = Array.from({ length: n }, (_, j) => simplex.slice(0, n).reduce((s, p) => s + p[j]!, 0) / n);
    const worst = simplex[n]!;
    const reflect = centroid.map((c, j) => c + (c - worst[j]!));
    const fr = f(reflect);
    if (fr < values[0]!) {
      const expand = centroid.map((c, j) => c + 2 * (c - worst[j]!));
      const fe = f(expand);
      [simplex[n], values[n]] = fe < fr ? [expand, fe] : [reflect, fr];
    } else if (fr < values[n - 1]!) {
      [simplex[n], values[n]] = [reflect, fr];
    } else {
      const outside = fr < values[n]!;
      const contract = centroid.map((c, j) => c + (outside ? 0.5 : -0.5) * ((outside ? reflect[j]! : worst[j]!) - c));
      const fc = f(contract);
      if (fc < (outside ? fr : values[n]!)) [simplex[n], values[n]] = [contract, fc];
      else {
        for (let i = 1; i <= n; i++) {
          simplex[i] = simplex[0]!.map((b, j) => b + 0.5 * (simplex[i]![j]! - b));
          values[i] = f(simplex[i]!);
        }
      }
    }
  }
  const best = values.indexOf(Math.min(...values));
  return { x: simplex[best]!, value: values[best]! };
}

function report(label: string, load: Load, published: PublishedLoad): void {
  console.log(`  ${label}`);
  for (const [name, point] of [['start', published.start], ['maximum', published.maximum]] as const) {
    const shot = simulate(withCharge(load, point.charge));
    if (!shot) { console.log(`    ${name}: cannot be simulated`); continue; }
    const v = shot.muzzleVelocity / FOOT, p = shot.maxPressure / PSI;
    const dv = ((v / point.velocity) - 1) * 100, dp = ((p / point.pressure) - 1) * 100;
    console.log(
      `    ${name.padEnd(8)} ${point.charge.toFixed(1).padStart(5)} gr  ${v.toFixed(0).padStart(5)} vs ${point.velocity.toString().padStart(5)} ft/s (${dv >= 0 ? '+' : ''}${dv.toFixed(1)} %)  ` +
      `${p.toFixed(0).padStart(6)} vs ${point.pressure.toLocaleString('en-US').padStart(6)} psi (${dp >= 0 ? '+' : ''}${dp.toFixed(1)} %)  burnt ${(shot.burntFractionAtMuzzle * 100).toFixed(0)} %`,
    );
  }
}

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--') && a.endsWith('.json'));
if (!file) { console.error('Usage: fit-published.ts <published-table.json> [--params Ba,k,a0,z1]'); process.exit(2); }
const paramIndex = args.indexOf('--params');
const names = (paramIndex === -1 ? 'Ba,k,a0,z1' : args[paramIndex + 1]!).split(',') as ParameterName[];
const engineIndex = args.indexOf('--engine');
engineChoice = { research: engineIndex !== -1 && args[engineIndex + 1] === 'r1', covolume: args.includes('--covolume'), alpha: 1 };
if (names.includes('alpha') && !engineChoice.research) { console.error('alpha needs --engine r1'); process.exit(2); }
console.log(`Engine: ${engineChoice.research ? `Research R1${engineChoice.covolume ? ' with covolume' : ''}` : 'GRT Traditional'}`);
const table = JSON.parse(readFileSync(file, 'utf8')) as { loads: PublishedLoad[] };

for (const published of table.loads) {
  const bullet = BULLETS[published.bullet];
  if (!bullet) continue;
  const base = loadFromCatalogue({
    title: '', cartridge: published.cartridge, bullet, powder: published.powder,
    barrelLength: published.barrelLength * INCH, twistLength: published.twist * INCH,
    overallLength: published.col * INCH, chargeMass: published.maximum.charge * GRAIN,
  });
  engineChoice = { ...engineChoice, alpha: 1 };
  console.log(`\n${published.cartridge}, ${published.bullet}, ${published.powder}; fitting ${names.join(', ')} to four published numbers`);
  report('Catalogue model:', base, published);

  const start = names.map((n) => readParameter(base, n));
  const scales = names.map((n) => (RANGES[n][1] - RANGES[n][0]) * 0.05);
  const fit = nelderMead((x) => objective(base, names, x, published), start, scales);
  const fitted = withParameters(base, names, fit.x); // also sets engineChoice.alpha to the fitted value
  // Ba spans two decades, so its closeness to a bound is judged by ratio; the others by a share of their span.
  const atBound = names.filter((n, i) => {
    const [lo, hi] = RANGES[n];
    const x = fit.x[i]!;
    return n === 'Ba' ? x < lo * 1.2 || x > hi / 1.2 : x < lo + 0.02 * (hi - lo) || x > hi - 0.02 * (hi - lo);
  });
  if (atBound.length) console.log(`  WARNING: ${atBound.join(', ')} stopped at the edge of the plausible range; the fit is not trusted.`);
  const rms = Math.sqrt(fit.value / 4) * 100;
  console.log(`  Fit: ${names.map((n, i) => `${n} ${start[i]!.toPrecision(4)} → ${fit.x[i]!.toPrecision(4)}`).join(', ')}; RMS residual ${rms.toFixed(2)} %`);
  report('Fitted model:', fitted, published);

  const own = OWN_LOADS[published.cartridge];
  if (own) {
    console.log(`  Ryland's load, ${own.charge} gr, COL ${own.col}", catalogue model → fitted model:`);
    for (const inches of own.barrels) {
      const ownLoad = (l: Load): Load => withCharge({ ...l, barrel: { ...l.barrel, length: inches * INCH }, cartridge: { ...l.cartridge, overallLength: own.col * INCH } }, own.charge);
      // The catalogue model is simulated with the design's exponent, the fitted one with its own.
      const fittedAlpha = engineChoice.alpha;
      engineChoice = { ...engineChoice, alpha: 1 };
      const a = simulate(ownLoad(base));
      engineChoice = { ...engineChoice, alpha: fittedAlpha };
      const b = simulate(ownLoad(fitted));
      if (!a || !b) { console.log(`    ${inches}": cannot be simulated`); continue; }
      console.log(
        `    ${inches.toString().padStart(2)}"  velocity ${(a.muzzleVelocity / FOOT).toFixed(0)} → ${(b.muzzleVelocity / FOOT).toFixed(0)} ft/s   ` +
        `peak ${(a.maxPressure / PSI).toFixed(0)} → ${(b.maxPressure / PSI).toFixed(0)} psi   burnt ${(a.burntFractionAtMuzzle * 100).toFixed(0)} → ${(b.burntFractionAtMuzzle * 100).toFixed(0)} %`,
      );
    }
  }
}
console.log('\nSimulations fitted to one maker\'s two published charges; not load data, and no evidence about charges between or beyond them. Check every charge against the maker\'s published data.');
