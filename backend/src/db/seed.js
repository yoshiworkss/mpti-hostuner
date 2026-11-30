import path from 'node:path'
import { fileURLToPath } from 'node:url'
import bcrypt from 'bcryptjs'
import { getDb } from '../config/db.js'
import { runMigrations } from './migrate.js'
import {
  DEFAULT_DEMO_PASSWORD,
  SEED_AFFILIATE_REFERRALS,
  SEED_ANNOUNCEMENTS,
  SEED_CATEGORIES,
  SEED_DOWNLOADS,
  SEED_INVOICES,
  SEED_KB_ARTICLES,
  SEED_LOGS,
  SEED_NETWORK_NODES,
  SEED_ORDERS,
  SEED_PAYMENT_CHANNELS,
  SEED_PRODUCTS,
  SEED_TICKETS,
  SEED_USERS,
} from './seedData.js'

const __filename = fileURLToPath(import.meta.url)

/**
 * Idempotent Database Seeder for Hostuner-25.
 * When `reset = true`, wipes existing records first to restore a clean baseline.
 */
export function runSeed({ reset = false, db = getDb() } = {}) {
  runMigrations(db)
  const passwordHash = bcrypt.hashSync(DEFAULT_DEMO_PASSWORD, 10)

  const seedTx = db.transaction(() => {
    if (reset) {
      db.exec(`
        DELETE FROM affiliate_commissions;
        DELETE FROM affiliate_referrals;
        DELETE FROM payment_channels;
        DELETE FROM network_nodes;
        DELETE FROM downloads;
        DELETE FROM contact_messages;
        DELETE FROM kb_articles;
        DELETE FROM announcements;
        DELETE FROM activity_logs;
        DELETE FROM tickets;
        DELETE FROM invoices;
        DELETE FROM order_items;
        DELETE FROM orders;
        DELETE FROM products;
        DELETE FROM categories;
        DELETE FROM users;
      `)
    }

    // 1. Seed Users (idempotent via INSERT OR IGNORE + UPDATE profile; pre-verified for demo/admin accounts)
    const upsertUser = db.prepare(`
      INSERT INTO users (id, name, email, password, role, phone, company, address, city, postcode, country, status, email_verified, email_verified_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      ON CONFLICT(email) DO UPDATE SET
        name = excluded.name,
        role = excluded.role,
        phone = excluded.phone,
        company = excluded.company,
        address = excluded.address,
        city = excluded.city,
        postcode = excluded.postcode,
        country = excluded.country,
        status = excluded.status,
        email_verified = 1,
        email_verified_at = COALESCE(users.email_verified_at, excluded.email_verified_at)
    `)
    for (const u of SEED_USERS) {
      upsertUser.run(
        u.id,
        u.name,
        u.email,
        passwordHash,
        u.role,
        u.phone,
        u.company ?? null,
        u.address ?? null,
        u.city ?? null,
        u.postcode ?? null,
        u.country ?? 'Indonesia',
        u.status,
        u.createdAt,
        u.createdAt
      )
    }

    // 2. Seed 9 Store Categories
    const upsertCategory = db.prepare(`
      INSERT INTO categories (id, gid, name, slug, description)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(slug) DO UPDATE SET
        gid = excluded.gid,
        name = excluded.name,
        description = excluded.description
    `)
    for (const c of SEED_CATEGORIES) {
      upsertCategory.run(c.id, c.gid, c.name, c.slug, c.description)
    }

    // 3. Seed 15 Real Hostuner Products
    const upsertProduct = db.prepare(`
      INSERT INTO products (
        id, category_id, name, slug, price_monthly, price_annual,
        display_cycle, disk_space, bandwidth, specs, is_free_domain, stock_label, is_featured
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(slug) DO UPDATE SET
        category_id = excluded.category_id,
        name = excluded.name,
        price_monthly = excluded.price_monthly,
        price_annual = excluded.price_annual,
        display_cycle = excluded.display_cycle,
        disk_space = excluded.disk_space,
        bandwidth = excluded.bandwidth,
        specs = excluded.specs,
        is_free_domain = excluded.is_free_domain,
        stock_label = excluded.stock_label,
        is_featured = excluded.is_featured
    `)
    for (const p of SEED_PRODUCTS) {
      upsertProduct.run(
        p.id,
        p.categoryId,
        p.name,
        p.slug,
        p.priceMonthly,
        p.priceAnnual,
        p.displayCycle,
        p.diskSpace,
        p.bandwidth,
        JSON.stringify(p.specs),
        p.isFreeDomain ? 1 : 0,
        p.stockLabel ?? null,
        p.isFeatured ? 1 : 0
      )
    }

    // 4. Seed Initial Order #101 & Order Items
    const insertOrder = db.prepare(`
      INSERT OR IGNORE INTO orders (id, user_id, order_number, total_amount, order_status, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `)
    const checkOrderItems = db.prepare(`SELECT COUNT(*) AS cnt FROM order_items WHERE order_id = ?`)
    const insertOrderItem = db.prepare(`
      INSERT INTO order_items (
        item_uid, order_id, product_id, item_type, product_name,
        domain_name, domain_action, domain_price, billing_cycle,
        unit_price, subtotal, is_free_domain_applied
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)

    for (const ord of SEED_ORDERS) {
      insertOrder.run(
        ord.id,
        ord.userId,
        ord.orderNumber,
        ord.totalAmountIdr,
        ord.orderStatus,
        ord.createdAt
      )
      const { cnt } = checkOrderItems.get(ord.id)
      if (Number(cnt) === 0) {
        for (const item of ord.items) {
          insertOrderItem.run(
            item.id,
            ord.id,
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
      }
    }

    // 5. Seed Invoice #INV-2026-0892 (QRIS Statis + PPN 11% + Kode Unik Rp 128 = Rp 399.728)
    const upsertInvoice = db.prepare(`
      INSERT INTO invoices (
        id, order_id, invoice_number, payment_method, payment_method_name,
        payment_status, subtotal_idr, annual_discount_saved_idr, domain_price_idr,
        setup_fee_idr, tax_rate_percent, tax_amount_idr, unique_code_idr,
        total_due_idr, items_summary, due_date, paid_at, created_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(invoice_number) DO NOTHING
    `)
    for (const inv of SEED_INVOICES) {
      upsertInvoice.run(
        inv.id,
        inv.orderId,
        inv.invoiceNumber,
        inv.paymentMethodId,
        inv.paymentMethodName,
        inv.paymentStatus,
        inv.breakdown.subtotalIdr,
        inv.breakdown.annualDiscountSavedIdr,
        inv.breakdown.domainPriceIdr,
        inv.breakdown.setupFeeIdr,
        inv.breakdown.taxRatePercent,
        inv.breakdown.taxAmountIdr,
        inv.breakdown.uniqueVerificationCodeIdr,
        inv.breakdown.totalDueIdr,
        JSON.stringify(inv.itemsSummary),
        inv.dueDate,
        inv.paidAt,
        inv.createdAt
      )
    }

    // 6. Seed Support Tickets
    const upsertTicket = db.prepare(`
      INSERT INTO tickets (
        ticket_uid, ticket_number, user_id, user_email, department,
        subject, message, invoice_number, status, created_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(ticket_number) DO NOTHING
    `)
    for (const t of SEED_TICKETS) {
      upsertTicket.run(
        t.id,
        t.ticketNumber,
        t.userId,
        t.userEmail,
        t.department,
        t.subject,
        t.message,
        t.invoiceNumber ?? null,
        t.status,
        t.createdAt
      )
    }

    // 7. Seed Announcements, KB Articles & Activity Logs
    const upsertAnn = db.prepare(`
      INSERT INTO announcements (ann_uid, date_label, month_group, title, body)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(ann_uid) DO NOTHING
    `)
    for (const a of SEED_ANNOUNCEMENTS) {
      upsertAnn.run(a.id, a.dateLabel, a.monthGroup, a.title, a.body)
    }

    const upsertKb = db.prepare(`
      INSERT INTO kb_articles (kb_uid, slug, category_slug, category_label, title, snippet, content, views, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(slug) DO NOTHING
    `)
    for (const kb of SEED_KB_ARTICLES) {
      upsertKb.run(
        kb.id,
        kb.slug,
        kb.categorySlug,
        kb.categoryLabel,
        kb.title,
        kb.snippet,
        kb.content,
        kb.views,
        kb.updatedAt
      )
    }

    const upsertLog = db.prepare(`
      INSERT INTO activity_logs (log_uid, log_type, timestamp, badge, message)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(log_uid) DO NOTHING
    `)
    for (const l of SEED_LOGS) {
      upsertLog.run(l.id, l.logType, l.timestamp, l.badge, l.message)
    }

    // 8. Seed Downloads (E-12)
    const upsertDownload = db.prepare(`
      INSERT INTO downloads (dl_uid, category_slug, file_name, description, file_size, file_path, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(dl_uid) DO UPDATE SET
        category_slug = excluded.category_slug,
        file_name = excluded.file_name,
        description = excluded.description,
        file_size = excluded.file_size,
        file_path = excluded.file_path,
        updated_at = excluded.updated_at
    `)
    for (const d of SEED_DOWNLOADS) {
      upsertDownload.run(d.id, d.categorySlug, d.fileName, d.description, d.fileSize, d.filePath, d.updatedAt)
    }

    // 9. Seed Network Nodes (E-13)
    const upsertNode = db.prepare(`
      INSERT INTO network_nodes (node_uid, node_name, http_status, ftp_status, pop3_status, uptime, load_note)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(node_uid) DO UPDATE SET
        node_name = excluded.node_name,
        http_status = excluded.http_status,
        ftp_status = excluded.ftp_status,
        pop3_status = excluded.pop3_status,
        uptime = excluded.uptime,
        load_note = excluded.load_note
    `)
    for (const n of SEED_NETWORK_NODES) {
      upsertNode.run(n.id, n.nodeName, n.httpStatus, n.ftpStatus, n.pop3Status, n.uptime, n.loadNote)
    }

    // 10. Seed Payment Channels (E-14 — 100% QRIS Statis)
    const upsertChannel = db.prepare(`
      INSERT INTO payment_channels (
        channel_uid, name, account_number, account_holder, verification_type, active, is_primary
      )
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(channel_uid) DO UPDATE SET
        name = excluded.name,
        account_number = excluded.account_number,
        account_holder = excluded.account_holder,
        verification_type = excluded.verification_type,
        active = excluded.active,
        is_primary = excluded.is_primary
    `)
    for (const ch of SEED_PAYMENT_CHANNELS) {
      upsertChannel.run(
        ch.id,
        ch.name,
        ch.accountNumber,
        ch.accountHolder,
        ch.verificationType,
        ch.active ? 1 : 0,
        ch.isPrimary ? 1 : 0
      )
    }

    // 11. Seed Affiliate Referrals & Commissions (E-15 & E-16)
    const upsertAffiliate = db.prepare(`
      INSERT OR IGNORE INTO affiliate_referrals (
        user_id, referral_code, clicks, signups, available_balance_idr, withdrawal_status
      )
      VALUES (?, ?, ?, ?, ?, ?)
    `)
    const findAffiliateByUser = db.prepare(`SELECT id FROM affiliate_referrals WHERE user_id = ?`)
    const countCommissions = db.prepare(`SELECT COUNT(*) AS cnt FROM affiliate_commissions WHERE referral_id = ?`)
    const insertCommission = db.prepare(`
      INSERT INTO affiliate_commissions (
        referral_id, date_label, product_label, order_amount_idr, commission_amount_idr, status
      )
      VALUES (?, ?, ?, ?, ?, ?)
    `)
    for (const aff of SEED_AFFILIATE_REFERRALS) {
      upsertAffiliate.run(
        aff.userId,
        aff.referralCode,
        aff.clicks,
        aff.signups,
        aff.availableBalanceIdr,
        aff.withdrawalStatus
      )
      const refRow = findAffiliateByUser.get(aff.userId)
      if (refRow) {
        const { cnt } = countCommissions.get(Number(refRow.id))
        if (Number(cnt) === 0) {
          for (const comm of aff.commissions) {
            insertCommission.run(
              Number(refRow.id),
              comm.dateLabel,
              comm.productLabel,
              comm.orderAmountIdr,
              comm.commissionAmountIdr,
              comm.status
            )
          }
        }
      }
    }
  })

  seedTx()
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const reset = process.argv.includes('--reset')
  runSeed({ reset })
  console.log(
    `[db:seed] Database seeded successfully (${reset ? 'hard reset' : 'idempotent'}). Demo password: "${DEFAULT_DEMO_PASSWORD}"`
  )
}
