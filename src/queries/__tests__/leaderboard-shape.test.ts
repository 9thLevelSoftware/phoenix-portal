import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase", () => ({ supabase: { functions: { invoke } } }));

import {
	globalLeaderboardOptions,
	userRankingOptions,
	weeklyCompetitionOptions,
} from "@/queries/leaderboard";

const entry = {
	userId: "user-1",
	displayName: "Athlete",
	avatarUrl: null,
	rank: 1,
	value: 120.5,
	percentile: 100,
};

describe("compute-rankings response validation", () => {
	beforeEach(() => invoke.mockReset());

	it.each([
		["global", () => globalLeaderboardOptions()],
		["weekly", () => weeklyCompetitionOptions("2026-09-14")],
		["user", () => userRankingOptions("user-1")],
	])("rejects a %s body of the wrong shape", async (_name, options) => {
		invoke.mockResolvedValue({ data: { unexpected: true }, error: null });
		await expect(options().queryFn?.({} as never)).rejects.toThrow();
	});

	it("passes valid bodies through", async () => {
		const board = {
			totalVolume: [entry],
			workoutCount: [],
			longestStreak: [],
			currentStreak: [],
			prCount: [],
			exerciseMastery: [],
		};
		invoke.mockResolvedValue({ data: board, error: null });
		await expect(
			globalLeaderboardOptions().queryFn?.({} as never),
		).resolves.toEqual(board);

		invoke.mockResolvedValue({ data: [], error: null });
		await expect(
			userRankingOptions("user-1").queryFn?.({} as never),
		).resolves.toEqual([]);
	});
});
