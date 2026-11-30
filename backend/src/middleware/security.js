import { ENV } from '../config/env.js'
import { sendError } from '../utils/response.js'

/**
 * Security Headers Middleware (NF-02.3, NF-02.4, Audit Hardening):
 * - Disables MIME sniffing & clickjacking
 * - Adds strict Content-Security-Policy for API responses
 * - Adds HSTS in production / HTTPS connections
 */
export function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'")
  if (ENV.NODE_ENV === 'production' || req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
  }
  return next()
}

/**
 * CSRF Origin/Referer Guard for Cookie-Authenticated State-Changing Requests (NF-02.6):
 * - Allows safe read methods (`GET`, `HEAD`, `OPTIONS`)
 * - For `POST`/`PUT`/`PATCH`/`DELETE`: if the request originates from a browser (`Origin` or `Referer` header),
 *   verifies that the origin matches the strict `ENV.CORS_ALLOWED_ORIGINS` whitelist.
 * - Rejects cross-site forged form/fetch requests with HTTP 403.
 */
export function csrfOriginGuard(req, res, next) {
  const method = String(req.method || 'GET').toUpperCase()
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return next()
  }

  const originHeader = String(req.headers.origin || '').trim().replace(/\/+$/, '')
  const refererHeader = String(req.headers.referer || '').trim()

  if (originHeader) {
    if (!ENV.CORS_ALLOWED_ORIGINS.includes(originHeader)) {
      return sendError(
        res,
        403,
        'Proteksi CSRF: Permintaan perubahan data dari origin tidak dikenal ditolak.'
      )
    }
    return next()
  }

  if (refererHeader) {
    try {
      const refOrigin = new URL(refererHeader).origin.replace(/\/+$/, '')
      if (!ENV.CORS_ALLOWED_ORIGINS.includes(refOrigin)) {
        return sendError(
          res,
          403,
          'Proteksi CSRF: Referer permintaan tidak cocok dengan domain resmi Hostuner.'
        )
      }
    } catch {
      return sendError(res, 403, 'Proteksi CSRF: Header Referer tidak valid.')
    }
  }

  return next()
}

/**
 * Lightweight In-Memory Sliding-Window Rate Limiter (Audit Hardening):
 * Protects sensitive authentication & contact endpoints against brute-force/flooding.
 */
export function createRateLimiter({
  windowMs = ENV.RATE_LIMIT_WINDOW_MS,
  maxRequests = ENV.RATE_LIMIT_AUTH_MAX,
  keyPrefix = 'api',
} = {}) {
  const buckets = new Map()

  return function rateLimitMiddleware(req, res, next) {
    if (process.env.DISABLE_RATE_LIMIT === 'true') {
      return next()
    }

    const now = Date.now()
    const ip = req.ip || req.socket?.remoteAddress || 'unknown'
    const key = `${keyPrefix}:${ip}`

    let timestamps = buckets.get(key) || []
    timestamps = timestamps.filter((t) => now - t < windowMs)

    if (timestamps.length >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - timestamps[0])) / 1000))
      res.setHeader('Retry-After', String(retryAfterSec))
      return sendError(
        res,
        429,
        `Terlalu banyak permintaan. Silakan coba kembali dalam ${retryAfterSec} detik.`
      )
    }

    timestamps.push(now)
    buckets.set(key, timestamps)

    // Periodic lightweight cleanup to keep memory bounded
    if (buckets.size > 2000) {
      for (const [k, list] of buckets.entries()) {
        if (!list.length || now - list[list.length - 1] >= windowMs) {
          buckets.delete(k)
        }
      }
    }

    return next()
  }
}
