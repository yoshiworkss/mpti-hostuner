import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { FigmaIcon } from '../components/icons/FigmaIcon'
import { SidebarCardSection, SupportSidebar, type SidebarItemConfig } from '../components/layout/HybridSidebar'
import { PageShell } from '../components/layout/PageShell'
import { BreadcrumbBackBar, FieldError } from '../components/ui/FeedbackStates'
import { useHostuner } from '../context/useHostuner'
import { hostunerBackendApi, isBackendApiEnabled } from '../services/apiClient'
import type { DownloadFileItem } from '../types/hostuner'

function buildFallbackPdfBlob(file: DownloadFileItem): Blob {
  const safe = (s: string) =>
    s
      .replace(/[^\x20-\x7E]/g, '-')
      .replace(/\\/g, '\\\\')
      .replace(/\(/g, '\\(')
      .replace(/\)/g, '\\)')
  const content = [
    'BT',
    '/F1 15 Tf',
    '50 760 Td',
    '(Hostuner-25 Official Manual Guide) Tj',
    '/F1 11 Tf',
    '0 -26 Td',
    `(${safe(file.fileName).slice(0, 80)}) Tj`,
    '/F1 10 Tf',
    '0 -22 Td',
    `(${safe(file.description).slice(0, 88)}) Tj`,
    '0 -20 Td',
    `(Diperbarui: ${safe(file.updatedAt)} | PT Hostuner Webhosting Indonesia) Tj`,
    'ET',
  ].join('\n')
  const objs = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${content.length} >>\nstream\n${content}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ]
  let pdf = '%PDF-1.4\n'
  const offs = [0]
  for (const o of objs) {
    offs.push(pdf.length)
    pdf += o
  }
  const xref = pdf.length
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`
  for (let i = 1; i <= objs.length; i += 1) {
    pdf += `${String(offs[i]).padStart(10, '0')} 00000 n \n`
  }
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return new Blob([pdf], { type: 'application/pdf' })
}

function useDownloadCategoryItems(activeSlug?: string): SidebarItemConfig[] {
  const { state, t } = useHostuner()
  const manualsCount = state.downloads.filter((d) => d.categorySlug === 'manuals').length
  const emptyCount = state.downloads.filter((d) => d.categorySlug === 'empty').length

  return [
    {
      label: t('Panduan (Manuals)', 'Manuals'),
      to: '/downloads/manuals',
      badge: manualsCount,
      active: activeSlug === 'manuals',
    },
    {
      label: t('Utilitas & Perangkat Lunak', 'Utilities & Software'),
      to: '/downloads/empty',
      badge: emptyCount,
      active: activeSlug === 'empty',
    },
  ]
}

/**
 * Matches Figma Page FIX V6 Screens `23 — Downloads Main Index`,
 * `23B — Downloads Search Results`, `24 — Manuals (4)`, and `25 — Empty Folder State`.
 */
export function DownloadsPage() {
  const { category } = useParams<{ category?: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const { state, t, showToast } = useHostuner()

  const activeQuery = (searchParams.get('q') ?? '').trim()
  const [inputState, setInputState] = useState<{ qParam: string; text: string }>({
    qParam: activeQuery,
    text: activeQuery,
  })
  const inputText = inputState.qParam === activeQuery ? inputState.text : activeQuery
  const [searchError, setSearchError] = useState<string | undefined>(undefined)

  const activeCategorySlug = category === 'manuals' ? 'manuals' : category === 'empty' ? 'empty' : undefined
  const categoryItems = useDownloadCategoryItems(activeCategorySlug)
  const manualsCount = state.downloads.filter((d) => d.categorySlug === 'manuals').length
  const emptyCount = state.downloads.filter((d) => d.categorySlug === 'empty').length

  const queryLower = activeQuery.toLowerCase()
  const visibleFiles = activeCategorySlug
    ? state.downloads.filter((d) => d.categorySlug === activeCategorySlug)
    : queryLower
      ? state.downloads.filter(
          (d) =>
            d.fileName.toLowerCase().includes(queryLower) ||
            d.description.toLowerCase().includes(queryLower)
        )
      : state.downloads

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault()
    const clean = inputText.trim()
    if (!clean) {
      setSearchError(
        t(
          'Masukkan nama berkas atau kata kunci panduan (contoh: cPanel, DNS, atau Virtualizor).',
          'Please enter a filename or guide keyword (e.g. cPanel, DNS, or Virtualizor).'
        )
      )
      return
    }
    setSearchError(undefined)
    setSearchParams({ q: clean })
  }

  function handleDownloadFile(file: DownloadFileItem) {
    if (isBackendApiEnabled()) {
      const url = hostunerBackendApi.portal.getDownloadFileUrl(file.id)
      const link = document.createElement('a')
      link.href = url
      link.download = file.fileName.endsWith('.pdf') ? file.fileName : `${file.fileName}.pdf`
      document.body.appendChild(link)
      link.click()
      link.remove()
      showToast(t(`Mengunduh berkas PDF: ${file.fileName}`, `Downloading PDF file: ${file.fileName}`), 'success')
      return
    }

    const blob = buildFallbackPdfBlob(file)
    const blobUrl = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = blobUrl
    link.download = file.fileName.endsWith('.pdf') ? file.fileName : `${file.fileName}.pdf`
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1500)
    showToast(
      t(
        `Berhasil mengunduh ${file.fileName} (${file.fileSize}).`,
        `Successfully downloaded ${file.fileName} (${file.fileSize}).`
      ),
      'success'
    )
  }

  const categoryTitle =
    activeCategorySlug === 'manuals'
      ? t(`Panduan (${manualsCount})`, `Manuals (${manualsCount})`)
      : activeCategorySlug === 'empty'
        ? t(`Utilitas & Perangkat Lunak (${emptyCount})`, `Utilities & Software (${emptyCount})`)
        : null

  return (
    <PageShell
      sidebar={
        <SupportSidebar
          activeSupportKey="downloads"
          topCard={<SidebarCardSection title={t('Kategori', 'Categories')} items={categoryItems} />}
        />
      }
    >
      <BreadcrumbBackBar
        backTo={activeCategorySlug || activeQuery ? '/downloads' : undefined}
        backLabel={t('← Kembali', '← Back')}
        segments={
          activeCategorySlug && categoryTitle
            ? [
                { label: t('Beranda', 'Portal Home'), to: '/' },
                { label: t('Unduhan', 'Downloads'), to: '/downloads' },
                { label: categoryTitle },
              ]
            : activeQuery
              ? [
                  { label: t('Beranda', 'Portal Home'), to: '/' },
                  { label: t('Unduhan', 'Downloads'), to: '/downloads' },
                  { label: t(`Hasil Pencarian ("${activeQuery}")`, `Search Results ("${activeQuery}")`) },
                ]
              : [{ label: t('Beranda', 'Portal Home'), to: '/' }, { label: t('Unduhan', 'Downloads') }]
        }
      />

      <header>
        <h1 className="text-[26px] font-bold tracking-wide text-teal uppercase md:text-[28px]">
          {categoryTitle
            ? t(`Unduhan — ${categoryTitle}`, `Downloads — ${categoryTitle}`)
            : activeQuery
              ? t(`Pencarian Unduhan: "${activeQuery}"`, `Downloads Search: "${activeQuery}"`)
              : t('Unduhan', 'Downloads')}
        </h1>
        <p className="mt-1 text-[13px] text-teal-muted">
          {t(
            'Perpustakaan unduhan ini berisi semua panduan, program, dan berkas lain yang mungkin Anda perlukan.',
            'The download library has all the manuals, programs and other files that you may need.'
          )}
        </p>
      </header>

      {/* Search Bar (shown on Index / Search view) */}
      {!activeCategorySlug && (
        <form onSubmit={handleSearchSubmit}>
          <div className="flex flex-col gap-2 rounded-[18px] border border-border-soft bg-white p-2 shadow-soft sm:flex-row sm:items-center sm:rounded-full sm:py-1.5 sm:pr-1.5 sm:pl-5">
            <input
              type="search"
              aria-label={t('Cari file unduhan', 'Search download files')}
              value={inputText}
              onChange={(e) => {
                setInputState({ qParam: activeQuery, text: e.target.value })
                if (searchError) setSearchError(undefined)
              }}
              placeholder={t(
                'Cari panduan, manual, dan berkas di Unduhan...',
                'Search manuals, guides, and files in Downloads...'
              )}
              className="min-w-0 flex-1 bg-transparent px-2 py-1.5 text-[14px] text-charcoal placeholder:text-teal-muted focus:outline-none sm:px-0"
            />
            <button
              type="submit"
              className="h-[38px] shrink-0 rounded-full bg-teal px-7 text-[13px] font-semibold text-white transition-opacity hover:opacity-90"
            >
              {t('Cari', 'Search')}
            </button>
          </div>
          <FieldError message={searchError} />
        </form>
      )}

      {/* Categories Card on Main Index */}
      {!activeCategorySlug && !activeQuery && (
        <section className="rounded-[20px] border border-salmon-border bg-white p-6 shadow-soft">
          <h2 className="text-[17px] font-bold text-teal">{t('Kategori', 'Categories')}</h2>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Link
              to="/downloads/manuals"
              className="flex items-center gap-3 rounded-[14px] border border-salmon-border/80 bg-blush px-4 py-3.5 transition-colors hover:border-coral hover:bg-salmon-tint/50"
            >
              <FigmaIcon name="folder-open" size={20} className="text-coral" />
              <div>
                <p className="text-[14px] font-bold text-coral">
                  {t(`Panduan (${manualsCount})`, `Manuals (${manualsCount})`)}
                </p>
                <p className="text-[12px] text-teal-muted">
                  {t('Panduan PDF cPanel, DNS, Virtualizor & .sch.id', 'PDF guides for cPanel, DNS, Virtualizor & .sch.id')}
                </p>
              </div>
            </Link>

            <Link
              to="/downloads/empty"
              className="flex items-center gap-3 rounded-[14px] border border-border-soft bg-blush px-4 py-3.5 transition-colors hover:border-salmon"
            >
              <FigmaIcon name="folder-open" size={20} className="text-teal" />
              <div>
                <p className="text-[14px] font-bold text-teal">
                  {t(`Utilitas & Perangkat Lunak (${emptyCount})`, `Utilities & Software (${emptyCount})`)}
                </p>
                <p className="text-[12px] text-teal-muted">
                  {t('Arsip utilitas server dan skrip tambahan', 'Server utility archives and additional scripts')}
                </p>
              </div>
            </Link>
          </div>
        </section>
      )}

      {/* Files List / Empty State */}
      {visibleFiles.length === 0 ? (
        <section className="rounded-[20px] border border-salmon-border bg-white p-8 text-center shadow-soft">
          <span className="inline-flex rounded-full bg-salmon-tint px-3.5 py-1 text-[11px] font-bold text-coral uppercase">
            {t('Tidak Ada Unduhan Ditemukan', 'No Downloads Found')}
          </span>
          <h2 className="mt-3 text-[20px] font-bold text-teal">
            {activeQuery
              ? t(`Berkas "${activeQuery}" tidak ditemukan`, `File "${activeQuery}" not found`)
              : t('Belum Ada Berkas di Folder Ini', 'No Files in This Folder Yet')}
          </h2>
          <p className="mx-auto mt-2 max-w-[440px] text-[13px] text-teal-muted">
            {activeQuery
              ? t(
                  'Coba kata kunci lain seperti Panduan, cPanel, DNS, atau Virtualizor.',
                  'Try another keyword such as Guide, cPanel, DNS, or Virtualizor.'
                )
              : t(
                  'Folder ini belum berisi file unduhan. Anda dapat membuka folder Manuals untuk mengunduh panduan resmi.',
                  'This folder does not contain any downloadable files yet. You can open the Manuals folder to download official guides.'
                )}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Link
              to="/downloads/manuals"
              className="rounded-full bg-coral px-6 py-2.5 text-[13px] font-semibold text-white hover:bg-coral-hover"
            >
              {t(`Buka Folder Panduan (${manualsCount}) →`, `Open Manuals Folder (${manualsCount}) →`)}
            </Link>
            {activeQuery && (
              <button
                type="button"
                onClick={() => {
                  setInputState({ qParam: '', text: '' })
                  setSearchParams({})
                }}
                className="rounded-full border border-border-soft bg-blush px-6 py-2.5 text-[13px] font-semibold text-teal"
              >
                {t('Reset Pencarian', 'Reset Search')}
              </button>
            )}
          </div>
        </section>
      ) : (
        <section className="rounded-[20px] border border-salmon-border bg-white p-6 shadow-soft">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[17px] font-bold text-teal">
              {activeCategorySlug
                ? t(`Daftar Berkas (${visibleFiles.length})`, `File List (${visibleFiles.length})`)
                : activeQuery
                  ? t(`Hasil Pencarian (${visibleFiles.length} Berkas)`, `Search Results (${visibleFiles.length} Files)`)
                  : t('Unduhan Populer', 'Popular Downloads')}
            </h2>
            {activeQuery && (
              <button
                type="button"
                onClick={() => {
                  setInputState({ qParam: '', text: '' })
                  setSearchParams({})
                }}
                className="text-[12px] font-semibold text-coral hover:underline"
              >
                {t('Reset Pencarian', 'Reset Search')}
              </button>
            )}
          </div>

          <div className="mt-4 space-y-3">
            {visibleFiles.map((file) => (
              <div
                key={file.id}
                className="flex flex-col justify-between gap-3 rounded-[14px] border border-transparent bg-blush px-4 py-3.5 transition-colors hover:border-salmon-border sm:flex-row sm:items-center"
              >
                <div className="flex items-start gap-3">
                  <FigmaIcon name="arrow-down-square" size={18} className="mt-0.5 text-teal" />
                  <div>
                    <p className="text-[14px] font-bold text-teal">{file.fileName}</p>
                    <p className="mt-0.5 text-[12px] text-teal-muted">{file.description}</p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-3 self-end sm:self-center">
                  <span className="text-[12px] font-medium text-teal-muted">
                    {t('Ukuran berkas', 'Filesize')}: <strong className="text-teal">{file.fileSize}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDownloadFile(file)}
                    className="rounded-full bg-teal px-4 py-1.5 text-[12px] font-semibold text-white transition-opacity hover:opacity-90"
                  >
                    {t('Unduh PDF', 'Download PDF')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </PageShell>
  )
}
