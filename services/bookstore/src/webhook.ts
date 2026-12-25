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

export async function handleRevenueCatWebhook(opts: {
  authorization: string | undefined;
  expectedAuth: string;
  rawBody: string;
  repo: BookstoreRepository;
  bridge: EntitlementSyncBridge;
}): Promise<{ duplicate: boolean; eventId: string; synced: boolean }> {
  if (!verifyWebhookAuthorization(opts.authorization, opts.expectedAuth)) {
    throw new HttpError(401, 'WEBHOOK_UNAUTHORIZED', 'Invalid webhook authorization');
  }
  let parsed: { event?: RevenueCatWebhookEvent };
  try {
    parsed = JSON.parse(opts.rawBody) as { event?: RevenueCatWebhookEvent };
  } catch {
    throw new HttpError(400, 'INVALID_JSON', 'Malformed webhook JSON');
  }
  const event = parsed.event;
  if (!event || typeof event.id !== 'string' || !event.id || typeof event.app_user_id !== 'string') {
    throw new HttpError(400, 'INVALID_WEBHOOK_EVENT', 'Missing event.id or event.app_user_id');
  }

  const inserted = opts.repo.recordWebhookEvent(
    event.id,
    String(event.type ?? 'UNKNOWN'),
    event.app_user_id,
    opts.rawBody,
  );
  if (!inserted) {
    return { duplicate: true, eventId: event.id, synced: false };
  }

  const existing = opts.repo.findAccountByRcUserId(event.app_user_id);
  const principal: AuthPrincipal =
    existing ?? {
      accountId: `play:${event.app_user_id}`,
      subject: `play:${event.app_user_id}`,
      rcAppUserId: event.app_user_id,
      channel: 'play-anonymous',
    };

  await opts.bridge.syncPrincipal(principal, `webhook:${event.type ?? 'EVENT'}:${event.id}`);
  return { duplicate: false, eventId: event.id, synced: true };
}
