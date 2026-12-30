import { describe, expect, it } from "vitest";
import {
	type ReviewExercise,
	type ReviewRoutineExercise,
	type ReviewSet,
	reviewWorkout,
	suggestWeight,
	weightStepKg,
} from "../workoutReview";

const set = (reps: number, kg = 40, extra: Partial<ReviewSet> = {}) => ({
	set_number: 1,
	target_reps: 8,
	actual_reps: reps,
	weight_kg: kg,
	rpe: null,
	workout_mode: "OLD_SCHOOL",
	...extra,
});

const planned = (
	extra: Partial<ReviewRoutineExercise> = {},
): ReviewRoutineExercise => ({
	id: "re-1",
	name: "Bench Press",
	exercise_id: "bench",
	sets: 3,
	reps: 8,
	weight: 40,
	mode: "OLD_SCHOOL",
	is_amrap: false,
	is_bodyweight: false,
	drop_set_enabled: false,
	...extra,
});

/** The phone sends each set as its own exercise row. */
const rows = (sets: ReviewSet[], name = "Bench Press", id = "bench") =>
	sets.map(
		(s, i): ReviewExercise => ({
			name,
			exercise_id: id,
			cable_count: 2,
			order_index: i,
			sets: [s],
		}),
	);

describe("suggestWeight", () => {
	it("goes up about 5% when every set reached its reps", () => {
		expect(
			suggestWeight(planned(), [set(8), set(9), set(8)], null),
		).toMatchObject({ kind: "increase", currentKg: 40, suggestedKg: 42 });
	});

	it("holds when a set fell short or was skipped", () => {
		expect(suggestWeight(planned(), [set(8), set(8), set(7)], null)?.kind).toBe(
			"hold",
		);
		expect(suggestWeight(planned(), [set(8), set(8)], null)?.kind).toBe("hold");
	});

	it("holds when the sets were at maximum effort", () => {
		const hard = [set(8), set(8), set(8, 40, { rpe: 10 })];
		expect(suggestWeight(planned(), hard, null)?.kind).toBe("hold");
	});

	it("goes down only after two clear misses in a row", () => {
		const miss = [set(6), set(5), set(5)];
		expect(suggestWeight(planned(), miss, null)?.kind).toBe("hold");
		expect(suggestWeight(planned(), miss, [set(8), set(8)])?.kind).toBe("hold");
		expect(suggestWeight(planned(), miss, miss)).toMatchObject({
			kind: "decrease",
			suggestedKg: 38,
		});
		// Last time was heavier, so it says nothing about this weight.
		expect(suggestWeight(planned(), miss, [set(5, 45)])?.kind).toBe("hold");
	});

	it("ignores lighter warm-up sets", () => {
		const sets = [set(3, 20), set(8), set(8), set(8)];
		expect(suggestWeight(planned(), sets, null)?.kind).toBe("increase");
	});

	it("says nothing once the routine weight has moved on", () => {
		const sets = [set(8), set(8), set(8)];
		expect(suggestWeight(planned({ weight: 42 }), sets, null)).toBeNull();
	});

	it.each<[string, Partial<ReviewRoutineExercise>]>([
		["percentage of a record", { pr_percentage: 80 }],
		["Echo", { mode: "ECHO" }],
		["bodyweight", { is_bodyweight: true }],
		["AMRAP", { is_amrap: true }],
		["timed", { duration_seconds: 30 }],
		["drop sets", { drop_set_enabled: true }],
		["different weights per set", { per_set_weights: [30, 35, 40] }],
		["different reps per set", { per_set_reps: "[10,8,6]" }],
		["another mode", { mode: "PUMP" }],
	])("says nothing for %s", (_label, extra) => {
		expect(
			suggestWeight(planned(extra), [set(8), set(8), set(8)], null),
		).toBeNull();
	});

	it("accepts equal per-set weights in either stored form", () => {
		const sets = [set(8), set(8), set(8)];
		for (const per_set_weights of [[40, 40, 40], "[40.0,40.0,40.0]", []]) {
			expect(
				suggestWeight(planned({ per_set_weights }), sets, null)?.kind,
			).toBe("increase");
		}
	});

	it("never goes past the trainer's 100 kg per cable", () => {
		const at = (kg: number) =>
			suggestWeight(
				planned({ weight: kg }),
				[set(8, kg), set(8, kg), set(8, kg)],
				null,
			);
		expect(at(99)?.suggestedKg).toBe(100);
		expect(at(100)).toBeNull();
	});

	it("keeps steps between 0.5 and 2.5 kg", () => {
		expect([5, 10, 40, 100].map(weightStepKg)).toEqual([0.5, 0.5, 2, 2.5]);
	});
});

describe("reviewWorkout", () => {
	const review = (
		current: ReviewExercise[],
		previous: ReviewExercise[] | null,
		routine: ReviewRoutineExercise[] | null = [planned()],
	) => reviewWorkout({ current, previous, routine });

	it("gathers the phone's one-row-per-set exercises and compares them", () => {
		const [bench, ...rest] = review(
			rows([set(10), set(10), set(10)]),
			rows([set(8), set(8), set(8)]),
		);
		expect(rest).toHaveLength(0);
		expect(bench.current).toHaveLength(3);
		expect(bench.previous).toHaveLength(3);
		expect(bench.trend).toBe("up");
		expect(bench.suggestion?.kind).toBe("increase");
	});

	it("does not rate a change of mode, or an unmeasured load", () => {
		const pump = rows([set(8, 40, { workout_mode: "PUMP" })]);
		expect(review(pump, rows([set(8)]))[0]).toMatchObject({
			trend: null,
			modeChanged: true,
		});
		expect(review(rows([set(8, 0)]), rows([set(8)]))[0].trend).toBeNull();
	});

	it("handles a first workout and an exercise that is new", () => {
		const sets = [set(8), set(8), set(8)];
		expect(review(rows(sets), null)[0]).toMatchObject({
			previous: null,
			trend: null,
		});
		const other = review(rows(sets), rows(sets, "Row", "row"));
		expect(other[0].previous).toBeNull();
	});

	it("makes no suggestion when the routine lists the exercise twice", () => {
		const twice = [planned(), planned({ id: "re-2" })];
		const [bench] = review(rows([set(8), set(8), set(8)]), null, twice);
		expect(bench.suggestion).toBeNull();
	});
});
