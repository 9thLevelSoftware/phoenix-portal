import {
	Area,
	AreaChart,
	ResponsiveContainer,
	Tooltip,
	XAxis,
	YAxis,
} from "recharts";
import { MobileChartCard } from "@/app/components/analytics/MobileChartCard";
import { TrainingPatterns } from "@/app/components/analytics/TrainingPatterns";
import { ConsistencyWidget } from "@/app/components/charts/ConsistencyWidget";
import { RechartsTooltip } from "@/app/components/charts/shared/RechartsTooltip";
import { TrainingLoadGauge } from "@/app/components/charts/TrainingLoadGauge";
import { type InsightItem, InsightsFeed } from "@/app/components/InsightsFeed";
import { PHOENIX } from "@/lib/colors";
import { useRerenderOnThemeChange } from "@/lib/theme-tokens";
import type { TrainingLoadZone } from "@/lib/training-load";
import { formatVolumeAxisTick } from "@/lib/units";

interface ConsistencyData {
	weeklyData: {
		current: number;
		target: number;
		lastWeek: number;
		twoWeeksAgo: number;
	};
	avgPerWeek: number;
	hitRate: number;
	mostActiveDay: string;
}

interface MobileOverviewTabProps {
	userId: string;
	profileId?: string | null;
	mobileVolumeData: Array<{ date: string; volume: number }>;
	trainingLoad: { rtl: number; zone: TrainingLoadZone };
	consistencyData: ConsistencyData;
	insightsFeedItems: InsightItem[];
	insightsPending: boolean;
	insightsError?: boolean;
	/** Server batch or browser fallback — never a mix (KD-14). */
	insightsSource?: "server" | "local";
}

export default function MobileOverviewTab({
	userId,
	profileId,
	mobileVolumeData,
	trainingLoad,
	consistencyData,
	insightsFeedItems,
	insightsPending,
	insightsError = false,
	insightsSource = "server",
}: MobileOverviewTabProps) {
	// Colours below come from the theme helpers; re-read them on a switch.
	useRerenderOnThemeChange();
	return (
		<>
			<MobileChartCard title="VOLUME OVER TIME">
				{mobileVolumeData.length > 0 ? (
					<ResponsiveContainer width="100%" height={200}>
						<AreaChart data={mobileVolumeData}>
							<defs>
								<linearGradient
									id="mobileVolumeGradient"
									x1="0"
									y1="0"
									x2="0"
									y2="1"
								>
									<stop
										offset="5%"
										stopColor={PHOENIX().ember}
										stopOpacity={0.3}
									/>
									<stop
										offset="95%"
										stopColor={PHOENIX().ember}
										stopOpacity={0}
									/>
								</linearGradient>
							</defs>
							<XAxis
								dataKey="date"
								stroke={PHOENIX().ashGray}
								tickLine={false}
								axisLine={false}
								tick={{
									fontSize: 11,
									fontFamily: "Inter, sans-serif",
								}}
							/>
							<YAxis
								stroke={PHOENIX().ashGray}
								tickFormatter={(value) => formatVolumeAxisTick(Number(value))}
								tickLine={false}
								axisLine={false}
								tick={{
									fontSize: 11,
									fontFamily: "Inter, sans-serif",
								}}
							/>
							<Tooltip content={<RechartsTooltip />} />
							<Area
								type="monotone"
								dataKey="volume"
								stroke={PHOENIX().ember}
								strokeWidth={2}
								fill="url(#mobileVolumeGradient)"
								animationDuration={800}
								animationEasing="ease-out"
							/>
						</AreaChart>
					</ResponsiveContainer>
				) : (
					<div className="h-[200px] flex items-center justify-center text-muted-foreground text-sm">
						No volume data for this period
					</div>
				)}
			</MobileChartCard>

			<MobileChartCard title="TRAINING LOAD">
				<TrainingLoadGauge score={trainingLoad.rtl} zone={trainingLoad.zone} />
			</MobileChartCard>

			<MobileChartCard title="CONSISTENCY">
				<ConsistencyWidget {...consistencyData} />
			</MobileChartCard>

			<MobileChartCard title="INSIGHTS">
				<InsightsFeed
					insights={insightsFeedItems}
					loading={insightsPending}
					isError={insightsError}
					source={insightsSource}
				/>
			</MobileChartCard>

			<TrainingPatterns userId={userId} profileId={profileId} />
		</>
	);
}
