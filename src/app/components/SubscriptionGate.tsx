import type { ReactNode } from "react";
import { UpgradePrompt } from "@/app/components/UpgradePrompt";
import { Button } from "@/app/components/ui/button";
import { Skeleton } from "@/app/components/ui/skeleton";
import { useSubscription } from "@/hooks/useSubscription";
import { TIER_LEVEL } from "@/lib/subscription-entitlement";

interface SubscriptionGateProps {
	requiredTier: "EMBER" | "FLAME" | "INFERNO";
	children: ReactNode;
	fallback?: ReactNode;
	featureName?: string;
}

export function SubscriptionGate({
	requiredTier,
	children,
	fallback,
	featureName,
}: SubscriptionGateProps) {
	const { tier, isLoading, isError, refetch } = useSubscription();

	if (isLoading) {
		return <Skeleton className="h-32 w-full" />;
	}

	if (isError) {
		return (
			<div
				className="flex flex-col items-center justify-center py-16 text-center"
				data-testid="subscription-error"
			>
				<p className="mb-2 text-lg text-foreground">
					Couldn't load your subscription
				</p>
				<p className="mb-6 max-w-sm text-sm text-muted-foreground">
					Billing status is unavailable. Retry to continue — this is not a free
					plan.
				</p>
				<Button variant="outline" onClick={() => void refetch()}>
					Retry
				</Button>
			</div>
		);
	}

	if (TIER_LEVEL[tier] >= TIER_LEVEL[requiredTier]) {
		return <>{children}</>;
	}

	// `null` is a deliberate "render nothing", so only an omitted fallback gets
	// the upgrade card.
	if (fallback !== undefined) return <>{fallback}</>;

	return (
		<UpgradePrompt requiredTier={requiredTier} featureName={featureName} />
	);
}
