import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BookstoreRepository } from '../src/repository.ts';

test('BookstoreRepository preserves permanent books when a subscription expires and deduplicates webhooks', () => {
  const repo = new BookstoreRepository(':memory:');
  try {
    const principal = {
      accountId: 'play:$RCAnonymousID:u1',
      subject: 'play:$RCAnonymousID:u1',
      rcAppUserId: '$RCAnonymousID:u1',
      channel: 'play-anonymous' as const,
    };
    repo.upsertAccount(principal, '2026-12-06T10:00:00.000Z');

    assert.equal(repo.recordWebhookEvent('evt_1', 'INITIAL_PURCHASE', principal.rcAppUserId, '{}'), true);
    assert.equal(repo.recordWebhookEvent('evt_1', 'INITIAL_PURCHASE', principal.rcAppUserId, '{}'), false);

    // User holds BOTH a permanent single-book purchase and a monthly all-access subscription
    const snap1 = repo.replaceSourceGrants(
      principal.accountId,
      'revenuecat',
      [
        {
          lookupKey: 'reference_confessions-en',
          source: 'revenuecat',
          productId: 'book_confessions',
          permanent: true,
          expiresAt: null,
          updatedAt: '2026-12-06T10:00:00.000Z',
        },
        {
          lookupKey: 'study_library_all',
          source: 'revenuecat',
          productId: 'sub_all_monthly',
          permanent: false,
          expiresAt: '2027-01-06T10:00:00.000Z',
          updatedAt: '2026-12-06T10:00:00.000Z',
        },
      ],
      'initial-sync',
      '2026-12-06T10:00:00.000Z',
    );
    assert.deepEqual(snap1.entitlements, ['reference_confessions-en', 'study_library_all']);
    assert.deepEqual(snap1.permanentEntitlements, ['reference_confessions-en']);

    // Later, the subscription lapses; RevenueCat returns only the permanent book
    const snap2 = repo.replaceSourceGrants(
      principal.accountId,
      'revenuecat',
      [
        {
          lookupKey: 'reference_confessions-en',
          source: 'revenuecat',
          productId: 'book_confessions',
          permanent: true,
          expiresAt: null,
          updatedAt: '2027-01-07T10:00:00.000Z',
        },
      ],
      'webhook:EXPIRATION',
      '2027-01-07T10:00:00.000Z',
    );
    assert.deepEqual(snap2.entitlements, ['reference_confessions-en']);
    assert.deepEqual(snap2.permanentEntitlements, ['reference_confessions-en']);
    assert.equal(repo.historyFor(principal.accountId).length, 2);
  } finally {
    repo.close();
  }
});
