import { createClient } from 'jsr:@supabase/supabase-js@2';
import { getCorsHeaders } from '../_shared/cors.ts';
import {
  createHevyPageFetcher,
  dropWorkoutsSentFromPhoenix,
  fetchHevyBackfill,
  fetchHevyEvents,
  HEVY_MAX_PAGES,
  HevyAuthError,
  HevyExportLedgerError,
  hevyExternalId,
  toExternalActivityRow,
  type HevyWorkout,
} from '../_shared/hevySync.ts';
import { decryptOAuthSecret, encryptOAuthSecret } from '../_shared/oauthTokenCrypto.ts';
import { checkManualSyncRateLimit } from '../_shared/manualSyncRateLimit.ts';
import { requireSubscription } from '../_shared/requireSubscription.ts';
import {
  completeSyncQueueEntry,
  createSyncQueueEntry,
  type DbClient,
  heartbeatSyncQueueEntry,
  noOwnedQueueRow,
  type OwnedQueueRow,
  releaseOwnedQueueRow,
  syncAlreadyQueuedResponse,
  syncQueueUnavailableResponse,
} from '../_shared/syncQueue.ts';
import { isServiceRoleBearer } from '../_shared/timingSafe.ts';

/**
 * Hevy Sync Edge Function
 *
 * Unlike OAuth providers, Hevy uses API key authentication.
 * - Receives { user_id, api_key? } in request body
 * - If api_key provided, stores it in oauth_tokens.api_key (server-only)
 * - Fetches workouts from Hevy API (requires Hevy PRO subscription)
 * - Falls back gracefully if API returns 401/403
 * - Normalizes and upserts to external_activities
 *
 * Two fetch modes (see fetchHevyBackfill / fetchHevyEvents):
 * - Initial / no prior sync: full paginated backfill via GET /v1/workouts.
 * - Incremental: GET /v1/workouts/events?since=<last_sync_at>, which reports
 *   both updates and deletions so removed Hevy workouts stop lingering here.
 *
 * The CSV import path in the portal UI remains available for non-PRO users.
 *
 * When dispatched by process-sync-queue the body also carries `queue_id`: the
 * run completes that row only, and renews its lease (heartbeat) while it runs.
 * process-sync-queue reclaims a hevy task after HEARTBEAT_LEASE_MS (5 minutes)
 * without a heartbeat. The lease is renewed on entry, after every fetched page
 * and after every upsert chunk, so the longest silent window is one request
 * (capped by PROVIDER_REQUEST_TIMEOUT_MS) or one upsert chunk. The body may
 * also carry `claim_generation` (`sync_queue.retry_count` of the claim this
 * dispatch holds). In-run `user_integrations` state writes go through
 * `save_sync_state_if_queue_owned` and must still match it.
 *
 * A browser-initiated run (user JWT, no `queue_id`) creates its OWN queue row
 * instead, directly in `processing`, and owns it exactly the same way. A
 * second concurrent sync loses the `sync_queue_one_active` race and is
 * answered with 409 `sync_already_queued`.
 */

/** Per-request ceiling for Hevy calls, so a hung request cannot outlast the lease. */
const PROVIDER_REQUEST_TIMEOUT_MS = 30_000;

export interface HevySyncDependencies {
  env: (key: string) => string | undefined;
  // deno-lint-ignore no-explicit-any
  createClient: (url: string, key: string, options?: any) => DbClient;
  /** Used for Hevy API calls. */
  fetch: typeof fetch;
  now: () => Date;
}

function defaultHevySyncDependencies(): HevySyncDependencies {
  return {
    env: (key) => Deno.env.get(key),
    createClient: (url, key, options) => createClient(url, key, options),
    fetch: (input, init) => fetch(input, init),
    now: () => new Date(),
  };
}

export function createHevySyncHandler(
  dependencies: HevySyncDependencies = defaultHevySyncDependencies(),
): (req: Request) => Promise<Response> {
  return (req) => hevySync(req, dependencies);
}

if (import.meta.main) {
  Deno.serve(createHevySyncHandler());
}

async function hevySync(req: Request, deps: HevySyncDependencies): Promise<Response> {
  // A browser-initiated run owns the row it created: hand it back when the run
  // ends badly, so the user's next manual sync is not refused with a 409 until
  // the lease expires. Queue-dispatched rows deliberately stay `processing`
  // for process-sync-queue to re-run (PR 51).
  const owned: OwnedQueueRow = noOwnedQueueRow();
  const response = await runHevySync(req, deps, owned);
  if (!response.ok) await releaseOwnedQueueRow(owned);
  return response;
}

async function runHevySync(
  req: Request,
  deps: HevySyncDependencies,
  owned: OwnedQueueRow,
): Promise<Response> {
  const cors = getCorsHeaders(req);

  // CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: cors });
  }

  try {
    // Parse request body first (needed for both auth paths)
    const body = await req.json();

    // ---- Auth: Dual-path (browser JWT or service-role key) ----
    const authHeader = req.headers.get('Authorization');

    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: 'Missing authorization' }),
        { status: 401, headers: { ...cors, 'Content-Type': 'application/json' } },
      );
    }

    let userId: string;

    // Try JWT auth first (browser-initiated calls)
    const supabaseAuth = deps.createClient(
      deps.env('SUPABASE_URL')!,
      deps.env('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: { user: jwtUser } } = await supabaseAuth.auth.getUser();

    if (jwtUser) {
      // Browser-initiated: use JWT-verified user ID, ignore body.user_id
      userId = jwtUser.id;
    } else {
      // Not a valid user JWT -- must be service-role call from process-sync-queue.
      // Verify the caller is actually using the service role key, in constant
      // time so the comparison leaks neither the key's bytes nor its length.
      const isServiceRole = isServiceRoleBearer(
        authHeader,
        deps.env('SUPABASE_SERVICE_ROLE_KEY'),
      );

      if (!isServiceRole || !body.user_id) {
        return new Response(
          JSON.stringify({ error: 'Not authenticated' }),
          { status: 401, headers: { ...cors, 'Content-Type': 'application/json' } },
        );
      }
      userId = body.user_id;
    }

    const { api_key, sync_type } = body;
    const calledByQueueProcessor = !jwtUser;
    // The dispatched row (queue path only): a browser caller's `queue_id` is
    // ignored — it may name any row at all — and replaced by its own below.
    const dispatchedQueueId =
      calledByQueueProcessor && typeof body.queue_id === 'string' ? body.queue_id : null;
    // The row this run owns and leases.
    let ownedQueueId = dispatchedQueueId;

    const supabase = deps.createClient(
      deps.env('SUPABASE_URL')!,
      deps.env('SUPABASE_SERVICE_ROLE_KEY')!
    );

    // Cap browser-initiated invocations per user. Keyed on the JWT-verified
    // id, so nobody can spend another user's budget; the queue path (service
    // role) is exempt and has its own budget under the `hevy` key.
    //
    // A call carrying `api_key` spends ONLY the credential bucket (NF-27).
    // Charging it to the 3-per-15-minute sync bucket too meant three mistyped
    // keys locked the user out of saving the corrected one. The credential
    // bucket (10 per 15 minutes) still bounds the provider reads that key
    // saves trigger, so resending a key cannot bypass the read limit.
    if (jwtUser) {
      const rateCheck = await checkManualSyncRateLimit(
        supabase,
        { provider: 'hevy', userId, credentialWrite: Boolean(api_key) },
        cors,
      );
      if (!rateCheck.allowed) return rateCheck.response!;
    }

    // Renew the lease immediately: the processor claimed this row before it
    // called us, so the work below must not run on that claim's clock.
    await heartbeatSyncQueueEntry(supabase, ownedQueueId, userId, deps.now());

    // Subscription gate — FLAME or higher required for integrations
    const gate = await requireSubscription(supabase, userId, 'FLAME', cors);
    if (!gate.allowed) return gate.response;

    // Browser-initiated: take a queue row of our own so this run is visible to
    // the portal, holds a lease, and blocks a concurrent duplicate sync.
    if (!calledByQueueProcessor) {
      const created = await createSyncQueueEntry(supabase, {
        userId,
        provider: 'hevy',
        syncType: typeof sync_type === 'string' ? sync_type : 'manual',
        now: deps.now(),
      });
      if (created.conflict) return syncAlreadyQueuedResponse(cors);
      if (!created.queueId) return syncQueueUnavailableResponse(cors);
      ownedQueueId = created.queueId;
      owned.supabase = supabase;
      owned.queueId = ownedQueueId;
      owned.userId = userId;
    }

    // The claim generation of this run's row. process-sync-queue's stale-
    // lease reclaim increments retry_count before another worker takes the
    // same id, so a state save that also matches retry_count cannot be made
    // by a worker whose lease was reclaimed. process-sync-queue passes the
    // generation it claimed; a row this run created itself starts at 0. Only
    // a dispatcher that predates claim_generation makes the run read it (and
    // fail retryably if it cannot).
    let ownedAttempt: number | null = null;
    if (dispatchedQueueId && Number.isInteger(body.claim_generation)) {
      ownedAttempt = body.claim_generation as number;
    } else if (dispatchedQueueId) {
      const { data: claimRow, error: claimError } = await supabase
        .from('sync_queue')
        .select('retry_count')
        .eq('id', dispatchedQueueId)
        .eq('user_id', userId)
        .maybeSingle();
      if (claimError) {
        console.error('Failed to read the sync queue claim:', claimError);
        return new Response(
          JSON.stringify({ error: 'Sync temporarily unavailable', code: 'queue_claim_unreadable' }),
          { status: 502, headers: { ...cors, 'Content-Type': 'application/json' } },
        );
      }
      ownedAttempt = Number((claimRow as { retry_count?: number } | null)?.retry_count ?? 0);
    } else if (ownedQueueId) {
      ownedAttempt = 0;
    }

    const notOwned = () =>
      new Response(
        JSON.stringify({
          error: "Sync queue entry is no longer this run's",
          code: 'queue_not_owned',
        }),
        { status: 409, headers: { ...cors, 'Content-Type': 'application/json' } },
      );

    // Sync state is saved only while this run still owns its queue row,
    // atomically under the row lock (20260924150000). A disconnect or a
    // lease reclaim between a check and the write can no longer be undone.
    // A run with no queue row (p_queue_id null) always saves — that is the
    // RPC's contract, so a dispatch that never had a row still records state.
    const saveStateIfOwned = async (values: Record<string, unknown>) => {
      const { data, error } = await supabase.rpc('save_sync_state_if_queue_owned', {
        p_user_id: userId,
        p_provider: 'hevy',
        p_queue_id: ownedQueueId ?? null,
        p_attempt: ownedAttempt,
        p_state: values,
      });
      return { owned: data !== false, error };
    };

    const stopUnlessStateSaved = async (
      values: Record<string, unknown>,
      failureCode: string,
    ): Promise<Response | null> => {
      const save = await saveStateIfOwned(values);
      if (save.error) {
        // No plain follow-up write: that is the window this RPC exists to close.
        console.error('Hevy sync state save failed:', save.error);
        return new Response(
          JSON.stringify({ error: 'Hevy sync failed; will retry', code: failureCode }),
          { status: 502, headers: { ...cors, 'Content-Type': 'application/json' } },
        );
      }
      if (!save.owned) return notOwned();
      return null;
    };

    // If api_key provided, store it in oauth_tokens (server-only table)
    if (api_key) {
      const { error: tokenUpsertError } = await supabase
        .from('oauth_tokens')
        .upsert(
          {
            user_id: userId,
            provider: 'hevy',
            api_key: await encryptOAuthSecret(api_key),
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id,provider' }
        );

      if (tokenUpsertError) {
        console.error('Failed to store Hevy API key:', tokenUpsertError);
        return new Response(
          JSON.stringify({ error: 'Failed to store API key' }),
          {
            status: 500,
            headers: { ...cors, 'Content-Type': 'application/json' },
          }
        );
      }

      // Connect record, not an in-run state write: this upsert creates the
      // integration row and stamps connected_at, which
      // save_sync_state_if_queue_owned does not write. oauth_tokens above
      // stays a direct write too.
      await supabase
        .from('user_integrations')
        .upsert(
          {
            user_id: userId,
            provider: 'hevy',
            status: 'connected',
            connected_at: new Date().toISOString(),
          },
          { onConflict: 'user_id,provider' }
        );
    }

    // Retrieve the stored API key from oauth_tokens (server-only)
    const { data: tokenData } = await supabase
      .from('oauth_tokens')
      .select('api_key')
      .eq('user_id', userId)
      .eq('provider', 'hevy')
      .single();

    const storedApiKey = (await decryptOAuthSecret(tokenData?.api_key)) ?? '';

    if (!storedApiKey) {
      return new Response(
        JSON.stringify({
          error: 'No Hevy API key found. Use CSV import or provide an API key.',
          requires_pro: true,
        }),
        {
          status: 400,
          headers: { ...cors, 'Content-Type': 'application/json' },
        }
      );
    }

    // Read the prior watermark to decide between backfill and incremental fetch.
    const { data: integration } = await supabase
      .from('user_integrations')
      .select('last_sync_at')
      .eq('user_id', userId)
      .eq('provider', 'hevy')
      .maybeSingle();

    const lastSyncAt = (integration?.last_sync_at as string | null) ?? null;
    const useEvents = sync_type !== 'initial' && !!lastSyncAt;

    // Capture the watermark *before* fetching. Anything Hevy records while this
    // run is in flight then falls inside the next run's `since` window instead
    // of being skipped. Upserts are idempotent, so the small overlap is free.
    const syncStartedAt = deps.now().toISOString();

    let workouts: HevyWorkout[] = [];
    let deletedIds: string[] = [];
    let truncated = false;
    let latestEventAt: string | null = null;
    try {
      // Renew the queue lease after every page: a 100-page backfill can
      // outlast process-sync-queue's heartbeat lease before any upsert runs.
      const fetchWithHeartbeat: typeof fetch = async (input, init) => {
        const response = await deps.fetch(input, {
          ...init,
          signal: AbortSignal.timeout(PROVIDER_REQUEST_TIMEOUT_MS),
        });
        await heartbeatSyncQueueEntry(supabase, ownedQueueId, userId, deps.now());
        return response;
      };
      const fetchPage = createHevyPageFetcher(storedApiKey, fetchWithHeartbeat);
      const result = useEvents
        ? await fetchHevyEvents(fetchPage, lastSyncAt!)
        : await fetchHevyBackfill(fetchPage);

      workouts = await dropWorkoutsSentFromPhoenix(supabase, userId, result.workouts);
      deletedIds = result.deletedIds;
      truncated = result.truncated;
      latestEventAt = result.latestEventAt;
    } catch (fetchError) {
      console.error('Hevy API fetch error:', fetchError);
      if (fetchError instanceof HevyExportLedgerError) {
        // Not a Hevy fault: nothing is saved and last_sync_at stays where it was.
        return new Response(
          JSON.stringify({ error: 'Hevy export ledger unavailable; will retry', code: fetchError.code }),
          { status: 502, headers: { ...cors, 'Content-Type': 'application/json' } }
        );
      }
      if (fetchError instanceof HevyAuthError) {
        // API key invalid or Hevy PRO required. A run that no longer owns
        // its queue row must not mark the integration errored.
        const stopped = await stopUnlessStateSaved(
          {
            status: 'error',
            error_message: 'API key invalid or Hevy PRO subscription required',
          },
          'state_save_failed',
        );
        if (stopped) return stopped;

        return new Response(
          JSON.stringify({
            error: 'API key invalid or Hevy PRO subscription required',
            code: 'provider_auth_failed',
            requires_pro: true,
          }),
          { status: 403, headers: { ...cors, 'Content-Type': 'application/json' } }
        );
      }

      // The thrown error is logged above and goes no further. JSON parse
      // failures are already a fixed message from createHevyPageFetcher, so
      // this log cannot quote the provider body. A transport/TLS internal
      // still can. `user_integrations.error_message` is rendered by
      // ProviderCard and the response body is copied into
      // `sync_queue.error_message` by the processor, so both get fixed text.
      const stopped = await stopUnlessStateSaved(
        {
          status: 'error',
          error_message: 'Hevy sync failed; will retry',
        },
        'state_save_failed',
      );
      if (stopped) return stopped;

      return new Response(
        JSON.stringify({ error: 'Hevy API error', code: 'provider_fetch_failed' }),
        {
          status: 502,
          headers: { ...cors, 'Content-Type': 'application/json' },
        }
      );
    }

    // Apply deletions reported by the events feed. These are hard deletes: the
    // workout no longer exists in Hevy, so leaving it here would strand a row
    // that no future sync can reconcile.
    // NOTE: mobile clients that already pulled the activity will not learn of
    // the removal until external_activities carries a `deleted_at` tombstone
    // (planned alongside the health data model migration).
    let deletedCount = 0;
    if (deletedIds.length > 0) {
      const externalIds = deletedIds.map(hevyExternalId);
      const { error: deleteError, count } = await supabase
        .from('external_activities')
        .delete({ count: 'exact' })
        .eq('user_id', userId)
        .eq('provider', 'hevy')
        .in('external_id', externalIds);

      if (deleteError) {
        console.error('Failed to apply Hevy deletions:', deleteError);
        const stopped = await stopUnlessStateSaved(
          {
            status: 'error',
            error_message: `Failed to apply ${deletedIds.length} deletion(s)`,
          },
          'state_save_failed',
        );
        if (stopped) return stopped;

        return new Response(
          JSON.stringify({ error: 'Failed to apply Hevy deletions' }),
          { status: 502, headers: { ...cors, 'Content-Type': 'application/json' } }
        );
      }
      deletedCount = count ?? 0;
    }

    // Normalize and upsert workouts to external_activities
    let importedCount = 0;
    let failedCount = 0;

    // Upsert in chunks rather than one round trip per workout — a full backfill
    // can run to hundreds of workouts and per-row round trips exhaust the Edge
    // Function wall clock long before the data is in.
    const UPSERT_CHUNK_SIZE = 100;
    const rows = workouts.map((workout) => toExternalActivityRow(userId, workout));

    for (let i = 0; i < rows.length; i += UPSERT_CHUNK_SIZE) {
      const chunk = rows.slice(i, i + UPSERT_CHUNK_SIZE);
      const { error: activityError } = await supabase
        .from('external_activities')
        .upsert(chunk, { onConflict: 'user_id,provider,external_id' });

      if (activityError) {
        failedCount += chunk.length;
        console.error(
          `Failed to persist Hevy workouts ${i}-${i + chunk.length - 1}:`,
          activityError,
        );
      } else {
        importedCount += chunk.length;
      }
      await heartbeatSyncQueueEntry(supabase, ownedQueueId, userId, deps.now());
    }

    // If any activity failed to persist, do NOT advance last_sync_at: the next
    // incremental sync uses it as the cutoff and would skip the dropped rows.
    // Returning non-2xx lets the queue processor retry (upserts are idempotent).
    if (failedCount > 0) {
      const failMessage = `Failed to persist ${failedCount} of ${workouts.length} workouts`;
      const stopped = await stopUnlessStateSaved(
        { status: 'error', error_message: failMessage },
        'state_save_failed',
      );
      if (stopped) return stopped;

      return new Response(
        JSON.stringify({ error: failMessage, imported: importedCount, failed: failedCount }),
        { status: 502, headers: { ...cors, 'Content-Type': 'application/json' } }
      );
    }

    // A truncated fetch means pages remain unread, so the watermark cannot jump
    // to `syncStartedAt` — that would move `since` past events we never saw.
    //
    // Whether a retry can make progress depends on which endpoint we were on:
    //
    //  - Events feed: the stream is date-ordered, so advancing `since` to the
    //    newest event actually processed lets the next attempt continue from
    //    there. Retry is productive; ask for one.
    //
    //  - Backfill: /v1/workouts is paged only, with no date filter and no
    //    resume point derivable from what is already stored. A retry would
    //    reissue the identical request, truncate identically, and repeat until
    //    the queue's retry cap — so fail terminally and say why instead of
    //    burning ten attempts. Resuming properly needs a persisted page cursor
    //    (planned with the integration_sync_cursors table).
    if (truncated) {
      const canResume = useEvents && !!latestEventAt;

      if (canResume) {
        const stopped = await stopUnlessStateSaved(
          {
            last_sync_at: latestEventAt,
            status: 'connected',
            error_message:
              `Hevy fetch hit the ${HEVY_MAX_PAGES}-page budget; ` +
              `${importedCount} workouts stored, resuming from ${latestEventAt}`,
          },
          'state_save_failed',
        );
        if (stopped) return stopped;
      } else {
        const stopped = await stopUnlessStateSaved(
          {
            status: 'error',
            error_message:
              `Hevy backfill exceeded the ${HEVY_MAX_PAGES}-page budget ` +
              `(${importedCount} workouts stored). Retrying would repeat the ` +
              'same request; resumable backfill is required for accounts this large.',
          },
          'state_save_failed',
        );
        if (stopped) return stopped;
      }

      const truncMessage = canResume
        ? `Hevy fetch exceeded the ${HEVY_MAX_PAGES}-page budget; resuming from ${latestEventAt}`
        : `Hevy backfill exceeded the ${HEVY_MAX_PAGES}-page budget and cannot resume`;
      console.warn(truncMessage);

      return new Response(
        JSON.stringify({ error: truncMessage, imported: importedCount, deleted: deletedCount }),
        {
          // 502 is retryable per process-sync-queue; 500 is not. Only request a
          // retry when the next attempt will behave differently.
          status: canResume ? 502 : 500,
          headers: { ...cors, 'Content-Type': 'application/json' },
        }
      );
    }

    // Update last sync timestamp and status (all activities persisted). Uses the
    // pre-fetch timestamp so concurrent Hevy writes land in the next window.
    // Saved only while this run still owns its queue row.
    const stopped = await stopUnlessStateSaved(
      {
        last_sync_at: syncStartedAt,
        status: 'connected',
        error_message: null,
      },
      'watermark_save_failed',
    );
    if (stopped) return stopped;

    // Complete only the row this run owns, and only in the claim generation
    // the state save just matched. Never sweep every pending row: a second
    // queued task (a kept `initial`) must still run.
    const completed = await completeSyncQueueEntry(supabase, {
      userId,
      provider: 'hevy',
      queueId: ownedQueueId,
      claimGeneration: ownedAttempt,
    });
    if (!completed) {
      return new Response(
        JSON.stringify({
          error: 'Failed to complete the sync queue entry',
          code: 'queue_complete_failed',
        }),
        { status: 502, headers: { ...cors, 'Content-Type': 'application/json' } },
      );
    }

    return new Response(
      JSON.stringify({
        success: true,
        mode: useEvents ? 'incremental' : 'backfill',
        imported: importedCount,
        deleted: deletedCount,
        total: workouts.length,
      }),
      {
        headers: { ...cors, 'Content-Type': 'application/json' },
      }
    );
  } catch (err) {
    // Log the thrown value and return a code. A driver error's message names
    // constraints and columns. Provider JSON parse failures are replaced with
    // a fixed message before they can reach this log.
    console.error('Hevy sync error:', err);
    return new Response(
      JSON.stringify({ error: 'Hevy sync failed', code: 'internal_error' }),
      {
        status: 500,
        headers: { ...cors, 'Content-Type': 'application/json' },
      }
    );
  }
}
