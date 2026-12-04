import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FigmaIcon } from '../components/icons/FigmaIcon'
import { SidebarCardSection, SupportSidebar, type SidebarItemConfig } from '../components/layout/HybridSidebar'
import { PageShell } from '../components/layout/PageShell'
import { RestrictedPageGate } from '../components/support/RestrictedPageGate'
import { BreadcrumbBackBar, ConfirmModal, FieldError } from '../components/ui/FeedbackStates'
import { useHostuner } from '../context/useHostuner'
import { validatePhoneNumber } from '../utils/validation'

type ClientTab = 'dashboard' | 'services' | 'domains' | 'invoices' | 'tickets' | 'profile'

interface ActiveServiceItem {
  id: string
  name: string
  domain: string
  panelLabel: string
  panelType: 'cpanel' | 'virtualizor'
  status: 'Active' | 'Pending'
  activatedAt?: string | null
  expiresAt?: string | null
}

/**
 * Matches Figma Page FIX V6 Screen `39 — Authenticated Portal: Client Area Dashboard (After Login)`.
 * Filters invoices/orders strictly by the logged-in user, displays active/expiry dates (RF-14.2),
 * and provides Edit Profile & Password management (RF-04.1).
 */
export function ClientAreaPage() {
  const navigate = useNavigate()
  const { state, currentUser, role, language, t, formatPrice, updateProfile } = useHostuner()
  const [activeTab, setActiveTab] = useState<ClientTab>('dashboard')
  const [panelInfoModal, setPanelInfoModal] = useState<ActiveServiceItem | null>(null)

  // RF-04.1 Profile & Password Form State
  const [profName, setProfName] = useState(currentUser?.name ?? '')
  const [profPhone, setProfPhone] = useState(currentUser?.phone ?? '')
  const [profCompany, setProfCompany] = useState(currentUser?.company ?? '')
  const [profAddress, setProfAddress] = useState(currentUser?.address ?? '')
  const [profCity, setProfCity] = useState(currentUser?.city ?? '')
  const [profPostcode, setProfPostcode] = useState(currentUser?.postcode ?? '')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmNewPassword, setConfirmNewPassword] = useState('')
  const [profErrors, setProfErrors] = useState<Record<string, string>>({})
  const [isSavingProfile, setIsSavingProfile] = useState(false)

  if (role === 'guest' || !currentUser) {
    return (
      <RestrictedPageGate
        pageName={t('Dasbor Area Klien', 'Client Area Dashboard')}
        returnPath="/client"
        description={t(
          'Kelola layanan aktif Hosting IIX, Proxmox VPS, domain terdaftar, dan tagihan QRIS Anda dari Client Area.',
          'Manage your active Hosting IIX, Proxmox VPS services, registered domains, and QRIS invoices from the Client Area.'
        )}
      />
    )
  }

  // Per-user filtered invoices & orders
  const userInvoices = state.invoices.filter(
    (inv) => inv.customerEmail.toLowerCase() === currentUser.email.toLowerCase()
  )
  const unpaidInvoices = userInvoices.filter((inv) => inv.paymentStatus === 'unpaid')
  const userOrders = state.orders.filter((ord) => ord.userId === currentUser.id)

  const baseSeedServices: ActiveServiceItem[] =
    currentUser.email.toLowerCase() === 'budi@sman1solo.sch.id'
      ? [
          {
            id: 'svc-seed-1',
            name: 'Paket Web Sekolah',
            domain: 'sman1solo.sch.id',
            panelLabel: t('Masuk ke cPanel', 'Login to cPanel'),
            panelType: 'cpanel',
            status: 'Active',
            activatedAt: '2026-11-02',
            expiresAt: '2027-11-02',
          },
          {
            id: 'svc-seed-2',
            name: 'Proxmox VPS M 4.8',
            domain: 'vps.sman1solo.sch.id',
            panelLabel: t('Panel Virtualizor', 'Virtualizor Panel'),
            panelType: 'virtualizor',
            status: 'Active',
            activatedAt: '2026-11-10',
            expiresAt: '2026-12-10',
          },
        ]
      : []

  const orderedServices: ActiveServiceItem[] = userOrders.flatMap((ord) =>
    ord.items
      .filter((it) => it.productName)
      .map((it) => {
        const isVps = (it.productName ?? '').toLowerCase().includes('vps')
        return {
          id: `svc-${ord.id}-${it.id}`,
          name: it.productName ?? t('Layanan Hosting', 'Hosting Service'),
          domain: it.domainName,
          panelLabel: isVps ? t('Panel Virtualizor', 'Virtualizor Panel') : t('Masuk ke cPanel', 'Login to cPanel'),
          panelType: isVps ? ('virtualizor' as const) : ('cpanel' as const),
          status: ord.orderStatus === 'active' ? ('Active' as const) : ('Pending' as const),
          activatedAt: ord.activatedAt ?? null,
          expiresAt: ord.expiresAt ?? null,
        }
      })
  )

  const allServices = [...baseSeedServices, ...orderedServices]
  const uniqueDomains = Array.from(
    new Set([
      ...(currentUser.email.toLowerCase() === 'budi@sman1solo.sch.id'
        ? ['sman1solo.sch.id', 'vps.sman1solo.sch.id', 'portalbisniskami.com']
        : []),
      ...userOrders.flatMap((ord) => ord.items.map((it) => it.domainName)),
    ])
  )

  const userTickets =
    role === 'admin'
      ? state.tickets
      : state.tickets.filter(
          (ticket) => !ticket.userEmail || ticket.userEmail.toLowerCase() === currentUser.email.toLowerCase()
        )
  const openTicketsCount = userTickets.filter((ticket) => ticket.status === 'Open').length

  const clientMenuItems: SidebarItemConfig[] = [
    {
      label: t('Dasbor Saya', 'My Dashboard'),
      iconName: 'dashboard',
      active: activeTab === 'dashboard',
      onClick: () => setActiveTab('dashboard'),
    },
    {
      label: t('Layanan Saya', 'My Services'),
      badge: allServices.length,
      active: activeTab === 'services',
      onClick: () => setActiveTab('services'),
    },
    {
      label: t('Domain Saya', 'My Domains'),
      badge: uniqueDomains.length,
      active: activeTab === 'domains',
      onClick: () => setActiveTab('domains'),
    },
    {
      label: t('Tagihan Belum Lunas', 'Unpaid Invoices'),
      badge: unpaidInvoices.length,
      active: activeTab === 'invoices',
      onClick: () => setActiveTab('invoices'),
    },
    {
      label: t('Tiket Dukungan Saya', 'My Support Tickets'),
      badge: openTicketsCount,
      active: activeTab === 'tickets',
      onClick: () => setActiveTab('tickets'),
    },
    {
      label: t('Profil & Keamanan', 'Profile & Security'),
      active: activeTab === 'profile',
      onClick: () => setActiveTab('profile'),
    },
  ]

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault()
    if (isSavingProfile) return

    const errs: Record<string, string> = {}
    if (profName.trim().length < 2) {
      errs.name = t('Nama lengkap minimal 2 karakter.', 'Full name must be at least 2 characters.')
    }
    const phoneErr = validatePhoneNumber(profPhone, language)
    if (phoneErr) errs.phone = phoneErr
    if (newPassword.length > 0) {
      if (!currentPassword) {
        errs.currentPassword = t('Masukkan kata sandi saat ini.', 'Please enter your current password.')
      }
      if (newPassword.length < 6) {
        errs.newPassword = t('Kata sandi baru minimal 6 karakter.', 'New password must be at least 6 characters.')
      }
      if (newPassword !== confirmNewPassword) {
        errs.confirmNewPassword = t(
          'Konfirmasi kata sandi baru tidak cocok.',
          'New password confirmation does not match.'
        )
      }
    }
    if (Object.keys(errs).length > 0) {
      setProfErrors(errs)
      return
    }
    setProfErrors({})
    setIsSavingProfile(true)
    try {
      const res = await updateProfile({
        name: profName.trim(),
        phone: profPhone.trim(),
        company: profCompany.trim(),
        address: profAddress.trim(),
        city: profCity.trim(),
        postcode: profPostcode.trim(),
        currentPassword: currentPassword || undefined,
        newPassword: newPassword || undefined,
      })
      if (!res.success) {
        if (res.errors) setProfErrors(res.errors)
        return
      }
      setCurrentPassword('')
      setNewPassword('')
      setConfirmNewPassword('')
    } finally {
      setIsSavingProfile(false)
    }
  }

  return (
    <PageShell
      sidebar={
        <SupportSidebar
          topCard={<SidebarCardSection title={t('Menu Area Klien', 'Client Area Menu')} items={clientMenuItems} />}
        />
      }
    >
      <BreadcrumbBackBar
        backTo="/"
        backLabel={t('← Kembali', '← Back')}
        segments={[
          { label: t('Beranda', 'Portal Home'), to: '/' },
          { label: t('Dasbor Area Klien', 'Client Area Dashboard') },
        ]}
      />

      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-bold tracking-wide text-teal uppercase md:text-[26px]">
            {t('Dasbor Area Klien', 'Client Area Dashboard')}
          </h1>
          <p className="mt-0.5 text-[13px] text-teal-muted">
            {t('Selamat datang,', 'Welcome,')} <strong className="text-teal">{currentUser.name}</strong> (
            {currentUser.email})
          </p>
        </div>

        {/* Admin Dashboard shortcut shown strictly for Admin role */}
        {role === 'admin' && (
          <Link
            to="/admin"
            className="inline-flex items-center gap-2 rounded-full bg-coral px-5 py-2 text-[12px] font-bold text-white transition-colors hover:bg-coral-hover"
          >
            <FigmaIcon name="dashboard" size={14} className="text-white" />
            <span>{t('Buka Dasbor Admin →', 'Open Admin Dashboard →')}</span>
          </Link>
        )}
      </header>

      {/* 4 Interactive KPI Summary Cards (Figma 39) */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[
          { key: 'services' as const, label: t('Layanan', 'Services'), count: allServices.length },
          { key: 'domains' as const, label: t('Domain', 'Domains'), count: uniqueDomains.length },
          { key: 'invoices' as const, label: t('Tagihan', 'Invoices'), count: userInvoices.length },
          { key: 'tickets' as const, label: t('Tiket', 'Tickets'), count: openTicketsCount },
        ].map((kpi) => (
          <button
            key={kpi.key}
            type="button"
            onClick={() => setActiveTab(kpi.key)}
            className={`rounded-[18px] border bg-white p-5 text-center shadow-soft transition-colors ${
              activeTab === kpi.key ? 'border-coral bg-salmon-tint/35' : 'border-border-soft hover:border-salmon'
            }`}
          >
            <p className="text-[28px] font-bold text-coral">{kpi.count}</p>
            <p className="mt-1 text-[13px] font-bold text-teal">{kpi.label}</p>
          </button>
        ))}
      </div>

      {/* Active Products / Services Section */}
      {(activeTab === 'dashboard' || activeTab === 'services') && (
        <section className="rounded-[20px] border border-salmon-border bg-white p-6 shadow-soft">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[17px] font-bold text-teal">
              {t('Produk / Layanan Aktif Anda', 'Your Active Products / Services')}
            </h2>
            <Link to="/store/hosting-iix" className="text-[12px] font-semibold text-coral hover:underline">
              {t('+ Pesan Layanan Baru', '+ Order New Service')}
            </Link>
          </div>

          {allServices.length === 0 ? (
            <div className="mt-4 rounded-[14px] bg-blush p-6 text-center">
              <p className="text-[14px] font-bold text-teal">
                {t('Belum ada paket Hosting / VPS aktif.', 'No active Hosting / VPS packages yet.')}
              </p>
              <Link
                to="/store/hosting-iix"
                className="mt-3 inline-flex rounded-full bg-coral px-5 py-2 text-[12px] font-semibold text-white hover:bg-coral-hover"
              >
                {t('Jelajahi Layanan Hosting IIX →', 'Explore Hosting IIX Services →')}
              </Link>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {allServices.map((svc) => (
                <div
                  key={svc.id}
                  className="flex flex-col justify-between gap-3 rounded-[14px] bg-blush px-4 py-3.5 sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[14px] font-bold text-teal">
                        {svc.name} — {svc.domain}
                      </p>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                          svc.status === 'Active'
                            ? 'bg-green-soft text-green-cta'
                            : 'bg-salmon-tint text-coral'
                        }`}
                      >
                        {svc.status === 'Active' ? t('Aktif', 'Active') : t('Menunggu', 'Pending')}
                      </span>
                    </div>
                    <p className="mt-1 text-[12px] text-teal-muted">
                      {svc.status === 'Active' && svc.activatedAt && svc.expiresAt
                        ? t(
                            `Aktif sejak: ${svc.activatedAt} • Jatuh Tempo: ${svc.expiresAt}`,
                            `Active since: ${svc.activatedAt} • Expires: ${svc.expiresAt}`
                          )
                        : t(
                            'Menunggu verifikasi pelunasan QRIS untuk aktivasi masa layanan',
                            'Awaiting QRIS payment verification to activate service period'
                          )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPanelInfoModal(svc)}
                    className={`shrink-0 rounded-full px-5 py-2 text-[12px] font-semibold text-white transition-colors ${
                      svc.panelType === 'cpanel'
                        ? 'bg-green-cta hover:bg-green-cta-hover'
                        : 'bg-teal hover:opacity-90'
                    }`}
                  >
                    {svc.panelLabel}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Domains List */}
      {(activeTab === 'dashboard' || activeTab === 'domains') && (
        <section className="rounded-[20px] border border-salmon-border bg-white p-6 shadow-soft">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[17px] font-bold text-teal">
              {t(`Domain Terdaftar Saya (${uniqueDomains.length})`, `My Registered Domains (${uniqueDomains.length})`)}
            </h2>
            <Link to="/domain/register" className="text-[12px] font-semibold text-coral hover:underline">
              {t('+ Daftar Domain Baru', '+ Register New Domain')}
            </Link>
          </div>
          {uniqueDomains.length === 0 ? (
            <p className="mt-3 text-[13px] text-teal-muted">
              {t('Belum ada domain terdaftar pada akun ini.', 'No registered domains on this account yet.')}
            </p>
          ) : (
            <div className="mt-3 space-y-2.5">
              {uniqueDomains.map((dom) => (
                <div
                  key={dom}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] bg-blush px-4 py-3 text-[13px]"
                >
                  <span className="font-bold text-teal">{dom}</span>
                  <span className="rounded-full bg-green-soft px-3 py-0.5 text-[11px] font-bold text-green-cta">
                    {t('Aktif • DNS Dikelola', 'Active • DNS Managed')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Per-User Invoices Section */}
      {(activeTab === 'dashboard' || activeTab === 'invoices') && (
        <section className="rounded-[20px] border border-salmon-border bg-white p-6 shadow-soft">
          <h2 className="text-[17px] font-bold text-teal">
            {t(`Tagihan & Pembayaran QRIS (${userInvoices.length})`, `My Invoices & QRIS Billing (${userInvoices.length})`)}
          </h2>
          {userInvoices.length === 0 ? (
            <p className="mt-3 text-[13px] text-teal-muted">
              {t('Tidak ada tagihan pada akun Anda saat ini.', 'You currently have no invoices on your account.')}
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {userInvoices.map((inv) => (
                <div
                  key={inv.id}
                  className="flex flex-col justify-between gap-3 rounded-[14px] border border-salmon-border/70 bg-blush px-4 py-3.5 sm:flex-row sm:items-center"
                >
                  <div>
                    <p className="text-[14px] font-bold text-teal">
                      #{inv.invoiceNumber}{' '}
                      <span
                        className={`ml-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                          inv.paymentStatus === 'paid'
                            ? 'bg-green-soft text-green-cta'
                            : 'bg-salmon-tint text-coral'
                        }`}
                      >
                        {inv.paymentStatus === 'paid' ? t('Lunas', 'Paid') : t('Belum Lunas', 'Unpaid')}
                      </span>
                    </p>
                    <p className="mt-0.5 text-[12px] text-teal-muted">
                      {t('Total:', 'Total:')}{' '}
                      <strong className="text-charcoal">{formatPrice(inv.breakdown.totalDueIdr)}</strong> •{' '}
                      {t('Jatuh Tempo:', 'Due Date:')} {inv.dueDate}
                    </p>
                  </div>
                  <Link
                    to={`/checkout/invoice/${encodeURIComponent(inv.invoiceNumber)}`}
                    className="shrink-0 rounded-full bg-teal px-5 py-2 text-[12px] font-semibold text-white hover:opacity-90"
                  >
                    {inv.paymentStatus === 'paid'
                      ? t('Lihat Bukti Lunas →', 'View Paid Receipt →')
                      : t('Bayar via QRIS →', 'Pay via QRIS →')}
                  </Link>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Tickets Quick View */}
      {activeTab === 'tickets' && (
        <section className="rounded-[20px] border border-salmon-border bg-white p-6 shadow-soft">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[17px] font-bold text-teal">{t('Tiket Dukungan Terbaru', 'Recent Support Tickets')}</h2>
            <Link
              to="/tickets"
              className="rounded-full bg-coral px-5 py-1.5 text-[12px] font-semibold text-white hover:bg-coral-hover"
            >
              {t('Kelola Semua Tiket →', 'Manage All Tickets →')}
            </Link>
          </div>
          <div className="mt-4 space-y-2.5">
            {userTickets.length === 0 ? (
              <p className="rounded-[12px] bg-blush px-4 py-4 text-center text-[13px] text-teal-muted">
                {t('Belum ada tiket dukungan pada akun Anda.', 'No support tickets on your account yet.')}
              </p>
            ) : (
              userTickets.slice(0, 3).map((ticket) => (
                <div
                  key={ticket.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] bg-blush px-4 py-3 text-[13px]"
                >
                  <span className="font-bold text-teal">
                    {ticket.ticketNumber} • {ticket.subject}
                  </span>
                  <span className="rounded-full bg-white px-3 py-0.5 text-[11px] font-bold text-coral">
                    {ticket.status === 'Open'
                      ? t('Terbuka', 'Open')
                      : ticket.status === 'Answered'
                        ? t('Dijawab', 'Answered')
                        : ticket.status === 'Customer-Reply'
                          ? t('Balasan Pelanggan', 'Customer-Reply')
                          : t('Ditutup', 'Closed')}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* Profile & Security Tab (RF-04.1, UC-07) */}
      {activeTab === 'profile' && (
        <section className="rounded-[20px] border border-salmon-border bg-white p-6 shadow-soft">
          <h2 className="text-[17px] font-bold text-teal">
            {t('Pengaturan Profil & Kata Sandi', 'Profile & Password Settings')}
          </h2>
          <p className="mt-1 text-[12px] text-teal-muted">
            {t(
              'Perbarui nama lengkap, nomor HP/WhatsApp, alamat penagihan, atau ganti kata sandi akun Anda.',
              'Update your full name, phone/WhatsApp number, billing address, or change your account password.'
            )}
          </p>

          <form onSubmit={(e) => { void handleSaveProfile(e) }} noValidate className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="prof-name" className="block text-[12px] font-semibold text-teal">
                  {t('Nama Lengkap *', 'Full Name *')}
                </label>
                <input
                  id="prof-name"
                  type="text"
                  value={profName}
                  onChange={(e) => setProfName(e.target.value)}
                  className="mt-1 w-full rounded-[12px] border border-border-soft bg-input-bg px-3.5 py-2.5 text-[13px] text-charcoal focus:border-coral focus:bg-white focus:outline-none"
                />
                <FieldError message={profErrors.name} />
              </div>

              <div>
                <label htmlFor="prof-phone" className="block text-[12px] font-semibold text-teal">
                  {t('Nomor HP / WhatsApp *', 'Phone / WhatsApp Number *')}
                </label>
                <input
                  id="prof-phone"
                  type="tel"
                  value={profPhone}
                  onChange={(e) => setProfPhone(e.target.value)}
                  className="mt-1 w-full rounded-[12px] border border-border-soft bg-input-bg px-3.5 py-2.5 text-[13px] text-charcoal focus:border-coral focus:bg-white focus:outline-none"
                />
                <FieldError message={profErrors.phone} />
              </div>

              <div>
                <label htmlFor="prof-company" className="block text-[12px] font-semibold text-teal">
                  {t('Sekolah / Perusahaan (Opsional)', 'School / Company (Optional)')}
                </label>
                <input
                  id="prof-company"
                  type="text"
                  value={profCompany}
                  onChange={(e) => setProfCompany(e.target.value)}
                  className="mt-1 w-full rounded-[12px] border border-border-soft bg-input-bg px-3.5 py-2.5 text-[13px] text-charcoal focus:border-coral focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="prof-address" className="block text-[12px] font-semibold text-teal">
                  {t('Alamat Lengkap', 'Full Address')}
                </label>
                <input
                  id="prof-address"
                  type="text"
                  value={profAddress}
                  onChange={(e) => setProfAddress(e.target.value)}
                  className="mt-1 w-full rounded-[12px] border border-border-soft bg-input-bg px-3.5 py-2.5 text-[13px] text-charcoal focus:border-coral focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="prof-city" className="block text-[12px] font-semibold text-teal">
                  {t('Kota / Kabupaten', 'City / Regency')}
                </label>
                <input
                  id="prof-city"
                  type="text"
                  value={profCity}
                  onChange={(e) => setProfCity(e.target.value)}
                  className="mt-1 w-full rounded-[12px] border border-border-soft bg-input-bg px-3.5 py-2.5 text-[13px] text-charcoal focus:border-coral focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="prof-postcode" className="block text-[12px] font-semibold text-teal">
                  {t('Kode Pos', 'Postcode')}
                </label>
                <input
                  id="prof-postcode"
                  type="text"
                  value={profPostcode}
                  onChange={(e) => setProfPostcode(e.target.value)}
                  className="mt-1 w-full rounded-[12px] border border-border-soft bg-input-bg px-3.5 py-2.5 text-[13px] text-charcoal focus:border-coral focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="border-t border-border-soft pt-4">
              <p className="text-[13px] font-bold text-teal">
                {t(
                  'Ganti Kata Sandi (Opsional — kosongkan jika tidak ingin diubah)',
                  'Change Password (Optional — leave blank to keep current password)'
                )}
              </p>
              <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="prof-cur-pw" className="block text-[12px] font-semibold text-teal">
                    {t('Kata Sandi Saat Ini', 'Current Password')}
                  </label>
                  <input
                    id="prof-cur-pw"
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="mt-1 w-full rounded-[12px] border border-border-soft bg-input-bg px-3.5 py-2 text-[13px] text-charcoal focus:border-coral focus:bg-white focus:outline-none"
                  />
                  <FieldError message={profErrors.currentPassword} />
                </div>
                <div>
                  <label htmlFor="prof-new-pw" className="block text-[12px] font-semibold text-teal">
                    {t('Kata Sandi Baru', 'New Password')}
                  </label>
                  <input
                    id="prof-new-pw"
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="mt-1 w-full rounded-[12px] border border-border-soft bg-input-bg px-3.5 py-2 text-[13px] text-charcoal focus:border-coral focus:bg-white focus:outline-none"
                  />
                  <FieldError message={profErrors.newPassword} />
                </div>
                <div>
                  <label htmlFor="prof-cfm-pw" className="block text-[12px] font-semibold text-teal">
                    {t('Ulangi Kata Sandi Baru', 'Confirm New Password')}
                  </label>
                  <input
                    id="prof-cfm-pw"
                    type="password"
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    className="mt-1 w-full rounded-[12px] border border-border-soft bg-input-bg px-3.5 py-2 text-[13px] text-charcoal focus:border-coral focus:bg-white focus:outline-none"
                  />
                  <FieldError message={profErrors.confirmNewPassword} />
                </div>
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={isSavingProfile}
                className="rounded-full bg-green-cta px-6 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-green-cta-hover disabled:opacity-50"
              >
                {isSavingProfile
                  ? t('Menyimpan Perubahan...', 'Saving Changes...')
                  : t('Simpan Perubahan Profil', 'Save Profile Changes')}
              </button>
            </div>
          </form>
        </section>
      )}

      <ConfirmModal
        open={Boolean(panelInfoModal)}
        title={panelInfoModal ? `${panelInfoModal.panelLabel} — ${panelInfoModal.domain}` : ''}
        description={
          panelInfoModal
            ? panelInfoModal.panelType === 'cpanel'
              ? t(
                  `Akses cPanel terenkripsi SSL (port 2083) untuk layanan ${panelInfoModal.name} (${panelInfoModal.domain}) siap dihubungkan ke endpoint provisioning backend Hostuner.`,
                  `SSL-encrypted cPanel access (port 2083) for ${panelInfoModal.name} (${panelInfoModal.domain}) is ready to connect to the Hostuner backend provisioning endpoint.`
                )
              : t(
                  `Akses kontrol KVM Proxmox Virtualizor untuk layanan ${panelInfoModal.name} (${panelInfoModal.domain}) siap dihubungkan ke node Virtualizor Hostuner.`,
                  `Proxmox Virtualizor KVM control access for ${panelInfoModal.name} (${panelInfoModal.domain}) is ready to connect to the Hostuner Virtualizor node.`
                )
            : ''
        }
        confirmLabel={t('Tutup', 'Close')}
        cancelLabel={t('Buka Panduan KB', 'Open Knowledgebase')}
        tone="teal"
        onConfirm={() => setPanelInfoModal(null)}
        onCancel={() => {
          setPanelInfoModal(null)
          navigate('/knowledgebase')
        }}
      />
    </PageShell>
  )
}
