import { expect, test } from "@playwright/test";
import { mockAuthenticatedApp } from "./support/mockSupabase";
import { E2E_SUPABASE_URL } from "./support/supabase";

const USER = "00000000-0000-4000-8000-000000000001";
const uuid = (n: number) =>
	`00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const LATEST = uuid(101);
const PREVIOUS = uuid(102);
const ROUTINE = uuid(200);

const session = (id: string, started_at: string) => ({
	id,
	user_id: USER,
	name: "Push day",
	routine_name: "Push day",
	started_at,
	duration_seconds: 1800,
	total_volume: 960,
	set_count: 3,
	exercise_count: 1,
	pr_count: 0,
	workout_mode: "OLD_SCHOOL",
	local_profile_id: null,
	notes: null,
	heaviest_lift_kg: 40,
});

// One exercise row per set, the way the phone sends them.
const performed = (session_id: string, first: number, reps: number) => ({
	exercises: [0, 1, 2].map((i) => ({
		id: uuid(first + i),
		session_id,
		name: "Bench Press",
		exercise_id: "bench",
		muscle_group: "Chest",
		order_index: i,
		cable_count: 2,
	})),
	sets: [0, 1, 2].map((i) => ({
		id: uuid(first + 10 + i),
		exercise_id: uuid(first + i),
		set_number: 1,
		target_reps: 8,
		actual_reps: reps,
		weight_kg: 40,
		rpe: null,
		is_pr: false,
		notes: null,
		workout_mode: "OLD_SCHOOL",
	})),
});

test("compares with last time and writes the suggested weight to the routine", async ({
	page,
}) => {
	const now = performed(LATEST, 300, 10);
	const before = performed(PREVIOUS, 400, 8);
	await mockAuthenticatedApp(page, {
		tier: "FLAME",
		userId: USER,
		workoutSessions: [
			session(LATEST, "2026-12-30T18:00:00Z"),
			session(PREVIOUS, "2026-12-23T18:00:00Z"),
		],
		exercises: [...now.exercises, ...before.exercises],
		sets: [...now.sets, ...before.sets],
	});

	let weight = 40;
	let saved: Array<Record<string, unknown>> = [];
	const json = (body: unknown) => ({
		status: 200,
		contentType: "application/json",
		body: JSON.stringify(body),
	});
	// The shared mock does not evaluate started_at ranges.
	await page.route(
		(url) =>
			url.origin === new URL(E2E_SUPABASE_URL).origin &&
			url.pathname === "/rest/v1/workout_sessions" &&
			/^[lg]t\./.test(url.searchParams.get("started_at") ?? ""),
		(route) => {
			const range = new URL(route.request().url()).searchParams.get(
				"started_at",
			);
			return route.fulfill(
				json(range?.startsWith("lt.") ? [{ id: PREVIOUS }] : []),
			);
		},
	);
	await page.route("**/rest/v1/routines?*", (route) => {
		const routine = {
			id: ROUTINE,
			user_id: USER,
			name: "Push day",
			description: "",
			exercise_count: 1,
			estimated_duration: 1800,
			times_completed: 2,
			is_favorite: false,
			last_used_at: null,
			tags: null,
			created_at: "2026-12-01T00:00:00Z",
			updated_at: "2026-12-01T00:00:00Z",
			routine_exercises: [
				{
					id: uuid(201),
					routine_id: ROUTINE,
					name: "Bench Press",
					exercise_id: "bench",
					muscle_group: "Chest",
					sets: 3,
					reps: 8,
					weight,
					rest_seconds: 90,
					mode: "OLD_SCHOOL",
					order_index: 0,
					warmup_sets: '[{"reps":5,"percentOfWorking":50}]',
					created_at: "2026-12-01T00:00:00Z",
				},
			],
		};
		const single = route.request().headers().accept?.includes("pgrst.object");
		return route.fulfill(json(single ? routine : [routine]));
	});
	await page.route("**/rest/v1/rpc/update_routine_with_exercises", (route) => {
		saved = route.request().postDataJSON().p_exercises;
		weight = Number(saved[0]?.weight);
		return route.fulfill(json(ROUTINE));
	});

	await page.goto(`/history/${LATEST}`);
	await expect(page.getByText("Workout review")).toBeVisible();
	await expect(page.getByText("More than last time")).toBeVisible();
	await page.getByRole("button", { name: "Use 42 kg for Bench Press" }).click();

	await expect(page.getByText(/Routine updated/)).toBeVisible();
	expect(saved).toEqual([
		expect.objectContaining({
			id: uuid(201),
			weight: 42,
			warmup_sets: '[{"reps":5,"percentOfWorking":50}]',
		}),
	]);
	// The routine has moved on, so the same suggestion is not offered again.
	await expect(page.getByText(/Next time/)).toHaveCount(0);
});
