import { Link } from 'react-router-dom'
import { PageShell } from '../components/layout/PageShell'
import { useHostuner } from '../context/useHostuner'

/**
 * Clean 404 Not Found page matching Hostuner Heritage palette.
 */
export function NotFoundPage() {
  const { t } = useHostuner()

  return (
    <PageShell>
      <section className="mx-auto max-w-[620px] rounded-[24px] border border-salmon-border bg-white px-6 py-12 text-center shadow-soft md:px-10">
        <span className="inline-flex rounded-full bg-salmon-tint px-4 py-1 text-[12px] font-bold tracking-wider text-coral uppercase">
          {t('404 • Halaman Tidak Ditemukan', '404 • Page Not Found')}
        </span>
        <h1 className="mt-4 text-[26px] font-bold text-teal">
          {t('Halaman yang Anda cari tidak tersedia', 'The page you are looking for is unavailable')}
        </h1>
        <p className="mt-2 text-[13px] leading-relaxed text-teal-muted">
          {t(
            'Tautan mungkin sudah dipindahkan atau alamat URL tidak tepat. Silakan kembali ke Beranda atau jelajahi layanan Store Hostuner.',
            'The link may have been moved or the URL may be incorrect. Please return to the Home page or explore Hostuner Store services.'
          )}
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link
            to="/"
            className="rounded-full bg-coral px-6 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-coral-hover"
          >
            {t('Kembali ke Beranda →', 'Back to Home →')}
          </Link>
          <Link
            to="/store/hosting-iix"
            className="rounded-full border border-salmon-border bg-blush px-6 py-2.5 text-[13px] font-semibold text-teal hover:border-salmon"
          >
            {t('Lihat Layanan Hosting', 'View Hosting Services')}
          </Link>
        </div>
      </section>
    </PageShell>
  )
}
