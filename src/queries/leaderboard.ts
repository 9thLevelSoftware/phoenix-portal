import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { queryKeys } from "@/queries/keys";
import {
	type GlobalLeaderboard,
	globalLeaderboardSchema,
	type UserRanking,
	userRankingSchema,
	type WeeklyCompetition,
	weeklyCompetitionSchema,
} from "@/schemas/leaderboard";

export type {
	GlobalLeaderboard,
	LeaderboardEntry,
	UserRanking,
	WeeklyCompetition,
} from "@/schemas/leaderboard";

export const globalLeaderboardOptions = () =>
	queryOptions({
		queryKey: queryKeys.leaderboard.global(),
		queryFn: async (): Promise<GlobalLeaderboard> => {
			const { data, error } = await supabase.functions.invoke(
				"compute-rankings",
				{
					body: { type: "global" },
				},
			);

			if (error) throw error;
			if (!data) throw new Error("No data returned from compute-rankings");
			return globalLeaderboardSchema.parse(data);
		},
		staleTime: 5 * 60 * 1000, // 5 minutes
	});

export const weeklyCompetitionOptions = (weekStart?: string) => {
	// Normalize to ensure query key and request body use same value
	const normalizedWeekStart = weekStart ?? getCurrentWeekStart();

	return queryOptions({
		queryKey: queryKeys.leaderboard.weekly(normalizedWeekStart),
		queryFn: async (): Promise<WeeklyCompetition> => {
			const { data, error } = await supabase.functions.invoke(
				"compute-rankings",
				{
					body: { type: "weekly", weekStart: normalizedWeekStart },
				},
			);

			if (error) throw error;
			if (!data) throw new Error("No data returned from compute-rankings");
			return weeklyCompetitionSchema.parse(data);
		},
		staleTime: 2 * 60 * 1000, // 2 minutes
	});
};

export const userRankingOptions = (userId: string) =>
	queryOptions({
		queryKey: queryKeys.leaderboard.userRank(userId),
		queryFn: async (): Promise<UserRanking[]> => {
			const { data, error } = await supabase.functions.invoke(
				"compute-rankings",
				{
					body: { type: "user", userId },
				},
			);

			if (error) throw error;
			if (!data) throw new Error("No data returned from compute-rankings");
			return userRankingSchema.array().parse(data);
		},
		staleTime: 5 * 60 * 1000,
		enabled: !!userId,
	});

// The UTC ISO-week Monday, which is how compute-rankings keys weekly
// leaderboard snapshots. (A browser-local Monday formatted with toISOString
// could come out as the Sunday before or the Tuesday after.)
export function getCurrentWeekStart(now: Date = new Date()): string {
	const monday = new Date(
		Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
	);
	monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
	return monday.toISOString().slice(0, 10);
}
