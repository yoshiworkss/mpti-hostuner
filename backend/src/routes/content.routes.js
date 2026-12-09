import { Router } from 'express'
import { getDb } from '../config/db.js'
import { requireAdmin, requireAuth } from '../middleware/auth.js'
import { createRateLimiter } from '../middleware/security.js'
import { mapAnnouncementRow, mapKbRow } from '../utils/dto.js'
import { appendActivityLog, getIsoDateTime, sendError, sendSuccess } from '../utils/response.js'

const router = Router()
const contactRateLimit = createRateLimiter({ keyPrefix: 'contact', maxRequests: 25 })

const ID_MONTH_NAMES = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
]
const EN_SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTH_NAME_TO_INDEX = {
  januari: 0, january: 0, jan: 0,
  februari: 1, february: 1, feb: 1,
  maret: 2, march: 2, mar: 2,
  april: 3, apr: 3,
  mei: 4, may: 4,
  juni: 5, june: 5, jun: 5,
  juli: 6, july: 6, jul: 6,
  agustus: 7, august: 7, aug: 7, agt: 7,
  september: 8, sep: 8,
  oktober: 9, october: 9, okt: 9, oct: 9,
  november: 10, nov: 10,
  desember: 11, december: 11, des: 11, dec: 11,
}

function getOrdinalSuffix(day) {
  const mod100 = day % 100
  if (mod100 >= 11 && mod100 <= 13) return 'th'
  const mod10 = day % 10
  if (mod10 === 1) return 'st'
  if (mod10 === 2) return 'nd'
  if (mod10 === 3) return 'rd'
  return 'th'
}

function buildRealtimeAnnouncementDates() {
  // Use WIB (Asia/Jakarta) real-time date for Indonesian operations
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(new Date())
  const year = Number(parts.find((p) => p.type === 'year')?.value ?? new Date().getFullYear())
  const monthIdx = Math.max(0, Math.min(11, Number(parts.find((p) => p.type === 'month')?.value ?? 1) - 1))
  const day = Number(parts.find((p) => p.type === 'day')?.value ?? 1)
  return {
    dateLabel: `${EN_SHORT_MONTHS[monthIdx]} ${day}${getOrdinalSuffix(day)}`,
    monthGroup: `${ID_MONTH_NAMES[monthIdx]} ${year}`,
  }
}

function getAnnouncementSortScore(row) {
  const mg = String(row.month_group || '').trim()
  const mgMatch = mg.match(/^([A-Za-z]+)\s+(\d{4})$/)
  const year = mgMatch ? Number(mgMatch[2]) : 2000
  const monthFromGroup = mgMatch ? (MONTH_NAME_TO_INDEX[mgMatch[1].toLowerCase()] ?? 0) : 0

  const dl = String(row.date_label || '').trim()
  const dlMatch = dl.match(/^([A-Za-z]+)\s+(\d{1,2})/)
  const monthFromDate = dlMatch ? MONTH_NAME_TO_INDEX[dlMatch[1].toLowerCase()] : undefined
  const day = dlMatch ? Number(dlMatch[2]) : 1
  const month = monthFromDate !== undefined ? monthFromDate : monthFromGroup

  return year * 10000 + (month + 1) * 100 + day
}

/**
 * GET /api/announcements
 */
router.get('/announcements', (_req, res) => {
  const db = getDb()
  const rows = db.prepare(`SELECT * FROM announcements ORDER BY id DESC`).all()
  rows.sort((a, b) => {
    const diff = getAnnouncementSortScore(b) - getAnnouncementSortScore(a)
    return diff !== 0 ? diff : Number(b.id) - Number(a.id)
  })
  return sendSuccess(res, 200, 'Daftar pengumuman berhasil dimuat.', rows.map(mapAnnouncementRow))
})

/**
 * POST /api/admin/announcements
 */
router.post('/admin/announcements', requireAuth, requireAdmin, (req, res) => {
  const { title, body, dateLabel, monthGroup } = req.body || {}
  const cleanTitle = String(title || '').trim()
  const cleanBody = String(body || '').trim()

  if (cleanTitle.length < 3 || cleanBody.length < 5) {
    return sendError(res, 422, 'Judul dan isi pengumuman wajib diisi.', {
      title: cleanTitle.length < 3 ? 'Judul minimal 3 karakter.' : undefined,
      body: cleanBody.length < 5 ? 'Isi pengumuman minimal 5 karakter.' : undefined,
    })
  }

  const db = getDb()
  const annUid = `ann-${Date.now()}`
  const realtime = buildRealtimeAnnouncementDates()
  const cleanDateLabel = dateLabel && String(dateLabel).trim() ? String(dateLabel).trim() : realtime.dateLabel
  const cleanMonthGroup = monthGroup && String(monthGroup).trim() ? String(monthGroup).trim() : realtime.monthGroup
  const info = db
    .prepare(
      `INSERT INTO announcements (ann_uid, date_label, month_group, title, body)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(annUid, cleanDateLabel, cleanMonthGroup, cleanTitle, cleanBody)

  const row = db.prepare(`SELECT * FROM announcements WHERE id = ?`).get(Number(info.lastInsertRowid))
  appendActivityLog('product', 'NEWS', `Announcement baru "${cleanTitle}" dipublikasikan`, db)

  return sendSuccess(res, 201, 'Pengumuman berhasil dipublikasikan.', mapAnnouncementRow(row))
})

/**
 * PUT /api/admin/announcements/:id (RF-25.3)
 */
router.put('/admin/announcements/:id', requireAuth, requireAdmin, (req, res) => {
  const rawParam = String(req.params.id || '').trim()
  const db = getDb()
  const existing = /^\d+$/.test(rawParam)
    ? db.prepare(`SELECT * FROM announcements WHERE id = ?`).get(Number(rawParam))
    : db.prepare(`SELECT * FROM announcements WHERE ann_uid = ?`).get(rawParam)

  if (!existing) {
    return sendError(res, 404, `Pengumuman "${rawParam}" tidak ditemukan.`)
  }

  const { title, body, dateLabel, monthGroup } = req.body || {}
  const cleanTitle = title !== undefined ? String(title).trim() : existing.title
  const cleanBody = body !== undefined ? String(body).trim() : existing.body

  if (cleanTitle.length < 3 || cleanBody.length < 5) {
    return sendError(res, 422, 'Judul (min 3 karakter) dan isi pengumuman (min 5 karakter) wajib diisi.')
  }

  db.prepare(
    `UPDATE announcements
     SET title = ?, body = ?, date_label = ?, month_group = ?
     WHERE id = ?`
  ).run(
    cleanTitle,
    cleanBody,
    dateLabel !== undefined ? String(dateLabel).trim() || existing.date_label : existing.date_label,
    monthGroup !== undefined ? String(monthGroup).trim() || existing.month_group : existing.month_group,
    Number(existing.id)
  )

  const updated = db.prepare(`SELECT * FROM announcements WHERE id = ?`).get(Number(existing.id))
  appendActivityLog('product', 'UPDATE', `Pengumuman "${cleanTitle}" diperbarui oleh Admin`, db)

  return sendSuccess(res, 200, 'Pengumuman berhasil diperbarui.', mapAnnouncementRow(updated))
})

/**
 * DELETE /api/admin/announcements/:id (RF-25.3)
 */
router.delete('/admin/announcements/:id', requireAuth, requireAdmin, (req, res) => {
  const rawParam = String(req.params.id || '').trim()
  const db = getDb()
  const existing = /^\d+$/.test(rawParam)
    ? db.prepare(`SELECT * FROM announcements WHERE id = ?`).get(Number(rawParam))
    : db.prepare(`SELECT * FROM announcements WHERE ann_uid = ?`).get(rawParam)

  if (!existing) {
    return sendError(res, 404, `Pengumuman "${rawParam}" tidak ditemukan.`)
  }

  db.prepare(`DELETE FROM announcements WHERE id = ?`).run(Number(existing.id))
  appendActivityLog('product', 'DELETE', `Pengumuman "${existing.title}" dihapus oleh Admin`, db)

  return sendSuccess(res, 200, 'Pengumuman berhasil dihapus.', null)
})

/**
 * GET /api/kb
 */
router.get('/kb', (req, res) => {
  const { category } = req.query || {}
  const db = getDb()

  let sql = `SELECT * FROM kb_articles WHERE 1=1`
  const params = []
  if (category && ['hosting', 'vps'].includes(String(category))) {
    sql += ` AND category_slug = ?`
    params.push(String(category))
  }
  sql += ` ORDER BY id ASC`

  const rows = db.prepare(sql).all(...params)
  return sendSuccess(res, 200, 'Daftar artikel Knowledgebase berhasil dimuat.', rows.map(mapKbRow))
})

/**
 * POST /api/admin/kb
 */
router.post('/admin/kb', requireAuth, requireAdmin, (req, res) => {
  const { categorySlug, title, content } = req.body || {}
  const cleanTitle = String(title || '').trim()
  const cleanContent = String(content || '').trim()
  const cleanCat = categorySlug === 'vps' ? 'vps' : 'hosting'

  if (cleanTitle.length < 3 || cleanContent.length < 10) {
    return sendError(res, 422, 'Judul dan konten artikel Knowledgebase wajib diisi.')
  }

  const db = getDb()
  const kbUid = `kb-${Date.now()}`
  const slug = `${cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${Date.now().toString().slice(-4)}`
  const snippet = `${cleanContent.slice(0, 96)}...`
  const updatedAt = new Date().toISOString().slice(0, 10)

  const info = db
    .prepare(
      `INSERT INTO kb_articles (kb_uid, slug, category_slug, category_label, title, snippet, content, views, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`
    )
    .run(
      kbUid,
      slug,
      cleanCat,
      cleanCat === 'hosting' ? 'Hosting' : 'VPS',
      cleanTitle,
      snippet,
      cleanContent,
      updatedAt
    )

  const row = db.prepare(`SELECT * FROM kb_articles WHERE id = ?`).get(Number(info.lastInsertRowid))
  appendActivityLog('product', 'ARTICLE', `Artikel KB "${cleanTitle}" diterbitkan`, db)

  return sendSuccess(res, 201, 'Artikel Knowledgebase berhasil diterbitkan.', mapKbRow(row))
})

/**
 * PUT /api/admin/kb/:id (RF-25.4)
 */
router.put('/admin/kb/:id', requireAuth, requireAdmin, (req, res) => {
  const rawParam = String(req.params.id || '').trim()
  const db = getDb()
  const existing = /^\d+$/.test(rawParam)
    ? db.prepare(`SELECT * FROM kb_articles WHERE id = ?`).get(Number(rawParam))
    : db.prepare(`SELECT * FROM kb_articles WHERE kb_uid = ? OR slug = ?`).get(rawParam, rawParam)

  if (!existing) {
    return sendError(res, 404, `Artikel Knowledgebase "${rawParam}" tidak ditemukan.`)
  }

  const { categorySlug, title, content } = req.body || {}
  const cleanTitle = title !== undefined ? String(title).trim() : existing.title
  const cleanContent = content !== undefined ? String(content).trim() : existing.content
  const cleanCat =
    categorySlug !== undefined ? (categorySlug === 'vps' ? 'vps' : 'hosting') : existing.category_slug

  if (cleanTitle.length < 3 || cleanContent.length < 10) {
    return sendError(res, 422, 'Judul (min 3 karakter) dan konten artikel KB (min 10 karakter) wajib diisi.')
  }

  const snippet = `${cleanContent.slice(0, 96)}...`
  const updatedAt = new Date().toISOString().slice(0, 10)

  db.prepare(
    `UPDATE kb_articles
     SET category_slug = ?, category_label = ?, title = ?, snippet = ?, content = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    cleanCat,
    cleanCat === 'hosting' ? 'Hosting' : 'VPS',
    cleanTitle,
    snippet,
    cleanContent,
    updatedAt,
    Number(existing.id)
  )

  const updated = db.prepare(`SELECT * FROM kb_articles WHERE id = ?`).get(Number(existing.id))
  appendActivityLog('product', 'UPDATE', `Artikel KB "${cleanTitle}" diperbarui oleh Admin`, db)

  return sendSuccess(res, 200, 'Artikel Knowledgebase berhasil diperbarui.', mapKbRow(updated))
})

/**
 * DELETE /api/admin/kb/:id (RF-25.4)
 */
router.delete('/admin/kb/:id', requireAuth, requireAdmin, (req, res) => {
  const rawParam = String(req.params.id || '').trim()
  const db = getDb()
  const existing = /^\d+$/.test(rawParam)
    ? db.prepare(`SELECT * FROM kb_articles WHERE id = ?`).get(Number(rawParam))
    : db.prepare(`SELECT * FROM kb_articles WHERE kb_uid = ? OR slug = ?`).get(rawParam, rawParam)

  if (!existing) {
    return sendError(res, 404, `Artikel Knowledgebase "${rawParam}" tidak ditemukan.`)
  }

  db.prepare(`DELETE FROM kb_articles WHERE id = ?`).run(Number(existing.id))
  appendActivityLog('product', 'DELETE', `Artikel KB "${existing.title}" dihapus oleh Admin`, db)

  return sendSuccess(res, 200, 'Artikel Knowledgebase berhasil dihapus.', null)
})

/**
 * POST /api/contact
 */
router.post('/contact', contactRateLimit, (req, res) => {
  const { name, email, subject, message } = req.body || {}
  const cleanName = String(name || '').trim()
  const cleanEmail = String(email || '').trim().toLowerCase()
  const cleanSubject = String(subject || '').trim()
  const cleanMessage = String(message || '').trim()

  const errors = {}
  if (cleanName.length < 2) {
    errors.name = 'Nama lengkap wajib diisi minimal 2 karakter.'
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    errors.email = 'Format alamat email tidak valid.'
  }
  if (cleanSubject.length < 3) {
    errors.subject = 'Subjek pertanyaan wajib diisi minimal 3 karakter.'
  }
  if (cleanMessage.length < 5) {
    errors.message = 'Pesan wajib diisi minimal 5 karakter.'
  }
  if (Object.keys(errors).length > 0) {
    return sendError(res, 422, 'Validasi formulir kontak gagal. Periksa kembali kolom yang diisi.', errors)
  }

  const db = getDb()
  db.prepare(
    `INSERT INTO contact_messages (name, email, subject, message, created_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(cleanName, cleanEmail, cleanSubject, cleanMessage, getIsoDateTime())

  return sendSuccess(res, 201, 'Pesan Anda telah diterima oleh tim Pre-Sales Hostuner.', null)
})

router.get('/admin/contact-messages', requireAuth, requireAdmin, (_req, res) => {
  const messages = getDb().prepare(
    `SELECT id, name, email, subject, message, created_at AS createdAt
     FROM contact_messages ORDER BY created_at DESC, id DESC`
  ).all()

  return sendSuccess(res, 200, 'Daftar pesan kontak berhasil dimuat.', messages)
})

export default router
