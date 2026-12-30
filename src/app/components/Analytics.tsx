import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import {
	Activity,
	AlertCircle,
	Download,
	Dumbbell,
	Flame,
	Target,
	TrendingDown,
	TrendingUp,
	Zap,
} from "lucide-react";
import { motion } from "motion/react";
import { lazy, Suspense, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { toast } from "sonner";
import { DataFreshnessStrip } from "@/app/components/analytics/DataFreshnessStrip";
import { useChartColors } from "@/app/components/charts/shared/ChartTheme";
import { ECHARTS_GRID } from "@/app/components/charts/shared/EChartsTheme";
import type { InsightItem } from "@/app/components/InsightsFeed";
import { PageShell } from "@/app/components/PageShell";
import { Badge } from "@/app/components/ui/badge";
import { Button } from "@/app/components/ui/button";
import { Card } from "@/app/components/ui/card";
import { EmptyState } from "@/app/components/ui/empty-state";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/app/components/ui/select";
import {
	ChartSkeleton,
	Skeleton,
	StatCardSkeleton,
} from "@/app/components/ui/skeleton";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@/app/components/ui/tabs";
import { useAuth } from "@/app/hooks/useAuth";
import { useBodyMuscleAnalytics } from "@/hooks/useBodyMuscleAnalytics";
import { PHOENIX } from "@/lib/colors";
import { getExerciseProfile } from "@/lib/exercise-muscles";
import { downloadCSV } from "@/lib/export/csv";
import { buildFreshnessState } from "@/lib/freshness";
import {
	generateInsights as runInsightRules,
	type TrainingInsight,
} from "@/lib/insights";
import { buildProgressionWorkbenchModel } from "@/lib/progression-workbench";
import type { Recommendation } from "@/lib/recommendations";
import {
	generateSraRecommendations,
	generateVolumeRecommendations,
	mergeRecommendations,
} from "@/lib/recommendations";
import type { MuscleRecovery } from "@/lib/sra-recovery";
import { computeSraStatus } from "@/lib/sra-recovery";
import { withAlpha } from "@/lib/theme-tokens";
import { calculateRTL, classifyTrainingLoad } from "@/lib/training-load";
import {
	convertWeight,
	convertWeightFromUnit,
	formatVolume,
	isWeightUnit,
	type WeightUnit,
} from "@/lib/units";
import type { ExerciseSessionData } from "@/lib/volume-landmarks";
import { computeWeeklyVolume } from "@/lib/volume-landmarks";
import {
	WORKOUT_PHASE_FILTERS,
	type WorkoutPhaseFilter,
} from "@/lib/workout-phases";
import {
	muscleGroupOptions,
	periodToDays,
	phaseStatisticsTrendOptions,
	strengthProgressOptions,
	volumeComparisonOptions,
	volumeTrendOptions,
} from "@/queries/analytics";
import { bodyIntelligenceOptions } from "@/queries/body-intelligence";
import { dashboardFreshnessOptions } from "@/queries/freshness";
import { insightsOptions } from "@/queries/insights";
import { externalActivitiesChartOptions } from "@/queries/integrations";
import { profileOptions } from "@/queries/profile";
import { progressionWorkbenchOptions } from "@/queries/progress";
import { personalRecordsOptions } from "@/queries/records";
import { useProfileFilterStore } from "@/stores/useProfileFilterStore";
import {
	buildPhaseMetricSummary,
	type PhaseMetricPair,
} from "./analytics/phaseStatisticsTransforms";
import {
	buildMobileStrengthPhaseData,
	buildStrengthPhaseSeries,
	buildStrengthPhaseSummary,
} from "./analytics/strengthPhaseTransforms";

// Lazy-loaded tab components for code splitting (desktop)
const OverviewTab = lazy(
	() => import("@/app/components/analytics/OverviewTab"),
);
const ProgressTab = lazy(
	() => import("@/app/components/analytics/ProgressTab"),
);
const BodyTab = lazy(() => import("@/app/components/analytics/BodyTab"));
const PerformanceTab = lazy(
	() => import("@/app/components/analytics/PerformanceTab"),
);
const RecordsTab = lazy(() => import("@/app/components/analytics/RecordsTab"));

// Lazy-loaded tab components for code splitting (mobile)
const MobileOverviewTab = lazy(
	() => import("@/app/components/analytics/MobileOverviewTab"),
);
const MobileProgressTab = lazy(
	() => import("@/app/components/analytics/MobileProgressTab"),
);
const MobileBodyTab = lazy(
	() => import("@/app/components/analytics/MobileBodyTab"),
);
const MobilePerformanceTab = lazy(
	() => import("@/app/components/analytics/MobilePerformanceTab"),
);

function AnalyticsTabSkeleton() {
	return (
		<div className="space-y-6">
			<ChartSkeleton />
			<div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
				<ChartSkeleton />
				<ChartSkeleton />
			</div>
		</div>
	);
}

// CSS variables, not resolved values: this map is built once at module load,
// so resolved colours would stay on whichever theme was active then. SVG and
// DOM styles take var() directly and EChartsWrapper resolves it per theme.
const MUSCLE_GROUP_COLORS: Record<string, string> = {
	Chest: "var(--chart-1)",
	Back: "var(--destructive)",
	Legs: "var(--chart-3)",
	Shoulders: "var(--chart-4)",
	Arms: "var(--chart-2)",
	Core: "var(--chart-6)",
};

// Legacy `?tab=` aliases. `biomechanics` still opens Performance;
// `/biomechanics` redirects straight to `?tab=performance`.
const TAB_MIGRATION: Record<string, string> = {
	strength: "progress",
	insights: "progress",
	external: "overview",
	biomechanics: "performance",
};

const VALID_TABS = ["overview", "progress", "body", "performance", "records"];

// UI period labels ("7D", "30D", …) to analytics query period keys ("1w", "4w", …).
function uiPeriodToQueryPeriod(timePeriod: string): string {
	switch (timePeriod) {
		case "7D":
			return "1w";
		case "30D":
			return "4w";
		case "90D":
			return "12w";
		case "1Y":
			return "52w";
		case "ALL":
			return "all";
		default:
			return "4w";
	}
}

// Map UI period to insight period format
function periodToInsightPeriod(timePeriod: string): string {
	switch (timePeriod) {
		case "7D":
			return "7d";
		case "30D":
			return "30d";
		case "90D":
			return "90d";
		case "1Y":
			return "1y";
		case "ALL":
			return "all";
		default:
			return "30d";
	}
}

/** A weekly bucket as `session_volume_buckets` returns it (Monday, local). */
interface VolumeBucket {
	week_start: string;
	sessions: number;
	total_volume: number;
}

/**
 * `week_start` is a DATE ("2026-03-02"). Parse its parts instead of letting
 * `new Date(string)` read it as UTC midnight, which would show the previous
 * day in negative-offset zones.
 */
function weekStartLabel(weekStart: string, withYear: boolean): string {
	const [year, month, day] = weekStart.split("-").map(Number);
	return new Date(year, (month ?? 1) - 1, day).toLocaleDateString("en-US", {
		month: "short",
		day: "numeric",
		...(withYear ? { year: "numeric" as const } : {}),
	});
}

/**
 * Map the SQL weekly buckets onto the chart series. Rows stay keyed by
 * `week_start`, so the same calendar week in different years stays distinct on
 * the "ALL" period (the old client-side bucketing keyed weeks by a month+day
 * label and silently merged them).
 */
export function toWeeklyVolumeSeries(buckets: VolumeBucket[], period: string) {
	const withYear = period === "all";
	return buckets.map((bucket) => ({
		key: bucket.week_start,
		date: weekStartLabel(bucket.week_start, withYear),
		volume: Math.round(Number(bucket.total_volume ?? 0)),
		workouts: bucket.sessions ?? 0,
	}));
}

function convertStrengthSeriesPoint(
	point: Record<string, string | number>,
	unit: WeightUnit,
) {
	return Object.fromEntries(
		Object.entries(point).map(([key, value]) => [
			key,
			key === "date" ? value : convertWeight(Number(value), unit),
		]),
	) as Record<string, string | number>;
}

function toNumber(value: unknown): number | undefined {
	return typeof value === "number" && Number.isFinite(value)
		? value
		: undefined;
}

function roundDisplayMetric(value: number, unit: string): number {
	if (isWeightUnit(unit)) {
		return Number(value.toFixed(unit === "lbs" ? 1 : 0));
	}
	return value;
}

function formatMetricText(value: number, unit: string): string {
	if (isWeightUnit(unit)) {
		return `${roundDisplayMetric(value, unit).toLocaleString()} ${unit}`;
	}
	return `${value.toLocaleString()}${unit}`;
}

function normalizeInsightType(value: unknown): InsightItem["type"] {
	return value === "success" ||
		value === "warning" ||
		value === "info" ||
		value === "achievement"
		? value
		: "info";
}

function mapServerInsight(
	item: Record<string, unknown>,
	unit: WeightUnit,
): InsightItem {
	const sourceUnit = item.metric_unit;
	const rawValue = toNumber(item.metric_value);
	const rawDelta = toNumber(item.metric_delta);
	const metricName = item.metric_name;
	const metric =
		typeof metricName === "string" && rawValue !== undefined
			? {
					name: metricName,
					value: isWeightUnit(sourceUnit)
						? roundDisplayMetric(
								convertWeightFromUnit(rawValue, sourceUnit, unit),
								unit,
							)
						: rawValue,
					unit: isWeightUnit(sourceUnit) ? unit : String(sourceUnit ?? ""),
					delta:
						rawDelta !== undefined
							? isWeightUnit(sourceUnit)
								? roundDisplayMetric(
										convertWeightFromUnit(rawDelta, sourceUnit, unit),
										unit,
									)
								: rawDelta
							: undefined,
				}
			: undefined;
	const title = (item.title as string) ?? "";
	const description = (item.description as string) ?? "";
	const normalizedDescription =
		metric && isWeightUnit(metric.unit) && title.startsWith("New PR:")
			? metric.delta !== undefined
				? `You set a personal record on ${metric.name} -- ${formatMetricText(metric.value, metric.unit)} (up ${formatMetricText(metric.delta, metric.unit)} from ${formatMetricText(metric.value - metric.delta, metric.unit)}).`
				: `You set a personal record on ${metric.name} -- ${formatMetricText(metric.value, metric.unit)}.`
			: description;

	return {
		id: (item.id as string) ?? `${title}-${normalizedDescription}`,
		type: normalizeInsightType(item.insight_type ?? item.type),
		title,
		description: normalizedDescription,
		recommendation: item.recommendation as string | undefined,
		metric,
	};
}

/**
 * Loading/error state for the feed. The local fallback reads the insight-period
 * comparison, so while it is the source that query's state is the feed's too;
 * a fresh server batch does not depend on it.
 */
export function insightsFeedState(
	source: "server" | "local",
	server: { pending: boolean; error: boolean },
	fallback: { pending: boolean; error: boolean },
): { pending: boolean; error: boolean } {
	if (source === "server") return server;
	return {
		pending: server.pending || fallback.pending,
		error: server.error || fallback.error,
	};
}

/**
 * KD-14 precedence: the feed shows a FRESH server batch or the browser
 * fallback, never a mix, so the two can never contradict each other and no
 * item can be listed twice.
 *
 * A server row counts only while `expires_at` is in the future.
 * `insightsOptions` already filters on it in SQL; repeating it here means a
 * query result cached across the 36-hour boundary flips to the fallback
 * instead of presenting a stale batch as current, and it keeps the whole rule
 * in one testable place. Server items keep the server row's `id`.
 */
export function selectInsightsFeed(
	serverRows: unknown,
	localInsights: Array<{
		type: Insight["type"];
		title: string;
		description: string;
	}>,
	unit: WeightUnit,
	now: number = Date.now(),
): { items: InsightItem[]; source: "server" | "local" } {
	const fresh = Array.isArray(serverRows)
		? (serverRows as Array<Record<string, unknown>>).filter((item) => {
				const expiresAt = item.expires_at;
				return typeof expiresAt === "string" && Date.parse(expiresAt) > now;
			})
		: [];

	if (fresh.length > 0) {
		return {
			items: fresh.map((item) => mapServerInsight(item, unit)),
			source: "server",
		};
	}

	return {
		items: localInsights.map((i, idx) => ({
			id: `local-${idx}`,
			type:
				i.type === "positive"
					? ("success" as const)
					: i.type === "warning"
						? ("warning" as const)
						: ("info" as const),
			title: i.title,
			description: i.description,
		})),
		source: "local",
	};
}

function getExerciseColors(): [string, string, string] {
	const colors = PHOENIX();
	return [colors.ember, colors.flameRed, colors.gold];
}

interface Insight {
	type: "positive" | "warning" | "neutral";
	title: string;
	description: string;
	icon: typeof TrendingUp;
}

const INSIGHT_ICONS: Record<TrainingInsight["type"], typeof TrendingUp> = {
	success: TrendingUp,
	achievement: Target,
	warning: AlertCircle,
	info: Activity,
};

/**
 * The browser fallback shown while no fresh server batch exists. It runs the
 * SAME rule engine as the scheduled `generate-insights` Edge Function
 * (KD-14 / F-059, `@/lib/insights`), fed the same current-vs-previous period
 * windows, so the two can never disagree on a threshold (NF-38). Inputs the
 * browser does not have here (streaks, PR deltas, plateaus, training load)
 * are left neutral, so those rules stay server-only rather than guessed.
 */
export function buildLocalInsights(
	comparison:
		| {
				current: Array<{ total_volume: number | null }>;
				previous: Array<{ total_volume: number | null }>;
		  }
		| undefined,
	periodDays: number,
	muscleGroupData: Array<{ name: string; value: number }>,
	unit: WeightUnit,
): Insight[] {
	const sum = (rows: Array<{ total_volume: number | null }>) =>
		rows.reduce((total, row) => total + (row.total_volume ?? 0), 0);
	const current = comparison?.current ?? [];
	const shared = runInsightRules(
		{
			currentVolume: sum(current),
			previousVolume: sum(comparison?.previous ?? []),
			muscleGroups: Object.fromEntries(
				muscleGroupData.map((group) => [group.name, group.value]),
			),
			avgSessionsPerWeek:
				periodDays > 0 ? (current.length / periodDays) * 7 : 0,
			currentStreak: 0,
			bestStreak: 0,
			recentPRs: [],
			plateauExercises: [],
			trainingLoadScore: 0,
		},
		unit,
	);
	const insights: Insight[] = shared.map((insight) => ({
		type:
			insight.type === "warning"
				? "warning"
				: insight.type === "info"
					? "neutral"
					: "positive",
		title: insight.title,
		description: insight.description,
		icon: INSIGHT_ICONS[insight.type],
	}));

	// Presentation only, not a rule: never render an empty card.
	if (insights.length === 0) {
		insights.push(
			current.length > 0
				? {
						type: "neutral",
						title: "Nothing Needs Attention",
						description:
							"No volume, balance or consistency flags for this period",
						icon: Activity,
					}
				: {
						type: "neutral",
						title: "Building Your Profile",
						description:
							"Complete more workouts to unlock personalized training insights",
						icon: Activity,
					},
		);
	}

	return insights;
}

// Mobile-specific: the same weekly buckets labelled W1, W2...
function toWeeklyVolumeSeriesMobile(buckets: VolumeBucket[]) {
	return buckets.map((bucket, index) => ({
		key: bucket.week_start,
		date: `W${index + 1}`,
		volume: Math.round(Number(bucket.total_volume ?? 0)),
	}));
}

// CSS variables for the same reason as MUSCLE_GROUP_COLORS above.
const MUSCLE_GROUP_COLORS_MOBILE: Record<string, string> = {
	Chest: "var(--primary)",
	Back: "var(--accent)",
	Legs: "var(--success)",
	Shoulders: "var(--chart-2)",
	Arms: "var(--chart-6)",
	Core: "var(--chart-5)",
};

interface MobileStatCardProps {
	label: string;
	value: string;
	icon: React.ReactNode;
	delta?: { value: number; positive: boolean };
}

function MobileStatCard({ label, value, icon, delta }: MobileStatCardProps) {
	return (
		<Card variant="stat" padding="sm" className="min-w-[120px]">
			<div className="flex flex-col">
				<div className="text-muted-foreground text-xs mb-1">{label}</div>
				<div className="flex items-center justify-between">
					<span className="text-2xl font-bold text-foreground font-data">
						{value}
					</span>
					<div className="text-primary">{icon}</div>
				</div>
				{delta && (
					<div
						className={`text-[10px] flex items-center gap-0.5 mt-1 ${
							delta.positive ? "text-success" : "text-muted-foreground"
						}`}
					>
						{delta.positive ? (
							<TrendingUp className="w-3 h-3" />
						) : (
							<TrendingDown className="w-3 h-3" />
						)}
						{delta.positive ? "+" : ""}
						{delta.value}%
					</div>
				)}
			</div>
		</Card>
	);
}

/** Compute percent delta between two values, returning null if not meaningful */
function percentDelta(current: number, previous: number): number | null {
	if (previous === 0) return current > 0 ? 100 : null;
	return Math.round(((current - previous) / previous) * 100);
}

export function Analytics() {
	// Theme-aware colours; a dependency of the chart options below so the
	// options are rebuilt when the theme changes.
	const chartColors = useChartColors();
	const { user } = useAuth();
	const [timePeriod, setTimePeriod] = useState("30D");
	const [selectedProgressionExercise, setSelectedProgressionExercise] =
		useState<string | null>(null);
	const [searchParams, setSearchParams] = useSearchParams();

	// Resolve legacy `?tab=` aliases (see TAB_MIGRATION). `/biomechanics`
	// already arrives as `performance`.
	const rawTab = searchParams.get("tab") || "overview";
	const activeTab = VALID_TABS.includes(rawTab)
		? rawTab
		: (TAB_MIGRATION[rawTab] ?? "overview");
	const rawPhase = searchParams.get("phase") ?? "all";
	const phaseFilter: WorkoutPhaseFilter = WORKOUT_PHASE_FILTERS.includes(
		rawPhase as WorkoutPhaseFilter,
	)
		? (rawPhase as WorkoutPhaseFilter)
		: "all";
	const setActiveTab = (tab: string) => {
		const nextParams = new URLSearchParams(searchParams);
		nextParams.set("tab", tab);
		setSearchParams(nextParams);
	};
	const setPhaseFilter = (phase: WorkoutPhaseFilter) => {
		const nextParams = new URLSearchParams(searchParams);
		nextParams.set("tab", "progress");
		if (phase === "all") {
			nextParams.delete("phase");
		} else {
			nextParams.set("phase", phase);
		}
		setSearchParams(nextParams);
	};

	const queryPeriod = uiPeriodToQueryPeriod(timePeriod);
	const insightPeriod = periodToInsightPeriod(timePeriod);
	const userId = user?.id ?? "";
	const { activeProfileId } = useProfileFilterStore();
	const { data: profile } = useQuery({
		...profileOptions(userId),
		enabled: !!userId,
	});
	const {
		data: volumeRaw,
		isPending: volumePending,
		isFetching: volumeFetching,
		dataUpdatedAt: volumeUpdatedAt,
		error: volumeError,
		refetch: refetchVolume,
	} = useQuery(volumeTrendOptions(userId, queryPeriod, activeProfileId));
	const {
		data: muscleGroupRaw,
		isPending: musclePending,
		isFetching: muscleFetching,
		dataUpdatedAt: muscleUpdatedAt,
		error: muscleError,
		refetch: refetchMuscle,
	} = useQuery(muscleGroupOptions(userId, activeProfileId));
	const {
		data: strengthRaw,
		isPending: strengthPending,
		isFetching: strengthFetching,
		dataUpdatedAt: strengthUpdatedAt,
		error: strengthError,
		refetch: refetchStrength,
	} = useQuery(strengthProgressOptions(userId, activeProfileId));
	const {
		data: phaseStatsRaw,
		isPending: phaseStatsPending,
		isFetching: phaseStatsFetching,
		dataUpdatedAt: phaseStatsUpdatedAt,
		error: phaseStatsError,
		refetch: refetchPhaseStats,
	} = useQuery(
		phaseStatisticsTrendOptions(userId, queryPeriod, activeProfileId),
	);
	const { data: externalActivities } = useQuery({
		...externalActivitiesChartOptions(userId),
		enabled: !!user,
	});
	// The chart's window (4w = 28 days): totals, deltas, training load,
	// consistency and efficiency all describe the same sessions.
	const { data: volumeComparison } = useQuery({
		...volumeComparisonOptions(userId, queryPeriod, activeProfileId),
		enabled: !!userId,
	});
	// The insight window (30D = 30 days, as generate-insights computes it),
	// used only by the local insight fallback so it agrees with the server.
	const {
		data: insightComparison,
		isPending: insightComparisonPending,
		isError: insightComparisonError,
	} = useQuery({
		...volumeComparisonOptions(userId, insightPeriod, activeProfileId, "fixed"),
		enabled: !!userId,
	});
	const {
		data: insightsData,
		isPending: insightsPending,
		isError: insightsError,
	} = useQuery({
		...insightsOptions(userId, insightPeriod),
		enabled: !!userId,
	});
	const { data: bodyIntelData } = useQuery({
		...bodyIntelligenceOptions(userId, 7, activeProfileId),
		enabled: !!userId,
	});
	const {
		data: progressionWorkbenchData,
		isFetching: progressionFetching,
		dataUpdatedAt: progressionUpdatedAt,
		error: progressionError,
	} = useQuery({
		...progressionWorkbenchOptions(userId, activeProfileId),
		enabled: !!userId,
	});
	// The workbench shares the Records tab's personal-record query, so the two
	// together issue one request for records instead of one each.
	const { data: personalRecords } = useInfiniteQuery(
		personalRecordsOptions(userId, activeProfileId),
	);
	const {
		data: dashboardFreshness,
		isFetching: freshnessFetching,
		dataUpdatedAt: freshnessUpdatedAt,
		error: freshnessError,
	} = useQuery({
		...dashboardFreshnessOptions(userId, activeProfileId),
		enabled: !!userId,
	});
	const unit: WeightUnit = profile?.weight_unit === "lbs" ? "lbs" : "kg";

	const isPending =
		volumePending || musclePending || strengthPending || phaseStatsPending;

	// --- Body Intelligence derived data ---

	// Transform query result to ExerciseSessionData for volume computation
	const exerciseSessionData: ExerciseSessionData[] = useMemo(() => {
		return (bodyIntelData ?? []).map((row) => ({
			name: row.name,
			muscleGroup: row.muscle_group,
			setCount: row.setCount,
		}));
	}, [bodyIntelData]);

	const weeklyVolume = useMemo(
		() => computeWeeklyVolume(exerciseSessionData),
		[exerciseSessionData],
	);
	// The body-muscle map is ~1.7 MB, so it is fetched only once the Body tab
	// opens. The tab's own chunk loads in parallel and renders immediately;
	// only its heatmap section waits for (or reports failure of) the map.
	const { analytics: bodyMuscleAnalytics, failed: bodyMuscleMapFailed } =
		useBodyMuscleAnalytics(activeTab === "body");
	const bodyMuscleModel = useMemo(
		() =>
			bodyMuscleAnalytics
				? bodyMuscleAnalytics.buildBodyMuscleFocusModel(bodyIntelData ?? [])
				: null,
		[bodyMuscleAnalytics, bodyIntelData],
	);

	// Group exercises by primary muscle group for ExerciseDeepDive
	const exercisesByMuscle = useMemo(() => {
		const grouped: Record<string, Map<string, number>> = {};
		for (const ex of exerciseSessionData) {
			const profile = getExerciseProfile(ex.name, ex.muscleGroup ?? undefined);
			const group = profile.primary.group;
			if (group === "General") continue;
			if (!grouped[group]) grouped[group] = new Map();
			const current = grouped[group].get(ex.name) ?? 0;
			grouped[group].set(ex.name, current + 1);
		}
		const result: Record<
			string,
			Array<{ name: string; sessionCount: number }>
		> = {};
		for (const [group, exercises] of Object.entries(grouped)) {
			result[group] = [...exercises.entries()]
				.map(([name, count]) => ({ name, sessionCount: count }))
				.sort((a, b) => b.sessionCount - a.sessionCount);
		}
		return result;
	}, [exerciseSessionData]);

	// Compute SRA recovery for each muscle group
	const muscleRecoveries: MuscleRecovery[] = useMemo(() => {
		const groups = ["Chest", "Back", "Shoulders", "Legs", "Arms", "Core"];
		return groups.map((group) => {
			// Find most recent session for this muscle group
			const exercisesForGroup = (bodyIntelData ?? []).filter((row) => {
				const profile = getExerciseProfile(
					row.name,
					row.muscle_group ?? undefined,
				);
				return profile.primary.group === group;
			});

			if (exercisesForGroup.length === 0) {
				return computeSraStatus(group, {
					hoursSinceLastTrained: null,
					isHeavy: false,
					isHighVolume: false,
				});
			}

			// Find most recent session timestamp
			const mostRecent = exercisesForGroup.reduce(
				(latest, ex) => {
					const sessionDate = ex.workout_sessions?.started_at;
					if (!sessionDate) return latest;
					const date = new Date(sessionDate);
					return !latest || date > latest ? date : latest;
				},
				null as Date | null,
			);

			const hoursSince = mostRecent
				? (Date.now() - mostRecent.getTime()) / (1000 * 60 * 60)
				: null;

			// Simple intensity/volume check (without per-set weight data for now)
			const setsForGroup = weeklyVolume[group] ?? 0;
			const isHighVolume =
				setsForGroup >
				({
					Chest: 18,
					Back: 20,
					Shoulders: 16,
					Legs: 16,
					Arms: 14,
					Core: 12,
				}[group] ?? 16);

			return computeSraStatus(group, {
				hoursSinceLastTrained: hoursSince,
				isHeavy: false, // Conservative default; intensity calc deferred to sessionSetWeights integration
				isHighVolume,
			});
		});
	}, [bodyIntelData, weeklyVolume]);

	// Compute recommendations
	const recommendations: Recommendation[] = useMemo(() => {
		const volumeRecos = generateVolumeRecommendations(weeklyVolume);
		const sraRecos = generateSraRecommendations(muscleRecoveries);
		return mergeRecommendations([...volumeRecos, ...sraRecos]);
	}, [weeklyVolume, muscleRecoveries]);

	const totalSessions = useMemo(() => {
		const sessionIds = new Set((bodyIntelData ?? []).map((r) => r.session_id));
		return sessionIds.size;
	}, [bodyIntelData]);

	// Convert external activities to chart-compatible format
	const externalChartData = (externalActivities ?? []).map((activity) => ({
		date: activity.started_at,
		provider: activity.provider,
		duration: activity.duration_seconds ? activity.duration_seconds / 60 : 0, // minutes
		calories: activity.calories ?? 0,
		type: activity.activity_type,
		isExternal: true,
	}));
	const volumeData = toWeeklyVolumeSeries(volumeRaw ?? [], queryPeriod);
	const muscleGroupData = (muscleGroupRaw ?? []).map((m) => ({
		...m,
		color: MUSCLE_GROUP_COLORS[m.name] ?? "var(--muted-foreground)",
	}));

	const strengthSeries = useMemo(
		() => buildStrengthPhaseSeries(strengthRaw ?? [], phaseFilter),
		[strengthRaw, phaseFilter],
	);
	const strengthProgressData = strengthSeries.points.map((point) =>
		convertStrengthSeriesPoint(point, unit),
	);
	const strengthExercises = strengthSeries.series.map((item) => item.name);
	const phaseMetricSummary = useMemo(() => {
		const summary = buildPhaseMetricSummary(phaseStatsRaw ?? []);
		// session_phase_statistics rows carry concentric AND eccentric columns,
		// so the phase filter scopes WHICH side is surfaced rather than which
		// rows are aggregated. Zero out the non-selected side when a single
		// phase is chosen; "all"/"Combined" keep both sides visible.
		const scopePair = (pair: PhaseMetricPair): PhaseMetricPair => {
			if (phaseFilter === "Concentric") {
				return { ...pair, eccentricAvg: 0, eccentricMax: 0 };
			}
			if (phaseFilter === "Eccentric") {
				return { ...pair, concentricAvg: 0, concentricMax: 0 };
			}
			return pair;
		};
		return {
			...summary,
			load: scopePair({
				concentricAvg: convertWeight(summary.load.concentricAvg, unit),
				concentricMax: convertWeight(summary.load.concentricMax, unit),
				eccentricAvg: convertWeight(summary.load.eccentricAvg, unit),
				eccentricMax: convertWeight(summary.load.eccentricMax, unit),
			}),
			velocity: scopePair(summary.velocity),
			power: scopePair(summary.power),
		};
	}, [phaseStatsRaw, unit, phaseFilter]);

	// Derive summary stats from real data
	const totalVolume = volumeData.reduce((sum, d) => sum + d.volume, 0);
	const totalWorkouts = volumeData.reduce((sum, d) => sum + d.workouts, 0);
	// The feed's local fallback: insight windows, like generate-insights. Empty
	// when its comparison failed, so InsightsFeed shows the error rather than
	// placeholder cards.
	const insights = insightComparisonError
		? []
		: buildLocalInsights(
				insightComparison,
				periodToDays(insightPeriod),
				muscleGroupData,
				unit,
			);
	// The Progress tab's insights describe the charts beside them, so they use
	// the chart window.
	const progressInsights = buildLocalInsights(
		volumeComparison,
		periodToDays(queryPeriod),
		muscleGroupData,
		unit,
	);

	// --- Hero stat deltas from volume comparison ---
	const heroDeltas = useMemo(() => {
		if (!volumeComparison) return { volume: null, workouts: null };
		const currentVol = volumeComparison.current.reduce(
			(s, r) => s + (r.total_volume ?? 0),
			0,
		);
		const previousVol = volumeComparison.previous.reduce(
			(s, r) => s + (r.total_volume ?? 0),
			0,
		);
		return {
			volume: percentDelta(currentVol, previousVol),
			workouts: percentDelta(
				volumeComparison.current.length,
				volumeComparison.previous.length,
			),
		};
	}, [volumeComparison]);

	// --- Training Load from session data ---
	const trainingLoad = useMemo(() => {
		const sessions = (volumeComparison?.current ?? []).map((s) => ({
			totalVolume: s.total_volume ?? 0,
			setCount: s.set_count ?? 0,
		}));
		const rtl = calculateRTL(sessions);
		const zone = classifyTrainingLoad(rtl);
		return { rtl, zone };
	}, [volumeComparison]);

	// --- Consistency widget data ---
	const consistencyData = useMemo(() => {
		// Per-session rows (day-of-week, week counts) now come from the volume
		// comparison query: the volume trend itself is pre-aggregated per week in
		// SQL and no longer carries individual sessions.
		const raw = volumeComparison?.current ?? [];
		const now = new Date();
		const startOfWeek = (d: Date) => {
			const day = d.getDay();
			const diff = d.getDate() - day + (day === 0 ? -6 : 1);
			const ws = new Date(d);
			ws.setDate(diff);
			ws.setHours(0, 0, 0, 0);
			return ws;
		};
		const thisWeekStart = startOfWeek(now);
		const lastWeekStart = new Date(thisWeekStart);
		lastWeekStart.setDate(lastWeekStart.getDate() - 7);
		const twoWeeksAgoStart = new Date(lastWeekStart);
		twoWeeksAgoStart.setDate(twoWeeksAgoStart.getDate() - 7);

		let thisWeek = 0;
		let lastWeek = 0;
		let twoWeeksAgo = 0;
		const dayCounts: Record<string, number> = {};
		const totalWeeks = Math.max(
			1,
			Math.ceil(
				raw.length > 0
					? (now.getTime() - new Date(raw[0].started_at).getTime()) /
							(7 * 24 * 60 * 60 * 1000)
					: 1,
			),
		);
		let weeklyHits = 0;
		const weekSessionCounts = new Map<string, number>();

		for (const s of raw) {
			const d = new Date(s.started_at);
			const ws = startOfWeek(d);
			const wsKey = ws.toISOString().slice(0, 10);
			weekSessionCounts.set(wsKey, (weekSessionCounts.get(wsKey) ?? 0) + 1);

			if (d >= thisWeekStart) thisWeek++;
			else if (d >= lastWeekStart) lastWeek++;
			else if (d >= twoWeeksAgoStart) twoWeeksAgo++;

			const dayName = d.toLocaleDateString("en-US", { weekday: "short" });
			dayCounts[dayName] = (dayCounts[dayName] ?? 0) + 1;
		}

		// Count weeks where sessions >= 3 (target hit)
		for (const count of weekSessionCounts.values()) {
			if (count >= 3) weeklyHits++;
		}

		const mostActiveDay =
			Object.entries(dayCounts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "N/A";
		const avgPerWeek = raw.length / totalWeeks;
		const hitRate = totalWeeks > 0 ? (weeklyHits / totalWeeks) * 100 : 0;

		return {
			weeklyData: { current: thisWeek, target: 3, lastWeek, twoWeeksAgo },
			avgPerWeek,
			hitRate,
			mostActiveDay,
		};
	}, [volumeComparison]);

	// --- ECharts: Volume Over Time (area + bar combo) ---
	const volumeEChartsOption = useMemo(() => {
		if (volumeData.length === 0) return null;
		return {
			tooltip: {
				trigger: "axis" as const,
				axisPointer: { type: "cross" as const },
			},
			grid: ECHARTS_GRID,
			xAxis: {
				type: "category" as const,
				data: volumeData.map((d) => d.date),
			},
			yAxis: [
				{
					type: "value" as const,
					name: `Volume (${unit})`,
					nameTextStyle: { color: chartColors.axisText, fontSize: 11 },
				},
				{
					type: "value" as const,
					name: "Sessions",
					nameTextStyle: { color: chartColors.axisText, fontSize: 11 },
					splitLine: { show: false },
				},
			],
			series: [
				{
					name: "Volume",
					type: "line",
					data: volumeData.map((d) =>
						Math.round(convertWeight(d.volume, unit)),
					),
					smooth: true,
					areaStyle: {
						color: {
							type: "linear" as const,
							x: 0,
							y: 0,
							x2: 0,
							y2: 1,
							colorStops: [
								{ offset: 0, color: withAlpha(chartColors.primary, 0.5) },
								{ offset: 1, color: withAlpha(chartColors.primary, 0.03) },
							],
						},
					},
					lineStyle: { color: chartColors.primary, width: 2 },
					itemStyle: { color: chartColors.primary },
				},
				{
					name: "Sessions",
					type: "bar",
					yAxisIndex: 1,
					data: volumeData.map((d) => d.workouts),
					barWidth: "40%",
					itemStyle: {
						color: withAlpha(chartColors.secondary, 0.6),
						borderRadius: [4, 4, 0, 0],
					},
				},
			],
		};
	}, [chartColors, volumeData, unit]);

	// --- ECharts: Muscle Distribution donut ---
	const muscleDonutOption = useMemo(() => {
		if (muscleGroupData.length === 0) return null;
		const sorted = [...muscleGroupData].sort((a, b) => b.value - a.value);
		return {
			tooltip: {
				trigger: "item" as const,
				formatter: "{b}: {c}% ({d}%)",
			},
			legend: {
				bottom: 0,
				textStyle: { color: chartColors.axisText, fontSize: 11 },
			},
			series: [
				{
					type: "pie",
					radius: ["40%", "70%"],
					center: ["50%", "45%"],
					avoidLabelOverlap: true,
					label: {
						show: true,
						position: "center" as const,
						formatter: sorted[0]?.name ?? "",
						fontSize: 14,
						fontWeight: 600,
						// Drawn in the donut hole, on the card: normal text colour.
						color: "var(--foreground)",
					},
					emphasis: {
						label: {
							show: true,
							fontSize: 16,
							fontWeight: 700,
							formatter: "{b}\n{c}%",
						},
					},
					data: muscleGroupData.map((m) => ({
						name: m.name,
						value: m.value,
						itemStyle: { color: m.color },
					})),
				},
			],
		};
	}, [chartColors, muscleGroupData]);

	// --- ECharts: 1RM Progression line chart ---
	const strengthEChartsOption = useMemo(() => {
		if (strengthProgressData.length === 0) return null;
		const dates = strengthProgressData.map((d) => d.date as string);
		const exerciseColors = getExerciseColors();
		return {
			tooltip: { trigger: "axis" as const },
			legend: {
				data: strengthExercises,
				bottom: 0,
				textStyle: { color: chartColors.axisText, fontSize: 11 },
			},
			grid: { ...ECHARTS_GRID, bottom: 60 },
			xAxis: { type: "category" as const, data: dates },
			yAxis: {
				type: "value" as const,
				name: unit,
				nameTextStyle: { color: chartColors.axisText, fontSize: 11 },
			},
			series: strengthSeries.series.map((item, i) => ({
				name: item.name,
				type: "line",
				data: strengthProgressData.map((d) => d[item.key] ?? 0),
				smooth: true,
				lineStyle: { width: 2 },
				itemStyle: {
					color: exerciseColors[i % exerciseColors.length],
				},
				symbol: "circle",
				symbolSize: 6,
			})),
		};
	}, [
		chartColors,
		strengthProgressData,
		strengthExercises,
		strengthSeries.series,
		unit,
	]);

	// --- ECharts: Volume trend area (for Progress tab) ---
	const volumeAreaOption = useMemo(() => {
		if (volumeData.length === 0) return null;
		return {
			tooltip: { trigger: "axis" as const },
			grid: ECHARTS_GRID,
			xAxis: {
				type: "category" as const,
				data: volumeData.map((d) => d.date),
			},
			yAxis: {
				type: "value" as const,
				name: `Volume (${unit})`,
				nameTextStyle: { color: chartColors.axisText, fontSize: 11 },
			},
			series: [
				{
					name: "Volume",
					type: "line",
					data: volumeData.map((d) =>
						Math.round(convertWeight(d.volume, unit)),
					),
					smooth: true,
					areaStyle: {
						color: {
							type: "linear" as const,
							x: 0,
							y: 0,
							x2: 0,
							y2: 1,
							colorStops: [
								{ offset: 0, color: withAlpha(chartColors.success, 0.38) },
								{ offset: 1, color: withAlpha(chartColors.success, 0.03) },
							],
						},
					},
					lineStyle: { color: chartColors.success, width: 2 },
					itemStyle: { color: chartColors.success },
				},
			],
		};
	}, [chartColors, volumeData, unit]);

	// --- Insights feed: a fresh server batch OR local, never both (KD-14) ---
	const { items: insightsFeedItems, source: insightsSource } = useMemo(
		() => selectInsightsFeed(insightsData, insights, unit),
		[insightsData, insights, unit],
	);
	const feedState = insightsFeedState(
		insightsSource,
		{ pending: insightsPending, error: insightsError },
		{ pending: insightComparisonPending, error: insightComparisonError },
	);

	// --- Muscle radar data ---
	const muscleRadarData = useMemo(() => {
		const data: Record<string, number> = {};
		for (const m of muscleGroupData) {
			data[m.name] = m.value;
		}
		return data;
	}, [muscleGroupData]);

	// --- PR stats ---
	const strengthPhaseSummary = useMemo(
		() => buildStrengthPhaseSummary(strengthRaw ?? [], phaseFilter),
		[strengthRaw, phaseFilter],
	);
	const prCount = strengthPhaseSummary.prCount;
	const daysSinceLastPR = strengthPhaseSummary.daysSinceLastPR;

	const progressionModel = useMemo(
		() =>
			buildProgressionWorkbenchModel({
				progressRows: progressionWorkbenchData?.progressRows ?? [],
				records: personalRecords ?? [],
				selectedExercise: selectedProgressionExercise,
				phaseFilter,
				unit,
			}),
		[
			progressionWorkbenchData,
			personalRecords,
			selectedProgressionExercise,
			phaseFilter,
			unit,
		],
	);

	const analyticsFreshness = useMemo(() => {
		const queryUpdatedAt = Math.max(
			volumeUpdatedAt,
			muscleUpdatedAt,
			strengthUpdatedAt,
			phaseStatsUpdatedAt,
			progressionUpdatedAt,
			freshnessUpdatedAt,
		);
		const serverUpdatedAt = dashboardFreshness?.lastWorkoutUpdatedAt
			? Date.parse(dashboardFreshness.lastWorkoutUpdatedAt)
			: null;

		return buildFreshnessState({
			dataUpdatedAt: serverUpdatedAt || queryUpdatedAt || null,
			staleAfterMs: 30 * 60 * 1000,
			isFetching:
				volumeFetching ||
				muscleFetching ||
				strengthFetching ||
				phaseStatsFetching ||
				progressionFetching ||
				freshnessFetching,
			hasError:
				volumeError != null ||
				muscleError != null ||
				strengthError != null ||
				phaseStatsError != null ||
				progressionError != null ||
				freshnessError != null,
		});
	}, [
		dashboardFreshness,
		freshnessError,
		freshnessFetching,
		freshnessUpdatedAt,
		muscleError,
		muscleFetching,
		muscleUpdatedAt,
		phaseStatsError,
		phaseStatsFetching,
		phaseStatsUpdatedAt,
		progressionError,
		progressionFetching,
		progressionUpdatedAt,
		strengthError,
		strengthFetching,
		strengthUpdatedAt,
		volumeError,
		volumeFetching,
		volumeUpdatedAt,
	]);

	// Mobile-specific derived data
	const mobileVolumeData = toWeeklyVolumeSeriesMobile(volumeRaw ?? []).map(
		(entry) => ({
			...entry,
			volume: Math.round(convertWeight(entry.volume, unit) * 10) / 10,
		}),
	);
	const mobileMuscleData = (muscleGroupRaw ?? []).map((m) => ({
		...m,
		color: MUSCLE_GROUP_COLORS_MOBILE[m.name] ?? "var(--muted-foreground)",
		fill: MUSCLE_GROUP_COLORS_MOBILE[m.name] ?? "var(--muted-foreground)",
	}));
	const mobileStrengthData = buildMobileStrengthPhaseData(
		strengthRaw ?? [],
		phaseFilter,
	).map((item) => ({
		...item,
		exercise:
			item.exercise.length > 14
				? `${item.exercise.slice(0, 13)}...`
				: item.exercise,
		weight: Math.round(convertWeight(item.weight, unit) * 10) / 10,
	}));
	const mobileTotalWorkouts = (volumeRaw ?? []).reduce(
		(sum, bucket) => sum + (bucket.sessions ?? 0),
		0,
	);
	// Records/phase/progression/body intelligence each drive their own tabs, so
	// the page-level empty state must consider every observable data source --
	// otherwise a user with only e.g. phase stats or PRs loses access to all tabs.
	const hasTabData =
		(strengthRaw?.length ?? 0) > 0 ||
		(phaseStatsRaw?.length ?? 0) > 0 ||
		(progressionWorkbenchData?.progressRows.length ?? 0) > 0 ||
		(personalRecords?.length ?? 0) > 0 ||
		(bodyIntelData?.length ?? 0) > 0;
	const mobileHasData =
		mobileVolumeData.length > 0 || mobileMuscleData.length > 0 || hasTabData;

	if (isPending) {
		return (
			<div className="min-h-screen pb-20 md:pb-8">
				{/* Mobile loading skeleton */}
				<div className="block md:hidden">
					<div className="sticky top-0 bg-surface-1 z-10 px-4 py-3 border-b border-secondary">
						<Skeleton className="h-6 w-32" />
					</div>
					<div className="flex overflow-x-auto gap-3 px-4 py-4">
						{Array.from({ length: 5 }).map((_, i) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: Static skeleton placeholders
							<div key={`skeleton-mobile-${i}`} className="min-w-[120px]">
								<StatCardSkeleton />
							</div>
						))}
					</div>
					<div className="px-4 py-4 space-y-4">
						<ChartSkeleton />
					</div>
				</div>
				{/* Desktop loading skeleton */}
				<div className="hidden md:block">
					<PageShell>
						<Skeleton className="h-10 w-48 mb-2" />
						<Skeleton className="h-4 w-64 mb-8" />
						<div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-8">
							{Array.from({ length: 5 }).map((_, i) => (
								// biome-ignore lint/suspicious/noArrayIndexKey: Static skeleton placeholders
								<StatCardSkeleton key={`skeleton-desktop-${i}`} />
							))}
						</div>
						<div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
							<ChartSkeleton />
							<ChartSkeleton />
						</div>
					</PageShell>
				</div>
			</div>
		);
	}

	const externalCount = externalActivities?.length ?? 0;
	const hasData =
		volumeData.length > 0 ||
		muscleGroupData.length > 0 ||
		externalCount > 0 ||
		hasTabData;
	const hasLoadError =
		!hasData &&
		(volumeError != null ||
			muscleError != null ||
			strengthError != null ||
			phaseStatsError != null);
	const retryAnalytics = () => {
		void refetchVolume();
		void refetchMuscle();
		void refetchStrength();
		void refetchPhaseStats();
	};

	const analyticsEmpty = hasLoadError ? (
		<div className="text-center py-16">
			<p className="text-lg text-foreground mb-2">Couldn't load analytics</p>
			<p className="text-sm text-muted-foreground mb-6">
				Something went wrong while loading your training data. Please try again.
			</p>
			<Button onClick={retryAnalytics} variant="outline">
				Retry
			</Button>
		</div>
	) : (
		<EmptyState
			icon={TrendingUp}
			title="Your analytics await"
			description="Complete a few workouts to unlock insights into your training volume, strength trends, and muscle balance."
		/>
	);

	return (
		<div className="min-h-screen pb-20 md:pb-8">
			{/* ---- MOBILE LAYOUT (< 768px) ---- */}
			<div className="block md:hidden">
				{/* Compact Header */}
				<div className="sticky top-0 bg-surface-1 z-10 px-4 py-3 border-b border-secondary">
					<div className="flex items-center justify-between">
						<h1 className="text-h1 font-bold text-foreground">Analytics Hub</h1>
						<div className="flex items-center gap-2">
							<Select value={timePeriod} onValueChange={setTimePeriod}>
								<SelectTrigger className="w-20 h-8 text-sm bg-surface-2 border-secondary">
									<SelectValue />
								</SelectTrigger>
								<SelectContent className="bg-surface-2 border-secondary">
									<SelectItem value="7D">7D</SelectItem>
									<SelectItem value="30D">30D</SelectItem>
									<SelectItem value="90D">90D</SelectItem>
									<SelectItem value="1Y">1Y</SelectItem>
									<SelectItem value="ALL">All</SelectItem>
								</SelectContent>
							</Select>
							<button
								type="button"
								className="w-8 h-8 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
								onClick={() => {
									const rows = mobileVolumeData.map((d) =>
										[d.date, d.volume].join(","),
									);
									const header = `Week,Volume (${unit})`;
									const csv = [header, ...rows].join("\n");
									downloadCSV(
										csv,
										`analytics-${timePeriod.toLowerCase()}-${new Date().toISOString().slice(0, 10)}`,
									);
									toast.success("Analytics exported as CSV");
								}}
							>
								<Download className="w-4 h-4" />
							</button>
						</div>
					</div>
				</div>

				<div className="px-4 pb-3">
					<DataFreshnessStrip state={analyticsFreshness} />
				</div>

				{/* Horizontal Scroll Stats */}
				<div className="flex overflow-x-auto gap-3 px-4 py-4 scrollbar-hide snap-x snap-mandatory">
					{[
						{
							label: "Volume",
							value: formatVolume(totalVolume, unit),
							icon: <TrendingUp className="w-5 h-5" />,
							delta:
								heroDeltas.volume != null
									? {
											value: heroDeltas.volume,
											positive: heroDeltas.volume >= 0,
										}
									: undefined,
						},
						{
							label: "Workouts",
							value: `${mobileTotalWorkouts}`,
							icon: <Dumbbell className="w-5 h-5" />,
							delta:
								heroDeltas.workouts != null
									? {
											value: heroDeltas.workouts,
											positive: heroDeltas.workouts >= 0,
										}
									: undefined,
						},
						{
							label: "Load",
							value: `${trainingLoad.rtl}`,
							icon: <Flame className="w-5 h-5" />,
						},
						{
							label: "Phase PRs",
							value: `${prCount}`,
							icon: <Target className="w-5 h-5" />,
						},
						{
							label: "Groups",
							value: `${mobileMuscleData.length}`,
							icon: <Zap className="w-5 h-5" />,
						},
					].map((stat) => (
						<motion.div
							key={stat.label}
							whileTap={{ scale: 0.95 }}
							className="snap-start"
						>
							<MobileStatCard {...stat} />
						</motion.div>
					))}
				</div>

				{/* Scrollable Tabs -- 5 tabs */}
				<div className="overflow-x-auto scrollbar-hide border-b border-secondary">
					<div className="flex px-4 gap-1">
						{[
							{ value: "overview", label: "Overview" },
							{ value: "progress", label: "Progress" },
							{ value: "body", label: "Body" },
							{ value: "performance", label: "Performance" },
							{ value: "records", label: "Records" },
						].map((tab) => (
							<button
								type="button"
								key={tab.value}
								onClick={() => setActiveTab(tab.value)}
								className={`px-4 py-3 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
									activeTab === tab.value
										? "text-foreground border-primary"
										: "text-muted-foreground border-transparent"
								}`}
							>
								{tab.label}
							</button>
						))}
					</div>
				</div>

				{/* Mobile Content */}
				<div className="px-4 py-4 space-y-4">
					{!mobileHasData ? (
						analyticsEmpty
					) : (
						<>
							{activeTab === "overview" && (
								<Suspense fallback={<AnalyticsTabSkeleton />}>
									<MobileOverviewTab
										userId={userId}
										profileId={activeProfileId}
										mobileVolumeData={mobileVolumeData}
										trainingLoad={trainingLoad}
										consistencyData={consistencyData}
										insightsFeedItems={insightsFeedItems}
										insightsPending={feedState.pending}
										insightsError={feedState.error}
										insightsSource={insightsSource}
									/>
								</Suspense>
							)}

							{activeTab === "progress" && (
								<Suspense fallback={<AnalyticsTabSkeleton />}>
									<MobileProgressTab
										unit={unit}
										mobileStrengthData={mobileStrengthData}
										mobileVolumeData={mobileVolumeData}
										prCount={prCount}
										daysSinceLastPR={daysSinceLastPR}
										phaseFilter={phaseFilter}
										onPhaseFilterChange={setPhaseFilter}
										phaseMetricSummary={phaseMetricSummary}
										progressionModel={progressionModel}
										onSelectProgressionExercise={setSelectedProgressionExercise}
									/>
								</Suspense>
							)}

							{activeTab === "body" && (
								<Suspense fallback={<AnalyticsTabSkeleton />}>
									<MobileBodyTab
										muscleGroupData={muscleGroupData}
										muscleRadarData={muscleRadarData}
										mobileMuscleData={mobileMuscleData}
										weeklyVolume={weeklyVolume}
										bodyMuscleModel={bodyMuscleModel}
										bodyMuscleMapFailed={bodyMuscleMapFailed}
										totalSessions={totalSessions}
										muscleRecoveries={muscleRecoveries}
										recommendations={recommendations}
										unit={unit}
									/>
								</Suspense>
							)}

							{activeTab === "performance" && (
								<Suspense fallback={<AnalyticsTabSkeleton />}>
									<MobilePerformanceTab userId={userId} unit={unit} />
								</Suspense>
							)}

							{activeTab === "records" && (
								<Suspense fallback={<AnalyticsTabSkeleton />}>
									<RecordsTab unit={unit} />
								</Suspense>
							)}
						</>
					)}
				</div>
			</div>
			<div className="hidden md:block">
				<PageShell>
					{/* Header */}
					<div className="mb-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
						<div>
							<h1 className="text-h1 mb-2 text-foreground">Analytics Hub</h1>
							<p className="text-muted-foreground">
								Comprehensive insights into your training
							</p>
						</div>
						<div className="flex items-center gap-3">
							<Select value={timePeriod} onValueChange={setTimePeriod}>
								<SelectTrigger
									aria-label="Time period"
									className="w-32 bg-surface-2 border-secondary text-foreground"
								>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="7D">7 Days</SelectItem>
									<SelectItem value="30D">30 Days</SelectItem>
									<SelectItem value="90D">90 Days</SelectItem>
									<SelectItem value="1Y">1 Year</SelectItem>
									<SelectItem value="ALL">All Time</SelectItem>
								</SelectContent>
							</Select>
							<Button
								variant="outline"
								className="border-primary text-primary hover:bg-primary/10"
								onClick={() => {
									const rows = volumeData.map((d) =>
										[
											d.date,
											Math.round(convertWeight(d.volume, unit)),
											d.workouts,
										].join(","),
									);
									const header = `Week,Volume (${unit}),Workouts`;
									const csv = [header, ...rows].join("\n");
									downloadCSV(
										csv,
										`analytics-${timePeriod.toLowerCase()}-${new Date().toISOString().slice(0, 10)}`,
									);
									toast.success("Analytics exported as CSV");
								}}
							>
								<Download className="w-4 h-4 mr-2" />
								Export
							</Button>
						</div>
					</div>

					<DataFreshnessStrip state={analyticsFreshness} className="mb-8" />

					{!hasData ? (
						analyticsEmpty
					) : (
						<>
							{/* Hero Stats Row -- 5 cards */}
							<div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-8">
								{[
									{
										label: "Total Volume",
										value: formatVolume(totalVolume, unit),
										delta: heroDeltas.volume,
										icon: <TrendingUp className="w-4 h-4" />,
									},
									{
										label: "Workouts",
										value: `${totalWorkouts}`,
										delta: heroDeltas.workouts,
										icon: <Dumbbell className="w-4 h-4" />,
									},
									{
										label: "Training Load",
										value: `${trainingLoad.rtl}`,
										delta: null,
										icon: <Flame className="w-4 h-4" />,
										badge: trainingLoad.zone,
									},
									{
										label: "Phase PRs",
										value: `${prCount}`,
										delta: null,
										icon: <Target className="w-4 h-4" />,
									},
									{
										label: "Streak",
										value: `${consistencyData.weeklyData.current}`,
										delta: null,
										icon: <Zap className="w-4 h-4" />,
										suffix: "this week",
									},
								].map((stat, index) => (
									<motion.div
										key={stat.label}
										initial={{ opacity: 0, y: 20 }}
										animate={{ opacity: 1, y: 0 }}
										transition={{ delay: index * 0.08 }}
									>
										<Card variant="stat" padding="sm">
											<div className="flex items-center justify-between mb-1">
												<span className="text-sm text-muted-foreground">
													{stat.label}
												</span>
												<span className="text-primary">{stat.icon}</span>
											</div>
											<div className="text-2xl text-foreground mb-1">
												{stat.value}
											</div>
											<div className="flex items-center gap-2">
												{stat.delta != null && (
													<span
														className={`text-xs flex items-center gap-0.5 ${
															stat.delta >= 0
																? "text-success"
																: "text-muted-foreground"
														}`}
													>
														{stat.delta >= 0 ? (
															<TrendingUp className="w-3 h-3" />
														) : (
															<TrendingDown className="w-3 h-3" />
														)}
														{stat.delta >= 0 ? "+" : ""}
														{stat.delta}%
													</span>
												)}
												{"badge" in stat && stat.badge && (
													<Badge
														variant="outline"
														className="text-[10px] capitalize"
													>
														{stat.badge}
													</Badge>
												)}
												{"suffix" in stat && stat.suffix && (
													<span className="text-xs text-muted-foreground">
														{stat.suffix}
													</span>
												)}
											</div>
										</Card>
									</motion.div>
								))}
							</div>

							{/* Main Content Tabs -- 4 tabs */}
							<Tabs
								value={activeTab}
								onValueChange={setActiveTab}
								className="space-y-6"
							>
								<TabsList variant="panel">
									<TabsTrigger value="overview">Overview</TabsTrigger>
									<TabsTrigger value="progress">Progress</TabsTrigger>
									<TabsTrigger value="body">Body</TabsTrigger>
									<TabsTrigger value="performance">Performance</TabsTrigger>
									<TabsTrigger value="records">Records</TabsTrigger>
								</TabsList>

								{/* ====== TAB 1: OVERVIEW ====== */}
								<TabsContent value="overview" className="space-y-6">
									<Suspense fallback={<AnalyticsTabSkeleton />}>
										<OverviewTab
											userId={userId}
											profileId={activeProfileId}
											totalWorkouts={totalWorkouts}
											externalCount={externalCount}
											externalChartData={externalChartData}
											volumeEChartsOption={volumeEChartsOption}
											muscleDonutOption={muscleDonutOption}
											trainingLoad={trainingLoad}
											consistencyData={consistencyData}
											insightsFeedItems={insightsFeedItems}
											insightsPending={feedState.pending}
											insightsError={feedState.error}
											insightsSource={insightsSource}
										/>
									</Suspense>
								</TabsContent>

								{/* ====== TAB 2: PROGRESS ====== */}
								<TabsContent value="progress" className="space-y-6">
									<Suspense fallback={<AnalyticsTabSkeleton />}>
										<ProgressTab
											unit={unit}
											strengthEChartsOption={strengthEChartsOption}
											volumeAreaOption={volumeAreaOption}
											prCount={prCount}
											daysSinceLastPR={daysSinceLastPR}
											strengthExercises={strengthExercises}
											insights={progressInsights}
											phaseFilter={phaseFilter}
											onPhaseFilterChange={setPhaseFilter}
											phaseMetricSummary={phaseMetricSummary}
											progressionModel={progressionModel}
											onSelectProgressionExercise={
												setSelectedProgressionExercise
											}
										/>
									</Suspense>
								</TabsContent>

								{/* ====== TAB 3: BODY ====== */}
								<TabsContent value="body" className="space-y-6">
									<Suspense fallback={<AnalyticsTabSkeleton />}>
										<BodyTab
											muscleGroupData={muscleGroupData}
											muscleDonutOption={muscleDonutOption}
											muscleRadarData={muscleRadarData}
											bodyMuscleModel={bodyMuscleModel}
											bodyMuscleMapFailed={bodyMuscleMapFailed}
											weeklyVolume={weeklyVolume}
											totalSessions={totalSessions}
											muscleRecoveries={muscleRecoveries}
											recommendations={recommendations}
											exercisesByMuscle={exercisesByMuscle}
											userId={userId}
											unit={unit}
											profileId={activeProfileId}
										/>
									</Suspense>
								</TabsContent>

								{/* ====== TAB 4: PERFORMANCE ====== */}
								<TabsContent value="performance" className="space-y-6">
									<Suspense fallback={<AnalyticsTabSkeleton />}>
										<PerformanceTab
											volumeComparison={volumeComparison}
											unit={unit}
											userId={userId}
										/>
									</Suspense>
								</TabsContent>

								{/* ====== TAB 5: RECORDS ====== */}
								<TabsContent value="records" className="space-y-6">
									<Suspense fallback={<AnalyticsTabSkeleton />}>
										<RecordsTab unit={unit} />
									</Suspense>
								</TabsContent>
							</Tabs>
						</>
					)}
				</PageShell>
			</div>
		</div>
	);
}
