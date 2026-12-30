export const queryKeys = {
	exercises: {
		all: ["exercises"] as const,
		catalog: (filters?: { muscleGroup?: string; search?: string }) =>
			[...queryKeys.exercises.all, "catalog", filters] as const,
	},
	workouts: {
		all: ["workouts"] as const,
		list: (userId: string, profileId?: string | null) =>
			[...queryKeys.workouts.all, "list", userId, profileId ?? "all"] as const,
		infinite: (userId: string, profileId?: string | null) =>
			[
				...queryKeys.workouts.all,
				"infinite",
				userId,
				profileId ?? "all",
			] as const,
		streak: (userId: string) =>
			[...queryKeys.workouts.all, "streak", userId] as const,
		detail: (userId: string, sessionId: string) =>
			[...queryKeys.workouts.all, "detail", userId, sessionId] as const,
		review: (userId: string, sessionId: string) =>
			[...queryKeys.workouts.all, "review", userId, sessionId] as const,
		comparison: (userId: string, sessionAId: string, sessionBId: string) =>
			[
				...queryKeys.workouts.all,
				"comparison",
				userId,
				sessionAId,
				sessionBId,
			] as const,
	},
	records: {
		all: ["records"] as const,
		byUser: (userId: string, profileId?: string | null) =>
			[...queryKeys.records.all, userId, profileId ?? "all"] as const,
	},
	analytics: {
		all: ["analytics"] as const,
		summary: (userId: string, period: string, profileId?: string | null) =>
			[
				...queryKeys.analytics.all,
				"summary",
				userId,
				period,
				profileId ?? "all",
			] as const,
		bodyIntelligence: (
			userId: string,
			days: number,
			profileId?: string | null,
		) =>
			[
				...queryKeys.analytics.all,
				"body-intelligence",
				userId,
				String(days),
				profileId ?? "all",
			] as const,
		phaseStats: (userId: string, period: string, profileId?: string | null) =>
			[
				...queryKeys.analytics.all,
				"phase-stats",
				userId,
				period,
				profileId ?? "all",
			] as const,
		// Profile top exercises and the analytics muscle chart share this entry.
		// It stays under `analytics` so the existing sync invalidation of
		// `queryKeys.analytics.all` refreshes both screens.
		exerciseFrequency: (userId: string, profileId?: string | null) =>
			[
				...queryKeys.analytics.all,
				"exercise-frequency",
				userId,
				profileId ?? "all",
			] as const,
	},
	routines: {
		all: ["routines"] as const,
		byUser: (userId: string, profileId?: string | null) =>
			[...queryKeys.routines.all, userId, profileId ?? "all"] as const,
		detail: (userId: string, routineId: string) =>
			[...queryKeys.routines.all, "detail", userId, routineId] as const,
	},
	subscription: {
		all: ["subscription"] as const,
		byUser: (userId: string) =>
			[...queryKeys.subscription.all, userId] as const,
	},
	cycles: {
		all: ["cycles"] as const,
		byUser: (userId: string, profileId?: string | null) =>
			[...queryKeys.cycles.all, userId, profileId ?? "all"] as const,
		detail: (userId: string, cycleId: string) =>
			[...queryKeys.cycles.all, "detail", userId, cycleId] as const,
	},
	telemetry: {
		all: ["telemetry"] as const,
		bySet: (userId: string, setId: string) =>
			[...queryKeys.telemetry.all, "set", userId, setId] as const,
		repSummaries: (userId: string, setId: string) =>
			[...queryKeys.telemetry.all, "rep-summaries", userId, setId] as const,
	},
	progress: {
		all: ["progress"] as const,
		exercises: (userId: string, profileId?: string | null) =>
			[
				...queryKeys.progress.all,
				"exercises",
				userId,
				profileId ?? "all",
			] as const,
		byExercise: (
			userId: string,
			exerciseName: string,
			profileId?: string | null,
		) =>
			[
				...queryKeys.progress.all,
				userId,
				exerciseName,
				profileId ?? "all",
			] as const,
		summary: (userId: string, period: string, profileId?: string | null) =>
			[
				...queryKeys.progress.all,
				"summary",
				userId,
				period,
				profileId ?? "all",
			] as const,
	},
	replay: {
		all: ["replay"] as const,
		session: (userId: string, sessionId: string) =>
			[...queryKeys.replay.all, "session", userId, sessionId] as const,
		telemetry: (userId: string, setId: string) =>
			[...queryKeys.replay.all, "telemetry", userId, setId] as const,
	},
	integrations: {
		all: ["integrations"] as const,
		byUser: (userId: string) =>
			[...queryKeys.integrations.all, userId] as const,
		external: (userId: string) =>
			[...queryKeys.integrations.all, "external", userId] as const,
		// Nested under `external` so invalidating the activity list also
		// refreshes the bounded analytics chart read.
		externalChart: (userId: string) =>
			[...queryKeys.integrations.external(userId), "chart"] as const,
		syncQueue: (userId: string) =>
			[...queryKeys.integrations.all, "sync-queue", userId] as const,
		// Nested under `syncQueue` so invalidating the activity list also
		// refreshes the status-filtered active count.
		syncQueueActive: (userId: string) =>
			[...queryKeys.integrations.syncQueue(userId), "active"] as const,
	},
	dataSharing: {
		all: ["data-sharing"] as const,
		endpoints: (userId: string) =>
			[...queryKeys.dataSharing.all, "endpoints", userId] as const,
		// Nested under `endpoints` so one invalidation after any write refreshes
		// the endpoint list and every open delivery log.
		deliveries: (userId: string, endpointId: string) =>
			[
				...queryKeys.dataSharing.endpoints(userId),
				"deliveries",
				endpointId,
			] as const,
	},
	comments: {
		all: ["comments"] as const,
		byItem: (itemId: string) => [...queryKeys.comments.all, itemId] as const,
	},
	community: {
		all: ["community"] as const,
		feed: (params: {
			tab: string;
			sort: string;
			filters?: Record<string, string>;
			search?: string;
			userId?: string;
		}) => [...queryKeys.community.all, "feed", params] as const,
		detail: (itemType: "routine" | "cycle", itemId: string) =>
			[...queryKeys.community.all, "detail", itemType, itemId] as const,
		creators: {
			all: [...["community"], "creators"] as const,
			featured: () =>
				[...queryKeys.community.creators.all, "featured"] as const,
			profile: (userId: string) =>
				[...queryKeys.community.creators.all, userId] as const,
		},
		blocks: (userId: string) =>
			[...queryKeys.community.all, "blocks", userId] as const,
		saves: (userId: string) =>
			[...queryKeys.community.all, "saves", userId] as const,
		votes: (userId: string) =>
			[...queryKeys.community.all, "votes", userId] as const,
		follows: (followerId: string, followedId: string) =>
			[...queryKeys.community.all, "follows", followerId, followedId] as const,
	},
	challenges: {
		all: ["challenges"] as const,
		list: () => [...queryKeys.challenges.all, "list"] as const,
		detail: (id: string) => [...queryKeys.challenges.all, id] as const,
	},
	onboarding: {
		all: ["onboarding"] as const,
		byUser: (userId: string) => [...queryKeys.onboarding.all, userId] as const,
	},
	goals: {
		all: ["goals"] as const,
		byUser: (userId: string) => [...queryKeys.goals.all, userId] as const,
	},
	recovery: {
		all: ["recovery"] as const,
		score: (userId: string, profileId?: string | null) =>
			[...queryKeys.recovery.all, "score", userId, profileId ?? "all"] as const,
		wearable: (userId: string) =>
			[...queryKeys.recovery.all, "wearable", userId] as const,
	},
	profile: {
		all: ["profile"] as const,
		byUser: (userId: string) => [...queryKeys.profile.all, userId] as const,
		stats: (userId: string, profileId?: string | null) =>
			[...queryKeys.profile.all, "stats", userId, profileId ?? "all"] as const,
		badges: (userId: string) =>
			[...queryKeys.profile.all, "badges", userId] as const,
		rpg: (userId: string) => [...queryKeys.profile.all, "rpg", userId] as const,
		gamification: (userId: string) =>
			[...queryKeys.profile.all, "gamification", userId] as const,
	},
	insights: {
		all: ["insights"] as const,
		byUser: (userId: string, period: string) =>
			[...queryKeys.insights.all, userId, period] as const,
	},
	benchmarks: {
		all: ["benchmarks"] as const,
	},
	leaderboard: {
		all: ["leaderboard"] as const,
		global: () => [...queryKeys.leaderboard.all, "global"] as const,
		weekly: (week: string) =>
			[...queryKeys.leaderboard.all, "weekly", week] as const,
		userRank: (userId: string) =>
			[...queryKeys.leaderboard.all, "user", userId] as const,
	},
	localProfiles: {
		all: ["localProfiles"] as const,
		byUser: (userId: string) =>
			[...queryKeys.localProfiles.all, userId] as const,
	},
} as const;
