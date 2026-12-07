/**
 * Measured results, typically from a chronograph. Corresponds to a GRT `Measurement` tab in a load's
 * appendix.
 */
export interface MeasurementSeries {
  title: string;
  /** Whether GRT included the series in printed reports. */
  showInReport: boolean;
  charges: MeasuredCharge[];
}

/** Shots fired with one charge mass. GRT `charge`. */
export interface MeasuredCharge {
  /** Label, for example `Charge 1`. */
  label: string;
  /** Free-text note; often names the gun used, which may differ from the load's barrel. */
  note: string;
  /** Charge mass, kg. */
  chargeMass: number;
  showInReport: boolean;
  shots: Shot[];
  /** The chronograph the shots were read from, when they came from its file (fork, Ryland). */
  chronograph?: ChronographSource;
}

/**
 * Where a string of shots was read from: a chronograph's own file, as opposed to typed or pasted figures
 * (fork, Ryland: the Garmin Xero C1 Pro's session files).
 */
export interface ChronographSource {
  /** The device, for example `Garmin Xero C1 Pro`. */
  device: string;
  /** The file read, for example `12-05-2026_10-11-54.fit`. */
  file?: string;
  /**
   * The bullet weight set on the device for the string, kg. The device uses it for the energies it shows;
   * one that differs from the load's bullet says the string may belong to another load.
   */
  bulletMass?: number;
}

/** One shot. GRT `shot`. */
export interface Shot {
  /** Projectile velocity, m/s. */
  velocity: number;
  /** Measured peak pressure, Pa, when measured. */
  pressure?: number;
  /** When the shot was fired, ISO 8601 in UTC, when the chronograph recorded it (fork, Ryland). */
  time?: string;
  label: string;
  note: string;
}
