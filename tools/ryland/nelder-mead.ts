/**
 * Nelder-Mead minimisation (reflection 1, expansion 2, contraction 0.5, shrink 0.5; Lagarias et al.,
 * SIAM J. Optim. 9, 1998), shared by the fork's fitting tools. No gradients: each step simulates, and
 * a simulation that fails can simply return a large value.
 */

/**
 * Minimises `f` from `start`; `scales` sets the initial simplex step of each parameter. Stops after
 * `iterations` steps, when the simplex values agree to 1e-7 relative, or when the best value is below 1e-10.
 */
export function nelderMead(f: (x: number[]) => number, start: number[], scales: number[], iterations: number): { x: number[]; value: number } {
  const n = start.length;
  let simplex = [start, ...start.map((_, i) => start.map((v, j) => (i === j ? v + scales[j]! : v)))];
  let values = simplex.map(f);
  for (let it = 0; it < iterations; it++) {
    const order = values.map((_, i) => i).sort((a, b) => values[a]! - values[b]!);
    simplex = order.map((i) => simplex[i]!);
    values = order.map((i) => values[i]!);
    if (values[0]! < 1e-10 || Math.abs(values[n]! - values[0]!) < 1e-7 * values[0]!) break;
    const centroid = Array.from({ length: n }, (_, j) => simplex.slice(0, n).reduce((s, p) => s + p[j]!, 0) / n);
    const worst = simplex[n]!;
    const reflect = centroid.map((c, j) => 2 * c - worst[j]!);
    const fr = f(reflect);
    if (fr < values[0]!) {
      const expand = centroid.map((c, j) => 3 * c - 2 * worst[j]!);
      const fe = f(expand);
      [simplex[n], values[n]] = fe < fr ? [expand, fe] : [reflect, fr];
    } else if (fr < values[n - 1]!) {
      [simplex[n], values[n]] = [reflect, fr];
    } else {
      // Outside contraction towards the reflected point, inside contraction towards the worst one.
      const outside = fr < values[n]!;
      const contract = centroid.map((c, j) => c + 0.5 * ((outside ? reflect[j]! : worst[j]!) - c));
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
