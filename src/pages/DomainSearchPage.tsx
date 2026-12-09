import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { FigmaIcon } from '../components/icons/FigmaIcon'
import { StoreSidebar } from '../components/layout/HybridSidebar'
import { PageShell } from '../components/layout/PageShell'
import { BreadcrumbBackBar, FieldError, LoadingSkeleton } from '../components/ui/FeedbackStates'
import { useHostuner } from '../context/useHostuner'
import { hostunerBackendApi, isBackendApiEnabled } from '../services/apiClient'
import { DOMAIN_NAME_PATTERN, isLocalDomainAvailable, STATIC_DOMAIN_TLDS } from '../services/hostunerApi'

let domainItemSeq = 0
function nextDomainCartId(prefix: string): string {
  domainItemSeq += 1
  return `${prefix}-${domainItemSeq}`
}

function parseDomainQuery(raw: string): { primaryDomain: string; sld: string; tld: string; tldPriceIdr: number; isSupported: boolean } {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .split('/')[0]
    .replace(/\.+$/, '')

  const matchedTld = [...STATIC_DOMAIN_TLDS].sort((a, b) => b.tld.length - a.tld.length).find((t) => cleaned.endsWith(t.tld))
  if (matchedTld) {
    const sld = cleaned.slice(0, -matchedTld.tld.length).replace(/\.+$/, '') || 'domainanda'
    const isTopLevel = !sld.includes('.') && cleaned !== matchedTld.tld.slice(1)
    return {
      primaryDomain: `${sld}${matchedTld.tld}`,
      sld,
      tld: matchedTld.tld,
      tldPriceIdr: matchedTld.newPriceIdr,
      isSupported: isTopLevel,
    }
  }

  const dotIdx = cleaned.indexOf('.')
  if (dotIdx > 0) {
    const sld = cleaned.slice(0, dotIdx)
    const customTld = cleaned.slice(dotIdx)
    return {
      primaryDomain: cleaned,
      sld,
      tld: customTld,
      tldPriceIdr: STATIC_DOMAIN_TLDS[0].newPriceIdr,
      isSupported: false,
    }
  }

  const sld = cleaned.replace(/[^a-z0-9-]/g, '') || 'domainanda'
  return {
    primaryDomain: `${sld}.com`,
    sld,
    tld: '.com',
    tldPriceIdr: STATIC_DOMAIN_TLDS[0].newPriceIdr,
    isSupported: true,
  }
}

/**
 * Matches Figma Page FIX V6 Screens `14 — Register a New Domain` &
 * `14B — Domain Search Results (List View)`.
 */
export function DomainRegisterPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const { state, role, t, formatPrice, addToCart, showToast } = useHostuner()

  const activeQuery = (searchParams.get('q') ?? '').trim()
  const hasQuery = activeQuery.length > 0

  const [inputState, setInputState] = useState<{ qParam: string; text: string }>({
    qParam: activeQuery,
    text: activeQuery,
  })
  const inputText = inputState.qParam === activeQuery ? inputState.text : activeQuery

  const [errorMsg, setErrorMsg] = useState<string | undefined>(undefined)
  const [searchAttempt, setSearchAttempt] = useState(0)
  const [remoteAvailability, setRemoteAvailability] = useState<{
    key: string
    results: Map<string, { available: boolean; newPriceIdr: number } | null>
  } | null>(null)

  const parsed = hasQuery ? parseDomainQuery(activeQuery) : null
  const primaryDomain = parsed?.primaryDomain ?? ''
  const primarySupported = parsed?.isSupported ?? false
  const sld = parsed?.sld ?? ''
  const suggestionSld = sld.includes('.') ? (sld.split('.').at(-1) || 'domainanda') : sld
  const searchKey = `${activeQuery}:${searchAttempt}`
  const usesBackend = isBackendApiEnabled()
  const isChecking = usesBackend && Boolean(primaryDomain) && remoteAvailability?.key !== searchKey

  useEffect(() => {
    if (!usesBackend || !primaryDomain) return
    let active = true

    async function checkRemoteDomains() {
      const domains = new Set<string>()
      if (primarySupported) domains.add(primaryDomain)
      if (suggestionSld) {
        for (const item of STATIC_DOMAIN_TLDS) {
          domains.add(`${suggestionSld}${item.tld}`)
        }
      }
      const entries = await Promise.all(Array.from(domains, async (domain) => {
        const result = await hostunerBackendApi.catalog.checkDomain(domain)
        return [domain, result.success ? result.data : null] as const
      }))
      if (active) setRemoteAvailability({ key: searchKey, results: new Map(entries) })
    }

    void checkRemoteDomains()
    return () => {
      active = false
    }
  }, [primaryDomain, primarySupported, searchKey, suggestionSld, usesBackend])

  function domainResult(domain: string, localPrice: number) {
    if (usesBackend) {
      return remoteAvailability?.key === searchKey ? remoteAvailability.results.get(domain) ?? null : null
    }
    if (!DOMAIN_NAME_PATTERN.test(domain) || isLocalDomainAvailable(domain, state.orders, state.invoices)) return null
    return { available: false, newPriceIdr: localPrice }
  }

  const primaryResult = parsed ? domainResult(parsed.primaryDomain, parsed.tldPriceIdr) : null

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault()
    const clean = inputText.trim().toLowerCase()
    if (!clean) {
      setErrorMsg(
        t(
          'Masukkan nama domain yang ingin Anda cek (contoh: hostunerproject.com).',
          'Please enter a domain name to check (e.g. hostunerproject.com).'
        )
      )
      return
    }
    if (!/^[a-z0-9.-]+$/.test(clean) || !DOMAIN_NAME_PATTERN.test(parseDomainQuery(clean).primaryDomain)) {
      setErrorMsg(
        t(
          'Nama domain hanya boleh menggunakan huruf kecil, angka, tanda hubung (-), dan titik.',
          'Domain names may only contain lowercase letters, numbers, hyphens (-), and dots.'
        )
      )
      return
    }
    setErrorMsg(undefined)
    setSearchAttempt((attempt) => attempt + 1)
    setSearchParams({ q: clean })
  }

  function handleAddDomainToCart(domainName: string, priceIdr: number, redirectToCart: boolean) {
    const exists = state.cart.some((c) => c.domainName.toLowerCase() === domainName.toLowerCase())
    if (exists) {
      showToast(
        t(
          `Domain ${domainName} sudah berada di keranjang Anda.`,
          `Domain ${domainName} is already in your cart.`
        ),
        'info'
      )
      if (redirectToCart) navigate('/cart')
      return
    }

    addToCart({
      id: nextDomainCartId(`dom-${domainName}`),
      type: 'domain_only',
      domainName,
      domainAction: 'register',
      domainPriceIdr: priceIdr,
      billingCycle: 'annually',
      unitPriceIdr: priceIdr,
      subtotalIdr: priceIdr,
    })

    if (redirectToCart && role !== 'guest') {
      navigate('/cart')
    }
  }

  return (
    <PageShell sidebar={<StoreSidebar activeActionSlug="register" />}>
      <BreadcrumbBackBar
        backTo={hasQuery ? '/domain/register' : '/'}
        backLabel={t('← Kembali', '← Back')}
        segments={
          hasQuery
            ? [
                { label: t('Beranda', 'Portal Home'), to: '/' },
                { label: t('Daftar Domain', 'Register Domain'), to: '/domain/register' },
                { label: t('Hasil Pencarian', 'Search Results (List View)') },
              ]
            : [{ label: t('Beranda', 'Portal Home'), to: '/' }, { label: t('Daftar Domain', 'Register Domain') }]
        }
      />

      <header>
        <h1 className="text-[26px] font-bold tracking-wide text-teal uppercase md:text-[28px]">
          {hasQuery
            ? t('Hasil Pencarian Domain', 'Domain Search Results (List View)')
            : t('Daftar Domain Baru', 'Register Domain')}
        </h1>
        <div className="mt-3 h-[1.5px] w-full bg-salmon/55" />
      </header>

      {/* Domain Search Box */}
      <section className="rounded-[20px] border border-salmon-border bg-hero-blush p-5 shadow-soft md:p-6">
        <p className="text-[16px] font-bold text-teal">
          {hasQuery
            ? t(`Menampilkan hasil ketersediaan untuk: "${activeQuery}"`, `Showing availability results for: "${activeQuery}"`)
            : t('Temukan nama domain baru Anda', 'Find your new domain name')}
        </p>
        {!hasQuery && (
          <p className="mt-1 text-[13px] text-teal-muted">
            {t(
              'Masukkan nama atau kata kunci di bawah untuk mengecek ketersediaan domain.',
              'Enter your name or keywords below to check availability.'
            )}
          </p>
        )}

        <form onSubmit={handleSearchSubmit} className="mt-3.5">
          <div className="flex flex-col gap-2 rounded-[18px] bg-white p-2 shadow-soft sm:flex-row sm:items-center sm:rounded-full sm:py-1.5 sm:pr-1.5 sm:pl-5">
            <input
              type="text"
              aria-label={t('Nama domain yang dicari', 'Domain name to search')}
              value={inputText}
              onChange={(e) => {
                setInputState({ qParam: activeQuery, text: e.target.value })
                if (errorMsg) setErrorMsg(undefined)
              }}
              placeholder={t('Cari nama domain baru Anda...', 'Find your new domain name...')}
              className="min-w-0 flex-1 bg-transparent px-2 py-1.5 text-[14px] text-charcoal placeholder:text-teal-muted focus:outline-none sm:px-0"
            />
            <button
              type="submit"
              className="inline-flex h-[38px] min-w-[122px] items-center justify-center rounded-full bg-teal px-6 text-[13px] font-semibold text-white transition-opacity hover:opacity-90"
            >
              {hasQuery ? t('Cari Lagi', 'Search Again') : t('Cari Domain', 'Search')}
            </button>
          </div>
          <FieldError message={errorMsg} />
        </form>
      </section>

      {isChecking ? (
        <LoadingSkeleton variant="list" count={4} />
      ) : hasQuery && parsed ? (
        <>
          {/* Primary Domain Result Banner */}
          {!parsed.isSupported ? (
            <div role="status" className="rounded-[16px] border border-coral/35 bg-amber-soft px-6 py-4">
              <p className="font-bold text-coral">
                {t(
                  `Ekstensi atau tingkat domain ${parsed.primaryDomain} tidak didukung untuk registrasi baru.`,
                  `The extension or domain level ${parsed.primaryDomain} is not supported for new registration.`
                )}
              </p>
              <p className="mt-0.5 text-[12px] text-charcoal">
                {t(
                  'Hostuner mendukung registrasi untuk ekstensi .com, .id, .sch.id, .co.id, dan .net. Lihat saran alternatif di bawah ini.',
                  'Hostuner supports registration for .com, .id, .sch.id, .co.id, and .net extensions. See alternative suggestions below.'
                )}
              </p>
            </div>
          ) : !primaryResult ? (
            <p role="status" className="rounded-[16px] bg-blush px-6 py-4 font-semibold text-coral">
              {t('Ketersediaan domain belum dapat diperiksa. Coba cari lagi.', 'Domain availability could not be checked. Search again.')}
            </p>
          ) : !primaryResult.available ? (
            <div className="flex flex-col justify-between gap-4 rounded-[16px] border border-coral/40 bg-amber-soft px-6 py-4 sm:flex-row sm:items-center">
              <div>
                <p className="text-[16px] font-bold text-coral">
                  {t(
                    `${parsed.primaryDomain} tidak tersedia untuk pendaftaran baru.`,
                    `${parsed.primaryDomain} is unavailable for new registration.`
                  )}
                </p>
                <p className="mt-0.5 text-[12px] text-charcoal">
                  {t(
                    'Pilih ekstensi alternatif yang masih tersedia pada daftar di bawah ini, atau transfer domain ini jika milik Anda.',
                    'Choose an available alternative extension from the list below, or transfer this domain if you own it.'
                  )}
                </p>
              </div>
              <Link
                to={`/domain/transfer?q=${encodeURIComponent(parsed.primaryDomain)}`}
                className="shrink-0 rounded-full bg-coral px-5 py-2 text-[12px] font-semibold text-white hover:bg-coral-hover"
              >
                {t('Transfer Domain Ini →', 'Transfer This Domain →')}
              </Link>
            </div>
          ) : (
            <div className="flex flex-col justify-between gap-4 rounded-[16px] border border-green-cta bg-green-soft px-6 py-4 sm:flex-row sm:items-center">
              <div>
                <p className="text-[16px] font-bold text-green-cta">
                  {t(
                    `${parsed.primaryDomain} belum terdaftar.`,
                    `${parsed.primaryDomain} is not registered.`
                  )}
                </p>
                <p className="mt-0.5 text-[12px] text-teal">
                  {t(
                    'Ketersediaan diperiksa lagi saat checkout. Persetujuan akhir mengikuti aturan registrar dan ekstensi.',
                    'Availability is rechecked at checkout. Final approval depends on the registrar and extension rules.'
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <span className="text-[20px] font-bold text-teal">
                  {formatPrice(primaryResult.newPriceIdr)}
                  <span className="text-[13px] font-semibold">{t('/thn', '/yr')}</span>
                </span>
                <button
                  type="button"
                  onClick={() => handleAddDomainToCart(parsed.primaryDomain, primaryResult.newPriceIdr, true)}
                  className="inline-flex items-center gap-2 rounded-full bg-green-cta px-5 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-green-cta-hover"
                >
                  <FigmaIcon name="cart" size={15} />
                  <span>{t('Tambah & Lanjutkan →', 'Add & Continue →')}</span>
                </button>
              </div>
            </div>
          )}

          {/* Alternative Domain Extensions (List View) */}
          <section className="rounded-[20px] border border-salmon-border bg-white p-6 shadow-soft">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[17px] font-bold text-teal">
                {t('Ekstensi Domain Alternatif (Tampilan Daftar)', 'Alternative Domain Extensions (List View)')}
              </h2>
              {state.cart.length > 0 && (
                <Link to="/cart" className="text-[12px] font-bold text-coral hover:underline">
                  {t(`Lihat Keranjang (${state.cart.length}) →`, `View Cart (${state.cart.length}) →`)}
                </Link>
              )}
            </div>

            <div className="mt-4 space-y-3">
              {STATIC_DOMAIN_TLDS.map((item) => {
                const candidate = `${suggestionSld}${item.tld}`
                const result = domainResult(candidate, item.newPriceIdr)
                const isTaken = result?.available === false
                const isInCart = state.cart.some((c) => c.domainName.toLowerCase() === candidate)

                return (
                  <div
                    key={item.tld}
                    className="flex flex-col justify-between gap-3 rounded-[14px] border border-salmon-border/80 bg-blush px-5 py-3.5 sm:flex-row sm:items-center"
                  >
                    <div>
                      <p className="text-[15px] font-bold text-teal">{candidate}</p>
                      <p className="mt-0.5 text-[12px] text-teal-muted">
                        {formatPrice(result?.newPriceIdr ?? item.newPriceIdr)} {t('/ Tahun', '/ Year')} &nbsp;•&nbsp; {item.note}
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      <span
                        className={`rounded-full px-3 py-1 text-[10px] font-bold uppercase ${
                          result?.available ? 'bg-green-soft text-green-cta' : 'bg-amber-soft text-coral'
                        }`}
                      >
                        {!result ? t('Belum dapat diperiksa', 'Check unavailable') : isTaken ? t('Tidak tersedia', 'Unavailable') : t('Belum terdaftar', 'Not registered')}
                      </span>

                      {isTaken ? (
                        <Link
                          to={`/domain/transfer?q=${encodeURIComponent(candidate)}`}
                          className="rounded-full border border-salmon px-4 py-1.5 text-[12px] font-semibold text-coral hover:bg-salmon-tint"
                        >
                          {t('Transfer', 'Transfer')}
                        </Link>
                      ) : isInCart ? (
                        <Link
                          to="/cart"
                          className="rounded-full bg-teal px-4 py-1.5 text-[12px] font-semibold text-white"
                        >
                          {t('✓ Di Keranjang →', '✓ In Cart →')}
                        </Link>
                      ) : result?.available ? (
                        <button
                          type="button"
                          onClick={() => handleAddDomainToCart(candidate, result.newPriceIdr, false)}
                          className="rounded-full bg-coral px-5 py-1.5 text-[12px] font-semibold text-white transition-colors hover:bg-coral-hover"
                        >
                          {t('+ Tambah ke Keranjang', '+ Add to Cart')}
                        </button>
                      ) : null}
                    </div>
                  </div>
                )
              })}
            </div>
          </section>
        </>
      ) : (
        /* Initial Browse Extensions Card (Screen 14) */
        <section className="rounded-[20px] border border-salmon-border bg-white p-6 shadow-soft">
          <h2 className="text-[17px] font-bold text-teal">
            {t('Telusuri ekstensi berdasarkan kategori', 'Browse extensions by category')}
          </h2>
          <div className="mt-4 space-y-3">
            {STATIC_DOMAIN_TLDS.map((ext) => (
              <div
                key={ext.tld}
                className="flex flex-col justify-between gap-2 rounded-[14px] bg-blush px-5 py-3.5 sm:flex-row sm:items-center"
              >
                <div className="flex flex-wrap items-center gap-3 text-[13px] font-medium text-teal">
                  <span className="min-w-[68px] text-[15px] font-bold text-teal">{ext.tld}</span>
                  <span className="text-teal-muted">|</span>
                  <span>
                    {t('Harga Baru:', 'New Price:')} <strong>{formatPrice(ext.newPriceIdr)}</strong>
                  </span>
                  <span className="text-teal-muted">•</span>
                  <span>
                    {t('Transfer:', 'Transfer:')} <strong>{formatPrice(ext.transferPriceIdr)}</strong>
                  </span>
                  <span className="text-teal-muted">•</span>
                  <span>
                    {t('Perpanjangan:', 'Renewal:')} <strong>{formatPrice(ext.renewalPriceIdr)}</strong>
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const demoDomain = `domainanda${ext.tld}`
                    setInputState({ qParam: demoDomain, text: demoDomain })
                    setErrorMsg(undefined)
                    setSearchParams({ q: demoDomain })
                  }}
                  className="self-start rounded-full border border-salmon-border bg-white px-4 py-1 text-[12px] font-semibold text-coral transition-colors hover:bg-salmon-tint sm:self-auto"
                >
                  {t(`Cek ${ext.tld} →`, `Check ${ext.tld} →`)}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </PageShell>
  )
}

/**
 * Matches Figma Page FIX V6 Screen `15 — Store Action 2: Transfer Domain to Us`.
 */
export function DomainTransferPage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { state, t, formatPrice, addToCart, showToast } = useHostuner()

  const prefilled = (searchParams.get('q') ?? '').trim()
  const [domainName, setDomainName] = useState(prefilled)
  const [eppCode, setEppCode] = useState('')
  const [errors, setErrors] = useState<{ domain?: string; epp?: string }>({})
  const [addedDomain, setAddedDomain] = useState<string | null>(null)

  const detectedTld =
    STATIC_DOMAIN_TLDS.find((t) => domainName.trim().toLowerCase().endsWith(t.tld)) ?? STATIC_DOMAIN_TLDS[0]

  function handleTransferSubmit(e: React.FormEvent) {
    e.preventDefault()
    const cleanDomain = domainName.trim().toLowerCase()
    const cleanEpp = eppCode.trim()

    const nextErrors: { domain?: string; epp?: string } = {}
    if (!cleanDomain || !cleanDomain.includes('.')) {
      nextErrors.domain = t(
        'Masukkan nama domain valid dengan ekstensi, contoh: domainanda.com.',
        'Please enter a valid domain name with extension, e.g. yourdomain.com.'
      )
    }
    if (!cleanEpp || cleanEpp.length < 4) {
      nextErrors.epp = t(
        'Authorization / EPP Code wajib diisi minimal 4 karakter.',
        'Authorization / EPP Code must be at least 4 characters.'
      )
    }

    if (nextErrors.domain || nextErrors.epp) {
      setErrors(nextErrors)
      return
    }

    setErrors({})

    const exists = state.cart.some((c) => c.domainName.toLowerCase() === cleanDomain)
    if (exists) {
      showToast(
        t(
          `Transfer domain ${cleanDomain} sudah berada di keranjang Anda.`,
          `Domain transfer for ${cleanDomain} is already in your cart.`
        ),
        'info'
      )
      navigate('/cart')
      return
    }

    addToCart({
      id: nextDomainCartId(`trf-${cleanDomain}`),
      type: 'domain_transfer',
      domainName: cleanDomain,
      domainAction: 'transfer',
      domainPriceIdr: detectedTld.transferPriceIdr,
      billingCycle: 'annually',
      unitPriceIdr: detectedTld.transferPriceIdr,
      subtotalIdr: detectedTld.transferPriceIdr,
    })

    setAddedDomain(cleanDomain)
  }

  return (
    <PageShell sidebar={<StoreSidebar activeActionSlug="transfer" />}>
      <BreadcrumbBackBar
        backTo="/"
        backLabel={t('← Kembali', '← Back')}
        segments={[
          { label: t('Beranda', 'Home'), to: '/' },
          { label: t('Layanan', 'Store'), to: '/store/hosting-iix' },
          { label: t('Transfer Domain', 'Transfer Domain') },
        ]}
      />

      <header>
        <h1 className="text-[26px] font-bold tracking-wide text-teal uppercase md:text-[28px]">
          {t('Transfer Domain', 'Transfer Domain')}
        </h1>
        <p className="mt-1 text-[13px] text-teal-muted">
          {t(
            'Transfer sekarang untuk memperpanjang masa aktif domain Anda 1 tahun!*',
            'Transfer now to extend your domain by 1 year!*'
          )}
        </p>
        <div className="mt-3 h-[1.5px] w-full bg-salmon/55" />
      </header>

      <section className="rounded-[20px] border border-salmon-border bg-white p-6 shadow-soft md:p-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[18px] font-bold text-teal">
            {t('Transfer domain tunggal', 'Single domain transfer')}
          </h2>
          <span className="rounded-full bg-mint-strip px-3 py-1 text-[11px] font-semibold text-teal">
            {t('Estimasi Biaya', 'Estimated Cost')} ({detectedTld.tld}): {formatPrice(detectedTld.transferPriceIdr)}
            {t('/thn', '/yr')}
          </span>
        </div>

        <form onSubmit={handleTransferSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="transfer-domain-name" className="block text-[13px] font-semibold text-teal">
              {t('Nama Domain', 'Domain Name')}
            </label>
            <input
              id="transfer-domain-name"
              type="text"
              value={domainName}
              onChange={(e) => {
                setDomainName(e.target.value)
                if (errors.domain) setErrors((prev) => ({ ...prev, domain: undefined }))
              }}
              placeholder="example.com"
              className="mt-1.5 w-full rounded-[12px] border border-border-soft bg-input-bg px-4 py-2.5 text-[14px] text-charcoal placeholder:text-teal-muted focus:border-salmon focus:bg-white focus:outline-none"
            />
            <FieldError message={errors.domain} />
          </div>

          <div>
            <label htmlFor="transfer-epp-code" className="block text-[13px] font-semibold text-teal">
              {t('Kode Otorisasi', 'Authorization Code')}
            </label>
            <input
              id="transfer-epp-code"
              type="text"
              value={eppCode}
              onChange={(e) => {
                setEppCode(e.target.value)
                if (errors.epp) setErrors((prev) => ({ ...prev, epp: undefined }))
              }}
              placeholder={t('Kode EPP / Auth Code', 'EPP Code / Auth Code')}
              className="mt-1.5 w-full rounded-[12px] border border-border-soft bg-input-bg px-4 py-2.5 text-[14px] text-charcoal placeholder:text-teal-muted focus:border-salmon focus:bg-white focus:outline-none"
            />
            <FieldError message={errors.epp} />
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="submit"
              className="rounded-full bg-coral px-7 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-coral-hover"
            >
              {t('Tambah ke Keranjang', 'Add to Cart')}
            </button>
            {addedDomain && (
              <Link
                to="/cart"
                className="rounded-full bg-green-cta px-6 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-green-cta-hover"
              >
                {t(`Lanjut ke Keranjang (${addedDomain}) →`, `Go to Cart (${addedDomain}) →`)}
              </Link>
            )}
          </div>
        </form>

        <p className="mt-5 text-[12px] text-teal-muted">
          {t(
            '* Tidak berlaku untuk TLD tertentu dan domain yang baru diperpanjang',
            '* Excludes certain TLDs and recently renewed domains'
          )}
        </p>
      </section>
    </PageShell>
  )
}
