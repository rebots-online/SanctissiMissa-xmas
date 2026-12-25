import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RevenueCatClient } from '../src/revenuecat.ts';

test('RevenueCatClient parses v2 active_entitlements and treats 404 as empty customer', async () => {
  const client = new RevenueCatClient({
    projectId: 'proj_1',
    secretKey: 'sk_test',
    lookupKeyByEntitlementId: { entl7c67b4421f: 'reference_confessions-en' },
    fetchImpl: async (url) => {
      const s = String(url);
      if (s.includes('missing_user')) {
        return new Response(JSON.stringify({ message: 'Not found' }), { status: 404 });
      }
      return new Response(
        JSON.stringify({
          items: [
            {
              entitlement_id: 'entl7c67b4421f',
              product_identifier: 'play_confessions',
              expires_at: null,
              status: 'active',
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    },
  });

  const found = await client.getCustomerState('$RCAnonymousID:u1');
  assert.equal(found.entitlements.length, 1);
  assert.equal(found.entitlements[0].lookupKey, 'reference_confessions-en');
  assert.equal(found.entitlements[0].expiresAt, null);

  const missing = await client.getCustomerState('missing_user');
  assert.deepEqual(missing.entitlements, []);
});
