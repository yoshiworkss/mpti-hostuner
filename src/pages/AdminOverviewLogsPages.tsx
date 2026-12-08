import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AdminAccessGuard } from '../components/admin/AdminAccessGuard'
import { FigmaIcon, type FigmaIconName } from '../components/icons/FigmaIcon'
import { ConfirmModal } from '../components/ui/FeedbackStates'
import { useHostuner } from '../context/useHostuner'
import type { ActivityLog, InvoiceRecord } from '../types/hostuner'

function getLogBadgeClass(badge: string): string {
  const b = badge.toUpperCase()
  if (b === 'PAID' || b === 'CREATE') {
    return 'bg-green-soft text-green-cta border-green-cta/30'
  }
  if (b === 'DELETE' || b === 'LOGOUT') {
    return 'bg-amber-soft text-charcoal border-salmon-border'
  }
  if (b === 'LOGIN' || b === 'REGISTER' || b === 'NEWS' || b === 'ARTICLE' || b === 'TICKET') {
    return 'bg-mint-strip text-teal border-teal/20'
  }
  return 'bg-salmon-tint text-coral border-salmon'
}

function getLogTypeTag(logType: ActivityLog['logType']): { label: string; style: string } {
  if (logType === 'product') {
    return { label: 'LOG PRODUCT', style: 'bg-salmon-tint text-coral border-salmon-border' }
  }
  if (logType === 'user') {
    return { label: 'LOG USER', style: 'bg-mint-strip text-teal border-teal/20' }
  }
  return { label: 'LOG PAYMENT', style: 'bg-green-soft text-charcoal border-green-cta/30' }
}

interface OverviewModuleCard {
  title: string
  description: string
  to: string
  icon: FigmaIconName
  meta: string
}

/**
 * Figma V6 Screen 40 — Admin Dashboard Overview (`/admin`)
 */
export function AdminOverviewPage() {
  const { state, currentUser, resetDemoData, t } = useHostuner()
  const [confirmResetOpen, setConfirmResetOpen] = useState(false)

  const activePaymentCount = state.paymentMethods.filter((pm) => pm.active).length
  const unpaidInvoices = state.invoices.filter((inv) => inv.paymentStatus === 'unpaid')
  const totalContentCount = state.announcements.length + state.kbArticles.length

  const latestProductLog = state.logs.find((l) => l.logType === 'product')
  const latestUserLog = state.logs.find((l) => l.logType === 'user')
  const latestPaymentLog = state.logs.find((l) => l.logType === 'payment')
  const latestSummaryLogs = [latestProductLog, latestUserLog, latestPaymentLog].filter(
    (item): item is ActivityLog => Boolean(item)
  )

  const kpiCards = [
    {
      value: state.products.length,
      label: t('Produk & Paket (CRUD)', 'Products & Plans (CRUD)'),
      sublabel: t(`${state.categories.length} Kategori Store`, `${state.categories.length} Store Categories`),
      tone: 'text-coral',
      to: '/admin/products',
    },
    {
      value: state.users.length,
      label: t('User Terdaftar (CRUD)', 'Registered Users (CRUD)'),
      sublabel: t(
        `${state.users.filter((u) => u.status === 'ACTIVE').length} Akun Aktif`,
        `${state.users.filter((u) => u.status === 'ACTIVE').length} Active Accounts`
      ),
      tone: 'text-teal',
      to: '/admin/users',
    },
    {
      value: totalContentCount,
      label: t('News & Artikel (CRUD)', 'News & Articles (CRUD)'),
      sublabel: `${state.announcements.length} News · ${state.kbArticles.length} KB`,
      tone: 'text-teal',
      to: '/admin/content',
    },
    {
      value: activePaymentCount,
      label: t('Kanal QRIS Aktif', 'Active QRIS Channels'),
      sublabel: t(`${unpaidInvoices.length} Tagihan UNPAID`, `${unpaidInvoices.length} UNPAID Invoices`),
      tone: unpaidInvoices.length > 0 ? 'text-coral' : 'text-green-cta',
      to: '/admin/payments',
    },
  ]

  const modules: OverviewModuleCard[] = [
    {
      title: 'CRUD Product',
      description: t(
        'Tambah, ubah harga, stok, spesifikasi, atau hapus paket Hosting IIX, Paket Sekolah, dan Proxmox VPS.',
        'Add, edit pricing, stock, specifications, or delete Hosting IIX, School Packages, and Proxmox VPS plans.'
      ),
      to: '/admin/products',
      icon: 'spanner',
      meta: t(`${state.products.length} paket terdaftar`, `${state.products.length} registered plans`),
    },
    {
      title: 'CRUD User',
      description: t(
        'Kelola data akun pelanggan, hak akses role (Client / Admin), serta status akun aktif maupun suspend.',
        'Manage customer accounts, role permissions (Client / Admin), and active or suspended account status.'
      ),
      to: '/admin/users',
      icon: 'user-filled',
      meta: t(`${state.users.length} akun terdaftar`, `${state.users.length} registered accounts`),
    },
    {
      title: t('CRUD News & Artikel', 'CRUD News & Articles'),
      description: t(
        'Publikasikan pengumuman resmi Announcements dan artikel panduan teknis Knowledgebase Hosting & VPS.',
        'Publish official Announcements and technical Hosting & VPS Knowledgebase guides.'
      ),
      to: '/admin/content',
      icon: 'announcement',
      meta: t(`${totalContentCount} konten aktif`, `${totalContentCount} active items`),
    },
    {
      title: t('Rekap Transaksi & Pembayaran', 'Transactions & Payments'),
      description: t(
        'Kelola konfigurasi QRIS Statis resmi Hostuner (+ Kode Unik Rp 128) dan konfirmasi tagihan menjadi PAID.',
        'Manage official Hostuner Static QRIS settings (+ Rp 128 Unique Code) and confirm invoices as PAID.'
      ),
      to: '/admin/payments',
      icon: 'credit-card',
      meta: t(`${unpaidInvoices.length} tagihan menunggu`, `${unpaidInvoices.length} pending invoices`),
    },
    {
      title: t('Kelola Tiket', 'Manage Tickets'),
      description: t('Tinjau tiket pelanggan dan perbarui status penanganan.', 'Review customer tickets and update their status.'),
      to: '/admin/tickets',
      icon: 'announcement',
      meta: t(`${state.tickets.filter((ticket) => ticket.status === 'Open').length} tiket terbuka`, `${state.tickets.filter((ticket) => ticket.status === 'Open').length} open tickets`),
    },
  ]

  return (
    <AdminAccessGuard
      breadcrumbs={[{ label: 'Admin Portal', to: '/admin' }, { label: 'Overview' }]}
      backTo="/"
      returnPath="/admin"
    >
      <div className="space-y-6">
        {/* Heading */}
        <header className="space-y-1">
          <h1 className="text-[26px] font-bold tracking-tight text-teal uppercase">
            Admin Dashboard Overview
          </h1>
          <p className="text-[13px] text-teal-muted">
            {t(
              'Pusat kendali operasional Hostuner — kelola katalog produk, akun pelanggan, publikasi konten, dan verifikasi pembayaran QRIS Statis.',
              'Hostuner operational control center — manage product catalog, customer accounts, content publishing, and Static QRIS payment verification.'
            )}
          </p>
        </header>

        {/* 4 KPI Cards (Matches Figma 40) */}
        <section
          aria-label={t('Ringkasan Metrik Admin', 'Admin Metrics Summary')}
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          {kpiCards.map((card) => (
            <Link
              key={card.label}
              to={card.to}
              className="group rounded-[16px] border border-salmon-border bg-white p-5 shadow-soft transition-colors hover:border-coral"
            >
              <p className={`text-[32px] leading-none font-bold ${card.tone}`}>{card.value}</p>
              <p className="mt-2.5 text-[13px] font-bold text-teal group-hover:text-coral">{card.label}</p>
              <p className="mt-1 text-[11px] font-medium text-teal-muted">{card.sublabel}</p>
            </Link>
          ))}
        </section>

        {/* Unpaid Invoice Alert Strip (UC-08 Direct Entry) */}
        {unpaidInvoices.length > 0 && (
          <section className="flex flex-wrap items-center justify-between gap-4 rounded-[16px] border border-salmon bg-salmon-tint px-5 py-4">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-coral text-white">
                <FigmaIcon name="credit-card-white" size={16} />
              </span>
              <div>
                <p className="text-[13px] font-bold text-coral">
                  {t(
                    `${unpaidInvoices.length} Tagihan QRIS Statis Menunggu Konfirmasi Pembayaran`,
                    `${unpaidInvoices.length} Static QRIS Invoices Awaiting Payment Confirmation`
                  )}
                </p>
                <p className="text-[12px] text-charcoal">
                  {t(
                    'Verifikasi mutasi QRIS + Kode Unik Rp 128 lalu tandai tagihan sebagai PAID agar layanan pelanggan langsung aktif.',
                    'Verify QRIS transfer + Rp 128 Unique Code, then mark the invoice as PAID to activate the customer service immediately.'
                  )}
                </p>
              </div>
            </div>
            <Link
              to="/admin/payments"
              className="rounded-full bg-coral px-5 py-2 text-[12px] font-semibold text-white transition-colors hover:bg-coral-hover"
            >
              {t('Verifikasi Tagihan →', 'Verify Invoices →')}
            </Link>
          </section>
        )}

        {/* Ringkasan Aktivitas Terbaru Card (Matches Figma 40) */}
        <section className="rounded-[20px] border border-salmon-border bg-white p-6 shadow-soft">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[17px] font-bold text-teal">
                {t(
                  'Ringkasan Aktivitas Terbaru (Log Product, Log User, Log Payment)',
                  'Latest Activity Summary (Product, User & Payment Logs)'
                )}
              </h2>
              <p className="text-[12px] text-teal-muted">
                {t(
                  'Rekaman otomatis perubahan data terbaru dari seluruh modul sistem.',
                  'Automatic record of the latest data changes across all system modules.'
                )}
              </p>
            </div>
            <Link
              to="/admin/logs"
              className="rounded-full border border-salmon bg-salmon-tint px-4 py-1.5 text-[12px] font-semibold text-coral transition-colors hover:bg-coral hover:text-white"
            >
              {t('Buka Log Activity →', 'Open Activity Logs →')}
            </Link>
          </div>

          <div className="mt-4 space-y-2.5">
            {latestSummaryLogs.map((log) => {
              const tag = getLogTypeTag(log.logType)
              return (
                <div
                  key={log.id}
                  className="flex flex-col gap-2 rounded-[12px] border border-border-soft bg-blush px-4 py-3 md:flex-row md:items-center md:justify-between"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold tracking-wide uppercase ${tag.style}`}
                    >
                      {tag.label}
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${getLogBadgeClass(log.badge)}`}
                    >
                      {log.badge}
                    </span>
                    <p className="text-[13px] font-medium text-charcoal">{log.message}</p>
                  </div>
                  <span className="shrink-0 text-[11px] font-medium text-teal-muted">{log.timestamp}</span>
                </div>
              )
            })}
          </div>
        </section>

        {/* Modul Manajemen Admin 2x2 Grid (Matches Figma 40) */}
        <section className="rounded-[20px] border border-salmon-border bg-white p-6 shadow-soft">
          <h2 className="text-[17px] font-bold text-teal">
            {t('Modul Manajemen Admin (Sesuai Spesifikasi Sistem)', 'Admin Management Modules (Per System Specification)')}
          </h2>
          <p className="mt-1 text-[12px] text-teal-muted">
            {t(
              'Pilih modul di bawah ini untuk mengelola data layanan yang langsung terhubung ke etalase dan area pelanggan.',
              'Select a module below to manage service data directly connected to the storefront and client area.'
            )}
          </p>

          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
            {modules.map((mod) => (
              <article
                key={mod.title}
                className="flex flex-col justify-between rounded-[16px] border border-salmon-border bg-blush p-5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex h-9 w-9 items-center justify-center rounded-[10px] border border-salmon-border bg-white text-coral">
                      <FigmaIcon name={mod.icon} size={18} />
                    </span>
                    <span className="rounded-full bg-white px-3 py-1 text-[11px] font-semibold text-teal-muted">
                      {mod.meta}
                    </span>
                  </div>
                  <h3 className="mt-3 text-[16px] font-bold text-teal">{mod.title}</h3>
                  <p className="mt-1.5 text-[12px] leading-relaxed text-teal-muted">{mod.description}</p>
                </div>
                <div className="mt-4">
                  <Link
                    to={mod.to}
                    className="inline-flex items-center gap-1.5 rounded-full bg-coral px-4 py-2 text-[12px] font-semibold text-white transition-colors hover:bg-coral-hover"
                  >
                    <span>{t('Buka Modul →', 'Open Module →')}</span>
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Session Info & Safe Demo Reset Strip */}
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-[16px] border border-border-soft bg-white px-5 py-4 shadow-soft">
          <div className="text-[12px] text-teal-muted">
            {t('Sesi aktif:', 'Active session:')}{' '}
            <strong className="text-teal">{currentUser?.name}</strong> ({currentUser?.email}) ·{' '}
            {t('Total', 'Total')} <strong className="text-teal">{state.logs.length}</strong>{' '}
            {t('catatan log tersimpan lokal.', 'log entries stored locally.')}
          </div>
          <button
            type="button"
            onClick={() => setConfirmResetOpen(true)}
            className="rounded-full border border-border-soft bg-blush px-4 py-1.5 text-[12px] font-semibold text-teal transition-colors hover:border-coral hover:text-coral"
          >
            {t('Reset Data Awal Demo', 'Reset Demo Seed Data')}
          </button>
        </section>
      </div>

      <ConfirmModal
        open={confirmResetOpen}
        title={t('Reset Data Demo Hostuner?', 'Reset Hostuner Demo Data?')}
        description={t(
          'Seluruh perubahan produk, akun user, berita, artikel KB, dan status tagihan pada browser ini akan dikembalikan ke data awal QRIS Statis. Sesi login Anda juga akan di-reset.',
          'All product, user account, news, KB article, and invoice status changes in this browser will be restored to the initial Static QRIS demo data. Your login session will also be reset.'
        )}
        confirmLabel={t('Ya, Reset Data', 'Yes, Reset Data')}
        cancelLabel={t('Batal', 'Cancel')}
        tone="coral"
        onCancel={() => setConfirmResetOpen(false)}
        onConfirm={() => {
          setConfirmResetOpen(false)
          resetDemoData()
        }}
      />
    </AdminAccessGuard>
  )
}

/**
 * Figma V6 Screen 41 — Log Activity (Product, User & Payment) (`/admin/logs`)
 * Includes live UC-08 quick confirmation for unpaid QRIS invoices.
 */
export function AdminLogsPage() {
  const { state, formatPrice, markInvoicePaid, t } = useHostuner()
  const [searchQuery, setSearchQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState<'all' | 'product' | 'user' | 'payment'>('all')
  const [invoiceToConfirm, setInvoiceToConfirm] = useState<InvoiceRecord | null>(null)

  const q = searchQuery.trim().toLowerCase()
  const matchesQuery = (log: ActivityLog) =>
    !q ||
    log.message.toLowerCase().includes(q) ||
    log.badge.toLowerCase().includes(q) ||
    log.timestamp.toLowerCase().includes(q)

  const productLogs = state.logs.filter((l) => l.logType === 'product' && matchesQuery(l))
  const userLogs = state.logs.filter((l) => l.logType === 'user' && matchesQuery(l))
  const paymentLogs = state.logs.filter((l) => l.logType === 'payment' && matchesQuery(l))

  const filterTabs: Array<{ key: 'all' | 'product' | 'user' | 'payment'; label: string; count: number }> = [
    { key: 'all', label: t('Semua Log', 'All Logs'), count: productLogs.length + userLogs.length + paymentLogs.length },
    { key: 'product', label: t('1. Log Product', '1. Product Logs'), count: productLogs.length },
    { key: 'user', label: t('2. Log User', '2. User Logs'), count: userLogs.length },
    { key: 'payment', label: t('3. Log Payment', '3. Payment Logs'), count: paymentLogs.length },
  ]

  function renderLogGroup(title: string, subtitle: string, items: ActivityLog[]) {
    return (
      <section className="rounded-[20px] border border-salmon-border bg-white p-6 shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[17px] font-bold text-teal">{title}</h2>
            <p className="text-[12px] text-teal-muted">{subtitle}</p>
          </div>
          <span className="rounded-full bg-blush px-3 py-1 text-[11px] font-bold text-teal-muted">
            {t(`${items.length} catatan`, `${items.length} entries`)}
          </span>
        </div>

        <div className="mt-4 space-y-2.5">
          {items.length === 0 ? (
            <p className="rounded-[12px] border border-border-soft bg-blush px-4 py-5 text-center text-[13px] text-teal-muted">
              {t(
                'Tidak ada catatan aktivitas yang sesuai dengan filter pencarian.',
                'No activity log entries match your search filter.'
              )}
            </p>
          ) : (
            items.map((log) => (
              <div
                key={log.id}
                className="flex flex-col gap-2 rounded-[12px] border border-border-soft bg-blush px-4 py-3 md:flex-row md:items-center md:justify-between"
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold tracking-wide uppercase ${getLogBadgeClass(log.badge)}`}
                  >
                    {log.badge}
                  </span>
                  <p className="text-[13px] font-medium text-charcoal">{log.message}</p>
                </div>
                <span className="shrink-0 text-[11px] font-medium text-teal-muted">{log.timestamp}</span>
              </div>
            ))
          )}
        </div>
      </section>
    )
  }

  return (
    <AdminAccessGuard
      breadcrumbs={[{ label: 'Admin Portal', to: '/admin' }, { label: 'Log Activity' }]}
      backTo="/admin"
      returnPath="/admin/logs"
    >
      <div className="space-y-6">
        <header className="space-y-1">
          <h1 className="text-[26px] font-bold tracking-tight text-teal uppercase">
            Log Activity (Product, User &amp; Payment)
          </h1>
          <p className="text-[13px] text-teal-muted">
            {t(
              'Pantau riwayat perubahan katalog layanan, aktivitas autentikasi pelanggan, dan status transaksi QRIS Statis.',
              'Monitor service catalog change history, customer authentication activity, and Static QRIS transaction status.'
            )}
          </p>
        </header>

        {/* Filter & Search Bar */}
        <section className="rounded-[18px] border border-salmon-border bg-white p-5 shadow-soft">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="relative flex-1">
              <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-teal-muted">
                <FigmaIcon name="search" size={15} />
              </span>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t(
                  'Cari nomor invoice, nama produk, email user, atau kata kunci log...',
                  'Search invoice number, product name, user email, or log keyword...'
                )}
                aria-label={t('Cari catatan log aktivitas', 'Search activity log entries')}
                className="w-full rounded-[12px] border border-border-soft bg-input-bg py-2.5 pr-4 pl-10 text-[13px] text-charcoal placeholder:text-teal-muted focus:border-coral focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              {filterTabs.map((tab) => {
                const active = typeFilter === tab.key
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setTypeFilter(tab.key)}
                    className={`rounded-full border px-3.5 py-1.5 text-[12px] font-semibold transition-colors ${
                      active
                        ? 'border-coral bg-coral text-white'
                        : 'border-border-soft bg-blush text-teal hover:border-salmon'
                    }`}
                  >
                    {tab.label} ({tab.count})
                  </button>
                )
              })}
            </div>
          </div>
        </section>

        {/* Live UC-08 Payment Confirmation Strip */}
        {(typeFilter === 'all' || typeFilter === 'payment') && (
          <section className="rounded-[20px] border border-salmon-border bg-white p-6 shadow-soft">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[17px] font-bold text-teal">
                  {t('Konfirmasi Pembayaran QRIS Statis', 'Static QRIS Payment Confirmation')}
                </h2>
                <p className="text-[12px] text-teal-muted">
                  {t(
                    'Verifikasi tagihan pelanggan agar status invoice berubah menjadi PAID dan tercatat pada Log Payment.',
                    'Verify customer invoices so their status updates to PAID and is recorded in Payment Logs.'
                  )}
                </p>
              </div>
              <Link
                to="/admin/payments"
                className="text-[12px] font-semibold text-coral hover:underline"
              >
                {t('Kelola Pengaturan QRIS →', 'Manage QRIS Settings →')}
              </Link>
            </div>

            <div className="mt-4 space-y-2.5">
              {state.invoices.map((inv) => {
                const isPaid = inv.paymentStatus === 'paid'
                return (
                  <div
                    key={inv.id}
                    className="flex flex-col gap-3 rounded-[14px] border border-border-soft bg-blush p-4 md:flex-row md:items-center md:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[14px] font-bold text-teal">#{inv.invoiceNumber}</span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                            isPaid ? 'bg-green-soft text-green-cta' : 'bg-salmon-tint text-coral'
                          }`}
                        >
                          {isPaid ? 'PAID' : 'UNPAID'}
                        </span>
                        <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-teal-muted">
                          {inv.paymentMethodName}
                        </span>
                      </div>
                      <p className="text-[12px] text-charcoal">
                        {inv.customerName} ({inv.customerEmail}) · {t('Nominal:', 'Amount:')}{' '}
                        <strong>{formatPrice(inv.breakdown.totalDueIdr)}</strong>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/checkout/invoice/${inv.invoiceNumber}`}
                        className="rounded-full border border-border-soft bg-white px-3.5 py-1.5 text-[12px] font-semibold text-teal transition-colors hover:border-salmon"
                      >
                        {t('Lihat Invoice', 'View Invoice')}
                      </Link>
                      {!isPaid ? (
                        <button
                          type="button"
                          onClick={() => setInvoiceToConfirm(inv)}
                          className="rounded-full bg-green-cta px-4 py-1.5 text-[12px] font-semibold text-white transition-colors hover:bg-green-cta-hover"
                        >
                          {t('✓ Tandai Lunas (PAID)', '✓ Mark as PAID')}
                        </button>
                      ) : (
                        <span className="rounded-full bg-green-soft px-3.5 py-1.5 text-[12px] font-semibold text-green-cta">
                          {t('Lunas', 'Paid')} · {inv.paidAt ?? t('Terkonfirmasi', 'Confirmed')}
                        </span>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </section>
        )}

        {/* 3 Grouped Log Cards (Matches Figma 41) */}
        {(typeFilter === 'all' || typeFilter === 'product') &&
          renderLogGroup(
            t('1. Log Product', '1. Product Logs'),
            t(
              'Catatan penambahan, pembaruan harga/stok, penghapusan produk, serta publikasi konten.',
              'Records of product additions, price/stock updates, deletions, and content publications.'
            ),
            productLogs
          )}

        {(typeFilter === 'all' || typeFilter === 'user') &&
          renderLogGroup(
            t('2. Log User', '2. User Logs'),
            t(
              'Catatan login, registrasi akun baru, logout, serta perubahan data akun oleh Admin.',
              'Records of logins, new account registrations, logouts, and Admin account updates.'
            ),
            userLogs
          )}

        {(typeFilter === 'all' || typeFilter === 'payment') &&
          renderLogGroup(
            t('3. Log Payment', '3. Payment Logs'),
            t(
              'Catatan penerbitan invoice QRIS Statis, tiket konfirmasi pembayaran, dan pelunasan tagihan.',
              'Records of Static QRIS invoice issuance, payment confirmation tickets, and invoice settlements.'
            ),
            paymentLogs
          )}
      </div>

      <ConfirmModal
        open={Boolean(invoiceToConfirm)}
        title={t(
          `Konfirmasi Pelunasan #${invoiceToConfirm?.invoiceNumber ?? ''}?`,
          `Confirm Payment for #${invoiceToConfirm?.invoiceNumber ?? ''}?`
        )}
        description={
          invoiceToConfirm
            ? t(
                `Pastikan mutasi QRIS Statis dari ${invoiceToConfirm.customerName} sebesar ${formatPrice(invoiceToConfirm.breakdown.totalDueIdr)} (termasuk kode unik Rp 128) telah diterima. Status pesanan pelanggan akan otomatis menjadi ACTIVE.`,
                `Confirm that the Static QRIS transfer from ${invoiceToConfirm.customerName} for ${formatPrice(invoiceToConfirm.breakdown.totalDueIdr)} (including Rp 128 unique code) has been received. The customer order status will automatically become ACTIVE.`
              )
            : ''
        }
        confirmLabel={t('Konfirmasi PAID', 'Confirm PAID')}
        cancelLabel={t('Batal', 'Cancel')}
        tone="green"
        onCancel={() => setInvoiceToConfirm(null)}
        onConfirm={() => {
          if (invoiceToConfirm) {
            void markInvoicePaid(invoiceToConfirm.id)
          }
          setInvoiceToConfirm(null)
        }}
      />
    </AdminAccessGuard>
  )
}
