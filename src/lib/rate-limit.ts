interface Bucket {
  timestamps: number[];
}

declare global {
  var __omniRateBuckets: Map<string, Bucket> | undefined;
}

const buckets = globalThis.__omniRateBuckets ?? new Map<string, Bucket>();
if (!globalThis.__omniRateBuckets) {
  globalThis.__omniRateBuckets = buckets;
}

export function checkRateLimit(
  key: string,
  maxPerMinute: number
): { allowed: boolean; retryAfterSeconds: number; remaining: number } {
  const now = Date.now();
  const windowStart = now - 60_000;
  const bucket = buckets.get(key) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((t) => t > windowStart);

  if (bucket.timestamps.length >= maxPerMinute) {
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + 60_000 - now) / 1000));
    buckets.set(key, bucket);
    return { allowed: false, retryAfterSeconds, remaining: 0 };
  }

  bucket.timestamps.push(now);
  buckets.set(key, bucket);
  return {
    allowed: true,
    retryAfterSeconds: 0,
    remaining: Math.max(0, maxPerMinute - bucket.timestamps.length),
  };
}
