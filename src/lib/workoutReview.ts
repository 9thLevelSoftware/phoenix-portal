/**
 * Workout review: what changed since the last time this routine was done, and
 * a suggested weight for next time. Pure functions; every load is per cable.
 *
 * A suggestion is made only when the evidence is unambiguous: the exercise uses
 * one fixed weight in the routine and was actually performed at that weight in
 * the same mode. Requiring the performed weight to equal the routine's current
 * weight also means an accepted suggestion is never offered twice.
 */
import { toWireMode } from "../../supabase/functions/_shared/workoutModes.ts";

export interface ReviewSet {
	set_number: number;
	target_reps: number | null;
	actual_reps: number;
	weight_kg: number;
	rpe: number | null;
	workout_mode?: string | null;
}

export interface ReviewExercise {
	name: string;
	exercise_id?: string | null;
	cable_count?: 1 | 2 | null;
	order_index: number;
	sets: ReviewSet[];
}

export interface ReviewRoutineExercise {
	id: string;
	name: string;
	exercise_id?: string | null;
	sets: number;
	reps: number;
	weight: number;
	mode: string;
	duration_seconds?: number | null;
	per_set_weights?: unknown;
	per_set_reps?: unknown;
	is_amrap: boolean;
	is_bodyweight: boolean;
	pr_percentage?: number | null;
	drop_set_enabled: boolean;
}

export type ReviewTrend = "up" | "same" | "down";

export interface WeightSuggestion {
	kind: "increase" | "hold" | "decrease";
	routineExerciseId: string;
	currentKg: number;
	/** Equal to currentKg for "hold". */
	suggestedKg: number;
	reason: string;
}

export interface ExerciseReview {
	key: string;
	name: string;
	cableCount: 1 | 2 | null;
	current: ReviewSet[];
	/** Null when the exercise was not done last time. */
	previous: ReviewSet[] | null;
	/** Null when the two are not comparable. */
	trend: ReviewTrend | null;
	/** The training mode differs from last time, so loads are not comparable. */
	modeChanged: boolean;
	suggestion: WeightSuggestion | null;
}

/** Rated maximum per cable of both trainers. */
export const MAX_WEIGHT_PER_CABLE_KG = 100;
const WEIGHT_TOLERANCE_KG = 0.05;
/** Volume within 1% counts as unchanged. */
const SAME_VOLUME_RATIO = 0.01;
/** Averaging under this share of the target reps is a clear miss. */
const CLEAR_MISS_RATIO = 0.8;
const NEAR_MAX_RPE = 9.5;

const sameWeight = (a: number, b: number) =>
	Math.abs(a - b) <= WEIGHT_TOLERANCE_KG;

const roundToHalf = (kg: number) => Math.round(kg * 2) / 2;

/** About 5% of the load in 0.5 kg steps, from 0.5 to 2.5 kg per cable. */
export function weightStepKg(weightKg: number): number {
	return Math.min(2.5, Math.max(0.5, roundToHalf(weightKg * 0.05)));
}

const keysOf = (e: { name: string; exercise_id?: string | null }) => ({
	id: e.exercise_id || null,
	name: e.name.trim().toLowerCase(),
});

function isSameExercise(
	a: { name: string; exercise_id?: string | null },
	b: { name: string; exercise_id?: string | null },
): boolean {
	const ka = keysOf(a);
	const kb = keysOf(b);
	return ka.id && kb.id ? ka.id === kb.id : ka.name === kb.name;
}

/** The phone sends one exercise row per set, so gather rows of one exercise. */
function groupExercises(exercises: readonly ReviewExercise[]) {
	const groups: Array<{
		name: string;
		exercise_id: string | null;
		cableCount: 1 | 2 | null;
		sets: ReviewSet[];
	}> = [];
	const ordered = [...exercises].sort((a, b) => a.order_index - b.order_index);
	for (const exercise of ordered) {
		const sets = [...exercise.sets].sort((a, b) => a.set_number - b.set_number);
		const group = groups.find((g) => isSameExercise(g, exercise));
		if (group) {
			group.sets.push(...sets);
			if (group.cableCount !== (exercise.cable_count ?? null)) {
				group.cableCount = null;
			}
		} else {
			groups.push({
				name: exercise.name,
				exercise_id: exercise.exercise_id ?? null,
				cableCount: exercise.cable_count ?? null,
				sets,
			});
		}
	}
	return groups;
}

const volumeOf = (sets: readonly ReviewSet[]) =>
	sets.reduce((sum, s) => sum + s.weight_kg * s.actual_reps, 0);

const modesOf = (sets: readonly ReviewSet[]) =>
	new Set(sets.map((s) => toWireMode(s.workout_mode)).filter(Boolean));

function hasSameModes(a: readonly ReviewSet[], b: readonly ReviewSet[]) {
	const ma = modesOf(a);
	const mb = modesOf(b);
	// Unknown on either side (legacy rows): assume comparable.
	if (ma.size === 0 || mb.size === 0) return true;
	return ma.size === mb.size && [...ma].every((mode) => mb.has(mode));
}

function trendOf(
	current: readonly ReviewSet[],
	previous: readonly ReviewSet[],
): ReviewTrend | null {
	// A 0 kg set is bodyweight, or an Echo set with no measured load.
	if ([...current, ...previous].some((s) => s.weight_kg <= 0)) return null;
	const before = volumeOf(previous);
	if (before <= 0) return null;
	const change = (volumeOf(current) - before) / before;
	if (Math.abs(change) <= SAME_VOLUME_RATIO) return "same";
	return change > 0 ? "up" : "down";
}

/** Per-set values arrive as an array, or as the phone's JSON text. */
export function parsePerSetNumbers(value: unknown): number[] | null {
	let parsed = value;
	if (typeof value === "string") {
		try {
			parsed = JSON.parse(value);
		} catch {
			return null;
		}
	}
	if (!Array.isArray(parsed) || parsed.length === 0) return null;
	return parsed.every((n) => typeof n === "number") ? parsed : null;
}

/** True when a per-set column is empty or repeats the exercise's one value. */
function isUniform(perSet: unknown, value: number): boolean {
	if (perSet == null) return true;
	if (Array.isArray(perSet) && perSet.length === 0) return true;
	const numbers = parsePerSetNumbers(perSet);
	return numbers?.every((n) => sameWeight(n, value)) ?? false;
}

function hasFixedWeight(exercise: ReviewRoutineExercise): boolean {
	return (
		exercise.weight > 0 &&
		exercise.reps > 0 &&
		!exercise.is_bodyweight &&
		!exercise.is_amrap &&
		!exercise.drop_set_enabled &&
		exercise.duration_seconds == null &&
		// The phone works these out from a personal record at the start.
		exercise.pr_percentage == null &&
		// Echo sets its own resistance.
		toWireMode(exercise.mode) !== "ECHO" &&
		isUniform(exercise.per_set_weights, exercise.weight) &&
		isUniform(exercise.per_set_reps, exercise.reps)
	);
}

/** Sets done at the routine's weight and mode; lighter warm-ups drop out. */
function workingSets(
	sets: readonly ReviewSet[],
	exercise: ReviewRoutineExercise,
): ReviewSet[] {
	const mode = toWireMode(exercise.mode);
	return sets.filter((s) => {
		const setMode = toWireMode(s.workout_mode);
		return (
			sameWeight(s.weight_kg, exercise.weight) &&
			(setMode == null || setMode === mode)
		);
	});
}

const averageReps = (sets: readonly ReviewSet[]) =>
	sets.reduce((sum, s) => sum + s.actual_reps, 0) / sets.length;

export function suggestWeight(
	exercise: ReviewRoutineExercise,
	current: readonly ReviewSet[],
	previous: readonly ReviewSet[] | null,
): WeightSuggestion | null {
	if (!hasFixedWeight(exercise)) return null;
	const done = workingSets(current, exercise);
	if (done.length === 0) return null;

	const base = {
		routineExerciseId: exercise.id,
		currentKg: exercise.weight,
	};
	const step = weightStepKg(exercise.weight);
	const hitEverySet =
		done.length >= exercise.sets &&
		done.every((s) => s.actual_reps >= exercise.reps);

	if (hitEverySet) {
		if (done.some((s) => s.rpe != null && s.rpe >= NEAR_MAX_RPE)) {
			return {
				...base,
				kind: "hold",
				suggestedKg: exercise.weight,
				reason: "Every set reached its reps, but at close to maximum effort.",
			};
		}
		const next = Math.min(MAX_WEIGHT_PER_CABLE_KG, exercise.weight + step);
		if (sameWeight(next, exercise.weight)) return null;
		return {
			...base,
			kind: "increase",
			suggestedKg: next,
			reason: `Every set reached ${exercise.reps} reps.`,
		};
	}

	const clearMiss = exercise.reps * CLEAR_MISS_RATIO;
	const before = previous ? workingSets(previous, exercise) : [];
	if (
		before.length > 0 &&
		averageReps(done) < clearMiss &&
		averageReps(before) < clearMiss &&
		exercise.weight - step > 0
	) {
		return {
			...base,
			kind: "decrease",
			suggestedKg: exercise.weight - step,
			reason: `Well short of ${exercise.reps} reps at this weight two workouts in a row.`,
		};
	}

	return {
		...base,
		kind: "hold",
		suggestedKg: exercise.weight,
		reason:
			done.length < exercise.sets
				? `${done.length} of ${exercise.sets} sets were done at this weight.`
				: `Not every set reached ${exercise.reps} reps yet.`,
	};
}

export function reviewWorkout({
	current,
	previous,
	routine,
}: {
	current: readonly ReviewExercise[];
	previous: readonly ReviewExercise[] | null;
	/** Null when no suggestion should be made (no match, or an older workout). */
	routine: readonly ReviewRoutineExercise[] | null;
}): ExerciseReview[] {
	const before = groupExercises(previous ?? []);
	return groupExercises(current).map((group) => {
		const last = before.find((g) => isSameExercise(g, group))?.sets ?? null;
		const sameModes = last == null || hasSameModes(group.sets, last);
		const planned = (routine ?? []).filter((r) => isSameExercise(r, group));
		return {
			key: group.exercise_id ?? group.name,
			name: group.name,
			cableCount: group.cableCount,
			current: group.sets,
			previous: last,
			trend: last && sameModes ? trendOf(group.sets, last) : null,
			modeChanged: !sameModes,
			// The same exercise twice in a routine cannot be told apart here.
			suggestion:
				planned.length === 1
					? suggestWeight(planned[0], group.sets, last)
					: null,
		};
	});
}

/** "8, 8, 6 reps at 40" pieces: consecutive sets that share a weight. */
export function groupSetsByWeight(
	sets: readonly ReviewSet[],
): Array<{ weightKg: number; reps: number[] }> {
	const runs: Array<{ weightKg: number; reps: number[] }> = [];
	for (const set of sets) {
		const run = runs[runs.length - 1];
		if (run && sameWeight(run.weightKg, set.weight_kg)) {
			run.reps.push(set.actual_reps);
		} else {
			runs.push({ weightKg: set.weight_kg, reps: [set.actual_reps] });
		}
	}
	return runs;
}
