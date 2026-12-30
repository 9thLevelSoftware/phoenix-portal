import { z } from "zod";

// Shapes returned by the compute-rankings Edge Function. Parsing them turns an
// unexpected body into a query error, which the pages show with a retry,
// instead of a render crash.
export const leaderboardEntrySchema = z.object({
	userId: z.string(),
	displayName: z.string(),
	avatarUrl: z.string().nullable(),
	rank: z.number(),
	value: z.number(),
	percentile: z.number(),
});
export type LeaderboardEntry = z.infer<typeof leaderboardEntrySchema>;

export const userRankingSchema = z.object({
	metric: z.string(),
	rank: z.number(),
	value: z.number(),
	percentile: z.number(),
	totalUsers: z.number(),
});
export type UserRanking = z.infer<typeof userRankingSchema>;

const entries = z.array(leaderboardEntrySchema);

export const globalLeaderboardSchema = z.object({
	totalVolume: entries,
	workoutCount: entries,
	longestStreak: entries,
	currentStreak: entries,
	prCount: entries,
	exerciseMastery: entries,
});
export type GlobalLeaderboard = z.infer<typeof globalLeaderboardSchema>;

export const weeklyCompetitionSchema = z.object({
	id: z.string(),
	metric: z.string(),
	metricLabel: z.string(),
	startDate: z.string(),
	endDate: z.string(),
	entries,
	isSpecialEvent: z.boolean(),
	eventName: z.string().nullish(),
});
export type WeeklyCompetition = z.infer<typeof weeklyCompetitionSchema>;
