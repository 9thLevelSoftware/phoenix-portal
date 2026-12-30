import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import {
	afterSessionFilter,
	type FetchSupabaseKeysetPage,
	fetchAllKeysetPages,
	fetchAllSupabasePagesForChunks,
	type SessionCursor,
	SUPABASE_FILTER_CHUNK_SIZE,
	sessionCursorOf,
} from "@/lib/supabasePaging";
import { totalLoadVolumeKg } from "@/lib/units/loadDisplay";
import { queryKeys } from "./keys";

/** Fetch all active challenges */
export function challengeListOptions() {
	return queryOptions({
		queryKey: queryKeys.challenges.list(),
		queryFn: async () => {
			const { data, error } = await supabase
				.from("challenges")
				.select("*")
				.eq("is_active", true)
				.order("start_date", { ascending: false });
			if (error) throw error;
			return (data ?? []) as Challenge[];
		},
	});
}

/** Fetch challenges the user has joined */
export function userChallengesOptions(userId: string) {
	return queryOptions({
		queryKey: [...queryKeys.challenges.all, "user", userId] as const,
		queryFn: async () => {
			const { data, error } = await supabase
				.from("challenge_participants")
				.select("*, challenges(*)")
				.eq("user_id", userId);
			if (error) throw error;
			return (data ?? []) as UserChallenge[];
		},
		enabled: !!userId,
	});
}

/** Compute challenge progress from workout_sessions or phase-aware PR rows */
export function challengeProgressOptions(
	userId: string,
	challengeId: string,
	challengeType: string,
	targetValue: number,
	startDate: string,
	endDate: string,
) {
	return queryOptions({
		queryKey: [
			...queryKeys.challenges.detail(challengeId),
			"progress",
			userId,
			// Progress depends on the challenge metadata too — include it so cached
			// results are invalidated when the challenge definition changes.
			challengeType,
			targetValue,
			startDate,
			endDate,
		] as const,
		queryFn: async () => {
			let current = 0;

			switch (challengeType) {
				case "volume": {
					// Volume challenges count TOTAL load (KD-8): each session's
					// per-cable total_volume x the cables actually used, per cable
					// only where the cable count is unknown (never assume 2).
					// Sessions are keyset-paged; exercise and set reads are chunked
					// and range-paged so neither stops at PostgREST's max_rows.
					const sessions = await fetchSessionsInWindow(
						userId,
						startDate,
						endDate,
						"id, started_at, total_volume",
					);
					const exercises = await fetchAllSupabasePagesForChunks(
						sessions.map((s) => s.id),
						(chunk, from, to) =>
							supabase
								.from("exercises")
								.select("id, session_id, cable_count")
								.in("session_id", chunk)
								.order("id", { ascending: true })
								.range(from, to),
						{ chunkSize: SUPABASE_FILTER_CHUNK_SIZE },
					);
					const sets = await fetchAllSupabasePagesForChunks(
						exercises.map((e) => e.id),
						(chunk, from, to) =>
							supabase
								.from("sets")
								.select("exercise_id, weight_kg, actual_reps")
								.in("exercise_id", chunk)
								.order("id", { ascending: true })
								.range(from, to),
						{ chunkSize: SUPABASE_FILTER_CHUNK_SIZE },
					);
					current = Math.round(totalLoadVolumeKg(sessions, exercises, sets));
					break;
				}
				case "frequency": {
					const { count, error } = await supabase
						.from("workout_sessions")
						.select("id", { count: "exact", head: true })
						.eq("user_id", userId)
						.gte("started_at", startDate)
						.lte("started_at", endDate);
					if (error) throw error;
					current = count ?? 0;
					break;
				}
				case "streak": {
					const sessions = await fetchSessionsInWindow(
						userId,
						startDate,
						endDate,
						"id, started_at",
					);
					current = computeStreak(sessions);
					break;
				}
				case "pr_count": {
					// Phase-specific records are distinct rows in personal_records and
					// intentionally count separately for PR-count challenges.
					const { count, error } = await supabase
						.from("personal_records")
						.select("id", { count: "exact", head: true })
						.eq("user_id", userId)
						.is("deleted_at", null)
						.gte("achieved_at", startDate)
						.lte("achieved_at", endDate);
					if (error) throw error;
					current = count ?? 0;
					break;
				}
				default:
					throw new Error(`Unsupported challenge type: ${challengeType}`);
			}

			const percentage = Math.min(
				100,
				targetValue > 0 ? Math.round((current / targetValue) * 100) : 0,
			);
			return { current, target: targetValue, percentage };
		},
		enabled: !!userId && !!challengeId,
	});
}

type SessionWindowColumns = "id, started_at" | "id, started_at, total_volume";
type SessionWindowRow<Columns extends SessionWindowColumns> =
	Columns extends "id, started_at, total_volume"
		? { id: string; started_at: string; total_volume: number }
		: { id: string; started_at: string };

/**
 * Sessions in the challenge window, keyset-paged on (started_at, id).
 * One select is silently capped at PostgREST's max_rows. The leading
 * `gte` keeps each page index-sargable; `or` drops the cursor row itself.
 *
 * `columns` stays a literal at each call so the row type matches the select.
 * PostgREST cannot parse a generic column string, so the page callback is
 * asserted to that row.
 */
function fetchSessionsInWindow<Columns extends SessionWindowColumns>(
	userId: string,
	startDate: string,
	endDate: string,
	columns: Columns,
): Promise<SessionWindowRow<Columns>[]> {
	type Row = SessionWindowRow<Columns>;
	const fetchPage = ((after: SessionCursor | null, limit: number) => {
		let query = supabase
			.from("workout_sessions")
			.select(columns)
			.eq("user_id", userId)
			.gte("started_at", after?.started_at ?? startDate)
			.lte("started_at", endDate);
		if (after) query = query.or(afterSessionFilter(after));
		return query
			.order("started_at", { ascending: true })
			.order("id", { ascending: true })
			.limit(limit);
	}) as FetchSupabaseKeysetPage<Row, SessionCursor>;
	return fetchAllKeysetPages(fetchPage, sessionCursorOf);
}

const MS_PER_DAY = 86_400_000;

/** UTC instant of a local calendar day, so a DST shift cannot stretch the day. */
function localCalendarDay(instant: Date): number {
	return Date.UTC(instant.getFullYear(), instant.getMonth(), instant.getDate());
}

/** Longest run of consecutive local calendar days. A reached target stays reached. */
function computeStreak(sessions: Array<{ started_at: string }>): number {
	if (sessions.length === 0) return 0;

	const days = [
		...new Set(sessions.map((s) => localCalendarDay(new Date(s.started_at)))),
	].sort((a, b) => b - a);

	let longest = 1;
	let run = 1;
	for (let i = 0; i < days.length - 1; i++) {
		run = days[i] - days[i + 1] === MS_PER_DAY ? run + 1 : 1;
		longest = Math.max(longest, run);
	}
	return longest;
}

// Types for challenges data
export interface Challenge {
	id: string;
	name: string;
	description: string;
	challenge_type: string;
	target_value: number;
	target_unit: string;
	start_date: string;
	end_date: string;
	difficulty: string;
	prize: string | null;
	created_at: string;
	is_active: boolean;
}

export interface UserChallenge {
	id: string;
	challenge_id: string;
	user_id: string;
	joined_at: string;
	completed_at: string | null;
	challenges: Challenge;
}
