import { describe, expect, it } from "vitest";
import {
	buildTrainingPatterns,
	classifyMovement,
	type PatternRow,
} from "../trainingPatterns";

const NOW = new Date(2026, 5, 30, 12, 0, 0);

function row(
	name: string,
	daysAgo: number,
	{
		sets = 1,
		weight = 40,
		reps = 8,
		mode = "OLD_SCHOOL" as string | null,
		hour = 12,
		group = "General",
	} = {},
): PatternRow {
	return {
		name,
		muscle_group: group,
		sets: Array.from({ length: sets }, () => ({
			actual_reps: reps,
			weight_kg: weight,
			workout_mode: mode,
		})),
		workout_sessions: {
			started_at: new Date(2026, 5, 30 - daysAgo, hour).toISOString(),
		},
	};
}

describe("classifyMovement", () => {
	it.each([
		["Bicep Curl ", "Arms", "pull"],
		["Overhead Tricep Extension", "Arms", "push"],
		["Close Grip Bench Press", "General", "push"],
		["Crossover Rear Delt Fly ", "BACK", "pull"],
		["Face Pull", "Shoulders", "pull"],
		["Upright Row ", "Shoulders", "push"],
		["Lateral Raise ", "Shoulders", "push"],
		["Pullups", "Back", "pull"],
		["Decline Push Up", "Chest", "push"],
		["Conventional Deadlift ", "Back", "legs"],
		["SL Hamstring Curl", "General", "legs"],
		["Standing Calf Raises", "Legs", "legs"],
		["Glute Kickbacks", "CORE", "legs"],
		["Bicycle Crunch", "General", null],
		["Raf's Core Exercise", "CORE", null],
		["Unknown Exercise", "General", null],
	])("places %s (%s) in %s", (name, group, expected) => {
		expect(classifyMovement(name, group)).toBe(expected);
	});
});

describe("buildTrainingPatterns", () => {
	it("reports nothing for an empty history", () => {
		expect(buildTrainingPatterns([], NOW)).toEqual({
			balance: null,
			neglected: [],
			timeOfDay: { windows: [], best: null },
			modes: [],
		});
	});

	it("shares sets, not volume, and names what is missing", () => {
		const { balance } = buildTrainingPatterns(
			[
				row("Bench Press", 2, { sets: 6 }),
				row("Bent Over Row", 2, { sets: 5 }),
				row("Squat", 2, { sets: 1, weight: 100 }),
				row("Squat", 40, { sets: 20 }), // outside the 28 days
				row("Plank", 2, { sets: 9 }),
			],
			NOW,
		);
		expect(balance?.counts).toEqual({ push: 6, pull: 5, legs: 1 });
		expect(balance?.percents).toEqual({ push: 50, pull: 42, legs: 8 });
		expect(balance?.advice).toEqual([
			"Add leg sets: squats, lunges and deadlifts.",
		]);
	});

	it("keeps rounded shares at 100 and stays quiet when balanced", () => {
		const { balance } = buildTrainingPatterns(
			[row("Bench Press", 1), row("Bent Over Row", 1), row("Squat", 1)],
			NOW,
		);
		expect(balance?.percents).toEqual({ push: 34, pull: 33, legs: 33 });
		expect(balance?.advice).toEqual([]);
	});

	it("lists only exercises that were part of the routine and stopped", () => {
		const { neglected } = buildTrainingPatterns(
			[
				row("Hammer Curl ", 40),
				row("Hammer Curl", 20),
				row("Bench Press", 30),
				row("Bench Press", 3),
				row("Tried Once", 30),
				row("Unknown Exercise", 30),
				row("Unknown Exercise", 25),
				row("Never Finished", 30, { reps: 0 }),
				row("Never Finished", 28, { reps: 0 }),
			],
			NOW,
		);
		expect(neglected).toEqual([{ name: "Hammer Curl", daysSince: 20 }]);
	});

	it("compares each lift with itself, so heavy leg mornings do not win", () => {
		const rows = [1, 2, 3].flatMap((d) => [
			row("Squat", d, { hour: 8, weight: 100 }),
			row("Bicep Curl", d + 10, { hour: 17, weight: 10 }),
		]);
		const { timeOfDay } = buildTrainingPatterns(rows, NOW);
		expect(timeOfDay.best).toBeNull();
		expect(timeOfDay.windows.map((w) => w.window)).toEqual([
			"morning",
			"evening",
		]);
		for (const w of timeOfDay.windows) expect(w.strengthDelta).toBeCloseTo(0);
	});

	it("finds the window where the same lift is heavier", () => {
		const rows = [1, 2, 3].flatMap((d) => [
			row("Bench Press", d, { hour: 8, weight: 45 }),
			row("Bench Press", d + 10, { hour: 17, weight: 50 }),
		]);
		const { timeOfDay } = buildTrainingPatterns(rows, NOW);
		expect(timeOfDay.best).toBe("evening");
		expect(timeOfDay.windows[1].strengthDelta).toBeCloseTo(0.0526, 3);
	});

	it("needs three days per window and ignores Echo loads", () => {
		const rows = [
			...[1, 2, 3].map((d) => row("Bench Press", d, { hour: 8 })),
			...[11, 12].map((d) => row("Bench Press", d, { hour: 17, weight: 60 })),
			...[14, 15, 16].map((d) =>
				row("Squat", d, { hour: 21, weight: 90, mode: "ECHO" }),
			),
		];
		const { timeOfDay } = buildTrainingPatterns(rows, NOW);
		expect(timeOfDay.best).toBeNull();
		expect(
			timeOfDay.windows.map((w) => [
				w.window,
				w.days,
				w.strengthDelta === null,
			]),
		).toEqual([
			["morning", 3, false],
			["evening", 2, true],
			["night", 3, true],
		]);
	});

	it("splits sets by mode and leaves unrecorded modes out", () => {
		const { modes } = buildTrainingPatterns(
			[
				row("Bench Press", 1, { sets: 3 }),
				row("Bench Press", 2, { sets: 1, mode: "TUT Beast" }),
				row("Bench Press", 3, { sets: 5, mode: "" }),
				row("Bench Press", 3, { sets: 5, mode: null }),
			],
			NOW,
		);
		expect(modes).toEqual([
			{ mode: "OLD_SCHOOL", label: "Old School", sets: 3, percent: 75 },
			{ mode: "TUT_BEAST", label: "TUT Beast", sets: 1, percent: 25 },
		]);
	});
});
