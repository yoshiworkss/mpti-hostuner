import fs from 'node:fs'
import path from 'node:path'
import { BACKEND_ROOT, ENV } from '../config/env.js'

/**
 * Persistent JWT Revocation Denylist (`H-03` / `RF-03.4` / `UC-06`):
 * - Stores revoked JWT `jti` IDs with their expiration timestamp in a lightweight JSON file
 *   next to the SQLite database (`revoked-tokens.json`), preserving the strict 16-table ERD schema.
 * - Survives server / PM2 restarts and auto-prunes expired entries.
 */

let loadedPath = null
const revokedMap = new Map() // jti -> expMs

function resolveRevocationFilePath() {
  const configured = process.env.DATABASE_URL || ENV.DATABASE_URL || './data/hostuner.sqlite'
  const dbPath = path.isAbsolute(configured) ? configured : path.resolve(BACKEND_ROOT, configured)
  const dir = path.dirname(dbPath)
  const base = path.basename(dbPath, path.extname(dbPath))
  return path.join(dir, `${base}.revoked-tokens.json`)
}

function pruneExpired(nowMs = Date.now()) {
  let changed = false
  for (const [jti, expMs] of revokedMap.entries()) {
    if (expMs <= nowMs) {
      revokedMap.delete(jti)
      changed = true
    }
  }
  return changed
}

function ensureLoaded() {
  const targetPath = resolveRevocationFilePath()
  if (loadedPath === targetPath) return
  loadedPath = targetPath
  revokedMap.clear()

  if (!fs.existsSync(targetPath)) return
  try {
    const raw = fs.readFileSync(targetPath, 'utf-8')
    const parsed = JSON.parse(raw)
    const nowMs = Date.now()
    if (parsed && typeof parsed === 'object') {
      for (const [jti, expMs] of Object.entries(parsed)) {
        const expNum = Number(expMs)
        if (jti && Number.isFinite(expNum) && expNum > nowMs) {
          revokedMap.set(jti, expNum)
        }
      }
    }
  } catch {
    // Ignore corrupted cache file; fresh entries will overwrite cleanly
  }
}

function persist() {
  const targetPath = resolveRevocationFilePath()
  const dir = path.dirname(targetPath)
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true })
  }
  const obj = Object.fromEntries(revokedMap.entries())
  const tmpPath = `${targetPath}.tmp`
  try {
    fs.writeFileSync(tmpPath, JSON.stringify(obj), 'utf-8')
    fs.renameSync(tmpPath, targetPath)
  } catch {
    try {
      fs.writeFileSync(targetPath, JSON.stringify(obj), 'utf-8')
    } catch {
      // Non-fatal fallback; in-memory revocation still enforced
    }
  }
}

export function revokeTokenJti(jti, expSeconds) {
  if (!jti) return
  ensureLoaded()
  const nowMs = Date.now()
  const defaultTtlMs = 7 * 24 * 60 * 60 * 1000
  const expMs = Number.isFinite(Number(expSeconds)) ? Number(expSeconds) * 1000 : nowMs + defaultTtlMs
  if (expMs > nowMs) {
    revokedMap.set(String(jti), expMs)
  }
  pruneExpired(nowMs)
  persist()
}

export function isTokenRevoked(jti) {
  if (!jti) return false
  ensureLoaded()
  const expMs = revokedMap.get(String(jti))
  if (!expMs) return false
  const nowMs = Date.now()
  if (expMs <= nowMs) {
    revokedMap.delete(String(jti))
    persist()
    return false
  }
  return true
}

export function clearRevokedTokens() {
  ensureLoaded()
  revokedMap.clear()
  const targetPath = resolveRevocationFilePath()
  if (fs.existsSync(targetPath)) {
    try {
      fs.unlinkSync(targetPath)
    } catch {
      // Ignore cleanup error
    }
  }
}
