import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import type { AuthPrincipal, EntitlementGrant } from './types.ts';

const SCHEMA_PATH = resolve(dirname(fileURLToPath(import.meta.url)), 'schema.sql');

export interface EntitlementSnapshot {
  accountId: string;
  entitlements: string[];
  permanentEntitlements: string[];
  syncedAt: string;
}

export interface DueWebhookEvent {
  eventId: string;
  eventType: string;
  appUserId: string;
}

export interface WebhookQueueStatus {
  pendingCount: number;
  oldestPendingAgeSeconds: number | null;
}

export class BookstoreRepository {
  private readonly db: DatabaseSync;

  constructor(sqlitePath: string) {
    if (sqlitePath !== ':memory:') {
      mkdirSync(dirname(sqlitePath), { recursive: true });
    }
    this.db = new DatabaseSync(sqlitePath);
    const schema = readFileSync(SCHEMA_PATH, 'utf8');
    this.db.exec(schema);
  }

  close(): void {
    this.db.close();
  }

  upsertAccount(principal: AuthPrincipal, nowIso = new Date().toISOString()): void {
    this.db
      .prepare(
        `INSERT INTO accounts (account_id, channel, subject, rc_app_user_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(account_id) DO UPDATE SET
           rc_app_user_id = excluded.rc_app_user_id,
           updated_at = excluded.updated_at`,
      )
      .run(
        principal.accountId,
        principal.channel,
        principal.subject,
        principal.rcAppUserId,
        nowIso,
        nowIso,
      );
  }

  findAccountByRcUserId(rcAppUserId: string): AuthPrincipal | null {
    const row = this.db
      .prepare(
        `SELECT account_id, channel, subject, rc_app_user_id
         FROM accounts WHERE rc_app_user_id = ? LIMIT 1`,
      )
      .get(rcAppUserId) as
      | { account_id: string; channel: 'play-anonymous' | 'oidc'; subject: string; rc_app_user_id: string }
      | undefined;
    if (!row) return null;
    return {
      accountId: row.account_id,
      channel: row.channel,
      subject: row.subject,
      rcAppUserId: row.rc_app_user_id,
    };
  }

  /** Returns true for a new receipt, independently of its sync completion. */
  recordWebhookEvent(
    eventId: string,
    eventType: string,
    appUserId: string,
    payloadJson: string,
    nowIso = new Date().toISOString(),
  ): boolean {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const res = this.db
        .prepare(
          `INSERT OR IGNORE INTO revenuecat_events
           (event_id, event_type, app_user_id, received_at, payload_json)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(eventId, eventType, appUserId, nowIso, payloadJson);
      this.db
        .prepare(
          `INSERT OR IGNORE INTO revenuecat_event_sync (event_id, next_attempt_at)
           SELECT event_id, received_at FROM revenuecat_events WHERE event_id = ?`,
        )
        .run(eventId);
      this.db.exec('COMMIT');
      return Number(res.changes) > 0;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  getWebhookSyncStatus(eventId: string): boolean {
    const row = this.db
      .prepare('SELECT completed_at FROM revenuecat_event_sync WHERE event_id = ?')
      .get(eventId) as { completed_at: string | null } | undefined;
    return row?.completed_at != null;
  }

  listDueWebhookEvents(nowIso: string, limit = 10): DueWebhookEvent[] {
    const rows = this.db
      .prepare(
        `SELECT receipt.event_id, receipt.event_type, receipt.app_user_id
         FROM revenuecat_event_sync AS work
         JOIN revenuecat_events AS receipt ON receipt.event_id = work.event_id
         WHERE work.completed_at IS NULL AND work.next_attempt_at <= ?
         ORDER BY work.next_attempt_at, work.event_id LIMIT ?`,
      )
      .all(nowIso, Math.min(10, Math.max(0, Math.trunc(limit)))) as
      { event_id: string; event_type: string; app_user_id: string }[];
    return rows.map((row) => ({
      eventId: row.event_id,
      eventType: row.event_type,
      appUserId: row.app_user_id,
    }));
  }

  markWebhookSynced(eventId: string, nowIso: string): void {
    this.db
      .prepare(
        `UPDATE revenuecat_event_sync SET completed_at = ?
         WHERE event_id = ? AND completed_at IS NULL`,
      )
      .run(nowIso, eventId);
  }

  deferWebhookSync(eventId: string, nowIso: string): void {
    // Both assignments use the original attempt count. Bound the exponent
    // before shifting (5s, 10s, 20s, ... up to 900s).
    this.db
      .prepare(
        `UPDATE revenuecat_event_sync
         SET attempts = attempts + 1,
             next_attempt_at = strftime('%Y-%m-%dT%H:%M:%fZ', ?,
               printf('+%d seconds', min(900, 5 * (1 << min(attempts, 8)))))
         WHERE event_id = ? AND completed_at IS NULL`,
      )
      .run(nowIso, eventId);
  }

  getWebhookQueueStatus(nowIso = new Date().toISOString()): WebhookQueueStatus {
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS pending_count, MIN(receipt.received_at) AS oldest_received_at
         FROM revenuecat_event_sync AS work
         JOIN revenuecat_events AS receipt ON receipt.event_id = work.event_id
         WHERE work.completed_at IS NULL`,
      )
      .get() as { pending_count: number; oldest_received_at: string | null };
    const oldestAge = row.oldest_received_at === null
      ? null
      : Math.max(0, Math.floor((Date.parse(nowIso) - Date.parse(row.oldest_received_at)) / 1000));
    return { pendingCount: row.pending_count, oldestPendingAgeSeconds: oldestAge };
  }

  /**
   * Atomically replaces all grants from a given source (`revenuecat` or `grant`)
   * without touching grants from other sources, then rebuilds the active snapshot
   * and appends an immutable audit history row.
   */
  replaceSourceGrants(
    accountId: string,
    source: EntitlementGrant['source'],
    grants: EntitlementGrant[],
    reason: string,
    nowIso = new Date().toISOString(),
  ): EntitlementSnapshot {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare('DELETE FROM entitlement_sources WHERE account_id = ? AND source = ?')
        .run(accountId, source);

      const insertStmt = this.db.prepare(
        `INSERT INTO entitlement_sources
         (account_id, lookup_key, source, product_id, permanent, expires_at, active, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
      );
      for (const g of grants) {
        insertStmt.run(
          accountId,
          g.lookupKey,
          source,
          g.productId,
          g.permanent ? 1 : 0,
          g.expiresAt,
          g.updatedAt || nowIso,
        );
      }

      const rows = this.db
        .prepare(
          `SELECT lookup_key, permanent, expires_at
           FROM entitlement_sources
           WHERE account_id = ? AND active = 1`,
        )
        .all(accountId) as { lookup_key: string; permanent: number; expires_at: string | null }[];

      const nowMs = Date.parse(nowIso);
      const activeSet = new Set<string>();
      const permanentSet = new Set<string>();

      for (const r of rows) {
        const expMs = r.expires_at ? Date.parse(r.expires_at) : null;
        if (expMs !== null && Number.isFinite(expMs) && expMs <= nowMs) continue;
        activeSet.add(r.lookup_key);
        if (r.permanent === 1 || r.expires_at === null) {
          permanentSet.add(r.lookup_key);
        }
      }

      const entitlements = [...activeSet].sort();
      const permanentEntitlements = [...permanentSet].sort();

      this.db
        .prepare(
          `INSERT INTO entitlement_snapshots (account_id, entitlements_json, permanent_json, synced_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(account_id) DO UPDATE SET
             entitlements_json = excluded.entitlements_json,
             permanent_json = excluded.permanent_json,
             synced_at = excluded.synced_at`,
        )
        .run(
          accountId,
          JSON.stringify(entitlements),
          JSON.stringify(permanentEntitlements),
          nowIso,
        );

      this.db
        .prepare(
          `INSERT INTO entitlement_history (account_id, reason, entitlements_json, recorded_at)
           VALUES (?, ?, ?, ?)`,
        )
        .run(accountId, reason, JSON.stringify(entitlements), nowIso);

      this.db.exec('COMMIT');
      return { accountId, entitlements, permanentEntitlements, syncedAt: nowIso };
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  getSnapshot(accountId: string): EntitlementSnapshot | null {
    const row = this.db
      .prepare(
        `SELECT account_id, entitlements_json, permanent_json, synced_at
         FROM entitlement_snapshots WHERE account_id = ?`,
      )
      .get(accountId) as
      | { account_id: string; entitlements_json: string; permanent_json: string; synced_at: string }
      | undefined;
    if (!row) return null;
    return {
      accountId: row.account_id,
      entitlements: JSON.parse(row.entitlements_json) as string[],
      permanentEntitlements: JSON.parse(row.permanent_json) as string[],
      syncedAt: row.synced_at,
    };
  }

  historyFor(accountId: string): { reason: string; entitlements: string[]; recordedAt: string }[] {
    const rows = this.db
      .prepare(
        `SELECT reason, entitlements_json, recorded_at
         FROM entitlement_history WHERE account_id = ? ORDER BY id ASC`,
      )
      .all(accountId) as { reason: string; entitlements_json: string; recorded_at: string }[];
    return rows.map((r) => ({
      reason: r.reason,
      entitlements: JSON.parse(r.entitlements_json) as string[],
      recordedAt: r.recorded_at,
    }));
  }
}
