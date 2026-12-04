import { useState } from 'react'
import { FigmaIcon } from '../components/icons/FigmaIcon'
import { SidebarCardSection, SupportSidebar, type SidebarItemConfig } from '../components/layout/HybridSidebar'
import { PageShell } from '../components/layout/PageShell'
import { BreadcrumbBackBar } from '../components/ui/FeedbackStates'
import { useHostuner } from '../context/useHostuner'

type MonthFilter = 'all' | 'September 2026' | 'Agustus 2025' | 'Oktober 2026'

/**
 * Matches Figma Page FIX V6 Screens `03 — Announcements (Main View)` &
 * `04 — Announcements Archive (By Date)`.
 */
export function AnnouncementsPage() {
  const { state, t, showToast } = useHostuner()
  const [selectedMonth, setSelectedMonth] = useState<MonthFilter>('all')
  const [expandedId, setExpandedId] = useState<string | null>(state.announcements[0]?.id ?? null)

  const sepCount = state.announcements.filter((a) => a.monthGroup === 'September 2026').length
  const augCount = state.announcements.filter((a) => a.monthGroup === 'Agustus 2025').length
  const oktCount = state.announcements.filter((a) => a.monthGroup === 'Oktober 2026').length

  const filteredAnnouncements =
    selectedMonth === 'all'
      ? state.announcements
      : state.announcements.filter((a) => a.monthGroup === selectedMonth)

  const formatMonth = (month: string): string => {
    if (month === 'Agustus 2025') return t('Agustus 2025', 'August 2025')
    if (month === 'Oktober 2026') return t('Oktober 2026', 'October 2026')
    return month
  }

  const byDateItems: SidebarItemConfig[] = [
    {
      label: t('Semua Pengumuman', 'All Announcements'),
      badge: state.announcements.length,
      active: selectedMonth === 'all',
      onClick: () => setSelectedMonth('all'),
    },
    {
      label: formatMonth('September 2026'),
      badge: sepCount,
      active: selectedMonth === 'September 2026',
      onClick: () => setSelectedMonth('September 2026'),
    },
    {
      label: formatMonth('Agustus 2025'),
      badge: augCount,
      active: selectedMonth === 'Agustus 2025',
      onClick: () => setSelectedMonth('Agustus 2025'),
    },
    {
      label: formatMonth('Oktober 2026'),
      badge: oktCount,
      active: selectedMonth === 'Oktober 2026',
      onClick: () => setSelectedMonth('Oktober 2026'),
    },
    {
      label: t('Lihat RSS Feed', 'View RSS Feed'),
      iconName: 'satellite-dish',
      onClick: () =>
        showToast(
          t(
            'RSS Feed pengumuman Hostuner aktif (announcements.xml).',
            'Hostuner announcements RSS Feed is active (announcements.xml).'
          ),
          'info'
        ),
    },
  ]

  return (
    <PageShell
      sidebar={
        <SupportSidebar
          activeSupportKey="announcements"
          topCard={<SidebarCardSection title={t('Berdasarkan Tanggal', 'By Date')} items={byDateItems} />}
        />
      }
    >
      <BreadcrumbBackBar
        backTo="/"
        backLabel={t('← Kembali', '← Back')}
        segments={[
          { label: t('Beranda', 'Portal Home'), to: '/' },
          { label: t('Pengumuman', 'Announcements') },
          ...(selectedMonth !== 'all' ? [{ label: formatMonth(selectedMonth) }] : []),
        ]}
      />

      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-[26px] font-bold tracking-wide text-teal uppercase md:text-[28px]">
            {t('Pengumuman', 'Announcements')}
          </h1>
          <p className="mt-0.5 text-[13px] text-teal-muted">
            {selectedMonth === 'all'
              ? t(
                  'Pembaruan pemeliharaan server, peningkatan infrastruktur, dan pengumuman resmi Hostuner.',
                  'Server maintenance updates, infrastructure upgrades, and official Hostuner announcements.'
                )
              : t(
                  `Menampilkan arsip pengumuman bulan ${formatMonth(selectedMonth)}.`,
                  `Showing announcements archive for ${formatMonth(selectedMonth)}.`
                )}
          </p>
        </div>
        {selectedMonth !== 'all' && (
          <button
            type="button"
            onClick={() => setSelectedMonth('all')}
            className="rounded-full border border-salmon-border bg-white px-4 py-1.5 text-[12px] font-semibold text-coral hover:bg-salmon-tint"
          >
            {t('Tampilkan Semua', 'Show All')}
          </button>
        )}
      </header>

      {filteredAnnouncements.length === 0 ? (
        <section className="rounded-[20px] border border-salmon-border bg-white p-8 text-center shadow-soft">
          <h2 className="text-[18px] font-bold text-teal">
            {t(
              `Belum ada pengumuman pada periode ${formatMonth(selectedMonth)}`,
              `No announcements found for ${formatMonth(selectedMonth)}`
            )}
          </h2>
          <p className="mt-2 text-[13px] text-teal-muted">
            {t(
              'Pilih periode lain di sidebar kiri untuk melihat arsip pengumuman resmi Hostuner.',
              'Select another period in the left sidebar to view official Hostuner announcement archives.'
            )}
          </p>
          <button
            type="button"
            onClick={() => setSelectedMonth('all')}
            className="mt-4 rounded-full bg-coral px-6 py-2 text-[13px] font-semibold text-white hover:bg-coral-hover"
          >
            {t('Lihat Semua Pengumuman', 'View All Announcements')}
          </button>
        </section>
      ) : (
        <div className="space-y-3.5">
          {filteredAnnouncements.map((item) => {
            const isOpen = expandedId === item.id
            return (
              <article
                key={item.id}
                className="overflow-hidden rounded-[14px] border border-mint bg-white shadow-soft"
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setExpandedId((prev) => (prev === item.id ? null : item.id))}
                  className="flex w-full items-center justify-between gap-3 bg-mint px-5 py-4 text-left transition-colors hover:bg-mint-strip"
                >
                  <span className="flex flex-wrap items-center gap-2 text-[14px] font-bold text-teal md:text-[15px]">
                    <span>{item.dateLabel}</span>
                    <span aria-hidden="true">|</span>
                    <span>{item.title}</span>
                  </span>
                  <FigmaIcon
                    name="caret-down"
                    size={16}
                    className={`shrink-0 text-teal transition-transform ${isOpen ? 'rotate-180' : ''}`}
                  />
                </button>

                {isOpen && (
                  <div className="border-t border-border-soft bg-white px-5 py-4 text-[13px] leading-relaxed text-teal">
                    <p>{item.body}</p>
                    <p className="mt-3 text-[11px] font-semibold text-teal-muted">
                      {t(
                        `Periode Arsip: ${formatMonth(item.monthGroup)} • Tim Operasional Hostuner`,
                        `Archive Period: ${formatMonth(item.monthGroup)} • Hostuner Operations Team`
                      )}
                    </p>
                  </div>
                )}
              </article>
            )
          })}
        </div>
      )}
    </PageShell>
  )
}
