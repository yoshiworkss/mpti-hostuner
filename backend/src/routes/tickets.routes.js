import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { Router } from 'express'
import multer from 'multer'
import { getDb } from '../config/db.js'
import { BACKEND_ROOT } from '../config/env.js'
import { requireAdmin, requireAuth } from '../middleware/auth.js'
import { mapTicketRow } from '../utils/dto.js'
import { appendActivityLog, getIsoDateTime, sendError, sendSuccess } from '../utils/response.js'

const router = Router()

const uploadDir = path.join(BACKEND_ROOT, 'uploads')
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true })
}

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase()
      cb(null, `proof-${Date.now()}-${Math.random().toString(36).slice(2, 7)}${ext}`)
    },
  }),
  limits: { fileSize: 2 * 1024 * 1024 }, // 2 MB max per Document 02
  fileFilter: (_req, file, cb) => {
    const allowed = ['.jpg', '.jpeg', '.png', '.pdf']
    const ext = path.extname(file.originalname || '').toLowerCase()
    if (!allowed.includes(ext)) {
      return cb(new Error('Format lampiran harus berupa JPG, PNG, atau PDF (maksimal 2 MB).'))
    }
    return cb(null, true)
  },
})

function optionalTicketUpload(req, res, next) {
  const contentType = req.headers['content-type'] || ''
  if (contentType.includes('multipart/form-data')) {
    return upload.single('attachment')(req, res, (err) => {
      if (err) {
        return sendError(res, 422, err.message, { attachment: err.message })
      }
      return next()
    })
  }
  return next()
}

/**
 * GET /api/tickets/me
 * Protected by `requireAuth` (aligned with `/tickets` and `/tickets/open` login gate).
 */
router.get('/me', requireAuth, (req, res) => {
  const db = getDb()
  const rows =
    req.user.role === 'admin'
      ? db.prepare(`SELECT * FROM tickets ORDER BY id DESC`).all()
      : db
          .prepare(`SELECT * FROM tickets WHERE user_id = ? ORDER BY id DESC`)
          .all(Number(req.user.id))

  return sendSuccess(res, 200, 'Daftar tiket dukungan berhasil dimuat.', rows.map(mapTicketRow))
})

/**
 * POST /api/tickets
 * Protected by `requireAuth` (aligned with `/tickets/open` login gate).
 * Supports both `application/json` and `multipart/form-data`.
 */
router.post('/', requireAuth, optionalTicketUpload, (req, res) => {
  const { department, subject, message, invoiceNumber } = req.body || {}
  const cleanSubject = String(subject || '').trim()
  const cleanMessage = String(message || '').trim()
  const cleanDept =
    department === 'Konfirmasi Pembayaran' || department === 'Support'
      ? department
      : 'Konfirmasi Pembayaran'
  const cleanInvoice = String(invoiceNumber ?? '').trim().replace(/^#/, '')
  const db = getDb()

  function rejectTicket(status, message, errors) {
    if (req.file?.path) fs.rmSync(req.file.path, { force: true })
    return sendError(res, status, message, errors)
  }

  if (cleanDept === 'Konfirmasi Pembayaran' && req.user.role !== 'customer') {
    return rejectTicket(403, 'Tiket konfirmasi pembayaran hanya dapat dikirim oleh pelanggan pemilik invoice.')
  }

  const errors = {}
  if (cleanSubject.length < 3) {
    errors.subject = 'Subjek tiket wajib diisi minimal 3 karakter.'
  }
  if (cleanMessage.length < 5) {
    errors.message = 'Isi pesan tiket wajib diisi minimal 5 karakter.'
  }
  if (cleanDept === 'Konfirmasi Pembayaran' && !req.file) {
    errors.attachment =
      'Bukti pembayaran QRIS (.jpg, .jpeg, .png, atau .pdf, maks. 2 MB) wajib diunggah untuk tiket Konfirmasi Pembayaran.'
  }
  if (cleanDept === 'Konfirmasi Pembayaran' && !cleanInvoice) {
    errors.invoiceNumber = 'Nomor invoice wajib diisi untuk konfirmasi pembayaran.'
  }
  if (Object.keys(errors).length > 0) {
    return rejectTicket(422, 'Validasi form tiket gagal.', errors)
  }

  let linkedInvoice = null
  if (cleanInvoice) {
    const invoice = db.prepare(
      `SELECT i.invoice_number, i.payment_status
       FROM invoices i JOIN orders o ON o.id = i.order_id
       WHERE LOWER(i.invoice_number) = LOWER(?) AND o.user_id = ?`,
    ).get(cleanInvoice, Number(req.user.id))
    if (!invoice) {
      return rejectTicket(422, 'Invoice tidak tersedia pada akun ini.', { invoiceNumber: 'Gunakan nomor invoice milik akun ini.' })
    }
    if (cleanDept === 'Konfirmasi Pembayaran' && invoice.payment_status !== 'unpaid') {
      return rejectTicket(409, 'Bukti bayar hanya dapat dikirim untuk invoice yang masih menunggu pembayaran.')
    }
    linkedInvoice = invoice.invoice_number
  }

  const ticketUid = `t-${randomUUID()}`
  const ticketNumber = `#${Math.floor(100000 + Math.random() * 899999)}`
  const createdAt = getIsoDateTime()
  const attachmentPath = req.file ? req.file.filename : null

  const info = db
    .prepare(
      `INSERT INTO tickets (
        ticket_uid, ticket_number, user_id, user_email, department,
        subject, message, invoice_number, attachment_path, status, created_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Open', ?)`
    )
    .run(
      ticketUid,
      ticketNumber,
      Number(req.user.id),
      req.user.email,
      cleanDept,
      cleanSubject,
      cleanMessage,
      linkedInvoice,
      attachmentPath,
      createdAt
    )

  const createdRow = db.prepare(`SELECT * FROM tickets WHERE id = ?`).get(Number(info.lastInsertRowid))
  appendActivityLog(
    'payment',
    'TICKET',
    `Tiket ${ticketNumber} (${cleanDept}) dikirim oleh ${req.user.email}`,
    db
  )

  return sendSuccess(res, 201, `Tiket bantuan ${ticketNumber} berhasil dikirim.`, mapTicketRow(createdRow))
})

router.patch('/:id/status', requireAuth, requireAdmin, (req, res) => {
  const { status } = req.body || {}
  if (status !== 'Answered' && status !== 'Closed') {
    return sendError(res, 422, 'Status yang dapat dipilih adalah Dijawab atau Ditutup.')
  }

  const db = getDb()
  const ticket = db.prepare(
    `UPDATE tickets SET status = ?
     WHERE id = ? AND (status != 'Closed' OR status = ?)
     RETURNING *`,
  ).get(status, Number(req.params.id) || 0, status)
  if (!ticket) {
    const existing = db.prepare('SELECT id FROM tickets WHERE id = ?').get(Number(req.params.id) || 0)
    if (existing) return sendError(res, 409, 'Tiket sudah ditutup.')
    return sendError(res, 404, 'Tiket tidak ditemukan.')
  }

  return sendSuccess(res, 200, 'Status tiket diperbarui.', mapTicketRow(ticket))
})

/**
 * GET /api/tickets/:id/attachment
 * Authenticated attachment preview/download (RF-17, NF-02.5, NF-02.8):
 * - Rejects unauthenticated guests with HTTP 401
 * - Enforces ownership: only ticket owner or Admin may access (HTTP 403 for other customers)
 * - Streams file securely from non-public `backend/uploads/`
 */
router.get('/:id/attachment', requireAuth, (req, res) => {
  const rawParam = String(req.params.id || '').trim()
  const db = getDb()

  const ticketRow = /^\d+$/.test(rawParam)
    ? db.prepare(`SELECT * FROM tickets WHERE id = ?`).get(Number(rawParam))
    : db.prepare(`SELECT * FROM tickets WHERE ticket_uid = ? OR ticket_number = ?`).get(rawParam, rawParam)

  if (!ticketRow) {
    return sendError(res, 404, 'Tiket tidak ditemukan.')
  }

  const isOwner = Number(ticketRow.user_id) === Number(req.user.id)

  if (req.user.role !== 'admin' && !isOwner) {
    return sendError(
      res,
      403,
      'Akses ditolak. Lampiran bukti pembayaran hanya dapat dilihat oleh pemilik tiket dan Administrator.'
    )
  }

  if (!ticketRow.attachment_path) {
    return sendError(res, 404, 'Tiket ini tidak memiliki lampiran berkas.')
  }

  const safeName = path.basename(ticketRow.attachment_path)
  const fullPath = path.join(uploadDir, safeName)
  if (!fs.existsSync(fullPath)) {
    return sendError(res, 404, 'Berkas lampiran tidak ditemukan di server.')
  }

  const ext = path.extname(safeName).toLowerCase()
  const contentTypeMap = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.pdf': 'application/pdf',
  }
  res.setHeader('Content-Type', contentTypeMap[ext] || 'application/octet-stream')
  res.setHeader('Content-Disposition', `inline; filename="${safeName}"`)
  return res.sendFile(fullPath, { dotfiles: 'allow' })
})

export default router
