import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "@/test/test-utils";
import { TrainingPatterns } from "../analytics/TrainingPatterns";

const queryFn = vi.fn();
const optionsArgs = vi.fn();

vi.mock("@/queries/body-intelligence", () => ({
	bodyIntelligenceOptions: (...args: unknown[]) => {
		optionsArgs(...args);
		return { queryKey: ["patterns", ...args], queryFn, retry: false };
	},
}));

const daysAgo = (days: number) =>
	new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

const row = (name: string, days: number, mode = "OLD_SCHOOL") => ({
	name,
	muscle_group: "General",
	sets: [{ id: "s", actual_reps: 8, weight_kg: 40, workout_mode: mode }],
	workout_sessions: { started_at: daysAgo(days) },
});

describe("TrainingPatterns", () => {
	beforeEach(() => vi.clearAllMocks());

	it("shows all four patterns for the active profile", async () => {
		queryFn.mockResolvedValue([
			row("Bench Press", 1),
			row("Bent Over Row", 1, "ECHO"),
			row("Hammer Curl", 35),
			row("Hammer Curl", 30),
		]);
		renderWithProviders(<TrainingPatterns userId="u" profileId="p" />);

		expect(await screen.findByText("Hammer Curl")).toBeInTheDocument();
		expect(screen.getByText("30 days ago")).toBeInTheDocument();
		expect(screen.getAllByText("50% · 1 set")).toHaveLength(4);
		expect(screen.getByText("Echo")).toBeInTheDocument();
		expect(
			screen.getByText("Add leg sets: squats, lunges and deadlifts."),
		).toBeInTheDocument();
		expect(
			screen.getByText("No time of day is clearly stronger for you yet."),
		).toBeInTheDocument();
		expect(optionsArgs).toHaveBeenCalledWith("u", 90, "p");
	});

	it("offers a retry when loading fails", async () => {
		queryFn.mockRejectedValueOnce(new Error("offline"));
		queryFn.mockResolvedValueOnce([]);
		renderWithProviders(<TrainingPatterns userId="u" />);

		await userEvent.click(
			await screen.findByRole("button", { name: "Try again" }),
		);
		expect(
			await screen.findByText("Nothing has dropped out of your training."),
		).toBeInTheDocument();
	});
});
