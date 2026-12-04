/**
 * Shared Backend input validation helpers.
 * Supports Indonesian & international ITU-T E.164 phone numbers (8–15 pure digits)
 * with standard phone separators (`+`, spaces, `-`, `()`), while rejecting letters/invalid symbols.
 */

const PHONE_ALLOWED_CHARS_RE = /^\+?[0-9\s\-()]+$/

export function validatePhoneNumber(rawPhone) {
  const cleaned = String(rawPhone ?? '').trim()
  if (!cleaned) {
    return 'Nomor HP/WhatsApp wajib diisi (8–15 digit angka, contoh: 0812-3456-7890 atau +62 812-3456-7890).'
  }
  if (!PHONE_ALLOWED_CHARS_RE.test(cleaned)) {
    return 'Nomor HP/WhatsApp hanya boleh berisi angka dan pemisah telepon standar (+, spasi, -, ()).'
  }
  const digitCount = cleaned.replace(/\D/g, '').length
  if (digitCount < 8 || digitCount > 15) {
    return 'Nomor HP/WhatsApp wajib berisi 8–15 digit angka (standar internasional, contoh: 0812-3456-7890 atau +62 812-3456-7890).'
  }
  return null
}
