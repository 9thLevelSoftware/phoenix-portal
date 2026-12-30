import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useId, useMemo } from "react";
import { Button } from "@/app/components/ui/button";
import { Card } from "@/app/components/ui/card";
import { Skeleton } from "@/app/components/ui/skeleton";
import {
	buildTrainingPatterns,
	NEGLECTED_AFTER_DAYS,
	PATTERN_LOOKBACK_DAYS,
	PATTERN_RECENT_DAYS,
	TIME_WINDOW_LABELS,
} from "@/lib/trainingPatterns";
import { bodyIntelligenceOptions } from "@/queries/body-intelligence";

function PatternCard({
	title,
	caption,
	children,
}: {
	title: string;
	caption: string;
	children: ReactNode;
}) {
	return (
		<Card className="p-4 md:p-6 bg-surface-2 border-secondary">
			<div>
				<h3 className="text-lg text-foreground">{title}</h3>
				<p className="text-xs text-muted-foreground">{caption}</p>
			</div>
			<div className="space-y-3">{children}</div>
		</Card>
	);
}

function ShareRow({
	label,
	value,
	percent,
}: {
	label: string;
	value: string;
	percent: number;
}) {
	return (
		<div>
			<div className="flex justify-between gap-4 text-sm mb-1">
				<span className="text-foreground">{label}</span>
				<span className="text-muted-foreground font-data">{value}</span>
			</div>
			{/* The figure beside the label says the same thing. */}
			<div
				aria-hidden="true"
				className="h-2 rounded-full bg-surface-3 overflow-hidden"
			>
				<div
					className="h-full rounded-full bg-primary"
					style={{ width: `${percent}%` }}
				/>
			</div>
		</div>
	);
}

const Muted = ({ children }: { children: ReactNode }) => (
	<p className="text-sm text-muted-foreground">{children}</p>
);

const plural = (count: number, noun: string) =>
	`${count} ${noun}${count === 1 ? "" : "s"}`;

function formatDelta(delta: number): string {
	const percent = Math.round(delta * 1000) / 10;
	if (percent === 0) return "average";
	return `${percent > 0 ? "+" : "−"}${Math.abs(percent).toFixed(1)}%`;
}

export function TrainingPatterns({
	userId,
	profileId,
}: {
	userId: string;
	profileId?: string | null;
}) {
	// The desktop and mobile overviews are both in the document.
	const headingId = useId();
	const { data, isPending, isError, refetch } = useQuery(
		bodyIntelligenceOptions(userId, PATTERN_LOOKBACK_DAYS, profileId),
	);
	const patterns = useMemo(
		() => (data ? buildTrainingPatterns(data) : null),
		[data],
	);

	if (isPending) return <Skeleton className="h-64 w-full" />;
	if (isError || !patterns) {
		return (
			<Card className="p-6 bg-surface-2 border-secondary">
				<Muted>Your training patterns could not be loaded.</Muted>
				<Button
					variant="outline"
					className="mt-4 self-start"
					onClick={() => void refetch()}
				>
					Try again
				</Button>
			</Card>
		);
	}

	const { balance, neglected, timeOfDay, modes } = patterns;
	const recentCaption = `Share of sets, last ${PATTERN_RECENT_DAYS} days`;

	return (
		<section aria-labelledby={headingId} className="space-y-4">
			<h2 id={headingId} className="text-xl text-foreground font-semibold">
				Training Patterns
			</h2>
			<div className="grid grid-cols-1 lg:grid-cols-2 gap-4 md:gap-6">
				<PatternCard title="Push, Pull and Legs" caption={recentCaption}>
					{balance ? (
						<>
							{(["push", "pull", "legs"] as const).map((movement) => (
								<ShareRow
									key={movement}
									label={movement[0].toUpperCase() + movement.slice(1)}
									value={`${balance.percents[movement]}% · ${plural(balance.counts[movement], "set")}`}
									percent={balance.percents[movement]}
								/>
							))}
							{balance.advice.length > 0 ? (
								balance.advice.map((line) => <Muted key={line}>{line}</Muted>)
							) : (
								<Muted>Your training is well balanced.</Muted>
							)}
						</>
					) : (
						<Muted>
							No push, pull or leg sets in the last {PATTERN_RECENT_DAYS} days.
						</Muted>
					)}
				</PatternCard>

				<PatternCard title="Training Modes" caption={recentCaption}>
					{modes.length > 0 ? (
						modes.map((mode) => (
							<ShareRow
								key={mode.mode}
								label={mode.label}
								value={`${mode.percent}% · ${plural(mode.sets, "set")}`}
								percent={mode.percent}
							/>
						))
					) : (
						<Muted>
							No sets with a recorded mode in the last {PATTERN_RECENT_DAYS}{" "}
							days.
						</Muted>
					)}
				</PatternCard>

				<PatternCard
					title="Best Time of Day"
					caption={`Each lift against its own average, last ${PATTERN_LOOKBACK_DAYS} days`}
				>
					{timeOfDay.windows.length > 0 ? (
						<>
							<ul className="space-y-2">
								{timeOfDay.windows.map((entry) => (
									<li
										key={entry.window}
										className="flex justify-between gap-4 text-sm"
									>
										<span className="text-foreground">
											{TIME_WINDOW_LABELS[entry.window]}
										</span>
										<span className="text-muted-foreground font-data">
											{plural(entry.days, "day")}
											{entry.strengthDelta !== null &&
												` · ${formatDelta(entry.strengthDelta)}`}
										</span>
									</li>
								))}
							</ul>
							<Muted>
								{timeOfDay.best
									? `You lift heaviest here: ${TIME_WINDOW_LABELS[timeOfDay.best]}. Plan your hardest sessions then.`
									: "No time of day is clearly stronger for you yet."}
							</Muted>
						</>
					) : (
						<Muted>No workouts in the last {PATTERN_LOOKBACK_DAYS} days.</Muted>
					)}
				</PatternCard>

				<PatternCard
					title="Exercises You Dropped"
					caption={`Done at least twice in ${PATTERN_LOOKBACK_DAYS} days, not in the last ${NEGLECTED_AFTER_DAYS}`}
				>
					{neglected.length > 0 ? (
						<ul className="space-y-2">
							{neglected.map((exercise) => (
								<li
									key={exercise.name}
									className="flex justify-between gap-4 text-sm"
								>
									<span className="text-foreground">{exercise.name}</span>
									<span className="text-muted-foreground font-data">
										{exercise.daysSince} days ago
									</span>
								</li>
							))}
						</ul>
					) : (
						<Muted>Nothing has dropped out of your training.</Muted>
					)}
				</PatternCard>
			</div>
		</section>
	);
}
