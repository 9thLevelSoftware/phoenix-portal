/**
 * Builds the page atoms for `get_workouts` from flat rows (issue #1558,
 * phase 2). Pure: the rows come from mcpQueries.ts, so this is unit-tested
 * with fixtures, including the split-workout and one-millisecond cases.
 *
 * Input rows are already scoped to the grant's user and profile. Ordering is
 * the caller's contract: sessions newest first, exercises by order_index,
 * sets by set_number, reps by rep_number.
 */

import {
  buildAtom,
  exerciseHeader,
  type ExerciseRow,
  type JsonObject,
  type PageAtom,
  repDetail,
  type RepRow,
  type SessionRow,
  type SetRow,
  setSummary,
  workoutHeader,
} from './mcpUnits.ts';

export interface WorkoutAtomInput {
  sessions: readonly SessionRow[];
  exercises: readonly ExerciseRow[];
  sets: readonly SetRow[];
  /** Rep count per set id, for every set, whether or not reps were requested. */
  repCounts: ReadonlyMap<string, number>;
  /** Per-rep rows. Only passed when the caller asked for rep detail. */
  reps?: readonly RepRow[];
}

export function buildWorkoutAtoms(input: WorkoutAtomInput): PageAtom[] {
  const exercisesBySession = groupBy(input.exercises, (row) => row.session_id);
  const setsByExercise = groupBy(input.sets, (row) => row.exercise_id);
  const repsBySet = input.reps ? groupBy(input.reps, (row) => row.set_id) : null;

  const atoms: PageAtom[] = [];
  input.sessions.forEach((session, wi) => {
    const workout = workoutHeader(session);
    atoms.push(buildAtom('workout', wi, workout));

    const exercises = [...(exercisesBySession.get(session.id) ?? [])].sort(
      (a, b) => a.order_index - b.order_index || a.id.localeCompare(b.id),
    );
    exercises.forEach((exercise, ei) => {
      const exerciseObj: JsonObject = exerciseHeader(exercise);
      const sets = [...(setsByExercise.get(exercise.id) ?? [])].sort(
        (a, b) => a.set_number - b.set_number || a.id.localeCompare(b.id),
      );
      sets.forEach((set, si) => {
        const reps = repsBySet ? (repsBySet.get(set.id) ?? []) : null;
        const payload: JsonObject = {
          ...setSummary(set, input.repCounts.get(set.id) ?? 0),
          ...(reps ? { reps: [...reps].sort((a, b) => a.rep_number - b.rep_number).map(repDetail) } : {}),
        };
        atoms.push(
          buildAtom('set', wi, payload, {
            ei,
            si,
            firstInExercise: si === 0,
            exercise: exerciseObj,
            workout,
          }),
        );
      });
    });
  });
  return atoms;
}

function groupBy<T>(rows: readonly T[], keyOf: (row: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const key = keyOf(row);
    const bucket = map.get(key);
    if (bucket) bucket.push(row);
    else map.set(key, [row]);
  }
  return map;
}
