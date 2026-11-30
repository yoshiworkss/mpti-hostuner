import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { closeDb, getDb, resolveDbPath } from '../src/config/db.js'
import { BACKEND_ROOT } from '../src/config/env.js'

/**
 * Daily SQLite Database Backup Script (SRS NF-04.3)
 *
 * Uses SQLite's native atomic `VACUUM INTO` command to create a consistent
 * point-in-time snapshot safely even while WAL mode is active, verifies backup
 * integrity (`PRAGMA integrity_check`), and rotates backups retaining the
 * latest `keep` snapshots (default: 7 daily backups).
 *
 * Suggested VPS cron (daily at 02:00 WIB):
 *   0 2 * * * cd /var/www/hostuner/backend && /usr/bin/npm run db:backup >> logs/backup.log 2>&1
 */
function parseKeepArg() {
  const arg = process.argv.find((a) => a.startsWith('--keep='))
  if (!arg) return 7
  const parsed = Number(arg.split('=')[1])
  return Number.isFinite(parsed) && parsed >= 1 ? Math.floor(parsed) : 7
}

function buildTimestamp() {
  const now = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`
}

export function runDatabaseBackup({ keep = parseKeepArg() } = {}) {
  const sourcePath = resolveDbPath()
  if (sourcePath === ':memory:' || !fs.existsSync(sourcePath)) {
    throw new Error(`Database SQLite tidak ditemukan pada path: ${sourcePath}`)
  }

  const backupDir = path.join(BACKEND_ROOT, 'data', 'backups')
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true })
  }

  const fileName = `hostuner-backup-${buildTimestamp()}.sqlite`
  const destPath = path.join(backupDir, fileName)
  const escapedDest = destPath.replace(/'/g, "''")

  const db = getDb()
  try {
    db.exec(`VACUUM INTO '${escapedDest}';`)
  } finally {
    closeDb()
  }

  // Verify the newly created snapshot passes SQLite integrity check
  const verifyDb = new DatabaseSync(destPath, { readOnly: true })
  let integrityResult = 'unknown'
  try {
    const row = verifyDb.prepare('PRAGMA integrity_check;').get()
    integrityResult = row ? Object.values(row)[0] : 'unknown'
  } finally {
    verifyDb.close()
  }

  if (integrityResult !== 'ok') {
    throw new Error(`Integritas file backup gagal diverifikasi: ${integrityResult}`)
  }

  // Rotate older backups beyond retention window
  const existingBackups = fs
    .readdirSync(backupDir)
    .filter((f) => f.startsWith('hostuner-backup-') && f.endsWith('.sqlite'))
    .sort()
    .reverse()

  const pruned = []
  for (const oldFile of existingBackups.slice(keep)) {
    fs.unlinkSync(path.join(backupDir, oldFile))
    pruned.push(oldFile)
  }

  const sizeKb = (fs.statSync(destPath).size / 1024).toFixed(1)
  console.log(`[db:backup] OK -> ${destPath} (${sizeKb} KB, integrity=${integrityResult}, retained=${Math.min(existingBackups.length, keep)}/${keep})`)
  if (pruned.length > 0) {
    console.log(`[db:backup] Rotated ${pruned.length} old backup(s): ${pruned.join(', ')}`)
  }

  return { destPath, sizeKb: Number(sizeKb), integrity: integrityResult, pruned }
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('backup-db.js')) {
  try {
    runDatabaseBackup()
  } catch (err) {
    console.error('[db:backup] FAILED:', err.message)
    process.exit(1)
  }
}
