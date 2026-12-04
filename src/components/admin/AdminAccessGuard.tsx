import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useHostuner } from '../../context/useHostuner'
import { FigmaIcon } from '../icons/FigmaIcon'
import { PageShell } from '../layout/PageShell'
import { BreadcrumbBackBar, type BreadcrumbSegment } from '../ui/FeedbackStates'

interface AdminAccessGuardProps {
  breadcrumbs: BreadcrumbSegment[]
  backTo?: string
  returnPath: string
  children: ReactNode
}

/**
 * Strict role guard for Tahap 5 Admin Portal routes (`/admin/*`).
 * - Guests and Customers NEVER see `AdminCapsuleNavbar` or `AdminSidebar`
 *   (renders clean public `PageShell` with explicit login prompt).
 * - Zero 1-click admin login bypasses (aligned with Q6 & SRS Role Matrix).
 */
export function AdminAccessGuard({
  breadcrumbs,
  backTo = '/admin',
  returnPath,
  children,
}: AdminAccessGuardProps) {
  const { role, currentUser, t } = useHostuner()

  if (role !== 'admin') {
    const loginUrl = `/login?mode=admin&redirect=${encodeURIComponent(returnPath)}`

    return (
      <PageShell mode="public">
        <div className="space-y-6">
          <BreadcrumbBackBar
            backTo="/"
            backLabel={t('← Kembali', '← Back')}
            segments={[{ label: t('Beranda', 'Home'), to: '/' }, { label: 'Admin Portal' }]}
          />

          <section className="mx-auto max-w-[680px] rounded-[20px] border border-salmon-border bg-white p-6 shadow-soft md:p-8">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-salmon-tint px-3.5 py-1 text-[11px] font-bold tracking-wide text-coral uppercase">
              <FigmaIcon name="lock" size={13} />
              <span>{t('Akses Khusus Administrator', 'Administrator Access Only')}</span>
            </span>

            <h1 className="mt-3 text-[24px] font-bold text-teal">
              {t('Masuk sebagai Administrator Hostuner', 'Sign In as Hostuner Administrator')}
            </h1>

            <p className="mt-2 text-[13px] leading-relaxed text-teal-muted">
              {role === 'customer' && currentUser
                ? t(
                    `Anda sedang masuk sebagai akun Pelanggan (${currentUser.name} — ${currentUser.email}). Halaman manajemen produk, pengguna, konten, dan verifikasi pembayaran QRIS hanya dapat diakses oleh akun Administrator.`,
                    `You are currently signed in as a Customer account (${currentUser.name} — ${currentUser.email}). Product, user, content management, and QRIS payment verification pages can only be accessed by an Administrator account.`
                  )
                : t(
                    'Halaman pengelolaan portal Admin (Overview, Log Activity, CRUD Product, CRUD User, CRUD News & Artikel, dan Pengaturan QRIS) hanya dapat diakses menggunakan akun Administrator yang telah terverifikasi.',
                    'Admin portal management pages (Overview, Log Activity, CRUD Product, CRUD User, CRUD News & Articles, and QRIS Settings) can only be accessed using a verified Administrator account.'
                  )}
            </p>

            <div className="mt-5 rounded-[14px] border border-border-soft bg-blush p-4 text-[12px] text-charcoal">
              <p className="font-semibold text-teal">
                {t('Ringkasan Hak Akses Portal Hostuner:', 'Hostuner Portal Access Summary:')}
              </p>
              <ul className="mt-1.5 space-y-1 text-teal-muted">
                <li>
                  {t(
                    '• Guest: Jelajahi katalog Store, cek domain, dan baca publikasi News/KB.',
                    '• Guest: Browse Store catalog, check domains, and read News/KB publications.'
                  )}
                </li>
                <li>
                  {t(
                    '• Client: Kelola layanan aktif, keranjang belanja, checkout QRIS Statis, dan tiket dukungan.',
                    '• Client: Manage active services, shopping cart, Static QRIS checkout, and support tickets.'
                  )}
                </li>
                <li>
                  {t(
                    '• Administrator: Kelola seluruh data CRUD katalog, akun, konten, log aktivitas, dan konfirmasi pembayaran.',
                    '• Administrator: Manage all catalog CRUD data, accounts, content, activity logs, and payment confirmations.'
                  )}
                </li>
              </ul>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link
                to={loginUrl}
                className="inline-flex items-center gap-2 rounded-full bg-teal px-6 py-2.5 text-[13px] font-semibold text-white transition-opacity hover:opacity-90"
              >
                <FigmaIcon name="lock" size={14} />
                <span>{t('Masuk ke Halaman Login Admin →', 'Go to Admin Login Page →')}</span>
              </Link>
              <Link
                to={role === 'customer' ? '/client' : '/'}
                className="rounded-full border border-border-soft bg-blush px-5 py-2.5 text-[13px] font-semibold text-teal transition-colors hover:border-salmon"
              >
                {role === 'customer'
                  ? t('← Kembali ke Client Area', '← Back to Client Area')
                  : t('← Kembali ke Beranda', '← Back to Home')}
              </Link>
            </div>
          </section>
        </div>
      </PageShell>
    )
  }

  return (
    <PageShell mode="admin">
      <BreadcrumbBackBar backTo={backTo} backLabel={t('← Kembali', '← Back')} segments={breadcrumbs} />
      {children}
    </PageShell>
  )
}
