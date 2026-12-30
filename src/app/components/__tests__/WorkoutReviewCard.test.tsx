import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "@/test/test-utils";
import { WorkoutReviewCard } from "../WorkoutReviewCard";

const mocks = vi.hoisted(() => ({ context: null as unknown, mutate: vi.fn() }));

vi.mock("@/queries/workoutReview", () => ({
	workoutReviewOptions: () => ({
		queryKey: ["review-test"],
		queryFn: () => Promise.resolve(mocks.context),
	}),
}));
vi.mock("@/mutations/workoutReview", () => ({
	useAcceptSuggestedWeight: () => ({ mutate: mocks.mutate, isPending: false }),
}));
vi.mock("@/providers/AuthProvider", () => ({
	useAuth: () => ({ user: { id: "user-1" } }),
}));

const exercises = (reps: number) =>
	[0, 1, 2].map((i) => ({
		name: "Bench Press",
		exercise_id: "bench",
		cable_count: 2 as const,
		order_index: i,
		sets: [
			{
				set_number: 1,
				target_reps: 8,
				actual_reps: reps,
				weight_kg: 40,
				rpe: null,
				workout_mode: "OLD_SCHOOL",
			},
		],
	}));

const routine = {
	id: "r-1",
	routine_exercises: [
		{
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
		},
	],
};

const card = () => (
	<WorkoutReviewCard
		unit="kg"
		session={{
			id: "s-2",
			routine_name: "Push",
			started_at: new Date(2026, 11, 30),
			local_profile_id: null,
			exercises: exercises(10),
		}}
	/>
);

describe("WorkoutReviewCard", () => {
	beforeEach(() => vi.clearAllMocks());

	it("shows both workouts and accepts the suggested weight", async () => {
		mocks.context = {
			previous: { startedAt: new Date(2026, 11, 23), exercises: exercises(8) },
			routine,
		};
		renderWithProviders(card());
		expect(await screen.findByText("3 × 10 at 40 kg")).toBeInTheDocument();
		expect(screen.getByText("3 × 8 at 40 kg")).toBeInTheDocument();
		expect(screen.getByText("More than last time")).toBeInTheDocument();
		expect(
			screen.getByText("Next time: 42 kg, up from 40 kg"),
		).toBeInTheDocument();

		await userEvent.click(
			screen.getByRole("button", { name: "Use 42 kg for Bench Press" }),
		);
		expect(mocks.mutate).toHaveBeenCalledWith({
			routineId: "r-1",
			routineExerciseId: "re-1",
			currentKg: 40,
			suggestedKg: 42,
		});
	});

	it("compares without a suggestion when there is no routine to update", async () => {
		mocks.context = {
			previous: { startedAt: new Date(2026, 11, 23), exercises: exercises(8) },
			routine: null,
		};
		renderWithProviders(card());
		expect(await screen.findByText("3 × 8 at 40 kg")).toBeInTheDocument();
		expect(screen.queryByText(/Next time/)).not.toBeInTheDocument();
	});
});
