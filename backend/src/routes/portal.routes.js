import { Router } from 'express'
import { getDb } from '../config/db.js'
import { ENV } from '../config/env.js'
import { requireAdmin, requireAuth } from '../middleware/auth.js'
import {
  mapAffiliateSummary,
  mapDownloadRow,
  mapNetworkNodeRow,
  mapPaymentChannelRow,
} from '../utils/dto.js'
import { appendActivityLog, getIsoDateTime, sendError, sendSuccess } from '../utils/response.js'

const router = Router()

const LEGACY_BANK_PATTERN = /\b(bca|mandiri|bni|bri|transfer\s*bank|virtual\s*account)\b/i

/**
 * Generates a valid, lightweight, standards-compliant PDF 1.4 buffer for Hostuner manual guides (RF-23.2).
 * Avoids any external PDF library dependency while delivering a genuine downloadable `.pdf` file.
 */
function buildManualPdfBuffer(title, description, updatedAt) {
  const safeAscii = (s) =>
    String(s || '')
      .replace(/[^\x20-\x7E]/g, '-')
      .replace(/\\/g, '\\\\')
      .replace(/\(/g, '\\(')
      .replace(/\)/g, '\\)')

  const wrapLines = (text, maxLen = 78) => {
    const words = safeAscii(text).split(/\s+/)
    const lines = []
    let cur = ''
    for (const w of words) {
      if ((cur + ' ' + w).trim().length > maxLen) {
        if (cur) lines.push(cur)
        cur = w
      } else {
        cur = (cur + ' ' + w).trim()
      }
    }
    if (cur) lines.push(cur)
    return lines
  }

  const descLines = wrapLines(description, 76)
  const contentLines = [
    'BT',
    '/F1 16 Tf',
    '50 760 Td',
    `(Hostuner-25 Official Manual Guide) Tj`,
    '/F1 12 Tf',
    '0 -28 Td',
    `(${safeAscii(title).slice(0, 82)}) Tj`,
    '/F1 10 Tf',
    '0 -20 Td',
    `(PT Hostuner Webhosting Indonesia | Jl. Rajawali I No. 2, Manahan, Surakarta) Tj`,
    '0 -16 Td',
    `(Diperbarui: ${safeAscii(updatedAt)} | Portal: https://hostuner.yoshiworks.web.id) Tj`,
    '0 -28 Td',
    '(Ringkasan Panduan:) Tj',
    ...descLines.map((line) => `0 -16 Td (${line}) Tj`),
    '0 -28 Td',
    '(Langkah Bantuan Tambahan:) Tj',
    '0 -16 Td (1. Masuk ke Client Area Hostuner untuk mengelola layanan Hosting IIX & Proxmox VPS.) Tj',
    '0 -16 Td (2. Gunakan menu Open Ticket apabila membutuhkan bantuan teknis atau konfirmasi QRIS.) Tj',
    '0 -16 Td (3. Seluruh pembaruan DNS & AutoSSL aktif otomatis maksimal 1x24 jam.) Tj',
    'ET',
  ].join('\n')

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(contentLines, 'utf-8')} >>\nstream\n${contentLines}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ]

  let pdf = '%PDF-1.4\n'
  const offsets = [0]
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf-8'))
    pdf += obj
  }
  const xrefOffset = Buffer.byteLength(pdf, 'utf-8')
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  return Buffer.from(pdf, 'utf-8')
}

// ============================================================================
// E-12: DOWNLOADS (Public GET + Real PDF File Download + Admin Create/Delete)
// ============================================================================

router.get('/downloads', (req, res) => {
  const { category, q } = req.query || {}
  const db = getDb()

  let sql = `SELECT * FROM downloads WHERE 1=1`
  const params = []
  if (category && ['manuals', 'empty'].includes(String(category))) {
    sql += ` AND category_slug = ?`
    params.push(String(category))
  }
  if (q && String(q).trim()) {
    const like = `%${String(q).trim().toLowerCase()}%`
    sql += ` AND (LOWER(file_name) LIKE ? OR LOWER(description) LIKE ?)`
    params.push(like, like)
  }
  sql += ` ORDER BY id ASC`

  const rows = db.prepare(sql).all(...params)
  return sendSuccess(res, 200, 'Daftar berkas unduhan berhasil dimuat.', rows.map(mapDownloadRow))
})

router.get('/downloads/:id/file', (req, res) => {
  const rawParam = String(req.params.id || '').trim()
  const db = getDb()
  const row = /^\d+$/.test(rawParam)
    ? db.prepare(`SELECT * FROM downloads WHERE id = ?`).get(Number(rawParam))
    : db.prepare(`SELECT * FROM downloads WHERE dl_uid = ?`).get(rawParam)

  if (!row) {
    return sendError(res, 404, `Berkas unduhan "${rawParam}" tidak ditemukan.`)
  }

  const pdfBuf = buildManualPdfBuffer(row.file_name, row.description, row.updated_at)
  const safeDownloadName = String(row.file_path || `${row.dl_uid}.pdf`).replace(/[^a-zA-Z0-9._-]/g, '_')
  res.setHeader('Content-Type', 'application/pdf')
  res.setHeader('Content-Disposition', `attachment; filename="${safeDownloadName}"`)
  res.setHeader('Content-Length', String(pdfBuf.length))
  return res.status(200).send(pdfBuf)
})

router.post('/admin/downloads', requireAuth, requireAdmin, (req, res) => {
  const { fileName, description, fileSize, categorySlug } = req.body || {}
  const cleanName = String(fileName || '').trim()
  const cleanDesc = String(description || '').trim()

  if (cleanName.length < 3) {
    return sendError(res, 422, 'Nama berkas panduan wajib diisi minimal 3 karakter.')
  }

  const db = getDb()
  const dlUid = `dl-${Date.now()}`
  const safePath = `${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.pdf`
  const updatedAt = new Date().toISOString().slice(0, 10)
  const cat = categorySlug === 'empty' ? 'empty' : 'manuals'

  const info = db
    .prepare(
      `INSERT INTO downloads (dl_uid, category_slug, file_name, description, file_size, file_path, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(dlUid, cat, cleanName, cleanDesc, String(fileSize || '1.0 MB').trim(), safePath, updatedAt)

  const row = db.prepare(`SELECT * FROM downloads WHERE id = ?`).get(Number(info.lastInsertRowid))
  appendActivityLog('product', 'CREATE', `File panduan "${cleanName}" ditambahkan ke Downloads`, db)
  return sendSuccess(res, 201, 'Berkas panduan berhasil ditambahkan.', mapDownloadRow(row))
})

router.delete('/admin/downloads/:id', requireAuth, requireAdmin, (req, res) => {
  const rawParam = String(req.params.id || '').trim()
  const db = getDb()
  const existing = /^\d+$/.test(rawParam)
    ? db.prepare(`SELECT * FROM downloads WHERE id = ?`).get(Number(rawParam))
    : db.prepare(`SELECT * FROM downloads WHERE dl_uid = ?`).get(rawParam)

  if (!existing) {
    return sendError(res, 404, `Berkas unduhan "${rawParam}" tidak ditemukan.`)
  }

  db.prepare(`DELETE FROM downloads WHERE id = ?`).run(Number(existing.id))
  appendActivityLog('product', 'DELETE', `File panduan "${existing.file_name}" dihapus oleh Admin`, db)
  return sendSuccess(res, 200, 'Berkas unduhan berhasil dihapus.', null)
})

// ============================================================================
// E-13: NETWORK NODES (Public GET per NF-03.5 + Admin Status Update)
// ============================================================================

router.get('/network-status', (_req, res) => {
  const db = getDb()
  const rows = db.prepare(`SELECT * FROM network_nodes ORDER BY id ASC`).all()
  return sendSuccess(res, 200, 'Status jaringan dan server Hostuner berhasil dimuat.', rows.map(mapNetworkNodeRow))
})

router.put('/admin/network-status/:id', requireAuth, requireAdmin, (req, res) => {
  const rawParam = String(req.params.id || '').trim()
  const db = getDb()
  const existing = /^\d+$/.test(rawParam)
    ? db.prepare(`SELECT * FROM network_nodes WHERE id = ?`).get(Number(rawParam))
    : db.prepare(`SELECT * FROM network_nodes WHERE node_uid = ?`).get(rawParam)

  if (!existing) {
    return sendError(res, 404, `Node server "${rawParam}" tidak ditemukan.`)
  }

  const { httpStatus, ftpStatus, pop3Status, uptime, loadNote } = req.body || {}
  const nextHttp = httpStatus === 'Maintenance' ? 'Maintenance' : httpStatus === 'Online' ? 'Online' : existing.http_status
  const nextFtp = ftpStatus === 'Offline' ? 'Offline' : ftpStatus === 'Online' ? 'Online' : existing.ftp_status
  const nextPop3 = pop3Status === 'Offline' ? 'Offline' : pop3Status === 'Online' ? 'Online' : existing.pop3_status

  db.prepare(
    `UPDATE network_nodes
     SET http_status = ?, ftp_status = ?, pop3_status = ?, uptime = ?, load_note = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    nextHttp,
    nextFtp,
    nextPop3,
    uptime !== undefined ? String(uptime).trim() || existing.uptime : existing.uptime,
    loadNote !== undefined ? String(loadNote).trim() : existing.load_note,
    getIsoDateTime(),
    Number(existing.id)
  )

  const updated = db.prepare(`SELECT * FROM network_nodes WHERE id = ?`).get(Number(existing.id))
  return sendSuccess(res, 200, 'Status node jaringan berhasil diperbarui.', mapNetworkNodeRow(updated))
})

// ============================================================================
// E-14: PAYMENT CHANNELS (QRIS Statis Only — Public GET + Full Admin CRUD)
// ============================================================================

router.get('/payment-channels', (_req, res) => {
  const db = getDb()
  const rows = db.prepare(`SELECT * FROM payment_channels ORDER BY is_primary DESC, id ASC`).all()
  return sendSuccess(res, 200, 'Daftar kanal pembayaran QRIS berhasil dimuat.', rows.map(mapPaymentChannelRow))
})

router.post('/admin/payment-channels', requireAuth, requireAdmin, (req, res) => {
  const { name, accountNumber, accountHolder, verificationType, active } = req.body || {}
  const cleanName = String(name || '').trim()
  const cleanAcc = String(accountNumber || '').trim()
  const cleanHolder = String(accountHolder || '').trim()
  const cleanVerif = String(verificationType || 'QRIS Statis + Kode Unik Rp 128').trim()

  if (!cleanName || !cleanAcc || !cleanHolder) {
    return sendError(res, 422, 'Nama kanal QRIS, NMID/ID Merchant, dan Nama Pemilik wajib diisi.')
  }
  if (LEGACY_BANK_PATTERN.test(cleanName) || LEGACY_BANK_PATTERN.test(cleanVerif)) {
    return sendError(
      res,
      422,
      'Kebijakan pembayaran Hostuner-25 hanya mengizinkan kanal QRIS Statis (Transfer Bank BCA/Mandiri/BNI/BRI tidak diizinkan).'
    )
  }

  const db = getDb()
  const channelUid = `qris-${Date.now()}`
  const info = db
    .prepare(
      `INSERT INTO payment_channels (channel_uid, name, account_number, account_holder, verification_type, active, is_primary)
       VALUES (?, ?, ?, ?, ?, ?, 0)`
    )
    .run(channelUid, cleanName, cleanAcc, cleanHolder, cleanVerif, active === false ? 0 : 1)

  const created = db.prepare(`SELECT * FROM payment_channels WHERE id = ?`).get(Number(info.lastInsertRowid))
  appendActivityLog('payment', 'CREATE', `Kanal pembayaran QRIS "${cleanName}" (${cleanAcc}) ditambahkan`, db)
  return sendSuccess(res, 201, 'Kanal pembayaran QRIS berhasil ditambahkan.', mapPaymentChannelRow(created))
})

router.put('/admin/payment-channels/:id', requireAuth, requireAdmin, (req, res) => {
  const rawParam = String(req.params.id || '').trim()
  const db = getDb()
  const existing = /^\d+$/.test(rawParam)
    ? db.prepare(`SELECT * FROM payment_channels WHERE id = ?`).get(Number(rawParam))
    : db.prepare(`SELECT * FROM payment_channels WHERE channel_uid = ?`).get(rawParam)

  if (!existing) {
    return sendError(res, 404, `Kanal pembayaran "${rawParam}" tidak ditemukan.`)
  }

  const { name, accountNumber, accountHolder, verificationType, active } = req.body || {}
  const cleanName = name !== undefined ? String(name).trim() : existing.name
  const cleanAcc = accountNumber !== undefined ? String(accountNumber).trim() : existing.account_number
  const cleanHolder = accountHolder !== undefined ? String(accountHolder).trim() : existing.account_holder
  const cleanVerif = verificationType !== undefined ? String(verificationType).trim() : existing.verification_type

  if (!cleanName || !cleanAcc || !cleanHolder) {
    return sendError(res, 422, 'Nama kanal QRIS, NMID, dan Nama Merchant wajib diisi.')
  }
  if (LEGACY_BANK_PATTERN.test(cleanName) || LEGACY_BANK_PATTERN.test(cleanVerif)) {
    return sendError(
      res,
      422,
      'Kebijakan pembayaran Hostuner-25 hanya mengizinkan kanal QRIS Statis.'
    )
  }

  const nextActive = active !== undefined ? (active ? 1 : 0) : existing.active
  db.prepare(
    `UPDATE payment_channels
     SET name = ?, account_number = ?, account_holder = ?, verification_type = ?, active = ?
     WHERE id = ?`
  ).run(cleanName, cleanAcc, cleanHolder, cleanVerif, nextActive, Number(existing.id))

  const updated = db.prepare(`SELECT * FROM payment_channels WHERE id = ?`).get(Number(existing.id))
  appendActivityLog('payment', 'UPDATE', `Kanal pembayaran QRIS "${cleanName}" diperbarui oleh Admin`, db)
  return sendSuccess(res, 200, 'Kanal pembayaran QRIS berhasil diperbarui.', mapPaymentChannelRow(updated))
})

router.delete('/admin/payment-channels/:id', requireAuth, requireAdmin, (req, res) => {
  const rawParam = String(req.params.id || '').trim()
  const db = getDb()
  const existing = /^\d+$/.test(rawParam)
    ? db.prepare(`SELECT * FROM payment_channels WHERE id = ?`).get(Number(rawParam))
    : db.prepare(`SELECT * FROM payment_channels WHERE channel_uid = ?`).get(rawParam)

  if (!existing) {
    return sendError(res, 404, `Kanal pembayaran "${rawParam}" tidak ditemukan.`)
  }
  if (existing.is_primary || existing.channel_uid === 'qris-statis') {
    return sendError(res, 400, 'Kanal utama QRIS Statis Resmi Hostuner tidak dapat dihapus.')
  }

  db.prepare(`DELETE FROM payment_channels WHERE id = ?`).run(Number(existing.id))
  appendActivityLog('payment', 'DELETE', `Kanal QRIS tambahan "${existing.name}" dihapus oleh Admin`, db)
  return sendSuccess(res, 200, 'Kanal pembayaran berhasil dihapus.', null)
})

// ============================================================================
// E-15 & E-16: AFFILIATES (Authenticated per-user Referral & Commissions)
// ============================================================================

function getOrCreateUserAffiliate(db, userId) {
  let refRow = db.prepare(`SELECT * FROM affiliate_referrals WHERE user_id = ?`).get(Number(userId))
  if (!refRow) {
    const code = `HOSTUNER-AFF-${107 + Number(userId)}`
    const info = db
      .prepare(
        `INSERT INTO affiliate_referrals (user_id, referral_code, clicks, signups, available_balance_idr, withdrawal_status)
         VALUES (?, ?, 0, 0, 0, 'none')`
      )
      .run(Number(userId), code)
    refRow = db.prepare(`SELECT * FROM affiliate_referrals WHERE id = ?`).get(Number(info.lastInsertRowid))
  }
  const commissions = db
    .prepare(`SELECT * FROM affiliate_commissions WHERE referral_id = ? ORDER BY id DESC`)
    .all(Number(refRow.id))
  return mapAffiliateSummary(refRow, commissions, ENV.APP_PUBLIC_URL)
}

router.get('/affiliates', requireAuth, (req, res) => {
  const db = getDb()
  const data = getOrCreateUserAffiliate(db, req.user.id)
  return sendSuccess(res, 200, 'Statistik afiliasi berhasil dimuat.', data)
})

router.get('/affiliates/me', requireAuth, (req, res) => {
  const db = getDb()
  const data = getOrCreateUserAffiliate(db, req.user.id)
  return sendSuccess(res, 200, 'Statistik afiliasi berhasil dimuat.', data)
})

router.post('/affiliates/withdraw', requireAuth, (req, res) => {
  const db = getDb()
  const current = getOrCreateUserAffiliate(db, req.user.id)

  if (current.availableBalanceIdr <= 0) {
    return sendError(res, 400, 'Saldo komisi afiliasi Anda belum mencukupi untuk dilakukan pencairan.')
  }
  if (current.withdrawalStatus === 'requested') {
    return sendError(res, 409, 'Permintaan pencairan saldo afiliasi Anda sudah diajukan dan sedang diproses.')
  }

  const nowTs = getIsoDateTime()
  db.prepare(
    `UPDATE affiliate_referrals
     SET withdrawal_status = 'requested', withdrawal_requested_at = ?
     WHERE id = ?`
  ).run(nowTs, Number(current.id))

  appendActivityLog(
    'payment',
    'AFFILIATE',
    `${req.user.name} (${req.user.email}) mengajukan pencairan komisi afiliasi Rp ${current.availableBalanceIdr.toLocaleString('id-ID')}`,
    db
  )

  const updated = getOrCreateUserAffiliate(db, req.user.id)
  return sendSuccess(res, 200, 'Permintaan pencairan saldo komisi afiliasi berhasil dicatat.', updated)
})

export default router
