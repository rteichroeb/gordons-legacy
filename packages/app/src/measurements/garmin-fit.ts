import type { ChronographSource } from '@gordons-legacy/formats';
import type { ChronographCsv } from './chronograph-csv.ts';

/**
 * Reads the shots of a Garmin Xero chronograph's session file: the `.fit` file the C1 Pro writes for each
 * string, in `Garmin/Shot_Sessions/` on its USB drive, and that ShotView exports.
 *
 * FIT is Garmin's binary format (FIT protocol, garmin.com/fit/protocol): a 12- or 14-byte header, then
 * records, each a definition (the layout of a local message type: its global message number and fields)
 * or data laid out by the last definition of its type. Only what a shot session needs is decoded. The
 * message and field numbers were read in the FIT profile and checked on Ryland's files of 2026-12-05,
 * whose velocities match what ShotView and the device showed:
 *
 * - `file_id` (global message 0): field 1, the manufacturer (1, Garmin); field 2, the product (4053, the
 *   Xero C1 Pro).
 * - `chrono_shot_session` (global message 387): field 5, the bullet weight, grains × 10. The session's
 *   own minimum, maximum, average and standard deviation (fields 0, 1, 2, 6) are not read: they follow
 *   from the shots.
 * - `chrono_shot_data` (global message 388): field 0, the shot speed, m/s × 1000; field 1, the shot's
 *   number; field 253, its time, seconds since 1989-12-31 00:00 UTC.
 */

export interface GarminShot {
  /** The shot's number in the session, from 1. */
  number: number;
  /** m/s. */
  velocity: number;
  /** When it was fired; undefined if the file doesn't say. */
  time?: Date;
}

export interface GarminSession {
  /** The device that wrote the file, for example `Garmin Xero C1 Pro`. */
  device: string;
  /** In the order fired. */
  shots: GarminShot[];
  /** The bullet weight set on the device, kg; undefined if not set. */
  bulletMass?: number;
}

const FILE_ID = 0;
const SHOT_SESSION = 387;
const GARMIN = 1;
/** Products by number in Garmin's FIT profile; others are named by their number. */
const PRODUCTS: Record<number, string> = { 4053: 'Xero C1 Pro' };
const SHOT_DATA = 388;
const SECONDS_FROM_UNIX_TO_FIT_EPOCH = 631065600;
const GRAIN = 6.479891e-5;
/** The C1 Pro holds 100 shots per session; a file claiming far more is not one. */
const MAXIMUM_SHOTS = 1000;

interface FieldDefinition {
  number: number;
  size: number;
}

interface MessageDefinition {
  global: number;
  littleEndian: boolean;
  fields: FieldDefinition[];
  /** Bytes of developer fields after the fields, skipped. */
  developerSize: number;
}

/** The session in a `.fit` file, or undefined when the file is not a FIT file or holds no shots. */
export function readGarminFit(bytes: ArrayBuffer): GarminSession | undefined {
  const view = new DataView(bytes);
  if (view.byteLength < 12) return undefined;
  const headerSize = view.getUint8(0);
  const dataSize = view.getUint32(4, true);
  const signature = String.fromCharCode(view.getUint8(8), view.getUint8(9), view.getUint8(10), view.getUint8(11));
  if (signature !== '.FIT' || headerSize < 12 || headerSize + dataSize > view.byteLength) return undefined;

  const definitions = new Map<number, MessageDefinition>();
  const shots: GarminShot[] = [];
  let bulletMass: number | undefined;
  let device = 'FIT chronograph';
  let position = headerSize;
  const end = headerSize + dataSize;
  try {
    while (position < end) {
      const recordHeader = view.getUint8(position++);
      const compressedTimestamp = (recordHeader & 0x80) !== 0;
      const localType = compressedTimestamp ? (recordHeader >> 5) & 0x3 : recordHeader & 0xf;
      if (!compressedTimestamp && (recordHeader & 0x40) !== 0) {
        position = readDefinition(view, position, localType, (recordHeader & 0x20) !== 0, definitions);
        continue;
      }
      const definition = definitions.get(localType);
      if (!definition) return undefined;
      const values = new Map<number, number>();
      for (const field of definition.fields) {
        const value = readUnsigned(view, position, field.size, definition.littleEndian);
        if (value !== undefined) values.set(field.number, value);
        position += field.size;
      }
      position += definition.developerSize;
      if (definition.global === FILE_ID && values.get(1) === GARMIN) {
        const product = values.get(2);
        device = `Garmin ${product === undefined ? 'chronograph' : (PRODUCTS[product] ?? `product ${product}`)}`;
      } else if (definition.global === SHOT_SESSION) {
        const tenthsOfGrain = values.get(5);
        if (tenthsOfGrain !== undefined && tenthsOfGrain > 0) bulletMass = (tenthsOfGrain / 10) * GRAIN;
      } else if (definition.global === SHOT_DATA) {
        const speed = values.get(0);
        if (speed === undefined || speed === 0) continue;
        if (shots.length >= MAXIMUM_SHOTS) return undefined;
        const seconds = values.get(253);
        shots.push({
          number: values.get(1) ?? shots.length + 1,
          velocity: speed / 1000,
          ...(seconds === undefined ? {} : { time: new Date((seconds + SECONDS_FROM_UNIX_TO_FIT_EPOCH) * 1000) }),
        });
      }
    }
  } catch (error) {
    // A record running past the end of the file: a truncated or damaged file.
    if (error instanceof RangeError) return undefined;
    throw error;
  }
  if (shots.length === 0) return undefined;
  return bulletMass === undefined ? { device, shots } : { device, shots, bulletMass };
}

/** Reads a definition record at `position`; returns the position after it. */
function readDefinition(view: DataView, position: number, localType: number, hasDeveloperFields: boolean, definitions: Map<number, MessageDefinition>): number {
  const littleEndian = view.getUint8(position + 1) === 0;
  const global = view.getUint16(position + 2, littleEndian);
  const fieldCount = view.getUint8(position + 4);
  let next = position + 5;
  const fields: FieldDefinition[] = [];
  for (let index = 0; index < fieldCount; index++) {
    fields.push({ number: view.getUint8(next), size: view.getUint8(next + 1) });
    next += 3;
  }
  let developerSize = 0;
  if (hasDeveloperFields) {
    const developerCount = view.getUint8(next++);
    for (let index = 0; index < developerCount; index++) {
      developerSize += view.getUint8(next + 1);
      next += 3;
    }
  }
  definitions.set(localType, { global, littleEndian, fields, developerSize });
  return next;
}

/**
 * An unsigned integer field of 1, 2 or 4 bytes; undefined for other sizes (strings, arrays), which no
 * field read here has, and for FIT's "invalid" value, all bits set.
 */
function readUnsigned(view: DataView, position: number, size: number, littleEndian: boolean): number | undefined {
  if (size === 1) return check(view.getUint8(position), 0xff);
  if (size === 2) return check(view.getUint16(position, littleEndian), 0xffff);
  if (size === 4) return check(view.getUint32(position, littleEndian), 0xffffffff);
  if (position + size > view.byteLength) throw new RangeError('field past the end');
  return undefined;
}

function check(value: number, invalid: number): number | undefined {
  return value === invalid ? undefined : value;
}

/** Where a session's shots came from, as the load keeps it. */
export function chronographSource(session: GarminSession, file: string): ChronographSource {
  return { device: session.device, file, ...(session.bulletMass === undefined ? {} : { bulletMass: session.bulletMass }) };
}

/**
 * The session as a chronograph table, so that it goes through the same confirmation as a CSV export:
 * one velocity column, its unit stated (the file holds m/s), with each shot's time and the device.
 */
export function garminSessionAsChronograph(session: GarminSession, file: string): ChronographCsv {
  return {
    columns: [{ header: 'Speed (m/s)', values: session.shots.map((shot) => shot.velocity) }],
    suggestedColumn: 0,
    statedUnit: 'm/s',
    exact: true,
    times: session.shots.map((shot) => shot.time?.toISOString()),
    source: chronographSource(session, file),
  };
}
