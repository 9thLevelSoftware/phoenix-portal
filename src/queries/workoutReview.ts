import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import type { ReviewExercise } from "@/lib/workoutReview";
import {
	type RoutineDetail,
	routineDetailSchema,
	type WorkoutSession,
} from "@/schemas/transforms";
import { queryKeys } from "./keys";
import { loadSessionEmbed, SESSION_DETAIL_EMBED } from "./workouts";

export interface WorkoutReviewContext {
	previous: { startedAt: Date; exercises: ReviewExercise[] } | null;
	/**
	 * The routine to suggest weights for. Null when it was renamed or deleted,
	 * when two routines share the name, or when it has been done again since.
	 */
	routine: RoutineDetail | null;
}

/** The previous run of this workout's routine, and the routine as it is now. */
export function workoutReviewOptions(
	userId: string,
	session: Pick<
		WorkoutSession,
		"id" | "routine_name" | "started_at" | "local_profile_id"
	>,
) {
	const { id, routine_name: routineName, started_at: startedAt } = session;
	const profileId = session.local_profile_id ?? null;

	return queryOptions({
		queryKey: queryKeys.workouts.review(userId, id),
		queryFn: async (): Promise<WorkoutReviewContext> => {
			// Sessions carry the routine's name, not its id.
			const name = routineName ?? "";
			const at = startedAt.toISOString();

			let before = supabase
				.from("workout_sessions")
				.select("id")
				.eq("user_id", userId)
				.eq("routine_name", name)
				.lt("started_at", at);
			let after = supabase
				.from("workout_sessions")
				.select("id")
				.eq("user_id", userId)
				.eq("routine_name", name)
				.gt("started_at", at);
			let routines = supabase
				.from("routines")
				.select("*, routine_exercises(*)")
				.eq("user_id", userId)
				.eq("name", name);
			if (profileId) {
				before = before.eq("local_profile_id", profileId);
				after = after.eq("local_profile_id", profileId);
				routines = routines.eq("local_profile_id", profileId);
			} else {
				before = before.is("local_profile_id", null);
				after = after.is("local_profile_id", null);
				routines = routines.is("local_profile_id", null);
			}

			const [beforeResult, afterResult, routineResult] = await Promise.all([
				before.order("started_at", { ascending: false }).limit(1),
				after.limit(1),
				routines.limit(2),
			]);
			for (const { error } of [beforeResult, afterResult, routineResult]) {
				if (error) throw error;
			}

			const previousId = beforeResult.data?.[0]?.id;
			let previous: WorkoutReviewContext["previous"] = null;
			if (previousId) {
				const loaded = await loadSessionEmbed(previousId, SESSION_DETAIL_EMBED);
				previous = {
					startedAt: loaded.session.started_at,
					exercises: loaded.exercises.map((exercise) => ({
						...exercise,
						sets: loaded.sets.filter((s) => s.exercise_id === exercise.id),
					})),
				};
			}

			const isLatest = (afterResult.data ?? []).length === 0;
			const matches = routineResult.data ?? [];
			return {
				previous,
				routine:
					isLatest && matches.length === 1
						? routineDetailSchema.parse(matches[0])
						: null,
			};
		},
		enabled: !!userId && !!routineName,
	});
}
