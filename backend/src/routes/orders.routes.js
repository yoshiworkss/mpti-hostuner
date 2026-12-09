import { Router } from 'express'
import { getDb } from '../config/db.js'
import { requireAuth } from '../middleware/auth.js'
import { checkRegistryAvailability, isDomainAvailable, isSupportedRegistration } from '../utils/domainAvailability.js'
import { mapInvoiceRow, mapOrderRow } from '../utils/dto.js'
import { buildServerVerifiedOrder } from '../utils/pricing.js'
import { appendActivityLog, formatIdr, getIsoDateTime, sendError, sendSuccess } from '../utils/response.js'

const router = Router()

function getWibDateParts(offsetDays = 0) {
  const target = new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000)
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(target)
  const year = parts.find((p) => p.type === 'year')?.value ?? String(target.getFullYear())
  const month = parts.find((p) => p.type === 'month')?.value ?? '01'
  const day = parts.find((p) => p.type === 'day')?.value ?? '01'
  return { year, month, day }
}

function getDueDatePlusDays(days = 7) {
  const { year, month, day } = getWibDateParts(days)
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agt', 'Sep', 'Okt', 'Nov', 'Des']
  return `${day} ${months[Math.max(0, Number(month) - 1)]} ${year}`
}

/**
 * POST /api/orders
 * Atomic order & QRIS Statis invoice creation (`FR-06`, `FR-07`, `UC-04`).
 * - Rejects non-QRIS payment methods (`paymentMethodId !== 'qris-statis'`).
 * - Recalculates prices server-side from SQLite `products` & TLD rates.
 * - Enforces PPN 11% + Kode Unik QRIS Rp 128.
 * - Supports both hosting+domain and domain-only (`productId: null`).
 */
router.post('/orders', requireAuth, async (req, res) => {
  const { items, paymentMethodId } = req.body || {}

  if (paymentMethodId !== undefined && paymentMethodId !== 'qris-statis') {
    return sendError(
      res,
      422,
      'Metode pembayaran tidak valid. Hostuner-25 hanya menerima QRIS Statis Resmi Hostuner (qris-statis).',
      { paymentMethodId: 'Hanya metode pembayaran qris-statis yang diizinkan.' }
    )
  }

  const db = getDb()
  const createOrderTx = db.transaction((registrations) => {
    const { normalizedItems, breakdown, itemsSummary } = buildServerVerifiedOrder(items, db)
    for (const domain of registrations) {
      if (!isDomainAvailable(db, domain)) {
        const message = `Domain ${domain} tidak tersedia untuk pendaftaran baru. Perbarui keranjang sebelum melanjutkan.`
        throw Object.assign(new Error(message), { statusCode: 409, errors: { domainName: message } })
      }
    }

    const wibToday = getWibDateParts(0)
    const nowTag = `${wibToday.year}${wibToday.month}${wibToday.day}`
    const { maxId } = db.prepare(`SELECT COALESCE(MAX(id), 100) AS maxId FROM orders`).get()
    const nextSeq = Number(maxId) + 1
    const seqStr = String(nextSeq).padStart(4, '0')
    const randSuffix = Math.floor(100 + Math.random() * 900)

    let orderNumber = `ORD-${nowTag}-${seqStr}`
    let invoiceNumber = `INV-${nowTag}-${seqStr}`

    // Ensure uniqueness if multiple orders happen rapidly
    const existsOrd = db.prepare(`SELECT id FROM orders WHERE order_number = ?`).get(orderNumber)
    if (existsOrd) {
      orderNumber = `ORD-${nowTag}-${seqStr}-${randSuffix}`
      invoiceNumber = `INV-${nowTag}-${seqStr}-${randSuffix}`
    }

    const createdAt = getIsoDateTime()
    const dueDate = getDueDatePlusDays(7)

    const ordResult = db
      .prepare(
        `INSERT INTO orders (user_id, order_number, total_amount, order_status, created_at)
         VALUES (?, ?, ?, 'pending', ?)`
      )
      .run(Number(req.user.id), orderNumber, breakdown.totalDueIdr, createdAt)

    const orderId = Number(ordResult.lastInsertRowid)

    const insertItem = db.prepare(`
      INSERT INTO order_items (
        item_uid, order_id, product_id, item_type, product_name,
        domain_name, domain_action, domain_price, billing_cycle,
        unit_price, subtotal, is_free_domain_applied
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)

    for (const item of normalizedItems) {
      insertItem.run(
        item.id,
        orderId,
        item.productId ?? null,
        item.type,
        item.productName ?? null,
        item.domainName,
        item.domainAction ?? 'register',
        item.domainPriceIdr,
        item.billingCycle,
        item.unitPriceIdr,
        item.subtotalIdr,
        item.isFreeDomainApplied ? 1 : 0
      )
    }

    const invResult = db
      .prepare(
        `INSERT INTO invoices (
          order_id, invoice_number, payment_method, payment_method_name,
          payment_status, subtotal_idr, annual_discount_saved_idr, domain_price_idr,
          setup_fee_idr, tax_rate_percent, tax_amount_idr, unique_code_idr,
          total_due_idr, items_summary, due_date, paid_at, created_at
        )
        VALUES (?, ?, 'qris-statis', 'QRIS Statis Resmi Hostuner', 'unpaid', ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, NULL, ?)`
      )
      .run(
        orderId,
        invoiceNumber,
        breakdown.subtotalIdr,
        breakdown.annualDiscountSavedIdr,
        breakdown.domainPriceIdr,
        breakdown.taxRatePercent,
        breakdown.taxAmountIdr,
        breakdown.uniqueVerificationCodeIdr,
        breakdown.totalDueIdr,
        JSON.stringify(itemsSummary),
        dueDate,
        createdAt
      )

    const invoiceId = Number(invResult.lastInsertRowid)

    appendActivityLog(
      'payment',
      'UNPAID',
      `Invoice #${invoiceNumber} (${formatIdr(breakdown.totalDueIdr)}) via QRIS Statis diterbitkan untuk ${req.user.name}`,
      db
    )

    const fullInvoiceRow = db
      .prepare(
        `SELECT i.*, u.name AS customer_name, u.email AS customer_email
         FROM invoices i
         JOIN orders o ON o.id = i.order_id
         JOIN users u ON u.id = o.user_id
         WHERE i.id = ?`
      )
      .get(invoiceId)

    return mapInvoiceRow(fullInvoiceRow)
  })

  try {
    const { normalizedItems } = buildServerVerifiedOrder(items, db)
    const registrations = new Set()
    for (const { domainName, domainAction } of normalizedItems) {
      if (domainAction !== 'register') continue
      if (!isSupportedRegistration(domainName)) {
        return sendError(res, 422, `Domain ${domainName} tidak didukung untuk registrasi.`)
      }
      if (registrations.has(domainName) || !isDomainAvailable(db, domainName)) {
        return sendError(res, 409, `Domain ${domainName} tidak tersedia untuk pendaftaran baru. Perbarui keranjang sebelum melanjutkan.`)
      }
      registrations.add(domainName)
    }

    // Query the registry before taking the SQLite write lock.
    const registryResults = await Promise.all([...registrations].map(async (domain) => ({
      domain,
      available: await checkRegistryAvailability(domain, { fresh: true }),
    })))
    const unavailable = registryResults.find(({ available }) => available === false)
    if (unavailable) return sendError(res, 409, `Domain ${unavailable.domain} sudah terdaftar.`)
    const unverified = registryResults.find(({ available }) => available === null)
    if (unverified) {
      return sendError(res, 503, `Ketersediaan ${unverified.domain} belum dapat diperiksa. Coba lagi sebelum checkout.`)
    }

    const createdInvoice = createOrderTx(registrations)
    return sendSuccess(res, 201, 'Pesanan dan Invoice QRIS Statis berhasil diterbitkan.', createdInvoice)
  } catch (err) {
    if (!err.statusCode) throw err
    return sendError(res, err.statusCode, err.message, err.errors)
  }
})

/**
 * GET /api/orders/me
 * Lists orders for the logged-in user (or all orders if admin? Note: per contract, returns orders of req.user.id, or if admin all/own; let's return own orders for customer and all orders for admin so both Client Area and Admin work seamlessly).
 */
router.get('/orders/me', requireAuth, (req, res) => {
  const db = getDb()
  const orderRows =
    req.user.role === 'admin'
      ? db
          .prepare(
            `SELECT o.*, u.name AS customer_name
             FROM orders o
             JOIN users u ON u.id = o.user_id
             ORDER BY o.id DESC`
          )
          .all()
      : db
          .prepare(
            `SELECT o.*, u.name AS customer_name
             FROM orders o
             JOIN users u ON u.id = o.user_id
             WHERE o.user_id = ?
             ORDER BY o.id DESC`
          )
          .all(Number(req.user.id))

  const getItems = db.prepare(`SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC`)
  const orders = orderRows.map((ord) => mapOrderRow(ord, getItems.all(Number(ord.id))))
  return sendSuccess(res, 200, 'Daftar pesanan berhasil dimuat.', orders)
})

/**
 * GET /api/invoices/me
 * Lists invoices belonging to `req.user.id` (or all invoices if `role === 'admin'`).
 */
router.get('/invoices/me', requireAuth, (req, res) => {
  const db = getDb()
  const rows =
    req.user.role === 'admin'
      ? db
          .prepare(
            `SELECT i.*, u.name AS customer_name, u.email AS customer_email
             FROM invoices i
             JOIN orders o ON o.id = i.order_id
             JOIN users u ON u.id = o.user_id
             ORDER BY i.id DESC`
          )
          .all()
      : db
          .prepare(
            `SELECT i.*, u.name AS customer_name, u.email AS customer_email
             FROM invoices i
             JOIN orders o ON o.id = i.order_id
             JOIN users u ON u.id = o.user_id
             WHERE o.user_id = ?
             ORDER BY i.id DESC`
          )
          .all(Number(req.user.id))

  return sendSuccess(res, 200, 'Daftar invoice berhasil dimuat.', rows.map(mapInvoiceRow))
})

/**
 * GET /api/invoices/:invoiceNumber
 * Strict ownership check:
 * - Guest -> 401 (via requireAuth)
 * - Other customer -> 403
 * - Non-existent -> 404
 * - Owner or Admin -> 200
 */
router.get('/invoices/:invoiceNumber', requireAuth, (req, res) => {
  const rawNum = String(req.params.invoiceNumber || '').trim().replace(/^#/, '')
  const db = getDb()

  const row = db
    .prepare(
      `SELECT i.*, o.user_id, u.name AS customer_name, u.email AS customer_email
       FROM invoices i
       JOIN orders o ON o.id = i.order_id
       JOIN users u ON u.id = o.user_id
       WHERE LOWER(i.invoice_number) = LOWER(?)`
    )
    .get(rawNum)

  if (!row) {
    return sendError(res, 404, `Invoice #${rawNum} tidak ditemukan.`)
  }

  if (req.user.role !== 'admin' && Number(row.user_id) !== Number(req.user.id)) {
    return sendError(
      res,
      403,
      'Akses ditolak. Anda tidak memiliki izin untuk mengakses invoice milik pelanggan lain.'
    )
  }

  return sendSuccess(res, 200, 'Detail invoice berhasil dimuat.', mapInvoiceRow(row))
})

export default router
