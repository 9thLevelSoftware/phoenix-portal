/**
 * Training patterns for the Analytics overview: push/pull/legs balance,
 * exercises that dropped out, time of day, and training-mode mix. Pure
 * functions; every load is per cable and every day is a local calendar day.
 */
import {
	toWireMode,
	workoutModeLabel,
} from "../../supabase/functions/_shared/workoutModes.ts";
import { estimateOneRepMax } from "./biomechanics";
import { getExerciseProfile } from "./exercise-muscles";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Rows the panel asks for; the lookback for neglected exercises and time of day. */
export const PATTERN_LOOKBACK_DAYS = 90;
/** Balance and training modes describe the recent block only. */
export const PATTERN_RECENT_DAYS = 28;
export const NEGLECTED_AFTER_DAYS = 14;
const NEGLECTED_LIMIT = 5;

const LOW_SHARE = 0.25;
const HIGH_SHARE = 0.45;

const MIN_EXERCISE_BASELINE = 3;
const MIN_WINDOW_DAYS = 3;
/** Differences below 2% are noise, not a best time of day. */
const MIN_WINDOW_LEAD = 0.02;

export interface PatternRow {
	name: string;
	muscle_group: string | null;
	sets: ReadonlyArray<{
		actual_reps: number;
		weight_kg: number;
		workout_mode?: string | null;
	}> | null;
	workout_sessions: { started_at: string } | null;
}

export type Movement = "push" | "pull" | "legs";

export interface MovementBalance {
	counts: Record<Movement, number>;
	/** Whole percentages that add up to 100. */
	percents: Record<Movement, number>;
	advice: string[];
}

export interface NeglectedExercise {
	name: string;
	daysSince: number;
}

export type TimeWindow = "early" | "morning" | "midday" | "evening" | "night";

export const TIME_WINDOW_LABELS: Record<TimeWindow, string> = {
	early: "Early morning (5–7am)",
	morning: "Morning (7–10am)",
	midday: "Midday (10am–3pm)",
	evening: "Evening (3–8pm)",
	night: "Night (8pm–5am)",
};

export interface TimeOfDayPattern {
	windows: Array<{
		window: TimeWindow;
		/** Days trained in this window. */
		days: number;
		/** Strength against the same lifts' own average; null without enough data. */
		strengthDelta: number | null;
	}>;
	/** Null when no window is clearly ahead. */
	best: TimeWindow | null;
}

export interface ModeShare {
	mode: string;
	label: string;
	sets: number;
	percent: number;
}

export interface TrainingPatterns {
	balance: MovementBalance | null;
	neglected: NeglectedExercise[];
	timeOfDay: TimeOfDayPattern;
	modes: ModeShare[];
}

const isNamed = (name: string) => {
	const key = name.trim().toLowerCase();
	return key !== "" && key !== "unknown exercise";
};

const completedSets = (row: PatternRow) =>
	(row.sets ?? []).filter((set) => set.actual_reps > 0);

// Checked in order. "Arms" and "Shoulders" are too coarse to tell a curl from
// a tricep extension, so the exercise name decides first.
const NAME_RULES: ReadonlyArray<[RegExp, Movement | null]> = [
	[/\b(leg|hamstring|glute|calf|hip|thigh)\b/, "legs"],
	[/squat|lunge|deadlift|\brdl\b|good morning|pull through|step.?up/, "legs"],
	[/crunch|plank|sit.?up|rotation|side bend|\bcore\b|woodchop/, null],
	[/rear delt|reverse fly|face pull|shrug|pull.?over/, "pull"],
	[/tricep|skull|push.?down|\bdips?\b/, "push"],
	[/\brows?\b|pull.?ups?|pull.?downs?|chin.?ups?|\bcurls?\b/, "pull"],
	[/press|push.?ups?|fly|raise|pec|crossover/, "push"],
];

/** Null for core work and anything that cannot be placed. */
export function classifyMovement(
	name: string,
	muscleGroup: string | null,
): Movement | null {
	const key = name.trim().toLowerCase();
	// Trains the shoulders, although "row" would read as a pull below.
	if (/upright row/.test(key)) return "push";
	for (const [pattern, movement] of NAME_RULES) {
		if (pattern.test(key)) return movement;
	}
	switch (
		isNamed(name)
			? getExerciseProfile(name, muscleGroup ?? undefined).primary.group
			: null
	) {
		case "Legs":
			return "legs";
		case "Back":
			return "pull";
		case "Chest":
		case "Shoulders":
			return "push";
		default:
			return null;
	}
}

const MOVEMENTS: Movement[] = ["push", "pull", "legs"];

const EXAMPLES: Record<Movement, string> = {
	push: "chest, shoulders and triceps",
	pull: "back, rear delts and biceps",
	legs: "squats, lunges and deadlifts",
};

/** Largest remainder, so the shown shares always add up to 100. */
function wholePercents(counts: number[]): number[] {
	const total = counts.reduce((sum, count) => sum + count, 0);
	if (total === 0) return counts.map(() => 0);
	const exact = counts.map((count) => (count / total) * 100);
	const result = exact.map(Math.floor);
	const order = exact
		.map((value, index) => ({ index, rest: value - Math.floor(value) }))
		.sort((a, b) => b.rest - a.rest || a.index - b.index);
	let left = 100 - result.reduce((sum, value) => sum + value, 0);
	for (const { index } of order) {
		if (left <= 0) break;
		result[index] += 1;
		left -= 1;
	}
	return result;
}

/**
 * Counted in sets, not volume: leg lifts move far more weight per rep, so a
 * volume share would call almost every balanced week leg-heavy.
 */
function buildBalance(rows: readonly PatternRow[]): MovementBalance | null {
	const counts: Record<Movement, number> = { push: 0, pull: 0, legs: 0 };
	for (const row of rows) {
		const movement = classifyMovement(row.name, row.muscle_group);
		if (movement) counts[movement] += completedSets(row).length;
	}
	const total = counts.push + counts.pull + counts.legs;
	if (total === 0) return null;
	const [push, pull, legs] = wholePercents(MOVEMENTS.map((m) => counts[m]));

	const low = MOVEMENTS.filter((m) => counts[m] / total < LOW_SHARE);
	const high = MOVEMENTS.filter((m) => counts[m] / total > HIGH_SHARE);
	const advice = low.map(
		(m) => `Add ${m === "legs" ? "leg" : m} sets: ${EXAMPLES[m]}.`,
	);
	if (advice.length === 0) {
		advice.push(
			...high.map(
				(m) =>
					`${m === "legs" ? "Leg" : m === "push" ? "Push" : "Pull"} work takes up most of your sets.`,
			),
		);
	}
	return { counts, percents: { push, pull, legs }, advice };
}

const localDay = (date: Date) =>
	`${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;

function buildNeglected(
	rows: readonly PatternRow[],
	now: Date,
): NeglectedExercise[] {
	const byName = new Map<
		string,
		{ name: string; last: number; days: Set<string> }
	>();
	for (const row of rows) {
		const startedAt = row.workout_sessions?.started_at;
		if (!startedAt || !isNamed(row.name) || completedSets(row).length === 0) {
			continue;
		}
		const date = new Date(startedAt);
		const key = row.name.trim().toLowerCase();
		const entry = byName.get(key) ?? {
			name: row.name.trim(),
			last: 0,
			days: new Set<string>(),
		};
		entry.last = Math.max(entry.last, date.getTime());
		entry.days.add(localDay(date));
		byName.set(key, entry);
	}
	return (
		[...byName.values()]
			// Something tried once was never part of the routine.
			.filter((entry) => entry.days.size >= 2)
			.map((entry) => ({
				name: entry.name,
				daysSince: Math.floor((now.getTime() - entry.last) / DAY_MS),
			}))
			.filter((entry) => entry.daysSince >= NEGLECTED_AFTER_DAYS)
			.sort((a, b) => a.daysSince - b.daysSince || a.name.localeCompare(b.name))
			.slice(0, NEGLECTED_LIMIT)
	);
}

function timeWindow(date: Date): TimeWindow {
	const hour = date.getHours();
	if (hour >= 5 && hour < 7) return "early";
	if (hour >= 7 && hour < 10) return "morning";
	if (hour >= 10 && hour < 15) return "midday";
	if (hour >= 15 && hour < 20) return "evening";
	return "night";
}

const mean = (values: readonly number[]) =>
	values.reduce((sum, value) => sum + value, 0) / values.length;

/**
 * Compares each lift only with itself in the same mode. Averaging raw loads
 * would just report when the user does legs. Echo sets are left out: their
 * load is set by the machine, not chosen.
 */
function buildTimeOfDay(rows: readonly PatternRow[]): TimeOfDayPattern {
	const days = new Map<TimeWindow, Set<string>>();
	const lifts = new Map<
		string,
		Map<string, { window: TimeWindow; day: string; best: number }>
	>();
	for (const row of rows) {
		const startedAt = row.workout_sessions?.started_at;
		const sets = completedSets(row);
		if (!startedAt || sets.length === 0) continue;
		const date = new Date(startedAt);
		const window = timeWindow(date);
		const day = localDay(date);
		const windowDays = days.get(window) ?? new Set<string>();
		windowDays.add(day);
		days.set(window, windowDays);
		if (!isNamed(row.name)) continue;
		for (const set of sets) {
			const mode = toWireMode(set.workout_mode) ?? "";
			const estimate = estimateOneRepMax(set.weight_kg, set.actual_reps);
			if (mode === "ECHO" || estimate <= 0) continue;
			const key = `${row.name.trim().toLowerCase()}|${mode}`;
			const outings = lifts.get(key) ?? new Map();
			const outing = outings.get(`${day}|${window}`);
			if (!outing || estimate > outing.best) {
				outings.set(`${day}|${window}`, { window, day, best: estimate });
			}
			lifts.set(key, outings);
		}
	}

	const relative = new Map<
		TimeWindow,
		{ values: number[]; days: Set<string> }
	>();
	for (const outings of lifts.values()) {
		if (outings.size < MIN_EXERCISE_BASELINE) continue;
		const baseline = mean([...outings.values()].map((o) => o.best));
		for (const { window, day, best } of outings.values()) {
			const entry = relative.get(window) ?? {
				values: [],
				days: new Set<string>(),
			};
			entry.values.push(best / baseline - 1);
			entry.days.add(day);
			relative.set(window, entry);
		}
	}

	const windows = (Object.keys(TIME_WINDOW_LABELS) as TimeWindow[])
		.filter((window) => days.has(window))
		.map((window) => {
			const entry = relative.get(window);
			return {
				window,
				days: days.get(window)?.size ?? 0,
				strengthDelta:
					entry && entry.days.size >= MIN_WINDOW_DAYS
						? mean(entry.values)
						: null,
			};
		});
	const ranked = windows
		.flatMap((w) =>
			w.strengthDelta === null
				? []
				: [{ window: w.window, delta: w.strengthDelta }],
		)
		.sort((a, b) => b.delta - a.delta);
	const best =
		ranked.length >= 2 && ranked[0].delta - ranked[1].delta >= MIN_WINDOW_LEAD
			? ranked[0].window
			: null;
	return { windows, best };
}

function buildModes(rows: readonly PatternRow[]): ModeShare[] {
	const counts = new Map<string, number>();
	for (const row of rows) {
		for (const set of completedSets(row)) {
			const mode = toWireMode(set.workout_mode);
			// Older syncs recorded no mode; guessing one would skew the split.
			if (mode) counts.set(mode, (counts.get(mode) ?? 0) + 1);
		}
	}
	const entries = [...counts].sort((a, b) => b[1] - a[1]);
	const percents = wholePercents(entries.map(([, sets]) => sets));
	return entries.map(([mode, sets], index) => ({
		mode,
		label: workoutModeLabel(mode),
		sets,
		percent: percents[index],
	}));
}

export function buildTrainingPatterns(
	rows: readonly PatternRow[],
	now: Date = new Date(),
): TrainingPatterns {
	const recentCutoff = now.getTime() - PATTERN_RECENT_DAYS * DAY_MS;
	const recent = rows.filter(
		(row) =>
			row.workout_sessions &&
			new Date(row.workout_sessions.started_at).getTime() >= recentCutoff,
	);
	return {
		balance: buildBalance(recent),
		neglected: buildNeglected(rows, now),
		timeOfDay: buildTimeOfDay(rows),
		modes: buildModes(recent),
	};
}
