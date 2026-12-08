import crypto from 'node:crypto'
import jwt from 'jsonwebtoken'
import { getDb } from '../config/db.js'
import { ENV } from '../config/env.js'
import { sendError } from '../utils/response.js'
import { isTokenRevoked, revokeTokenJti } from '../utils/tokenRevocation.js'

// Tracks last activity timestamp per session jti for automatic idle timeout (NF-02.6)
const sessionLastActivity = new Map()

function resolveSameSite() {
  if (['lax', 'strict', 'none'].includes(ENV.COOKIE_SAME_SITE)) {
    return ENV.COOKIE_SAME_SITE
  }
  // Default to 'lax' for strong CSRF defense when FE + API share domain (hostuner.yoshiworks.web.id).
  // Cross-origin deployments (e.g. separate Vercel + VPS domains) can set COOKIE_SAME_SITE=none.
  return 'lax'
}

export function signAuthToken(user) {
  const jti = crypto.randomBytes(16).toString('hex')
  sessionLastActivity.set(jti, Date.now())
  return jwt.sign(
    {
      jti,
      id: Number(user.id),
      email: user.email,
      role: user.role,
    },
    ENV.JWT_SECRET,
    { expiresIn: ENV.JWT_EXPIRES_IN }
  )
}

export function setAuthCookie(res, token) {
  const isProd = ENV.NODE_ENV === 'production'
  const sameSite = resolveSameSite()
  res.cookie(ENV.COOKIE_NAME, token, {
    httpOnly: true,
    path: '/',
    sameSite,
    secure: isProd || sameSite === 'none',
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  })
}

export function clearAuthCookie(res, token = null) {
  if (token) {
    try {
      const decoded = jwt.decode(token)
      if (decoded && decoded.jti) {
        sessionLastActivity.delete(decoded.jti)
        revokeTokenJti(decoded.jti, decoded.exp)
      }
    } catch {
      // ignore
    }
  }
  const isProd = ENV.NODE_ENV === 'production'
  const sameSite = resolveSameSite()
  res.clearCookie(ENV.COOKIE_NAME, {
    httpOnly: true,
    path: '/',
    sameSite,
    secure: isProd || sameSite === 'none',
  })
}

export function extractTokenFromRequest(req) {
  if (req.cookies && req.cookies[ENV.COOKIE_NAME]) {
    return req.cookies[ENV.COOKIE_NAME]
  }
  const authHeader = req.headers.authorization
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim()
  }
  return null
}

/**
 * Middleware `requireAuth`:
 * - Verifies JWT from HttpOnly cookie (or Authorization Bearer header)
 * - Enforces sliding idle session timeout (NF-02.6)
 * - Reloads live user record from SQLite
 * - Rejects unauthenticated guests with HTTP 401
 * - Rejects accounts with `status === 'SUSPENDED'` with HTTP 403
 */
export function requireAuth(req, res, next) {
  const token = extractTokenFromRequest(req)
  if (!token) {
    return sendError(res, 401, 'Sesi autentikasi tidak ditemukan. Silakan login terlebih dahulu.')
  }

  let decoded
  try {
    decoded = jwt.verify(token, ENV.JWT_SECRET)
  } catch {
    return sendError(res, 401, 'Sesi login tidak valid atau telah kedaluwarsa. Silakan login kembali.')
  }

  // Enforce persistent JWT revocation after logout (`H-03` / `RF-03.4` / `UC-06`)
  if (decoded.jti && isTokenRevoked(decoded.jti)) {
    clearAuthCookie(res)
    return sendError(res, 401, 'Sesi login Anda telah diakhiri (logout). Silakan login kembali.')
  }

  // Sliding idle session timeout enforcement (NF-02.6)
  if (decoded.jti && ENV.SESSION_IDLE_TIMEOUT_MINUTES > 0) {
    const now = Date.now()
    const idleLimitMs = ENV.SESSION_IDLE_TIMEOUT_MINUTES * 60 * 1000
    const lastSeen = sessionLastActivity.get(decoded.jti)
    if (lastSeen && now - lastSeen > idleLimitMs) {
      sessionLastActivity.delete(decoded.jti)
      clearAuthCookie(res)
      return sendError(
        res,
        401,
        'Sesi login Anda telah berakhir karena tidak ada aktivitas (session timeout). Silakan login kembali.'
      )
    }
    sessionLastActivity.set(decoded.jti, now)
  }

  const db = getDb()
  const userRow = db.prepare(`SELECT * FROM users WHERE id = ?`).get(Number(decoded.id))
  if (!userRow) {
    return sendError(res, 401, 'Akun pengguna tidak ditemukan.')
  }

  if (userRow.status === 'SUSPENDED') {
    return sendError(
      res,
      403,
      'Akun Anda sedang berstatus SUSPENDED. Hubungi tim Support Hostuner.',
      { email: 'Akun berstatus SUSPENDED.' }
    )
  }

  req.user = userRow
  req.authToken = token
  return next()
}

/**
 * Middleware `requireAdmin`:
 * - Must run after `requireAuth`
 * - Ensures `req.user.role === 'admin'`, otherwise rejects with HTTP 403
 */
export function requireAdmin(req, res, next) {
  if (!req.user) {
    return sendError(res, 401, 'Silakan login terlebih dahulu.')
  }
  if (req.user.role !== 'admin') {
    return sendError(res, 403, 'Akses ditolak. Halaman atau aksi ini khusus untuk Super Administrator.')
  }
  return next()
}
