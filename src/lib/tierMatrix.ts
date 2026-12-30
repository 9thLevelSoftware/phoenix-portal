import type { SubscriptionTier } from "@/lib/subscription-entitlement";

/** Plans on sale. INFERNO is retired and ranks above FLAME, so it passes. */
type PaidTier = Exclude<SubscriptionTier, "FREE" | "INFERNO">;

/**
 * Minimum subscription tier per portal feature. `src/app/routes/index.tsx`
 * reads every route gate from this map, the session-replay gate
 * (`session-replay/SessionReplay.tsx`) and the biomechanics gates
 * inside Analytics (`analytics/PerformanceTab.tsx`,
 * `analytics/MobilePerformanceTab.tsx`) read from it, and
 * `src/lib/__tests__/pricing-tier-matrix.test.ts` checks they all agree.
 *
 * Most route gates are UX only. What the server enforces:
 *   - EMBER: cloud sync (mobile-sync-push / mobile-sync-pull) and workout,
 *     record and profile writes (RLS).
 *   - FLAME: writes to community, sharing, challenges, follows, saved items,
 *     integrations, the sync queue and portal routine / cycle authoring (RLS,
 *     20260920000900_flame_write_policies.sql), the import RPCs, OAuth start
 *     (initiate-oauth) and the integration sync / rankings Edge Functions.
 *     Routines and cycles pushed from mobile stay EMBER (service-role push).
 *     Data sharing (outbound webhooks) is FLAME in the `webhook-endpoints`
 *     Edge Function and again in SQL when deliveries are claimed; it has no
 *     route of its own (Profile > Settings), and pausing or deleting an
 *     endpoint is deliberately allowed below FLAME.
 *     The force-curve and biomechanics DATA is FLAME too: rep_telemetry (and
 *     the telemetry_points view), vbt_assessments, session_phase_statistics
 *     and exercise_signatures are SELECT-gated in RLS
 *     (20261230210000_two_plans_flame_unlocks_biomechanics.sql). The GDPR
 *     export is unaffected (export-user-data reads with the service role).
 *     Unlimited active goals are FLAME (check_goal_limit); EMBER has 3.
 *   - Analytics, compare and session replay itself stay browser-gated: they
 *     are computed from data the user can already read.
 */
export const FEATURE_MIN_TIER = {
	dashboard: "EMBER",
	history: "EMBER",
	goals: "EMBER",
	recovery: "EMBER",
	analytics: "FLAME",
	challenges: "FLAME",
	community: "FLAME",
	leaderboard: "FLAME",
	routines: "FLAME",
	cycles: "FLAME",
	compare: "FLAME",
	integrations: "FLAME",
	dataSharing: "FLAME",
	sessionReplay: "FLAME",
	biomechanics: "FLAME",
} as const satisfies Record<string, PaidTier>;

export type GatedFeature = keyof typeof FEATURE_MIN_TIER;
