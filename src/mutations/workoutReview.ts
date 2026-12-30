import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { Json } from "@/lib/database.types";
import { supabase } from "@/lib/supabase";
import { isTierDenied, TIER_DENIED_MESSAGE } from "@/lib/tierErrors";
import { parsePerSetNumbers } from "@/lib/workoutReview";
import { useAuth } from "@/providers/AuthProvider";
import { queryKeys } from "@/queries/keys";

interface AcceptWeightInput {
	routineId: string;
	routineExerciseId: string;
	/** The per-cable weight the suggestion was based on. */
	currentKg: number;
	suggestedKg: number;
}

const ROUTINE_CHANGED = "Routine changed since the suggestion was made";

/** Same shape as stored: an array stays an array, the phone's text stays text. */
function withUniformWeight(perSet: Json, weightKg: number): Json {
	const numbers = parsePerSetNumbers(perSet);
	if (!numbers) return perSet;
	const next = numbers.map(() => weightKg);
	return typeof perSet === "string" ? JSON.stringify(next) : next;
}

/**
 * Write a suggested weight into the routine. The save goes through
 * `update_routine_with_exercises`, which updates the routine row in the same
 * transaction; that is what makes the phone pull the change on its next sync.
 * The rows are read fresh and sent back whole, so no other setting is lost.
 */
export function useAcceptSuggestedWeight() {
	const { user } = useAuth();
	const queryClient = useQueryClient();

	return useMutation({
		mutationFn: async (input: AcceptWeightInput) => {
			if (!user) throw new Error("Must be logged in to update routines");

			const { data: routine, error: readError } = await supabase
				.from("routines")
				.select("*, routine_exercises(*)")
				.eq("id", input.routineId)
				.eq("user_id", user.id)
				.maybeSingle();
			if (readError) throw readError;

			const target = routine?.routine_exercises.find(
				(e) => e.id === input.routineExerciseId,
			);
			if (
				!routine ||
				!target ||
				Math.abs(target.weight - input.currentKg) > 0.05
			) {
				throw new Error(ROUTINE_CHANGED);
			}

			const exercises = [...routine.routine_exercises]
				.sort((a, b) => a.order_index - b.order_index)
				// Left out, the stored rack overrides are kept; sent as null, the
				// function would clear them.
				.map(({ rack_behavior_overrides: _kept, ...row }) =>
					row.id === target.id
						? {
								...row,
								weight: input.suggestedKg,
								per_set_weights: withUniformWeight(
									row.per_set_weights,
									input.suggestedKg,
								),
							}
						: row,
				);

			const { data: updatedId, error } = await supabase.rpc(
				"update_routine_with_exercises",
				{
					p_routine_id: routine.id,
					p_name: routine.name,
					p_description: routine.description,
					p_exercise_count: routine.exercise_count,
					p_estimated_duration: routine.estimated_duration,
					p_exercises: exercises as unknown as Json,
				},
			);
			if (error) throw error;
			if (!updatedId) throw new Error(ROUTINE_CHANGED);
		},
		onSuccess: () => {
			toast.success("Routine updated. Your phone gets it on its next sync.");
		},
		onError: (error: Error) => {
			console.error("[useAcceptSuggestedWeight] failed:", error);
			if (isTierDenied(error)) {
				toast.error(TIER_DENIED_MESSAGE);
				queryClient.invalidateQueries({ queryKey: queryKeys.subscription.all });
				return;
			}
			toast.error(
				error.message === ROUTINE_CHANGED
					? "This routine has changed since. The suggestions are being refreshed."
					: "Failed to update the routine. Please try again.",
			);
		},
		onSettled: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.routines.all });
			queryClient.invalidateQueries({
				queryKey: [...queryKeys.workouts.all, "review"],
			});
		},
	});
}
