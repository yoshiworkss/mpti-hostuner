import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { PageShell } from '../components/layout/PageShell'
import { BreadcrumbBackBar, FieldError } from '../components/ui/FeedbackStates'
import { useHostuner } from '../context/useHostuner'
import { useRevisionCart } from '../context/useRevisionCart'
import { calculateBillingBreakdown, getAnnualSavingPercent } from '../services/hostunerApi'
import { STATIC_QRIS_PAYMENT_METHOD } from '../services/hostunerRevisionStore'
import { validatePhoneNumber } from '../utils/validation'

const VALID_PROMO_CODES: Record<string, { id: string; en: string }> = {
  HOSTUNER15: {
    id: 'Kode promo HOSTUNER15 valid — diskon tahunan 15% aktif pada siklus Annually.',
    en: 'Promo code HOSTUNER15 is valid — 15% annual discount active on the Annually cycle.',
  },
  SEKOLAH: {
    id: 'Kode promo SEKOLAH valid — gratis domain resmi .sch.id berlaku pada Paket Web Sekolah.',
    en: 'Promo code SEKOLAH is valid — free official .sch.id domain applies to School Web Package.',
  },
  WELCOME10: {
    id: 'Kode promo WELCOME10 terverifikasi — bonus Free Setup CloudLinux & AutoSSL aktif.',
    en: 'Promo code WELCOME10 verified — Free CloudLinux Setup & AutoSSL bonus active.',
  },
}

/**
 * Revision 3.1 Review & Checkout Page (`/checkout`, Figma Screen 19):
 * - Displays ONLY the newly configured item (`draft`) or the selected subset from Shopping Cart (`cart`).
 * - Payment method is strictly Static QRIS (Q1) + Kode Unik Rp 128 (Q2).
 * - Places `+ Add to Cart` directly beneath `Checkout →` when reviewing a fresh draft item (Kaishan feedback #3).
 */
export function ReviewCheckoutPage() {
  const navigate = useNavigate()
  const {
    state,
    role,
    currentUser,
    language,
    t,
    includePpn11,
    setIncludePpn11,
    formatPrice,
    updateCartItemCycle,
    updateProfile,
    showToast,
  } = useHostuner()
  const { reviewItems, reviewSource, moveReviewDraftToCart, createOrderForReviewItems } = useRevisionCart()

  const [promoInput, setPromoInput] = useState('')
  const [promoError, setPromoError] = useState<string | undefined>(undefined)
  const [promoSuccess, setPromoSuccess] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  // RF-09.1 & RF-09.2: Single-Step Checkout Customer Personal & Billing Information Form
  const [buyerName, setBuyerName] = useState(currentUser?.name ?? '')
  const buyerEmail = currentUser?.email ?? ''
  const [buyerPhone, setBuyerPhone] = useState(currentUser?.phone ?? '')
  const [buyerAddress, setBuyerAddress] = useState(
    currentUser?.address ||
      [currentUser?.city, currentUser?.country].filter(Boolean).join(', ') ||
      ''
  )
  const [buyerErrors, setBuyerErrors] = useState<Record<string, string>>({})
  const hydratedUserIdRef = useRef<number | null>(currentUser?.id ?? null)

  // Synchronize initial profile auto-fill if currentUser hydrates asynchronously after mount
  useEffect(() => {
    if (!currentUser) {
      hydratedUserIdRef.current = null
      return
    }
    if (hydratedUserIdRef.current !== currentUser.id) {
      hydratedUserIdRef.current = currentUser.id
      setBuyerName(currentUser.name ?? '')
      setBuyerPhone(currentUser.phone ?? '')
      setBuyerAddress(
        currentUser.address ||
          [currentUser.city, currentUser.country].filter(Boolean).join(', ') ||
          ''
      )
    }
  }, [currentUser])

  const isDev = import.meta.env.DEV

  /* Guest Login Gate (Q3) */
  if (role === 'guest') {
    return (
      <PageShell>
        <div className="space-y-6">
          <BreadcrumbBackBar
            backTo="/store/hosting-iix"
            backLabel={t('← Kembali ke Layanan', '← Back to Store')}
            segments={[
              { label: t('Beranda', 'Home'), to: '/' },
              { label: t('Tinjau & Checkout', 'Review & Checkout') },
            ]}
          />

          <section className="mx-auto max-w-[640px] rounded-[20px] border border-salmon-border bg-white px-6 py-10 text-center shadow-soft">
            <span className="inline-flex rounded-full bg-salmon-tint px-4 py-1 text-[11px] font-bold tracking-wide text-coral uppercase">
              {t('Login Diperlukan', 'Login Required')}
            </span>
            <h1 className="mt-4 text-[22px] font-bold text-teal">
              {t('Masuk untuk Melanjutkan Review & Checkout', 'Sign In to Continue Review & Checkout')}
            </h1>
            <p className="mt-2 text-[13px] leading-relaxed text-teal-muted">
              {t(
                'Paket yang Anda pilih sudah tersimpan sementara. Silakan login terlebih dahulu untuk menambahkan ke Shopping Cart atau menerbitkan Invoice QRIS.',
                'Your selected plan has been saved temporarily. Please sign in first to add it to your Shopping Cart or generate a QRIS Invoice.'
              )}
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Link
                to="/login?redirect=/checkout"
                className="rounded-full bg-teal px-7 py-2.5 text-[14px] font-semibold text-white transition-opacity hover:opacity-90"
              >
                {t('Login Sekarang →', 'Login Now →')}
              </Link>
              <Link
                to="/register?redirect=/checkout"
                className="rounded-full border border-coral bg-white px-6 py-2.5 text-[13px] font-semibold text-coral hover:bg-salmon-tint"
              >
                {t('Daftar Akun Baru', 'Register New Account')}
              </Link>
            </div>
          </section>
        </div>
      </PageShell>
    )
  }

  /* Empty Review State */
  if (reviewItems.length === 0) {
    return (
      <PageShell>
        <div className="space-y-6">
          <BreadcrumbBackBar
            backTo="/cart"
            backLabel={t('← Ke Keranjang Belanja', '← To Shopping Cart')}
            segments={[
              { label: t('Beranda', 'Home'), to: '/' },
              { label: t('Keranjang Belanja', 'Shopping Cart'), to: '/cart' },
              { label: t('Tinjau & Checkout', 'Review & Checkout') },
            ]}
          />

          <section className="mx-auto max-w-[640px] rounded-[20px] border border-salmon-border bg-white px-6 py-10 text-center shadow-soft">
            <h1 className="text-[22px] font-bold text-teal">
              {t('Belum Ada Layanan yang Dipilih untuk Checkout', 'No Services Selected for Checkout Yet')}
            </h1>
            <p className="mt-2 text-[13px] leading-relaxed text-teal-muted">
              {t(
                'Pilih paket dari Store atau centang layanan di halaman Shopping Cart Anda terlebih dahulu.',
                'Choose a plan from the Store or select services in your Shopping Cart first.'
              )}
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Link
                to="/cart"
                className="rounded-full bg-teal px-6 py-2.5 text-[13px] font-semibold text-white hover:opacity-90"
              >
                {t('Buka Keranjang Belanja →', 'Open Shopping Cart →')}
              </Link>
              <Link
                to="/store/hosting-iix"
                className="rounded-full bg-coral px-6 py-2.5 text-[13px] font-semibold text-white hover:bg-coral-hover"
              >
                {t('Jelajahi Layanan Store', 'Explore Store Services')}
              </Link>
            </div>
          </section>
        </div>
      </PageShell>
    )
  }

  const breakdown = calculateBillingBreakdown(reviewItems, includePpn11, 128, state.products)
  const hasFreeDomain = reviewItems.some((item) => item.isFreeDomainApplied)

  function handleValidatePromo(e: React.FormEvent) {
    e.preventDefault()
    const normalized = promoInput.trim().toUpperCase()
    if (!normalized) {
      setPromoSuccess(null)
      setPromoError(
        t(
          'Masukkan kode promo terlebih dahulu (contoh: HOSTUNER15 atau SEKOLAH).',
          'Please enter a promo code first (e.g. HOSTUNER15 or SEKOLAH).'
        )
      )
      return
    }
    const matched = VALID_PROMO_CODES[normalized]
    if (!matched) {
      setPromoSuccess(null)
      setPromoError(
        t(
          `Kode promo "${normalized}" tidak ditemukan. Coba HOSTUNER15, SEKOLAH, atau WELCOME10.`,
          `Promo code "${normalized}" was not found. Try HOSTUNER15, SEKOLAH, or WELCOME10.`
        )
      )
      return
    }
    setPromoError(undefined)
    setPromoSuccess(t(matched.id, matched.en))
    showToast(t(`Promo ${normalized} berhasil diverifikasi!`, `Promo ${normalized} verified successfully!`))
  }

  async function handleCheckoutNow() {
    if (isSubmitting) return

    // RF-09.2: Validate personal & billing contact fields before submitting order
    const nextBuyerErrors: Record<string, string> = {}
    if (buyerName.trim().length < 2) {
      nextBuyerErrors.name = t(
        'Nama lengkap pemesan wajib diisi minimal 2 karakter.',
        'Customer full name is required (minimum 2 characters).'
      )
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyerEmail.trim())) {
      nextBuyerErrors.email = t('Alamat email pemesan tidak valid.', 'Customer email address is invalid.')
    }
    const phoneErr = validatePhoneNumber(buyerPhone, language)
    if (phoneErr) {
      nextBuyerErrors.phone = phoneErr
    }
    if (buyerAddress.trim().length < 5) {
      nextBuyerErrors.address = t(
        'Alamat lengkap pemesan wajib diisi minimal 5 karakter.',
        'Complete billing address is required (minimum 5 characters).'
      )
    }
    if (Object.keys(nextBuyerErrors).length > 0) {
      setBuyerErrors(nextBuyerErrors)
      showToast(
        t(
          'Mohon lengkapi data diri pemesan terlebih dahulu.',
          'Please complete your personal & billing information first.'
        ),
        'error'
      )
      return
    }
    setBuyerErrors({})

    setIsSubmitting(true)
    try {
      // Sync updated contact/address to user profile if changed
      if (
        currentUser &&
        (buyerName.trim() !== currentUser.name ||
          buyerPhone.trim() !== currentUser.phone ||
          buyerAddress.trim() !== (currentUser.address ?? ''))
      ) {
        await updateProfile({
          name: buyerName.trim(),
          phone: buyerPhone.trim(),
          address: buyerAddress.trim(),
        })
      }

      const res = await createOrderForReviewItems()
      if (!res.success || !res.data) {
        showToast(res.message, 'error')
        return
      }
      navigate(`/checkout/invoice/${encodeURIComponent(res.data.invoiceNumber)}`)
    } finally {
      setIsSubmitting(false)
    }
  }

  function handleAddToCartInstead() {
    moveReviewDraftToCart()
    navigate('/cart')
  }

  return (
    <PageShell>
      <div className="space-y-6">
        <BreadcrumbBackBar
          backTo={reviewSource === 'cart' ? '/cart' : '/store/hosting-iix'}
          backLabel={
            reviewSource === 'cart'
              ? t('← Kembali ke Keranjang Belanja', '← Back to Shopping Cart')
              : t('← Kembali ke Layanan', '← Back to Store')
          }
          segments={[
            { label: t('Beranda', 'Home'), to: '/' },
            ...(reviewSource === 'cart'
              ? [{ label: t('Keranjang Belanja', 'Shopping Cart'), to: '/cart' }]
              : []),
            { label: t('Tinjau & Checkout', 'Review & Checkout') },
          ]}
        />

        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-[26px] font-bold tracking-wide text-teal uppercase md:text-[28px]">
              {t('Tinjau & Checkout', 'Review & Checkout')}
            </h1>
            <p className="mt-0.5 text-[13px] text-teal-muted">
              {reviewSource === 'draft'
                ? t(
                    'Periksa detail pesanan baru Anda. Anda dapat langsung Checkout atau menyimpannya terlebih dahulu ke Keranjang Belanja.',
                    'Review your new order details. You can proceed straight to Checkout or save it to your Shopping Cart first.'
                  )
                : t(
                    'Menampilkan item yang Anda pilih dari Keranjang Belanja. Item lain di keranjang tidak ikut terbayar.',
                    'Showing only the items you selected from your Shopping Cart. Other cart items will not be charged.'
                  )}
            </p>
          </div>
          <span className="rounded-full bg-salmon-tint px-4 py-1.5 text-[12px] font-bold text-coral">
            {t(`${reviewItems.length} Item Siap Dibayar`, `${reviewItems.length} Item(s) Ready to Pay`)}
          </span>
        </header>

        <div className="flex flex-col items-start gap-6 md:flex-row">
          {/* Left Column: Reviewed Items + Promo & Static QRIS Info */}
          <div className="w-full min-w-0 flex-1 space-y-5">
            <section className="rounded-[20px] border border-salmon-border bg-white p-6 shadow-soft">
              <h2 className="text-[17px] font-bold text-teal">Product / Options</h2>

              <div className="mt-4 space-y-3">
                {reviewItems.map((item) => (
                  <div
                    key={item.id}
                    className="space-y-2.5 rounded-[14px] border border-salmon-border/80 bg-blush p-4"
                  >
                    <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                      <div>
                        <p className="text-[15px] font-bold text-teal">
                          {item.productName ??
                            (item.type === 'domain_transfer' ? 'Domain Transfer' : 'Domain Registration')}
                        </p>
                        <p className="mt-0.5 text-[13px] font-medium text-teal-muted">
                          {item.domainName} •{' '}
                          <span>{item.billingCycle === 'annually' ? 'Annually' : 'Monthly'}</span>
                        </p>
                      </div>
                      <span className="text-[16px] font-bold text-teal">{formatPrice(item.subtotalIdr)}</span>
                    </div>

                    {item.productId && (
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-soft pt-2.5">
                        <span className="text-[12px] font-medium text-teal-muted">
                          {t('Siklus Tagihan:', 'Billing Cycle:')}
                        </span>
                        <div className="inline-flex rounded-full border border-salmon-border bg-white p-0.5">
                          {(['monthly', 'annually'] as const).map((cycle) => (
                            <button
                              key={cycle}
                              type="button"
                              onClick={() => updateCartItemCycle(item.id, cycle)}
                              className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
                                item.billingCycle === cycle
                                  ? 'bg-coral text-white'
                                  : 'text-teal hover:text-coral'
                              }`}
                            >
                              {cycle === 'annually'
                                ? (() => {
                                    const pct = getAnnualSavingPercent(
                                      state.products.find((p) => p.id === item.productId)
                                    )
                                    return pct > 0
                                      ? t(`Tahunan (-${pct}%)`, `Annually (-${pct}%)`)
                                      : t('Tahunan', 'Annually')
                                  })()
                                : t('Bulanan', 'Monthly')}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {item.type === 'hosting_domain' && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] bg-white px-3.5 py-2 text-[12px]">
                        <span className="font-medium text-teal">
                          Domain{' '}
                          {item.domainAction === 'transfer'
                            ? 'Transfer'
                            : item.domainAction === 'existing'
                              ? 'Existing NS'
                              : 'Registration'}{' '}
                          — {item.domainName} (1 Year)
                        </span>
                        {item.isFreeDomainApplied ? (
                          <span className="rounded-full bg-green-soft px-3 py-0.5 text-[11px] font-bold text-green-cta uppercase">
                            FREE
                          </span>
                        ) : (
                          <span className="font-bold text-teal">{formatPrice(item.domainPriceIdr)}</span>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>

            {/* RF-09.1 & RF-09.2: Customer Billing Data Form (Single-Step Checkout) */}
            <section className="rounded-[20px] border border-salmon-border bg-white p-6 shadow-soft">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[17px] font-bold text-teal">
                  {t('Data Diri & Alamat Pemesan', 'Personal & Billing Information')}
                </h2>
                <span className="rounded-full bg-mint-strip px-3 py-0.5 text-[11px] font-bold text-teal">
                  {t('Terisi Otomatis dari Profil', 'Auto-Filled from Profile')}
                </span>
              </div>
              <p className="mt-1 text-[12px] text-teal-muted">
                {t(
                  'Pastikan nama lengkap, email, nomor HP/WhatsApp (8–15 digit angka, standar internasional), dan alamat penagihan sudah benar sebelum menerbitkan invoice QRIS.',
                  'Verify your full name, email, phone/WhatsApp number (8–15 digits, international standard), and billing address before generating the QRIS invoice.'
                )}
              </p>

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="checkout-name" className="block text-[12px] font-semibold text-teal">
                    {t('Nama Lengkap *', 'Full Name *')}
                  </label>
                  <input
                    id="checkout-name"
                    type="text"
                    value={buyerName}
                    onChange={(e) => {
                      setBuyerName(e.target.value)
                      if (buyerErrors.name) setBuyerErrors((p) => ({ ...p, name: '' }))
                    }}
                    placeholder={t('Nama lengkap pemesan', 'Customer full name')}
                    className="mt-1 w-full rounded-[12px] border border-border-soft bg-input-bg px-3.5 py-2.5 text-[13px] text-charcoal focus:border-salmon focus:bg-white focus:outline-none"
                  />
                  <FieldError message={buyerErrors.name} />
                </div>

                <div>
                  <label htmlFor="checkout-email" className="block text-[12px] font-semibold text-teal">
                    {t('Alamat Email *', 'Email Address *')}
                  </label>
                  <input
                    id="checkout-email"
                    type="email"
                    value={buyerEmail}
                    readOnly
                    className="mt-1 w-full rounded-[12px] border border-border-soft bg-blush px-3.5 py-2.5 text-[13px] text-teal-muted focus:outline-none"
                  />
                  <FieldError message={buyerErrors.email} />
                </div>

                <div>
                  <label htmlFor="checkout-phone" className="block text-[12px] font-semibold text-teal">
                    {t('Nomor HP / WhatsApp *', 'Phone / WhatsApp Number *')}
                  </label>
                  <input
                    id="checkout-phone"
                    type="tel"
                    inputMode="tel"
                    value={buyerPhone}
                    onChange={(e) => {
                      setBuyerPhone(e.target.value)
                      if (buyerErrors.phone) setBuyerErrors((p) => ({ ...p, phone: '' }))
                    }}
                    placeholder={t('Contoh: 0812-3456-7890 atau +62 812...', 'e.g. +62 812-3456-7890 or +1 415...')}
                    className="mt-1 w-full rounded-[12px] border border-border-soft bg-input-bg px-3.5 py-2.5 text-[13px] text-charcoal focus:border-salmon focus:bg-white focus:outline-none"
                  />
                  <FieldError message={buyerErrors.phone} />
                </div>

                <div>
                  <label htmlFor="checkout-address" className="block text-[12px] font-semibold text-teal">
                    {t('Alamat Lengkap Penagihan *', 'Complete Billing Address *')}
                  </label>
                  <input
                    id="checkout-address"
                    type="text"
                    value={buyerAddress}
                    onChange={(e) => {
                      setBuyerAddress(e.target.value)
                      if (buyerErrors.address) setBuyerErrors((p) => ({ ...p, address: '' }))
                    }}
                    placeholder={t('Jl. Rajawali I No. 2, Surakarta', 'Street address, city, postal code')}
                    className="mt-1 w-full rounded-[12px] border border-border-soft bg-input-bg px-3.5 py-2.5 text-[13px] text-charcoal focus:border-salmon focus:bg-white focus:outline-none"
                  />
                  <FieldError message={buyerErrors.address} />
                </div>
              </div>
            </section>

            {/* Promo Code & Static QRIS Payment Info Card */}
            <section className="rounded-[20px] border border-salmon-border bg-white p-6 shadow-soft">
              <h2 className="text-[17px] font-bold text-teal">
                {t('Kode Promo & Metode Pembayaran', 'Apply Promo Code & Payment Method')}
              </h2>

              <form onSubmit={handleValidatePromo} className="mt-4">
                <label htmlFor="review-promo-code" className="block text-[12px] font-semibold text-teal">
                  {t('Kode Promo', 'Promo Code')}
                </label>
                <div className="mt-1.5 flex flex-col gap-3 sm:flex-row sm:items-center">
                  <input
                    id="review-promo-code"
                    type="text"
                    value={promoInput}
                    onChange={(e) => {
                      setPromoInput(e.target.value)
                      if (promoError) setPromoError(undefined)
                    }}
                    placeholder={t('Masukkan kode promo jika ada', 'Enter promo code if you have one')}
                    className="flex-1 rounded-[12px] border border-border-soft bg-input-bg px-4 py-2.5 text-[13px] text-charcoal placeholder:text-teal-muted focus:border-salmon focus:bg-white focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="h-[42px] shrink-0 rounded-full bg-teal px-7 text-[13px] font-semibold text-white transition-opacity hover:opacity-90"
                  >
                    {t('Validasi', 'Validate')}
                  </button>
                </div>
                <FieldError message={promoError} />
                {promoSuccess && (
                  <p className="mt-2 rounded-[10px] bg-green-soft px-3.5 py-2 text-[12px] font-semibold text-green-cta">
                    ✓ {promoSuccess}
                  </p>
                )}
              </form>

              <div className="my-5 h-px bg-border-soft" />

              {/* Static QRIS Only (Q1 & Q2) */}
              <div>
                <p className="text-[13px] font-bold text-coral">
                  {t('Metode Pembayaran Resmi', 'Official Payment Method')}
                </p>
                <div className="mt-3 rounded-[14px] border border-salmon bg-salmon-tint/65 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[14px] font-bold text-coral">
                      {t(STATIC_QRIS_PAYMENT_METHOD.name, 'Official Hostuner Static QRIS')}
                    </p>
                    <span className="rounded-full bg-white px-3 py-0.5 text-[11px] font-bold text-teal">
                      {t('QRIS Statis', 'Static QRIS')}
                    </span>
                  </div>
                  <p className="mt-1 text-[12px] leading-relaxed text-charcoal">
                    {t('Pembayaran dilakukan dengan memindai ', 'Payment is made by scanning the official ')}
                    <strong>{t('QRIS Statis', 'Static QRIS')}</strong>
                    {t(' resmi ', ' of ')}
                    <strong>{STATIC_QRIS_PAYMENT_METHOD.accountHolder}</strong>
                    {t(
                      ' melalui semua aplikasi e-Wallet (GoPay, OVO, DANA, ShopeePay) maupun Mobile Banking Indonesia, dengan nominal tepat termasuk ',
                      ' via any Indonesian e-Wallet (GoPay, OVO, DANA, ShopeePay) or Mobile Banking app, for the exact amount including '
                    )}
                    <strong>{t('Kode Unik Rp 128', 'Unique Code Rp 128')}</strong>.
                  </p>
                </div>
              </div>

              {/* Dev-only PPN preview toggle (Q5: hidden automatically in production deploy) */}
              {isDev && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-border-soft bg-blush px-4 py-3 text-[12px]">
                  <div>
                    <p className="font-bold text-teal">Skema PPN (Mode Development)</p>
                    <p className="text-teal-muted">Hanya tampil saat npm run dev untuk pratinjau PPN 0% / 11%.</p>
                  </div>
                  <div className="inline-flex rounded-full border border-salmon-border bg-white p-0.5">
                    <button
                      type="button"
                      onClick={() => setIncludePpn11(false)}
                      className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                        !includePpn11 ? 'bg-coral text-white' : 'text-teal'
                      }`}
                    >
                      PPN 0%
                    </button>
                    <button
                      type="button"
                      onClick={() => setIncludePpn11(true)}
                      className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                        includePpn11 ? 'bg-teal text-white' : 'text-teal'
                      }`}
                    >
                      PPN 11%
                    </button>
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Right Column: Coral-Header Order Summary Card */}
          <aside className="w-full shrink-0 md:sticky md:top-6 md:w-[310px] lg:w-[340px]">
            <div className="overflow-hidden rounded-[20px] border border-salmon-border bg-white shadow-soft">
              <div className="bg-coral px-6 py-4">
                <h2 className="text-[17px] font-bold text-white">{t('Ringkasan Pesanan', 'Order Summary')}</h2>
              </div>

              <div className="space-y-3 p-6 text-[13px]">
                <div className="flex items-center justify-between text-teal">
                  <span>Subtotal:</span>
                  <span className="font-semibold">{formatPrice(breakdown.subtotalIdr)}</span>
                </div>
                <div className="flex items-center justify-between text-teal">
                  <span>{t('Biaya Setup:', 'Setup Fee:')}</span>
                  <span className="font-semibold">{formatPrice(breakdown.setupFeeIdr)}</span>
                </div>
                <div className="flex items-center justify-between text-teal">
                  <span>{t('Domain 1 Tahun:', 'Domain 1 Year:')}</span>
                  <span
                    className={`font-semibold ${hasFreeDomain && breakdown.domainPriceIdr === 0 ? 'text-green-cta' : ''}`}
                  >
                    {hasFreeDomain && breakdown.domainPriceIdr === 0
                      ? t('GRATIS', 'FREE')
                      : formatPrice(breakdown.domainPriceIdr)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-teal">
                  <span>{t(`Pajak PPN (${breakdown.taxRatePercent}%):`, `VAT Tax (${breakdown.taxRatePercent}%):`)}</span>
                  <span className="font-semibold">{formatPrice(breakdown.taxAmountIdr)}</span>
                </div>
                <div className="flex items-center justify-between text-teal">
                  <span>{t('Kode Unik QRIS:', 'QRIS Unique Code:')}</span>
                  <span className="font-semibold">{formatPrice(breakdown.uniqueVerificationCodeIdr)}</span>
                </div>

                {breakdown.annualDiscountSavedIdr > 0 && (
                  <div className="rounded-[10px] bg-green-soft px-3 py-1.5 text-[11px] font-semibold text-green-cta">
                    {t(
                      `✓ Hemat Siklus Tahunan: ${formatPrice(breakdown.annualDiscountSavedIdr)}`,
                      `✓ Annual Cycle Savings: ${formatPrice(breakdown.annualDiscountSavedIdr)}`
                    )}
                  </div>
                )}

                <div className="my-2 h-px bg-border-soft" />

                <div>
                  <p className="text-[16px] font-bold text-teal">{t('Total Tagihan Hari Ini:', 'Total Due Today:')}</p>
                  <p className="mt-1 text-right text-[24px] font-bold text-teal">
                    {formatPrice(breakdown.totalDueIdr)}
                  </p>
                </div>

                {/* Primary CTA: Checkout */}
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => {
                    void handleCheckoutNow()
                  }}
                  className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-full bg-green-cta px-6 py-3 text-[14px] font-semibold text-white transition-colors hover:bg-green-cta-hover disabled:cursor-not-allowed disabled:opacity-55"
                >
                  <span>
                    {isSubmitting
                      ? t('Menerbitkan Invoice QRIS...', 'Generating QRIS Invoice...')
                      : t('Checkout →', 'Checkout →')}
                  </span>
                </button>

                {/* Kaishan Feedback #3: Add to Cart button directly below Checkout */}
                {reviewSource === 'draft' ? (
                  <button
                    type="button"
                    onClick={handleAddToCartInstead}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-coral bg-white px-6 py-2.5 text-[13px] font-semibold text-coral transition-colors hover:bg-salmon-tint"
                  >
                    <span>{t('+ Tambah ke Keranjang', '+ Add to Cart')}</span>
                  </button>
                ) : (
                  <Link
                    to="/cart"
                    className="inline-flex w-full items-center justify-center rounded-full border border-salmon-border bg-blush px-6 py-2.5 text-[13px] font-semibold text-teal transition-colors hover:border-coral hover:text-coral"
                  >
                    {t('← Ubah Pilihan di Keranjang', '← Edit Selection in Shopping Cart')}
                  </Link>
                )}
              </div>
            </div>
          </aside>
        </div>
      </div>
    </PageShell>
  )
}
