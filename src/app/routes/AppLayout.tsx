import { AnimatePresence, motion } from "motion/react";
import { Suspense } from "react";
import { ErrorBoundary } from "react-error-boundary";
import { useLocation, useOutlet } from "react-router";
import { AppSidebar } from "@/app/components/AppSidebar";
import { PageErrorFallback } from "@/app/components/ErrorFallback";
import { MobileBottomNav } from "@/app/components/MobileBottomNav";
import { OfflineBanner } from "@/app/components/OfflineBanner";
import { OnboardingOverlay } from "@/app/components/OnboardingOverlay";
import { PageLoading } from "@/app/components/PageLoading";
import { SkipToContent } from "@/app/components/SkipToContent";
import { SidebarInset, SidebarProvider } from "@/app/components/ui/sidebar";
import { WhatsNewBanner } from "@/app/components/WhatsNewBanner";
import { useOnboarding } from "@/hooks/useOnboarding";
import { useRealtimeSync } from "@/hooks/useRealtimeSync";
import { useStreakSync } from "@/hooks/useStreakSync";
import { pageTransition } from "@/lib/animations";

/**
 * Authenticated shell layout.
 * Renders AppSidebar (desktop left nav) + page content (Outlet) + MobileBottomNav.
 * The Toaster is mounted once in App so public routes can toast too.
 * useRealtimeSync is mounted here so it only runs when authenticated
 * and persists across route changes.
 *
 * Onboarding flow:
 * - New users (no workouts, no onboarding row) see OnboardingOverlay (3-step Dialog)
 * - Returning users (v1.0 mobile/web) see WhatsNewBanner above page content
 * - v1.1 users who completed onboarding see nothing
 *
 * SidebarProvider must live inside AppLayout (inside ProtectedRoute), NOT at router root.
 * AppSidebar and SidebarInset must be direct children of SidebarProvider's inner wrapper
 * for CSS peer selectors to work correctly.
 */
export function AppLayout() {
	useRealtimeSync();
	useStreakSync();
	const outlet = useOutlet();
	const location = useLocation();
	const routeId = location.pathname;
	const {
		needsOnboarding,
		needsWhatsNew,
		completeOnboarding,
		dismissWhatsNew,
	} = useOnboarding();

	return (
		<SidebarProvider defaultOpen={true}>
			{
				<div className="min-h-screen relative z-[10] flex w-full">
					<SkipToContent />
					<OfflineBanner />

					<div data-print-hide>
						<AppSidebar />
					</div>

					<SidebarInset className="bg-transparent">
						{needsOnboarding && (
							<OnboardingOverlay
								onComplete={() => completeOnboarding.mutate()}
							/>
						)}

						{needsWhatsNew && (
							<WhatsNewBanner onDismiss={() => dismissWhatsNew.mutate()} />
						)}

						<ErrorBoundary
							FallbackComponent={PageErrorFallback}
							resetKeys={[location.pathname, location.search]}
						>
							{/* Suspense sits inside motion.main on purpose. With it outside, a
							    lazy page suspending mid-entrance hid the animated element and
							    could leave it stuck at opacity 0 (a blank page). */}
							<AnimatePresence mode="wait">
								<motion.main
									key={routeId}
									id="main-content"
									{...pageTransition}
								>
									<Suspense fallback={<PageLoading />}>{outlet}</Suspense>
								</motion.main>
							</AnimatePresence>
						</ErrorBoundary>

						<div data-print-hide>
							<MobileBottomNav />
						</div>
					</SidebarInset>
				</div>
			}
		</SidebarProvider>
	);
}
