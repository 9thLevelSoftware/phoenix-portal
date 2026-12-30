import { formatVolume, type WeightUnit } from "@/lib/units";

/** True once the challenge window has closed. */
export function isChallengeEnded(
	challenge: { end_date: string | null },
	now = Date.now(),
): boolean {
	return (
		challenge.end_date != null && new Date(challenge.end_date).getTime() < now
	);
}

export function formatChallengeValue(
	value: number,
	challengeType: string,
	unit: WeightUnit,
	targetUnit?: string | null,
): string {
	if (challengeType === "volume") {
		// Volume challenges count total load (per cable x cables used; KD-8).
		return `${formatVolume(value, unit)} total`;
	}
	return `${value.toLocaleString()}${targetUnit ? ` ${targetUnit}` : ""}`;
}
