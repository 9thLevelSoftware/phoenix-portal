// SINGLE SOURCE OF TRUTH for tier pricing. Do NOT hardcode prices elsewhere.
// All components displaying prices should import from this module.
// Only plans on sale belong here. INFERNO was folded into FLAME (2026-12-30);
// the tier value stays valid for any subscription still on it.

import type { SubscriptionTier } from "@/hooks/useSubscription";

export interface TierPricing {
	name: string;
	tier: SubscriptionTier;
	monthlyPrice: string;
	annualPrice: string;
	annualMonthly: string;
	paddleMonthlyPriceId: string;
	paddleAnnualPriceId: string;
	features: string[];
	comingSoon?: boolean;
}

export const TIER_PRICING: TierPricing[] = [
	{
		name: "Ember",
		tier: "EMBER",
		monthlyPrice: "$5",
		annualPrice: "$49",
		annualMonthly: "$4.08",
		paddleMonthlyPriceId:
			import.meta.env.VITE_PADDLE_EMBER_MONTHLY_PRICE_ID ?? "",
		paddleAnnualPriceId:
			import.meta.env.VITE_PADDLE_EMBER_ANNUAL_PRICE_ID ?? "",
		features: [
			"Cloud sync & backup",
			"Restore workouts across devices",
			"Workout history, dashboard & personal records",
			"Session detail, recovery & up to 3 goals",
		],
	},
	{
		name: "Flame",
		tier: "FLAME",
		monthlyPrice: "$15",
		annualPrice: "$149",
		annualMonthly: "$12.42",
		paddleMonthlyPriceId:
			import.meta.env.VITE_PADDLE_FLAME_MONTHLY_PRICE_ID ?? "",
		paddleAnnualPriceId:
			import.meta.env.VITE_PADDLE_FLAME_ANNUAL_PRICE_ID ?? "",
		features: [
			"Everything in Ember",
			"Analytics: trends, compare, force curves & session replay",
			"Workout review with suggested weights",
			"Build routines & cycles in the portal",
			"Community: share routines & cycles, challenges & leaderboards",
			"Biomechanics: velocity zones, range of motion, form & muscle recovery",
			"Training recommendations & unlimited goals",
			"Integrations (Strava, Hevy, Liftosaur)",
			"Data sharing: send your own data to an endpoint you choose (webhooks)",
		],
	},
];
