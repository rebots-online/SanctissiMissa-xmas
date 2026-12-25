import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { URL } from 'node:url';
import { canAccessEdition } from './access.ts';
import { EntitlementSyncBridge, type CheckoutReadyProductIds, type RevenueCatReader } from './bridge.ts';
import { findEdition } from './catalog.ts';
import type { BookstoreConfig } from './config.ts';
import { HttpError, isHttpError } from './errors.ts';
import { AnonymousPlaySessionSigner, extractBearerToken, OidcVerifier } from './identity.ts';
import { readVerifiedPackage } from './packages.ts';
import { SlidingWindowLimiter } from './rateLimit.ts';
import type { BookstoreRepository } from './repository.ts';
import {
  exportPublicKeySpkiBase64,
  signEditionManifest,
  signOfflineLicense,
} from './signing.ts';
import type { AuthPrincipal, BookstoreCatalog, OfflineLicensePayload } from './types.ts';
import { handleRevenueCatWebhook, WebhookSyncWorker } from './webhook.ts';

export interface BookstoreServerDeps {
  config: BookstoreConfig;
  catalog: BookstoreCatalog;
  repo: BookstoreRepository;
  rc: RevenueCatReader;
  oidc?: OidcVerifier | null;
  onAudit?: (entry: AuditLogEntry) => void;
}

export interface AuditLogEntry {
  ts: string;
  requestId: string;
  method: string;
  path: string;
  status: number;
  durationMs: number;
  clientIp: string;
  subject?: string;
  code?: string;
}

const MAX_BODY_BYTES = 256 * 1024;

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolveBody, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.byteLength;
      if (total > MAX_BODY_BYTES) {
        reject(new HttpError(413, 'PAYLOAD_TOO_LARGE', 'Request body exceeds limit'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolveBody(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function clientIpOf(req: IncomingMessage, trustProxy: boolean): string {
  if (trustProxy) {
    const fwd = req.headers['x-forwarded-for'];
    const raw = Array.isArray(fwd) ? fwd[0] : fwd;
    if (raw) {
      const first = raw.split(',')[0]?.trim();
      if (first) return first;
    }
    const realIp = req.headers['x-real-ip'];
    if (typeof realIp === 'string' && realIp.trim()) return realIp.trim();
  }
  return req.socket.remoteAddress ?? 'unknown';
}

function maskSubject(subject: string | undefined): string | undefined {
  if (!subject) return undefined;
  if (subject.length <= 12) return `${subject.slice(0, 4)}***`;
  return `${subject.slice(0, 8)}…${subject.slice(-4)}`;
}

function baseHeaders(
  req: IncomingMessage,
  requestId: string,
  allowedOrigins: readonly string[],
): Record<string, string> {
  const headers: Record<string, string> = {
    'x-request-id': requestId,
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer',
    'strict-transport-security': 'max-age=31536000; includeSubDomains',
  };
  const origin = req.headers.origin;
  if (origin && allowedOrigins.includes(origin)) {
    headers['access-control-allow-origin'] = origin;
    headers['access-control-allow-methods'] = 'GET, POST, OPTIONS';
    headers['access-control-allow-headers'] = 'Authorization, Content-Type, Range';
    headers['access-control-expose-headers'] = 'Content-Range, ETag, Accept-Ranges, Retry-After, X-Request-Id';
    headers['access-control-max-age'] = '600';
    headers.vary = 'Origin';
  }
  return headers;
}

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  extraHeaders: Record<string, string | number>,
): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    ...extraHeaders,
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(payload);
}

export type BookstoreServer = Server & { stopWebhookWorker: () => Promise<void> };

export function createBookstoreServer(deps: BookstoreServerDeps): BookstoreServer {
  const { config, catalog, repo, rc } = deps;
  const bridge = new EntitlementSyncBridge(repo, rc);
  const webhookWorker = new WebhookSyncWorker(repo, bridge);
  const playSession = new AnonymousPlaySessionSigner(
    config.licenseSigningPrivateKey,
    config.licenseSigningKeyId,
  );
  const ipLimiter = new SlidingWindowLimiter({
    windowMs: config.rateLimitWindowMs,
    maxHits: config.rateLimitMaxPerIp,
  });
  const customerLimiter = new SlidingWindowLimiter({
    windowMs: config.rateLimitWindowMs,
    maxHits: config.rateLimitMaxPerCustomer,
  });

  const oidc =
    deps.oidc !== undefined
      ? deps.oidc
      : config.oidcIssuer && config.oidcAudience && config.oidcJwksUrl
        ? new OidcVerifier({
            issuer: config.oidcIssuer,
            audience: config.oidcAudience,
            jwksUrl: config.oidcJwksUrl,
          })
        : null;

  const editionSpki = exportPublicKeySpkiBase64(config.editionSigningPrivateKey);
  const licenseSpki = exportPublicKeySpkiBase64(config.licenseSigningPrivateKey);
  const publicKeys = {
    edition: {
      keyId: config.editionSigningKeyId,
      algorithm: 'Ed25519',
      spkiBase64: editionSpki,
    },
    license: {
      keyId: config.licenseSigningKeyId,
      algorithm: 'Ed25519',
      spkiBase64: licenseSpki,
    },
    ring: {
      ...config.editionExtraPublicKeys,
      ...config.licenseExtraPublicKeys,
      [config.editionSigningKeyId]: editionSpki,
      [config.licenseSigningKeyId]: licenseSpki,
    },
  };

  function hasReviewedFullText(edition: BookstoreCatalog['editions'][number]): boolean {
    return /^[a-f0-9]{64}$/.test(edition.sha256) && edition.fullTextReviewedSha256 === edition.sha256;
  }

  function hasPublicationReview(edition: BookstoreCatalog['editions'][number]): boolean {
    const reviewed = Date.parse(edition.rightsReviewedAt);
    const released = Date.parse(edition.releasedAt);
    const now = Date.now();
    return Number.isFinite(reviewed) && reviewed <= now && Number.isFinite(released) &&
      released <= now && (edition.access === 'paid' || edition.access === 'free') && hasReviewedFullText(edition);
  }

  function requireReviewedFullText(edition: BookstoreCatalog['editions'][number]): void {
    if (!hasPublicationReview(edition)) {
      throw new HttpError(409, 'FULL_TEXT_UNREVIEWED', 'Complete edition not yet available; entitlement retained');
    }
  }

  /** Keep legacy catalogue and ownership records internally, while never advertising excerpts as purchasable. */
  function publicCatalogue(): Pick<BookstoreCatalog, 'bundles' | 'offers'> & {
    editions: Array<BookstoreCatalog['editions'][number] & { fullTextAvailable: boolean }>;
  } {
    const verified = new Set<string>();
    const editions = catalog.editions.map((edition) => {
      let fullTextAvailable = false;
      if (hasPublicationReview(edition)) {
        try { fullTextAvailable = readVerifiedPackage(config.contentRoot, edition).total > 0; }
        catch { /* Invalid package must stay unavailable. */ }
      }
      if (fullTextAvailable) verified.add(edition.editionId);
      return { ...edition, productId: fullTextAvailable ? edition.productId : null, fullTextAvailable };
    });
    const bundles = catalog.bundles.filter((bundle) => bundle.editionIds.length > 0 &&
      bundle.editionIds.every((id) => verified.has(id)));
    const offers = catalog.offers.filter((offer) =>
      (offer.kind === 'edition' && editions.some((edition) =>
        edition.editionId === offer.targetId && edition.access === 'paid' &&
        edition.fullTextAvailable && edition.productId === offer.productId &&
        edition.entitlementKey === offer.entitlementKey)) ||
      (offer.kind === 'bundle' && bundles.some((bundle) =>
        bundle.bundleId === offer.targetId && bundle.productId === offer.productId &&
        bundle.entitlementKey === offer.entitlementKey)));
    return { editions, bundles, offers };
  }

  async function checkoutReadyProductIds(): Promise<CheckoutReadyProductIds> {
    const empty: CheckoutReadyProductIds = { play: [], web: [] };
    if (!config.allowAnonymousPlay || !rc.checkoutReadyProductIds) return empty;
    try {
      const provider = await rc.checkoutReadyProductIds(catalog);
      if (!provider.play.length && !provider.web.length) return empty;
      const verifiedEditionIds = new Set<string>();
      const deliverable = new Set<string>();
      for (const edition of catalog.editions) {
        if (!hasPublicationReview(edition)) continue;
        try {
          const { total } = readVerifiedPackage(config.contentRoot, edition);
          if (total <= 0) continue;
          verifiedEditionIds.add(edition.editionId);
          if (edition.access === 'paid' && edition.productId && edition.entitlementKey) {
            deliverable.add(edition.productId);
          }
        } catch {
          // A missing or integrity-invalid package cannot be advertised for checkout.
        }
      }
      for (const bundle of catalog.bundles) {
        if (bundle.productId && bundle.entitlementKey && bundle.editionIds.length
          && bundle.editionIds.every((id) => verifiedEditionIds.has(id))
          && bundle.editionIds.some((id) => catalog.editions.some((edition) =>
            edition.editionId === id && edition.access === 'paid'))) {
          deliverable.add(bundle.productId);
        }
      }
      return {
        play: [...new Set(provider.play.filter((id) => deliverable.has(id)))],
        web: [...new Set(provider.web.filter((id) => deliverable.has(id)))],
      };
    } catch {
      return empty;
    }
  }

  async function authenticate(req: IncomingMessage): Promise<AuthPrincipal> {
    const token = extractBearerToken(req.headers.authorization);
    if (config.allowAnonymousPlay) {
      const anon = playSession.verify(token);
      if (anon) return anon;
    }
    if (oidc) {
      return await oidc.verifyBearer(token);
    }
    throw new HttpError(401, 'UNAUTHORIZED', 'Invalid or expired authorization token');
  }

  function mintOfflineLicense(
    principal: AuthPrincipal,
    entitlements: string[],
    permanentEntitlements: string[],
  ) {
    const now = new Date();
    const expires = new Date(now.getTime() + config.licenseTtlDays * 24 * 60 * 60 * 1000);
    const payload: OfflineLicensePayload = {
      schemaVersion: 1,
      subject: principal.subject,
      channel: principal.channel,
      keyId: config.licenseSigningKeyId,
      issuedAt: now.toISOString(),
      expiresAt: expires.toISOString(),
      entitlements,
      permanentEntitlements,
    };
    return signOfflineLicense(payload, config.licenseSigningPrivateKey);
  }

  async function resolveEntitlements(principal: AuthPrincipal, forceSync = false) {
    if (!forceSync) {
      const existing = repo.getSnapshot(principal.accountId);
      if (existing) return existing;
    }
    return await bridge.syncPrincipal(principal, forceSync ? 'client-sync' : 'initial-sync');
  }

  function emitAudit(entry: AuditLogEntry): void {
    if (deps.onAudit) {
      deps.onAudit(entry);
    } else if (config.auditLogEnabled) {
      console.log(JSON.stringify(entry));
    }
  }

  const server = createServer(async (req, res) => {
    const started = Date.now();
    const requestId = randomUUID();
    const method = req.method ?? 'GET';
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    const path = url.pathname;
    const ip = clientIpOf(req, config.trustProxy);
    const hdrs = baseHeaders(req, requestId, config.allowedOrigins);
    let subject: string | undefined;
    let status = 200;
    let errorCode: string | undefined;

    try {
      if (method === 'OPTIONS') {
        const origin = req.headers.origin;
        if (origin && !config.allowedOrigins.includes(origin)) {
          status = 403;
          errorCode = 'ORIGIN_NOT_ALLOWED';
          sendJson(res, 403, { error: errorCode, message: 'Origin is not allowlisted' }, hdrs);
          return;
        }
        status = 204;
        res.writeHead(204, hdrs);
        res.end();
        return;
      }

      if (method === 'GET' && path === '/healthz') {
        sendJson(
          res,
          200,
          {
            ok: true,
            service: 'sanctissimissa-bookstore',
            anonymousPlayEnabled: config.allowAnonymousPlay,
            oidcEnabled: oidc !== null,
            trustProxy: config.trustProxy,
            webhookQueue: repo.getWebhookQueueStatus(),
          },
          hdrs,
        );
        return;
      }

      if (method === 'GET' && path === '/v1/catalogue') {
        sendJson(
          res,
          200,
          {
            schemaVersion: catalog.schemaVersion,
            reviewedAt: catalog.reviewedAt,
            ...publicCatalogue(),
            publicKeys,
            checkoutReadyProductIds: await checkoutReadyProductIds(),
          },
          hdrs,
        );
        return;
      }

      // D-v3-08: Zero-sign-in Anonymous Play Billing verification endpoint
      if (method === 'POST' && path === '/v1/play/verify') {
        if (!config.allowAnonymousPlay) {
          throw new HttpError(403, 'ANONYMOUS_PLAY_DISABLED', 'Anonymous Play verification is disabled');
        }
        const ipLimit = ipLimiter.check(`play-verify:ip:${ip}`);
        if (!ipLimit.allowed) {
          status = 429;
          errorCode = 'RATE_LIMITED';
          sendJson(
            res,
            429,
            { error: errorCode, message: 'Too many verification requests; please retry shortly' },
            { ...hdrs, 'retry-after': String(ipLimit.retryAfterSec) },
          );
          return;
        }

        const raw = await readBody(req);
        let parsed: { rcAppUserId?: string };
        try {
          parsed = JSON.parse(raw) as { rcAppUserId?: string };
        } catch {
          throw new HttpError(400, 'INVALID_JSON', 'Request body must be valid JSON');
        }
        const rcAppUserId = parsed.rcAppUserId?.trim();
        if (!rcAppUserId || rcAppUserId.length < 4 || rcAppUserId.length > 256) {
          throw new HttpError(400, 'INVALID_RC_USER_ID', 'rcAppUserId is required');
        }

        const custLimit = customerLimiter.check(`play-verify:rc:${rcAppUserId}`);
        if (!custLimit.allowed) {
          status = 429;
          errorCode = 'RATE_LIMITED';
          sendJson(
            res,
            429,
            { error: errorCode, message: 'Verification rate limit exceeded for this customer' },
            { ...hdrs, 'retry-after': String(custLimit.retryAfterSec) },
          );
          return;
        }

        const principal: AuthPrincipal = {
          accountId: `play:${rcAppUserId}`,
          subject: `play:${rcAppUserId}`,
          rcAppUserId,
          channel: 'play-anonymous',
        };
        subject = principal.subject;
        const snapshot = await bridge.syncPrincipal(principal, 'play-verify');
        const offlineLicense = mintOfflineLicense(
          principal,
          snapshot.entitlements,
          snapshot.permanentEntitlements,
        );
        const downloadToken = playSession.issue(rcAppUserId);
        sendJson(
          res,
          200,
          {
            subject: principal.subject,
            channel: principal.channel,
            entitlements: snapshot.entitlements,
            permanentEntitlements: snapshot.permanentEntitlements,
            syncedAt: snapshot.syncedAt,
            offlineLicense,
            downloadToken,
          },
          hdrs,
        );
        return;
      }

      if (method === 'GET' && path === '/v1/entitlements') {
        const principal = await authenticate(req);
        subject = principal.subject;
        const snapshot = await resolveEntitlements(principal, false);
        const offlineLicense = mintOfflineLicense(
          principal,
          snapshot.entitlements,
          snapshot.permanentEntitlements,
        );
        sendJson(
          res,
          200,
          {
            subject: principal.subject,
            channel: principal.channel,
            entitlements: snapshot.entitlements,
            permanentEntitlements: snapshot.permanentEntitlements,
            syncedAt: snapshot.syncedAt,
            offlineLicense,
          },
          hdrs,
        );
        return;
      }

      if (method === 'POST' && path === '/v1/entitlements/sync') {
        const ipLimit = ipLimiter.check(`sync:ip:${ip}`);
        if (!ipLimit.allowed) {
          status = 429;
          errorCode = 'RATE_LIMITED';
          sendJson(
            res,
            429,
            { error: errorCode, message: 'Too many sync requests; please retry shortly' },
            { ...hdrs, 'retry-after': String(ipLimit.retryAfterSec) },
          );
          return;
        }
        const principal = await authenticate(req);
        subject = principal.subject;
        const custLimit = customerLimiter.check(`sync:sub:${principal.subject}`);
        if (!custLimit.allowed) {
          status = 429;
          errorCode = 'RATE_LIMITED';
          sendJson(
            res,
            429,
            { error: errorCode, message: 'Sync rate limit exceeded for this account' },
            { ...hdrs, 'retry-after': String(custLimit.retryAfterSec) },
          );
          return;
        }
        const snapshot = await resolveEntitlements(principal, true);
        const offlineLicense = mintOfflineLicense(
          principal,
          snapshot.entitlements,
          snapshot.permanentEntitlements,
        );
        sendJson(
          res,
          200,
          {
            subject: principal.subject,
            channel: principal.channel,
            entitlements: snapshot.entitlements,
            permanentEntitlements: snapshot.permanentEntitlements,
            syncedAt: snapshot.syncedAt,
            offlineLicense,
          },
          hdrs,
        );
        return;
      }

      const manifestMatch = /^\/v1\/editions\/([a-z0-9-]+)\/manifest$/.exec(path);
      if (method === 'GET' && manifestMatch) {
        const edition = findEdition(catalog, manifestMatch[1]);
        if (!edition) throw new HttpError(404, 'EDITION_NOT_FOUND', 'Unknown edition');
        if (edition.access === 'paid') {
          const principal = await authenticate(req);
          subject = principal.subject;
          const snapshot = await resolveEntitlements(principal, false);
          if (!canAccessEdition(edition, snapshot.entitlements)) {
            throw new HttpError(403, 'ENTITLEMENT_REQUIRED', 'Active entitlement required for this edition');
          }
        }
        requireReviewedFullText(edition);
        readVerifiedPackage(config.contentRoot, edition);
        const signed = signEditionManifest(
          {
            schemaVersion: 1,
            editionId: edition.editionId,
            workId: edition.workId,
            catalogueId: edition.catalogueId,
            title: edition.title,
            version: edition.version,
            sha256: edition.sha256,
            fullTextReviewedSha256: edition.fullTextReviewedSha256,
            byteLength: edition.byteLength,
            access: edition.access,
            entitlementKey: edition.entitlementKey,
            keyId: config.editionSigningKeyId,
            signedAt: new Date().toISOString(),
          },
          config.editionSigningPrivateKey,
        );
        sendJson(res, 200, signed, hdrs);
        return;
      }

      const contentMatch = /^\/v1\/editions\/([a-z0-9-]+)\/content$/.exec(path);
      if (method === 'GET' && contentMatch) {
        const edition = findEdition(catalog, contentMatch[1]);
        if (!edition) throw new HttpError(404, 'EDITION_NOT_FOUND', 'Unknown edition');
        if (edition.access === 'paid') {
          const principal = await authenticate(req);
          subject = principal.subject;
          const snapshot = await resolveEntitlements(principal, false);
          if (!canAccessEdition(edition, snapshot.entitlements)) {
            throw new HttpError(403, 'ENTITLEMENT_REQUIRED', 'Active entitlement required for this edition');
          }
        }
        requireReviewedFullText(edition);
        const { bytes, range, total } = readVerifiedPackage(
          config.contentRoot,
          edition,
          req.headers.range,
        );
        const headers: Record<string, string | number> = {
          ...hdrs,
          'content-type': 'application/json; charset=utf-8',
          'accept-ranges': 'bytes',
          etag: `"${edition.sha256}"`,
          'content-length': bytes.byteLength,
          'cache-control': 'private, max-age=300',
        };
        if (range) {
          status = 206;
          headers['content-range'] = `bytes ${range.start}-${range.end}/${total}`;
          res.writeHead(206, headers);
        } else {
          res.writeHead(200, headers);
        }
        res.end(bytes);
        return;
      }

      if (method === 'POST' && path === '/v1/webhooks/revenuecat') {
        const rawBody = await readBody(req);
        const result = handleRevenueCatWebhook({
          authorization: req.headers.authorization,
          expectedAuth: config.revenueCatWebhookAuth,
          rawBody,
          repo,
        });
        sendJson(res, 200, { ok: true, ...result }, hdrs);
        return;
      }

      throw new HttpError(404, 'NOT_FOUND', 'Endpoint not found');
    } catch (err) {
      if (isHttpError(err)) {
        status = err.status;
        errorCode = err.code;
        sendJson(res, err.status, { error: err.code, message: err.message }, hdrs);
      } else {
        status = 500;
        errorCode = 'INTERNAL_ERROR';
        sendJson(
          res,
          500,
          { error: 'INTERNAL_ERROR', message: 'Unexpected server error' },
          hdrs,
        );
      }
    } finally {
      emitAudit({
        ts: new Date().toISOString(),
        requestId,
        method,
        path,
        status,
        durationMs: Date.now() - started,
        clientIp: ip,
        subject: maskSubject(subject),
        code: errorCode,
      });
    }
  });
  server.on('listening', () => webhookWorker.start());
  server.on('close', () => { void webhookWorker.stop(); });
  return Object.assign(server, { stopWebhookWorker: () => webhookWorker.stop() });
}
