import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { FigmaIcon } from '../components/icons/FigmaIcon'
import { SidebarCardSection, SupportSidebar, type SidebarItemConfig } from '../components/layout/HybridSidebar'
import { PageShell } from '../components/layout/PageShell'
import { BreadcrumbBackBar, FieldError } from '../components/ui/FeedbackStates'
import { useHostuner } from '../context/useHostuner'

function useKbCategoryItems(activeSlug?: string): SidebarItemConfig[] {
  const { state } = useHostuner()
  const hostingCount = state.kbArticles.filter((a) => a.categorySlug === 'hosting').length
  const vpsCount = state.kbArticles.filter((a) => a.categorySlug === 'vps').length

  return [
    {
      label: 'Hosting',
      to: '/knowledgebase/hosting',
      badge: hostingCount,
      active: activeSlug === 'hosting',
    },
    {
      label: 'VPS',
      to: '/knowledgebase/vps',
      badge: vpsCount,
      active: activeSlug === 'vps',
    },
  ]
}

/**
 * Matches Figma Page FIX V6 Screens `20 — Knowledgebase Main Index` &
 * `20B — Knowledgebase Search Results`.
 */
export function KnowledgebaseIndexPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { state, t } = useHostuner()

  const activeQuery = (searchParams.get('q') ?? '').trim()
  const [inputState, setInputState] = useState<{ qParam: string; text: string }>({
    qParam: activeQuery,
    text: activeQuery,
  })
  const inputText = inputState.qParam === activeQuery ? inputState.text : activeQuery
  const [searchError, setSearchError] = useState<string | undefined>(undefined)

  const categoryItems = useKbCategoryItems()
  const hostingCount = state.kbArticles.filter((a) => a.categorySlug === 'hosting').length
  const vpsCount = state.kbArticles.filter((a) => a.categorySlug === 'vps').length

  const queryLower = activeQuery.toLowerCase()
  const matchingArticles = queryLower
    ? state.kbArticles.filter(
        (a) =>
          a.title.toLowerCase().includes(queryLower) ||
          a.snippet.toLowerCase().includes(queryLower) ||
          a.content.toLowerCase().includes(queryLower)
      )
    : [...state.kbArticles].sort((a, b) => b.views - a.views)

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault()
    const clean = inputText.trim()
    if (!clean) {
      setSearchError(
        t(
          'Masukkan kata kunci pencarian artikel terlebih dahulu (contoh: cPanel atau WordPress).',
          'Please enter a search keyword first (e.g. cPanel or WordPress).'
        )
      )
      return
    }
    setSearchError(undefined)
    setSearchParams({ q: clean })
  }

  return (
    <PageShell
      sidebar={
        <SupportSidebar
          activeSupportKey="knowledgebase"
          topCard={<SidebarCardSection title={t('Kategori', 'Categories')} items={categoryItems} />}
        />
      }
    >
      <BreadcrumbBackBar
        backTo={activeQuery ? '/knowledgebase' : undefined}
        backLabel={t('← Kembali', '← Back')}
        segments={
          activeQuery
            ? [
                { label: t('Beranda', 'Portal Home'), to: '/' },
                { label: t('Panduan', 'Knowledgebase'), to: '/knowledgebase' },
                { label: t(`Hasil Pencarian ("${activeQuery}")`, `Search Results ("${activeQuery}")`) },
              ]
            : [{ label: t('Beranda', 'Portal Home'), to: '/' }, { label: t('Panduan', 'Knowledgebase') }]
        }
      />

      <header>
        <h1 className="text-[26px] font-bold tracking-wide text-teal uppercase md:text-[28px]">
          {activeQuery
            ? t(`Pencarian Panduan: "${activeQuery}"`, `Knowledgebase Search: "${activeQuery}"`)
            : t('Panduan (Knowledgebase)', 'Knowledgebase')}
        </h1>
      </header>

      {/* Search Bar Pill */}
      <form onSubmit={handleSearchSubmit}>
        <div className="flex flex-col gap-2 rounded-[18px] border border-border-soft bg-white p-2 shadow-soft sm:flex-row sm:items-center sm:rounded-full sm:py-1.5 sm:pr-1.5 sm:pl-5">
          <input
            type="search"
            aria-label={t('Cari artikel Panduan', 'Search Knowledgebase articles')}
            value={inputText}
            onChange={(e) => {
              setInputState({ qParam: activeQuery, text: e.target.value })
              if (searchError) setSearchError(undefined)
            }}
            placeholder={t(
              'Punya pertanyaan? Mulai pencarian panduan di sini...',
              'Have a question? Start your search here.'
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

      {/* Categories Card (Shown on Main Index) */}
      {!activeQuery && (
        <section className="rounded-[20px] border border-salmon-border bg-white p-6 shadow-soft">
          <h2 className="text-[17px] font-bold text-teal">{t('Kategori', 'Categories')}</h2>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Link
              to="/knowledgebase/hosting"
              className="flex items-center gap-3 rounded-[14px] border border-salmon-border/80 bg-blush px-4 py-3.5 transition-colors hover:border-coral hover:bg-salmon-tint/50"
            >
              <FigmaIcon name="folder-open" size={20} className="text-coral" />
              <div>
                <p className="text-[14px] font-bold text-coral">Hosting ({hostingCount})</p>
                <p className="text-[12px] text-teal-muted">
                  {t('Dasar menggunakan hosting cPanel & WordPress', 'Basics of using cPanel hosting & WordPress')}
                </p>
              </div>
            </Link>

            <Link
              to="/knowledgebase/vps"
              className="flex items-center gap-3 rounded-[14px] border border-border-soft bg-blush px-4 py-3.5 transition-colors hover:border-salmon"
            >
              <FigmaIcon name="folder-open" size={20} className="text-teal" />
              <div>
                <p className="text-[14px] font-bold text-teal">VPS ({vpsCount})</p>
                <p className="text-[12px] text-teal-muted">
                  {t('Panduan server Proxmox VPS Virtualizor', 'Proxmox VPS Virtualizor server guides')}
                </p>
              </div>
            </Link>
          </div>
        </section>
      )}

      {/* Articles List / Search Results */}
      <section className="rounded-[20px] border border-salmon-border bg-white p-6 shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[17px] font-bold text-teal">
            {activeQuery
              ? t(`Ditemukan ${matchingArticles.length} Artikel`, `Found ${matchingArticles.length} Articles`)
              : t('Artikel Paling Populer', 'Most Popular Articles')}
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

        {matchingArticles.length === 0 ? (
          <div className="mt-4 rounded-[14px] border border-border-soft bg-blush p-6 text-center">
            <p className="text-[15px] font-bold text-teal">
              {t(
                `Artikel dengan kata kunci "${activeQuery}" tidak ditemukan.`,
                `No articles found matching "${activeQuery}".`
              )}
            </p>
            <p className="mt-1 text-[12px] text-teal-muted">
              {t('Coba kata kunci lain seperti ', 'Try another keyword such as ')}
              <strong>cPanel</strong>, <strong>WordPress</strong>
              {t(', atau ', ', or ')}
              <strong>Backup</strong>.
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {matchingArticles.map((article) => (
              <Link
                key={article.id}
                to={`/knowledgebase/article/${article.slug}`}
                className="block rounded-[14px] border border-transparent bg-blush px-4 py-3.5 transition-colors hover:border-salmon hover:bg-salmon-tint/40"
              >
                <div className="flex items-start gap-2.5">
                  <FigmaIcon name="file-detail" size={16} className="mt-0.5 text-teal" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-bold text-teal">{article.title}</p>
                    <p className="mt-1 text-[12px] leading-relaxed text-teal-muted">{article.snippet}</p>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </PageShell>
  )
}

/**
 * Matches Figma Page FIX V6 Screens `21 — KB Sub-Category: Hosting (6)` &
 * `22 — KB Sub-Category: VPS (0) — No Articles Found`, complete with BreadcrumbBackBar.
 */
export function KnowledgebaseCategoryPage() {
  const { category } = useParams<{ category: string }>()
  const { state, t } = useHostuner()

  const slug = category === 'vps' ? 'vps' : 'hosting'
  const categoryLabel = slug === 'vps' ? 'VPS' : 'Hosting'
  const articles = state.kbArticles.filter((a) => a.categorySlug === slug)
  const categoryItems = useKbCategoryItems(slug)

  return (
    <PageShell
      sidebar={
        <SupportSidebar
          activeSupportKey="knowledgebase"
          topCard={<SidebarCardSection title={t('Kategori', 'Categories')} items={categoryItems} />}
        />
      }
    >
      <BreadcrumbBackBar
        backTo="/knowledgebase"
        backLabel={t('← Kembali', '← Back')}
        segments={[
          { label: t('Beranda', 'Portal Home'), to: '/' },
          { label: t('Panduan', 'Knowledgebase'), to: '/knowledgebase' },
          { label: `${categoryLabel} (${articles.length})` },
        ]}
      />

      <header>
        <h1 className="text-[26px] font-bold tracking-wide text-teal uppercase md:text-[28px]">
          {t(`Panduan — ${categoryLabel}`, `Knowledgebase — ${categoryLabel}`)}
        </h1>
        <p className="mt-1 text-[13px] text-teal-muted">
          {slug === 'hosting'
            ? t(
                'Kumpulan panduan resmi pengelolaan cPanel, WordPress, keamanan, dan backup Hosting IIX.',
                'Official guides for managing cPanel, WordPress, security, and Hosting IIX backups.'
              )
            : t(
                'Dokumentasi pengelolaan server virtual Proxmox VPS Virtualizor.',
                'Documentation for managing Proxmox VPS Virtualizor virtual servers.'
              )}
        </p>
      </header>

      {articles.length === 0 ? (
        <section className="rounded-[20px] border border-salmon-border bg-white p-8 text-center shadow-soft">
          <span className="inline-flex rounded-full bg-salmon-tint px-3.5 py-1 text-[11px] font-bold text-coral uppercase">
            {t('Folder Kosong', 'Empty Folder')}
          </span>
          <h2 className="mt-3 text-[20px] font-bold text-teal">{t('Belum Ada Artikel', 'No Articles Found')}</h2>
          <p className="mx-auto mt-2 max-w-[440px] text-[13px] text-teal-muted">
            {t('Belum ada artikel yang diterbitkan pada folder ', 'No articles have been published in the ')}
            <strong>{categoryLabel}</strong>
            {t(
              '. Anda dapat membaca panduan Hosting atau membuka tiket bantuan teknis.',
              ' folder yet. You can read our Hosting guides or open a technical support ticket.'
            )}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Link
              to="/knowledgebase/hosting"
              className="rounded-full bg-coral px-6 py-2.5 text-[13px] font-semibold text-white hover:bg-coral-hover"
            >
              {t('Lihat Folder Hosting →', 'View Hosting Folder →')}
            </Link>
            <Link
              to="/tickets/open"
              className="rounded-full border border-border-soft bg-blush px-6 py-2.5 text-[13px] font-semibold text-teal hover:border-salmon"
            >
              {t('Buka Tiket', 'Open Ticket')}
            </Link>
          </div>
        </section>
      ) : (
        <section className="rounded-[20px] border border-salmon-border bg-white p-6 shadow-soft">
          <h2 className="text-[17px] font-bold text-teal">
            {t(`Artikel dalam Folder ${categoryLabel} (${articles.length})`, `Articles in ${categoryLabel} (${articles.length})`)}
          </h2>
          <div className="mt-4 space-y-3">
            {articles.map((article) => (
              <Link
                key={article.id}
                to={`/knowledgebase/article/${article.slug}`}
                className="block rounded-[14px] border border-transparent bg-blush px-4 py-3.5 transition-colors hover:border-salmon hover:bg-salmon-tint/40"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <FigmaIcon name="file-detail" size={16} className="mt-0.5 text-teal" />
                    <div>
                      <p className="text-[14px] font-bold text-teal">{article.title}</p>
                      <p className="mt-1 text-[12px] text-teal-muted">{article.snippet}</p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-teal-muted">
                    {t(`${article.views} tayangan`, `${article.views} views`)}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </PageShell>
  )
}

/**
 * Matches Figma Page FIX V6 Screen `20C — Knowledgebase Article Read View`.
 */
export function KnowledgebaseArticlePage() {
  const { slug } = useParams<{ slug: string }>()
  const { state, t } = useHostuner()

  const article = state.kbArticles.find((a) => a.slug === slug) ?? state.kbArticles[0]
  const folderArticlesCount = state.kbArticles.filter((a) => a.categorySlug === article.categorySlug).length
  const categoryItems = useKbCategoryItems(article.categorySlug)

  return (
    <PageShell
      sidebar={
        <SupportSidebar
          activeSupportKey="knowledgebase"
          topCard={<SidebarCardSection title={t('Kategori', 'Categories')} items={categoryItems} />}
        />
      }
    >
      <BreadcrumbBackBar
        backTo={`/knowledgebase/${article.categorySlug}`}
        backLabel={t('← Kembali', '← Back')}
        segments={[
          { label: t('Beranda', 'Portal Home'), to: '/' },
          { label: t('Panduan', 'Knowledgebase'), to: '/knowledgebase' },
          {
            label: `${article.categoryLabel} (${folderArticlesCount})`,
            to: `/knowledgebase/${article.categorySlug}`,
          },
          { label: article.title },
        ]}
      />

      <header>
        <h1 className="text-[24px] font-bold tracking-wide text-teal uppercase md:text-[26px]">
          {article.title}
        </h1>
      </header>

      <article className="rounded-[20px] border border-salmon-border bg-white p-6 shadow-soft md:p-7">
        <span className="inline-flex rounded-full bg-mint-strip px-3.5 py-1 text-[11px] font-bold text-teal">
          {t(
            `Kategori: ${article.categoryLabel} • Diperbarui: ${article.updatedAt} • ${article.views} tayangan`,
            `Category: ${article.categoryLabel} • Updated: ${article.updatedAt} • ${article.views} views`
          )}
        </span>

        <div className="mt-5 space-y-3 text-[14px] leading-relaxed text-charcoal whitespace-pre-line">
          {article.content}
        </div>

        <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-border-soft pt-5">
          <Link
            to={`/knowledgebase/${article.categorySlug}`}
            className="rounded-full border border-salmon bg-salmon-tint/70 px-5 py-2 text-[13px] font-semibold text-coral transition-colors hover:bg-coral hover:text-white"
          >
            {t(
              `← Kembali ke Folder ${article.categoryLabel} (${folderArticlesCount})`,
              `← Back to ${article.categoryLabel} (${folderArticlesCount})`
            )}
          </Link>
          <Link
            to="/knowledgebase"
            className="rounded-full bg-teal px-5 py-2 text-[13px] font-semibold text-white transition-opacity hover:opacity-90"
          >
            {t('Lihat Indeks Panduan', 'View Knowledgebase Index')}
          </Link>
        </div>
      </article>
    </PageShell>
  )
}
