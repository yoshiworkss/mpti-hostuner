import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { DEFAULT_CAPTCHA_CODE, generateCaptchaCode } from '../components/auth/captchaUtils'
import { VerificationCaptchaWidget } from '../components/auth/VerificationCaptchaWidget'
import { FigmaIcon } from '../components/icons/FigmaIcon'
import { PageShell } from '../components/layout/PageShell'
import { FieldError } from '../components/ui/FeedbackStates'
import { useHostuner } from '../context/useHostuner'
import { useRevisionCart } from '../context/useRevisionCart'
import { isBackendApiEnabled } from '../services/apiClient'
import { validatePhoneNumber } from '../utils/validation'

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
}

/**
 * Revision 3.1 Login Page (`/login`, Figma Screen 34):
 * - Q6: `Login as Admin` button stays visible and switches the form into Admin Login Mode
 *   (requiring admin email, password, and Captcha — no 1-click authentication bypass).
 * - Q5: Quick-fill demo helper renders ONLY in `import.meta.env.DEV` and disappears in production builds.
 * - Q3: Displays pending cart/checkout notice when redirected from a guest action and resumes cleanly after login.
 */
export function LoginRevisionPage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { state, t, loginUser, resendVerificationEmail } = useHostuner()
  const { pendingAuthItem } = useRevisionCart()

  const redirectTo = searchParams.get('redirect')
  const initialMode = searchParams.get('mode') === 'admin' ? 'admin' : 'client'
  const isDev = import.meta.env.DEV

  const [loginMode, setLoginMode] = useState<'client' | 'admin'>(initialMode)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(false)
  const [captchaCode, setCaptchaCode] = useState(DEFAULT_CAPTCHA_CODE)
  const [captchaInput, setCaptchaInput] = useState('')
  const [turnstileChecked, setTurnstileChecked] = useState(false)
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null)
  const [turnstileResetSignal, setTurnstileResetSignal] = useState(0)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null)
  const [resendLoading, setResendLoading] = useState(false)
  const [resendPreviewUrl, setResendPreviewUrl] = useState<string | null>(null)
  const [resendNotice, setResendNotice] = useState<string | null>(null)
  const [errors, setErrors] = useState<{ email?: string; password?: string; captcha?: string }>({})

  function handleQuickFillDev() {
    setEmail(loginMode === 'admin' ? 'admin@hostuner.com' : 'budi@sman1solo.sch.id')
    setPassword('Hostuner25!')
    setCaptchaInput(captchaCode)
    setTurnstileChecked(true)
    setTurnstileToken('turnstile-local-verified')
    setErrors({})
  }

  function handleSwitchMode(nextMode: 'client' | 'admin') {
    setLoginMode(nextMode)
    setErrors({})
    setEmail('')
    setPassword('')
  }

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (isSubmitting) return
    const cleanEmail = email.trim().toLowerCase()
    const nextErrors: { email?: string; password?: string; captcha?: string } = {}

    if (!cleanEmail || !isValidEmail(cleanEmail)) {
      nextErrors.email =
        loginMode === 'admin'
          ? t(
              'Masukkan alamat email Administrator yang valid (contoh: admin@hostuner.com).',
              'Please enter a valid Administrator email address (e.g. admin@hostuner.com).'
            )
          : t(
              'Masukkan alamat email yang valid (contoh: budi@sman1solo.sch.id).',
              'Please enter a valid email address (e.g. budi@sman1solo.sch.id).'
            )
    }
    if (password.trim().length < 6) {
      nextErrors.password = t('Password wajib diisi minimal 6 karakter.', 'Password must be at least 6 characters.')
    }
    if (captchaInput.trim().toUpperCase() !== captchaCode.toUpperCase()) {
      nextErrors.captcha = t(
        `Kode keamanan tidak cocok. Masukkan "${captchaCode}" sesuai gambar.`,
        `Security code does not match. Enter "${captchaCode}" as shown.`
      )
    } else if (!turnstileChecked) {
      nextErrors.captcha = t(
        'Centang verifikasi anti-bot (Cloudflare Turnstile) sebelum masuk.',
        'Please complete the anti-bot verification (Cloudflare Turnstile) before logging in.'
      )
    }

    if (nextErrors.email || nextErrors.password || nextErrors.captcha) {
      setErrors(nextErrors)
      return
    }

    // In local fallback mode (when Backend API is disabled), check against local state.users
    if (!isBackendApiEnabled()) {
      const matchedUser = state.users.find((u) => u.email.toLowerCase() === cleanEmail)
      if (!matchedUser) {
        setErrors({
          email: t(
            'Email belum terdaftar. Silakan periksa kembali atau daftar akun baru.',
            'Email is not registered yet. Please check again or register a new account.'
          ),
        })
        return
      }
      if (loginMode === 'admin' && matchedUser.role !== 'admin') {
        setErrors({
          email: t(
            'Akun ini tidak memiliki hak akses Administrator. Gunakan akun Admin atau kembali ke Login Client.',
            'This account does not have Administrator privileges. Use an Admin account or return to Client Login.'
          ),
        })
        return
      }
      if (matchedUser.status === 'SUSPENDED') {
        setErrors({
          email: t(
            'Akun ini sedang berstatus SUSPENDED. Hubungi tim Support Hostuner.',
            'This account is currently SUSPENDED. Please contact Hostuner Support.'
          ),
        })
        return
      }
    }

    setErrors({})
    setUnverifiedEmail(null)
    setResendNotice(null)
    setResendPreviewUrl(null)
    setIsSubmitting(true)
    try {
      const res = await loginUser(cleanEmail, loginMode === 'admin' ? 'admin' : 'customer', {
        password,
        turnstileToken: turnstileToken ?? (turnstileChecked ? 'turnstile-local-verified' : undefined),
      })

      if (!res.success || !res.data) {
        setTurnstileResetSignal((c) => c + 1)
        if (res.errors?.code === 'EMAIL_NOT_VERIFIED') {
          setUnverifiedEmail(cleanEmail)
        }
        setErrors({
          email: res.errors?.email ?? (!res.errors?.password && !res.errors?.captcha ? res.message : undefined),
          password: res.errors?.password,
          captcha: res.errors?.captcha,
        })
        return
      }

      if (redirectTo) {
        navigate(redirectTo, { replace: true })
      } else {
        navigate(res.data.role === 'admin' ? '/admin' : '/client', { replace: true })
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleResendFromLogin() {
    if (!unverifiedEmail || resendLoading) return
    setResendLoading(true)
    try {
      const res = await resendVerificationEmail(unverifiedEmail, redirectTo ?? undefined)
      if (res.success && res.data) {
        setResendNotice(res.message)
        setResendPreviewUrl(res.data.verificationPreviewUrl ?? null)
      } else {
        setResendNotice(res.message)
      }
    } finally {
      setResendLoading(false)
    }
  }

  return (
    <PageShell>
      <div className="mx-auto max-w-[980px] rounded-[24px] border border-salmon-border bg-white p-5 shadow-soft md:p-7">
        <div className="grid grid-cols-1 gap-7 md:grid-cols-12">
          {/* Left Soft Salmon Panel */}
          <div className="flex flex-col items-center justify-center rounded-[18px] bg-salmon px-7 py-10 text-center text-white md:col-span-5 md:py-12">
            <span className="rounded-full bg-white px-4 py-1 text-[11px] font-bold tracking-wider text-coral uppercase">
              {loginMode === 'admin' ? t('Akses Portal Admin', 'Admin Portal Access') : t('Portal Hostuner', 'Hostuner Portal')}
            </span>
            <h1 className="mt-5 text-[28px] font-bold leading-tight">
              {loginMode === 'admin' ? (
                <>
                  {t('Portal Admin', 'Admin Portal')}
                  <br />
                  Hostuner.Com
                </>
              ) : (
                <>
                  {t('Selamat Datang Kembali di', 'Welcome Back to')}
                  <br />
                  Hostuner.Com
                </>
              )}
            </h1>
            <p className="mt-3 max-w-[270px] text-[13px] leading-relaxed text-white/95">
              {loginMode === 'admin'
                ? t(
                    'Masuk menggunakan kredensial Administrator terverifikasi untuk mengelola katalog, akun, dan tagihan.',
                    'Sign in with verified Administrator credentials to manage catalogs, accounts, and billing.'
                  )
                : t(
                    'Kelola domain, paket hosting, dan tagihan Anda dalam satu tempat.',
                    'Manage your domains, hosting packages, and invoices in one place.'
                  )}
            </p>
          </div>

          {/* Right Form Panel */}
          <div className="flex flex-col justify-center px-1 py-2 md:col-span-7 md:px-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[28px] font-bold text-teal">
                {loginMode === 'admin' ? t('Masuk Admin', 'Admin Login') : t('Masuk', 'Login')}
              </h2>
              {loginMode === 'admin' && (
                <button
                  type="button"
                  onClick={() => handleSwitchMode('client')}
                  className="text-[12px] font-semibold text-coral hover:underline"
                >
                  {t('← Kembali ke Login Client', '← Back to Client Login')}
                </button>
              )}
            </div>
            <p className="mt-1 text-[13px] text-teal-muted">
              {loginMode === 'admin'
                ? t(
                    'Masukkan email Admin, kata sandi, dan kode keamanan untuk masuk ke Dashboard Admin.',
                    'Enter your Admin email, password, and security code to sign in to the Admin Dashboard.'
                  )
                : t('Selamat datang kembali! Masukkan detail akun Anda di bawah ini.', 'Welcome back! Enter your details below')}
            </p>

            {/* Pending Cart/Checkout Context Notice (Q3) */}
            {pendingAuthItem && (
              <div className="mt-4 rounded-[12px] border border-salmon bg-salmon-tint/65 px-4 py-2.5 text-[12px] text-charcoal">
                {t('Pesanan tertunda:', 'Pending order:')}{' '}
                <strong className="text-coral">
                  {pendingAuthItem.item.productName ?? pendingAuthItem.item.domainName}
                </strong>{' '}
                {t(
                  'akan otomatis dilanjutkan setelah Anda berhasil masuk.',
                  'will automatically resume once you sign in.'
                )}
              </div>
            )}

            {/* Unverified Email Notice (UC-04 EX-02 / NF-02.7) */}
            {unverifiedEmail && (
              <div className="mt-4 space-y-2.5 rounded-[14px] border border-coral bg-salmon-tint/65 p-4 text-[12px] text-charcoal">
                <p className="font-bold text-coral">
                  {t('Email Akun Belum Diverifikasi', 'Account Email Not Verified')}
                </p>
                <p>
                  {t('Akun ', 'Account ')}
                  <strong>{unverifiedEmail}</strong>
                  {t(
                    ' wajib menyelesaikan verifikasi email terlebih dahulu sebelum dapat masuk ke sistem.',
                    ' must complete email verification before signing in.'
                  )}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={resendLoading}
                    onClick={() => {
                      void handleResendFromLogin()
                    }}
                    className="rounded-full bg-teal px-4 py-1.5 text-[12px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    {resendLoading
                      ? t('Mengirim Ulang...', 'Resending...')
                      : t('Kirim Ulang Email Verifikasi', 'Resend Verification Email')}
                  </button>
                  {resendPreviewUrl && (
                    <a
                      href={resendPreviewUrl}
                      className="rounded-full bg-green-cta px-4 py-1.5 text-[12px] font-semibold text-white hover:bg-green-cta-hover"
                    >
                      {t('Buka Tautan Verifikasi →', 'Open Verification Link →')}
                    </a>
                  )}
                </div>
                {resendNotice && <p className="font-semibold text-teal">{resendNotice}</p>}
              </div>
            )}

            <form onSubmit={handleLoginSubmit} className="mt-5 space-y-4">
              <div>
                <label htmlFor="login-email" className="block text-[12px] font-bold text-teal">
                  {t('Alamat Email', 'Email Address')}
                </label>
                <div className="mt-1.5 flex items-center gap-2.5 rounded-[12px] border border-border-soft bg-input-bg px-4 py-2.5 focus-within:border-salmon focus-within:bg-white">
                  <FigmaIcon name="at" size={16} className="text-teal-muted" />
                  <input
                    id="login-email"
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value)
                      if (errors.email) setErrors((prev) => ({ ...prev, email: undefined }))
                    }}
                    placeholder={
                      loginMode === 'admin' ? 'admin@hostuner.com' : t('Masukkan email di sini', 'Enter Email here')
                    }
                    className="w-full bg-transparent text-[13px] text-charcoal placeholder:text-teal-muted focus:outline-none"
                  />
                </div>
                <FieldError message={errors.email} />
              </div>

              <div>
                <label htmlFor="login-password" className="block text-[12px] font-bold text-teal">
                  {t('Kata Sandi', 'Password')}
                </label>
                <div className="mt-1.5 flex items-center gap-2.5 rounded-[12px] border border-border-soft bg-input-bg px-4 py-2.5 focus-within:border-salmon focus-within:bg-white">
                  <FigmaIcon name="lock" size={16} className="text-teal-muted" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value)
                      if (errors.password) setErrors((prev) => ({ ...prev, password: undefined }))
                    }}
                    placeholder={t('Masukkan kata sandi di sini', 'Enter Password here')}
                    className="w-full bg-transparent text-[13px] text-charcoal placeholder:text-teal-muted focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="text-[11px] font-semibold text-teal-muted hover:text-coral"
                  >
                    {showPassword ? t('Sembunyikan', 'Hide') : t('Tampilkan', 'Show')}
                  </button>
                </div>
                <FieldError message={errors.password} />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                <label className="flex cursor-pointer items-center gap-2 text-teal-muted">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-3.5 w-3.5 rounded accent-coral"
                  />
                  <span>{t('Ingat Saya', 'Remember Me')}</span>
                </label>

                {isDev && (
                  <button
                    type="button"
                    onClick={handleQuickFillDev}
                    className="font-semibold text-coral hover:underline"
                  >
                    {loginMode === 'admin'
                      ? t('Dev: Isi Kredensial Admin', 'Dev: Fill Admin Credentials')
                      : t('Dev: Isi Kredensial Budi Santoso', 'Dev: Fill Budi Santoso Credentials')}
                  </button>
                )}
              </div>

              <VerificationCaptchaWidget
                idPrefix="login"
                code={captchaCode}
                value={captchaInput}
                onChange={(val) => {
                  setCaptchaInput(val)
                  if (errors.captcha) setErrors((prev) => ({ ...prev, captcha: undefined }))
                }}
                onRefresh={() => {
                  setCaptchaCode(generateCaptchaCode())
                  setCaptchaInput('')
                }}
                turnstileChecked={turnstileChecked}
                onToggleTurnstile={(checked) => {
                  setTurnstileChecked(checked)
                  if (errors.captcha) setErrors((prev) => ({ ...prev, captcha: undefined }))
                }}
                onTurnstileToken={setTurnstileToken}
                resetSignal={turnstileResetSignal}
                error={errors.captcha}
              />

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full rounded-full bg-teal py-3 text-[14px] font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-55"
              >
                {isSubmitting
                  ? t('Memverifikasi Kredensial...', 'Verifying Credentials...')
                  : loginMode === 'admin'
                    ? t('Masuk ke Dashboard Admin', 'Sign In to Admin Dashboard')
                    : t('Masuk', 'Login')}
              </button>

              {/* Q6: Stays visible per Figma 34, switches form to Admin Mode (still requires email/password/captcha) */}
              {loginMode === 'client' && (
                <button
                  type="button"
                  onClick={() => handleSwitchMode('admin')}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-salmon bg-salmon-tint/60 py-3 text-[13px] font-bold text-coral transition-colors hover:bg-salmon-tint"
                >
                  <FigmaIcon name="dashboard" size={15} className="text-coral" />
                  <span>{t('Masuk sebagai Admin (Buka Dashboard Admin) →', 'Login as Admin (Open Admin Dashboard) →')}</span>
                </button>
              )}
            </form>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[12px] text-teal">
              <span>{t('Belum punya akun?', "Don't have an account?")}</span>
              <Link
                to={redirectTo ? `/register?redirect=${encodeURIComponent(redirectTo)}` : '/register'}
                className="font-bold text-coral hover:underline"
              >
                {t('Daftar', 'Register')}
              </Link>
              <span className="text-teal-muted">|</span>
              <Link to="/password-reset" className="font-semibold text-teal hover:text-coral hover:underline">
                {t('Lupa Kata Sandi?', 'Forgot Password?')}
              </Link>
            </div>
          </div>
        </div>
      </div>
    </PageShell>
  )
}

/**
 * Revision 3.1 Lost Password Reset Page (`/password-reset`, Figma Screen 35).
 */
export function PasswordResetRevisionPage() {
  const { t, showToast } = useHostuner()

  const [email, setEmail] = useState('')
  const [captchaCode, setCaptchaCode] = useState(DEFAULT_CAPTCHA_CODE)
  const [captchaInput, setCaptchaInput] = useState('')
  const [turnstileChecked, setTurnstileChecked] = useState(false)
  const [errors, setErrors] = useState<{ email?: string; captcha?: string }>({})
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null)

  function handleResetSubmit(e: React.FormEvent) {
    e.preventDefault()
    const cleanEmail = email.trim()
    const nextErrors: { email?: string; captcha?: string } = {}

    if (!cleanEmail || !isValidEmail(cleanEmail)) {
      nextErrors.email = t(
        'Masukkan alamat email terdaftar yang valid.',
        'Please enter a valid registered email address.'
      )
    }
    if (captchaInput.trim().toUpperCase() !== captchaCode.toUpperCase()) {
      nextErrors.captcha = t(
        `Kode keamanan tidak cocok. Masukkan "${captchaCode}".`,
        `Security code does not match. Enter "${captchaCode}".`
      )
    } else if (!turnstileChecked) {
      nextErrors.captcha = t(
        'Centang verifikasi anti-bot sebelum melanjutkan.',
        'Please complete the anti-bot verification before continuing.'
      )
    }

    if (nextErrors.email || nextErrors.captcha) {
      setErrors(nextErrors)
      return
    }

    setErrors({})
    setSubmittedEmail(cleanEmail)
    showToast(
      t(
        `Instruksi reset password dikirim ke ${cleanEmail}.`,
        `Password reset instructions sent to ${cleanEmail}.`
      )
    )
  }

  return (
    <PageShell>
      <div className="mx-auto max-w-[980px] rounded-[24px] border border-salmon-border bg-white p-5 shadow-soft md:p-7">
        <div className="grid grid-cols-1 gap-7 md:grid-cols-12">
          <div className="flex flex-col items-center justify-center rounded-[18px] bg-salmon px-7 py-10 text-center text-white md:col-span-5 md:py-12">
            <span className="rounded-full bg-white px-4 py-1 text-[11px] font-bold tracking-wider text-coral uppercase">
              {t('Pemulihan Akun', 'Account Recovery')}
            </span>
            <h1 className="mt-5 text-[28px] font-bold leading-tight">
              {t('Atur Ulang', 'Lost Password')}
              <br />
              {t('Kata Sandi', 'Reset')}
            </h1>
            <p className="mt-3 max-w-[270px] text-[13px] leading-relaxed text-white/95">
              {t(
                'Masukkan alamat email terdaftar Anda untuk menerima instruksi pengaturan ulang kata sandi.',
                'Enter your registered email address to receive password reset instructions.'
              )}
            </p>
          </div>

          <div className="flex flex-col justify-center px-1 py-2 md:col-span-7 md:px-4">
            <h2 className="text-[28px] font-bold text-teal">{t('Atur Ulang Kata Sandi', 'Lost Password Reset')}</h2>
            <p className="mt-1 text-[13px] leading-relaxed text-teal-muted">
              {t(
                'Lupa kata sandi Anda? Masukkan alamat email di bawah ini untuk memulai proses pemulihan.',
                'Forgotten your password? Enter your email address below to begin the reset process.'
              )}
            </p>

            {submittedEmail ? (
              <div className="mt-6 space-y-4 rounded-[16px] border border-green-cta bg-green-soft p-5">
                <p className="text-[15px] font-bold text-green-cta">
                  {t('✓ Tautan Pemulihan Terkirim', '✓ Recovery Link Sent')}
                </p>
                <p className="text-[13px] leading-relaxed text-charcoal">
                  {t('Jika email ', 'If the email ')}
                  <strong>{submittedEmail}</strong>
                  {t(
                    ' terdaftar di sistem Hostuner, tautan untuk mengatur ulang kata sandi telah dikirim ke kotak masuk Anda.',
                    ' is registered in the Hostuner system, a link to reset your password has been sent to your inbox.'
                  )}
                </p>
                <div className="flex flex-wrap gap-3 pt-1">
                  <Link
                    to="/login"
                    className="rounded-full bg-teal px-6 py-2 text-[13px] font-semibold text-white"
                  >
                    {t('← Kembali ke Login', '← Back to Login')}
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setSubmittedEmail(null)
                      setCaptchaCode(generateCaptchaCode())
                      setCaptchaInput('')
                      setTurnstileChecked(false)
                    }}
                    className="rounded-full border border-border-soft bg-white px-5 py-2 text-[13px] font-semibold text-teal"
                  >
                    {t('Kirim ke Email Lain', 'Send to Another Email')}
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleResetSubmit} className="mt-5 space-y-5">
                <div>
                  <label htmlFor="reset-email" className="block text-[12px] font-bold text-teal">
                    {t('Alamat Email', 'Email Address')}
                  </label>
                  <div className="mt-1.5 flex items-center gap-2.5 rounded-[12px] border border-border-soft bg-input-bg px-4 py-2.5 focus-within:border-salmon focus-within:bg-white">
                    <FigmaIcon name="at" size={16} className="text-teal-muted" />
                    <input
                      id="reset-email"
                      type="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value)
                        if (errors.email) setErrors((prev) => ({ ...prev, email: undefined }))
                      }}
                      placeholder={t('Masukkan email di sini', 'Enter Email here')}
                      className="w-full bg-transparent text-[13px] text-charcoal placeholder:text-teal-muted focus:outline-none"
                    />
                  </div>
                  <FieldError message={errors.email} />
                </div>

                <VerificationCaptchaWidget
                  idPrefix="reset"
                  code={captchaCode}
                  value={captchaInput}
                  onChange={(val) => {
                    setCaptchaInput(val)
                    if (errors.captcha) setErrors((prev) => ({ ...prev, captcha: undefined }))
                  }}
                  onRefresh={() => {
                    setCaptchaCode(generateCaptchaCode())
                    setCaptchaInput('')
                  }}
                  turnstileChecked={turnstileChecked}
                  onToggleTurnstile={(checked) => {
                    setTurnstileChecked(checked)
                    if (errors.captcha) setErrors((prev) => ({ ...prev, captcha: undefined }))
                  }}
                  error={errors.captcha}
                />

                <button
                  type="submit"
                  className="w-full rounded-full bg-teal py-3 text-[14px] font-semibold text-white transition-opacity hover:opacity-90"
                >
                  {t('Kirim', 'Submit')}
                </button>

                <div className="text-center text-[12px] text-teal">
                  {t('Ingat kata sandi Anda?', 'Remember your password?')}{' '}
                  <Link to="/login" className="font-bold text-coral hover:underline">
                    {t('← Kembali ke Login', '← Back to Login')}
                  </Link>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </PageShell>
  )
}

/**
 * Revision 3.1 Register 3-Step Page (`/register`, Figma Screens 36–38).
 */
export function RegisterRevisionPage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { state, language, t, registerCustomer, resendVerificationEmail } = useHostuner()
  const { pendingAuthItem } = useRevisionCart()

  const redirectTo = searchParams.get('redirect')

  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [company, setCompany] = useState('')
  const [address, setAddress] = useState('')
  const [city, setCity] = useState('')
  const [postcode, setPostcode] = useState('')
  const [country, setCountry] = useState('Indonesia')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [joinMailingList, setJoinMailingList] = useState(true)
  const [captchaCode, setCaptchaCode] = useState(DEFAULT_CAPTCHA_CODE)
  const [captchaInput, setCaptchaInput] = useState('')
  const [turnstileChecked, setTurnstileChecked] = useState(false)
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null)
  const [turnstileResetSignal, setTurnstileResetSignal] = useState(0)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errors, setErrors] = useState<Record<string, string | undefined>>({})
  const [verificationState, setVerificationState] = useState<{
    email: string
    deliveryMode: 'smtp' | 'simulation'
    previewUrl: string | null
  } | null>(null)
  const [resending, setResending] = useState(false)
  const [resendMessage, setResendMessage] = useState<string | null>(null)

  function clearFieldError(field: string) {
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }))
    }
  }

  function handleNextFromStep1(e: React.FormEvent) {
    e.preventDefault()
    const next: Record<string, string | undefined> = {}

    if (!firstName.trim()) next.firstName = t('Nama depan wajib diisi.', 'First name is required.')
    if (!lastName.trim()) next.lastName = t('Nama belakang wajib diisi.', 'Last name is required.')
    if (!email.trim() || !isValidEmail(email)) {
      next.email = t('Masukkan alamat email yang valid.', 'Please enter a valid email address.')
    } else if (
      !isBackendApiEnabled() &&
      state.users.some((u) => u.email.toLowerCase() === email.trim().toLowerCase())
    ) {
      next.email = t(
        'Email ini sudah terdaftar. Silakan masuk melalui halaman Login.',
        'This email is already registered. Please sign in on the Login page.'
      )
    }
    const phoneErr = validatePhoneNumber(phone, language)
    if (phoneErr) {
      next.phone = phoneErr
    }

    if (Object.values(next).some(Boolean)) {
      setErrors(next)
      return
    }
    setErrors({})
    setStep(2)
  }

  function handleNextFromStep2(e: React.FormEvent) {
    e.preventDefault()
    const next: Record<string, string | undefined> = {}

    if (address.trim().length < 5) {
      next.address = t(
        'Alamat jalan wajib diisi minimal 5 karakter.',
        'Street address must be at least 5 characters.'
      )
    }
    if (!city.trim()) next.city = t('Kota wajib diisi.', 'City is required.')
    if (postcode.trim().length < 4) next.postcode = t('Kode pos wajib diisi.', 'Postcode is required.')

    if (Object.values(next).some(Boolean)) {
      setErrors(next)
      return
    }
    setErrors({})
    setStep(3)
  }

  async function handleRegisterSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (isSubmitting) return
    const next: Record<string, string | undefined> = {}

    if (password.length < 8) {
      next.password = t('Password minimal 8 karakter.', 'Password must be at least 8 characters.')
    }
    if (confirmPassword !== password) {
      next.confirmPassword = t(
        'Konfirmasi password tidak sama dengan password.',
        'Password confirmation does not match.'
      )
    }
    if (captchaInput.trim().toUpperCase() !== captchaCode.toUpperCase()) {
      next.captcha = t(
        `Kode keamanan tidak cocok. Masukkan "${captchaCode}".`,
        `Security code does not match. Enter "${captchaCode}".`
      )
    } else if (!turnstileChecked) {
      next.captcha = t(
        'Centang verifikasi anti-bot (Cloudflare Turnstile) sebelum membuat akun.',
        'Please complete the anti-bot verification (Cloudflare Turnstile) before creating an account.'
      )
    }

    if (Object.values(next).some(Boolean)) {
      setErrors(next)
      return
    }

    setIsSubmitting(true)
    try {
      const res = await registerCustomer({
        name: `${firstName.trim()} ${lastName.trim()}`,
        email: email.trim(),
        password,
        phone: phone.trim(),
        company: company.trim() || undefined,
        address: address.trim(),
        city: city.trim(),
        postcode: postcode.trim(),
        country,
        redirectTo: redirectTo ?? undefined,
        turnstileToken: turnstileToken ?? (turnstileChecked ? 'turnstile-local-verified' : undefined),
      })

      if (!res.success || !res.data) {
        setTurnstileResetSignal((c) => c + 1)
        const nextErrs = res.errors ?? { email: res.message }
        setErrors(nextErrs)
        if (nextErrs.email || nextErrs.name || nextErrs.phone) {
          setStep(1)
        }
        return
      }

      if (res.data.verificationRequired) {
        setVerificationState({
          email: res.data.email,
          deliveryMode: res.data.deliveryMode ?? 'simulation',
          previewUrl: res.data.verificationPreviewUrl ?? null,
        })
        setResendMessage(null)
        return
      }

      navigate(redirectTo || '/client', { replace: true })
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleResendEmail() {
    if (!verificationState || resending) return
    setResending(true)
    try {
      const res = await resendVerificationEmail(verificationState.email, redirectTo ?? undefined)
      if (res.success && res.data) {
        setVerificationState({
          email: res.data.email,
          deliveryMode: res.data.deliveryMode,
          previewUrl: res.data.verificationPreviewUrl ?? null,
        })
        setResendMessage(res.message)
      } else {
        setResendMessage(res.message)
      }
    } finally {
      setResending(false)
    }
  }

  const steps = [
    { num: 1 as const, label: t('Informasi Pribadi', 'Personal Information') },
    { num: 2 as const, label: t('Alamat Penagihan', 'Billing Address') },
    { num: 3 as const, label: t('Keamanan & Captcha', 'Security & Captcha') },
  ]

  return (
    <PageShell>
      <div className="mx-auto max-w-[980px] rounded-[24px] border border-salmon-border bg-white p-5 shadow-soft md:p-7">
        <div className="grid grid-cols-1 gap-7 md:grid-cols-12">
          <div className="flex flex-col justify-start rounded-[18px] bg-salmon px-7 py-10 text-white md:col-span-4">
            <h1 className="text-[26px] font-bold leading-tight">
              {t('Buat Akun', 'Create Your')}
              <br />
              {t('Hostuner Anda', 'Hostuner Account')}
            </h1>

            <div className="mt-6 flex flex-col gap-3">
              {steps.map((item) => {
                const isActive = step === item.num
                const isDone = step > item.num
                return (
                  <button
                    key={item.num}
                    type="button"
                    disabled={item.num > step}
                    onClick={() => {
                      if (item.num < step) setStep(item.num)
                    }}
                    className={`flex w-fit items-center gap-2 rounded-full px-4 py-2 text-left text-[12px] font-bold transition-colors ${
                      isActive
                        ? 'bg-teal text-white shadow-xs'
                        : isDone
                          ? 'bg-white text-teal hover:bg-mint-strip'
                          : 'bg-white text-coral opacity-95'
                    }`}
                  >
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded-full border text-[11px] font-bold ${
                        isActive
                          ? 'border-white text-white'
                          : isDone
                            ? 'border-green-cta bg-green-soft text-green-cta'
                            : 'border-coral text-coral'
                      }`}
                    >
                      {isDone ? '✓' : item.num}
                    </span>
                    <span>{item.label}</span>
                  </button>
                )
              })}
            </div>

            <p className="mt-auto pt-8 text-[12px] text-white/90">
              {t('Sudah punya akun Hostuner?', 'Already have a Hostuner account?')}{' '}
              <Link
                to={redirectTo ? `/login?redirect=${encodeURIComponent(redirectTo)}` : '/login'}
                className="font-bold underline"
              >
                {t('Masuk di sini', 'Sign in here')}
              </Link>
            </p>
          </div>

          <div className="flex flex-col justify-center px-1 py-2 md:col-span-8 md:px-4">
            {verificationState ? (
              <div className="space-y-4">
                <span className="inline-flex rounded-full bg-green-soft px-3.5 py-1 text-[11px] font-bold tracking-wider text-green-cta uppercase">
                  {t('Pendaftaran Berhasil • Verifikasi Email', 'Registration Successful • Email Verification')}
                </span>
                <h2 className="text-[26px] font-bold text-teal">
                  {t('Verifikasi Alamat Email Anda', 'Verify Your Email Address')}
                </h2>
                <p className="text-[13px] leading-relaxed text-charcoal">
                  {t('Akun Anda untuk email ', 'Your account for email ')}
                  <strong className="text-teal">{verificationState.email}</strong>
                  {t(
                    ' berhasil disimpan. Sesuai kebijakan keamanan Hostuner, silakan selesaikan verifikasi email terlebih dahulu agar akun aktif dan dapat digunakan untuk login.',
                    ' has been saved. In accordance with Hostuner security policy, please complete email verification first to activate your account and sign in.'
                  )}
                </p>

                {verificationState.deliveryMode === 'smtp' ? (
                  <div className="rounded-[14px] border border-green-cta bg-green-soft p-4 text-[12px] text-charcoal">
                    ✓{' '}
                    {t('Tautan verifikasi telah dikirim ke kotak masuk ', 'A verification link has been sent to ')}
                    <strong>{verificationState.email}</strong>
                    {t(
                      '. Periksa folder Inbox atau Spam Anda lalu klik tombol verifikasi.',
                      '. Please check your Inbox or Spam folder and click the verification button.'
                    )}
                  </div>
                ) : (
                  <div className="space-y-2.5 rounded-[14px] border border-salmon bg-salmon-tint/60 p-4 text-[12px] text-charcoal">
                    <p className="font-bold text-coral">
                      {t(
                        'Mode Simulasi / UAT (Server SMTP belum dikonfigurasi pada .env)',
                        'Simulation / UAT Mode (SMTP server is not configured in .env)'
                      )}
                    </p>
                    <p>
                      {t(
                        'Tautan verifikasi email asli telah diterbitkan oleh server. Klik tombol di bawah ini untuk menyelesaikan verifikasi email secara langsung:',
                        'A real email verification link has been issued by the server. Click the button below to complete email verification directly:'
                      )}
                    </p>
                    {verificationState.previewUrl && (
                      <a
                        href={verificationState.previewUrl}
                        className="inline-flex items-center gap-2 rounded-full bg-green-cta px-5 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-green-cta-hover"
                      >
                        {t('✓ Verifikasi Email Sekarang →', '✓ Verify Email Now →')}
                      </a>
                    )}
                  </div>
                )}

                {resendMessage && (
                  <p className="rounded-[10px] bg-mint-strip px-3.5 py-2 text-[12px] font-semibold text-teal">
                    {resendMessage}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <Link
                    to={redirectTo ? `/login?redirect=${encodeURIComponent(redirectTo)}` : '/login'}
                    className="rounded-full bg-teal px-6 py-2.5 text-[13px] font-semibold text-white transition-opacity hover:opacity-90"
                  >
                    {t('Ke Halaman Login →', 'Go to Login Page →')}
                  </Link>
                  <button
                    type="button"
                    disabled={resending}
                    onClick={() => {
                      void handleResendEmail()
                    }}
                    className="rounded-full border border-border-soft bg-blush px-5 py-2.5 text-[13px] font-semibold text-teal hover:border-salmon disabled:opacity-50"
                  >
                    {resending
                      ? t('Mengirim Ulang...', 'Resending...')
                      : t('Kirim Ulang Email Verifikasi', 'Resend Verification Email')}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <h2 className="text-[26px] font-bold text-teal">
                  {t(`Daftar — Langkah ${step} dari 3`, `Register — Step ${step} of 3`)}
                </h2>

            {pendingAuthItem && (
              <div className="mt-3 rounded-[12px] border border-salmon bg-salmon-tint/65 px-4 py-2.5 text-[12px] text-charcoal">
                {t('Pesanan tertunda:', 'Pending order:')}{' '}
                <strong className="text-coral">
                  {pendingAuthItem.item.productName ?? pendingAuthItem.item.domainName}
                </strong>{' '}
                {t(
                  'akan otomatis dilanjutkan setelah pendaftaran selesai.',
                  'will automatically resume after registration is complete.'
                )}
              </div>
            )}

            {step === 1 && (
              <form onSubmit={handleNextFromStep1} className="mt-2 space-y-4">
                <p className="text-[13px] text-teal-muted">
                  {t(
                    'Informasi Pribadi — Masukkan detail kontak Anda di bawah ini.',
                    'Personal Information — Enter your contact details below.'
                  )}
                </p>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="reg-first-name" className="block text-[12px] font-bold text-teal">
                      {t('Nama Depan', 'First Name')}
                    </label>
                    <div className="mt-1.5 flex items-center gap-2 rounded-[12px] border border-border-soft bg-input-bg px-3.5 py-2.5 focus-within:border-salmon focus-within:bg-white">
                      <FigmaIcon name="user-filled" size={15} className="text-teal-muted" />
                      <input
                        id="reg-first-name"
                        type="text"
                        value={firstName}
                        onChange={(e) => {
                          setFirstName(e.target.value)
                          clearFieldError('firstName')
                        }}
                        placeholder={t('Masukkan Nama Depan', 'Enter First Name')}
                        className="w-full bg-transparent text-[13px] text-charcoal placeholder:text-teal-muted focus:outline-none"
                      />
                    </div>
                    <FieldError message={errors.firstName} />
                  </div>

                  <div>
                    <label htmlFor="reg-last-name" className="block text-[12px] font-bold text-teal">
                      {t('Nama Belakang', 'Last Name')}
                    </label>
                    <div className="mt-1.5 flex items-center gap-2 rounded-[12px] border border-border-soft bg-input-bg px-3.5 py-2.5 focus-within:border-salmon focus-within:bg-white">
                      <FigmaIcon name="user-filled" size={15} className="text-teal-muted" />
                      <input
                        id="reg-last-name"
                        type="text"
                        value={lastName}
                        onChange={(e) => {
                          setLastName(e.target.value)
                          clearFieldError('lastName')
                        }}
                        placeholder={t('Masukkan Nama Belakang', 'Enter Last Name')}
                        className="w-full bg-transparent text-[13px] text-charcoal placeholder:text-teal-muted focus:outline-none"
                      />
                    </div>
                    <FieldError message={errors.lastName} />
                  </div>
                </div>

                <div>
                  <label htmlFor="reg-email" className="block text-[12px] font-bold text-teal">
                    {t('Alamat Email', 'Email Address')}
                  </label>
                  <div className="mt-1.5 flex items-center gap-2 rounded-[12px] border border-border-soft bg-input-bg px-3.5 py-2.5 focus-within:border-salmon focus-within:bg-white">
                    <FigmaIcon name="at" size={15} className="text-teal-muted" />
                    <input
                      id="reg-email"
                      type="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value)
                        clearFieldError('email')
                      }}
                      placeholder={t('Masukkan email di sini', 'Enter Email here')}
                      className="w-full bg-transparent text-[13px] text-charcoal placeholder:text-teal-muted focus:outline-none"
                    />
                  </div>
                  <FieldError message={errors.email} />
                </div>

                <div>
                  <label htmlFor="reg-phone" className="block text-[12px] font-bold text-teal">
                    {t('Nomor Telepon', 'Phone Number')}
                  </label>
                  <div className="mt-1.5 flex items-center gap-2 rounded-[12px] border border-border-soft bg-input-bg px-3.5 py-2.5 focus-within:border-salmon focus-within:bg-white">
                    <FigmaIcon name="phone" size={15} className="text-teal-muted" />
                    <input
                      id="reg-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => {
                        setPhone(e.target.value)
                        clearFieldError('phone')
                      }}
                      placeholder="+62 812..."
                      className="w-full bg-transparent text-[13px] text-charcoal placeholder:text-teal-muted focus:outline-none"
                    />
                  </div>
                  <FieldError message={errors.phone} />
                </div>

                <button
                  type="submit"
                  className="mt-2 w-full rounded-full bg-teal py-3 text-[14px] font-semibold text-white transition-opacity hover:opacity-90"
                >
                  {t('Lanjut: Alamat Penagihan →', 'Next: Billing Address →')}
                </button>
              </form>
            )}

            {step === 2 && (
              <form onSubmit={handleNextFromStep2} className="mt-2 space-y-4">
                <p className="text-[13px] text-teal-muted">
                  {t(
                    'Alamat Penagihan — Digunakan untuk pajak dan pendaftaran domain resmi.',
                    'Billing Address — Used for tax and official domain registration.'
                  )}
                </p>

                <div>
                  <label htmlFor="reg-company" className="block text-[12px] font-bold text-teal">
                    {t('Nama Perusahaan / Instansi (Opsional)', 'Company Name (Optional)')}
                  </label>
                  <input
                    id="reg-company"
                    type="text"
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    placeholder={t('Nama Instansi / Sekolah / Perusahaan', 'Institution / School / Company Name')}
                    className="mt-1.5 w-full rounded-[12px] border border-border-soft bg-input-bg px-4 py-2.5 text-[13px] text-charcoal placeholder:text-teal-muted focus:border-salmon focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="reg-address" className="block text-[12px] font-bold text-teal">
                    {t('Alamat Jalan', 'Street Address')}
                  </label>
                  <input
                    id="reg-address"
                    type="text"
                    value={address}
                    onChange={(e) => {
                      setAddress(e.target.value)
                      clearFieldError('address')
                    }}
                    placeholder={t('Jl. ...', 'Street Address...')}
                    className="mt-1.5 w-full rounded-[12px] border border-border-soft bg-input-bg px-4 py-2.5 text-[13px] text-charcoal placeholder:text-teal-muted focus:border-salmon focus:bg-white focus:outline-none"
                  />
                  <FieldError message={errors.address} />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="reg-city" className="block text-[12px] font-bold text-teal">
                      {t('Kota', 'City')}
                    </label>
                    <input
                      id="reg-city"
                      type="text"
                      value={city}
                      onChange={(e) => {
                        setCity(e.target.value)
                        clearFieldError('city')
                      }}
                      placeholder="Surakarta / Jakarta"
                      className="mt-1.5 w-full rounded-[12px] border border-border-soft bg-input-bg px-4 py-2.5 text-[13px] text-charcoal placeholder:text-teal-muted focus:border-salmon focus:bg-white focus:outline-none"
                    />
                    <FieldError message={errors.city} />
                  </div>

                  <div>
                    <label htmlFor="reg-postcode" className="block text-[12px] font-bold text-teal">
                      {t('Kode Pos', 'Postcode')}
                    </label>
                    <input
                      id="reg-postcode"
                      type="text"
                      value={postcode}
                      onChange={(e) => {
                        setPostcode(e.target.value)
                        clearFieldError('postcode')
                      }}
                      placeholder="57126"
                      className="mt-1.5 w-full rounded-[12px] border border-border-soft bg-input-bg px-4 py-2.5 text-[13px] text-charcoal placeholder:text-teal-muted focus:border-salmon focus:bg-white focus:outline-none"
                    />
                    <FieldError message={errors.postcode} />
                  </div>
                </div>

                <div>
                  <label htmlFor="reg-country" className="block text-[12px] font-bold text-teal">
                    {t('Negara', 'Country')}
                  </label>
                  <select
                    id="reg-country"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="mt-1.5 w-full rounded-[12px] border border-border-soft bg-input-bg px-4 py-2.5 text-[13px] font-medium text-teal focus:border-salmon focus:bg-white focus:outline-none"
                  >
                    <option value="Indonesia">Indonesia</option>
                    <option value="Singapore">Singapore</option>
                    <option value="Malaysia">Malaysia</option>
                    <option value="United States">United States</option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="rounded-full border border-border-soft bg-blush px-6 py-3 text-[13px] font-semibold text-teal hover:border-salmon"
                  >
                    {t('← Kembali', '← Back')}
                  </button>
                  <button
                    type="submit"
                    className="flex-1 rounded-full bg-teal px-6 py-3 text-[14px] font-semibold text-white transition-opacity hover:opacity-90"
                  >
                    {t('Lanjut: Keamanan Akun →', 'Next: Account Security →')}
                  </button>
                </div>
              </form>
            )}

            {step === 3 && (
              <form onSubmit={handleRegisterSubmit} className="mt-2 space-y-4">
                <p className="text-[13px] text-teal-muted">
                  {t(
                    'Keamanan Akun — Atur kata sandi Anda dan selesaikan verifikasi.',
                    'Account Security — Set your password and complete verification.'
                  )}
                </p>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="reg-password" className="block text-[12px] font-bold text-teal">
                      {t('Kata Sandi', 'Password')}
                    </label>
                    <div className="mt-1.5 flex items-center gap-2 rounded-[12px] border border-border-soft bg-input-bg px-3.5 py-2.5 focus-within:border-salmon focus-within:bg-white">
                      <FigmaIcon name="lock" size={15} className="text-teal-muted" />
                      <input
                        id="reg-password"
                        type="password"
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value)
                          clearFieldError('password')
                        }}
                        placeholder={t('Masukkan Kata Sandi', 'Enter Password')}
                        className="w-full bg-transparent text-[13px] text-charcoal placeholder:text-teal-muted focus:outline-none"
                      />
                    </div>
                    <FieldError message={errors.password} />
                  </div>

                  <div>
                    <label htmlFor="reg-confirm-password" className="block text-[12px] font-bold text-teal">
                      {t('Konfirmasi Kata Sandi', 'Confirm Password')}
                    </label>
                    <div className="mt-1.5 flex items-center gap-2 rounded-[12px] border border-border-soft bg-input-bg px-3.5 py-2.5 focus-within:border-salmon focus-within:bg-white">
                      <FigmaIcon name="lock" size={15} className="text-teal-muted" />
                      <input
                        id="reg-confirm-password"
                        type="password"
                        value={confirmPassword}
                        onChange={(e) => {
                          setConfirmPassword(e.target.value)
                          clearFieldError('confirmPassword')
                        }}
                        placeholder={t('Konfirmasi Kata Sandi', 'Confirm Password')}
                        className="w-full bg-transparent text-[13px] text-charcoal placeholder:text-teal-muted focus:outline-none"
                      />
                    </div>
                    <FieldError message={errors.confirmPassword} />
                  </div>
                </div>

                <label className="flex cursor-pointer items-center gap-2 text-[12px] text-teal">
                  <input
                    type="checkbox"
                    checked={joinMailingList}
                    onChange={(e) => setJoinMailingList(e.target.checked)}
                    className="h-3.5 w-3.5 rounded accent-teal"
                  />
                  <span>
                    {t(
                      'Gabung daftar email kami (Terima pengumuman penting & pemberitahuan perpanjangan)',
                      'Join our mailing list (Receive important announcements & renewal notices)'
                    )}
                  </span>
                </label>

                <VerificationCaptchaWidget
                  idPrefix="register"
                  code={captchaCode}
                  value={captchaInput}
                  onChange={(val) => {
                    setCaptchaInput(val)
                    clearFieldError('captcha')
                  }}
                  onRefresh={() => {
                    setCaptchaCode(generateCaptchaCode())
                    setCaptchaInput('')
                  }}
                  turnstileChecked={turnstileChecked}
                  onToggleTurnstile={(checked) => {
                    setTurnstileChecked(checked)
                    clearFieldError('captcha')
                  }}
                  onTurnstileToken={setTurnstileToken}
                  resetSignal={turnstileResetSignal}
                  error={errors.captcha}
                />

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => setStep(2)}
                    className="rounded-full border border-border-soft bg-blush px-6 py-3 text-[13px] font-semibold text-teal hover:border-salmon disabled:opacity-50"
                  >
                    {t('← Kembali', '← Back')}
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="flex-1 rounded-full bg-green-cta px-6 py-3 text-[14px] font-semibold text-white transition-colors hover:bg-green-cta-hover disabled:cursor-not-allowed disabled:opacity-55"
                  >
                    {isSubmitting
                      ? t('Membuat Akun...', 'Creating Account...')
                      : t('Daftar / Buat Akun', 'Register / Create Account')}
                  </button>
                </div>
              </form>
            )}
              </>
            )}
          </div>
        </div>
      </div>
    </PageShell>
  )
}

/**
 * Email Verification Landing Page (`/verify-email?token=...`, RF-02.3, NF-02.7, UC-03).
 * Validates the registration verification token with the backend and activates the account.
 */
export function VerifyEmailPage() {
  const [searchParams] = useSearchParams()
  const { t, verifyEmailToken, resendVerificationEmail } = useHostuner()

  const token = (searchParams.get('token') ?? '').trim()
  const redirectTo = searchParams.get('redirect')

  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(token ? 'loading' : 'error')
  const [serverMessage, setServerMessage] = useState<string | null>(null)
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null)
  const [resendEmail, setResendEmail] = useState('')
  const [resendLoading, setResendLoading] = useState(false)
  const [resendResult, setResendResult] = useState<{ text: string; previewUrl: string | null } | null>(null)

  useEffect(() => {
    if (!token) return
    let active = true

    async function runVerification() {
      const res = await verifyEmailToken(token)
      if (!active) return
      if (res.success && res.data) {
        setStatus('success')
        setVerifiedEmail(res.data.email)
        setServerMessage(res.message)
      } else {
        setStatus('error')
        setServerMessage(res.message || null)
      }
    }

    void runVerification()
    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  async function handleResendSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!resendEmail.trim() || resendLoading) return
    setResendLoading(true)
    try {
      const res = await resendVerificationEmail(resendEmail.trim(), redirectTo ?? undefined)
      setResendResult({
        text: res.message,
        previewUrl: res.data?.verificationPreviewUrl ?? null,
      })
    } finally {
      setResendLoading(false)
    }
  }

  const loginLink = redirectTo ? `/login?redirect=${encodeURIComponent(redirectTo)}` : '/login'
  const fallbackMessage = !token
    ? t(
        'Token verifikasi tidak ditemukan pada tautan. Silakan gunakan tombol kirim ulang verifikasi.',
        'Verification token was not found in the link. Please use the resend verification button below.'
      )
    : status === 'loading'
      ? t('Sedang memverifikasi tautan email Anda...', 'Verifying your email link...')
      : t(
          'Token verifikasi email tidak valid atau sudah kedaluwarsa.',
          'The email verification token is invalid or has expired.'
        )
  const displayMessage = serverMessage || fallbackMessage

  return (
    <PageShell>
      <div className="mx-auto max-w-[720px] rounded-[24px] border border-salmon-border bg-white p-6 shadow-soft md:p-9">
        {status === 'loading' && (
          <div className="space-y-3 py-6 text-center">
            <span className="inline-flex rounded-full bg-mint-strip px-4 py-1 text-[11px] font-bold tracking-wider text-teal uppercase">
              {t('Memproses Verifikasi', 'Processing Verification')}
            </span>
            <h1 className="text-[24px] font-bold text-teal">
              {t('Memverifikasi Alamat Email...', 'Verifying Email Address...')}
            </h1>
            <p className="text-[13px] text-teal-muted">{displayMessage}</p>
          </div>
        )}

        {status === 'success' && (
          <div className="space-y-4 py-4 text-center">
            <span className="inline-flex rounded-full bg-green-soft px-4 py-1 text-[11px] font-bold tracking-wider text-green-cta uppercase">
              {t('✓ Akun Terverifikasi & Aktif', '✓ Account Verified & Active')}
            </span>
            <h1 className="text-[26px] font-bold text-teal">
              {t('Verifikasi Email Berhasil!', 'Email Verification Successful!')}
            </h1>
            <p className="mx-auto max-w-[480px] text-[13px] leading-relaxed text-charcoal">
              {verifiedEmail ? (
                <>
                  {t('Alamat email ', 'Your email address ')}
                  <strong className="text-teal">{verifiedEmail}</strong>
                  {t(
                    ' telah berhasil diverifikasi. Akun Anda kini aktif dan siap digunakan untuk login serta memesan layanan Hostuner.',
                    ' has been successfully verified. Your account is now active and ready to sign in and order Hostuner services.'
                  )}
                </>
              ) : (
                displayMessage
              )}
            </p>
            <div className="pt-2">
              <Link
                to={loginLink}
                className="inline-flex items-center justify-center rounded-full bg-teal px-8 py-3 text-[14px] font-semibold text-white transition-opacity hover:opacity-90"
              >
                {t('Lanjut ke Halaman Login →', 'Continue to Login Page →')}
              </Link>
            </div>
          </div>
        )}

        {status === 'error' && (
          <div className="space-y-5">
            <div className="space-y-2 text-center">
              <span className="inline-flex rounded-full bg-salmon-tint px-4 py-1 text-[11px] font-bold tracking-wider text-coral uppercase">
                {t('Verifikasi Gagal', 'Verification Failed')}
              </span>
              <h1 className="text-[24px] font-bold text-teal">
                {t('Tautan Verifikasi Tidak Valid / Kedaluwarsa', 'Invalid or Expired Verification Link')}
              </h1>
              <p className="mx-auto max-w-[500px] text-[13px] text-charcoal">{displayMessage}</p>
            </div>

            <form
              onSubmit={handleResendSubmit}
              className="mx-auto max-w-[460px] space-y-3 rounded-[16px] border border-border-soft bg-blush p-5"
            >
              <label htmlFor="resend-verify-email" className="block text-[12px] font-bold text-teal">
                {t('Kirim Ulang Tautan Verifikasi Email', 'Resend Email Verification Link')}
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  id="resend-verify-email"
                  type="email"
                  required
                  value={resendEmail}
                  onChange={(e) => setResendEmail(e.target.value)}
                  placeholder={t('Masukkan alamat email terdaftar...', 'Enter registered email address...')}
                  className="flex-1 rounded-[12px] border border-border-soft bg-white px-3.5 py-2 text-[13px] text-charcoal focus:border-salmon focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={resendLoading}
                  className="rounded-full bg-coral px-5 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-coral-hover disabled:opacity-50"
                >
                  {resendLoading ? t('Mengirim...', 'Sending...') : t('Kirim Ulang', 'Resend')}
                </button>
              </div>
              {resendResult && (
                <div className="space-y-2 pt-1 text-[12px]">
                  <p className="font-semibold text-teal">{resendResult.text}</p>
                  {resendResult.previewUrl && (
                    <a
                      href={resendResult.previewUrl}
                      className="inline-flex rounded-full bg-green-cta px-4 py-1.5 font-semibold text-white hover:bg-green-cta-hover"
                    >
                      {t('Buka Tautan Verifikasi Baru →', 'Open New Verification Link →')}
                    </a>
                  )}
                </div>
              )}
            </form>

            <div className="text-center">
              <Link to={loginLink} className="text-[13px] font-semibold text-teal hover:text-coral hover:underline">
                {t('← Kembali ke Halaman Login', '← Back to Login Page')}
              </Link>
            </div>
          </div>
        )}
      </div>
    </PageShell>
  )
}
