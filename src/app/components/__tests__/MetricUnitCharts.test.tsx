import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RomTrend } from "@/app/components/charts/RomTrend";
import { VelocityProfile } from "@/app/components/charts/VelocityProfile";
import { repSummarySchema } from "@/schemas/telemetry";

// Synthetic rep already expressed in canonical m/s and mm, not a historical row.
const rep = repSummarySchema.parse({
	id: "00000000-0000-4000-8000-000000000001",
	set_id: "00000000-0000-4000-8000-000000000002",
	rep_number: 1,
	mean_velocity_mps: 0.45,
	peak_velocity_mps: 0.72,
	rom_mm: 450,
	tut_ms: 1000,
	mean_force_n: 100,
	peak_force_n: 100,
	left_force_avg: 50,
	right_force_avg: 50,
	asymmetry_pct: 0,
	vbt_zone: "strength",
});

describe("canonical rep units at chart display", () => {
	it("displays mean and peak velocity in m/s without rescaling", () => {
		render(<VelocityProfile repSummaries={[rep]} />);
		const chart = within(
			screen.getByRole("img", { name: /Peak velocity: 0\.72 m\/s\./ }),
		);
		expect(
			chart.getByRole("columnheader", { name: "Mean Velocity (m/s)" }),
		).toBeInTheDocument();
		expect(
			chart.getByRole("columnheader", { name: "Peak Velocity (m/s)" }),
		).toBeInTheDocument();
		expect(
			chart.getByRole("row", { name: "Rep 1 0.45 0.72" }),
		).toBeInTheDocument();
	});

	it("displays range of motion in mm without rescaling", () => {
		render(<RomTrend repSummaries={[rep]} />);
		const chart = within(
			screen.getByRole("img", { name: /Average ROM: 450 mm\./ }),
		);
		expect(
			chart.getByRole("columnheader", { name: "ROM (mm)" }),
		).toBeInTheDocument();
		expect(chart.getByRole("row", { name: "Rep 1 450.0" })).toBeInTheDocument();
	});
});
