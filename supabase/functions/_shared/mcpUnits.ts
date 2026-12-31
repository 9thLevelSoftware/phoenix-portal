/**
 * Shaping, unit gating and paging for the connector's read tools (issue
 * #1558, phase 2). Pure functions: the SQL lives in mcpQueries.ts and the tool
 * registration in mcpTools.ts, so this file is unit-tested without a database.
 *
 * Rules (spec D9-D11):
 *   - Velocity and range of motion are null unless the row's
 *     `metric_unit_version` is 2 (bug #552: older values can be on the wrong
 *     scale). Force, power, balance and time under tension are not gated.
 *   - Field names carry units. `weight_per_cable_kg` is `sets.weight_kg`,
 *     which is already per cable and is never doubled.
 *   - Pages are cut at PAGE_CHAR_LIMIT characters, between sets when needed.
 *     A workout bigger than a page is split across pages, never dropped.
 */

import { workoutModeLabel } from './workoutModes.ts';

export const PAGE_CHAR_LIMIT = 60_000;
export const MAX_WORKOUT_IDS = 10;
export const UNIT_VERSION_VERIFIED = 2;

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };

/** Keeps a value only when its row is on the verified unit scale. */
export function gatedByUnitVersion(value: number | null, version: number | null): number | null {
  if (value === null || value === undefined) return null;
  return version === UNIT_VERSION_VERIFIED ? value : null;
}

/** A short note saying why gated fields are absent, or null when nothing was hidden. */
export function unitScaleNote(
  hidden: boolean,
  version: number | null,
): string | null {
  if (!hidden) return null;
  return version === null
    ? 'Velocity and range of motion withheld: metric_unit_version was not recorded.'
    : `Velocity and range of motion withheld: metric_unit_version is ${version}, not the verified version ${UNIT_VERSION_VERIFIED}.`;
}

/** Display name: stored name, else the routine name, else "Just Lift" for an untagged standalone session. */
export function workoutDisplayName(row: {
  name: string | null;
  routine_name: string | null;
  routine_session_id: string | null;
}): string {
  const name = row.name?.trim();
  if (name) return name;
  if (row.routine_name?.trim()) return row.routine_name.trim();
  return row.routine_session_id ? 'Unnamed routine workout' : 'Just Lift';
}

/** "routine" when the session came from a routine, otherwise "standalone" (Just Lift, Single Exercise). */
export function workoutKind(row: { routine_name: string | null; routine_session_id: string | null }): 'routine' | 'standalone' {
  return row.routine_name || row.routine_session_id ? 'routine' : 'standalone';
}

export interface SessionRow {
  id: string;
  name: string | null;
  routine_name: string | null;
  routine_session_id: string | null;
  local_profile_id: string | null;
  workout_mode: string | null;
  started_at: string;
  completed_at: string | null;
  duration_seconds: number;
  set_count: number;
  exercise_count: number;
  working_reps: number | null;
  total_volume: number;
  peak_force_n: number | null;
  avg_velocity_mps: number | null;
  velocity_loss_pct: number | null;
  avg_asymmetry_pct: number | null;
  dominant_side: string | null;
  heaviest_lift_kg: number | null;
  metric_unit_version: number | null;
}

export function workoutHeader(row: SessionRow): JsonObject {
  const velocityHidden = row.avg_velocity_mps !== null && row.metric_unit_version !== UNIT_VERSION_VERIFIED;
  const note = unitScaleNote(velocityHidden, row.metric_unit_version);
  return {
    id: row.id,
    name: workoutDisplayName(row),
    kind: workoutKind(row),
    routine_name: row.routine_name,
    mode: row.workout_mode ? workoutModeLabel(row.workout_mode) : null,
    local_profile_id: row.local_profile_id,
    started_at: row.started_at,
    finished_at: row.completed_at,
    // An absent completed_at means the workout was not marked finished. It
    // does not prove the workout ended early (architecture 2.3).
    finished_status: row.completed_at ? 'finished' : 'not marked finished',
    duration_seconds: row.duration_seconds,
    set_count: row.set_count,
    exercise_count: row.exercise_count,
    working_reps: row.working_reps,
    total_volume_per_cable_kg: row.total_volume,
    heaviest_lift_per_cable_kg: row.heaviest_lift_kg,
    peak_force_n: row.peak_force_n,
    // Average across the sets in the session, not a figure for each set.
    velocity_loss_pct_avg_across_sets: row.velocity_loss_pct,
    avg_velocity_mps: gatedByUnitVersion(row.avg_velocity_mps, row.metric_unit_version),
    avg_asymmetry_pct: row.avg_asymmetry_pct,
    dominant_side: row.dominant_side,
    ...(note ? { scale_note: note } : {}),
  };
}

export interface ExerciseRow {
  id: string;
  session_id: string;
  exercise_id: string | null;
  name: string;
  muscle_group: string;
  cable_count: number | null;
  order_index: number;
}

export function exerciseHeader(row: ExerciseRow): JsonObject {
  return {
    id: row.id,
    catalog_exercise_id: row.exercise_id,
    name: row.name,
    muscle_group: row.muscle_group,
    // null means the cable count is unknown, not zero.
    cable_count: row.cable_count,
    order_index: row.order_index,
  };
}

export interface SetRow {
  id: string;
  exercise_id: string;
  set_number: number;
  target_reps: number | null;
  actual_reps: number;
  weight_kg: number;
  rpe: number | null;
  is_pr: boolean;
  notes: string | null;
  workout_mode: string | null;
}

export function setSummary(row: SetRow, repCount: number): JsonObject {
  return {
    id: row.id,
    set_number: row.set_number,
    target_reps: row.target_reps,
    actual_reps: row.actual_reps,
    weight_per_cable_kg: row.weight_kg,
    rpe: row.rpe,
    is_pr: row.is_pr,
    notes: row.notes,
    mode: row.workout_mode ? workoutModeLabel(row.workout_mode) : null,
    reps_recorded: repCount,
  };
}

export interface RepRow {
  set_id: string;
  rep_number: number;
  metric_unit_version: number | null;
  mean_force_n: number | null;
  peak_force_n: number | null;
  left_force_avg: number | null;
  right_force_avg: number | null;
  asymmetry_pct: number | null;
  power_watts: number | null;
  tut_ms: number | null;
  mean_velocity_mps: number | null;
  peak_velocity_mps: number | null;
  rom_mm: number | null;
}

export function repDetail(row: RepRow): JsonObject {
  return {
    rep_number: row.rep_number,
    mean_force_n: row.mean_force_n,
    peak_force_n: row.peak_force_n,
    left_force_avg_n: row.left_force_avg,
    right_force_avg_n: row.right_force_avg,
    asymmetry_pct: row.asymmetry_pct,
    power_watts: row.power_watts,
    time_under_tension_ms: row.tut_ms,
    mean_velocity_mps: gatedByUnitVersion(row.mean_velocity_mps, row.metric_unit_version),
    peak_velocity_mps: gatedByUnitVersion(row.peak_velocity_mps, row.metric_unit_version),
    range_of_motion_mm: gatedByUnitVersion(row.rom_mm, row.metric_unit_version),
    ...(unitScaleNote(
      row.metric_unit_version !== UNIT_VERSION_VERIFIED &&
        (row.mean_velocity_mps !== null || row.peak_velocity_mps !== null || row.rom_mm !== null),
      row.metric_unit_version,
    )
      ? { scale_note: unitScaleNote(true, row.metric_unit_version) }
      : {}),
  };
}

// ---------------------------------------------------------------------------
// Paging
// ---------------------------------------------------------------------------

/**
 * One unit of a workout page. Atoms are the workout header, then each set in
 * order. Each set carries the ordinals and first-in flags that let a page be
 * reassembled into nested JSON, even when the page starts mid-exercise.
 */
export type PageAtom =
  | { kind: 'workout'; wi: number; payload: JsonObject; size: number }
  | {
      kind: 'set';
      wi: number;
      ei: number;
      si: number;
      firstInExercise: boolean;
      exercise: JsonObject;
      workout: JsonObject;
      payload: JsonObject;
      size: number;
    };

export interface PageAssembly {
  workouts: JsonObject[];
}

function atomSize(value: unknown): number {
  return JSON.stringify(value).length + 16;
}

export function buildAtom(
  kind: 'workout',
  wi: number,
  payload: JsonObject,
): PageAtom;
export function buildAtom(
  kind: 'set',
  wi: number,
  payload: JsonObject,
  ctx: {
    ei: number;
    si: number;
    firstInExercise: boolean;
    exercise: JsonObject;
    workout: JsonObject;
  },
): PageAtom;
export function buildAtom(
  kind: 'workout' | 'set',
  wi: number,
  payload: JsonObject,
  ctx?: {
    ei: number;
    si: number;
    firstInExercise: boolean;
    exercise: JsonObject;
    workout: JsonObject;
  },
): PageAtom {
  if (kind === 'workout') {
    return { kind, wi, payload, size: atomSize(payload) };
  }
  if (!ctx) throw new Error('set atom needs context');
  return {
    kind: 'set',
    wi,
    ei: ctx.ei,
    si: ctx.si,
    firstInExercise: ctx.firstInExercise,
    exercise: ctx.exercise,
    workout: ctx.workout,
    payload,
    size: atomSize(payload),
  };
}

/**
 * Find where the page starting at `start` ends (exclusive). It adds atoms
 * until the next would pass the budget. A page always holds at least one atom,
 * so an oversized atom is still returned.
 */
export function packPage(atoms: readonly PageAtom[], start: number, limit = PAGE_CHAR_LIMIT): number {
  // Headers repeated at the start of a continued page are counted in the
  // margin below, so the page stays at or under the limit in practice.
  const budget = Math.floor(limit * 0.9);
  let total = 0;
  let end = start;
  while (end < atoms.length) {
    const size = atoms[end].size;
    if (end > start && total + size > budget) break;
    total += size;
    end += 1;
  }
  return end;
}

/** Reassemble atoms [start, end) into workout objects, each with its exercises and sets. */
export function assemblePage(atoms: readonly PageAtom[], start: number, end: number): PageAssembly {
  const workouts: JsonObject[] = [];
  let currentWorkout: { wi: number; obj: JsonObject; exercises: JsonObject[]; ei: number | null } | null = null;
  let currentExercise: { obj: JsonObject; sets: JsonObject[] } | null = null;
  let lastWi: number | null = null;

  const closeExercise = () => {
    if (currentWorkout && currentExercise) {
      currentWorkout.exercises.push({ ...currentExercise.obj, sets: currentExercise.sets });
    }
    currentExercise = null;
  };
  const closeWorkout = () => {
    closeExercise();
    if (currentWorkout) {
      const entry: JsonObject = { ...currentWorkout.obj, exercises: currentWorkout.exercises as unknown as Json };
      workouts.push(entry);
      lastWi = currentWorkout.wi;
    }
    currentWorkout = null;
  };

  for (let index = start; index < end; index += 1) {
    const atom = atoms[index];
    if (atom.kind === 'workout') {
      closeWorkout();
      currentWorkout = { wi: atom.wi, obj: { ...atom.payload, continued: false }, exercises: [], ei: null };
      continue;
    }
    // A set atom: open its workout and exercise on demand (continued pages).
    if (!currentWorkout || currentWorkout.wi !== atom.wi) {
      closeWorkout();
      currentWorkout = {
        wi: atom.wi,
        // Only reached when the workout header is not in this page.
      obj: { ...atom.workout, continued: true },
        exercises: [],
        ei: null,
      };
    }
    if (!currentExercise || currentWorkout.ei !== atom.ei) {
      closeExercise();
      currentWorkout.ei = atom.ei;
      currentExercise = {
        obj: { ...atom.exercise, continued: !atom.firstInExercise },
        sets: [],
      };
    }
    currentExercise.sets.push(atom.payload);
  }
  closeWorkout();
  // A workout whose sets continue on the next page says so, so the client
  // can join the pages by workout id.
  if (end < atoms.length && workouts.length > 0 && lastWi !== null && atoms[end].wi === lastWi) {
    workouts[workouts.length - 1].continues_on_next_page = true;
  }
  return { workouts };
}

export function encodeCursor(index: number, key: string): string {
  const json = JSON.stringify({ a: index, k: key });
  return btoa(json).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Returns the atom index, or null when the cursor is malformed or belongs to other ids. */
export function decodeCursor(cursor: string, key: string): number | null {
  if (!/^[A-Za-z0-9_-]{1,2048}$/.test(cursor)) return null;
  try {
    const base64 = cursor.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const parsed = JSON.parse(atob(padded)) as { a?: unknown; k?: unknown };
    if (typeof parsed.a !== 'number' || !Number.isInteger(parsed.a) || parsed.a < 0) return null;
    if (parsed.k !== key) return null;
    return parsed.a;
  } catch {
    return null;
  }
}

/** Cursor key for a request: sorted ids, so the order of the request does not matter. */
export function workoutRequestKey(ids: readonly string[]): string {
  return [...ids].sort().join(',');
}
