import {
	ArrowLeft,
	ExternalLink,
	HelpCircle,
	MessageSquare,
} from "lucide-react";
import { motion } from "motion/react";
import { Link, useNavigate } from "react-router";
import {
	Accordion,
	AccordionContent,
	AccordionItem,
	AccordionTrigger,
} from "@/app/components/ui/accordion";
import { Button } from "@/app/components/ui/button";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@/app/components/ui/card";
import { fadeUp } from "@/lib/animations";
import { PORTAL_ISSUES_URL } from "@/lib/externalLinks";
import { PhoenixLogo } from "./PhoenixLogo";

interface FAQCategory {
	title: string;
	items: { question: string; answer: React.ReactNode }[];
}

const faqCategories: FAQCategory[] = [
	{
		title: "Getting Started",
		items: [
			{
				question: "What is Phoenix Portal?",
				answer: (
					<p>
						Phoenix Portal is the web companion to the Project Phoenix app, a
						community project for Phoenix-compatible fitness machines. It keeps
						a cloud copy of your training, shows your progress on a larger
						screen, and lets you build routines and training cycles that sync
						back to your phone. Your workouts themselves run in the mobile app.
					</p>
				),
			},
			{
				question: "How do I get started?",
				answer: (
					<p>
						Sign up for an account, connect your mobile app, and your workouts
						will sync automatically. Once linked, every session recorded on your
						Phoenix fitness machine appears in the portal within seconds.
					</p>
				),
			},
			{
				question: "What devices are supported?",
				answer: (
					<p>
						Phoenix Portal runs in any modern web browser on desktop, tablet, or
						phone. It&apos;s designed as a companion to the mobile app, giving
						you a full-screen view of your training data wherever you prefer to
						review it.
					</p>
				),
			},
		],
	},
	{
		title: "Subscriptions & Pricing",
		items: [
			{
				question: "What subscription tiers are available?",
				answer: (
					<p>
						We offer three tiers: <strong>Ember</strong> ($5/mo — cloud sync,
						dashboard, workout history, session detail, goals, and recovery),{" "}
						<strong>Flame</strong> ($15/mo — everything in Ember plus analytics,
						community, routines, cycles, leaderboards, challenges, compare,
						session replay, and third-party connections like Strava, Hevy, and
						Liftosaur), and <strong>Inferno</strong> ($25/mo — everything in
						Flame plus advanced biomechanics: force, VBT, ROM, SRA, and form).
						Fitbit and Garmin Connect are not available yet. See the{" "}
						<Link to="/pricing" className="text-primary hover:underline">
							Pricing page
						</Link>{" "}
						for full details.
					</p>
				),
			},
			{
				question: "Can I cancel my subscription?",
				answer: (
					<p>
						Yes, you can cancel anytime from your{" "}
						<Link to="/profile" className="text-primary hover:underline">
							Profile
						</Link>{" "}
						page or the{" "}
						<Link to="/pricing" className="text-primary hover:underline">
							Pricing
						</Link>{" "}
						page. Your access continues until the end of the current billing
						period — no partial refunds, but no surprise charges either.
					</p>
				),
			},
			{
				question: "Is there a free trial?",
				answer: (
					<p>
						There is no free trial. You can create an account and compare plans
						without paying, and you need at least the Ember plan to sync
						workouts and use the dashboard. You can cancel at any time.
					</p>
				),
			},
		],
	},
	{
		title: "Data & Privacy",
		items: [
			{
				question: "How is my data stored?",
				answer: (
					<p>
						Your data is stored securely on Supabase (hosted in the AU region),
						encrypted at rest and in transit. We follow industry best practices
						for data protection. Read our{" "}
						<Link to="/privacy" className="text-primary hover:underline">
							Privacy Policy
						</Link>{" "}
						for full details on data handling and your rights.
					</p>
				),
			},
			{
				question: "Can I export my data?",
				answer: (
					<p>
						Yes. In compliance with GDPR, you can export all your personal data
						from Profile settings. The export generates a ZIP file containing
						your workouts, analytics, routines, and account information.
					</p>
				),
			},
			{
				question: "Can I delete my account?",
				answer: (
					<p>
						Yes. You can request account deletion from Profile settings.
						There&apos;s a 30-day grace period during which you can reverse the
						decision. After that, all your data is permanently removed from our
						systems.
					</p>
				),
			},
		],
	},
	{
		title: "Training & Features",
		items: [
			{
				question: "How does workout syncing work?",
				answer: (
					<p>
						When you finish a workout, the mobile app sends it to your account
						and any open portal page updates by itself. If your phone is
						offline, the workout stays on your phone and syncs once it is back
						online. Routines and cycles you build in the portal reach your phone
						the next time it syncs.
					</p>
				),
			},
			{
				question: "What analytics are available?",
				answer: (
					<p>
						Ember includes your dashboard, workout history, goals, and recovery.
						Flame adds volume trends, muscle balance, training load, and
						rep-by-rep session replay. Inferno adds force curves, velocity
						zones, range of motion, and form analysis.
					</p>
				),
			},
			{
				question: "Can I share routines with the community?",
				answer: (
					<p>
						Yes! You can share your routines and training cycles in the
						Community section. Other users can browse, save, and adapt shared
						routines for their own training.
					</p>
				),
			},
		],
	},
	{
		title: "Troubleshooting",
		items: [
			{
				question: "My workouts aren't showing up",
				answer: (
					<p>
						First, check that the mobile app has an active connection to the
						internet. Ensure your account is linked between the app and the
						portal (same email address). Workout data syncs whenever the app has
						connectivity — if you trained offline, data will appear once
						you&apos;re back online.
					</p>
				),
			},
			{
				question: "I can't access premium features",
				answer: (
					<p>
						Verify your subscription status in Profile settings. If your
						subscription appears active but features are locked, try signing out
						and back in to refresh your session. If the issue persists, open a
						GitHub issue (see below).
					</p>
				),
			},
		],
	},
];

export function FAQ() {
	const navigate = useNavigate();

	return (
		<div className="min-h-screen bg-background text-foreground">
			{/* Header */}
			<header className="sticky top-0 z-50 bg-surface-1 border-b border-secondary">
				<div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
					<div className="flex items-center justify-between">
						<div className="flex items-center gap-3">
							<PhoenixLogo />
							<span className="text-xl text-primary">Project Phoenix</span>
						</div>
						<Button
							variant="outline"
							size="sm"
							onClick={() => navigate(-1)}
							className="border-primary text-primary hover:bg-primary/10"
						>
							<ArrowLeft className="w-4 h-4 mr-2" />
							Back
						</Button>
					</div>
				</div>
			</header>

			{/* Content */}
			<main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
				<motion.div {...fadeUp}>
					{/* Page heading */}
					<div className="flex items-center gap-3 mb-2">
						<HelpCircle className="w-8 h-8 text-primary" />
						<h1 className="text-display-1">
							<span className="text-primary">Frequently Asked Questions</span>
						</h1>
					</div>
					<p className="text-xl text-muted-foreground mb-12">
						Find answers to common questions about Phoenix Portal, your training
						data, and account management.
					</p>

					{/* FAQ categories and contact section */}
					<article className="space-y-10">
						{faqCategories.map((category) => (
							<section key={category.title}>
								<h2 className="text-2xl font-semibold text-foreground mb-4">
									{category.title}
								</h2>
								<Accordion type="single" collapsible className="w-full">
									{category.items.map((item) => (
										<AccordionItem
											key={`${category.title}-${item.question}`}
											value={`${category.title}-${item.question}`}
										>
											<AccordionTrigger className="text-base">
												{item.question}
											</AccordionTrigger>
											<AccordionContent className="text-muted-foreground leading-relaxed">
												{item.answer}
											</AccordionContent>
										</AccordionItem>
									))}
								</Accordion>
							</section>
						))}

						{/* Contact section */}
						<div className="mt-16">
							<Card className="border-primary/20 bg-card/50">
								<CardHeader>
									<div className="flex items-center gap-3">
										<MessageSquare className="w-6 h-6 text-primary" />
										<CardTitle className="text-2xl font-semibold">
											Still Need Help?
										</CardTitle>
									</div>
								</CardHeader>
								<CardContent className="space-y-4">
									<div className="space-y-3">
										<div className="flex items-start gap-3">
											<ExternalLink className="w-5 h-5 text-primary mt-0.5 shrink-0" />
											<div>
												<p className="font-medium text-foreground">
													GitHub Issues
												</p>
												<p className="text-muted-foreground text-sm">
													For bug reports, feature requests, and technical
													support, open an issue on our GitHub repository. This
													is the primary support channel.
												</p>
												<a
													href={PORTAL_ISSUES_URL}
													target="_blank"
													rel="noopener noreferrer"
													className="inline-flex items-center gap-1 text-primary hover:underline text-sm mt-1"
												>
													Open an issue on GitHub
													<ExternalLink className="w-3.5 h-3.5" />
												</a>
											</div>
										</div>

										<div className="flex items-start gap-3">
											<MessageSquare className="w-5 h-5 text-primary mt-0.5 shrink-0" />
											<div>
												<p className="font-medium text-foreground">Community</p>
												<p className="text-muted-foreground text-sm">
													For workout-related questions, training advice, and
													routine sharing, check out the Community section
													inside the app. Fellow Phoenix users are happy to
													help.
												</p>
											</div>
										</div>
									</div>

									<p className="text-xs text-muted-foreground pt-2 border-t border-border">
										Phoenix Portal is a solo-developer community project. GitHub
										issues are monitored regularly and are the fastest way to
										get a response.
									</p>
								</CardContent>
							</Card>
						</div>
					</article>
				</motion.div>
			</main>
		</div>
	);
}
