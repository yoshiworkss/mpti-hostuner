import type { PersistedStoreState } from '../services/hostunerApi'
import type { ApiResponse, LanguageCode } from '../types/hostuner'

const EXACT_EN_MAP: Record<string, string> = {
  // Categories
  'VPS Murah Indonesia': 'Affordable Indonesia VPS',
  Lisensi: 'Licenses',
  'Hosting Indonesia DirectAdmin': 'Indonesia DirectAdmin Hosting',
  'Paket Hosting Sekolah': 'School Hosting Packages',
  'Layanan Shared Hosting IIX Indonesia berbasis CloudLinux OS + Varnish dengan pilihan 8 paket lengkap.':
    'Indonesian IIX Shared Hosting powered by CloudLinux OS + Varnish with 8 complete plans.',
  'Kategori Virtual Private Server terjangkau di datacenter Indonesia.':
    'Affordable Virtual Private Server plans hosted in Indonesian datacenters.',
  'VPS khusus kebutuhan trading Forex 24/7 latensi rendah.':
    'Dedicated low-latency VPS engineered for 24/7 Forex trading.',
  'Lisensi software panel cPanel, CloudLinux, LiteSpeed, dan Softaculous.':
    'Official cPanel, CloudLinux, LiteSpeed, and Softaculous software licenses.',
  'Shared hosting Indonesia dengan kontrol panel DirectAdmin.':
    'Indonesian shared hosting powered by DirectAdmin control panel.',
  'Cloud hosting bertenaga Plesk Onyx Control Panel.':
    'Cloud hosting powered by Plesk Onyx Control Panel.',
  'Paket website khusus sekolah resmi Indonesia gratis domain .sch.id.':
    'Official Indonesian school website package with a free .sch.id domain.',
  'Kategori server virtual berbasis Proxmox VE.':
    'Virtual private server category powered by Proxmox VE.',
  'KVM VPS performa tinggi lengkap dengan panel kontrol Virtualizor.':
    'High-performance KVM VPS complete with Virtualizor control panel.',

  // Products & Specs
  'Paket Web Sekolah': 'School Web Package',
  'Hosting Pro (Gratis Domain)': 'Hosting Pro (Free Domain)',
  'Gratis Domain Resmi Sekolah (.sch.id)': 'Free Official School Domain (.sch.id)',
  'Panel Virtualizor': 'Virtualizor Control Panel',

  // Domain TLD notes
  'Khusus Sekolah Resmi': 'Official Schools Only',
  'Khusus Badan Usaha': 'Registered Businesses Only',

  // Payment Methods
  'QRIS Statis Resmi Hostuner': 'Official Hostuner Static QRIS',
  'QRIS Statis + Kode Unik Rp 128': 'Static QRIS + Unique Code Rp 128',

  // Months & Announcements
  'Agustus 2026': 'August 2026',
  'Agustus 2025': 'August 2025',
  'Oktober 2026': 'October 2026',
  'Maintenance Terjadwal Hosting': 'Scheduled Hosting Maintenance',
  'Hari: Jumat, Pukul 21:00 WIB dengan estimasi waktu 4 jam. Akan ada downtime sementara pada saat maintenance tersebut berlangsung. Terima kasih atas pengertian Anda.':
    'Day: Friday, 21:00 WIB with an estimated duration of 4 hours. Temporary downtime will occur during this maintenance window. Thank you for your understanding.',
  'Upgrade RAM Server Hosting IIX': 'Hosting IIX Server RAM Upgrade',
  'Senin akan dilakukan memory upgrade (RAM Upgrade) pada node shared hosting IIX untuk meningkatkan kecepatan respon website. Downtime diperkirakan 1 jam dari jam 10.00 WIB - 11.00 WIB.':
    'On Monday, a memory (RAM) upgrade will be performed on the IIX shared hosting node to improve website response speed. Estimated downtime is 1 hour from 10:00 WIB to 11:00 WIB.',
  'Maintenance Upgrade RAM': 'RAM Upgrade Maintenance',
  'Kamis pukul 22.00 WIB akan dilakukan maintenance upgrade RAM pada klaster CloudLinux IIX.':
    'On Thursday at 22:00 WIB, RAM upgrade maintenance will be performed on the CloudLinux IIX cluster.',
  'Pemeliharaan rutin keamanan kernel CloudLinux OS dan sertifikat SSL pada node Shared Hosting IIX.':
    'Routine CloudLinux OS kernel security and SSL certificate maintenance on the IIX Shared Hosting node.',
  'Optimalisasi Jaringan Proxmox VPS Virtualizor': 'Proxmox VPS Virtualizor Network Optimization',
  'Peningkatan konektivitas uplink IIX pada node KVM Proxmox VPS telah selesai dilaksanakan dengan kestabilan port up to 1Gbps.':
    'IIX uplink connectivity upgrades on Proxmox KVM VPS nodes have been completed with stable port speeds up to 1 Gbps.',

  // Knowledgebase Articles
  'Masuk CPanel muncul tulisan Untrusted Connection': 'cPanel Login Shows Untrusted Connection Warning',
  'Ini dikarenakan kami mengenkripsi login Cpanel anda menggunakan SSL port 2083, sehingga akan menjadi lebih aman...':
    'This happens because we encrypt your cPanel login using SSL on port 2083 for stronger security...',
  'Jika saat mengakses halaman login cPanel melalui port SSL 2083 muncul peringatan Untrusted Connection, ini disebabkan sertifikat SSL self-signed sementara pada hostname server.\n\n1. Pastikan Anda mengakses melalui tautan resmi di Client Area > My Services > Login to cPanel.\n2. Atau gunakan alamat domain utama Anda diikuti /cpanel.\n3. Koneksi Anda tetap terenkripsi aman.':
    'If you see an Untrusted Connection warning when accessing cPanel over SSL port 2083, this is caused by a temporary self-signed SSL certificate on the server hostname.\n\n1. Make sure you sign in through the official link in Client Area > My Services > Login to cPanel.\n2. Or access your primary domain followed by /cpanel.\n3. Your connection remains securely encrypted.',
  'Cara Merubah Password Cpanel': 'How to Change Your cPanel Password',
  'Panduan lengkap langkah demi langkah merubah password cPanel melalui Client Area maupun dasbor cPanel...':
    'Complete step-by-step guide to changing your cPanel password via the Client Area or cPanel dashboard...',
  'Untuk menjaga keamanan akun hosting Anda, disarankan mengganti password cPanel secara berkala. Berikut langkah mudah merubah password cPanel di Hostuner:\n\n1. Masuk ke halaman Client Area Hostuner (billing.hostuner.com) menggunakan akun Anda.\n2. Pilih menu "Services" -> "My Services", lalu klik paket Hosting IIX / Paket Sekolah Anda yang aktif.\n3. Pada menu di halaman detail layanan, klik tab "Change Password".\n4. Masukkan password cPanel baru minimal 8 karakter kombinasi huruf, angka, dan simbol, lalu klik "Save Changes".\n\nCatatan: Perubahan password cPanel ini juga otomatis memperbarui password akun FTP utama Anda.':
    'To keep your hosting account secure, we recommend updating your cPanel password periodically. Follow these steps on Hostuner:\n\n1. Sign in to the Hostuner Client Area using your account.\n2. Open "Services" -> "My Services", then select your active Hosting IIX / School Package.\n3. On the service detail page, open the "Change Password" tab.\n4. Enter a new cPanel password (at least 8 characters combining letters, numbers, and symbols), then click "Save Changes".\n\nNote: Updating your cPanel password also automatically updates your primary FTP account password.',
  'Cara Instalasi Wordpress menggunakan Softaculous': 'How to Install WordPress Using Softaculous',
  'Hosting kami menggunakan Softaculous auto installer yang menyediakan ratusan script auto install siap pakai...':
    'Our hosting includes Softaculous auto-installer with hundreds of ready-to-deploy web applications...',
  '1. Login ke cPanel akun hosting Hostuner Anda.\n2. Gulir ke bagian Softaculous Apps Installer dan klik ikon WordPress.\n3. Klik tombol "Install Now", pilih protokol https:// dan nama domain Anda.\n4. Isi Site Name, Admin Username, Password, dan Admin Email.\n5. Klik tombol "Install" dan tunggu 15–30 detik hingga instalasi selesai.':
    '1. Log in to your Hostuner cPanel account.\n2. Scroll to Softaculous Apps Installer and click the WordPress icon.\n3. Click "Install Now", choose https:// protocol and your domain name.\n4. Fill in Site Name, Admin Username, Password, and Admin Email.\n5. Click "Install" and wait 15–30 seconds for installation to complete.',
  'Lupa Password Cpanel': 'Forgot cPanel Password',
  'Jika lupa password cpanel maka langkah yang harus dilakukan adalah sama dengan melakukan reset lewat Client Area...':
    'If you forgot your cPanel password, you can easily reset it directly from the Client Area...',
  'Jika Anda lupa password cPanel akun hosting Anda:\n1. Masuk ke Portal Client Area Hostuner.\n2. Jika lupa password Client Area juga, gunakan menu Forgot Password pada halaman Login.\n3. Dari Client Area, buka Layanan Aktif lalu atur ulang kata sandi cPanel atau hubungi tim Support via Open Ticket.':
    'If you forgot your hosting cPanel password:\n1. Sign in to the Hostuner Client Area Portal.\n2. If you also forgot your Client Area password, use the Forgot Password link on the Login page.\n3. From the Client Area, open Active Services to reset your cPanel password or contact Support via Open Ticket.',
  'Cara mengamankan wordpress': 'How to Secure Your WordPress Site',
  'Wordpress merupakan CMS yang paling populer, oleh sebab itu banyak pula dijadikan target serangan brute-force...':
    'WordPress is the most popular CMS worldwide, making it a frequent target for brute-force attacks...',
  'Langkah mengamankan instalasi WordPress Anda:\n1. Selalu perbarui WordPress Core, Theme, dan Plugin ke versi terbaru.\n2. Gunakan password kuat dan ubah username default "admin".\n3. Aktifkan SSL HTTPS melalui AutoSSL cPanel Hostuner.\n4. Lakukan backup rutin melalui menu Backup Wizard cPanel.':
    'Steps to secure your WordPress installation:\n1. Always keep WordPress Core, Themes, and Plugins up to date.\n2. Use a strong password and avoid the default "admin" username.\n3. Enable HTTPS SSL through Hostuner cPanel AutoSSL.\n4. Perform regular backups via cPanel Backup Wizard.',
  'Cara Backup Hosting Cpanel': 'How to Back Up Your cPanel Hosting Account',
  'Kami melakukan backup harian otomatis, namun anda juga wajib menyimpan salinan backup mandiri di perangkat lokal...':
    'We run automated daily backups, and we also recommend keeping your own local backup copies...',
  '1. Masuk ke cPanel akun hosting Anda.\n2. Pilih menu "Backup" atau "Backup Wizard".\n3. Klik "Download a Full Account Backup" dan pilih tujuan Home Directory.\n4. Setelah arsip .tar.gz selesai dibuat, unduh ke komputer lokal Anda.':
    '1. Log in to your hosting cPanel account.\n2. Open "Backup" or "Backup Wizard".\n3. Click "Download a Full Account Backup" and select Home Directory as the destination.\n4. Once the .tar.gz archive finishes generating, download it to your local computer.',

  // Downloads
  'File_1 — Panduan Dasar cPanel Hosting.pdf': 'File_1 — Basic cPanel Hosting Guide.pdf',
  'Panduan login, upload website via File Manager, dan pembuatan database MySQL.':
    'Guide to logging in, uploading websites via File Manager, and creating MySQL databases.',
  'File_2 — Panduan Nameserver & DNS Domain.pdf': 'File_2 — Nameserver & Domain DNS Guide.pdf',
  'Cara mengarahkan ns1.hostuner.com dan ns2.hostuner.com pada domain Anda.':
    'How to point ns1.hostuner.com and ns2.hostuner.com on your domain.',
  'File_3 — Panduan Akses Virtualizor Proxmox VPS.pdf': 'File_3 — Virtualizor Proxmox VPS Access Guide.pdf',
  'Cara reinstall OS Linux (AlmaLinux, Ubuntu, Debian) dan manajemen IPv4 pada VPS.':
    'How to reinstall Linux OS (AlmaLinux, Ubuntu, Debian) and manage IPv4 addresses on your VPS.',
  'File_4 — Syarat & Ketentuan Domain Sekolah (.sch.id).pdf': 'File_4 — School Domain (.sch.id) Terms & Requirements.pdf',
  'Daftar dokumen persyaratan verifikasi domain resmi sekolah Indonesia.':
    'Required verification documents for official Indonesian school (.sch.id) domains.',

  // Tickets & Invoices
  'Konfirmasi Pembayaran QRIS Invoice #INV-2026-0892': 'QRIS Payment Confirmation for Invoice #INV-2026-0892',
  'Sudah melakukan pembayaran via QRIS Statis Hostuner sebesar Rp 399.728 (termasuk PPN 11% Rp 39.600 & kode unik Rp 128) untuk Paket Hosting Pro + domain portalbisniskami.com.':
    'Completed payment via Hostuner Static QRIS for Rp 399,728 (including 11% VAT Rp 39,600 & unique code Rp 128) for Hosting Pro + domain portalbisniskami.com.',
  'Bantuan Propagasi Domain .sch.id Paket Hosting Sekolah': 'Assistance with .sch.id Domain Propagation for School Hosting',
  'Mohon bantuan pengecekan nameserver domain sman1solo.sch.id yang baru diarahkan pagi ini.':
    'Please help check nameserver propagation for sman1solo.sch.id pointed earlier this morning.',
  'Instalasi OS AlmaLinux pada Proxmox VPS Virtualizor': 'AlmaLinux OS Installation on Proxmox VPS Virtualizor',
  'Request verifikasi template AlmaLinux 9 pada VPS M 4.8 melalui panel Virtualizor.':
    'Requesting verification of AlmaLinux 9 template on VPS M 4.8 via Virtualizor panel.',
  'Hosting Pro (600 MB Space, Unmetered, Siklus 1 Tahun)': 'Hosting Pro (600 MB Space, Unmetered, 1-Year Cycle)',
  'Registrasi Domain Resmi (portalbisniskami.com — 1 Tahun)': 'Official Domain Registration (portalbisniskami.com — 1 Year)',
  'Paket Hosting Sekolah (.sch.id)': 'School Hosting Cluster (.sch.id)',

  // Seed Logs
  'Paket Web Sekolah (gid=20): Stok diperbarui menjadi 59 Available — Rp 900.000/yr':
    'School Web Package (gid=20): Stock updated to 59 Available — Rp 900,000/yr',
  'Hosting Premier (gid=1): Paket 150 MB Space ditambahkan — Rp 150.000/yr':
    'Hosting Premier (gid=1): 150 MB Space plan added — Rp 150,000/yr',
  'Budi Santoso (budi@sman1solo.sch.id) berhasil Login (Verification Verified)':
    'Budi Santoso (budi@sman1solo.sch.id) logged in successfully (Verified)',
  'Siti Aminah (siti@bisniskami.co.id) mendaftar akun pelanggan baru':
    'Siti Aminah (siti@bisniskami.co.id) registered a new customer account',
  'Invoice #INV-2026-0892 (Rp 399.728) — Tiket Konfirmasi #948201 diterima':
    'Invoice #INV-2026-0892 (Rp 399,728) — Confirmation Ticket #948201 received',
  'Invoice #INV-2026-0880 (Rp 900.000 — Paket Sekolah) — Lunas via QRIS Statis':
    'Invoice #INV-2026-0880 (Rp 900,000 — School Package) — Paid via Static QRIS',

  // Common Backend / Toast messages
  'Email atau kata sandi salah.': 'Invalid email or password.',
  'Email sudah terdaftar.': 'Email is already registered.',
  'Alamat email ini sudah digunakan. Silakan login atau gunakan email lain.':
    'This email address is already in use. Please sign in or use another email.',
  'Format alamat email tidak valid.': 'Invalid email address format.',
  'Nama lengkap wajib diisi minimal 2 karakter.': 'Full name must be at least 2 characters.',
  'Password wajib diisi minimal 6 karakter.': 'Password must be at least 6 characters.',
  'Token verifikasi keamanan (Cloudflare Turnstile) wajib dikirim.':
    'Security verification token (Cloudflare Turnstile) is required.',
  'Centang verifikasi anti-bot terlebih dahulu.': 'Please complete the anti-bot verification first.',
  'Sesi Anda telah berakhir. Silakan login kembali.': 'Your session has expired. Please sign in again.',
  'Anda telah keluar dari sesi akun Hostuner.': 'You have signed out of your Hostuner account.',
  'Profil akun berhasil diperbarui.': 'Account profile updated successfully.',
  'Kata sandi saat ini tidak sesuai.': 'Current password is incorrect.',
  'Validasi form tiket gagal.': 'Ticket form validation failed.',
  'Subjek tiket wajib diisi minimal 3 karakter.': 'Ticket subject must be at least 3 characters.',
  'Isi pesan tiket wajib diisi minimal 5 karakter.': 'Ticket message must be at least 5 characters.',
  'Bukti pembayaran QRIS (.jpg, .jpeg, .png, atau .pdf, maks. 2 MB) wajib diunggah untuk tiket Konfirmasi Pembayaran.':
    'QRIS payment proof (.jpg, .jpeg, .png, or .pdf, max 2 MB) is required for Payment Confirmation tickets.',
  'Format lampiran harus berupa JPG, PNG, atau PDF (maksimal 2 MB).':
    'Attachment must be a JPG, PNG, or PDF file (max 2 MB).',
  'Pesan pra-penjualan Anda berhasil dikirim ke tim Hostuner!':
    'Your pre-sales inquiry has been sent to the Hostuner team!',
  'Keranjang belanja kosong.': 'Shopping cart is empty.',
  'Item dihapus dari Shopping Cart.': 'Item removed from Shopping Cart.',
  'Data demo berhasil direset ke kondisi awal.': 'Demo data has been reset to its initial state.',
}

const REGEX_EN_RULES: Array<[RegExp, (...args: string[]) => string]> = [
  [/^Selamat datang,\s*(.+?)!$/i, (_, name) => `Welcome, ${name}!`],
  [/^Tiket bantuan\s+(#\d+)\s+berhasil dikirim\.?$/i, (_, num) => `Support ticket ${num} submitted successfully.`],
  [/^Invoice\s+#?([\w-]+)\s+berhasil diterbitkan\.?$/i, (_, num) => `Invoice #${num} generated successfully.`],
  [/^Invoice\s+#?([\w-]+)\s+berhasil ditandai LUNAS.*$/i, (_, num) => `Invoice #${num} marked as PAID and customer service activated.`],
  [/^Tagihan\s+#?([\w-]+)\s+berhasil ditandai lunas.*$/i, (_, num) => `Invoice #${num} marked as PAID.`],
  [/^Produk\s+(.+?)\s+berhasil ditambahkan\.?$/i, (_, name) => `Product ${name} added successfully.`],
  [/^Produk\s+(.+?)\s+berhasil diperbarui\.?$/i, (_, name) => `Product ${name} updated successfully.`],
  [/^Produk\s+(.+?)\s+berhasil dihapus\.?$/i, (_, name) => `Product ${name} deleted successfully.`],
  [/^User\s+(.+?)\s+berhasil ditambahkan\.?$/i, (_, name) => `User ${name} added successfully.`],
  [/^User\s+(.+?)\s+berhasil diperbarui\.?$/i, (_, name) => `User ${name} updated successfully.`],
  [/^User\s+(.+?)\s+berhasil dihapus\.?$/i, (_, name) => `User ${name} deleted successfully.`],
  [/^Pengumuman\s+(.+?)\s+berhasil ditambahkan\.?$/i, (_, title) => `Announcement ${title} added successfully.`],
  [/^Pengumuman\s+(.+?)\s+berhasil diperbarui\.?$/i, (_, title) => `Announcement ${title} updated successfully.`],
  [/^Pengumuman\s+berhasil dihapus\.?$/i, () => 'Announcement deleted successfully.'],
  [/^Artikel\s+(.+?)\s+berhasil ditambahkan\.?$/i, (_, title) => `Article ${title} added successfully.`],
  [/^Artikel\s+(.+?)\s+berhasil diperbarui\.?$/i, (_, title) => `Article ${title} updated successfully.`],
  [/^Artikel\s+berhasil dihapus\.?$/i, () => 'Article deleted successfully.'],
  [/^Mengunduh berkas PDF:\s*(.+)$/i, (_, file) => `Downloading PDF file: ${file}`],
  [/^Berhasil mengunduh\s+(.+)$/i, (_, rest) => `Successfully downloaded ${rest}`],
  [/^Nominal tepat\s+(.+?)\s+disalin!$/i, (_, amt) => `Exact amount ${amt} copied!`],
  [/^Promo\s+(\S+)\s+berhasil diverifikasi!$/i, (_, code) => `Promo code ${code} verified successfully!`],
  [/^Kode promo\s+(.+?)\s+valid\s+—\s+(.+)$/i, (_, code) => `Promo code ${code} is valid and applied.`],
  [/^Registrasi Domain Resmi\s*\((.+?)\s+—\s+1 Tahun\)$/i, (_, dom) => `Official Domain Registration (${dom} — 1 Year)`],
  [/^Transfer Domain\s*\((.+?)\s+—\s+1 Tahun\)$/i, (_, dom) => `Domain Transfer (${dom} — 1 Year)`],
  [/^Domain Eksternal\s*\((.+?)\)$/i, (_, dom) => `Existing Domain (${dom})`],
  [/^Tiket\s+(#\d+)\s+\((.+?)\)\s+dikirim oleh\s+(.+)$/i, (_, num, dept, email) => `Ticket ${num} (${dept === 'Konfirmasi Pembayaran' ? 'Payment Confirmation' : dept}) submitted by ${email}`],
  [/^Data akun\s+(.+?)\s+ditambahkan Admin$/i, (_, rest) => `Account ${rest} added by Admin`],
  [/^Data akun\s+(.+?)\s+diperbarui Admin$/i, (_, rest) => `Account ${rest} updated by Admin`],
]

export function translateTextToEnglish(text: string): string {
  if (!text) return text
  const trimmed = text.trim()
  if (EXACT_EN_MAP[trimmed]) return EXACT_EN_MAP[trimmed]

  for (const [pattern, formatter] of REGEX_EN_RULES) {
    const match = trimmed.match(pattern)
    if (match) {
      return formatter(...match)
    }
  }

  // Fallback token cleanups for mixed Indonesian strings in logs/items
  return trimmed
    .replace(/\bSiklus 1 Tahun\b/g, '1-Year Cycle')
    .replace(/\bSiklus Bulanan\b/g, 'Monthly Cycle')
    .replace(/\bKonfirmasi Pembayaran\b/g, 'Payment Confirmation')
    .replace(/\bQRIS Statis\b/g, 'Static QRIS')
    .replace(/\bGratis Domain\b/g, 'Free Domain')
    .replace(/\bLunas\b/g, 'Paid')
    .replace(/\bAgustus\b/g, 'August')
    .replace(/\bOktober\b/g, 'October')
    .replace(/\bMei\b/g, 'May')
    .replace(/\bDes\b/g, 'Dec')
    .replace(/\bAgt\b/g, 'Aug')
    .replace(/\bOkt\b/g, 'Oct')
}

export function localizeText(text: string, language: LanguageCode): string {
  return language === 'English' ? translateTextToEnglish(text) : text
}

export function localizeApiResponse<T>(res: ApiResponse<T>, language: LanguageCode): ApiResponse<T> {
  if (language !== 'English') return res
  const nextErrors = res.errors
    ? Object.fromEntries(
        Object.entries(res.errors).map(([k, v]) => [k, translateTextToEnglish(v)])
      )
    : undefined
  return {
    ...res,
    message: translateTextToEnglish(res.message),
    errors: nextErrors,
  }
}

export function localizeStateForLanguage(
  state: PersistedStoreState,
  language: LanguageCode
): PersistedStoreState {
  if (language !== 'English') return state

  return {
    ...state,
    categories: state.categories.map((cat) => ({
      ...cat,
      name: translateTextToEnglish(cat.name),
      description: translateTextToEnglish(cat.description),
    })),
    products: state.products.map((prod) => ({
      ...prod,
      name: translateTextToEnglish(prod.name),
      specs: prod.specs.map((s) => translateTextToEnglish(s)),
    })),
    paymentMethods: state.paymentMethods.map((pm) => ({
      ...pm,
      name: translateTextToEnglish(pm.name),
      verificationType: translateTextToEnglish(pm.verificationType),
    })),
    announcements: state.announcements.map((ann) => ({
      ...ann,
      title: translateTextToEnglish(ann.title),
      body: translateTextToEnglish(ann.body),
    })),
    kbArticles: state.kbArticles.map((kb) => ({
      ...kb,
      title: translateTextToEnglish(kb.title),
      snippet: translateTextToEnglish(kb.snippet),
      content: translateTextToEnglish(kb.content),
    })),
    downloads: state.downloads.map((dl) => ({
      ...dl,
      fileName: translateTextToEnglish(dl.fileName),
      description: translateTextToEnglish(dl.description),
    })),
    tickets: state.tickets.map((tk) => ({
      ...tk,
      subject: translateTextToEnglish(tk.subject),
      message: translateTextToEnglish(tk.message),
    })),
    invoices: state.invoices.map((inv) => ({
      ...inv,
      paymentMethodName: translateTextToEnglish(inv.paymentMethodName),
      itemsSummary: inv.itemsSummary.map((line) => translateTextToEnglish(line)),
    })),
    logs: state.logs.map((log) => ({
      ...log,
      timestamp: translateTextToEnglish(log.timestamp),
      message: translateTextToEnglish(log.message),
    })),
  }
}
