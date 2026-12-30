import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	computeReadinessScore,
	type RecoveryInput,
	STATUS_LABELS,
} from "../recovery";

// Helper: create N sessions spread over a date range
function makeSessions(
	count: number,
	daysBack: number,
	volumePerSession = 5000,
): RecoveryInput["sessions"] {
	const sessions: RecoveryInput["sessions"] = [];
	const now = new Date();
	for (let i = 0; i < count; i++) {
		const dayOffset = Math.round((daysBack / count) * i);
		const d = new Date(now);
		d.setDate(d.getDate() - dayOffset);
		sessions.push({ started_at: d, total_volume: volumePerSession });
	}
	return sessions;
}

// Helper: create sessions in the last N days with specific daily volumes
function makeSessionsInWindow(
	daysBack: number,
	sessionsPerWeek: number,
	volumePerSession = 5000,
): RecoveryInput["sessions"] {
	const sessions: RecoveryInput["sessions"] = [];
	const now = new Date();
	const totalSessions = Math.round((daysBack / 7) * sessionsPerWeek);
	for (let i = 0; i < totalSessions; i++) {
		const dayOffset = Math.round((daysBack / totalSessions) * i);
		const d = new Date(now);
		d.setDate(d.getDate() - dayOffset);
		sessions.push({ started_at: d, total_volume: volumePerSession });
	}
	return sessions;
}

describe("computeReadinessScore", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date("2026-03-01T12:00:00Z"));
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	// Test 1: User with 0 sessions
	it("returns isGated=true and score=0 for user with 0 sessions", () => {
		const result = computeReadinessScore({
			sessions: [],
			daysSinceFirstSession: 0,
		});
		expect(result.isGated).toBe(true);
		expect(result.score).toBe(0);
	});

	// Test 2: User with < 14 days of data
	it("returns isGated=true and score=0 for user with 10 days of data", () => {
		const sessions = makeSessions(5, 10);
		const result = computeReadinessScore({
			sessions,
			daysSinceFirstSession: 10,
		});
		expect(result.isGated).toBe(true);
		expect(result.score).toBe(0);
	});

	// Test 3: User with 15 days, balanced training -> clamped 25-75
	it("clamps score to 25-75 for user with 15 days of data", () => {
		const sessions = makeSessions(8, 15, 5000);
		const result = computeReadinessScore({
			sessions,
			daysSinceFirstSession: 15,
		});
		expect(result.isGated).toBe(false);
		expect(result.isClamped).toBe(true);
		expect(result.score).toBeGreaterThanOrEqual(25);
		expect(result.score).toBeLessThanOrEqual(75);
	});

	// Test 4: User with 35 days, balanced ACWR ~1.0 -> score ~70-90
	it("returns high score for 35 days of balanced training (ACWR ~1.0)", () => {
		// Consistent training: 4 sessions/week, same volume
		const sessions = makeSessionsInWindow(42, 4, 5000);
		const result = computeReadinessScore({
			sessions,
			daysSinceFirstSession: 35,
		});
		expect(result.isGated).toBe(false);
		expect(result.isClamped).toBe(false);
		expect(result.score).toBeGreaterThanOrEqual(60);
		expect(result.score).toBeLessThanOrEqual(100);
		expect(result.status).toBe("elevated");
	});

	// Test 5: User with 35 days, ACWR > 1.5 (spike) -> score < 40, status "low"
	it("returns low score for ACWR > 1.5 (training spike)", () => {
		// Create chronic baseline (weeks 2-6): low volume
		const now = new Date();
		const sessions: RecoveryInput["sessions"] = [];

		// Chronic period: 2 sessions/week at low volume for weeks 2-6
		for (let w = 1; w <= 5; w++) {
			for (let s = 0; s < 2; s++) {
				const d = new Date(now);
				d.setDate(d.getDate() - (w * 7 + s * 3));
				sessions.push({ started_at: d, total_volume: 2000 });
			}
		}

		// Acute spike: 6 sessions in last 7 days at very high volume
		for (let i = 0; i < 6; i++) {
			const d = new Date(now);
			d.setDate(d.getDate() - i);
			sessions.push({ started_at: d, total_volume: 15000 });
		}

		const result = computeReadinessScore({
			sessions,
			daysSinceFirstSession: 35,
		});
		expect(result.isGated).toBe(false);
		expect(result.score).toBeLessThan(50);
		expect(result.status).toBe("low");
	});

	// Test 6: User with 35 days, ACWR < 0.6 (detraining) -> low ACWR score
	it("returns low score for ACWR < 0.6 (detraining)", () => {
		const now = new Date();
		const sessions: RecoveryInput["sessions"] = [];

		// Heavy chronic: 6 sessions/week for weeks 2-6 at high volume
		for (let w = 1; w <= 5; w++) {
			for (let s = 0; s < 6; s++) {
				const d = new Date(now);
				d.setDate(d.getDate() - (w * 7 + s));
				sessions.push({ started_at: d, total_volume: 10000 });
			}
		}

		// Minimal acute: only 1 tiny session, plus train every day to kill rest score
		for (let i = 0; i < 7; i++) {
			const d = new Date(now);
			d.setDate(d.getDate() - i);
			sessions.push({ started_at: d, total_volume: 500 });
		}

		const result = computeReadinessScore({
			sessions,
			daysSinceFirstSession: 35,
		});
		expect(result.isGated).toBe(false);
		expect(result.factors.acwr).toBeLessThan(0.6);
		expect(result.score).toBeLessThan(50);
		expect(result.status).toBe("low");
	});

	// Test 7: the phone scores workload only, so the portal must too.
	it("does not change the score for rest days or cycle position", () => {
		const now = Date.now();
		const day = 24 * 60 * 60 * 1000;
		const weekly = (offsets: number[], volume: number) =>
			[0, 1, 2, 3].flatMap((w) =>
				offsets.map((d) => ({
					started_at: new Date(now - (w * 7 + d) * day - 1000),
					total_volume: volume,
				})),
			);
		const daily = computeReadinessScore({
			sessions: weekly([0, 1, 2, 3, 4, 5, 6], 1000),
			daysSinceFirstSession: 35,
		});
		const spaced = computeReadinessScore({
			sessions: weekly([0, 3], 3500),
			daysSinceFirstSession: 35,
			cyclePosition: { currentWeek: 3, durationWeeks: 3, status: "active" },
		});
		expect(daily.score).toBe(100);
		expect(spaced.score).toBe(100);
		expect(spaced.factors.restDays).toBeGreaterThan(daily.factors.restDays);
		expect(spaced.factors.cyclePosition).toContain("peak");
	});

	// Expected values follow ReadinessEngine.mapAcwrToScore in the phone app.
	it.each([
		[0.4, 30, "low"],
		[0.5, 30, "low"],
		[0.65, 50, "moderate"],
		// The phone jumps from just under 70 to 80 here; parity keeps that.
		[0.8, 80, "elevated"],
		[1.0, 100, "elevated"],
		[1.3, 70, "elevated"],
		[1.4, 55, "moderate"],
		[1.5, 40, "moderate"],
		[1.75, 20, "low"],
		[2.0, 0, "low"],
	])("matches the phone score at a workload ratio of %f", (acwr, score, status) => {
		const now = Date.now();
		const day = 24 * 60 * 60 * 1000;
		// acute / ((acute + older) / 4) = acwr, so older = acute * (4/acwr - 1)
		const acute = 1200;
		const older = acute * (4 / acwr - 1);
		const at = (days: number, total_volume: number) => ({
			started_at: new Date(now - days * day),
			total_volume,
		});
		const result = computeReadinessScore({
			sessions: [at(1, acute), at(9, older / 2), at(12, older / 2)],
			daysSinceFirstSession: 35,
		});
		expect(result.score).toBe(score);
		expect(result.status).toBe(status);
	});

	it("gives no score with fewer than 3 sessions in the last 14 days", () => {
		const now = Date.now();
		const day = 24 * 60 * 60 * 1000;
		const result = computeReadinessScore({
			sessions: [1, 5, 20, 25].map((d) => ({
				started_at: new Date(now - d * day),
				total_volume: 5000,
			})),
			daysSinceFirstSession: 35,
		});
		expect(result.isGated).toBe(true);
		expect(result.gateReason).toBe("recent-sessions");
	});

	it("gives no score when no volume was recorded", () => {
		const result = computeReadinessScore({
			sessions: makeSessionsInWindow(42, 4, 0),
			daysSinceFirstSession: 35,
		});
		expect(result.isGated).toBe(true);
		expect(result.gateReason).toBe("recent-sessions");
	});

	// Test 8: Score clamped to 25-75 when daysSinceFirstSession is 14-27
	it("clamps score to 25-75 range when daysSinceFirstSession is 14-27", () => {
		// Test at boundary: exactly 14 days
		const sessions14 = makeSessions(10, 14, 5000);
		const result14 = computeReadinessScore({
			sessions: sessions14,
			daysSinceFirstSession: 14,
		});
		expect(result14.isGated).toBe(false);
		expect(result14.isClamped).toBe(true);
		expect(result14.score).toBeGreaterThanOrEqual(25);
		expect(result14.score).toBeLessThanOrEqual(75);

		// Test at boundary: exactly 27 days
		const sessions27 = makeSessions(15, 27, 5000);
		const result27 = computeReadinessScore({
			sessions: sessions27,
			daysSinceFirstSession: 27,
		});
		expect(result27.isGated).toBe(false);
		expect(result27.isClamped).toBe(true);
		expect(result27.score).toBeGreaterThanOrEqual(25);
		expect(result27.score).toBeLessThanOrEqual(75);
	});

	// Test 9: Score NOT clamped when daysSinceFirstSession >= 28
	it("does not clamp score when daysSinceFirstSession >= 28", () => {
		const sessions = makeSessionsInWindow(42, 4, 5000);
		const result = computeReadinessScore({
			sessions,
			daysSinceFirstSession: 28,
		});
		expect(result.isClamped).toBe(false);

		// Score could be above 75 with balanced training
		const result35 = computeReadinessScore({
			sessions,
			daysSinceFirstSession: 35,
		});
		expect(result35.isClamped).toBe(false);
	});

	// Test 10: All labels are descriptive, no imperative words
	it("uses only descriptive labels — no imperative words", () => {
		const imperativeWords = [
			"should",
			"must",
			"rest",
			"stop",
			"do",
			"take",
			"need",
			"avoid",
		];

		// Check all STATUS_LABELS
		for (const [, label] of Object.entries(STATUS_LABELS)) {
			const lowerLabel = label.toLowerCase();
			for (const word of imperativeWords) {
				// Check for word boundaries to avoid false positives
				const regex = new RegExp(`\\b${word}\\b`, "i");
				expect(regex.test(lowerLabel)).toBe(false);
			}
		}

		// Check actual results across different scenarios
		const scenarios: RecoveryInput[] = [
			{
				sessions: makeSessionsInWindow(42, 4, 5000),
				daysSinceFirstSession: 35,
			},
			{
				sessions: makeSessionsInWindow(42, 2, 2000),
				daysSinceFirstSession: 35,
			},
			{ sessions: makeSessions(20, 42, 10000), daysSinceFirstSession: 35 },
		];

		for (const input of scenarios) {
			const result = computeReadinessScore(input);
			const lowerLabel = result.label.toLowerCase();
			for (const word of imperativeWords) {
				const regex = new RegExp(`\\b${word}\\b`, "i");
				expect(regex.test(lowerLabel)).toBe(false);
			}
		}
	});

	// Test 11: Factors object contains all required fields
	it("returns factors with acwr, weeklyVolume, chronicVolume, trainingFrequency, restDays, cyclePosition", () => {
		const sessions = makeSessionsInWindow(42, 4, 5000);
		const result = computeReadinessScore({
			sessions,
			daysSinceFirstSession: 35,
		});

		expect(result.factors).toHaveProperty("acwr");
		expect(result.factors).toHaveProperty("weeklyVolume");
		expect(result.factors).toHaveProperty("chronicVolume");
		expect(result.factors).toHaveProperty("trainingFrequency");
		expect(result.factors).toHaveProperty("restDays");
		expect(result.factors).toHaveProperty("cyclePosition");

		// Numeric values should be reasonable
		expect(typeof result.factors.acwr).toBe("number");
		expect(result.factors.acwr).toBeGreaterThan(0);
		expect(typeof result.factors.weeklyVolume).toBe("number");
		expect(typeof result.factors.chronicVolume).toBe("number");
		expect(typeof result.factors.trainingFrequency).toBe("number");
		expect(typeof result.factors.restDays).toBe("number");
	});
});
