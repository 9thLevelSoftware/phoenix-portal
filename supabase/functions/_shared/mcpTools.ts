/**
 * The six read-only Claude connector tools (issue #1558, phase 2). Each tool
 * passes `ctx.guard()` first (access setting, Flame plan, rate limit), then
 * reads through `ctx.read`, which is a READ ONLY transaction as the user.
 *
 * Read-only: no tool writes, and none uses a service-role client for data.
 * Not exposed (architecture 2.3, spec packet 2): raw force curves,
 * rep_telemetry, VBT assessments, phase statistics, exercise signatures,
 * imported activities, email, billing and other users' content.
 */

import { type McpServer } from 'npm:@modelcontextprotocol/server@2.6.0';
import { z } from 'npm:zod@4.3.6';
import {
  type ConnectorGrantScope,
  listCustomExercises,
  listPersonalRecords,
  listProfiles,
  listRoutines,
  listWorkouts,
  loadExercises,
  loadReps,
  loadRepCounts,
  loadRoutineExercises,
  loadSessions,
  loadSets,
} from './mcpQueries.ts';
import type { SqlTx } from './mcpReadTransaction.ts';
import {
  assemblePage,
  decodeCursor,
  encodeCursor,
  MAX_WORKOUT_IDS,
  packPage,
  workoutHeader,
  workoutRequestKey,
} from './mcpUnits.ts';
import { buildWorkoutAtoms } from './mcpWorkoutPages.ts';
import { workoutModeLabel } from './workoutModes.ts';

export interface ToolContext {
  scope: ConnectorGrantScope;
  /** Returns a message when the call must be refused (access, plan, rate). */
  guard(tool: string): Promise<string | null>;
  /** One READ ONLY transaction as the grant's user. */
  read<T>(work: (tx: SqlTx) => Promise<T>): Promise<T>;
  log(tool: string, outcome: string, rows: number): void;
}

const READ_ONLY = { readOnlyHint: true } as const;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const profileNote = (scope: ConnectorGrantScope): string | null =>
  scope.local_profile_id === 'default'
    ? 'This connection covers the default profile and includes workouts and routines not linked to a profile, such as those from a deleted profile.'
    : null;

function ok(value: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(value) }] };
}

function fail(message: string) {
  return { isError: true, content: [{ type: 'text' as const, text: message }] };
}

/** Keyset cursor for list_workouts: base64url of {at, id}. Malformed cursors are refused. */
function encodeKeyset(at: string, id: string): string {
  return btoa(JSON.stringify({ at, id })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeKeyset(cursor: string): { at: string; id: string } | null {
  if (!/^[A-Za-z0-9_-]{1,512}$/.test(cursor)) return null;
  try {
    const base64 = cursor.replace(/-/g, '+').replace(/_/g, '/');
    const parsed = JSON.parse(atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4))) as {
      at?: unknown;
      id?: unknown;
    };
    if (typeof parsed.at !== 'string' || parsed.at.length > 64) return null;
    if (typeof parsed.id !== 'string' || !UUID.test(parsed.id)) return null;
    return { at: parsed.at, id: parsed.id };
  } catch {
    return null;
  }
}

export function registerConnectorTools(server: McpServer, ctx: ToolContext): void {
  server.registerTool(
    'list_profiles',
    {
      description: 'List the Phoenix training profiles this connection can read.',
      annotations: READ_ONLY,
      inputSchema: z.object({}),
    },
    async () => {
      const refusal = await ctx.guard('list_profiles');
      if (refusal) return fail(refusal);
      const rows = await ctx.read((tx) => listProfiles(tx, ctx.scope));
      ctx.log('list_profiles', 'ok', rows.length);
      return ok({
        profiles: rows.map((row) => ({ id: row.id, name: row.name, created_at: row.created_at })),
        note: profileNote(ctx.scope),
      });
    },
  );

  server.registerTool(
    'list_workouts',
    {
      description:
        'List workouts, newest first. Filter by date (UTC, YYYY-MM-DD), profile or exercise name. Page with next_cursor.',
      annotations: READ_ONLY,
      inputSchema: z.object({
        from: z.string().regex(DATE).optional(),
        to: z.string().regex(DATE).optional(),
        profile_id: z.string().min(1).max(100).optional(),
        exercise_name: z.string().min(1).max(100).optional(),
        limit: z.number().int().min(1).max(50).default(20),
        cursor: z.string().max(512).optional(),
      }),
    },
    async (args) => {
      const refusal = await ctx.guard('list_workouts');
      if (refusal) return fail(refusal);
      if (args.from && args.to && args.from > args.to) return fail('from must not be after to.');
      const keyset = args.cursor ? decodeKeyset(args.cursor) : null;
      if (args.cursor && !keyset) return fail('The cursor is not valid. Start again without a cursor.');

      const rows = await ctx.read((tx) =>
        listWorkouts(tx, ctx.scope, {
          fromDate: args.from ?? null,
          toDate: args.to ?? null,
          profileId: args.profile_id ?? null,
          exerciseName: args.exercise_name ?? null,
          limit: args.limit,
          cursorAt: keyset?.at ?? null,
          cursorId: keyset?.id ?? null,
        }),
      );
      const page = rows.slice(0, args.limit);
      const last = page[page.length - 1];
      ctx.log('list_workouts', 'ok', page.length);
      return ok({
        workouts: page.map(workoutHeader),
        next_cursor: rows.length > args.limit && last ? encodeKeyset(last.started_at, last.id) : null,
      });
    },
  );

  server.registerTool(
    'get_workouts',
    {
      description:
        'Full detail for up to 10 workouts: exercises, sets (reps, target reps, weight per cable, mode, RPE, notes). Set include_rep_detail for per-rep force, balance, power, time under tension, velocity and range. Long results are paged with next_cursor.',
      annotations: READ_ONLY,
      inputSchema: z.object({
        workout_ids: z.array(z.string().regex(UUID)).min(1).max(MAX_WORKOUT_IDS),
        include_rep_detail: z.boolean().default(false),
        cursor: z.string().max(4096).optional(),
      }),
    },
    async (args) => {
      const refusal = await ctx.guard('get_workouts');
      if (refusal) return fail(refusal);
      const ids = [...new Set(args.workout_ids.map((id) => id.toLowerCase()))];
      const key = `${workoutRequestKey(ids)}|${args.include_rep_detail ? 'reps' : 'sets'}`;
      const start = args.cursor ? decodeCursor(args.cursor, key) : 0;
      if (start === null) return fail('The cursor does not match this request. Start again without a cursor.');

      const result = await ctx.read(async (tx) => {
        const sessions = await loadSessions(tx, ctx.scope, ids);
        const sessionIds = sessions.map((row) => row.id);
        const exercises = sessionIds.length ? await loadExercises(tx, ctx.scope, sessionIds) : [];
        const exerciseIds = exercises.map((row) => row.id);
        const sets = exerciseIds.length ? await loadSets(tx, ctx.scope, exerciseIds) : [];
        const setIds = sets.map((row) => row.id);
        const repCounts = setIds.length ? await loadRepCounts(tx, ctx.scope, setIds) : new Map<string, number>();
        const reps = args.include_rep_detail && setIds.length ? await loadReps(tx, ctx.scope, setIds) : undefined;
        return { sessions, sets, exercises, repCounts, reps };
      });

      const atoms = buildWorkoutAtoms({
        sessions: result.sessions,
        exercises: result.exercises,
        sets: result.sets,
        repCounts: result.repCounts,
        reps: result.reps,
      });
      if (start > atoms.length) return fail('The cursor is past the end of these workouts.');
      const end = packPage(atoms, start);
      const page = assemblePage(atoms, start, end);
      const found = new Set(result.sessions.map((row) => row.id));
      ctx.log('get_workouts', 'ok', result.sessions.length);
      return ok({
        workouts: page.workouts,
        missing_workout_ids: ids.filter((id) => !found.has(id)),
        next_cursor: end < atoms.length ? encodeCursor(end, key) : null,
      });
    },
  );

  server.registerTool(
    'list_personal_records',
    {
      description: 'Current personal records, excluding deleted ones.',
      annotations: READ_ONLY,
      inputSchema: z.object({ limit: z.number().int().min(1).max(100).default(50) }),
    },
    async (args) => {
      const refusal = await ctx.guard('list_personal_records');
      if (refusal) return fail(refusal);
      const rows = await ctx.read((tx) => listPersonalRecords(tx, ctx.scope, args.limit));
      const page = rows.slice(0, args.limit);
      ctx.log('list_personal_records', 'ok', page.length);
      return ok({
        records: page.map((row) => ({
          id: row.id,
          type: row.record_type,
          exercise_name: row.exercise_name,
          muscle_group: row.muscle_group,
          value: row.value,
          unit: row.unit,
          reps: row.reps,
          weight_per_cable_kg: row.weight_kg,
          achieved_at: row.achieved_at,
          mode: row.workout_mode ? workoutModeLabel(row.workout_mode) : null,
          local_profile_id: row.local_profile_id,
        })),
        truncated: rows.length > args.limit,
      });
    },
  );

  server.registerTool(
    'list_routines',
    {
      description: 'Routines with their exercises and settings (sets, reps, weight per cable, mode, rest).',
      annotations: READ_ONLY,
      inputSchema: z.object({ limit: z.number().int().min(1).max(100).default(50) }),
    },
    async (args) => {
      const refusal = await ctx.guard('list_routines');
      if (refusal) return fail(refusal);
      const routines = await ctx.read(async (tx) => {
        const list = await listRoutines(tx, ctx.scope, args.limit);
        const page = list.slice(0, args.limit);
        const exercises = page.length
          ? await loadRoutineExercises(tx, page.map((row) => row.id))
          : [];
        return { page, exercises, truncated: list.length > args.limit };
      });
      ctx.log('list_routines', 'ok', routines.page.length);
      return ok({
        routines: routines.page.map((routine) => ({
          id: routine.id,
          name: routine.name,
          description: routine.description,
          local_profile_id: routine.local_profile_id,
          times_completed: routine.times_completed,
          last_used_at: routine.last_used_at,
          favorite: routine.is_favorite,
          exercises: routines.exercises
            .filter((row) => row.routine_id === routine.id)
            .map((row) => ({
              name: row.name,
              muscle_group: row.muscle_group,
              order_index: row.order_index,
              mode: workoutModeLabel(row.mode),
              sets: row.sets,
              reps: row.reps,
              weight_per_cable_kg: row.weight,
              rest_seconds: row.rest_seconds,
              bodyweight: row.is_bodyweight,
              drop_set: row.drop_set_enabled,
              superset_id: row.superset_id,
              eccentric_load: row.eccentric_load,
              echo_level: row.echo_level,
            })),
        })),
        truncated: routines.truncated,
      });
    },
  );

  server.registerTool(
    'list_custom_exercises',
    {
      description: 'Custom exercises created by this user (not the shared library).',
      annotations: READ_ONLY,
      inputSchema: z.object({ limit: z.number().int().min(1).max(200).default(100) }),
    },
    async (args) => {
      const refusal = await ctx.guard('list_custom_exercises');
      if (refusal) return fail(refusal);
      const rows = await ctx.read((tx) => listCustomExercises(tx, ctx.scope, args.limit));
      const page = rows.slice(0, args.limit);
      ctx.log('list_custom_exercises', 'ok', page.length);
      return ok({
        exercises: page.map((row) => ({
          id: row.id,
          name: row.name,
          display_name: row.display_name,
          muscle_group: row.muscle_group,
          muscle_groups: row.muscle_groups,
          equipment: row.equipment,
          movement: row.movement,
          sidedness: row.sidedness,
          default_cable_config: row.default_cable_config,
          archived: row.archived,
          created_at: row.created_at,
        })),
        truncated: rows.length > args.limit,
      });
    },
  );
}
