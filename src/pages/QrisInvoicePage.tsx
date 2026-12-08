import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { PageShell } from '../components/layout/PageShell'
import { RestrictedPageGate } from '../components/support/RestrictedPageGate'
import { BreadcrumbBackBar, ConfirmModal, LoadingSkeleton } from '../components/ui/FeedbackStates'
import { useHostuner } from '../context/useHostuner'
import { hostunerBackendApi, isBackendApiEnabled } from '../services/apiClient'
import { STATIC_QRIS_PAYMENT_METHOD } from '../services/hostunerRevisionStore'
import type { InvoiceRecord } from '../types/hostuner'

/**
 * Revision 3.2 Transparent Invoice Page (`/checkout/invoice/:invoiceNumber`, Figma 19B):
 * - Strictly Static QRIS payment (Q1) with Kode Unik Rp 128 preserved (Q2).
 * - Zero Bank Transfer / BCA / Mandiri / BNI / BRI references or `Salin No. Rek`.
 * - Prioritizes live server invoice (`activeRemote?.invoice ?? localInvoice`) so Admin PAID updates reflect immediately.
 * - Renders a clean loading skeleton while fetching from Backend to prevent a brief "Invoice Tidak Ditemukan" flash.
 * - Protected by authentication & ownership check (only invoice owner or Admin may view).
 */
export function QrisInvoicePage() {
  const { invoiceNumber } = useParams<{ invoiceNumber: string }>()
  const navigate = useNavigate()
  const { state, role, currentUser, t, formatPrice, markInvoicePaid, showToast } = useHostuner()

  const [confirmPayModalOpen, setConfirmPayModalOpen] = useState(false)
  const [remoteState, setRemoteState] = useState<{
    param: string
    status: 'idle' | 'loading' | 'ok' | 'forbidden' | 'not_found'
    invoice: InvoiceRecord | null
  }>({ param: '', status: 'idle', invoice: null })

  const isDev = import.meta.env.DEV
  const qrisImageUrl =
    (import.meta.env.VITE_HOSTUNER_QRIS_IMAGE_URL as string | undefined)?.trim() ||
    '/qris-hostuner-demo.svg'
  const normalizedParam = (invoiceNumber ?? '').replace(/^#/, '').trim().toLowerCase()

  useEffect(() => {
    if (!isBackendApiEnabled() || !normalizedParam || role === 'guest' || !currentUser) return
    let active = true

    async function fetchRemoteInvoice() {
      const res = await hostunerBackendApi.orders.getInvoice(normalizedParam)
      if (!active) return
      if (res.success && res.data) {
        setRemoteState({ param: normalizedParam, status: 'ok', invoice: res.data })
      } else if (res.httpStatus === 403) {
        setRemoteState({ param: normalizedParam, status: 'forbidden', invoice: null })
      } else if (res.httpStatus === 404) {
        setRemoteState({ param: normalizedParam, status: 'not_found', invoice: null })
      } else {
        setRemoteState({ param: normalizedParam, status: 'idle', invoice: null })
      }
    }

    void fetchRemoteInvoice()
    return () => {
      active = false
    }
  }, [normalizedParam, role, currentUser])

  /* Block unauthenticated Guest access to prevent invoice PII exposure */
  if (role === 'guest' || !currentUser) {
    const targetPath = invoiceNumber
      ? `/checkout/invoice/${encodeURIComponent(invoiceNumber)}`
      : '/client'
    return (
      <RestrictedPageGate
        pageName={t('Detail Tagihan & Invoice QRIS', 'QRIS Invoice & Billing Details')}
        returnPath={targetPath}
        description={t(
          'Silakan login terlebih dahulu menggunakan akun pemilik tagihan untuk melihat rincian invoice dan melakukan pembayaran QRIS Statis.',
          'Please sign in with the invoice owner account to view billing details and complete Static QRIS payment.'
        )}
      />
    )
  }

  const localInvoice =
    state.invoices.find((inv) => inv.invoiceNumber.toLowerCase() === normalizedParam) ??
    (normalizedParam === ''
      ? state.invoices.find(
          (inv) => role === 'admin' || inv.customerEmail.toLowerCase() === currentUser.email.toLowerCase()
        )
      : undefined)

  const activeRemote = remoteState.param === normalizedParam ? remoteState : null
  const isRemoteLoading =
    isBackendApiEnabled() &&
    Boolean(normalizedParam) &&
    activeRemote === null &&
    !localInvoice

  // Prefer authoritative server invoice (`activeRemote?.invoice`) over cached localStorage (`localInvoice`)
  const invoice = activeRemote?.invoice ?? localInvoice ?? undefined
  const isForbidden =
    activeRemote?.status === 'forbidden' ||
    Boolean(invoice && role !== 'admin' && invoice.customerEmail.toLowerCase() !== currentUser.email.toLowerCase())

  /* Prevent horizontal privilege escalation across different customer accounts */
  if (isForbidden) {
    return (
      <PageShell>
        <div className="space-y-6">
          <BreadcrumbBackBar
            backTo="/client"
            backLabel={t('← Kembali ke Client Area', '← Back to Client Area')}
            segments={[
              { label: t('Beranda', 'Portal Home'), to: '/' },
              { label: t('Client Area', 'Client Area'), to: '/client' },
              { label: t('Akses Tagihan Ditolak', 'Invoice Access Denied') },
            ]}
          />
          <section className="mx-auto max-w-[620px] rounded-[20px] border border-salmon-border bg-white p-8 text-center shadow-soft">
            <span className="inline-flex rounded-full bg-salmon-tint px-3.5 py-1 text-[11px] font-bold tracking-wide text-coral uppercase">
              {t('403 • Akses Ditolak', '403 • Access Denied')}
            </span>
            <h1 className="mt-3 text-[22px] font-bold text-teal">
              {t('Tagihan Ini Terdaftar pada Akun Lain', 'This Invoice Belongs to Another Account')}
            </h1>
            <p className="mt-2 text-[13px] leading-relaxed text-teal-muted">
              {t(
                'Demi keamanan data pelanggan, Anda hanya dapat melihat invoice yang diterbitkan untuk akun',
                'For customer data security, you can only view invoices issued for'
              )}{' '}
              <strong className="text-teal">{currentUser.email}</strong>.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link
                to="/client"
                className="rounded-full bg-teal px-6 py-2.5 text-[13px] font-semibold text-white hover:opacity-90"
              >
                {t('← Ke Dashboard Pelanggan', '← Go to Client Dashboard')}
              </Link>
              <Link
                to="/cart"
                className="rounded-full border border-border-soft bg-blush px-6 py-2.5 text-[13px] font-semibold text-teal hover:border-salmon"
              >
                {t('Buka Keranjang Belanja', 'Open Shopping Cart')}
              </Link>
            </div>
          </section>
        </div>
      </PageShell>
    )
  }

  if (isRemoteLoading) {
    return (
      <PageShell>
        <div className="space-y-6">
          <BreadcrumbBackBar
            backTo="/cart"
            backLabel={t('← Kembali', '← Back')}
            segments={[
              { label: t('Beranda', 'Portal Home'), to: '/' },
              { label: t('Keranjang Belanja', 'Shopping Cart'), to: '/cart' },
              {
                label: t(
                  `Memuat Invoice #${invoiceNumber ?? ''}`,
                  `Loading Invoice #${invoiceNumber ?? ''}`
                ),
              },
            ]}
          />
          <LoadingSkeleton variant="cards" count={2} />
        </div>
      </PageShell>
    )
  }

  if (!invoice || activeRemote?.status === 'not_found') {
    return (
      <PageShell>
        <div className="space-y-6">
          <BreadcrumbBackBar
            backTo="/cart"
            backLabel={t('← Kembali', '← Back')}
            segments={[
              { label: t('Beranda', 'Portal Home'), to: '/' },
              { label: t('Keranjang Belanja', 'Shopping Cart'), to: '/cart' },
              { label: t('Invoice Tidak Ditemukan', 'Invoice Not Found') },
            ]}
          />
          <section className="rounded-[20px] border border-salmon-border bg-white p-8 text-center shadow-soft">
            <h1 className="text-[22px] font-bold text-teal">
              {t(`Invoice #${invoiceNumber} Tidak Ditemukan`, `Invoice #${invoiceNumber} Not Found`)}
            </h1>
            <p className="mt-2 text-[13px] text-teal-muted">
              {t(
                'Nomor tagihan tidak tersedia di sesi saat ini. Silakan periksa kembali nomor invoice atau kembali ke Shopping Cart.',
                'This invoice number is not available in the current session. Please double-check the invoice number or return to your Shopping Cart.'
              )}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <Link
                to="/client"
                className="rounded-full bg-coral px-6 py-2.5 text-[13px] font-semibold text-white hover:bg-coral-hover"
              >
                {t('Lihat Daftar Tagihan Saya →', 'View My Invoices →')}
              </Link>
              <Link
                to="/cart"
                className="rounded-full border border-border-soft bg-blush px-6 py-2.5 text-[13px] font-semibold text-teal"
              >
                {t('← Kembali ke Keranjang Belanja', '← Back to Shopping Cart')}
              </Link>
            </div>
          </section>
        </div>
      </PageShell>
    )
  }

  const isPaid = invoice.paymentStatus === 'paid'
  const matchedOrder = state.orders.find((o) => o.id === invoice.orderId)
  const itemizedRows: { label: string; amountText: string; isFree?: boolean }[] = (() => {
    if (matchedOrder && matchedOrder.items.length > 1) {
      const rows: { label: string; amountText: string; isFree?: boolean }[] = []
      for (const item of matchedOrder.items) {
        if (item.productId) {
          const cycleText =
            item.billingCycle === 'annually'
              ? t('Siklus 1 Tahun', '1-Year Cycle')
              : t('Siklus Bulanan', 'Monthly Cycle')
          rows.push({
            label: `${item.productName ?? t('Layanan Hosting', 'Hosting Service')} (${cycleText})`,
            amountText: formatPrice(item.subtotalIdr),
          })
          const domainLabel =
            item.domainAction === 'transfer'
              ? t(`Transfer Domain (${item.domainName} — 1 Tahun)`, `Domain Transfer (${item.domainName} — 1 Year)`)
              : item.domainAction === 'existing'
                ? t(`Domain Eksternal (${item.domainName})`, `Existing Domain (${item.domainName})`)
                : t(
                    `Registrasi Domain Resmi (${item.domainName} — 1 Tahun)`,
                    `Official Domain Registration (${item.domainName} — 1 Year)`
                  )
          const isDomFree = Boolean(item.isFreeDomainApplied) || item.domainPriceIdr === 0
          rows.push({
            label: domainLabel,
            amountText: isDomFree ? t('GRATIS (Rp 0)', 'FREE (Rp 0)') : formatPrice(item.domainPriceIdr),
            isFree: isDomFree,
          })
        } else {
          rows.push({
            label: `${item.productName ?? 'Domain'} — ${item.domainName} (1 ${t('Tahun', 'Year')})`,
            amountText: formatPrice(item.subtotalIdr),
          })
        }
      }
      return rows
    }

    if (invoice.itemsSummary.length === 2) {
      const isDomFree = invoice.breakdown.domainPriceIdr === 0
      return [
        { label: invoice.itemsSummary[0], amountText: formatPrice(invoice.breakdown.subtotalIdr) },
        {
          label: invoice.itemsSummary[1],
          amountText: isDomFree
            ? t('GRATIS (Rp 0)', 'FREE (Rp 0)')
            : formatPrice(invoice.breakdown.domainPriceIdr),
          isFree: isDomFree,
        },
      ]
    }

    if (invoice.itemsSummary.length === 1) {
      const rows: { label: string; amountText: string; isFree?: boolean }[] = [
        { label: invoice.itemsSummary[0], amountText: formatPrice(invoice.breakdown.subtotalIdr) },
      ]
      if (invoice.breakdown.domainPriceIdr > 0) {
        rows.push({
          label: t('Biaya Domain (1 Tahun)', 'Domain Fee (1 Year)'),
          amountText: formatPrice(invoice.breakdown.domainPriceIdr),
        })
      }
      return rows
    }

    const rows: { label: string; amountText: string; isFree?: boolean }[] = invoice.itemsSummary.map(
      (line, idx) => ({
        label: line,
        amountText: idx === 0 ? formatPrice(invoice.breakdown.subtotalIdr) : t('Termasuk subtotal', 'Included'),
      })
    )
    if (invoice.breakdown.domainPriceIdr > 0) {
      rows.push({
        label: t('Total Biaya Domain (1 Tahun)', 'Total Domain Fee (1 Year)'),
        amountText: formatPrice(invoice.breakdown.domainPriceIdr),
      })
    }
    return rows
  })()
  const lineStartIdx = itemizedRows.length

  function handleCopyExactAmount() {
    const exactInteger = String(Math.round(invoice!.breakdown.totalDueIdr))
    if (navigator.clipboard && navigator.clipboard.writeText) {
      void navigator.clipboard.writeText(exactInteger)
    }
    showToast(
      t(
        `Nominal tepat ${formatPrice(invoice!.breakdown.totalDueIdr)} disalin!`,
        `Exact amount ${formatPrice(invoice!.breakdown.totalDueIdr)} copied!`
      ),
      'info'
    )
  }

  return (
    <PageShell>
      <div className="space-y-6">
        <BreadcrumbBackBar
          backTo="/cart"
          backLabel={t('← Kembali', '← Back')}
          segments={[
            { label: t('Beranda', 'Portal Home'), to: '/' },
            { label: t('Keranjang Belanja', 'Shopping Cart'), to: '/cart' },
            {
              label: t(
                `Pembayaran & Tagihan Transparan (#${invoice.invoiceNumber})`,
                `Payment & Transparent Invoice (#${invoice.invoiceNumber})`
              ),
            },
          ]}
        />

        {/* Header Title & Status Pill */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-[23px] font-bold tracking-wide text-teal uppercase md:text-[26px]">
            {t('Pembayaran & Rincian Tagihan Transparan', 'Payment Checkout & Transparent Invoice')}
          </h1>
          <span
            className={`rounded-full px-4 py-1.5 text-[11px] font-bold tracking-wide uppercase ${
              isPaid ? 'bg-green-soft text-green-cta' : 'bg-salmon-tint text-coral'
            }`}
          >
            INVOICE #{invoice.invoiceNumber} • {isPaid ? t('LUNAS', 'PAID') : t('BELUM LUNAS', 'UNPAID')}
          </span>
        </header>

        <div className="flex flex-col items-start gap-6 md:flex-row">
          {/* Left Column: Transparent Breakdown + Static QRIS Payment Panel */}
          <div className="w-full min-w-0 flex-1 space-y-5">
            {/* Rincian Tagihan Transparan */}
            <section className="rounded-[20px] border border-salmon-border bg-white p-6 shadow-soft">
              <h2 className="text-[18px] font-bold text-teal">
                {t(
                  `Rincian Tagihan Transparan (Invoice #${invoice.invoiceNumber})`,
                  `Transparent Invoice Breakdown (Invoice #${invoice.invoiceNumber})`
                )}
              </h2>
              <p className="mt-1 text-[12px] text-teal-muted">
                {t('Diterbitkan untuk:', 'Issued to:')} <strong className="text-teal">{invoice.customerName}</strong> (
                {invoice.customerEmail}) • {t('Jatuh Tempo:', 'Due Date:')}{' '}
                <strong className="text-teal">{invoice.dueDate}</strong>
              </p>

              <div className="mt-4 space-y-2.5 text-[13px]">
                {itemizedRows.map((row, idx) => (
                  <div
                    key={`${row.label}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] bg-blush px-4 py-3"
                  >
                    <span className="font-medium text-teal">
                      {idx + 1}. {row.label}
                    </span>
                    <span className={`font-bold ${row.isFree ? 'text-green-cta' : 'text-teal'}`}>
                      {row.amountText}
                    </span>
                  </div>
                ))}

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] bg-blush px-4 py-3">
                  <span className="font-medium text-teal">
                    {lineStartIdx + 1}.{' '}
                    {t(
                      'Biaya Setup Server CloudLinux + Free SSL Certificate',
                      'CloudLinux Server Setup + Free SSL Certificate'
                    )}
                  </span>
                  <span className="font-bold text-green-cta">{t('GRATIS (Rp 0)', 'FREE (Rp 0)')}</span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] bg-blush px-4 py-3">
                  <span className="font-medium text-teal">
                    {lineStartIdx + 2}.{' '}
                    {t(
                      `Pajak PPN (${invoice.breakdown.taxRatePercent}%) / Biaya Admin Tambahan`,
                      `VAT (${invoice.breakdown.taxRatePercent}%) / Additional Admin Fee`
                    )}
                  </span>
                  <span className="font-bold text-teal">{formatPrice(invoice.breakdown.taxAmountIdr)}</span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] bg-blush px-4 py-3">
                  <span className="font-medium text-teal">
                    {lineStartIdx + 3}.{' '}
                    {t('Kode Unik Verifikasi QRIS Statis', 'Static QRIS Unique Verification Code')}
                  </span>
                  <span className="font-bold text-teal">
                    {formatPrice(invoice.breakdown.uniqueVerificationCodeIdr)}
                  </span>
                </div>
              </div>
            </section>

            {/* Static QRIS Payment Panel (No Bank Transfer) */}
            <section className="rounded-[20px] border border-salmon-border bg-white p-6 shadow-soft">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[18px] font-bold text-teal">
                  {t('Pembayaran Resmi via QRIS Statis', 'Official Payment via Static QRIS')}
                </h2>
                <span className="rounded-full bg-mint-strip px-3 py-1 text-[11px] font-bold text-teal">
                  {t('Satu Metode Pembayaran: QRIS', 'Single Payment Method: QRIS')}
                </span>
              </div>

              <div className="mt-4 flex flex-col items-center gap-6 rounded-[16px] border border-salmon-border bg-blush p-5 sm:flex-row sm:items-start">
                {/* Static QRIS Display Frame (uses real asset URL when provided, no forged QR code) */}
                <div className="flex h-[184px] w-[184px] shrink-0 flex-col items-center justify-center rounded-[16px] border-2 border-dashed border-salmon bg-white p-4 text-center">
                  {qrisImageUrl ? (
                    <img
                      src={qrisImageUrl}
                      alt={t(
                        'QRIS Statis Resmi PT Hostuner Webhosting Indonesia',
                        'Official Static QRIS PT Hostuner Webhosting Indonesia'
                      )}
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <div className="space-y-1.5">
                      <span className="inline-block rounded-full bg-salmon-tint px-3 py-0.5 text-[10px] font-bold tracking-wider text-coral uppercase">
                        {t('QRIS Statis', 'Static QRIS')}
                      </span>
                      <p className="text-[12px] font-bold text-teal">PT Hostuner Webhosting</p>
                      <p className="text-[10px] leading-snug text-teal-muted">
                        {t(
                          'Slot gambar QRIS Statis resmi merchant Hostuner',
                          'Official Hostuner merchant Static QRIS image slot'
                        )}
                      </p>
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-3 text-[13px]">
                  <div>
                    <p className="font-bold text-coral">{STATIC_QRIS_PAYMENT_METHOD.name}</p>
                    <p className="mt-0.5 text-[12px] text-charcoal">
                      Merchant: <strong>{STATIC_QRIS_PAYMENT_METHOD.accountHolder}</strong> • NMID:{' '}
                      <strong>{STATIC_QRIS_PAYMENT_METHOD.accountNumber}</strong>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-salmon-border bg-white px-4 py-3">
                    <div>
                      <p className="text-[11px] font-semibold text-teal-muted uppercase">
                        {t(
                          'Ketik Nominal Tepat (Termasuk Kode Unik)',
                          'Enter Exact Amount (Including Unique Code)'
                        )}
                      </p>
                      <p className="text-[20px] font-bold text-coral">
                        {formatPrice(invoice.breakdown.totalDueIdr)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyExactAmount}
                      className="rounded-full border border-salmon bg-salmon-tint px-4 py-1.5 text-[12px] font-semibold text-coral transition-colors hover:bg-coral hover:text-white"
                    >
                      {t('Salin Nominal', 'Copy Amount')}
                    </button>
                  </div>

                  <ol className="list-decimal space-y-1 pl-4 text-[12px] leading-relaxed text-teal">
                    <li>
                      {t(
                        'Buka aplikasi e-Wallet (GoPay, OVO, DANA, ShopeePay) atau Mobile Banking Anda.',
                        'Open your e-Wallet (GoPay, OVO, DANA, ShopeePay) or Mobile Banking app.'
                      )}
                    </li>
                    <li>
                      {t(
                        'Pindai (scan) QRIS Statis resmi Hostuner di samping.',
                        'Scan the official Hostuner Static QRIS code on the left.'
                      )}
                    </li>
                    <li>
                      {t('Masukkan nominal', 'Enter the amount')}{' '}
                      <strong>{t('persis hingga 3 digit terakhir', 'exact to the last 3 digits')}</strong>{' '}
                      {t('(termasuk kode unik', '(including the unique code')} <strong>Rp 128</strong>
                      {t(
                        ') agar tim kami dapat memverifikasi pembayaran dengan cepat.',
                        ') so our team can verify your payment quickly.'
                      )}
                    </li>
                  </ol>
                </div>
              </div>
            </section>
          </div>

          {/* Right Column: Coral-Header Total Pembayaran Card */}
          <aside className="w-full shrink-0 md:sticky md:top-6 md:w-[300px] lg:w-[330px]">
            <div className="overflow-hidden rounded-[20px] border border-salmon-border bg-white shadow-soft">
              <div className="bg-coral px-6 py-4">
                <h2 className="text-[17px] font-bold text-white">
                  {t('Total Pembayaran', 'Payment Total')}
                </h2>
              </div>

              <div className="space-y-3 p-6 text-[13px]">
                <div className="flex items-center justify-between text-charcoal">
                  <span>{t('Subtotal Layanan:', 'Service Subtotal:')}</span>
                  <span className="font-semibold">{formatPrice(invoice.breakdown.subtotalIdr)}</span>
                </div>
                <div className="flex items-center justify-between text-charcoal">
                  <span>{t('Biaya Setup & Domain:', 'Setup & Domain Fee:')}</span>
                  <span
                    className={`font-semibold ${invoice.breakdown.domainPriceIdr === 0 ? 'text-green-cta' : 'text-teal'}`}
                  >
                    {invoice.breakdown.domainPriceIdr === 0
                      ? t('GRATIS', 'FREE')
                      : formatPrice(invoice.breakdown.domainPriceIdr)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-charcoal">
                  <span>
                    {t(
                      `Pajak PPN (${invoice.breakdown.taxRatePercent}%):`,
                      `VAT (${invoice.breakdown.taxRatePercent}%):`
                    )}
                  </span>
                  <span className="font-semibold">{formatPrice(invoice.breakdown.taxAmountIdr)}</span>
                </div>
                <div className="flex items-center justify-between text-charcoal">
                  <span>{t('Kode Unik QRIS:', 'QRIS Unique Code:')}</span>
                  <span className="font-semibold">
                    {formatPrice(invoice.breakdown.uniqueVerificationCodeIdr)}
                  </span>
                </div>

                <div className="my-2 h-px bg-border-soft" />

                <div>
                  <p className="text-[16px] font-bold text-teal">
                    {t('Total Tagihan Anda:', 'Your Total Due:')}
                  </p>
                  <p className="mt-1 text-[24px] font-bold text-teal">
                    {formatPrice(invoice.breakdown.totalDueIdr)}
                  </p>
                </div>

                {isPaid ? (
                  <div className="space-y-2.5 pt-1">
                    <div className="rounded-[12px] border border-green-cta bg-green-soft px-4 py-3 text-[12px] font-semibold text-green-cta">
                      {t('✓ Tagihan LUNAS', '✓ Invoice PAID')}{' '}
                      {invoice.paidAt ? `(${invoice.paidAt})` : ''}.{' '}
                      {t('Layanan Anda telah aktif.', 'Your service is now active.')}
                    </div>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex w-full items-center justify-center rounded-full border border-teal bg-white px-5 py-2.5 text-[13px] font-semibold text-teal transition-colors hover:bg-mint-strip"
                    >
                      {t('Cetak Bukti Tagihan', 'Print Invoice Receipt')}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmPayModalOpen(true)}
                    className="mt-1 inline-flex w-full items-center justify-center gap-2 rounded-full bg-green-cta px-6 py-3 text-[13px] font-semibold text-white transition-colors hover:bg-green-cta-hover"
                  >
                    <span>{t('✓ Konfirmasi Pembayaran →', '✓ Confirm Payment →')}</span>
                  </button>
                )}

                <Link
                  to="/client"
                  className="inline-flex w-full items-center justify-center rounded-full bg-teal px-6 py-2.5 text-[13px] font-semibold text-white transition-opacity hover:opacity-90"
                >
                  {t('Ke Dashboard Pelanggan →', 'Go to Client Dashboard →')}
                </Link>

                <Link
                  to="/cart"
                  className="inline-flex w-full items-center justify-center rounded-full border border-salmon bg-white px-6 py-2.5 text-[13px] font-semibold text-coral transition-colors hover:bg-salmon-tint"
                >
                  {t('← Kembali ke Keranjang Belanja', '← Back to Shopping Cart')}
                </Link>
              </div>
            </div>
          </aside>
        </div>
      </div>

      {/* Confirm Payment Modal */}
      <ConfirmModal
        open={confirmPayModalOpen}
        title={t(
          `Konfirmasi Pembayaran QRIS #${invoice.invoiceNumber}`,
          `Confirm QRIS Payment #${invoice.invoiceNumber}`
        )}
        description={t(
          `Pastikan Anda telah memindai QRIS Statis resmi Hostuner dengan nominal tepat sebesar ${formatPrice(invoice.breakdown.totalDueIdr)} (termasuk kode unik Rp 128).`,
          `Please make sure you have scanned the official Hostuner Static QRIS for the exact amount of ${formatPrice(invoice.breakdown.totalDueIdr)} (including the Rp 128 unique code).`
        )}
        confirmLabel={
          isDev
            ? t('Verifikasi Lunas (Mode Dev)', 'Mark as Paid (Dev Mode)')
            : t('Buka Tiket Konfirmasi Pembayaran →', 'Open Payment Confirmation Ticket →')
        }
        cancelLabel={t('Tutup', 'Close')}
        tone="green"
        onConfirm={() => {
          setConfirmPayModalOpen(false)
          if (isDev) {
            void markInvoicePaid(invoice.id).then((res) => {
              if (res.success && res.data) {
                setRemoteState({ param: normalizedParam, status: 'ok', invoice: res.data })
              }
            })
          } else {
            navigate(`/tickets/open?invoice=${encodeURIComponent(invoice.invoiceNumber)}`)
          }
        }}
        onCancel={() => setConfirmPayModalOpen(false)}
      >
        {isDev && (
          <div className="rounded-[12px] border border-border-soft bg-blush p-3.5 text-[12px] text-charcoal">
            <p>
              {t(
                'Atau kirim bukti scan QRIS melalui tiket:',
                'Or submit your QRIS receipt via a support ticket:'
              )}{' '}
              <button
                type="button"
                onClick={() => {
                  setConfirmPayModalOpen(false)
                  navigate(`/tickets/open?invoice=${encodeURIComponent(invoice.invoiceNumber)}`)
                }}
                className="font-bold text-coral hover:underline"
              >
                {t('Buka Tiket Konfirmasi Pembayaran →', 'Open Payment Confirmation Ticket →')}
              </button>
            </p>
          </div>
        )}
      </ConfirmModal>
    </PageShell>
  )
}
