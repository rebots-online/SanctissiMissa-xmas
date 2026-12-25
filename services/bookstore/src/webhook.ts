import { timingSafeEqual } from 'node:crypto';
import { HttpError } from './errors.ts';
import type { BookstoreRepository } from './repository.ts';
import type { EntitlementSyncBridge } from './bridge.ts';
import type { AuthPrincipal, RevenueCatWebhookEvent } from './types.ts';

export function verifyWebhookAuthorization(
  headerValue: string | undefined,
  expectedAuth: string,
): boolean {
  if (!headerValue || !expectedAuth) return false;
  const actual = Buffer.from(headerValue.trim(), 'utf8');
  const expected = Buffer.from(expectedAuth.trim(), 'utf8');
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

export function handleRevenueCatWebhook(opts: {
  authorization: string | undefined;
  expectedAuth: string;
  rawBody: string;
  repo: BookstoreRepository;
}): { duplicate: boolean; eventId: string; synced: boolean } {
  if (!verifyWebhookAuthorization(opts.authorization, opts.expectedAuth)) {
    throw new HttpError(401, 'WEBHOOK_UNAUTHORIZED', 'Invalid webhook authorization');
  }
  let parsed: { event?: RevenueCatWebhookEvent };
  try {
    parsed = JSON.parse(opts.rawBody) as { event?: RevenueCatWebhookEvent };
  } catch {
    throw new HttpError(400, 'INVALID_JSON', 'Malformed webhook JSON');
  }
  const event = parsed?.event;
  if (
    !event || typeof event.id !== 'string' || !event.id ||
    typeof event.app_user_id !== 'string' || !event.app_user_id.trim()
  ) {
    throw new HttpError(400, 'INVALID_WEBHOOK_EVENT', 'Missing event.id or event.app_user_id');
  }

  const inserted = opts.repo.recordWebhookEvent(
    event.id,
    String(event.type ?? 'UNKNOWN'),
    event.app_user_id,
    opts.rawBody,
  );
  // HTTP success acknowledges durable receipt, not purchase or entitlement
  // verification. Duplicates may still be awaiting authoritative reconciliation.
  return {
    duplicate: !inserted,
    eventId: event.id,
    synced: opts.repo.getWebhookSyncStatus(event.id),
  };
}

const WEBHOOK_DRAIN_INTERVAL_MS = 5_000;

/** Single-process worker: durable SQL state remains authoritative across restart. */
export class WebhookSyncWorker {
  private timer: ReturnType<typeof setInterval> | undefined;
  private running = false;
  private inFlight: Promise<void> | null = null;
  private readonly repo: BookstoreRepository;
  private readonly bridge: EntitlementSyncBridge;

  constructor(
    repo: BookstoreRepository,
    bridge: EntitlementSyncBridge,
  ) {
    this.repo = repo;
    this.bridge = bridge;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.tick();
    this.timer = setInterval(() => this.tick(), WEBHOOK_DRAIN_INTERVAL_MS);
  }

  async stop(): Promise<void> {
    this.running = false;
    if (this.timer !== undefined) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
    await this.inFlight;
  }

  private tick(): void {
    if (!this.running || this.inFlight !== null) return;
    this.inFlight = this.drain()
      .catch(() => {
        // A failed selection or other unexpected drain failure must not stop
        // subsequent ticks. No provider messages, payloads or identifiers.
        console.error(JSON.stringify({ event: 'webhook_sync_drain_failed', failures: 1 }));
      })
      .finally(() => { this.inFlight = null; });
  }

  private async drain(): Promise<void> {
    const events = this.repo.listDueWebhookEvents(new Date().toISOString(), 10);
    for (const event of events) {
      if (!this.running) break; // leave unstarted work durable for next startup
      try {
        const existing = this.repo.findAccountByRcUserId(event.appUserId);
        const principal: AuthPrincipal = existing ?? {
          accountId: `play:${event.appUserId}`,
          subject: `play:${event.appUserId}`,
          rcAppUserId: event.appUserId,
          channel: 'play-anonymous',
        };
        // Never infer grants from the receipt payload. The shared bridge reads
        // fresh provider state and commits it before work can be completed.
        await this.bridge.syncPrincipal(principal, `webhook:${event.eventType}:${event.eventId}`);
        this.repo.markWebhookSynced(event.eventId, new Date().toISOString());
      } catch {
        let deferred = false;
        try {
          this.repo.deferWebhookSync(event.eventId, new Date().toISOString());
          deferred = true;
        } catch {
          // If the defer write itself fails, the earlier receipt is still
          // durable and due. Try again on a later tick without stopping others.
        }
        console.error(JSON.stringify({ event: 'webhook_sync_retry_failed', failures: 1, deferred }));
      }
    }
  }
}
