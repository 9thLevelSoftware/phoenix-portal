import type { Page, Route } from "@playwright/test";
import {
	createStoredSession,
	E2E_SUPABASE_URL,
	seedStoredSession,
} from "./supabase";

export type MockSubscriptionTier = "FREE" | "EMBER" | "FLAME" | "INFERNO";

type IntegrationProvider = "strava" | "fitbit" | "garmin" | "hevy";

interface SubscriptionRow {
	user_id: string;
	tier: MockSubscriptionTier;
	status: "active" | "trialing" | "past_due" | "canceled" | "incomplete";
	price_id: string | null;
	current_period_end: string | null;
	cancel_at_period_end: boolean;
	/**
	 * A paid mock user has a real Paddle subscription, so `billingAction`
	 * (src/hooks/useSubscription.ts) routes them to `manage` — the path a live
	 * subscriber is actually on. Without it every paid e2e user would be routed
	 * to `checkout`.
	 */
	paddle_subscription_id: string | null;
}

interface IntegrationRow {
	id: string;
	user_id: string;
	provider: IntegrationProvider;
	provider_user_id: string | null;
	connected_at: string | null;
	last_sync_at: string | null;
	status: "connected" | "disconnected" | "error" | "token_expired";
	error_message: string | null;
}

type ExerciseRow = {
	id: string;
	session_id: string;
	name: string;
	muscle_group: string;
	order_index: number;
	cable_count?: number | null;
};

type SetRow = {
	id: string;
	exercise_id: string;
	set_number: number;
	target_reps: number | null;
	actual_reps: number;
	weight_kg: number;
	rpe: number | null;
	is_pr: boolean;
	notes: string | null;
};

interface RepSummaryRow {
	set_id: string;
	mean_velocity_mps: number | null;
}

interface ExternalActivityRow {
	id: string;
	user_id: string;
	provider: IntegrationProvider;
	external_id: string;
	name: string;
	activity_type: string;
	started_at: string;
	duration_seconds: number;
	distance_meters: number | null;
	calories: number | null;
	avg_heart_rate: number | null;
	max_heart_rate: number | null;
	elevation_gain_meters: number | null;
	raw_data: Record<string, unknown>;
	synced_at: string;
}

type SyncQueueRow = {
	id: string;
	user_id: string;
	provider: IntegrationProvider;
	sync_type: string;
	status: string;
	error_message: string | null;
	created_at: string;
	started_at: string | null;
	completed_at: string | null;
	retry_count: number;
};

interface MockSupabaseOptions {
	userId?: string;
	email?: string;
	tier?: MockSubscriptionTier;
	subscriptionStatus?: SubscriptionRow["status"];
	integrations?: IntegrationRow[];
	activities?: ExternalActivityRow[];
	syncQueue?: SyncQueueRow[];
	workoutSessions?: Record<string, unknown>[];
	exercises?: ExerciseRow[];
	sets?: SetRow[];
	repSummaries?: RepSummaryRow[];
	personalRecords?: Record<string, unknown>[];
	phaseStatistics?: Record<string, unknown>[];
	exerciseProgress?: Record<string, unknown>[];
	/** Data sharing endpoints the user already has (webhook_endpoints rows). */
	webhookEndpoints?: Record<string, unknown>[];
}

const MONTHLY_PRICE_IDS: Record<MockSubscriptionTier, string | null> = {
	FREE: null,
	EMBER:
		process.env.VITE_PADDLE_EMBER_MONTHLY_PRICE_ID ?? "pri_e2e_ember_monthly",
	FLAME:
		process.env.VITE_PADDLE_FLAME_MONTHLY_PRICE_ID ?? "pri_e2e_flame_monthly",
	INFERNO:
		process.env.VITE_PADDLE_INFERNO_MONTHLY_PRICE_ID ??
		"pri_e2e_inferno_monthly",
};

export async function mockAuthenticatedApp(
	page: Page,
	options: MockSupabaseOptions = {},
) {
	const userId = options.userId ?? "00000000-0000-4000-8000-000000000001";
	await seedStoredSession(
		page,
		createStoredSession({ userId, email: options.email }),
	);
	return installMockSupabase(page, { ...options, userId });
}

export async function installMockSupabase(
	page: Page,
	options: MockSupabaseOptions = {},
) {
	const userId = options.userId ?? "00000000-0000-4000-8000-000000000001";
	const now = new Date().toISOString();
	const futureBillingPeriodEnd = new Date(
		Date.now() + 30 * 24 * 60 * 60 * 1000,
	).toISOString();
	let idCounter = 0;

	const state = {
		userId,
		subscription:
			options.tier && options.tier !== "FREE"
				? ({
						user_id: userId,
						tier: options.tier,
						status: options.subscriptionStatus ?? "active",
						price_id: MONTHLY_PRICE_IDS[options.tier],
						current_period_end: futureBillingPeriodEnd,
						cancel_at_period_end: false,
						paddle_subscription_id: "sub_e2e_01",
					} satisfies SubscriptionRow)
				: null,
		integrations: options.integrations ?? [],
		activities: options.activities ?? [],
		syncQueue: options.syncQueue ?? [],
		workoutSessions: options.workoutSessions ?? [],
		exercises: options.exercises ?? [],
		sets: options.sets ?? [],
		repSummaries: options.repSummaries ?? [],
		personalRecords: options.personalRecords ?? [],
		phaseStatistics: options.phaseStatistics ?? [],
		exerciseProgress: options.exerciseProgress ?? [],
		webhookEndpoints: options.webhookEndpoints ?? [],
		webhookDeliveries: [] as Record<string, unknown>[],
		onboarding: {
			id: "onboarding-1",
			user_id: userId,
			completed_at: now,
			version_seen: "1.1",
			dismissed_hints: {},
			dismissed_whats_new: true,
			created_at: now,
		},
	};

	const nextId = (prefix: string) => `${prefix}-${++idCounter}`;

	const respondCount = async (route: Route, count: number) => {
		await route.fulfill({
			status: 200,
			body: "",
			headers: {
				"content-range": `0-0/${count}`,
				// Cross-origin: without this the browser hides Content-Range
				// from supabase-js and every head count reads as null.
				"access-control-expose-headers": "content-range",
			},
		});
	};

	const decodeFilterList = (value: string) =>
		value
			.replace(/^in\.\(/, "")
			.replace(/\)$/, "")
			.split(",")
			.map((item) => decodeURIComponent(item));

	const filterRows = <TRow extends Record<string, unknown>>(
		rows: TRow[],
		url: URL,
	) =>
		rows.filter((row) => {
			for (const [key, value] of url.searchParams.entries()) {
				if (
					key === "select" ||
					key === "order" ||
					key === "limit" ||
					key === "offset"
				) {
					continue;
				}
				if (key.includes(".")) {
					continue;
				}

				if (value.startsWith("eq.")) {
					if (String(row[key]) !== decodeURIComponent(value.slice(3))) {
						return false;
					}
					continue;
				}

				// Timestamps only. Ignoring these made a session its own "previous
				// workout".
				const range = value.match(/^(lt|gt)\.(\d{4}-\d{2}-\d{2}T.+)$/);
				if (range) {
					const [, operator, bound] = range;
					const actual = Date.parse(String(row[key]));
					const limit = Date.parse(bound);
					if (!(operator === "lt" ? actual < limit : actual > limit)) {
						return false;
					}
					continue;
				}

				if (value.startsWith("in.(")) {
					if (!decodeFilterList(value).includes(String(row[key]))) {
						return false;
					}
				}
			}

			return true;
		});

	// Sort rows by a PostgREST order param such as `set_number.asc`.
	const sortByOrderParam = <TRow extends Record<string, unknown>>(
		rows: TRow[],
		orderParam: string | null,
	) => {
		if (!orderParam) return rows;
		const [column, direction] = orderParam.split(",")[0].split(".");
		const sign = direction === "desc" ? -1 : 1;
		return [...rows].sort(
			(a, b) => sign * (Number(a[column]) - Number(b[column])),
		);
	};

	const respondRows = async <TRow extends Record<string, unknown>>(
		route: Route,
		rows: TRow[],
		acceptHeader?: string,
	) => {
		const wantsObject = acceptHeader?.includes(
			"application/vnd.pgrst.object+json",
		);
		await route.fulfill({
			status: 200,
			contentType: "application/json",
			body: JSON.stringify(wantsObject ? (rows[0] ?? null) : rows),
		});
	};

	const pad = (value: number) => String(value).padStart(2, "0");

	const localWeekStart = (startedAt: string) => {
		const date = new Date(startedAt);
		const day = date.getDay();
		const monday = new Date(date);
		monday.setDate(date.getDate() - day + (day === 0 ? -6 : 1));
		monday.setHours(0, 0, 0, 0);
		return `${monday.getFullYear()}-${pad(monday.getMonth() + 1)}-${pad(monday.getDate())}`;
	};

	const PERIOD_DAYS: Record<string, number | null> = {
		"1w": 7,
		"4w": 28,
		"12w": 84,
		"52w": 365,
		all: null,
	};

	const sessionsForProfile = (profileId?: string | null) =>
		(state.workoutSessions as Array<Record<string, unknown>>).filter(
			(session) =>
				!profileId || String(session.local_profile_id ?? "") === profileId,
		);

	/**
	 * Account-wide UTC streak matching `public.workout_current_streak`:
	 * unique UTC dates, and if today is empty the run starts yesterday.
	 * Not capped at the 50-row workout list.
	 */
	const workoutCurrentStreak = (now = new Date()) => {
		const days = new Set(
			(state.workoutSessions as Array<Record<string, unknown>>)
				.map((session) => String(session.started_at ?? ""))
				.filter((value) => value.length > 0)
				.map((value) => {
					const date = new Date(value);
					return `${date.getUTCFullYear()}-${date.getUTCMonth()}-${date.getUTCDate()}`;
				}),
		);
		let count = 0;
		for (let i = 0; i <= days.size; i++) {
			const date = new Date(
				Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i),
			);
			const key = `${date.getUTCFullYear()}-${date.getUTCMonth()}-${date.getUTCDate()}`;
			if (days.has(key)) count++;
			else if (i > 0) break;
		}
		return count;
	};

	/**
	 * The SQL aggregates the SPA reads instead of "every session id, then
	 * .in(session_id, ids)". Mirrors the shapes of migration 20260920004000.
	 */
	const rpcResult = (fn: string, args: Record<string, unknown>): unknown => {
		const profileId = (args.p_profile_id as string | undefined) ?? null;

		if (fn === "exercise_frequency") {
			const sessionIds = new Set(
				sessionsForProfile(profileId).map((session) => String(session.id)),
			);
			const byName = new Map<
				string,
				{ sessions: Set<string>; muscleGroup: string }
			>();
			for (const exercise of state.exercises) {
				if (!sessionIds.has(exercise.session_id)) continue;
				const entry = byName.get(exercise.name) ?? {
					sessions: new Set<string>(),
					muscleGroup: exercise.muscle_group,
				};
				entry.sessions.add(exercise.session_id);
				if (exercise.muscle_group && exercise.muscle_group !== "General") {
					entry.muscleGroup = exercise.muscle_group;
				}
				byName.set(exercise.name, entry);
			}
			return [...byName.entries()]
				.map(([exercise_name, entry]) => ({
					exercise_name,
					muscle_group: entry.muscleGroup,
					sessions: entry.sessions.size,
				}))
				.sort(
					(a, b) =>
						b.sessions - a.sessions ||
						a.exercise_name.localeCompare(b.exercise_name),
				);
		}

		if (fn === "session_volume_buckets") {
			const days = PERIOD_DAYS[(args.p_period as string) ?? "all"] ?? null;
			const cutoff =
				days === null ? null : Date.now() - days * 24 * 60 * 60 * 1000;
			const buckets = new Map<
				string,
				{
					sessions: number;
					total_volume: number;
					total_duration_seconds: number;
					total_sets: number;
				}
			>();
			for (const session of sessionsForProfile(profileId)) {
				const startedAt = String(session.started_at);
				if (cutoff !== null && new Date(startedAt).getTime() < cutoff) continue;
				const key = localWeekStart(startedAt);
				const bucket = buckets.get(key) ?? {
					sessions: 0,
					total_volume: 0,
					total_duration_seconds: 0,
					total_sets: 0,
				};
				bucket.sessions += 1;
				bucket.total_volume += Number(session.total_volume ?? 0);
				bucket.total_duration_seconds += Number(session.duration_seconds ?? 0);
				bucket.total_sets += Number(session.set_count ?? 0);
				buckets.set(key, bucket);
			}
			return [...buckets.entries()]
				.map(([week_start, bucket]) => ({ week_start, ...bucket }))
				.sort((a, b) => a.week_start.localeCompare(b.week_start));
		}

		if (fn === "personal_record_history") {
			const limit = Math.min(Math.max(Number(args.p_limit ?? 200), 1), 1000);
			const before = args.p_before as string | undefined;
			const beforeId = args.p_before_id as string | undefined;
			const rows = state.personalRecords
				.filter(
					(record) =>
						!record.deleted_at &&
						(!profileId || String(record.local_profile_id ?? "") === profileId),
				)
				.sort((a, b) => {
					const byDate = String(b.achieved_at).localeCompare(
						String(a.achieved_at),
					);
					return byDate !== 0
						? byDate
						: String(b.id).localeCompare(String(a.id));
				})
				.filter((record) => {
					if (!before || !beforeId) return true;
					const byDate = String(record.achieved_at).localeCompare(before);
					return (
						byDate < 0 ||
						(byDate === 0 && String(record.id).localeCompare(beforeId) < 0)
					);
				});
			return rows.slice(0, limit);
		}

		if (fn === "workout_current_streak") {
			return workoutCurrentStreak();
		}

		if (fn === "profile_workout_stats") {
			const sessions = sessionsForProfile(profileId);
			const utcDays = [
				...new Set(
					sessions.map((session) => String(session.started_at).slice(0, 10)),
				),
			].sort();
			let best = utcDays.length > 0 ? 1 : 0;
			let run = best;
			for (let i = 1; i < utcDays.length; i++) {
				const diff =
					(Date.parse(`${utcDays[i]}T00:00:00Z`) -
						Date.parse(`${utcDays[i - 1]}T00:00:00Z`)) /
					86_400_000;
				run = diff === 1 ? run + 1 : 1;
				best = Math.max(best, run);
			}
			return [
				{
					total_workouts: sessions.length,
					total_volume: sessions.reduce(
						(sum, session) => sum + Number(session.total_volume ?? 0),
						0,
					),
					best_streak: best,
					pr_count: state.personalRecords.filter((record) => !record.deleted_at)
						.length,
				},
			];
		}

		// Progress reads. The SPA fetches these as RPCs (POST /rest/v1/rpc/<name>);
		// the table-name switch below never sees them. Newest-first, matching the
		// SQL, so a truncated page drops the OLDEST points (F-034).
		const progressRowsForProfile = () =>
			(state.exerciseProgress as Array<Record<string, unknown>>).filter(
				(row) => !profileId || String(row.local_profile_id ?? "") === profileId,
			);

		if (fn === "exercise_names") {
			return [
				...new Set(
					progressRowsForProfile().map((row) => String(row.exercise_name)),
				),
			].sort();
		}

		if (fn === "exercise_progress_series") {
			const exercise = args.p_exercise as string | undefined;
			const limit = Math.min(Math.max(Number(args.p_limit ?? 200), 1), 1000);
			return progressRowsForProfile()
				.filter((row) => !exercise || String(row.exercise_name) === exercise)
				.sort((a, b) =>
					String(b.recorded_at).localeCompare(String(a.recorded_at)),
				)
				.slice(0, limit);
		}

		if (fn === "exercise_progress_series_many") {
			// One row per exercise carrying that exercise's newest rows as a
			// nested array — the shape `progressGroupSchema` parses.
			const limitPer = Math.min(
				Math.max(Number(args.p_limit_per_exercise ?? 200), 1),
				1000,
			);
			const byName = new Map<string, Array<Record<string, unknown>>>();
			for (const row of progressRowsForProfile()) {
				const name = String(row.exercise_name);
				const existing = byName.get(name) ?? [];
				existing.push(row);
				byName.set(name, existing);
			}
			return [...byName.entries()].map(([exercise_name, rows]) => {
				const sorted = rows.sort((a, b) =>
					String(b.recorded_at).localeCompare(String(a.recorded_at)),
				);
				return {
					exercise_name,
					latest_recorded_at: String(
						sorted[0]?.recorded_at ?? new Date().toISOString(),
					),
					rows: sorted.slice(0, limitPer),
				};
			});
		}

		return [];
	};

	const completeLatestSync = (provider: IntegrationProvider) => {
		const syncItem = [...state.syncQueue]
			.reverse()
			.find((item) => item.provider === provider);

		if (syncItem) {
			syncItem.status = "completed";
			syncItem.error_message = null;
			syncItem.completed_at = new Date().toISOString();
		}

		const integration = state.integrations.find(
			(item) => item.provider === provider,
		);
		if (integration) {
			integration.status = "connected";
			integration.error_message = null;
			integration.last_sync_at = new Date().toISOString();
		}
	};

	await page.route(`${E2E_SUPABASE_URL}/**`, async (route) => {
		const request = route.request();
		const url = new URL(request.url());
		const pathname = url.pathname;
		const method = request.method();

		if (pathname === "/auth/v1/logout") {
			await route.fulfill({ status: 204, body: "" });
			return;
		}

		if (pathname.startsWith("/functions/v1/")) {
			const functionName = pathname.split("/").pop();
			const rawBody = request.postData();
			const body = rawBody ? JSON.parse(rawBody) : {};

			if (functionName === "disconnect-integration") {
				const provider = body.provider as IntegrationProvider;
				state.integrations = state.integrations.map((integration) =>
					integration.provider === provider
						? {
								...integration,
								status: "disconnected",
								connected_at: null,
								provider_user_id: null,
								error_message: null,
							}
						: integration,
				);
				state.syncQueue = state.syncQueue.map((item) =>
					item.provider === provider &&
					["pending", "processing"].includes(item.status)
						? {
								...item,
								status: "failed",
								error_message: "Integration disconnected by user",
								completed_at: new Date().toISOString(),
							}
						: item,
				);
				await route.fulfill({
					status: 200,
					contentType: "application/json",
					body: JSON.stringify({ success: true }),
				});
				return;
			}

			if (functionName === "strava-sync" || functionName === "fitbit-sync") {
				completeLatestSync(
					functionName.replace("-sync", "") as IntegrationProvider,
				);
				await route.fulfill({
					status: 200,
					contentType: "application/json",
					body: JSON.stringify({ success: true, synced: 1 }),
				});
				return;
			}

			if (functionName === "hevy-sync") {
				const timestamp = new Date().toISOString();
				const existing = state.integrations.find(
					(integration) => integration.provider === "hevy",
				);

				if (body.api_key && !existing) {
					state.integrations.push({
						id: nextId("integration"),
						user_id: userId,
						provider: "hevy",
						provider_user_id: null,
						connected_at: timestamp,
						last_sync_at: timestamp,
						status: "connected",
						error_message: null,
					});
				}

				if (body.sync_type === "manual") {
					completeLatestSync("hevy");
				}

				await route.fulfill({
					status: 200,
					contentType: "application/json",
					body: JSON.stringify({ success: true, imported: 1 }),
				});
				return;
			}

			// Data sharing: the one write path for webhook endpoints. Mirrors the
			// Edge Function's contract closely enough for the UI: the tier gate
			// (402 below FLAME, except delete and a pause-only update), the
			// one-time secret, and a test delivery written to the log.
			if (functionName === "webhook-endpoints") {
				const respond = (status: number, payload: unknown) =>
					route.fulfill({
						status,
						contentType: "application/json",
						body: JSON.stringify(payload),
					});
				const pauseOnly =
					body.action === "update" &&
					body.status === "paused" &&
					Object.keys(body).every((key) =>
						["action", "endpointId", "status"].includes(key),
					);
				const tier = state.subscription?.tier ?? "FREE";
				const flame = tier === "FLAME" || tier === "INFERNO";
				if (body.action !== "delete" && !pauseOnly && !flame) {
					await respond(402, {
						error: "subscription_required",
						message: "This feature requires FLAME.",
						requiredTier: "FLAME",
						currentTier: tier,
					});
					return;
				}
				const timestamp = new Date().toISOString();

				if (body.action === "create") {
					if (!String(body.url).startsWith("https://")) {
						await respond(400, {
							error: "url_not_https",
							message: "The URL must start with https://.",
						});
						return;
					}
					const created = {
						id: nextId("endpoint"),
						user_id: userId,
						label: body.label,
						url: body.url,
						scopes: body.scopes,
						status: "active",
						disabled_reason: null,
						custom_header_name: body.customHeader?.name ?? null,
						signing_key_hint: "e2e1",
						consecutive_failures: 0,
						last_success_at: null,
						last_failure_at: null,
						created_at: timestamp,
						updated_at: timestamp,
					};
					state.webhookEndpoints.push(created);
					await respond(201, {
						endpoint: created,
						signingSecret: "whsec_e2e-test-only-shown-once-1",
					});
					return;
				}

				const endpoint = state.webhookEndpoints.find(
					(row) => row.id === body.endpointId,
				);
				if (!endpoint) {
					await respond(404, {
						error: "endpoint_not_found",
						message: "Endpoint not found.",
					});
					return;
				}
				if (body.action === "delete") {
					state.webhookEndpoints = state.webhookEndpoints.filter(
						(row) => row.id !== body.endpointId,
					);
					await respond(200, { deleted: true });
					return;
				}
				if (body.action === "update") {
					if (body.label !== undefined) endpoint.label = body.label;
					if (body.url !== undefined) endpoint.url = body.url;
					if (body.scopes !== undefined) endpoint.scopes = body.scopes;
					if (body.status === "paused" && endpoint.status === "active") {
						endpoint.status = "paused";
						endpoint.disabled_reason = "user_paused";
					}
					if (body.status === "active") {
						endpoint.status = "active";
						endpoint.disabled_reason = null;
					}
					endpoint.updated_at = timestamp;
					await respond(200, { endpoint });
					return;
				}
				if (body.action === "test") {
					state.webhookDeliveries.unshift({
						id: nextId("delivery"),
						endpoint_id: endpoint.id,
						user_id: userId,
						entity: "ping",
						entity_id: "ping",
						event_type: "ping",
						status: "delivered",
						attempt_count: 1,
						next_attempt_at: timestamp,
						last_status_code: 200,
						last_error_code: null,
						duration_ms: 42,
						created_at: timestamp,
						finished_at: timestamp,
					});
					await respond(200, {
						delivered: true,
						statusCode: 200,
						errorCode: null,
						durationMs: 42,
					});
					return;
				}
				if (body.action === "rotate_secret") {
					endpoint.signing_key_hint = "e2e2";
					await respond(200, {
						endpoint,
						signingSecret: "whsec_e2e-test-only-shown-once-2",
					});
					return;
				}
				await respond(200, { enqueued: 0 });
				return;
			}

			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({ success: true }),
			});
			return;
		}

		if (!pathname.startsWith("/rest/v1/")) {
			await route.fulfill({ status: 404, body: "" });
			return;
		}

		if (pathname.startsWith("/rest/v1/rpc/")) {
			const fn = pathname.split("/").pop() ?? "";
			const rawBody = request.postData();
			const args = rawBody ? JSON.parse(rawBody) : {};
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify(rpcResult(fn, args)),
			});
			return;
		}

		const table = pathname.split("/").pop();

		switch (table) {
			case "subscriptions": {
				await route.fulfill({
					status: 200,
					contentType: "application/json",
					body: JSON.stringify(state.subscription),
				});
				return;
			}
			case "user_onboarding": {
				await route.fulfill({
					status: 200,
					contentType: "application/json",
					body: JSON.stringify(state.onboarding),
				});
				return;
			}
			case "workout_sessions": {
				const sessions = filterRows(state.workoutSessions, url);
				if (method === "HEAD") {
					await respondCount(route, sessions.length);
					return;
				}

				// Emulate PostgREST resource embedding for the session detail /
				// comparison select: `*, exercises(*, sets(*[, rep_summaries(...)]))`.
				// Embedded rows are ordered ONLY by the `exercises.order` /
				// `exercises.sets.order` params (as PostgREST does); a request that
				// embeds without them is rejected so a dropped or misnamed
				// `referencedTable` order fails the e2e instead of passing silently.
				const select = url.searchParams.get("select") ?? "";
				if (select.includes("exercises(")) {
					const embedSets = select.includes("sets(");
					const embedReps = select.includes("rep_summaries(");
					const exerciseOrder = url.searchParams.get("exercises.order");
					const setOrder = url.searchParams.get("exercises.sets.order");
					if (!exerciseOrder || (embedSets && !setOrder)) {
						await route.fulfill({
							status: 400,
							contentType: "application/json",
							body: JSON.stringify({
								code: "E2E_MOCK",
								message:
									"embedded exercises/sets requested without exercises.order / exercises.sets.order",
							}),
						});
						return;
					}
					const embedded = sessions.map((session) => ({
						...session,
						exercises: sortByOrderParam(
							state.exercises.filter(
								(exercise) => exercise.session_id === session.id,
							),
							exerciseOrder,
						).map((exercise) =>
							embedSets
								? {
										...exercise,
										sets: sortByOrderParam(
											state.sets.filter(
												(set) => set.exercise_id === exercise.id,
											),
											setOrder,
										).map((set) =>
											embedReps
												? {
														...set,
														rep_summaries: state.repSummaries.filter(
															(rep) => rep.set_id === set.id,
														),
													}
												: set,
										),
									}
								: exercise,
						),
					}));
					await respondRows(route, embedded, request.headers().accept);
					return;
				}

				await respondRows(route, sessions, request.headers().accept);
				return;
			}
			case "exercises": {
				const exercises = filterRows(state.exercises, url);
				await respondRows(route, exercises, request.headers().accept);
				return;
			}
			case "sets": {
				const sets = filterRows(state.sets, url);
				await respondRows(route, sets, request.headers().accept);
				return;
			}
			// RPC (POST /rest/v1/rpc/<name>). The portal reads personal records
			// newest-first through `personal_record_history` keyset pages.
			case "personal_record_history": {
				const history = [...state.personalRecords].sort((a, b) =>
					String(b.achieved_at).localeCompare(String(a.achieved_at)),
				);
				await respondRows(route, history, request.headers().accept);
				return;
			}
			case "exercise_names":
			case "exercise_progress_series":
			case "exercise_progress_series_many": {
				await route.fulfill({
					status: 200,
					contentType: "application/json",
					body: JSON.stringify([]),
				});
				return;
			}
			case "personal_records": {
				const records = filterRows(state.personalRecords, url);
				if (method === "HEAD") {
					await respondCount(route, records.length);
					return;
				}

				await respondRows(route, records, request.headers().accept);
				return;
			}
			case "exercise_progress": {
				const rows = filterRows(state.exerciseProgress, url);
				await respondRows(route, rows, request.headers().accept);
				return;
			}
			case "session_phase_statistics": {
				const rows = filterRows(state.phaseStatistics, url);
				await respondRows(route, rows, request.headers().accept);
				return;
			}
			case "challenge_participants": {
				await respondCount(route, 0);
				return;
			}
			case "shared_routines":
			case "shared_cycles": {
				await route.fulfill({
					status: 200,
					contentType: "application/json",
					body: JSON.stringify([]),
				});
				return;
			}
			case "community_comments": {
				await respondCount(route, 0);
				return;
			}
			case "user_integrations": {
				await route.fulfill({
					status: 200,
					contentType: "application/json",
					body: JSON.stringify(state.integrations),
				});
				return;
			}
			case "external_activities": {
				if (method === "POST") {
					const rawBody = request.postData();
					const rows = rawBody ? JSON.parse(rawBody) : [];
					const items = Array.isArray(rows) ? rows : [rows];
					for (const item of items) {
						state.activities.push({
							id: nextId("activity"),
							raw_data: {},
							synced_at: new Date().toISOString(),
							avg_heart_rate: null,
							max_heart_rate: null,
							elevation_gain_meters: null,
							...item,
						});
					}
					await route.fulfill({
						status: 201,
						contentType: "application/json",
						body: JSON.stringify(state.activities),
					});
					return;
				}

				await route.fulfill({
					status: 200,
					contentType: "application/json",
					body: JSON.stringify(state.activities),
				});
				return;
			}
			case "sync_queue": {
				if (method === "POST") {
					const rawBody = request.postData();
					const payload = rawBody ? JSON.parse(rawBody) : {};
					const row = {
						id: nextId("sync"),
						user_id: payload.user_id ?? userId,
						provider: payload.provider,
						sync_type: payload.sync_type ?? "manual",
						status: payload.status ?? "pending",
						error_message: null,
						created_at: new Date().toISOString(),
						started_at: null,
						completed_at: null,
						retry_count: 0,
					} satisfies SyncQueueRow;
					state.syncQueue.unshift(row);

					await route.fulfill({
						status: 201,
						contentType: "application/json",
						body: request
							.headers()
							.accept?.includes("application/vnd.pgrst.object+json")
							? JSON.stringify({ id: row.id })
							: JSON.stringify([row]),
					});
					return;
				}

				// Honor status/user filters and the activity-list limit. The portal
				// counts pending/processing with a status filter and loads the
				// latest 10 rows separately; returning the whole queue for both
				// would make the active count include finished rows.
				let rows = filterRows(state.syncQueue, url);
				if (method === "HEAD") {
					await respondCount(route, rows.length);
					return;
				}
				const order = url.searchParams.get("order");
				if (order) {
					const [column, direction] = order.split(",")[0].split(".");
					const sign = direction === "desc" ? -1 : 1;
					rows = [...rows].sort((a, b) => {
						const av = String(a[column as keyof SyncQueueRow] ?? "");
						const bv = String(b[column as keyof SyncQueueRow] ?? "");
						return sign * av.localeCompare(bv);
					});
				}
				const limitParam = url.searchParams.get("limit");
				if (limitParam !== null) {
					const limit = Number(limitParam);
					if (Number.isFinite(limit) && limit >= 0) {
						rows = rows.slice(0, limit);
					}
				}
				await route.fulfill({
					status: 200,
					contentType: "application/json",
					body: JSON.stringify(rows),
				});
				return;
			}
			case "webhook_endpoints": {
				await route.fulfill({
					status: 200,
					contentType: "application/json",
					body: JSON.stringify(state.webhookEndpoints),
				});
				return;
			}
			case "webhook_deliveries": {
				const endpointId = url.searchParams
					.get("endpoint_id")
					?.replace(/^eq\./, "");
				await route.fulfill({
					status: 200,
					contentType: "application/json",
					body: JSON.stringify(
						state.webhookDeliveries.filter(
							(row) => !endpointId || row.endpoint_id === endpointId,
						),
					),
				});
				return;
			}
			default: {
				await route.fulfill({
					status: 200,
					contentType: "application/json",
					body: JSON.stringify([]),
				});
			}
		}
	});

	return state;
}
