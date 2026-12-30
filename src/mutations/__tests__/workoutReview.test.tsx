import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAcceptSuggestedWeight } from "../workoutReview";

const mocks = vi.hoisted(() => ({
	routine: null as Record<string, unknown> | null,
	rpc: vi.fn(),
	toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("@/lib/supabase", () => {
	const chain = {
		select: () => chain,
		eq: () => chain,
		maybeSingle: () => Promise.resolve({ data: mocks.routine, error: null }),
	};
	return { supabase: { from: () => chain, rpc: mocks.rpc } };
});
vi.mock("@/providers/AuthProvider", () => ({
	useAuth: () => ({ user: { id: "user-1" } }),
}));
vi.mock("sonner", () => ({ toast: mocks.toast }));

const exercise = (id: string, order: number, extra = {}) => ({
	id,
	order_index: order,
	weight: 40,
	per_set_weights: null,
	warmup_sets: '[{"reps":5,"percentOfWorking":50}]',
	per_set_echo_levels: '["HARD"]',
	rack_behavior_overrides: { a: 1 },
	...extra,
});

function accept() {
	const client = new QueryClient();
	const { result } = renderHook(() => useAcceptSuggestedWeight(), {
		wrapper: ({ children }: { children: ReactNode }) => (
			<QueryClientProvider client={client}>{children}</QueryClientProvider>
		),
	});
	result.current.mutate({
		routineId: "r-1",
		routineExerciseId: "ex-a",
		currentKg: 40,
		suggestedKg: 42,
	});
	return result;
}

describe("useAcceptSuggestedWeight", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.spyOn(console, "error").mockImplementation(() => {});
		mocks.rpc.mockResolvedValue({ data: "r-1", error: null });
	});

	it("changes only the weight and sends every other setting back", async () => {
		const other = exercise("ex-b", 0);
		const target = exercise("ex-a", 1, { per_set_weights: "[40,40]" });
		mocks.routine = {
			id: "r-1",
			name: "Push",
			description: "d",
			exercise_count: 2,
			estimated_duration: 900,
			routine_exercises: [target, other],
		};
		const result = accept();
		await waitFor(() => expect(result.current.isSuccess).toBe(true));

		const { rack_behavior_overrides: _a, ...keptOther } = other;
		const { rack_behavior_overrides: _b, ...keptTarget } = target;
		expect(mocks.rpc).toHaveBeenCalledWith("update_routine_with_exercises", {
			p_routine_id: "r-1",
			p_name: "Push",
			p_description: "d",
			p_exercise_count: 2,
			p_estimated_duration: 900,
			p_exercises: [
				keptOther,
				{ ...keptTarget, weight: 42, per_set_weights: "[42,42]" },
			],
		});
	});

	it("writes nothing when the routine's weight has changed meanwhile", async () => {
		mocks.routine = {
			id: "r-1",
			routine_exercises: [exercise("ex-a", 0, { weight: 45 })],
		};
		const result = accept();
		await waitFor(() => expect(result.current.isError).toBe(true));
		expect(mocks.rpc).not.toHaveBeenCalled();
		expect(mocks.toast.error).toHaveBeenCalledWith(
			expect.stringContaining("has changed since"),
		);
	});
});
