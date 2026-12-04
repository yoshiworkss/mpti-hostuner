import type { LanguageCode } from '../types/hostuner'

const PHONE_ALLOWED_CHARS_RE = /^\+?[0-9\s\-()]+$/
const ALLOWED_TICKET_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.pdf']
export const MAX_TICKET_ATTACHMENT_BYTES = 2 * 1024 * 1024 // 2 MB

/**
 * Validates Indonesian & international ITU-T E.164 phone numbers (8–15 pure digits)
 * allowing standard phone separators (`+`, spaces, `-`, `()`) while rejecting letters/invalid symbols.
 */
export function validatePhoneNumber(rawPhone: string, language: LanguageCode = 'Indonesia'): string | null {
  const isEn = language === 'English'
  const cleaned = rawPhone.trim()

  if (!cleaned) {
    return isEn
      ? 'Phone / WhatsApp number is required (8–15 digits, e.g. 0812-3456-7890 or +62 812-3456-7890).'
      : 'Nomor HP/WhatsApp wajib diisi (8–15 digit angka, contoh: 0812-3456-7890 atau +62 812-3456-7890).'
  }

  if (!PHONE_ALLOWED_CHARS_RE.test(cleaned)) {
    return isEn
      ? 'Phone / WhatsApp number may only contain digits and standard separators (+, spaces, -, ()).'
      : 'Nomor HP/WhatsApp hanya boleh berisi angka dan pemisah telepon standar (+, spasi, -, ()).'
  }

  const digitCount = cleaned.replace(/\D/g, '').length
  if (digitCount < 8 || digitCount > 15) {
    return isEn
      ? 'Phone / WhatsApp number must contain 8–15 digits (international standard, e.g. 0812-3456-7890 or +62 812-3456-7890).'
      : 'Nomor HP/WhatsApp wajib berisi 8–15 digit angka (standar internasional, contoh: 0812-3456-7890 atau +62 812-3456-7890).'
  }

  return null
}

/**
 * Validates support/payment ticket file attachments (.jpg, .jpeg, .png, .pdf up to 2 MB).
 */
export function validateTicketAttachment(
  file: File | null,
  required: boolean,
  language: LanguageCode = 'Indonesia'
): string | null {
  const isEn = language === 'English'

  if (!file) {
    if (!required) return null
    return isEn
      ? 'QRIS payment proof (.jpg, .jpeg, .png, or .pdf, max 2 MB) is required for Payment Confirmation tickets.'
      : 'Bukti pembayaran QRIS (.jpg, .jpeg, .png, atau .pdf, maks. 2 MB) wajib diunggah untuk tiket Konfirmasi Pembayaran.'
  }

  const lowerName = file.name.toLowerCase()
  const hasValidExt = ALLOWED_TICKET_EXTENSIONS.some((ext) => lowerName.endsWith(ext))
  if (!hasValidExt) {
    return isEn
      ? 'Attachment must be a JPG, PNG, or PDF file (max 2 MB).'
      : 'Format lampiran harus berupa JPG, PNG, atau PDF (maksimal 2 MB).'
  }

  if (file.size > MAX_TICKET_ATTACHMENT_BYTES) {
    return isEn
      ? 'Attachment file size exceeds the 2 MB limit.'
      : 'Ukuran file lampiran melebihi batas maksimal 2 MB.'
  }

  return null
}
