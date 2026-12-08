import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
export const BACKEND_ROOT = path.resolve(__dirname, '../..')

dotenv.config({ path: path.join(BACKEND_ROOT, '.env') })

const nodeEnv = process.env.NODE_ENV || 'development'

const PROD_DEFAULT_ORIGINS = [
  'https://hostuner.yoshiworks.web.id',
  'https://mpti-hostuner.vercel.app',
]

const DEV_DEFAULT_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  ...PROD_DEFAULT_ORIGINS,
]

const parsedOrigins = (process.env.CORS_ALLOWED_ORIGINS || '')
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean)

const appPublicUrl = (process.env.APP_PUBLIC_URL || 'https://hostuner.yoshiworks.web.id')
  .trim()
  .replace(/\/+$/, '')

const baseOrigins =
  parsedOrigins.length > 0
    ? parsedOrigins
    : nodeEnv === 'production'
      ? PROD_DEFAULT_ORIGINS
      : DEV_DEFAULT_ORIGINS

// M-13: Never allow localhost origins in production unless explicitly dev mode
const filteredOrigins =
  nodeEnv === 'production'
    ? baseOrigins.filter((o) => !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(o))
    : baseOrigins

const resolvedAllowedOrigins = Array.from(
  new Set([...filteredOrigins, ...(appPublicUrl ? [appPublicUrl] : [])])
)

const rawJwtSecret = (process.env.JWT_SECRET || '').trim()

const INSECURE_DEFAULT_SECRETS = new Set([
  '',
  'replace-with-strong-random-jwt-secret-in-production',
  'hostuner-25-mpti-uns-default-dev-secret',
])

export function assertProductionEnvSecurity(envMode = nodeEnv, jwtSecret = rawJwtSecret) {
  if (envMode === 'production' && INSECURE_DEFAULT_SECRETS.has(String(jwtSecret || '').trim())) {
    throw new Error(
      '[FATAL SECURITY] NODE_ENV=production mewajibkan JWT_SECRET yang kuat dan unik di backend/.env (tidak boleh kosong atau menggunakan nilai default)!'
    )
  }
}

assertProductionEnvSecurity()

export const ENV = {
  NODE_ENV: nodeEnv,
  PORT: Number(process.env.PORT || 3000),
  DATABASE_URL: process.env.DATABASE_URL || './data/hostuner.sqlite',
  JWT_SECRET: rawJwtSecret || 'hostuner-25-mpti-uns-default-dev-secret',
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
  COOKIE_NAME: process.env.COOKIE_NAME || 'hostuner_token',
  CORS_ALLOWED_ORIGINS: resolvedAllowedOrigins,
  TURNSTILE_SECRET_KEY: (process.env.TURNSTILE_SECRET_KEY || '').trim(),
  TURNSTILE_DEV_BYPASS:
    process.env.TURNSTILE_DEV_BYPASS !== undefined
      ? process.env.TURNSTILE_DEV_BYPASS === 'true'
      : nodeEnv !== 'production',
  // Locked at 11% per final decision (01_FRONTEND_STATUS_DECISIONS_AND_GAPS.md & 05_SRS)
  PPN_RATE_PERCENT: 11,
  // Locked at Rp 128 per final decision (QRIS Statis verification code)
  UNIQUE_VERIFICATION_CODE_IDR: 128,
  // Email Verification (RF-02.3, NF-02.7, UC-03, UC-04 EX-02)
  APP_PUBLIC_URL: appPublicUrl,
  SMTP_HOST: (process.env.SMTP_HOST || '').trim(),
  SMTP_PORT: Number(process.env.SMTP_PORT || 587),
  SMTP_SECURE: process.env.SMTP_SECURE === 'true',
  SMTP_USER: (process.env.SMTP_USER || '').trim(),
  SMTP_PASS: (process.env.SMTP_PASS || '').trim(),
  SMTP_FROM: (process.env.SMTP_FROM || 'Hostuner Portal <no-reply@hostuner.yoshiworks.web.id>').trim(),
  EMAIL_VERIFICATION_TTL_HOURS: Number(process.env.EMAIL_VERIFICATION_TTL_HOURS || 24),
  // Security hardening (NF-02.6): idle session timeout, SameSite policy, & auth rate limiting
  SESSION_IDLE_TIMEOUT_MINUTES: Number(process.env.SESSION_IDLE_TIMEOUT_MINUTES || 120),
  COOKIE_SAME_SITE: (process.env.COOKIE_SAME_SITE || '').trim().toLowerCase(),
  RATE_LIMIT_AUTH_MAX: Number(process.env.RATE_LIMIT_AUTH_MAX || 60),
  RATE_LIMIT_WINDOW_MS: Number(process.env.RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000),
}
