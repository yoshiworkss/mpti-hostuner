import { Link } from 'react-router-dom'
import { useHostuner } from '../../context/useHostuner'

export function Footer() {
  const { t } = useHostuner()

  return (
    <footer className="mt-auto w-full bg-teal py-[32px] text-white">
      <div className="mx-auto flex max-w-[1064px] flex-col gap-[20px] px-4 xl:px-0">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
          <div className="flex flex-col gap-[6px]">
            <p className="text-[18px] font-bold text-white">Hostuner.Com</p>
            <p className="max-w-[300px] text-[12px] leading-relaxed text-mint">
              {t(
                'Layanan Web Hosting IIX, Proxmox VPS, Paket Sekolah & Domain Indonesia.',
                'Indonesian Web Hosting IIX, Proxmox VPS, School Packages & Domain Services.'
              )}
            </p>
          </div>

          <div className="flex flex-col gap-[8px]">
            <p className="text-[13px] font-bold text-white">
              {t('Layanan Store (9 Kategori)', 'Store Services (9 Categories)')}
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-mint-strip">
              <Link to="/store/hosting-iix" className="hover:underline">Hosting IIX</Link>
              <Link to="/store/proxmox-vps-virtualizor" className="hover:underline">Proxmox VPS Virtualizor</Link>
              <Link to="/store/paket-hosting-sekolah" className="hover:underline">{t('Paket Sekolah', 'School Packages')}</Link>
              <Link to="/domain/register" className="hover:underline">{t('Daftar Domain Baru', 'Register a New Domain')}</Link>
              <Link to="/domain/transfer" className="hover:underline">{t('Transfer Domain', 'Transfer Domain to Us')}</Link>
              <Link to="/cart" className="hover:underline">{t('Lihat Keranjang', 'View Cart')}</Link>
            </div>
          </div>

          <div className="flex flex-col gap-[8px]">
            <p className="text-[13px] font-bold text-white">{t('Dukungan & Portal Klien', 'Support & Client Portal')}</p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-mint-strip">
              <Link to="/tickets" className="hover:underline">{t('Tiket Dukungan Saya', 'My Support Tickets')}</Link>
              <Link to="/announcements" className="hover:underline">{t('Pengumuman', 'Announcements')}</Link>
              <Link to="/knowledgebase" className="hover:underline">{t('Panduan', 'Knowledgebase')}</Link>
              <Link to="/downloads" className="text-mint hover:underline">{t('Unduhan', 'Downloads')}</Link>
              <Link to="/network-status" className="text-mint hover:underline">{t('Status Jaringan', 'Network Status')}</Link>
              <Link to="/tickets/open" className="text-mint hover:underline">{t('Buka Tiket', 'Open Ticket')}</Link>
              <Link to="/affiliates" className="text-mint hover:underline">{t('Afiliasi', 'Affiliates')}</Link>
            </div>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-2 border-t border-white/15 pt-4 text-[12px] sm:flex-row sm:items-center">
          <p className="text-white">
            {t('Hak Cipta © 2026 Hostuner Webhosting. Seluruh Hak Dilindungi.', 'Copyright © 2026 Hostuner Webhosting. All Rights Reserved.')}
          </p>
          <p className="text-mint">{t('Portal Hostuner-25 • Syarat & Ketentuan', 'Hostuner-25 Portal • Terms of Service')}</p>
        </div>
      </div>
    </footer>
  )
}
