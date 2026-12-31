/**
 * SQL for the connector's read tools (issue #1558, phase 2).
 *
 * Every query runs inside `readAsGrant` (mcpReadTransaction.ts): a READ ONLY
 * transaction, role `authenticated`, RLS in force. Each query also filters by
 * the grant's user id and profile, so a grant cannot read another user's rows
 * or rows outside its profile even if RLS were ever loosened.
 *
 * Profile rule (spec D6): a grant with a profile id sees that profile's rows.
 * A grant for `default` also sees rows with no profile (routines built without
 * a profile, and workouts whose profile was deleted). A null grant sees all.
 *
 * Ids: the workout and set joins compare `::text` so they hold whether the
 * column is uuid or text. Ordering and cursors use the same text form.
 */

import type { SqlTx } from './mcpReadTransaction.ts';
import type { ExerciseRow, RepRow, SessionRow, SetRow } from './mcpUnits.ts';

export interface ConnectorGrantScope {
  user_id: string;
  local_profile_id: string | null;
}

export async function listProfiles(tx: SqlTx, scope: ConnectorGrantScope) {
  return await tx<{ id: string; name: string; color_index: number; created_at: string }[]>`
    select lp.id, lp.name, lp.color_index, lp.created_at::text as created_at
      from public.local_profiles lp
     where lp.user_id = ${scope.user_id}::uuid
       and (${scope.local_profile_id}::text is null or lp.id = ${scope.local_profile_id}::text)
     order by lp.created_at, lp.id`;
}

export interface WorkoutListArgs {
  fromDate: string | null;
  toDate: string | null;
  profileId: string | null;
  exerciseName: string | null;
  limit: number;
  cursorAt: string | null;
  cursorId: string | null;
}

/**
 * Newest first. Keyset on (started_at, id): the cursor carries started_at as
 * text, so the driver's millisecond rounding cannot skip a workout that shares
 * a millisecond with the last row of a page (spec D9).
 */
export async function listWorkouts(
  tx: SqlTx,
  scope: ConnectorGrantScope,
  args: WorkoutListArgs,
): Promise<SessionRow[]> {
  const rows = await tx<SessionRow[]>`
    select ws.id::text as id, ws.name, ws.routine_name, ws.routine_session_id::text as routine_session_id,
  ws.local_profile_id, ws.workout_mode, ws.started_at::text as started_at,
  ws.completed_at::text as completed_at, ws.duration_seconds, ws.set_count, ws.exercise_count,
  ws.working_reps, ws.total_volume, ws.peak_force_n, ws.avg_velocity_mps, ws.velocity_loss_pct,
  ws.avg_asymmetry_pct, ws.dominant_side, ws.heaviest_lift_kg, ws.metric_unit_version
      from public.workout_sessions ws
     where ws.user_id = ${scope.user_id}::uuid
       and (${scope.local_profile_id}::text is null
            or ws.local_profile_id = ${scope.local_profile_id}::text
            or (${scope.local_profile_id}::text = 'default' and ws.local_profile_id is null))
       and (${args.profileId}::text is null
            or ws.local_profile_id = ${args.profileId}::text
            or (${args.profileId}::text = 'default' and ws.local_profile_id is null))
       and (${args.fromDate}::date is null or ws.started_at >= ${args.fromDate}::date)
       and (${args.toDate}::date is null or ws.started_at < (${args.toDate}::date + 1))
       and (${args.exerciseName}::text is null
            or exists (
              select 1 from public.exercises e
               where e.session_id::text = ws.id::text
                 and e.user_id = ${scope.user_id}::uuid
                 and position(lower(${args.exerciseName}::text) in lower(e.name)) > 0))
       and (${args.cursorAt}::text is null
            or (ws.started_at, ws.id::text) < (${args.cursorAt}::text::timestamptz, ${args.cursorId}::text))
     order by ws.started_at desc, ws.id::text desc
     limit ${args.limit + 1}`;
  return rows;
}

/** Workouts in the request, newest first. Ids the grant cannot read are simply absent. */
export async function loadSessions(
  tx: SqlTx,
  scope: ConnectorGrantScope,
  ids: readonly string[],
): Promise<SessionRow[]> {
  return await tx<SessionRow[]>`
    select ws.id::text as id, ws.name, ws.routine_name, ws.routine_session_id::text as routine_session_id,
  ws.local_profile_id, ws.workout_mode, ws.started_at::text as started_at,
  ws.completed_at::text as completed_at, ws.duration_seconds, ws.set_count, ws.exercise_count,
  ws.working_reps, ws.total_volume, ws.peak_force_n, ws.avg_velocity_mps, ws.velocity_loss_pct,
  ws.avg_asymmetry_pct, ws.dominant_side, ws.heaviest_lift_kg, ws.metric_unit_version
      from public.workout_sessions ws
     where ws.user_id = ${scope.user_id}::uuid
       and ws.id::text = any(${ids}::text[])
       and (${scope.local_profile_id}::text is null
            or ws.local_profile_id = ${scope.local_profile_id}::text
            or (${scope.local_profile_id}::text = 'default' and ws.local_profile_id is null))
     order by ws.started_at desc, ws.id::text desc`;
}

export async function loadExercises(
  tx: SqlTx,
  scope: ConnectorGrantScope,
  sessionIds: readonly string[],
): Promise<ExerciseRow[]> {
  return await tx<ExerciseRow[]>`
    select e.id::text as id, e.session_id::text as session_id, e.exercise_id::text as exercise_id,
           e.name, e.muscle_group, e.cable_count, e.order_index
      from public.exercises e
     where e.user_id = ${scope.user_id}::uuid
       and e.session_id::text = any(${sessionIds}::text[])
     order by e.session_id::text, e.order_index, e.id::text`;
}

export async function loadSets(
  tx: SqlTx,
  scope: ConnectorGrantScope,
  exerciseIds: readonly string[],
): Promise<SetRow[]> {
  return await tx<SetRow[]>`
    select s.id::text as id, s.exercise_id::text as exercise_id, s.set_number, s.target_reps,
           s.actual_reps, s.weight_kg, s.rpe, s.is_pr, s.notes, s.workout_mode
      from public.sets s
     where s.user_id = ${scope.user_id}::uuid
       and s.exercise_id::text = any(${exerciseIds}::text[])
     order by s.exercise_id::text, s.set_number, s.id::text`;
}

export async function loadRepCounts(
  tx: SqlTx,
  scope: ConnectorGrantScope,
  setIds: readonly string[],
): Promise<Map<string, number>> {
  const rows = await tx<{ set_id: string; n: number }[]>`
    select r.set_id::text as set_id, count(*)::int as n
      from public.rep_summaries r
     where r.user_id = ${scope.user_id}::uuid
       and r.set_id::text = any(${setIds}::text[])
     group by r.set_id::text`;
  return new Map(rows.map((row) => [row.set_id, row.n]));
}

/** Only read when the caller asked for rep detail. */
export async function loadReps(
  tx: SqlTx,
  scope: ConnectorGrantScope,
  setIds: readonly string[],
): Promise<RepRow[]> {
  return await tx<RepRow[]>`
    select r.set_id::text as set_id, r.rep_number, r.metric_unit_version, r.mean_force_n,
           r.peak_force_n, r.left_force_avg, r.right_force_avg, r.asymmetry_pct, r.power_watts,
           r.tut_ms, r.mean_velocity_mps, r.peak_velocity_mps, r.rom_mm
      from public.rep_summaries r
     where r.user_id = ${scope.user_id}::uuid
       and r.set_id::text = any(${setIds}::text[])
     order by r.set_id::text, r.rep_number`;
}

export interface RecordRow {
  id: string;
  record_type: string;
  exercise_name: string;
  muscle_group: string;
  value: number;
  unit: string;
  reps: number | null;
  weight_kg: number | null;
  achieved_at: string;
  workout_mode: string | null;
  local_profile_id: string | null;
}

export async function listPersonalRecords(
  tx: SqlTx,
  scope: ConnectorGrantScope,
  limit: number,
): Promise<RecordRow[]> {
  return await tx<RecordRow[]>`
    select pr.id::text as id, pr.record_type, pr.exercise_name, pr.muscle_group, pr.value, pr.unit,
           pr.reps, pr.weight_kg, pr.achieved_at::text as achieved_at, pr.workout_mode,
           pr.local_profile_id
      from public.personal_records pr
     where pr.user_id = ${scope.user_id}::uuid
       and pr.deleted_at is null
       and (${scope.local_profile_id}::text is null
            or pr.local_profile_id = ${scope.local_profile_id}::text
            or (${scope.local_profile_id}::text = 'default' and pr.local_profile_id is null))
     order by pr.achieved_at desc, pr.id::text desc
     limit ${limit + 1}`;
}

export interface RoutineRow {
  id: string;
  name: string;
  description: string | null;
  local_profile_id: string | null;
  exercise_count: number;
  times_completed: number;
  last_used_at: string | null;
  is_favorite: boolean;
}

export async function listRoutines(
  tx: SqlTx,
  scope: ConnectorGrantScope,
  limit: number,
): Promise<RoutineRow[]> {
  return await tx<RoutineRow[]>`
    select r.id::text as id, r.name, r.description, r.local_profile_id, r.exercise_count,
           r.times_completed, r.last_used_at::text as last_used_at, r.is_favorite
      from public.routines r
     where r.user_id = ${scope.user_id}::uuid
       and (${scope.local_profile_id}::text is null
            or r.local_profile_id = ${scope.local_profile_id}::text
            or (${scope.local_profile_id}::text = 'default' and r.local_profile_id is null))
     order by r.name, r.id::text
     limit ${limit + 1}`;
}

export interface RoutineExerciseRow {
  id: string;
  routine_id: string;
  order_index: number;
  name: string;
  muscle_group: string;
  mode: string;
  sets: number;
  reps: number;
  weight: number;
  rest_seconds: number;
  is_bodyweight: boolean;
  drop_set_enabled: boolean;
  superset_id: string | null;
  eccentric_load: string | null;
  echo_level: string | null;
}

/** RLS checks each row's routine; the routine id list is already scoped to the user. */
export async function loadRoutineExercises(
  tx: SqlTx,
  routineIds: readonly string[],
): Promise<RoutineExerciseRow[]> {
  return await tx<RoutineExerciseRow[]>`
    select re.id::text as id, re.routine_id::text as routine_id, re.order_index, re.name,
           re.muscle_group, re.mode, re.sets, re.reps, re.weight, re.rest_seconds,
           re.is_bodyweight, re.drop_set_enabled, re.superset_id::text as superset_id,
           re.eccentric_load, re.echo_level
      from public.routine_exercises re
     where re.routine_id::text = any(${routineIds}::text[])
     order by re.routine_id::text, re.order_index, re.id::text`;
}

export interface CustomExerciseRow {
  id: string;
  name: string;
  display_name: string;
  muscle_group: string;
  muscle_groups: string[];
  equipment: string[];
  movement: string | null;
  sidedness: string | null;
  default_cable_config: string;
  archived: boolean;
  created_at: string;
}

/** `is_custom` AND the user's id: RLS alone also returns the shared library (architecture 5). */
export async function listCustomExercises(
  tx: SqlTx,
  scope: ConnectorGrantScope,
  limit: number,
): Promise<CustomExerciseRow[]> {
  return await tx<CustomExerciseRow[]>`
    select ec.id::text as id, ec.name, ec.display_name, ec.muscle_group, ec.muscle_groups,
           ec.equipment, ec.movement, ec.sidedness, ec.default_cable_config, ec.archived,
           ec.created_at::text as created_at
      from public.exercise_catalog ec
     where ec.is_custom = true
       and ec.user_id = ${scope.user_id}::uuid
     order by ec.name, ec.id::text
     limit ${limit + 1}`;
}
