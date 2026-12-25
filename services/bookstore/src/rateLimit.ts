export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

/**
 * Zero-dependency in-memory sliding-window rate limiter with bounded bucket
 * cleanup. Used to protect RevenueCat v2 upstream quotas on verification and
 * sync endpoints without requiring Redis.
 */
export class SlidingWindowLimiter {
  private readonly windowMs: number;
  private readonly maxHits: number;
  private readonly buckets = new Map<string, number[]>();
  private opCount = 0;

  constructor(opts: { windowMs: number; maxHits: number }) {
    this.windowMs = Math.max(1000, opts.windowMs);
    this.maxHits = Math.max(1, opts.maxHits);
  }

  check(key: string, nowMs: number = Date.now()): RateLimitDecision {
    const cutoff = nowMs - this.windowMs;
    const prev = this.buckets.get(key) ?? [];
    const active = prev.filter((ts) => ts > cutoff);

    if (active.length >= this.maxHits) {
      const oldest = active[0];
      const retryAfterSec = Math.max(1, Math.ceil((oldest + this.windowMs - nowMs) / 1000));
      this.buckets.set(key, active);
      return { allowed: false, remaining: 0, retryAfterSec };
    }

    active.push(nowMs);
    this.buckets.set(key, active);

    this.opCount += 1;
    if (this.opCount % 256 === 0) {
      this.prune(cutoff);
    }

    return {
      allowed: true,
      remaining: Math.max(0, this.maxHits - active.length),
      retryAfterSec: 0,
    };
  }

  private prune(cutoff: number): void {
    for (const [key, stamps] of this.buckets) {
      const kept = stamps.filter((ts) => ts > cutoff);
      if (kept.length === 0) this.buckets.delete(key);
      else this.buckets.set(key, kept);
    }
  }
}
