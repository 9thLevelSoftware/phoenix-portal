import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "@/test/test-utils";
import { Challenges } from "../Challenges";

const mockAuth = vi.hoisted(() => ({
	useAuth: () => ({
		user: { id: "test-user-id", email: "test@example.com" },
		session: { user: { id: "test-user-id" }, access_token: "test-token" },
		loading: false,
		signOut: () => Promise.resolve(),
	}),
}));

vi.mock("@/app/hooks/useAuth", () => mockAuth);
vi.mock("@/providers/AuthProvider", () => mockAuth);

const data = vi.hoisted(() => ({
	list: [] as unknown[],
	joined: [] as unknown[],
	current: {} as Record<string, number>,
}));

vi.mock("@/queries/challenges", () => ({
	challengeListOptions: () => ({
		queryKey: ["challenges", "list"],
		queryFn: async () => data.list,
	}),
	userChallengesOptions: () => ({
		queryKey: ["challenges", "user"],
		queryFn: async () => data.joined,
	}),
	challengeProgressOptions: (
		_userId: string,
		id: string,
		_type: string,
		target: number,
	) => ({
		queryKey: ["challenges", id, "progress"],
		queryFn: async () => {
			const current = data.current[id] ?? 0;
			return {
				current,
				target,
				percentage: Math.min(100, Math.round((current / target) * 100)),
			};
		},
	}),
}));

const DAY = 86_400_000;

function challenge(id: string, name: string, endsInDays: number) {
	return {
		id,
		name,
		description: `${name} description`,
		challenge_type: "frequency",
		target_value: 300,
		target_unit: "workouts",
		start_date: new Date(Date.now() - 40 * DAY).toISOString(),
		end_date: new Date(Date.now() + endsInDays * DAY).toISOString(),
		difficulty: "easy",
		prize: "Some Badge",
		created_at: new Date().toISOString(),
		is_active: true,
	};
}

const join = (c: ReturnType<typeof challenge>) => ({
	id: `join-${c.id}`,
	challenge_id: c.id,
	user_id: "test-user-id",
	joined_at: c.start_date,
	completed_at: null,
	challenges: c,
});

describe("Challenges", () => {
	beforeEach(() => {
		data.list = [];
		data.joined = [];
		data.current = {};
	});

	it("renders without crashing", () => {
		const { container } = renderWithProviders(<Challenges />);
		// Component renders loading skeletons while queries are pending
		expect(container.firstChild).toBeTruthy();
	});

	it("does not offer a challenge that has ended", async () => {
		data.list = [
			challenge("open", "Open one", 5),
			challenge("over", "Expired one", -5),
		];
		renderWithProviders(<Challenges />);

		expect((await screen.findAllByText("Open one")).length).toBeGreaterThan(0);
		expect(screen.queryByText("Expired one")).not.toBeInTheDocument();
	});

	it("files reached and expired challenges under past", async () => {
		const reached = challenge("reached", "Reached one", 5);
		// 299 of 300 rounds to 100% but the target is not reached.
		const close = challenge("close", "Close one", 5);
		const missed = challenge("missed", "Missed one", -5);
		data.list = [reached, close, missed];
		data.joined = [join(reached), join(close), join(missed)];
		data.current = { reached: 300, close: 299, missed: 4 };
		renderWithProviders(<Challenges />);

		const pastTab = await screen.findByRole("tab", { name: "Past Challenges" });
		await userEvent.click(pastTab);
		const panel = screen.getByRole("tabpanel", { name: "Past Challenges" });

		expect(await within(panel).findByText("Reached one")).toBeInTheDocument();
		expect(within(panel).getByText("Missed one")).toBeInTheDocument();
		expect(within(panel).queryByText("Close one")).not.toBeInTheDocument();
		expect(within(panel).getByText("Completed")).toBeInTheDocument();
		expect(within(panel).getByText("Ended")).toBeInTheDocument();
		// Only the reached one shows its reward.
		expect(within(panel).getAllByText("Some Badge")).toHaveLength(1);
	});
});
