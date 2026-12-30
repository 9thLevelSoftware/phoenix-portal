import { useQuery } from "@tanstack/react-query";
import {
	ArrowDown,
	ArrowUp,
	Check,
	Equal,
	Loader2,
	Target,
} from "lucide-react";
import { Badge } from "@/app/components/ui/badge";
import { Button } from "@/app/components/ui/button";
import { Card } from "@/app/components/ui/card";
import { Skeleton } from "@/app/components/ui/skeleton";
import { displayExerciseName } from "@/lib/exercise-display";
import { formatWeight, type WeightUnit } from "@/lib/units";
import {
	type ExerciseReview,
	groupSetsByWeight,
	type ReviewExercise,
	type ReviewSet,
	type ReviewTrend,
	reviewWorkout,
} from "@/lib/workoutReview";
import { useAcceptSuggestedWeight } from "@/mutations/workoutReview";
import { useAuth } from "@/providers/AuthProvider";
import { workoutReviewOptions } from "@/queries/workoutReview";
import type { WorkoutSession } from "@/schemas/transforms";

const TREND: Record<
	ReviewTrend,
	{ label: string; icon: typeof ArrowUp; className: string }
> = {
	up: {
		label: "More than last time",
		icon: ArrowUp,
		className: "border-success/30 text-success",
	},
	same: {
		label: "Same as last time",
		icon: Equal,
		className: "border-secondary text-muted-foreground",
	},
	down: {
		label: "Less than last time",
		icon: ArrowDown,
		className: "border-accent/30 text-accent",
	},
};

function describeSets(sets: readonly ReviewSet[], unit: WeightUnit): string {
	return groupSetsByWeight(sets)
		.map(({ weightKg, reps }) => {
			const allEqual = reps.every((r) => r === reps[0]);
			const count = allEqual
				? `${reps.length} × ${reps[0]}`
				: `${reps.join(", ")} reps`;
			return weightKg > 0
				? `${count} at ${formatWeight(weightKg, unit)}`
				: count;
		})
		.join(" · ");
}

function ExerciseRow({
	review,
	unit,
	hasPrevious,
	isSaving,
	disabled,
	onAccept,
}: {
	review: ExerciseReview;
	unit: WeightUnit;
	hasPrevious: boolean;
	isSaving: boolean;
	disabled: boolean;
	onAccept: () => void;
}) {
	const { suggestion } = review;
	const trend = review.trend ? TREND[review.trend] : null;
	const name = displayExerciseName(review.name);

	return (
		<li className="py-4 first:pt-0 last:pb-0 space-y-2">
			<div className="flex flex-wrap items-center gap-2">
				<h4 className="font-medium text-foreground">{name}</h4>
				{trend && (
					<Badge variant="outline" className={trend.className}>
						<trend.icon className="w-3 h-3" />
						{trend.label}
					</Badge>
				)}
			</div>
			<dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
				<dt className="text-muted-foreground">This time</dt>
				<dd className="text-foreground font-data">
					{describeSets(review.current, unit)}
				</dd>
				{hasPrevious && (
					<>
						<dt className="text-muted-foreground">Last time</dt>
						<dd className="text-muted-foreground font-data">
							{review.previous
								? describeSets(review.previous, unit)
								: "Not done"}
							{review.modeChanged && " (different training mode)"}
						</dd>
					</>
				)}
			</dl>
			{suggestion && (
				<div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-background/60 border border-secondary p-3">
					<div className="text-sm">
						<p className="text-foreground">
							{suggestion.kind === "hold"
								? `Next time: stay at ${formatWeight(suggestion.currentKg, unit)}`
								: `Next time: ${formatWeight(suggestion.suggestedKg, unit)}, ${
										suggestion.kind === "increase" ? "up" : "down"
									} from ${formatWeight(suggestion.currentKg, unit)}`}
						</p>
						<p className="text-xs text-muted-foreground">{suggestion.reason}</p>
					</div>
					{suggestion.kind !== "hold" && (
						<Button
							size="sm"
							onClick={onAccept}
							disabled={disabled}
							aria-label={`Use ${formatWeight(suggestion.suggestedKg, unit)} for ${name}`}
						>
							{isSaving ? (
								<Loader2 className="w-4 h-4 mr-2 animate-spin" />
							) : (
								<Check className="w-4 h-4 mr-2" />
							)}
							Use this weight
						</Button>
					)}
				</div>
			)}
		</li>
	);
}

/** Compares a routine workout with the previous one and suggests weights. */
export function WorkoutReviewCard({
	session,
	unit,
}: {
	session: Pick<
		WorkoutSession,
		"id" | "routine_name" | "started_at" | "local_profile_id"
	> & { exercises: ReviewExercise[] };
	unit: WeightUnit;
}) {
	const { user } = useAuth();
	const { data, isPending, isError, refetch } = useQuery(
		workoutReviewOptions(user?.id ?? "", session),
	);
	const accept = useAcceptSuggestedWeight();

	const reviews = data
		? reviewWorkout({
				current: session.exercises,
				previous: data.previous?.exercises ?? null,
				routine: data.routine?.routine_exercises ?? null,
			})
		: [];
	const hasPrevious = data?.previous != null;

	// First time through, with nothing to suggest: there is nothing to review.
	if (data && !hasPrevious && !reviews.some((r) => r.suggestion)) return null;

	return (
		<Card className="bg-surface-2 border-secondary p-6" data-print-hide>
			<div>
				<h3 className="text-lg font-semibold text-foreground flex items-center gap-2">
					<Target className="w-5 h-5 text-primary" />
					Workout review
				</h3>
				<p className="text-sm text-muted-foreground">
					{data?.previous
						? `Compared with ${session.routine_name} on ${data.previous.startedAt.toLocaleDateString()}. `
						: ""}
					Weights are per cable.
				</p>
			</div>
			{isPending ? (
				<Skeleton className="h-24 w-full" />
			) : isError ? (
				<div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
					Couldn't load the comparison.
					<Button variant="outline" size="sm" onClick={() => void refetch()}>
						Retry
					</Button>
				</div>
			) : (
				<ul className="divide-y divide-secondary">
					{reviews.map((review) => (
						<ExerciseRow
							key={review.key}
							review={review}
							unit={unit}
							hasPrevious={hasPrevious}
							disabled={accept.isPending}
							isSaving={
								accept.isPending &&
								accept.variables?.routineExerciseId ===
									review.suggestion?.routineExerciseId
							}
							onAccept={() => {
								if (!review.suggestion || !data?.routine) return;
								accept.mutate({
									routineId: data.routine.id,
									routineExerciseId: review.suggestion.routineExerciseId,
									currentKg: review.suggestion.currentKg,
									suggestedKg: review.suggestion.suggestedKg,
								});
							}}
						/>
					))}
				</ul>
			)}
		</Card>
	);
}
