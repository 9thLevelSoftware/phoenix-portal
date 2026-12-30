// Recovery Readiness Score — Pure ACWR Computation
// Medical liability: 14-day minimum gate, descriptive language only, no imperative commands
//
// PARITY: window, curve and thresholds match the phone app's ReadinessEngine
// (Project-Phoenix-MP, domain/premium/ReadinessEngine.kt), so both show the
// same score for the same training. Mirror any change there. The one portal
// extra is the clamped early estimate between 14 and 28 days; the phone shows
// nothing until day 28.

// --- Constants ---

export const ACWR_SWEET_SPOT = { min: 0.8, max: 1.3 } as const;
export const ACWR_DANGER_HIGH = 1.5;
export const ACWR_DANGER_LOW = 0.5;
export const CHRONIC_WINDOW_DAYS = 28;
export const CHRONIC_WEEKS = CHRONIC_WINDOW_DAYS / 7;
export const RECENT_WINDOW_DAYS = 14;
export const MIN_RECENT_SESSIONS = 3;
export const GATING_THRESHOLD_DAYS = 14;
export const CLAMPING_THRESHOLD_DAYS = 28;
export const CLAMP_MIN = 25;
export const CLAMP_MAX = 75;

export const STATUS_LABELS = {
	elevated: "Your recovery capacity appears elevated",
	moderate: "Your training load appears balanced",
	low: "Your recent training volume suggests increased fatigue",
} as const;

// --- Types ---

export interface RecoverySession {
	started_at: Date;
	total_volume: number;
}

export interface CyclePosition {
	currentWeek: number;
	durationWeeks: number;
	status: "active" | "completed" | "draft";
}

export interface RecoveryInput {
	sessions: RecoverySession[];
	daysSinceFirstSession: number;
	cyclePosition?: CyclePosition | null;
}

export type RecoveryStatus = "elevated" | "moderate" | "low";

export interface RecoveryFactors {
	acwr: number;
	weeklyVolume: number;
	chronicVolume: number;
	trainingFrequency: number;
	restDays: number;
	cyclePosition: string | null;
}

/** "baseline": history too short. "recent-sessions": too little recent load. */
export type RecoveryGateReason = "baseline" | "recent-sessions";

export interface RecoveryResult {
	score: number;
	status: RecoveryStatus;
	label: string;
	isGated: boolean;
	gateReason?: RecoveryGateReason;
	isClamped: boolean;
	factors: RecoveryFactors;
}

// --- Helpers ---

/** Start of a rolling window of exact 24-hour days, as on the phone. */
function windowStart(days: number): Date {
	return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

/** Count unique calendar days with at least one session in the last N days */
function countTrainingDaysInWindow(
	sessions: RecoverySession[],
	days: number,
): number {
	const cutoff = windowStart(days);

	const uniqueDays = new Set<string>();
	for (const s of sessions) {
		if (s.started_at >= cutoff) {
			uniqueDays.add(s.started_at.toISOString().slice(0, 10));
		}
	}
	return uniqueDays.size;
}

/** Sum total volume for sessions within the last N days */
function volumeInWindow(sessions: RecoverySession[], days: number): number {
	const cutoff = windowStart(days);

	let total = 0;
	for (const s of sessions) {
		if (s.started_at >= cutoff) {
			total += s.total_volume;
		}
	}
	return total;
}

/** Phone parity: mapAcwrToScore. Peaks at 1.0 and truncates to an integer. */
function scoreACWR(acwr: number): number {
	let score: number;
	if (acwr < ACWR_DANGER_LOW) {
		score = 30;
	} else if (acwr < ACWR_SWEET_SPOT.min) {
		score = 30 + ((acwr - 0.5) / 0.3) * 40;
	} else if (acwr <= ACWR_SWEET_SPOT.max) {
		score = 70 + (1 - Math.abs(acwr - 1) / 0.3) * 30;
	} else if (acwr <= ACWR_DANGER_HIGH) {
		score = 40 + ((1.5 - acwr) / 0.2) * 30;
	} else {
		score = 40 * (1 - Math.min((acwr - 1.5) / 0.5, 1));
	}
	// The epsilon absorbs binary rounding at zone edges (1.3 must give 70).
	return Math.max(0, Math.min(100, Math.trunc(score + 1e-6)));
}

/** Name the position in the active cycle. Context only: not in the score. */
function describeCyclePosition(
	cycle: CyclePosition | null | undefined,
): string | null {
	if (!cycle || cycle.status !== "active") return null;

	const { currentWeek, durationWeeks } = cycle;
	const week = `Week ${currentWeek}/${durationWeeks}`;
	if (currentWeek % 4 === 0) return `${week} — deload`;
	if (currentWeek >= durationWeeks) return `${week} — peak`;
	return `${week} — mid-cycle`;
}

/** Map raw score to status */
function getStatus(score: number): RecoveryStatus {
	if (score >= 70) return "elevated";
	if (score >= 40) return "moderate";
	return "low";
}

function gatedResult(gateReason: RecoveryGateReason): RecoveryResult {
	return {
		score: 0,
		status: "low",
		label: STATUS_LABELS.low,
		isGated: true,
		gateReason,
		isClamped: false,
		factors: {
			acwr: 0,
			weeklyVolume: 0,
			chronicVolume: 0,
			trainingFrequency: 0,
			restDays: 0,
			cyclePosition: null,
		},
	};
}

// --- Main ---

export function computeReadinessScore(input: RecoveryInput): RecoveryResult {
	const { sessions, daysSinceFirstSession, cyclePosition } = input;

	if (daysSinceFirstSession < GATING_THRESHOLD_DAYS) {
		return gatedResult("baseline");
	}

	const recentCutoff = windowStart(RECENT_WINDOW_DAYS);
	const recentCount = sessions.filter(
		(s) => s.started_at >= recentCutoff,
	).length;
	const weeklyVolume = volumeInWindow(sessions, 7);
	const chronicVolume = volumeInWindow(sessions, CHRONIC_WINDOW_DAYS);
	if (recentCount < MIN_RECENT_SESSIONS || chronicVolume <= 0) {
		return gatedResult("recent-sessions");
	}

	const acwr = weeklyVolume / (chronicVolume / CHRONIC_WEEKS);
	const trainingFrequency = countTrainingDaysInWindow(sessions, 7);
	// A rolling 7-day window can touch 8 calendar dates.
	const restDays = Math.max(0, 7 - trainingFrequency);

	const isClamped = daysSinceFirstSession < CLAMPING_THRESHOLD_DAYS;
	let score = scoreACWR(acwr);
	if (isClamped) score = Math.max(CLAMP_MIN, Math.min(CLAMP_MAX, score));

	const status = getStatus(score);

	return {
		score,
		status,
		label: STATUS_LABELS[status],
		isGated: false,
		isClamped,
		factors: {
			acwr: Math.round(acwr * 100) / 100,
			weeklyVolume: Math.round(weeklyVolume),
			chronicVolume: Math.round(chronicVolume),
			trainingFrequency,
			restDays,
			cyclePosition: describeCyclePosition(cyclePosition),
		},
	};
}
