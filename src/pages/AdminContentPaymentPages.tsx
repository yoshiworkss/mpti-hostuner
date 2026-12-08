import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { AdminAccessGuard } from '../components/admin/AdminAccessGuard'
import { FigmaIcon } from '../components/icons/FigmaIcon'
import { ConfirmModal, FieldError } from '../components/ui/FeedbackStates'
import { useHostuner } from '../context/useHostuner'
import { hostunerBackendApi, isBackendApiEnabled } from '../services/apiClient'
import type { AnnouncementItem, InvoiceRecord, KnowledgebaseArticle, OrderRecord, PaymentMethod } from '../types/hostuner'

/**
 * Figma V6 Screen 44 — CRUD News & Artikel (`/admin/content`, UC-07, RF-25.3, RF-25.4)
 */
export function AdminContentPage() {
  const {
    state,
    addAnnouncement,
    updateAnnouncement,
    deleteAnnouncement,
    addKbArticle,
    updateKbArticle,
    deleteKbArticle,
    t,
  } = useHostuner()

  const [contentType, setContentType] = useState<'announcement' | 'kb'>('announcement')
  const [kbCategory, setKbCategory] = useState<'hosting' | 'vps'>('hosting')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [activeTab, setActiveTab] = useState<'announcements' | 'kb' | 'downloads'>('announcements')
  const [itemToDelete, setItemToDelete] = useState<{ type: 'announcement' | 'kb'; id: string; title: string } | null>(
    null
  )

  function handleStartEditAnnouncement(ann: AnnouncementItem) {
    setContentType('announcement')
    setEditingId(ann.id)
    setTitle(ann.title)
    setBody(ann.body)
    setErrors({})
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function handleStartEditKb(art: KnowledgebaseArticle) {
    setContentType('kb')
    setKbCategory(art.categorySlug)
    setEditingId(art.id)
    setTitle(art.title)
    setBody(art.content)
    setErrors({})
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function handleCancelEdit() {
    setEditingId(null)
    setTitle('')
    setBody('')
    setErrors({})
  }

  async function handlePublish(e: FormEvent) {
    e.preventDefault()
    const nextErrors: Record<string, string> = {}

    if (title.trim().length < 5) {
      nextErrors.title = t('Judul konten minimal 5 karakter.', 'Content title must be at least 5 characters.')
    }
    if (body.trim().length < 15) {
      nextErrors.body = t('Isi konten minimal 15 karakter.', 'Content body must be at least 15 characters.')
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors)
      return
    }

    if (contentType === 'announcement') {
      if (editingId) {
        await updateAnnouncement(editingId, { title: title.trim(), body: body.trim() })
      } else {
        await addAnnouncement({ title: title.trim(), body: body.trim() })
      }
      setActiveTab('announcements')
    } else {
      if (editingId) {
        await updateKbArticle(editingId, { categorySlug: kbCategory, title: title.trim(), content: body.trim() })
      } else {
        await addKbArticle({ categorySlug: kbCategory, title: title.trim(), content: body.trim() })
      }
      setActiveTab('kb')
    }

    setEditingId(null)
    setTitle('')
    setBody('')
    setErrors({})
  }

  return (
    <AdminAccessGuard
      breadcrumbs={[{ label: 'Admin Portal', to: '/admin' }, { label: t('CRUD News & Artikel', 'CRUD News & Articles') }]}
      backTo="/admin"
      returnPath="/admin/content"
    >
      <div className="space-y-6">
        <header className="space-y-1">
          <h1 className="text-[26px] font-bold tracking-tight text-teal uppercase">
            {t(
              'CRUD News & Artikel (Announcements, KB & Files)',
              'CRUD News & Articles (Announcements, KB & Files)'
            )}
          </h1>
          <p className="text-[13px] text-teal-muted">
            {t(
              'Publikasikan pengumuman resmi Hostuner atau artikel dokumentasi Knowledgebase yang langsung tampil pada halaman publik.',
              'Publish official Hostuner announcements or Knowledgebase documentation articles that appear immediately on public pages.'
            )}
          </p>
        </header>

        {/* Publish News / KB Form Card (Matches Figma 44) */}
        <form
          onSubmit={handlePublish}
          noValidate
          className="rounded-[20px] border border-salmon-border bg-white p-6 shadow-soft"
        >
          <h2 className="text-[17px] font-bold text-teal">
            {editingId
              ? contentType === 'announcement'
                ? t('Edit Announcement', 'Edit Announcement')
                : t('Edit Artikel Knowledgebase', 'Edit Knowledgebase Article')
              : t(
                  '+ Publikasikan News / Artikel Knowledgebase Baru',
                  '+ Publish New News / Knowledgebase Article'
                )}
          </h2>
          <p className="mt-1 text-[12px] text-teal-muted">
            {t(
              'Pilih tipe publikasi dan lengkapi judul beserta isi konten.',
              'Select the publication type and fill in the title and content body.'
            )}
          </p>

          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="cnt-type" className="block text-[12px] font-semibold text-teal">
                {t('Tipe Konten *', 'Content Type *')}
              </label>
              <select
                id="cnt-type"
                value={contentType}
                onChange={(e) => setContentType(e.target.value as 'announcement' | 'kb')}
                className="mt-1.5 w-full rounded-[12px] border border-border-soft bg-input-bg px-3.5 py-2.5 text-[13px] text-charcoal focus:border-coral focus:bg-white focus:outline-none"
              >
                <option value="announcement">Announcement / News</option>
                <option value="kb">{t('Artikel Knowledgebase', 'Knowledgebase Article')}</option>
              </select>
            </div>

            {contentType === 'kb' ? (
              <div>
                <label htmlFor="cnt-kb-cat" className="block text-[12px] font-semibold text-teal">
                  {t('Folder Kategori Knowledgebase *', 'Knowledgebase Category Folder *')}
                </label>
                <select
                  id="cnt-kb-cat"
                  value={kbCategory}
                  onChange={(e) => setKbCategory(e.target.value as 'hosting' | 'vps')}
                  className="mt-1.5 w-full rounded-[12px] border border-border-soft bg-input-bg px-3.5 py-2.5 text-[13px] text-charcoal focus:border-coral focus:bg-white focus:outline-none"
                >
                  <option value="hosting">
                    {t('Hosting (Panduan cPanel, SSL, Email)', 'Hosting (cPanel, SSL, Email Guides)')}
                  </option>
                  <option value="vps">VPS (Proxmox, SSH, Firewall)</option>
                </select>
              </div>
            ) : (
              <div className="flex items-end">
                <div className="w-full rounded-[12px] border border-border-soft bg-blush px-3.5 py-2.5 text-[12px] text-teal-muted">
                  {t('Akan diterbitkan ke halaman publik', 'Will be published to the public page')}{' '}
                  <Link to="/announcements" className="font-semibold text-coral hover:underline">
                    /announcements
                  </Link>
                  .
                </div>
              </div>
            )}

            <div className="md:col-span-2">
              <label htmlFor="cnt-title" className="block text-[12px] font-semibold text-teal">
                {t('Judul News / Artikel *', 'News / Article Title *')}
              </label>
              <input
                id="cnt-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  contentType === 'announcement'
                    ? t(
                        'Contoh: Promo Akhir Tahun Hosting IIX & Maintenance Terjadwal',
                        'Example: Year-End Hosting IIX Promo & Scheduled Maintenance'
                      )
                    : t(
                        'Contoh: Cara Instalasi SSL dan Firewall UFW di Proxmox VPS',
                        'Example: How to Install SSL and UFW Firewall on Proxmox VPS'
                      )
                }
                className="mt-1.5 w-full rounded-[12px] border border-border-soft bg-input-bg px-3.5 py-2.5 text-[13px] text-charcoal focus:border-coral focus:bg-white focus:outline-none"
              />
              <FieldError message={errors.title} />
            </div>

            <div className="md:col-span-2">
              <label htmlFor="cnt-body" className="block text-[12px] font-semibold text-teal">
                {t('Isi Konten / Ringkasan Panduan *', 'Content Body / Guide Summary *')}
              </label>
              <textarea
                id="cnt-body"
                rows={4}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder={t(
                  'Tuliskan isi pengumuman lengkap atau langkah-langkah teknis panduan pelanggan...',
                  'Write the full announcement details or step-by-step customer technical guide...'
                )}
                className="mt-1.5 w-full rounded-[12px] border border-border-soft bg-input-bg px-3.5 py-2.5 text-[13px] text-charcoal focus:border-coral focus:bg-white focus:outline-none"
              />
              <FieldError message={errors.body} />
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="submit"
              className="rounded-full bg-green-cta px-6 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-green-cta-hover"
            >
              {editingId
                ? contentType === 'announcement'
                  ? t('Simpan Perubahan Announcement', 'Save Announcement Changes')
                  : t('Simpan Perubahan Artikel KB', 'Save KB Article Changes')
                : contentType === 'announcement'
                  ? t('+ Publikasikan Announcement', '+ Publish Announcement')
                  : t('+ Publikasikan Artikel Knowledgebase', '+ Publish Knowledgebase Article')}
            </button>
            {editingId && (
              <button
                type="button"
                onClick={handleCancelEdit}
                className="rounded-full border border-border-soft bg-blush px-5 py-2.5 text-[13px] font-semibold text-teal hover:border-salmon"
              >
                {t('Batal Edit', 'Cancel Edit')}
              </button>
            )}
          </div>
        </form>

        {/* Live Published Content Directory */}
        <section className="rounded-[20px] border border-salmon-border bg-white p-6 shadow-soft">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[17px] font-bold text-teal">
              {t('Daftar Konten Terpublikasi', 'Published Content Directory')}
            </h2>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('announcements')}
                className={`rounded-full border px-3.5 py-1.5 text-[12px] font-semibold transition-colors ${
                  activeTab === 'announcements'
                    ? 'border-coral bg-coral text-white'
                    : 'border-border-soft bg-blush text-teal hover:border-salmon'
                }`}
              >
                Announcements ({state.announcements.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('kb')}
                className={`rounded-full border px-3.5 py-1.5 text-[12px] font-semibold transition-colors ${
                  activeTab === 'kb'
                    ? 'border-coral bg-coral text-white'
                    : 'border-border-soft bg-blush text-teal hover:border-salmon'
                }`}
              >
                Knowledgebase ({state.kbArticles.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('downloads')}
                className={`rounded-full border px-3.5 py-1.5 text-[12px] font-semibold transition-colors ${
                  activeTab === 'downloads'
                    ? 'border-coral bg-coral text-white'
                    : 'border-border-soft bg-blush text-teal hover:border-salmon'
                }`}
              >
                Downloads Manuals ({state.downloads.length})
              </button>
            </div>
          </div>

          <div className="mt-4 space-y-2.5">
            {activeTab === 'announcements' &&
              state.announcements.map((ann) => (
                <article
                  key={ann.id}
                  className="flex flex-col gap-3 rounded-[14px] border border-border-soft bg-blush p-4 md:flex-row md:items-center md:justify-between"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-salmon-tint px-2.5 py-0.5 text-[10px] font-bold text-coral uppercase">
                        {ann.dateLabel} · {ann.monthGroup}
                      </span>
                      <h3 className="text-[14px] font-bold text-teal">{ann.title}</h3>
                    </div>
                    <p className="line-clamp-2 text-[12px] text-teal-muted">{ann.body}</p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleStartEditAnnouncement(ann)}
                      className="rounded-full border border-teal/30 bg-white px-3.5 py-1.5 text-[12px] font-semibold text-teal hover:bg-mint-strip"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setItemToDelete({ type: 'announcement', id: ann.id, title: ann.title })}
                      className="rounded-full border border-salmon bg-salmon-tint px-3.5 py-1.5 text-[12px] font-semibold text-coral hover:bg-coral hover:text-white"
                    >
                      {t('Hapus', 'Delete')}
                    </button>
                    <Link
                      to="/announcements"
                      className="rounded-full border border-border-soft bg-white px-3.5 py-1.5 text-[12px] font-semibold text-teal hover:border-salmon"
                    >
                      {t('Lihat →', 'View →')}
                    </Link>
                  </div>
                </article>
              ))}

            {activeTab === 'kb' &&
              state.kbArticles.map((art) => (
                <article
                  key={art.id}
                  className="flex flex-col gap-3 rounded-[14px] border border-border-soft bg-blush p-4 md:flex-row md:items-center md:justify-between"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-mint-strip px-2.5 py-0.5 text-[10px] font-bold text-teal uppercase">
                        {art.categoryLabel}
                      </span>
                      <h3 className="text-[14px] font-bold text-teal">{art.title}</h3>
                    </div>
                    <p className="text-[12px] text-teal-muted">
                      {art.snippet} · {art.views} {t('tayangan', 'views')} · {t('Diperbarui', 'Updated')}{' '}
                      {art.updatedAt}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleStartEditKb(art)}
                      className="rounded-full border border-teal/30 bg-white px-3.5 py-1.5 text-[12px] font-semibold text-teal hover:bg-mint-strip"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setItemToDelete({ type: 'kb', id: art.id, title: art.title })}
                      className="rounded-full border border-salmon bg-salmon-tint px-3.5 py-1.5 text-[12px] font-semibold text-coral hover:bg-coral hover:text-white"
                    >
                      {t('Hapus', 'Delete')}
                    </button>
                    <Link
                      to={`/knowledgebase/article/${art.slug}`}
                      className="rounded-full border border-border-soft bg-white px-3.5 py-1.5 text-[12px] font-semibold text-teal hover:border-salmon"
                    >
                      {t('Buka →', 'Open →')}
                    </Link>
                  </div>
                </article>
              ))}

            {activeTab === 'downloads' &&
              state.downloads.map((dl) => (
                <article
                  key={dl.id}
                  className="flex flex-col gap-3 rounded-[14px] border border-border-soft bg-blush p-4 md:flex-row md:items-center md:justify-between"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-bold text-teal-muted uppercase">
                        {dl.fileSize}
                      </span>
                      <h3 className="text-[14px] font-bold text-teal">{dl.fileName}</h3>
                    </div>
                    <p className="text-[12px] text-teal-muted">
                      {dl.description} · {t('Diperbarui', 'Updated')} {dl.updatedAt}
                    </p>
                  </div>
                  <Link
                    to="/downloads/manuals"
                    className="shrink-0 rounded-full border border-border-soft bg-white px-4 py-1.5 text-[12px] font-semibold text-teal hover:border-salmon"
                  >
                    {t('Lihat Downloads →', 'View Downloads →')}
                  </Link>
                </article>
              ))}
          </div>
        </section>
      </div>

      <ConfirmModal
        open={Boolean(itemToDelete)}
        title={t(
          `Hapus Konten "${itemToDelete?.title ?? ''}"?`,
          `Delete Content "${itemToDelete?.title ?? ''}"?`
        )}
        description={t(
          'Konten yang dihapus tidak akan lagi tampil pada halaman publik Hostuner.',
          'Deleted content will no longer appear on Hostuner public pages.'
        )}
        confirmLabel={t('Hapus Konten', 'Delete Content')}
        cancelLabel={t('Batal', 'Cancel')}
        tone="coral"
        onCancel={() => setItemToDelete(null)}
        onConfirm={() => {
          if (itemToDelete) {
            if (itemToDelete.type === 'announcement') {
              void deleteAnnouncement(itemToDelete.id)
            } else {
              void deleteKbArticle(itemToDelete.id)
            }
          }
          setItemToDelete(null)
        }}
      />
    </AdminAccessGuard>
  )
}

/**
 * Figma V6 Screen 45 adapted to Q1 & Q2 (Static QRIS Only + Kode Unik Rp 128)
 * plus live UC-08 Invoice Payment Verification (`/admin/payments`), date range filtering & sorting (RF-19.2),
 * authenticated ticket proof preview (RF-17 / NF-02.8), and QRIS channel Edit/CRUD (RF-26.1).
 */
type OrderStatus = OrderRecord['orderStatus']
type TransactionSort = 'newest' | 'oldest' | 'amount_desc' | 'amount_asc' | 'order_status'

function transactionDateKey(timestamp: string): string {
  const legacy = timestamp.match(/^(\d{1,2}) ([A-Za-z]{3}) (\d{4})/)
  if (!legacy) return timestamp.slice(0, 10)
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agt', 'Sep', 'Okt', 'Nov', 'Des']
  const month = months.indexOf(legacy[2]) + 1
  return month ? `${legacy[3]}-${String(month).padStart(2, '0')}-${legacy[1].padStart(2, '0')}` : ''
}

export function AdminPaymentsPage() {
  const {
    state,
    formatPrice,
    addPaymentMethod,
    updatePaymentMethod,
    togglePaymentMethod,
    deletePaymentMethod,
    markInvoicePaid,
    t,
  } = useHostuner()

  const [editingChannelId, setEditingChannelId] = useState<string | null>(null)
  const [channelName, setChannelName] = useState('')
  const [nmid, setNmid] = useState('')
  const [merchantName, setMerchantName] = useState('PT Hostuner Webhosting Indonesia')
  const [verificationNote, setVerificationNote] = useState('QRIS Statis + Kode Unik Rp 128')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [invoiceFilter, setInvoiceFilter] = useState<'all' | InvoiceRecord['paymentStatus']>('all')
  const [orderFilter, setOrderFilter] = useState<'all' | OrderStatus>('all')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [invoiceSort, setInvoiceSort] = useState<TransactionSort>('newest')
  const [pmToDelete, setPmToDelete] = useState<PaymentMethod | null>(null)
  const [invoiceToConfirm, setInvoiceToConfirm] = useState<InvoiceRecord | null>(null)

  const activeCount = state.paymentMethods.filter((pm) => pm.active).length

  function handleStartEditChannel(pm: PaymentMethod) {
    setEditingChannelId(pm.id)
    setChannelName(pm.name)
    setNmid(pm.accountNumber)
    setMerchantName(pm.accountHolder)
    setVerificationNote(pm.verificationType)
    setErrors({})
  }

  function handleCancelEditChannel() {
    setEditingChannelId(null)
    setChannelName('')
    setNmid('')
    setMerchantName('PT Hostuner Webhosting Indonesia')
    setVerificationNote('QRIS Statis + Kode Unik Rp 128')
    setErrors({})
  }

  async function handleSaveQrisChannel(e: FormEvent) {
    e.preventDefault()
    const nextErrors: Record<string, string> = {}

    if (channelName.trim().length < 4) {
      nextErrors.channelName = t(
        'Nama kanal QRIS minimal 4 karakter.',
        'QRIS channel name must be at least 4 characters.'
      )
    }
    if (nmid.trim().length < 6) {
      nextErrors.nmid = t(
        'NMID / Merchant ID QRIS wajib diisi (minimal 6 karakter).',
        'QRIS NMID / Merchant ID is required (at least 6 characters).'
      )
    }
    if (merchantName.trim().length < 3) {
      nextErrors.merchantName = t('Nama merchant wajib diisi.', 'Merchant name is required.')
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors)
      return
    }

    if (editingChannelId) {
      const existing = state.paymentMethods.find((p) => p.id === editingChannelId)
      const res = await updatePaymentMethod({
        id: editingChannelId,
        name: channelName.trim(),
        accountNumber: nmid.trim(),
        accountHolder: merchantName.trim(),
        verificationType: verificationNote.trim() || 'QRIS Statis + Kode Unik Rp 128',
        active: existing ? existing.active : true,
      })
      if (!res.success) return
    } else {
      const res = await addPaymentMethod({
        name: channelName.trim(),
        accountNumber: nmid.trim(),
        accountHolder: merchantName.trim(),
        verificationType: verificationNote.trim() || 'QRIS Statis + Kode Unik Rp 128',
        active: true,
      })
      if (!res.success) return
    }

    handleCancelEditChannel()
  }

  const orderStatusLabels: Record<OrderStatus, string> = {
    pending: t('Menunggu Pembayaran', 'Awaiting Payment'),
    processing: t('Diproses', 'Processing'),
    active: t('Aktif', 'Active'),
    cancelled: t('Dibatalkan', 'Cancelled'),
  }
  const orderStatusOrder: OrderStatus[] = ['pending', 'processing', 'active', 'cancelled']
  const invoicesByOrder = new Map(state.invoices.map((invoice) => [invoice.orderId, invoice]))
  const ordersById = new Map(state.orders.map((order) => [order.id, order]))
  const ids = new Set([...ordersById.keys(), ...invoicesByOrder.keys()])
  const transactions = Array.from(ids, (id) => {
    const order = ordersById.get(id)
    const invoice = invoicesByOrder.get(id)
    const date = order?.createdAt ?? invoice?.createdAt ?? ''
    return { id, order, invoice, date, day: transactionDateKey(date), amount: invoice?.breakdown.totalDueIdr ?? order?.totalAmountIdr ?? 0 }
  }).filter(({ order, invoice, day }) =>
    (invoiceFilter === 'all' || invoice?.paymentStatus === invoiceFilter) &&
    (orderFilter === 'all' || order?.orderStatus === orderFilter) &&
    (!dateFrom || day >= dateFrom) &&
    (!dateTo || Boolean(day && day <= dateTo))
  )
    .sort((a, b) => {
      const newest = b.day.localeCompare(a.day) || b.id - a.id
      if (invoiceSort === 'oldest') return -newest
      if (invoiceSort === 'amount_desc') return b.amount - a.amount || newest
      if (invoiceSort === 'amount_asc') return a.amount - b.amount || newest
      if (invoiceSort === 'order_status') {
        const rank = (order?: OrderRecord) => order ? orderStatusOrder.indexOf(order.orderStatus) : orderStatusOrder.length
        return rank(a.order) - rank(b.order) || newest
      }
      return newest
    })

  return (
    <AdminAccessGuard
      breadcrumbs={[{ label: 'Admin Portal', to: '/admin' }, { label: t('Pengaturan QRIS', 'QRIS Settings') }]}
      backTo="/admin"
      returnPath="/admin/payments"
    >
      <div className="space-y-6">
        <header className="space-y-1">
          <h1 className="text-[26px] font-bold tracking-tight text-teal uppercase">
            {t(
              'Pengaturan Pembayaran QRIS Statis & Verifikasi Tagihan',
              'Static QRIS Payment Settings & Invoice Verification'
            )}
          </h1>
          <p className="text-[13px] text-teal-muted">
            {t('Hostuner hanya memproses pembayaran melalui ', 'Hostuner processes payments exclusively via ')}
            <strong>{t('QRIS Statis Resmi', 'Official Static QRIS')}</strong>
            {t(' dengan verifikasi kode unik ', ' with unique verification code ')}
            <strong>Rp 128</strong>
            {t(
              '. Konfirmasi pelunasan tagihan pelanggan pada panel di bawah ini.',
              '. Confirm customer invoice settlements in the panel below.'
            )}
          </p>
        </header>

        {/* Primary Static QRIS Policy Banner */}
        <section className="rounded-[20px] border border-salmon-border bg-white p-6 shadow-soft">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-salmon-tint text-coral">
                <FigmaIcon name="credit-card" size={20} />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-[17px] font-bold text-teal">
                    {t('Kanal Utama: QRIS Statis Resmi Hostuner', 'Primary Channel: Official Hostuner Static QRIS')}
                  </h2>
                  <span className="rounded-full bg-green-soft px-2.5 py-0.5 text-[10px] font-bold text-green-cta uppercase">
                    {t('AKTIF · DEFAULT CHECKOUT', 'ACTIVE · DEFAULT CHECKOUT')}
                  </span>
                </div>
                <p className="mt-1 text-[12px] text-teal-muted">
                  {t(
                    'Seluruh transaksi checkout pelanggan diarahkan ke kode QRIS Statis resmi dengan penambahan kode unik ',
                    'All customer checkout transactions are routed to the official Static QRIS code with a unique code addition of '
                  )}
                  <strong>Rp 128</strong>
                  {t(
                    ' untuk mempercepat pencocokan mutasi pembayaran.',
                    ' to speed up payment transfer reconciliation.'
                  )}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="rounded-[12px] border border-border-soft bg-blush p-3.5">
              <p className="text-[11px] font-bold tracking-wide text-teal-muted uppercase">
                {t('Nama Merchant', 'Merchant Name')}
              </p>
              <p className="mt-1 text-[13px] font-bold text-teal">PT Hostuner Webhosting Indonesia</p>
            </div>
            <div className="rounded-[12px] border border-border-soft bg-blush p-3.5">
              <p className="text-[11px] font-bold tracking-wide text-teal-muted uppercase">
                {t('NMID Resmi', 'Official NMID')}
              </p>
              <p className="mt-1 font-mono text-[13px] font-bold text-charcoal">ID1025008941203</p>
            </div>
            <div className="rounded-[12px] border border-border-soft bg-blush p-3.5">
              <p className="text-[11px] font-bold tracking-wide text-teal-muted uppercase">
                {t('Mode Verifikasi', 'Verification Mode')}
              </p>
              <p className="mt-1 text-[13px] font-bold text-coral">
                {t('QRIS Statis + Kode Unik Rp 128', 'Static QRIS + Rp 128 Unique Code')}
              </p>
            </div>
          </div>
        </section>

        {/* UC-08 Live QRIS Invoice Verification Panel */}
        <section className="rounded-[20px] border border-salmon-border bg-white p-6 shadow-soft">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-[17px] font-bold text-teal">
                {t('Rekap Transaksi & Verifikasi QRIS', 'Transaction Recap & QRIS Verification')}
              </h2>
              <p className="text-[12px] text-teal-muted">
                {t(
                  'Cocokkan mutasi QRIS masuk lalu klik Tandai Lunas agar invoice berubah menjadi PAID dan layanan pelanggan aktif.',
                  'Match incoming QRIS transfers then click Mark as PAID to settle the invoice and activate the customer service.'
                )}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {(
                [
                  { key: 'all', label: t(`Semua (${ids.size})`, `All (${ids.size})`) },
                  {
                    key: 'unpaid',
                    label: `UNPAID (${state.invoices.filter((i) => i.paymentStatus === 'unpaid').length})`,
                  },
                  {
                    key: 'paid',
                    label: `PAID (${state.invoices.filter((i) => i.paymentStatus === 'paid').length})`,
                  },
                  {
                    key: 'expired',
                    label: `EXPIRED (${state.invoices.filter((i) => i.paymentStatus === 'expired').length})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  aria-pressed={invoiceFilter === tab.key}
                  onClick={() => setInvoiceFilter(tab.key)}
                  className={`rounded-full border px-3.5 py-1.5 text-[12px] font-semibold transition-colors ${
                    invoiceFilter === tab.key
                      ? 'border-coral bg-coral text-white'
                      : 'border-border-soft bg-blush text-teal hover:border-salmon'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* RF-19.2: Date Range Filter & Transaction Recap Sorting */}
          <div className="mt-4 flex flex-wrap items-end gap-3 rounded-[14px] border border-border-soft bg-blush/70 p-3.5 text-[12px]">
            <div>
              <label htmlFor="inv-from" className="block font-semibold text-teal">
                {t('Dari Tanggal', 'From Date')}
              </label>
              <input
                id="inv-from"
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="mt-1 rounded-[10px] border border-border-soft bg-white px-3 py-1.5 text-[12px] text-charcoal focus:border-coral focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="inv-to" className="block font-semibold text-teal">
                {t('Sampai Tanggal', 'To Date')}
              </label>
              <input
                id="inv-to"
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="mt-1 rounded-[10px] border border-border-soft bg-white px-3 py-1.5 text-[12px] text-charcoal focus:border-coral focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="order-status" className="block font-semibold text-teal">{t('Status Pesanan', 'Order Status')}</label>
              <select
                id="order-status"
                value={orderFilter}
                onChange={(e) => setOrderFilter(e.target.value as 'all' | OrderStatus)}
                className="mt-1 rounded-[10px] border border-border-soft bg-white px-3 py-1.5 text-[12px] text-charcoal"
              >
                <option value="all">{t('Semua status', 'All statuses')}</option>
                {orderStatusOrder.map((status) => <option key={status} value={status}>{orderStatusLabels[status]}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="inv-sort" className="block font-semibold text-teal">
                {t('Urutkan', 'Sort By')}
              </label>
              <select
                id="inv-sort"
                value={invoiceSort}
                onChange={(e) =>
                  setInvoiceSort(e.target.value as TransactionSort)
                }
                className="mt-1 rounded-[10px] border border-border-soft bg-white px-3 py-1.5 text-[12px] text-charcoal focus:border-coral focus:outline-none"
              >
                <option value="newest">{t('Terbaru', 'Newest')}</option>
                <option value="oldest">{t('Terlama', 'Oldest')}</option>
                <option value="amount_desc">{t('Nominal Tertinggi', 'Highest Amount')}</option>
                <option value="amount_asc">{t('Nominal Terendah', 'Lowest Amount')}</option>
                <option value="order_status">{t('Status Pesanan', 'Order Status')}</option>
              </select>
            </div>
            {(dateFrom || dateTo || invoiceFilter !== 'all' || orderFilter !== 'all' || invoiceSort !== 'newest') && (
              <button
                type="button"
                onClick={() => {
                  setDateFrom('')
                  setDateTo('')
                  setInvoiceFilter('all')
                  setOrderFilter('all')
                  setInvoiceSort('newest')
                }}
                className="rounded-full border border-salmon bg-white px-3.5 py-1.5 font-semibold text-coral hover:bg-salmon-tint"
              >
                {t('Reset Filter', 'Reset Filter')}
              </button>
            )}
          </div>

          <div className="mt-4 overflow-x-auto rounded-[12px] border border-border-soft">
            <table className="w-full min-w-[850px] border-collapse text-left text-[13px]">
              <caption className="sr-only">{t('Rekap seluruh transaksi', 'All transactions')}</caption>
              <thead className="bg-blush text-teal">
                <tr>
                  {[
                    t('Tanggal Transaksi', 'Transaction Date'), t('Pelanggan', 'Customer'),
                    t('Produk', 'Products'), t('Nominal Tagihan', 'Invoice Amount'),
                    t('Status Pesanan', 'Order Status'), t('Status Pembayaran', 'Payment Status'),
                    t('Tindakan', 'Actions'),
                  ].map((label) => <th key={label} scope="col" className="px-3 py-3">{label}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-border-soft">
                {transactions.length === 0 && (
                  <tr>
                    <td colSpan={7} className="p-5 text-center text-teal-muted">
                      {t('Tidak ada transaksi yang sesuai dengan filter.', 'No transactions match these filters.')}
                    </td>
                  </tr>
                )}
                {transactions.map(({ id, order, invoice, date, amount }) => {
                  const proof = invoice && state.tickets.find((ticket) =>
                    ticket.department === 'Konfirmasi Pembayaran' && ticket.hasAttachment &&
                    ticket.invoiceNumber?.replace(/^#/, '').toLowerCase() === invoice.invoiceNumber.toLowerCase() &&
                    (ticket.userId && order ? ticket.userId === order.userId
                      : ticket.userEmail?.toLowerCase() === invoice.customerEmail.toLowerCase())
                  )
                  const products = invoice?.itemsSummary.length ? invoice.itemsSummary
                    : order?.items.map((item) => item.productName ?? item.domainName)
                  return (
                    <tr key={id} className="align-top text-charcoal">
                      <td className="whitespace-nowrap px-3 py-3">{date || '—'}</td>
                      <td className="px-3 py-3">
                        <strong>{invoice?.customerName || order?.customerName || '—'}</strong>
                        {invoice?.customerEmail && <div className="text-[11px] text-teal-muted">{invoice.customerEmail}</div>}
                      </td>
                      <td className="px-3 py-3">
                        {products?.length ? <ul className="space-y-1">{products.map((item, index) => <li key={index}>{item}</li>)}</ul> : '—'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <strong>{formatPrice(amount)}</strong>
                        {invoice && <div className="text-[11px] text-teal-muted">{t('Kode unik', 'Unique code')} Rp {invoice.breakdown.uniqueVerificationCodeIdr}</div>}
                      </td>
                      <td className="px-3 py-3">{order ? orderStatusLabels[order.orderStatus] : '—'}</td>
                      <td className="px-3 py-3">
                        {invoice?.paymentStatus.toUpperCase() ?? '—'}
                        {invoice?.paidAt && <div className="text-[11px] text-teal-muted">{invoice.paidAt}</div>}
                        {invoice?.paymentStatus === 'unpaid' && <div className="text-[11px] text-teal-muted">{t('Jatuh tempo', 'Due')} {invoice.dueDate}</div>}
                      </td>
                      <td className="px-3 py-3">
                        {invoice && (
                          <div className="flex flex-col items-start gap-2 text-[12px] font-semibold">
                            <Link to={`/checkout/invoice/${encodeURIComponent(invoice.invoiceNumber)}`} className="text-coral hover:underline">
                              #{invoice.invoiceNumber}
                            </Link>
                            {proof && isBackendApiEnabled() && (
                              <a href={hostunerBackendApi.tickets.getAttachmentUrl(proof.numericId ?? proof.id)} target="_blank" rel="noreferrer" className="whitespace-nowrap text-teal hover:underline">
                                {t('Lihat Bukti Bayar', 'View Payment Proof')}
                              </a>
                            )}
                            {invoice.paymentStatus === 'unpaid' && order?.orderStatus !== 'cancelled' && (
                              <button type="button" onClick={() => setInvoiceToConfirm(invoice)} className="whitespace-nowrap rounded-full bg-green-cta px-3 py-1.5 text-white hover:bg-green-cta-hover">
                                {t('Tandai Lunas', 'Mark as Paid')}
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Manage Static QRIS Channels List + Add/Edit Secondary Outlet Form */}
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <form
            onSubmit={(e) => {
              void handleSaveQrisChannel(e)
            }}
            noValidate
            className="rounded-[20px] border border-salmon-border bg-white p-6 shadow-soft"
          >
            <h2 className="text-[16px] font-bold text-teal">
              {editingChannelId
                ? t('Edit Kanal QRIS Statis', 'Edit Static QRIS Channel')
                : t('+ Tambah Kanal / Outlet QRIS Statis', '+ Add Static QRIS Channel / Outlet')}
            </h2>
            <p className="mt-1 text-[12px] text-teal-muted">
              {t(
                'Kelola profil outlet QRIS statis resmi Hostuner yang tersimpan langsung pada database server.',
                'Manage official Hostuner static QRIS outlet profiles saved directly on the server database.'
              )}
            </p>

            <div className="mt-4 space-y-3.5">
              <div>
                <label htmlFor="qris-name" className="block text-[12px] font-semibold text-teal">
                  {t('Nama Kanal QRIS *', 'QRIS Channel Name *')}
                </label>
                <input
                  id="qris-name"
                  type="text"
                  value={channelName}
                  onChange={(e) => setChannelName(e.target.value)}
                  placeholder={t(
                    'Contoh: QRIS Statis Cabang Surakarta',
                    'Example: Static QRIS Surakarta Branch'
                  )}
                  className="mt-1 w-full rounded-[12px] border border-border-soft bg-input-bg px-3.5 py-2 text-[13px] text-charcoal focus:border-coral focus:bg-white focus:outline-none"
                />
                <FieldError message={errors.channelName} />
              </div>

              <div>
                <label htmlFor="qris-nmid" className="block text-[12px] font-semibold text-teal">
                  NMID / Merchant ID *
                </label>
                <input
                  id="qris-nmid"
                  type="text"
                  value={nmid}
                  onChange={(e) => setNmid(e.target.value)}
                  placeholder={t('Contoh: ID1025008941299', 'Example: ID1025008941299')}
                  className="mt-1 w-full rounded-[12px] border border-border-soft bg-input-bg px-3.5 py-2 text-[13px] text-charcoal focus:border-coral focus:bg-white focus:outline-none"
                />
                <FieldError message={errors.nmid} />
              </div>

              <div>
                <label htmlFor="qris-holder" className="block text-[12px] font-semibold text-teal">
                  {t('Nama Merchant *', 'Merchant Name *')}
                </label>
                <input
                  id="qris-holder"
                  type="text"
                  value={merchantName}
                  onChange={(e) => setMerchantName(e.target.value)}
                  className="mt-1 w-full rounded-[12px] border border-border-soft bg-input-bg px-3.5 py-2 text-[13px] text-charcoal focus:border-coral focus:bg-white focus:outline-none"
                />
                <FieldError message={errors.merchantName} />
              </div>

              <div>
                <label htmlFor="qris-verify" className="block text-[12px] font-semibold text-teal">
                  {t('Mode Verifikasi', 'Verification Mode')}
                </label>
                <input
                  id="qris-verify"
                  type="text"
                  value={verificationNote}
                  onChange={(e) => setVerificationNote(e.target.value)}
                  className="mt-1 w-full rounded-[12px] border border-border-soft bg-input-bg px-3.5 py-2 text-[13px] text-charcoal focus:border-coral focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <button
                type="submit"
                className="rounded-full bg-green-cta px-5 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-green-cta-hover"
              >
                {editingChannelId
                  ? t('Simpan Perubahan Kanal', 'Save Channel Changes')
                  : t('+ Simpan Kanal QRIS', '+ Save QRIS Channel')}
              </button>
              {editingChannelId && (
                <button
                  type="button"
                  onClick={handleCancelEditChannel}
                  className="rounded-full border border-border-soft bg-blush px-4 py-2.5 text-[13px] font-semibold text-teal hover:border-salmon"
                >
                  {t('Batal', 'Cancel')}
                </button>
              )}
            </div>
          </form>

          <section className="rounded-[20px] border border-salmon-border bg-white p-6 shadow-soft">
            <h2 className="text-[16px] font-bold text-teal">
              {t(
                `Daftar Kanal QRIS Terdaftar (${state.paymentMethods.length})`,
                `Registered QRIS Channels (${state.paymentMethods.length})`
              )}
            </h2>
            <p className="mt-1 text-[12px] text-teal-muted">
              {t('Kanal utama Hostuner (', 'The primary Hostuner channel (')}
              <code className="text-teal">qris-statis</code>
              {t(
                ') selalu dipertahankan agar pembayaran pelanggan tetap berjalan.',
                ') is always preserved so customer payments keep running.'
              )}
            </p>

            <div className="mt-4 space-y-3">
              {state.paymentMethods.map((pm) => {
                const isPrimary = pm.id === 'qris-statis'
                const disableDeactivate = pm.active && activeCount <= 1
                return (
                  <div
                    key={pm.id}
                    className="rounded-[14px] border border-border-soft bg-blush p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[14px] font-bold text-teal">{pm.name}</span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                          pm.active ? 'bg-green-soft text-green-cta' : 'bg-salmon-tint text-coral'
                        }`}
                      >
                        {pm.active ? t('AKTIF', 'ACTIVE') : t('NONAKTIF', 'INACTIVE')}
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-[12px] text-charcoal">NMID: {pm.accountNumber}</p>
                    <p className="text-[12px] text-teal-muted">
                      {pm.accountHolder} · {pm.verificationType}
                    </p>

                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleStartEditChannel(pm)}
                        className="rounded-full border border-teal/30 bg-white px-3.5 py-1 text-[11px] font-semibold text-teal hover:bg-mint-strip"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={disableDeactivate}
                        title={
                          disableDeactivate
                            ? t(
                                'Minimal 1 kanal QRIS Statis harus tetap aktif untuk proses checkout.',
                                'At least 1 Static QRIS channel must remain active for checkout.'
                              )
                            : undefined
                        }
                        onClick={() => {
                          void togglePaymentMethod(pm.id)
                        }}
                        className="rounded-full border border-teal/30 bg-white px-3.5 py-1 text-[11px] font-semibold text-teal hover:bg-mint-strip disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        {pm.active ? t('Nonaktifkan', 'Deactivate') : t('Aktifkan', 'Activate')}
                      </button>
                      {!isPrimary && (
                        <button
                          type="button"
                          onClick={() => setPmToDelete(pm)}
                          className="rounded-full border border-salmon bg-salmon-tint px-3.5 py-1 text-[11px] font-semibold text-coral hover:bg-coral hover:text-white"
                        >
                          {t('Hapus', 'Delete')}
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </section>
        </div>
      </div>

      <ConfirmModal
        open={Boolean(invoiceToConfirm)}
        title={t(
          `Konfirmasi Pelunasan #${invoiceToConfirm?.invoiceNumber ?? ''}?`,
          `Confirm Payment for #${invoiceToConfirm?.invoiceNumber ?? ''}?`
        )}
        description={
          invoiceToConfirm
            ? t(
                `Konfirmasi bahwa pembayaran QRIS Statis dari ${invoiceToConfirm.customerName} sebesar ${formatPrice(invoiceToConfirm.breakdown.totalDueIdr)} telah masuk. Status pesanan akan otomatis berubah menjadi ACTIVE.`,
                `Confirm that the Static QRIS payment from ${invoiceToConfirm.customerName} for ${formatPrice(invoiceToConfirm.breakdown.totalDueIdr)} has been received. The order status will automatically change to ACTIVE.`
              )
            : ''
        }
        confirmLabel={t('Konfirmasi PAID', 'Confirm PAID')}
        cancelLabel={t('Batal', 'Cancel')}
        tone="green"
        onCancel={() => setInvoiceToConfirm(null)}
        onConfirm={() => {
          if (invoiceToConfirm) {
            void markInvoicePaid(invoiceToConfirm.id)
          }
          setInvoiceToConfirm(null)
        }}
      />

      <ConfirmModal
        open={Boolean(pmToDelete)}
        title={t(
          `Hapus Kanal "${pmToDelete?.name ?? ''}"?`,
          `Delete Channel "${pmToDelete?.name ?? ''}"?`
        )}
        description={t(
          'Kanal QRIS tambahan ini akan dihapus dari daftar aktif sesi saat ini.',
          'This secondary QRIS channel will be removed from the active list.'
        )}
        confirmLabel={t('Hapus Kanal', 'Delete Channel')}
        cancelLabel={t('Batal', 'Cancel')}
        tone="coral"
        onCancel={() => setPmToDelete(null)}
        onConfirm={() => {
          if (pmToDelete) {
            void deletePaymentMethod(pmToDelete.id)
          }
          setPmToDelete(null)
        }}
      />
    </AdminAccessGuard>
  )
}
