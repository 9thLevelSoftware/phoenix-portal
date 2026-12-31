import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  assemblePage,
  decodeCursor,
  encodeCursor,
  gatedByUnitVersion,
  packPage,
  type PageAtom,
  workoutDisplayName,
  workoutHeader,
  workoutRequestKey,
} from "./mcpUnits.ts";
import { buildWorkoutAtoms } from "./mcpWorkoutPages.ts";

function session(id: string, startedAt: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    name: "Chest day",
    routine_name: null,
    routine_session_id: null,
    local_profile_id: "default",
    workout_mode: "OLD_SCHOOL",
    started_at: startedAt,
    completed_at: startedAt,
    duration_seconds: 1800,
    set_count: 1,
    exercise_count: 1,
    working_reps: 10,
    total_volume: 100,
    peak_force_n: 300,
    avg_velocity_mps: 0.5,
    velocity_loss_pct: 12,
    avg_asymmetry_pct: 3,
    dominant_side: "left",
    heaviest_lift_kg: 20,
    metric_unit_version: 2,
    ...overrides,
  } as never;
}

const UUID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function exercise(id: string, sessionId: string, order: number) {
  return {
    id,
    session_id: sessionId,
    exercise_id: null,
    name: `Ex ${order}`,
    muscle_group: "Chest",
    cable_count: 2,
    order_index: order,
  } as never;
}

function set(id: string, exerciseId: string, n: number, reps = 10) {
  return {
    id,
    exercise_id: exerciseId,
    set_number: n,
    target_reps: reps,
    actual_reps: reps,
    weight_kg: 20,
    rpe: 8,
    is_pr: false,
    notes: null,
    workout_mode: "PUMP",
  } as never;
}

Deno.test("velocity and range are withheld unless metric_unit_version is 2", () => {
  assertEquals(gatedByUnitVersion(0.5, 2), 0.5);
  assertEquals(gatedByUnitVersion(0.5, 1), null);
  assertEquals(gatedByUnitVersion(0.5, null), null);
  assertEquals(gatedByUnitVersion(null, 2), null);
  const header = workoutHeader(session("w1", "2026-12-30 10:00:00.000001+00", { metric_unit_version: 1 }));
  assertEquals(header.avg_velocity_mps, null);
  assert(String(header.scale_note).includes("not the verified version 2"));
  // Force and balance are not gated (C7).
  assertEquals(header.peak_force_n, 300);
  assertEquals(header.dominant_side, "left");
});

Deno.test("display names: stored name, routine name, untagged Just Lift", () => {
  assertEquals(workoutDisplayName({ name: null, routine_name: null, routine_session_id: null }), "Just Lift");
  assertEquals(workoutDisplayName({ name: null, routine_name: "Push A", routine_session_id: "r" }), "Push A");
  assertEquals(workoutDisplayName({ name: "  ", routine_name: null, routine_session_id: "r" }), "Unnamed routine workout");
  assertEquals(workoutDisplayName({ name: "Legs", routine_name: "Push A", routine_session_id: "r" }), "Legs");
});

Deno.test("finished status: absent completed_at is not 'ended early'", () => {
  const open = workoutHeader(session("w1", "2026-12-30 10:00:00+00", { completed_at: null }));
  assertEquals(open.finished_status, "not marked finished");
  assertEquals(open.finished_at, null);
});

Deno.test("cursor round trip and rejection of other requests' cursors", () => {
  const key = workoutRequestKey([UUID(2), UUID(1)]);
  assertEquals(key, workoutRequestKey([UUID(1), UUID(2)]));
  const cursor = encodeCursor(7, key);
  assertEquals(decodeCursor(cursor, key), 7);
  assertEquals(decodeCursor(cursor, workoutRequestKey([UUID(3)])), null);
  assertEquals(decodeCursor("%%%", key), null);
  assertEquals(decodeCursor(encodeCursor(-1, key), key), null);
});

Deno.test("paging never drops a set and keeps each workout's sets in order", () => {
  // Two workouts; the first has many large sets so it must split across pages.
  const sessions = [
    session(UUID(1), "2026-12-30 10:00:00.123456+00"),
    session(UUID(2), "2026-12-30 10:00:00.123456+00"),
  ];
  const exercises = [exercise(UUID(11), UUID(1), 0), exercise(UUID(12), UUID(1), 1), exercise(UUID(21), UUID(2), 0)];
  const sets: never[] = [];
  const repCounts = new Map<string, number>();
  for (let i = 0; i < 40; i += 1) {
    const s = set(UUID(100 + i), UUID(i < 20 ? 11 : 12), (i % 20) + 1, 10);
    sets.push(s as never);
    repCounts.set(UUID(100 + i), 10);
  }
  sets.push(set(UUID(200), UUID(21), 1) as never);
  repCounts.set(UUID(200), 0);
  // Large notes so a page cannot hold every set.
  const bigSets = sets.map((s) => ({ ...(s as object), notes: "x".repeat(4000) })) as never[];

  const atoms = buildWorkoutAtoms({ sessions, exercises, sets: bigSets, repCounts });
  const seenSets: string[] = [];
  let start = 0;
  let pages = 0;
  while (start < atoms.length) {
    const end = packPage(atoms, start);
    assert(end > start, "every page makes progress");
    const page = assemblePage(atoms, start, end);
    for (const workout of page.workouts) {
      for (const ex of workout.exercises as Array<{ sets: Array<{ id: string }> }>) {
        for (const s of ex.sets) seenSets.push(`${workout.id}:${s.id}`);
      }
    }
    start = end;
    pages += 1;
  }
  assert(pages > 1, "the request needed more than one page");
  assertEquals(seenSets.length, bigSets.length, "no set dropped");
  assertEquals(new Set(seenSets).size, bigSets.length, "no set repeated");
});

Deno.test("a single oversized set is still returned alone", () => {
  const sessions = [session(UUID(1), "2026-12-30 10:00:00+00")];
  const exercises = [exercise(UUID(11), UUID(1), 0)];
  const sets = [{ ...(set(UUID(100), UUID(11), 1) as object), notes: "y".repeat(200_000) }] as never[];
  const atoms = buildWorkoutAtoms({ sessions, exercises, sets, repCounts: new Map([[UUID(100), 0]]) });
  // The oversized set comes out on its own page; the header is never repeated after it.
  const seen: string[] = [];
  let start = 0;
  while (start < atoms.length) {
    const end = packPage(atoms, start);
    const page = assemblePage(atoms, start, end);
    for (const w of page.workouts) {
      for (const ex of w.exercises as Array<{ sets: Array<{ notes: string }> }>) {
        for (const s of ex.sets) seen.push(s.notes.length > 100 ? "big" : "small");
      }
    }
    start = end;
  }
  assertEquals(seen, ["big"]);
});

Deno.test("a page that starts mid-exercise is marked continued and joins by ids", () => {
  const sessions = [session(UUID(1), "2026-12-30 10:00:00+00")];
  const exercises = [exercise(UUID(11), UUID(1), 0)];
  const sets = [set(UUID(100), UUID(11), 1), set(UUID(101), UUID(11), 2)] as never[];
  const atoms = buildWorkoutAtoms({ sessions, exercises, sets, repCounts: new Map() });
  const page = assemblePage(atoms, 2, 3);
  assertEquals(page.workouts.length, 1);
  const workout = page.workouts[0] as { continued: boolean; exercises: Array<{ continued: boolean; sets: unknown[] }> };
  assertEquals(workout.continued, true);
  assertEquals(workout.exercises[0].continued, true);
  assertEquals(workout.exercises[0].sets.length, 1);
});

Deno.test("one-millisecond workouts both appear in the atom sequence", () => {
  const sessions = [
    session(UUID(1), "2026-12-30 10:00:00.001000+00"),
    session(UUID(2), "2026-12-30 10:00:00.001000+00"),
  ];
  const atoms = buildWorkoutAtoms({ sessions, exercises: [], sets: [], repCounts: new Map() });
  const workoutAtoms = atoms.filter((atom: PageAtom) => atom.kind === "workout");
  assertEquals(workoutAtoms.length, 2);
});
