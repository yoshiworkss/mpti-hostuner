import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AdminAccessGuard } from '../components/admin/AdminAccessGuard'
import { FigmaIcon } from '../components/icons/FigmaIcon'
import { SidebarCardSection, SupportSidebar, type SidebarItemConfig } from '../components/layout/HybridSidebar'
import { PageShell } from '../components/layout/PageShell'
import { RestrictedPageGate } from '../components/support/RestrictedPageGate'
import { BreadcrumbBackBar, ConfirmModal, FieldError } from '../components/ui/FeedbackStates'
import { useHostuner } from '../context/useHostuner'
import { hostunerBackendApi, isBackendApiEnabled } from '../services/apiClient'
import { STATIC_SERVER_NODES } from '../services/hostunerApi'
import type { AffiliateSummary, ContactMessage, ServerNodeStatus, SupportTicketItem } from '../types/hostuner'
import { validateTicketAttachment } from '../utils/validation'

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
}

/**
 * Network Status & Server Uptime (`/network-status`, RF-23, NF-03.5):
 * - Openly accessible to Guests & Authenticated Customers per SRS NF-03.5.
 * - Fetches live nodes from GET /api/network-status (table `network_nodes`), falling back to STATIC_SERVER_NODES.
 */
export function NetworkStatusPage() {
  const { role, t } = useHostuner()
  const [issueTab, setIssueTab] = useState<'open' | 'scheduled' | 'resolved'>('open')
  const [nodes, setNodes] = useState<ServerNodeStatus[]>(STATIC_SERVER_NODES)

  useEffect(() => {
    if (!isBackendApiEnabled()) return
    let active = true
    void hostunerBackendApi.portal.listNetworkNodes().then((res) => {
      if (active && res.success && res.data && res.data.length > 0) {
        setNodes(res.data)
      }
    })
    return () => {
      active = false
    }
  }, [])

  const issueItems: SidebarItemConfig[] = [
    { label: t('Aktif', 'Open'), badge: 0, active: issueTab === 'open', onClick: () => setIssueTab('open') },
    { label: t('Terjadwal', 'Scheduled'), badge: 1, active: issueTab === 'scheduled', onClick: () => setIssueTab('scheduled') },
    { label: t('Selesai', 'Resolved'), badge: 4, active: issueTab === 'resolved', onClick: () => setIssueTab('resolved') },
  ]

  return (
    <PageShell
      sidebar={
        <SupportSidebar
          activeSupportKey="network"
          topCard={<SidebarCardSection title={t('Gangguan Jaringan', 'Network Issues')} items={issueItems} />}
        />
      }
    >
      <BreadcrumbBackBar
        backTo={role === 'guest' ? '/' : '/client'}
        backLabel={t('← Kembali', '← Back')}
        segments={[
          { label: t('Beranda', 'Portal Home'), to: '/' },
          { label: t('Status Jaringan', 'Network Status') },
        ]}
      />

      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[24px] font-bold tracking-wide text-teal uppercase md:text-[26px]">
          {t('Status Jaringan & Uptime Server', 'Network Status & Server Uptime')}
        </h1>
        <span className="rounded-full bg-green-soft px-4 py-1.5 text-[12px] font-bold text-green-cta">
          {t('✓ Seluruh Node Hostuner Beroperasi Normal', '✓ All Hostuner Nodes Operational')}
        </span>
      </header>

      {/* Live Server Status Card (Figma 27) */}
      <section className="rounded-[20px] border border-salmon-border bg-white p-6 shadow-soft">
        <h2 className="text-[17px] font-bold text-teal">
          {t('Status Server Langsung (Infrastruktur Hostuner)', 'Live Server Status (Hostuner Infrastructure)')}
        </h2>
        <div className="mt-4 space-y-3">
          {nodes.map((node) => (
            <div
              key={node.id}
              className="flex flex-col justify-between gap-2 rounded-[14px] bg-blush px-4 py-3.5 sm:flex-row sm:items-center"
            >
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="inline-block h-3 w-3 shrink-0 rounded-full bg-green-cta"
                />
                <span className="text-[14px] font-bold text-teal">{node.nodeName}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[12px] font-medium text-teal-muted">
                <span>HTTP: <strong className="text-teal">{node.httpStatus}</strong></span>
                <span>•</span>
                <span>FTP: <strong className="text-teal">{node.ftpStatus}</strong></span>
                <span>•</span>
                <span>POP3: <strong className="text-teal">{node.pop3Status}</strong></span>
                <span>•</span>
                <span>Uptime: <strong className="text-green-cta">{node.uptime}</strong></span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Filtered Network Issues Panel */}
      <section className="rounded-[20px] border border-border-soft bg-white p-6 shadow-soft">
        <h2 className="text-[16px] font-bold text-teal">
          {issueTab === 'open'
            ? t('Gangguan Jaringan Aktif (0)', 'Open Network Issues (0)')
            : issueTab === 'scheduled'
              ? t('Pemeliharaan Terjadwal (1)', 'Scheduled Maintenance (1)')
              : t('Riwayat Pemeliharaan Selesai (4)', 'Resolved Maintenance History (4)')}
        </h2>

        {issueTab === 'open' && (
          <p className="mt-2 rounded-[12px] bg-green-soft px-4 py-3 text-[13px] font-medium text-green-cta">
            {t(
              '✓ Tidak ada gangguan jaringan aktif saat ini. Seluruh klaster Hosting IIX & Proxmox VPS berjalan normal.',
              '✓ No active network outages at this time. All Hosting IIX & Proxmox VPS clusters are operating normally.'
            )}
          </p>
        )}

        {issueTab === 'scheduled' && (
          <div className="mt-3 rounded-[14px] border border-salmon-border bg-blush p-4 text-[13px]">
            <p className="font-bold text-coral">
              {t(
                'Maintenance Terjadwal Hosting — Jumat, 21:00 WIB',
                'Scheduled Hosting Maintenance — Friday, 21:00 WIB'
              )}
            </p>
            <p className="mt-1 text-teal-muted">
              {t(
                'Estimasi 4 jam untuk pembaruan keamanan kernel CloudLinux OS pada klaster Shared Hosting IIX.',
                'Estimated 4 hours for CloudLinux OS kernel security updates on the Shared Hosting IIX cluster.'
              )}
            </p>
          </div>
        )}

        {issueTab === 'resolved' && (
          <ul className="mt-3 space-y-2 text-[13px] text-teal">
            <li className="rounded-[12px] bg-blush px-4 py-2.5">
              ✓ <strong>{t('21 Sep', 'Sep 21st')}</strong> —{' '}
              {t('Upgrade RAM Server Hosting IIX (Selesai)', 'Hosting IIX Server RAM Upgrade (Resolved)')}
            </li>
            <li className="rounded-[12px] bg-blush px-4 py-2.5">
              ✓ <strong>{t('13 Sep', 'Sep 13th')}</strong> —{' '}
              {t('Maintenance Upgrade RAM CloudLinux IIX (Selesai)', 'CloudLinux IIX RAM Upgrade Maintenance (Resolved)')}
            </li>
            <li className="rounded-[12px] bg-blush px-4 py-2.5">
              ✓ <strong>{t('3 Sep', 'Sep 3rd')}</strong> —{' '}
              {t(
                'Pembaruan Sertifikat AutoSSL Klaster Hosting (Selesai)',
                'Hosting Cluster AutoSSL Certificate Renewal (Resolved)'
              )}
            </li>
            <li className="rounded-[12px] bg-blush px-4 py-2.5">
              ✓ <strong>{t('24 Agu', 'Aug 24th')}</strong> —{' '}
              {t(
                'Optimalisasi Jaringan Uplink 1Gbps Proxmox VPS Virtualizor (Selesai)',
                'Proxmox VPS Virtualizor 1Gbps Uplink Network Optimization (Resolved)'
              )}
            </li>
          </ul>
        )}
      </section>
    </PageShell>
  )
}

/**
 * Matches Figma Page FIX V6 Screens `28 Affiliates (Before Login)` &
 * `29 Affiliates (After Login — Realtime Statistics)`.
 */
export function AffiliatesPage() {
  const { currentUser, role, t, formatPrice, showToast } = useHostuner()
  const [activeSection, setActiveSection] = useState<'overview' | 'referrals' | 'withdrawal'>('overview')
  const [withdrawModalOpen, setWithdrawModalOpen] = useState(false)
  const [remoteAffiliate, setRemoteAffiliate] = useState<AffiliateSummary | null>(null)
  const [localWithdrawRequested, setLocalWithdrawRequested] = useState(false)
  const [isSubmittingWithdraw, setIsSubmittingWithdraw] = useState(false)

  useEffect(() => {
    if (!isBackendApiEnabled() || role === 'guest' || !currentUser) return
    let active = true
    void hostunerBackendApi.portal.getAffiliateSummary().then((res) => {
      if (active && res.success && res.data) {
        setRemoteAffiliate(res.data)
      }
    })
    return () => {
      active = false
    }
  }, [role, currentUser])

  if (role === 'guest' || !currentUser) {
    return (
      <RestrictedPageGate
        pageName={t('Afiliasi', 'Affiliates')}
        returnPath="/affiliates"
        description={t(
          'Pantau statistik klik, pendaftaran referral, dan komisi afiliasi Hostuner dari akun Client Anda.',
          'Monitor click statistics, referral signups, and Hostuner affiliate commissions from your Client account.'
        )}
      />
    )
  }

  const isSeedAffiliateAccount = currentUser.email.toLowerCase() === 'budi@sman1solo.sch.id'
  const affiliateClicks = remoteAffiliate ? remoteAffiliate.clicks : isSeedAffiliateAccount ? 348 : 0
  const affiliateSignups = remoteAffiliate ? remoteAffiliate.signups : isSeedAffiliateAccount ? 12 : 0
  const affiliateBalanceIdr = remoteAffiliate
    ? remoteAffiliate.availableBalanceIdr
    : isSeedAffiliateAccount
      ? 450000
      : 0
  const referralLink =
    remoteAffiliate?.referralLink ??
    `https://hostuner.yoshiworks.web.id/register?ref=HOSTUNER-AFF-${107 + currentUser.id}`
  const withdrawalRequested =
    remoteAffiliate ? remoteAffiliate.withdrawalStatus === 'requested' : localWithdrawRequested
  const commissions = remoteAffiliate
    ? remoteAffiliate.commissions
    : isSeedAffiliateAccount
      ? [
          {
            id: 1,
            dateLabel: '12 Okt 2026',
            productLabel: 'Hosting Pro (Annually)',
            orderAmountIdr: 360000,
            commissionAmountIdr: 36000,
            status: 'Active' as const,
          },
          {
            id: 2,
            dateLabel: '04 Okt 2026',
            productLabel: 'Proxmox VPS M 4.4',
            orderAmountIdr: 250000,
            commissionAmountIdr: 25000,
            status: 'Active' as const,
          },
        ]
      : []

  async function handleConfirmWithdrawal() {
    if (isSubmittingWithdraw) return
    if (isBackendApiEnabled()) {
      setIsSubmittingWithdraw(true)
      try {
        const res = await hostunerBackendApi.portal.requestAffiliateWithdrawal()
        if (!res.success || !res.data) {
          showToast(res.message, 'error')
          return
        }
        setRemoteAffiliate(res.data)
        setWithdrawModalOpen(false)
        showToast(res.message)
      } finally {
        setIsSubmittingWithdraw(false)
      }
      return
    }
    setLocalWithdrawRequested(true)
    setWithdrawModalOpen(false)
    showToast(
      t(
        'Permintaan pencairan komisi afiliasi berhasil dikirim!',
        'Affiliate commission withdrawal request submitted successfully!'
      )
    )
  }

  const menuItems: SidebarItemConfig[] = [
    {
      label: t('Ringkasan Afiliasi', 'Affiliate Overview'),
      iconName: 'star-filled',
      active: activeSection === 'overview',
      onClick: () => setActiveSection('overview'),
    },
    {
      label: t('Riwayat Referral', 'Referrals History'),
      badge: affiliateSignups,
      active: activeSection === 'referrals',
      onClick: () => setActiveSection('referrals'),
    },
    {
      label: t('Ajukan Pencairan', 'Request Withdrawal'),
      iconName: 'credit-card',
      active: activeSection === 'withdrawal',
      onClick: () => setActiveSection('withdrawal'),
    },
  ]

  function handleCopyReferral() {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      void navigator.clipboard.writeText(referralLink)
    }
    showToast(
      t('Tautan referral afiliasi berhasil disalin!', 'Affiliate referral link copied to clipboard!'),
      'info'
    )
  }

  return (
    <PageShell
      sidebar={
        <SupportSidebar
          topCard={<SidebarCardSection title={t('Menu Afiliasi', 'Affiliate Menu')} items={menuItems} />}
        />
      }
    >
      <BreadcrumbBackBar
        backTo="/client"
        backLabel={t('← Kembali', '← Back')}
        segments={[{ label: t('Beranda', 'Portal Home'), to: '/' }, { label: t('Afiliasi', 'Affiliates') }]}
      />

      <header>
        <h1 className="text-[24px] font-bold tracking-wide text-teal uppercase md:text-[26px]">
          {t('Afiliasi — Statistik Realtime', 'Affiliates — Realtime Statistics')}
        </h1>
      </header>

      {/* Referral Link Blush Card (Figma 29) */}
      <section className="rounded-[20px] border border-salmon-border bg-hero-blush p-6 shadow-soft">
        <p className="text-[15px] font-bold text-teal">{t('Tautan Referral Unik Anda', 'Your Unique Referral Link')}</p>
        <p className="mt-1.5 break-all text-[15px] font-bold text-coral">{referralLink}</p>
        <button
          type="button"
          onClick={handleCopyReferral}
          className="mt-4 rounded-full bg-teal px-6 py-2.5 text-[13px] font-semibold text-white transition-opacity hover:opacity-90"
        >
          {t('Salin Tautan Referral', 'Copy Referral Link')}
        </button>
      </section>

      {/* 3 KPI Stat Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-[18px] border border-border-soft bg-white p-5 text-center shadow-soft">
          <p className="text-[28px] font-bold text-coral">{affiliateClicks}</p>
          <p className="mt-1 text-[13px] font-bold text-teal">{t('Klik', 'Clicks')}</p>
        </div>
        <div className="rounded-[18px] border border-border-soft bg-white p-5 text-center shadow-soft">
          <p className="text-[28px] font-bold text-coral">{affiliateSignups}</p>
          <p className="mt-1 text-[13px] font-bold text-teal">{t('Pendaftaran', 'Signups')}</p>
        </div>
        <div className="rounded-[18px] border border-border-soft bg-white p-5 text-center shadow-soft">
          <p className="text-[26px] font-bold text-coral">{formatPrice(affiliateBalanceIdr)}</p>
          <p className="mt-1 text-[13px] font-bold text-teal">{t('Saldo Tersedia', 'Available Balance')}</p>
        </div>
      </div>

      {/* Referrals & Withdrawal Card */}
      <section className="rounded-[20px] border border-salmon-border bg-white p-6 shadow-soft">
        <h2 className="text-[17px] font-bold text-teal">
          {t('Referral Anda (Komisi Hosting & VPS)', 'Your Referrals (Hosting & VPS Commissions)')}
        </h2>
        {commissions.length > 0 ? (
          <div className="mt-4 space-y-2.5 text-[13px] text-teal">
            {commissions.map((comm) => (
              <div
                key={comm.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] bg-blush px-4 py-3"
              >
                <span>
                  <strong>{comm.dateLabel}</strong> • {comm.productLabel} • {formatPrice(comm.orderAmountIdr)}
                </span>
                <span className="font-bold text-green-cta">
                  {t('Komisi:', 'Commission:')} {formatPrice(comm.commissionAmountIdr)} •{' '}
                  {comm.status === 'Active' ? t('Aktif', 'Active') : comm.status}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-4 rounded-[12px] bg-blush px-4 py-4 text-[13px] text-teal-muted">
            {t(
              'Belum ada transaksi referral untuk akun Anda. Bagikan tautan referral unik di atas untuk mulai memperoleh komisi 10% pada setiap pendaftaran layanan Hosting & VPS.',
              'No referral transactions on your account yet. Share your unique referral link above to start earning a 10% commission on every Hosting & VPS signup.'
            )}
          </p>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-3">
          {withdrawalRequested ? (
            <span className="rounded-full bg-green-soft px-4 py-2 text-[12px] font-bold text-green-cta">
              {t(
                `✓ Permintaan pencairan saldo ${formatPrice(affiliateBalanceIdr)} sedang diproses tim Billing.`,
                `✓ Withdrawal request for ${formatPrice(affiliateBalanceIdr)} is being processed by our Billing team.`
              )}
            </span>
          ) : (
            <button
              type="button"
              disabled={affiliateBalanceIdr <= 0 || isSubmittingWithdraw}
              onClick={() => setWithdrawModalOpen(true)}
              className="rounded-full bg-green-cta px-6 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-green-cta-hover disabled:cursor-not-allowed disabled:opacity-45"
            >
              {t('Ajukan Pencairan', 'Request Withdrawal')}
            </button>
          )}
        </div>
      </section>

      <ConfirmModal
        open={withdrawModalOpen}
        title={t('Ajukan Pencairan Saldo Afiliasi?', 'Request Affiliate Balance Withdrawal?')}
        description={t(
          `Saldo tersedia sebesar ${formatPrice(affiliateBalanceIdr)} akan diajukan untuk pencairan ke rekening/e-wallet terdaftar atas nama ${currentUser.name}.`,
          `Your available balance of ${formatPrice(affiliateBalanceIdr)} will be requested for payout to the registered bank account/e-wallet under ${currentUser.name}.`
        )}
        confirmLabel={t('Ya, Ajukan Pencairan', 'Yes, Request Withdrawal')}
        cancelLabel={t('Batal', 'Cancel')}
        tone="green"
        onConfirm={() => {
          void handleConfirmWithdrawal()
        }}
        onCancel={() => setWithdrawModalOpen(false)}
      />
    </PageShell>
  )
}

/**
 * Matches Figma Page FIX V6 Screens `30 My Support Tickets (Before Login)` &
 * `31 My Support Tickets (After Login — Authenticated View)`.
 */
export function AdminTicketsPage() {
  const { t } = useHostuner()
  return (
    <AdminAccessGuard
      breadcrumbs={[{ label: 'Admin Portal', to: '/admin' }, { label: t('Kelola Tiket', 'Manage Tickets') }]}
      backTo="/admin"
      returnPath="/admin/tickets"
    >
      <TicketsPage adminView />
    </AdminAccessGuard>
  )
}

type ContactTicket = Omit<ContactMessage, 'id'> & { id: string; department: 'Contact Us'; status: null }
type TicketCategory = SupportTicketItem['department'] | ContactTicket['department']

export function TicketsPage({ adminView = false }: { adminView?: boolean }) {
  const { state, role, currentUser, t, updateTicketStatus, showToast } = useHostuner()
  const [statusFilter, setStatusFilter] = useState<'All' | SupportTicketItem['status']>('All')
  const [categoryFilter, setCategoryFilter] = useState<'All' | TicketCategory>('All')
  const [contactTickets, setContactTickets] = useState<ContactTicket[]>([])
  const [contactsLoading, setContactsLoading] = useState(() => adminView && isBackendApiEnabled())
  const [contactsError, setContactsError] = useState(false)
  const [expandedTicketId, setExpandedTicketId] = useState<string | null>(null)
  const [updatingTicketId, setUpdatingTicketId] = useState<string | null>(null)

  useEffect(() => {
    if (!adminView || role !== 'admin' || !isBackendApiEnabled()) return

    let active = true
    void hostunerBackendApi.content.listContactMessages().then((result) => {
      if (!active) return
      setContactsLoading(false)
      if (!result.success || !result.data) {
        setContactsError(true)
        return
      }

      setContactTickets(result.data.map((message) => ({
        ...message,
        id: `contact-${message.id}`,
        department: 'Contact Us',
        status: null,
      })))
    })

    return () => { active = false }
  }, [adminView, role])

  if (role === 'guest' || !currentUser) {
    return (
      <RestrictedPageGate
        pageName={t('Tiket Dukungan Saya', 'My Support Tickets')}
        returnPath="/tickets"
        description={t(
          'Lihat riwayat tiket bantuan teknis dan konfirmasi pembayaran QRIS akun Anda setelah login.',
          'View your technical support ticket history and QRIS payment confirmations after logging in.'
        )}
      />
    )
  }

  const userTickets: (SupportTicketItem | ContactTicket)[] =
    adminView && role === 'admin'
      ? [...state.tickets, ...contactTickets].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      : state.tickets.filter(
          (ticket) => ticket.userId ? ticket.userId === currentUser.id : ticket.userEmail?.toLowerCase() === currentUser.email.toLowerCase()
        )

  const categoryTickets = categoryFilter === 'All'
    ? userTickets
    : userTickets.filter((ticket) => ticket.department === categoryFilter)
  const openCount = categoryTickets.filter((ticket) => ticket.status === 'Open').length
  const answeredCount = categoryTickets.filter((ticket) => ticket.status === 'Answered').length
  const replyCount = categoryTickets.filter((ticket) => ticket.status === 'Customer-Reply').length
  const closedCount = categoryTickets.filter((ticket) => ticket.status === 'Closed').length

  const filteredTickets =
    statusFilter === 'All'
      ? categoryTickets
      : categoryTickets.filter((ticket) => ticket.status === statusFilter)

  function formatTicketStatus(status: SupportTicketItem['status']): string {
    if (status === 'Open') return t('Terbuka', 'Open')
    if (status === 'Answered') return t('Dijawab', 'Answered')
    if (status === 'Customer-Reply') return t('Balasan Pelanggan', 'Customer-Reply')
    return t('Ditutup', 'Closed')
  }

  function formatTicketDepartment(dept: TicketCategory): string {
    if (dept === 'Contact Us') return 'Contact Us'
    return dept === 'Konfirmasi Pembayaran'
      ? t('Konfirmasi Pembayaran', 'Payment Confirmation')
      : t('Dukungan Teknis', 'Support')
  }

  const filterItems: SidebarItemConfig[] = [
    {
      label: t('Semua Tiket', 'All Tickets'),
      badge: categoryTickets.length,
      active: statusFilter === 'All',
      onClick: () => setStatusFilter('All'),
    },
    { label: t('Terbuka', 'Open'), badge: openCount, active: statusFilter === 'Open', onClick: () => setStatusFilter('Open') },
    { label: t('Dijawab', 'Answered'), badge: answeredCount, active: statusFilter === 'Answered', onClick: () => setStatusFilter('Answered') },
    {
      label: t('Balasan Pelanggan', 'Customer-Reply'),
      badge: replyCount,
      active: statusFilter === 'Customer-Reply',
      onClick: () => setStatusFilter('Customer-Reply'),
    },
    { label: t('Ditutup', 'Closed'), badge: closedCount, active: statusFilter === 'Closed', onClick: () => setStatusFilter('Closed') },
  ]

  function statusBadgeClass(status: SupportTicketItem['status']): string {
    if (status === 'Open') return 'bg-green-soft text-green-cta'
    if (status === 'Answered') return 'bg-salmon-tint text-coral'
    if (status === 'Customer-Reply') return 'bg-mint-strip text-teal'
    return 'bg-blush text-teal-muted border border-border-soft'
  }

  async function changeStatus(id: string, status: 'Answered' | 'Closed') {
    setUpdatingTicketId(id)
    try {
      const result = await updateTicketStatus(id, status)
      showToast(result.message, result.success ? 'success' : 'error')
    } finally {
      setUpdatingTicketId(null)
    }
  }

  const content = (
    <>
      {!adminView && <BreadcrumbBackBar
        backTo="/client"
        backLabel={t('← Kembali', '← Back')}
        segments={[
          { label: t('Beranda', 'Portal Home'), to: '/' },
          { label: t('Tiket Dukungan Saya', 'My Support Tickets') },
        ]}
      />}

      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[24px] font-bold tracking-wide text-teal uppercase md:text-[26px]">
          {adminView ? t('Kelola Tiket Pelanggan', 'Manage Customer Tickets') : t('Tiket Dukungan Saya', 'My Support Tickets')}
        </h1>
        {!adminView && <Link
          to={role === 'admin' ? '/admin/tickets' : '/tickets/open'}
          className="rounded-full bg-coral px-6 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-coral-hover"
        >
          {role === 'admin' ? t('Kelola Tiket Pelanggan', 'Manage Customer Tickets') : t('+ Buka Tiket', '+ Open Ticket')}
        </Link>}
      </header>

      <section className="rounded-[20px] border border-salmon-border bg-white p-6 shadow-soft">
        <h2 className="text-[17px] font-bold text-teal">
          {t(`Daftar Tiket (${filteredTickets.length})`, `Tickets (${filteredTickets.length})`)}
        </h2>
        {adminView && (
          <div className="mt-3 space-y-3">
            <label className="flex flex-wrap items-center gap-2 text-[13px] font-semibold text-teal">
              {t('Kategori', 'Category')}
              <select
                value={categoryFilter}
                onChange={(event) => {
                  const category = event.target.value as 'All' | TicketCategory
                  setCategoryFilter(category)
                  if (category === 'Contact Us') setStatusFilter('All')
                }}
                className="rounded-lg border border-salmon-border bg-white px-3 py-1.5 text-[13px] text-teal"
              >
                <option value="All">{t('Semua kategori', 'All categories')}</option>
                <option value="Support">{formatTicketDepartment('Support')}</option>
                <option value="Konfirmasi Pembayaran">{formatTicketDepartment('Konfirmasi Pembayaran')}</option>
                <option value="Contact Us">{formatTicketDepartment('Contact Us')}</option>
              </select>
            </label>
            {categoryFilter !== 'Contact Us' && <div className="flex flex-wrap gap-2">
              {filterItems.map((filter) => (
                <button key={filter.label} type="button" onClick={filter.onClick} aria-pressed={filter.active}
                  className={`rounded-full px-3 py-1.5 text-[12px] font-semibold ${filter.active ? 'bg-coral text-white' : 'bg-blush text-teal'}`}>
                  {filter.label} ({filter.badge})
                </button>
              ))}
            </div>}
          </div>
        )}

        {contactsLoading && <p role="status" className="mt-3 text-[13px] text-teal-muted">
          {t('Memuat pesan Contact Us…', 'Loading Contact Us messages…')}
        </p>}
        {contactsError && <p role="alert" className="mt-3 text-[13px] text-coral">
          {t('Pesan Contact Us gagal dimuat. Muat ulang halaman untuk mencoba lagi.', 'Could not load Contact Us messages. Reload the page to try again.')}
        </p>}

        {filteredTickets.length === 0 ? (
          <div className="mt-4 rounded-[14px] bg-blush p-6 text-center text-[13px] text-teal-muted">
            {t('Tidak ada tiket yang cocok dengan filter.', 'No tickets match the selected filters.')}
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {filteredTickets.map((ticket) => {
              const expanded = expandedTicketId === ticket.id
              const isContact = ticket.department === 'Contact Us'
              return (
                <article
                  key={ticket.id}
                  className="overflow-hidden rounded-[14px] border border-salmon-border/70 bg-blush"
                >
                  <button
                    type="button"
                    aria-expanded={expanded}
                    onClick={() => setExpandedTicketId((prev) => (prev === ticket.id ? null : ticket.id))}
                    className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-salmon-tint/40"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-bold text-teal">
                        {!isContact && `${ticket.ticketNumber} • `}[{formatTicketDepartment(ticket.department)}] {ticket.subject}
                      </p>
                      <p className="mt-0.5 text-[11px] text-teal-muted">
                        {t('Dibuat:', 'Created:')} {ticket.createdAt}
                      </p>
                    </div>
                    {isContact ? (
                      <span className="rounded-full bg-mint-strip px-3.5 py-1 text-[11px] font-bold text-teal">
                        {t('Pesan Publik', 'Pre-Sales')}
                      </span>
                    ) : (
                      <span className={`rounded-full px-3.5 py-1 text-[11px] font-bold ${statusBadgeClass(ticket.status)}`}>
                        {formatTicketStatus(ticket.status)}
                      </span>
                    )}
                  </button>

                  {expanded && (
                    <div className="border-t border-border-soft bg-white px-4 py-3.5 text-[13px] leading-relaxed text-charcoal">
                      <p>{ticket.message}</p>
                      {isContact && (
                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                          <p className="text-teal-muted">{ticket.name} · {ticket.email}</p>
                          <a
                            href={`mailto:${encodeURIComponent(ticket.email)}?subject=${encodeURIComponent(`Re: ${ticket.subject}`)}`}
                            className="inline-flex items-center rounded-full border border-salmon-border bg-blush px-3.5 py-1 text-[12px] font-semibold text-teal transition-colors hover:bg-salmon-tint hover:text-coral"
                          >
                            {t('Balas via Email →', 'Reply via Email →')}
                          </a>
                        </div>
                      )}
                      {!isContact && adminView && ticket.userEmail && <p className="mt-2 text-teal-muted">{ticket.userEmail}</p>}
                      {!isContact && ticket.hasAttachment && isBackendApiEnabled() && (
                        <a href={hostunerBackendApi.tickets.getAttachmentUrl(ticket.numericId ?? ticket.id)}
                          target="_blank" rel="noreferrer" className="mt-3 inline-block font-semibold text-coral hover:underline">
                          {t('Lihat Lampiran', 'View Attachment')}
                        </a>
                      )}
                      {!isContact && ticket.invoiceNumber && (
                        <div className="mt-3">
                          <Link
                            to={`/checkout/invoice/${encodeURIComponent(ticket.invoiceNumber)}`}
                            className="text-[12px] font-bold text-coral hover:underline"
                          >
                            {t(`Lihat Invoice #${ticket.invoiceNumber} →`, `View Invoice #${ticket.invoiceNumber} →`)}
                          </Link>
                        </div>
                      )}
                      {!isContact && adminView && ticket.status !== 'Closed' && (
                        <div className="mt-3 flex flex-wrap gap-2">
                          {ticket.status !== 'Answered' && (
                            <button type="button" disabled={updatingTicketId !== null}
                              onClick={() => void changeStatus(ticket.id, 'Answered')}
                              className="rounded-full bg-green-cta px-3 py-1.5 font-semibold text-white disabled:opacity-50">
                              {t('Tandai Dijawab', 'Mark as Answered')}
                            </button>
                          )}
                          <button type="button" disabled={updatingTicketId !== null}
                            onClick={() => void changeStatus(ticket.id, 'Closed')}
                            className="rounded-full border border-border-soft px-3 py-1.5 font-semibold text-teal disabled:opacity-50">
                            {t('Tutup Tiket', 'Close Ticket')}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        )}
      </section>
    </>
  )
  if (adminView) return <div className="space-y-4">{content}</div>
  return (
    <PageShell sidebar={<SupportSidebar activeSupportKey="tickets" topCard={<SidebarCardSection title={t('Filter Tampilan', 'View Filter')} items={filterItems} />} />}>
      {content}
    </PageShell>
  )
}

/**
 * Matches Figma Page FIX V6 Screen `32 — Open Ticket (Support & Konfirmasi Pembayaran)`.
 * Keeps Captcha strictly on Auth pages per user's Auth-Only Captcha rule.
 */
export function OpenTicketPage() {
  const [searchParams] = useSearchParams()
  const { role, currentUser, language, t, submitTicket } = useHostuner()

  const prefilledInvoice = (searchParams.get('invoice') ?? '').trim()
  const initialDept: SupportTicketItem['department'] =
    prefilledInvoice || searchParams.get('department') === 'payment'
      ? 'Konfirmasi Pembayaran'
      : 'Support'

  const [department, setDepartment] = useState<SupportTicketItem['department']>(initialDept)
  const [name, setName] = useState(currentUser?.name ?? '')
  const [email, setEmail] = useState(currentUser?.email ?? '')
  const [invoiceNumber, setInvoiceNumber] = useState(prefilledInvoice)
  const [subject, setSubject] = useState(
    prefilledInvoice
      ? t(
          `Konfirmasi Pembayaran QRIS Invoice #${prefilledInvoice}`,
          `QRIS Payment Confirmation for Invoice #${prefilledInvoice}`
        )
      : ''
  )
  const [message, setMessage] = useState('')
  const [attachmentName, setAttachmentName] = useState<string>('')
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errors, setErrors] = useState<Record<string, string | undefined>>({})
  const [createdTicketNumber, setCreatedTicketNumber] = useState<string | null>(null)
  const hydratedUserIdRef = useRef<number | null>(currentUser?.id ?? null)

  useEffect(() => {
    if (!currentUser) {
      hydratedUserIdRef.current = null
      return
    }
    if (hydratedUserIdRef.current !== currentUser.id) {
      hydratedUserIdRef.current = currentUser.id
      setName(currentUser.name ?? '')
      setEmail(currentUser.email ?? '')
    }
  }, [currentUser])

  const isPaymentDepartment = department === 'Konfirmasi Pembayaran'

  if (role === 'admin') {
    return (
      <PageShell>
        <Link to="/admin/tickets" className="font-semibold text-coral hover:underline">
          {t('Kelola Tiket Pelanggan →', 'Manage Customer Tickets →')}
        </Link>
      </PageShell>
    )
  }

  if (role === 'guest' || !currentUser) {
    const querySuffix = searchParams.toString()
    const targetPath = querySuffix ? `/tickets/open?${querySuffix}` : '/tickets/open'
    return (
      <RestrictedPageGate
        pageName={t('Buka Tiket', 'Open Ticket')}
        returnPath={targetPath}
        description={t(
          'Silakan login terlebih dahulu untuk membuka tiket bantuan teknis atau mengirimkan konfirmasi pembayaran QRIS Statis Anda.',
          'Please log in first to open a technical support ticket or submit your Static QRIS payment confirmation.'
        )}
      />
    )
  }

  const departmentItems: SidebarItemConfig[] = [
    {
      label: t('Dukungan Teknis (Support)', 'Support (Technical)'),
      iconName: 'spanner',
      active: department === 'Support',
      onClick: () => setDepartment('Support'),
    },
    {
      label: t('Konfirmasi Pembayaran', 'Payment Confirmation'),
      iconName: 'credit-card',
      active: department === 'Konfirmasi Pembayaran',
      onClick: () => setDepartment('Konfirmasi Pembayaran'),
    },
  ]

  function clearErr(key: string) {
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: undefined }))
  }

  async function handleTicketSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (isSubmitting) return
    const next: Record<string, string | undefined> = {}

    if (!name.trim()) next.name = t('Nama pengirim wajib diisi.', 'Sender name is required.')
    if (!email.trim() || !isValidEmail(email)) {
      next.email = t('Alamat email valid wajib diisi.', 'A valid email address is required.')
    }
    if (!subject.trim()) next.subject = t('Subjek tiket wajib diisi.', 'Ticket subject is required.')
    if (isPaymentDepartment && !invoiceNumber.trim()) {
      next.invoiceNumber = t('Nomor invoice wajib diisi untuk konfirmasi pembayaran.', 'Invoice number is required for payment confirmation.')
    }
    if (message.trim().length < 10) {
      next.message = t(
        'Isi pesan minimal 10 karakter agar tim kami dapat membantu.',
        'Message must be at least 10 characters so our team can assist you.'
      )
    }
    const attachmentErr = validateTicketAttachment(attachmentFile, isPaymentDepartment, language)
    if (attachmentErr) {
      next.attachment = attachmentErr
    }

    if (Object.values(next).some(Boolean)) {
      setErrors(next)
      return
    }

    const fullMessage = attachmentName
      ? `${message.trim()}\n[${t('Lampiran', 'Attachment')}: ${attachmentName}]`
      : message.trim()

    setIsSubmitting(true)
    try {
      const res = await submitTicket({
        department,
        subject: subject.trim(),
        message: fullMessage,
        invoiceNumber: invoiceNumber.trim() || undefined,
        userEmail: email.trim().toLowerCase(),
        attachmentFile,
      })

      if (res.success && res.data) {
        setCreatedTicketNumber(res.data.ticketNumber)
        setErrors({})
      } else if (!res.success) {
        setErrors(res.errors ?? { message: res.message })
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <PageShell
      sidebar={
        <SupportSidebar
          activeSupportKey="open-ticket"
          topCard={<SidebarCardSection title={t('Departemen', 'Departments')} items={departmentItems} />}
        />
      }
    >
      <BreadcrumbBackBar
        backTo="/tickets"
        backLabel={t('← Kembali', '← Back')}
        segments={[
          { label: t('Beranda', 'Portal Home'), to: '/' },
          { label: t('Tiket', 'Tickets'), to: '/tickets' },
          { label: t('Buka Tiket', 'Open Ticket') },
        ]}
      />

      <header>
        <h1 className="text-[26px] font-bold tracking-wide text-teal uppercase md:text-[28px]">
          {t('Buka Tiket', 'Open Ticket')}
        </h1>
        <p className="mt-1 text-[13px] text-teal-muted">
          {t(
            'Kirim pertanyaan teknis Hosting/VPS atau konfirmasi bukti scan QRIS Statis Anda kepada tim Hostuner.',
            'Submit a Hosting/VPS technical support inquiry or upload your Static QRIS payment proof to the Hostuner team.'
          )}
        </p>
      </header>

      {createdTicketNumber ? (
        <section className="rounded-[20px] border border-green-cta bg-green-soft p-6 shadow-soft">
          <h2 className="text-[20px] font-bold text-green-cta">
            {t(
              `✓ Tiket ${createdTicketNumber} Berhasil Dikirim!`,
              `✓ Ticket ${createdTicketNumber} Submitted Successfully!`
            )}
          </h2>
          <p className="mt-2 text-[13px] leading-relaxed text-charcoal">
            {t('Tim ', 'The Hostuner ')}
            <strong>
              {department === 'Konfirmasi Pembayaran'
                ? t('Konfirmasi Pembayaran', 'Payment Confirmation')
                : t('Dukungan Teknis', 'Support')}
            </strong>
            {t(' Hostuner telah menerima laporan Anda untuk subjek ', ' team has received your ticket regarding ')}
            <strong>&quot;{subject}&quot;</strong>
            {t(' dan akan segera menindaklanjuti.', ' and will follow up shortly.')}
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              to="/tickets"
              className="rounded-full bg-teal px-6 py-2.5 text-[13px] font-semibold text-white hover:opacity-90"
            >
              {t('Lihat Daftar Tiket Saya →', 'View My Tickets →')}
            </Link>
            <button
              type="button"
              onClick={() => {
                setCreatedTicketNumber(null)
                setSubject('')
                setMessage('')
                setAttachmentName('')
                setAttachmentFile(null)
              }}
              className="rounded-full border border-border-soft bg-white px-5 py-2.5 text-[13px] font-semibold text-teal"
            >
              {t('Buat Tiket Baru Lainnya', 'Create Another Ticket')}
            </button>
          </div>
        </section>
      ) : (
        <form
          onSubmit={handleTicketSubmit}
          className="space-y-4 rounded-[20px] border border-salmon-border bg-white p-6 shadow-soft"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="ticket-name" className="block text-[12px] font-bold text-teal">
                {t('Nama', 'Name')}
              </label>
              <div className="mt-1.5 flex items-center gap-2 rounded-[12px] border border-border-soft bg-input-bg px-3.5 py-2.5 focus-within:border-salmon focus-within:bg-white">
                <FigmaIcon name="user-filled" size={15} className="text-teal-muted" />
                <input
                  id="ticket-name"
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value)
                    clearErr('name')
                  }}
                  placeholder={t('Masukkan nama Anda', 'Enter your name')}
                  className="w-full bg-transparent text-[13px] text-charcoal placeholder:text-teal-muted focus:outline-none"
                />
              </div>
              <FieldError message={errors.name} />
            </div>

            <div>
              <label htmlFor="ticket-email" className="block text-[12px] font-bold text-teal">
                {t('Alamat Email', 'Email Address')}
              </label>
              <div className="mt-1.5 flex items-center gap-2 rounded-[12px] border border-border-soft bg-input-bg px-3.5 py-2.5 focus-within:border-salmon focus-within:bg-white">
                <FigmaIcon name="at" size={15} className="text-teal-muted" />
                <input
                  id="ticket-email"
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value)
                    clearErr('email')
                  }}
                  placeholder={t('Masukkan email Anda', 'Enter your email')}
                  className="w-full bg-transparent text-[13px] text-charcoal placeholder:text-teal-muted focus:outline-none"
                />
              </div>
              <FieldError message={errors.email} />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="ticket-dept" className="block text-[12px] font-bold text-teal">
                {t('Departemen', 'Department')}
              </label>
              <select
                id="ticket-dept"
                value={department}
                onChange={(e) => {
                  setDepartment(e.target.value as SupportTicketItem['department'])
                  clearErr('attachment')
                }}
                className="mt-1.5 w-full rounded-[12px] border border-border-soft bg-input-bg px-4 py-2.5 text-[13px] font-medium text-teal focus:border-salmon focus:bg-white focus:outline-none"
              >
                <option value="Konfirmasi Pembayaran">
                  {t('Konfirmasi Pembayaran (QRIS)', 'Payment Confirmation (QRIS)')}
                </option>
                <option value="Support">{t('Dukungan Teknis (Support)', 'Support (Technical)')}</option>
              </select>
            </div>

            <div>
              <label htmlFor="ticket-invoice" className="block text-[12px] font-bold text-teal">
                {isPaymentDepartment ? t('Nomor Invoice', 'Invoice Number') : t('Nomor Invoice (Opsional)', 'Invoice Number (Optional)')}
              </label>
              <input
                id="ticket-invoice"
                type="text"
                value={invoiceNumber}
                onChange={(e) => {
                  setInvoiceNumber(e.target.value)
                  clearErr('invoiceNumber')
                }}
                placeholder="#INV-2026-0892"
                className="mt-1.5 w-full rounded-[12px] border border-border-soft bg-input-bg px-4 py-2.5 text-[13px] text-charcoal placeholder:text-teal-muted focus:border-salmon focus:bg-white focus:outline-none"
              />
              <FieldError message={errors.invoiceNumber} />
            </div>
          </div>

          <div>
            <label htmlFor="ticket-subject" className="block text-[12px] font-bold text-teal">
              {t('Subjek', 'Subject')}
            </label>
            <input
              id="ticket-subject"
              type="text"
              value={subject}
              onChange={(e) => {
                setSubject(e.target.value)
                clearErr('subject')
              }}
              placeholder={t(
                'Konfirmasi pembayaran QRIS invoice Hosting IIX...',
                'QRIS payment confirmation for Hosting IIX invoice...'
              )}
              className="mt-1.5 w-full rounded-[12px] border border-border-soft bg-input-bg px-4 py-2.5 text-[13px] text-charcoal placeholder:text-teal-muted focus:border-salmon focus:bg-white focus:outline-none"
            />
            <FieldError message={errors.subject} />
          </div>

          <div>
            <label htmlFor="ticket-message" className="block text-[12px] font-bold text-teal">
              {t('Pesan & Lampiran (.jpg, .png, .pdf, maks. 2 MB)', 'Message & Attachments (.jpg, .png, .pdf, max 2 MB)')}
              {isPaymentDepartment && (
                <span className="ml-1.5 rounded-full bg-salmon-tint px-2 py-0.5 text-[10px] font-bold text-coral">
                  {t('Bukti Bayar Wajib *', 'Payment Proof Required *')}
                </span>
              )}
            </label>
            <textarea
              id="ticket-message"
              rows={4}
              value={message}
              onChange={(e) => {
                setMessage(e.target.value)
                clearErr('message')
              }}
              placeholder={t(
                'Tuliskan detail kendala atau rincian pembayaran QRIS Statis Anda...',
                'Describe your technical issue or Static QRIS payment details...'
              )}
              className="mt-1.5 w-full rounded-[12px] border border-border-soft bg-input-bg px-4 py-2.5 text-[13px] text-charcoal placeholder:text-teal-muted focus:border-salmon focus:bg-white focus:outline-none"
            />
            <FieldError message={errors.message} />

            <div className="mt-2.5 space-y-1.5">
              <div className="flex flex-wrap items-center gap-3 text-[12px]">
                <label
                  className={`cursor-pointer rounded-full border px-4 py-1.5 font-semibold transition-colors ${
                    errors.attachment
                      ? 'border-coral bg-salmon-tint text-coral'
                      : 'border-salmon-border bg-blush text-teal hover:border-coral hover:text-coral'
                  }`}
                >
                  <span>
                    {isPaymentDepartment
                      ? t(
                          'Unggah Bukti Pembayaran QRIS * (.jpg / .png / .pdf)',
                          'Upload QRIS Payment Proof * (.jpg / .png / .pdf)'
                        )
                      : t(
                          'Pilih Lampiran Opsional (.jpg / .png / .pdf)',
                          'Choose Optional Attachment (.jpg / .png / .pdf)'
                        )}
                  </span>
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,.pdf"
                    className="sr-only"
                    onChange={(e) => {
                      const file = e.target.files?.[0] ?? null
                      const fileErr = file ? validateTicketAttachment(file, false, language) : null
                      if (fileErr) {
                        setAttachmentFile(null)
                        setAttachmentName('')
                        setErrors((prev) => ({ ...prev, attachment: fileErr }))
                        e.target.value = ''
                        return
                      }
                      setAttachmentFile(file)
                      setAttachmentName(file ? file.name : '')
                      clearErr('attachment')
                    }}
                  />
                </label>
                {attachmentName && (
                  <span className="font-medium text-green-cta">
                    ✓ {t('Terlampir', 'Attached')}: {attachmentName}
                  </span>
                )}
              </div>
              <FieldError message={errors.attachment} />
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-full bg-teal px-8 py-3 text-[14px] font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-55"
          >
            {isSubmitting ? t('Mengirim Tiket...', 'Submitting Ticket...') : t('Kirim Tiket', 'Submit Ticket')}
          </button>
        </form>
      )}
    </PageShell>
  )
}

/**
 * Matches Figma Page FIX V6 Screen `33 — Contact Us (Pre-Sales Questions)`.
 * Keeps Captcha strictly on Auth pages per user's Auth-Only Captcha rule.
 */
export function ContactUsPage() {
  const { currentUser, t, showToast } = useHostuner()

  const [name, setName] = useState(currentUser?.name ?? '')
  const [email, setEmail] = useState(currentUser?.email ?? '')
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errors, setErrors] = useState<Record<string, string | undefined>>({})
  const [sent, setSent] = useState(false)
  const hydratedContactRef = useRef<number | null>(currentUser?.id ?? null)

  useEffect(() => {
    if (!currentUser) {
      hydratedContactRef.current = null
      return
    }
    if (hydratedContactRef.current !== currentUser.id) {
      hydratedContactRef.current = currentUser.id
      setName(currentUser.name ?? '')
      setEmail(currentUser.email ?? '')
    }
  }, [currentUser])

  function clearErr(key: string) {
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: undefined }))
  }

  async function handleContactSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (isSubmitting) return
    const next: Record<string, string | undefined> = {}

    if (!name.trim()) next.name = t('Nama Anda wajib diisi.', 'Your name is required.')
    if (!email.trim() || !isValidEmail(email)) {
      next.email = t('Alamat email valid wajib diisi.', 'A valid email address is required.')
    }
    if (!subject.trim()) next.subject = t('Subjek pertanyaan wajib diisi.', 'Subject is required.')
    if (message.trim().length < 10) {
      next.message = t('Pesan wajib diisi minimal 10 karakter.', 'Message must be at least 10 characters.')
    }

    if (Object.values(next).some(Boolean)) {
      setErrors(next)
      return
    }

    setIsSubmitting(true)
    try {
      if (isBackendApiEnabled()) {
        const res = await hostunerBackendApi.content.sendContactMessage({
          name: name.trim(),
          email: email.trim(),
          subject: subject.trim(),
          message: message.trim(),
        })
        if (!res.success) {
          showToast(res.message, 'error')
          return
        }
      }
      setErrors({})
      setSent(true)
      showToast(
        t(
          'Pesan pra-penjualan Anda berhasil dikirim ke tim Hostuner!',
          'Your pre-sales message has been sent to the Hostuner team!'
        )
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <PageShell>
      <div className="mx-auto max-w-[920px] space-y-5">
        <BreadcrumbBackBar
          backTo="/"
          backLabel={t('← Kembali', '← Back')}
          segments={[{ label: t('Beranda', 'Portal Home'), to: '/' }, { label: t('Hubungi Kami', 'Contact Us') }]}
        />

        <section className="rounded-[24px] border border-salmon-border bg-white p-6 shadow-soft md:p-9">
          <h1 className="text-[26px] font-bold tracking-wide text-teal uppercase md:text-[28px]">
            {t('Hubungi Kami — Pertanyaan Pra-Penjualan', 'Contact Us — Pre-Sales Questions')}
          </h1>
          <p className="mt-1.5 text-[13px] text-teal-muted">
            {t(
              'Jika Anda memiliki pertanyaan pra-penjualan atau ingin menghubungi kami, silakan gunakan formulir di bawah ini.',
              'If you have any pre-sales questions or want to contact us, please use the form below.'
            )}
          </p>

          {sent ? (
            <div className="mt-6 space-y-4 rounded-[16px] border border-green-cta bg-green-soft p-6">
              <h2 className="text-[18px] font-bold text-green-cta">
                {t('✓ Pesan Berhasil Terkirim', '✓ Message Sent Successfully')}
              </h2>
              <p className="text-[13px] leading-relaxed text-charcoal">
                {t('Terima kasih, ', 'Thank you, ')}
                <strong>{name}</strong>
                {t('. Tim Sales Hostuner telah menerima pertanyaan Anda tentang ', '. The Hostuner Sales team has received your inquiry regarding ')}
                <strong>&quot;{subject}&quot;</strong>
                {t(' dan akan membalas ke ', ' and will reply to ')}
                <strong>{email}</strong>.
              </p>
              <div className="flex flex-wrap gap-3">
                <Link
                  to="/store/hosting-iix"
                  className="rounded-full bg-coral px-6 py-2.5 text-[13px] font-semibold text-white hover:bg-coral-hover"
                >
                  {t('Jelajahi Paket Hosting →', 'Explore Hosting Plans →')}
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setSent(false)
                    setSubject('')
                    setMessage('')
                  }}
                  className="rounded-full border border-border-soft bg-white px-5 py-2.5 text-[13px] font-semibold text-teal"
                >
                  {t('Kirim Pertanyaan Lain', 'Send Another Question')}
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleContactSubmit} className="mt-6 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="contact-name" className="block text-[12px] font-bold text-teal">
                    {t('Nama', 'Name')}
                  </label>
                  <div className="mt-1.5 flex items-center gap-2 rounded-[12px] border border-border-soft bg-input-bg px-3.5 py-2.5 focus-within:border-salmon focus-within:bg-white">
                    <FigmaIcon name="user-filled" size={15} className="text-teal-muted" />
                    <input
                      id="contact-name"
                      type="text"
                      value={name}
                      onChange={(e) => {
                        setName(e.target.value)
                        clearErr('name')
                      }}
                      placeholder={t('Nama Anda', 'Your Name')}
                      className="w-full bg-transparent text-[13px] text-charcoal placeholder:text-teal-muted focus:outline-none"
                    />
                  </div>
                  <FieldError message={errors.name} />
                </div>

                <div>
                  <label htmlFor="contact-email" className="block text-[12px] font-bold text-teal">
                    {t('Alamat Email', 'Email Address')}
                  </label>
                  <div className="mt-1.5 flex items-center gap-2 rounded-[12px] border border-border-soft bg-input-bg px-3.5 py-2.5 focus-within:border-salmon focus-within:bg-white">
                    <FigmaIcon name="at" size={15} className="text-teal-muted" />
                    <input
                      id="contact-email"
                      type="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value)
                        clearErr('email')
                      }}
                      placeholder={t('Email Anda', 'Your Email')}
                      className="w-full bg-transparent text-[13px] text-charcoal placeholder:text-teal-muted focus:outline-none"
                    />
                  </div>
                  <FieldError message={errors.email} />
                </div>
              </div>

              <div>
                <label htmlFor="contact-subject" className="block text-[12px] font-bold text-teal">
                  {t('Subjek', 'Subject')}
                </label>
                <input
                  id="contact-subject"
                  type="text"
                  value={subject}
                  onChange={(e) => {
                    setSubject(e.target.value)
                    clearErr('subject')
                  }}
                  placeholder={t(
                    'Pertanyaan pra-penjualan mengenai Hosting / VPS',
                    'Pre-sales inquiry regarding Hosting / VPS'
                  )}
                  className="mt-1.5 w-full rounded-[12px] border border-border-soft bg-input-bg px-4 py-2.5 text-[13px] text-charcoal placeholder:text-teal-muted focus:border-salmon focus:bg-white focus:outline-none"
                />
                <FieldError message={errors.subject} />
              </div>

              <div>
                <label htmlFor="contact-message" className="block text-[12px] font-bold text-teal">
                  {t('Pesan', 'Message')}
                </label>
                <textarea
                  id="contact-message"
                  rows={4}
                  value={message}
                  onChange={(e) => {
                    setMessage(e.target.value)
                    clearErr('message')
                  }}
                  placeholder={t('Tulis pesan Anda di sini...', 'Write your message here...')}
                  className="mt-1.5 w-full rounded-[12px] border border-border-soft bg-input-bg px-4 py-2.5 text-[13px] text-charcoal placeholder:text-teal-muted focus:border-salmon focus:bg-white focus:outline-none"
                />
                <FieldError message={errors.message} />
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="rounded-full bg-coral px-8 py-3 text-[14px] font-semibold text-white transition-colors hover:bg-coral-hover disabled:cursor-not-allowed disabled:opacity-55"
              >
                {isSubmitting ? t('Mengirim Pesan...', 'Sending Message...') : t('Kirim Pesan', 'Send Message')}
              </button>
            </form>
          )}
        </section>
      </div>
    </PageShell>
  )
}
