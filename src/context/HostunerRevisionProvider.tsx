import { useCallback, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { localizeStateForLanguage, localizeText } from '../i18n/translateDynamic'
import { hostunerBackendApi, isBackendApiEnabled } from '../services/apiClient'
import {
  calculateBillingBreakdown,
  errorResponse,
  formatMoney,
  getDomainFee,
  getNowTimestamp,
  isLocalDomainAvailable,
  okResponse,
  type PersistedStoreState,
} from '../services/hostunerApi'
import {
  loadRevisionState,
  resetRevisionState,
  saveRevisionState,
  STATIC_QRIS_PAYMENT_METHOD,
  type RevisionPersistedState,
} from '../services/hostunerRevisionStore'
import type {
  AnnouncementItem,
  ApiResponse,
  BillingCycle,
  CartItem,
  CurrencyCode,
  HostingProduct,
  InvoiceRecord,
  KnowledgebaseArticle,
  LanguageCode,
  OrderRecord,
  PaymentMethod,
  RegisterResult,
  ResendVerificationResult,
  SupportTicketItem,
  UserAccount,
  UserRole,
} from '../types/hostuner'
import { HostunerContext, type ToastMessage } from './useHostuner'
import { RevisionCartContext } from './useRevisionCart'
import { buildRealtimeAnnouncementDates } from '../utils/announcementDates'

function refreshCartPrices(items: CartItem[], products: HostingProduct[]): CartItem[] {
  return items.map((item) => {
    if (item.type !== 'hosting_domain') return item
    const product = products.find((plan) => plan.id === item.productId)
    if (!product) return item
    const price = item.billingCycle === 'annually' ? product.priceAnnual : product.priceMonthly
    const action = item.domainAction ?? 'register'
    const isFreeDomainApplied = product.isFreeDomain && item.billingCycle === 'annually' && action === 'register'
    const domainPriceIdr = isFreeDomainApplied ? 0 : getDomainFee(item.domainName, action)
    return { ...item, unitPriceIdr: price, subtotalIdr: price, isFreeDomainApplied, domainPriceIdr }
  })
}

function appendRevisionLog(
  prev: RevisionPersistedState,
  logType: 'product' | 'user' | 'payment',
  badge: string,
  message: string
) {
  return [
    {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      logType,
      timestamp: getNowTimestamp(),
      badge,
      message,
    },
    ...prev.logs,
  ]
}

/**
 * Revision 3.2 + Backend REST API Integrated Provider (`WBS 2.17`):
 * - All mutation methods return `Promise<ApiResponse<T>>` and await Backend responses BEFORE mutating auth/order/admin state.
 * - Prevents false optimistic login on HTTP 401/403/409/422.
 * - Automatically resets `activeUserId` to `null` if `/api/auth/me` returns HTTP 401 on bootstrap.
 * - Falls back cleanly to `localStorage` when `VITE_API_BASE_URL` is empty.
 */
const LANGUAGE_STORAGE_KEY = 'hostuner_language_v1'

function loadInitialLanguage(): LanguageCode {
  try {
    const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY)
    if (saved === 'English' || saved === 'Indonesia') return saved
  } catch {
    // Ignore storage read errors
  }
  return 'Indonesia'
}

export function HostunerRevisionProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const [revState, setRevState] = useState<RevisionPersistedState>(() => loadRevisionState())
  const [language, setLanguageState] = useState<LanguageCode>(() => loadInitialLanguage())
  const [toasts, setToasts] = useState<ToastMessage[]>([])

  const setLanguage = useCallback((lang: LanguageCode) => {
    setLanguageState(lang)
    try {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, lang)
    } catch {
      // Ignore storage write errors
    }
  }, [])

  const t = useCallback(
    (idText: string, enText: string) => (language === 'English' ? enText : idText),
    [language]
  )

  useEffect(() => {
    document.documentElement.lang = language === 'English' ? 'en' : 'id'
  }, [language])

  const currentUser = revState.users.find((u) => u.id === revState.activeUserId) ?? null
  const role: UserRole = currentUser ? currentUser.role : 'guest'
  const userCartKey = currentUser ? String(currentUser.id) : null
  const storedCart = userCartKey ? (revState.cartsByUserId[userCartKey] ?? []) : []
  const activeCart = refreshCartPrices(storedCart, revState.products)

  const reviewItems: CartItem[] =
    revState.reviewSource === 'cart'
      ? activeCart.filter((item) => revState.reviewSelectedCartIds.includes(item.id))
      : refreshCartPrices(revState.checkoutDraft, revState.products)

  useEffect(() => {
    saveRevisionState(revState)
  }, [revState])

  useLayoutEffect(() => {
    document.documentElement.dataset.authRole = role
  }, [role])

  function dismissToast(id: string) {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }

  const showToast = useCallback(
    (text: string, type: ToastMessage['type'] = 'success') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      const displayText = localizeText(text, language)
      setToasts((prev) => [...prev, { id, type, text: displayText }])
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id))
      }, 3600)
    },
    [language]
  )

  function applyPendingItemAfterAuth(
    prev: RevisionPersistedState,
    userId: number
  ): Pick<RevisionPersistedState, 'cartsByUserId' | 'checkoutDraft' | 'reviewSource' | 'pendingAuthItem'> {
    if (!prev.pendingAuthItem) {
      return {
        cartsByUserId: prev.cartsByUserId,
        checkoutDraft: prev.checkoutDraft,
        reviewSource: prev.reviewSource,
        pendingAuthItem: null,
      }
    }

    const { item, target } = prev.pendingAuthItem
    const uKey = String(userId)
    const existingCart = prev.cartsByUserId[uKey] ?? []

    if (target === 'checkout') {
      return {
        cartsByUserId: prev.cartsByUserId,
        checkoutDraft: [item],
        reviewSource: 'draft',
        pendingAuthItem: null,
      }
    }

    const alreadyInCart = existingCart.some(
      (c) => c.domainName.toLowerCase() === item.domainName.toLowerCase() && c.productId === item.productId
    )
    return {
      cartsByUserId: {
        ...prev.cartsByUserId,
        [uKey]: alreadyInCart ? existingCart : [...existingCart, item],
      },
      checkoutDraft: prev.checkoutDraft,
      reviewSource: prev.reviewSource,
      pendingAuthItem: null,
    }
  }

  const syncUserAndAdminDataFromBackend = useCallback(
    async (user: UserAccount, applyPending = false) => {
      if (!isBackendApiEnabled()) return
      const [ordersRes, invoicesRes, ticketsRes] = await Promise.all([
        hostunerBackendApi.orders.listMyOrders(),
        hostunerBackendApi.orders.listMyInvoices(),
        hostunerBackendApi.tickets.listMyTickets(),
      ])

      let adminUsers: UserAccount[] | null = null
      let adminInvoices: InvoiceRecord[] | null = null
      let adminLogs = null

      if (user.role === 'admin') {
        const [uRes, iRes, lRes] = await Promise.all([
          hostunerBackendApi.admin.listUsers(),
          hostunerBackendApi.admin.listInvoices(),
          hostunerBackendApi.admin.listLogs(),
        ])
        if (uRes.success && uRes.data) adminUsers = uRes.data
        if (iRes.success && iRes.data) adminInvoices = iRes.data
        if (lRes.success && lRes.data) adminLogs = lRes.data
      }

      setRevState((prev) => {
        const mergedPending = applyPending ? applyPendingItemAfterAuth(prev, user.id) : null
        const mergedUsers = adminUsers
          ? adminUsers
          : prev.users.some((u) => u.id === user.id)
            ? prev.users.map((u) => (u.id === user.id ? user : u))
            : [...prev.users, user]

        return {
          ...prev,
          ...(mergedPending ?? {}),
          users: mergedUsers,
          activeUserId: user.id,
          orders: ordersRes.success && ordersRes.data ? ordersRes.data : prev.orders,
          invoices:
            adminInvoices ??
            (invoicesRes.success && invoicesRes.data ? invoicesRes.data : prev.invoices),
          tickets: ticketsRes.success && ticketsRes.data ? ticketsRes.data : prev.tickets,
          logs: adminLogs ?? prev.logs,
        }
      })
    },
    []
  )

  // Bootstrap catalog, content, and active HttpOnly cookie session from Backend on initial load
  useEffect(() => {
    if (!isBackendApiEnabled()) return
    let active = true

    async function bootstrapFromBackend() {
      const [catRes, prodRes, annRes, kbRes, dlRes, pmRes, meRes] = await Promise.all([
        hostunerBackendApi.catalog.listCategories(),
        hostunerBackendApi.catalog.listProducts(),
        hostunerBackendApi.content.listAnnouncements(),
        hostunerBackendApi.content.listKbArticles(),
        hostunerBackendApi.portal.listDownloads(),
        hostunerBackendApi.portal.listPaymentChannels(),
        hostunerBackendApi.auth.me(),
      ])

      if (!active) return

      const authedUser = meRes.success && meRes.data ? meRes.data : null
      setRevState((prev) => ({
        ...prev,
        users: authedUser
          ? prev.users.some((u) => u.id === authedUser.id)
            ? prev.users.map((u) => (u.id === authedUser.id ? authedUser : u))
            : [...prev.users, authedUser]
          : prev.users,
        categories: catRes.success && catRes.data?.length ? catRes.data : prev.categories,
        products: prodRes.success && prodRes.data?.length ? prodRes.data : prev.products,
        announcements: annRes.success && annRes.data?.length ? annRes.data : prev.announcements,
        kbArticles: kbRes.success && kbRes.data?.length ? kbRes.data : prev.kbArticles,
        downloads: dlRes.success && dlRes.data?.length ? dlRes.data : prev.downloads,
        paymentMethods: pmRes.success && pmRes.data?.length ? pmRes.data : prev.paymentMethods,
        // Reset stale localStorage activeUserId to null if Backend session is unauthenticated (401/403)
        activeUserId: authedUser ? authedUser.id : null,
      }))

      if (authedUser) {
        await syncUserAndAdminDataFromBackend(authedUser, false)
      }
    }

    void bootstrapFromBackend()
    return () => {
      active = false
    }
  }, [syncUserAndAdminDataFromBackend])

  function setCurrency(currency: CurrencyCode) {
    setRevState((prev) => ({ ...prev, currency }))
    showToast(`Mata uang diubah ke ${currency === 'IDR' ? 'IDR (Rp)' : 'USD ($)'}`, 'info')
  }

  function setIncludePpn11(includePpn11: boolean) {
    setRevState((prev) => ({ ...prev, includePpn11 }))
  }

  function formatPrice(amountIdr: number): string {
    return formatMoney(amountIdr, revState.currency)
  }

  async function loginUser(
    email: string,
    roleHint?: 'customer' | 'admin',
    options?: { password?: string; turnstileToken?: string }
  ): Promise<ApiResponse<UserAccount>> {
    const cleanEmail = email.trim().toLowerCase()

    if (isBackendApiEnabled()) {
      const res = await hostunerBackendApi.auth.login({
        email: cleanEmail,
        password: options?.password ?? '',
        roleHint,
        turnstileToken: options?.turnstileToken,
      })

      if (!res.success || !res.data) {
        showToast(res.message, 'error')
        return res
      }

      const serverUser = res.data
      await syncUserAndAdminDataFromBackend(serverUser, true)
      showToast(`Selamat datang, ${serverUser.name}!`)
      return okResponse('Login berhasil.', serverUser)
    }

    // Fallback localStorage mode (when VITE_API_BASE_URL is empty)
    const matched =
      revState.users.find((u) => u.email.toLowerCase() === cleanEmail) ??
      revState.users.find((u) => u.role === (roleHint ?? 'customer')) ??
      null

    if (!matched) {
      return errorResponse('Akun tidak ditemukan.', { email: 'Email tidak terdaftar.' })
    }
    if (roleHint === 'admin' && matched.role !== 'admin') {
      return errorResponse('Akun ini tidak memiliki hak akses Administrator.', {
        email: 'Bukan akun Administrator.',
      })
    }
    if (matched.status === 'SUSPENDED') {
      return errorResponse('Akun ini sedang berstatus SUSPENDED.', {
        email: 'Akun berstatus SUSPENDED.',
      })
    }
    if (matched.emailVerified === false) {
      return errorResponse(
        'Akun Anda belum diverifikasi. Silakan buka tautan verifikasi pada email Anda terlebih dahulu sebelum login.',
        {
          email: 'Email belum diverifikasi. Silakan verifikasi email terlebih dahulu.',
          code: 'EMAIL_NOT_VERIFIED',
        }
      )
    }

    setRevState((prev) => {
      const merged = applyPendingItemAfterAuth(prev, matched.id)
      return {
        ...prev,
        ...merged,
        activeUserId: matched.id,
        logs: appendRevisionLog(
          prev,
          'user',
          'LOGIN',
          `${matched.name} (${matched.email}) berhasil masuk sebagai ${matched.role.toUpperCase()}`
        ),
      }
    })
    showToast(`Selamat datang, ${matched.name}!`)
    return okResponse('Login berhasil.', matched)
  }

  function loginAsDemoCustomer() {
    void loginUser('budi@sman1solo.sch.id', 'customer', {
      password: 'Hostuner25!',
      turnstileToken: 'turnstile-local-verified',
    })
  }

  function loginAsDemoAdmin() {
    void loginUser('admin@hostuner.com', 'admin', {
      password: 'Hostuner25!',
      turnstileToken: 'turnstile-local-verified',
    })
  }

  async function registerCustomer(payload: {
    name: string
    email: string
    password?: string
    phone: string
    company?: string
    address?: string
    city?: string
    postcode?: string
    country?: string
    redirectTo?: string
    turnstileToken?: string
  }): Promise<ApiResponse<RegisterResult>> {
    if (isBackendApiEnabled()) {
      const res = await hostunerBackendApi.auth.register({
        name: payload.name.trim(),
        email: payload.email.trim(),
        password: payload.password ?? '',
        phone: payload.phone.trim(),
        company: payload.company?.trim(),
        address: payload.address?.trim(),
        city: payload.city?.trim(),
        postcode: payload.postcode?.trim(),
        country: payload.country?.trim() || 'Indonesia',
        redirectTo: payload.redirectTo,
        turnstileToken: payload.turnstileToken,
      })

      if (!res.success || !res.data) {
        showToast(res.message, 'error')
        return res
      }

      const serverResult = res.data
      if (serverResult.verificationRequired) {
        showToast('Pendaftaran berhasil! Silakan verifikasi email Anda sebelum login.', 'info')
        return okResponse(res.message, serverResult)
      }

      await syncUserAndAdminDataFromBackend(serverResult, true)
      showToast(`Pendaftaran berhasil! Selamat datang, ${serverResult.name}.`)
      return okResponse('Registrasi berhasil.', serverResult)
    }

    // Fallback localStorage mode (simulates email verification flow RF-02.3 / UC-03)
    const cleanEmail = payload.email.trim().toLowerCase()
    if (revState.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
      return errorResponse('Email sudah terdaftar.', { email: 'Gunakan email lain.' })
    }

    const newUser: UserAccount = {
      id: Date.now(),
      name: payload.name.trim(),
      email: cleanEmail,
      phone: payload.phone.trim(),
      company: payload.company?.trim(),
      address: payload.address?.trim(),
      city: payload.city?.trim(),
      postcode: payload.postcode?.trim(),
      country: payload.country?.trim() || 'Indonesia',
      role: 'customer',
      status: 'ACTIVE',
      emailVerified: false,
      emailVerifiedAt: null,
      createdAt: getNowTimestamp(),
    }

    const localToken = `local-verify-${newUser.id}-${Math.random().toString(36).slice(2, 10)}`
    try {
      const mapRaw = localStorage.getItem('hostuner_local_verify_tokens')
      const tokenMap = mapRaw ? (JSON.parse(mapRaw) as Record<string, string>) : {}
      tokenMap[localToken] = cleanEmail
      localStorage.setItem('hostuner_local_verify_tokens', JSON.stringify(tokenMap))
    } catch {
      // ignore storage errors
    }

    setRevState((prev) => ({
      ...prev,
      users: [...prev.users, newUser],
      logs: appendRevisionLog(
        prev,
        'user',
        'REGISTER',
        `${newUser.name} (${newUser.email}) mendaftar akun baru (menunggu verifikasi email)`
      ),
    }))

    const params = new URLSearchParams({ token: localToken })
    if (payload.redirectTo) params.set('redirect', payload.redirectTo)
    const previewUrl = `${window.location.origin}/verify-email?${params.toString()}`
    showToast('Pendaftaran berhasil! Silakan verifikasi email Anda sebelum login.', 'info')
    return okResponse('Registrasi berhasil. Silakan verifikasi email Anda sebelum login.', {
      ...newUser,
      verificationRequired: true,
      deliveryMode: 'simulation',
      verificationPreviewUrl: previewUrl,
    })
  }

  async function verifyEmailToken(token: string): Promise<ApiResponse<UserAccount>> {
    const cleanToken = token.trim()
    if (!cleanToken) {
      return errorResponse('Token verifikasi tidak valid atau kosong.')
    }

    if (isBackendApiEnabled()) {
      const res = await hostunerBackendApi.auth.verifyEmail(cleanToken)
      if (res.success && res.data) {
        const verifiedUser = res.data
        setRevState((prev) => ({
          ...prev,
          users: prev.users.some((u) => u.id === verifiedUser.id)
            ? prev.users.map((u) => (u.id === verifiedUser.id ? verifiedUser : u))
            : [...prev.users, verifiedUser],
        }))
        showToast('Verifikasi email berhasil! Silakan login ke akun Anda.')
      }
      return res
    }

    // Fallback localStorage mode
    let targetEmail: string | null = null
    try {
      const mapRaw = localStorage.getItem('hostuner_local_verify_tokens')
      const tokenMap = mapRaw ? (JSON.parse(mapRaw) as Record<string, string>) : {}
      targetEmail = tokenMap[cleanToken] ?? null
      if (targetEmail) {
        delete tokenMap[cleanToken]
        localStorage.setItem('hostuner_local_verify_tokens', JSON.stringify(tokenMap))
      }
    } catch {
      targetEmail = null
    }

    if (!targetEmail) {
      return errorResponse('Token verifikasi email tidak valid atau sudah digunakan.')
    }

    const matched = revState.users.find((u) => u.email.toLowerCase() === targetEmail!.toLowerCase())
    if (!matched) {
      return errorResponse('Akun untuk token verifikasi ini tidak ditemukan.')
    }

    const verifiedUser: UserAccount = {
      ...matched,
      emailVerified: true,
      emailVerifiedAt: getNowTimestamp(),
    }
    setRevState((prev) => ({
      ...prev,
      users: prev.users.map((u) => (u.id === verifiedUser.id ? verifiedUser : u)),
      logs: appendRevisionLog(
        prev,
        'user',
        'VERIFY',
        `${verifiedUser.name} (${verifiedUser.email}) menyelesaikan verifikasi email`
      ),
    }))
    showToast('Verifikasi email berhasil! Silakan login ke akun Anda.')
    return okResponse('Verifikasi email berhasil! Akun Anda kini aktif, silakan login.', verifiedUser)
  }

  async function resendVerificationEmail(
    email: string,
    redirectTo?: string
  ): Promise<ApiResponse<ResendVerificationResult>> {
    const cleanEmail = email.trim().toLowerCase()
    if (!cleanEmail) {
      return errorResponse('Masukkan alamat email yang valid.')
    }

    if (isBackendApiEnabled()) {
      const res = await hostunerBackendApi.auth.resendVerification({ email: cleanEmail, redirectTo })
      if (res.success) {
        showToast(res.message, 'info')
      } else {
        showToast(res.message, 'error')
      }
      return res
    }

    const matched = revState.users.find((u) => u.email.toLowerCase() === cleanEmail)
    if (!matched) {
      return errorResponse('Alamat email tidak terdaftar.')
    }
    if (matched.emailVerified !== false) {
      return errorResponse('Akun dengan email ini sudah terverifikasi. Silakan langsung login.')
    }

    const localToken = `local-verify-${matched.id}-${Math.random().toString(36).slice(2, 10)}`
    try {
      const mapRaw = localStorage.getItem('hostuner_local_verify_tokens')
      const tokenMap = mapRaw ? (JSON.parse(mapRaw) as Record<string, string>) : {}
      tokenMap[localToken] = cleanEmail
      localStorage.setItem('hostuner_local_verify_tokens', JSON.stringify(tokenMap))
    } catch {
      // ignore
    }

    const params = new URLSearchParams({ token: localToken })
    if (redirectTo) params.set('redirect', redirectTo)
    const previewUrl = `${window.location.origin}/verify-email?${params.toString()}`
    showToast('Tautan verifikasi email baru telah dikirim.', 'info')
    return okResponse('Tautan verifikasi email baru telah dikirim.', {
      email: cleanEmail,
      deliveryMode: 'simulation',
      verificationPreviewUrl: previewUrl,
    })
  }

  function logoutUser() {
    const prevName = currentUser?.name
    setRevState((prev) => ({
      ...prev,
      activeUserId: null,
      checkoutDraft: [],
      reviewSelectedCartIds: [],
      logs: prevName ? appendRevisionLog(prev, 'user', 'LOGOUT', `${prevName} keluar dari sesi`) : prev.logs,
    }))
    if (isBackendApiEnabled()) {
      void hostunerBackendApi.auth.logout()
    }
    showToast('Anda telah keluar dari akun.', 'info')
  }

  function addToCart(item: CartItem) {
    if (!currentUser || !userCartKey) {
      const target: 'cart' | 'checkout' = item.type === 'hosting_domain' ? 'checkout' : 'cart'
      setRevState((prev) => ({
        ...prev,
        pendingAuthItem: { item, target },
      }))
      showToast('Silakan login terlebih dahulu untuk menambahkan layanan atau checkout.', 'info')
      const redirectUrl = target === 'checkout' ? '/login?redirect=/checkout' : '/login?redirect=/cart'
      navigate(redirectUrl, { replace: true })
      return
    }

    if (item.type === 'hosting_domain') {
      setRevState((prev) => ({
        ...prev,
        checkoutDraft: [item],
        reviewSource: 'draft',
      }))
      navigate('/checkout', { replace: true })
      return
    }

    setRevState((prev) => {
      const existing = prev.cartsByUserId[userCartKey] ?? []
      return {
        ...prev,
        cartsByUserId: {
          ...prev.cartsByUserId,
          [userCartKey]: [...existing, item],
        },
      }
    })
    showToast(`${item.productName ?? item.domainName} ditambahkan ke Shopping Cart.`)
  }

  function updateCartItemCycle(itemId: string, cycle: BillingCycle) {
    function patchItem(item: CartItem, products: HostingProduct[]): CartItem {
      if (item.id !== itemId || !item.productId) return item
      return refreshCartPrices([{ ...item, billingCycle: cycle }], products)[0]
    }

    setRevState((prev) => {
      const nextCarts = { ...prev.cartsByUserId }
      if (userCartKey && nextCarts[userCartKey]) {
        nextCarts[userCartKey] = nextCarts[userCartKey].map((it) => patchItem(it, prev.products))
      }
      return {
        ...prev,
        cartsByUserId: nextCarts,
        checkoutDraft: prev.checkoutDraft.map((it) => patchItem(it, prev.products)),
      }
    })
  }

  function removeFromCart(itemId: string) {
    if (!userCartKey) return
    setRevState((prev) => ({
      ...prev,
      cartsByUserId: {
        ...prev.cartsByUserId,
        [userCartKey]: (prev.cartsByUserId[userCartKey] ?? []).filter((c) => c.id !== itemId),
      },
      reviewSelectedCartIds: prev.reviewSelectedCartIds.filter((id) => id !== itemId),
    }))
    showToast('Item dihapus dari Shopping Cart.', 'info')
  }

  function startReviewFromCartSelection(selectedIds: string[]) {
    setRevState((prev) => ({
      ...prev,
      reviewSource: 'cart',
      reviewSelectedCartIds: selectedIds,
    }))
  }

  function moveReviewDraftToCart() {
    if (!currentUser || !userCartKey || revState.checkoutDraft.length === 0) return
    setRevState((prev) => {
      const existing = prev.cartsByUserId[userCartKey] ?? []
      return {
        ...prev,
        cartsByUserId: {
          ...prev.cartsByUserId,
          [userCartKey]: [...existing, ...prev.checkoutDraft],
        },
        checkoutDraft: [],
        reviewSource: 'cart',
        reviewSelectedCartIds: prev.checkoutDraft.map((i) => i.id),
      }
    })
    showToast('Paket berhasil disimpan ke Shopping Cart.')
  }

  async function createOrderForItems(
    itemsToOrder: CartItem[],
    removeFromCartAfter: boolean
  ): Promise<ApiResponse<InvoiceRecord>> {
    if (!currentUser || !userCartKey) {
      return errorResponse('Silakan login terlebih dahulu sebelum menyelesaikan checkout.')
    }
    if (itemsToOrder.length === 0) {
      return errorResponse('Tidak ada item terpilih untuk dibayar.')
    }

    const checkedOutIds = new Set(itemsToOrder.map((i) => i.id))

    if (isBackendApiEnabled()) {
      const res = await hostunerBackendApi.orders.createOrder({
        items: itemsToOrder,
        paymentMethodId: 'qris-statis',
        includePpn11: true,
      })

      if (!res.success || !res.data) {
        showToast(res.message, 'error')
        return res
      }

      const srvInv = res.data
      const ordersRes = await hostunerBackendApi.orders.listMyOrders()

      setRevState((prev) => {
        const existingCart = prev.cartsByUserId[userCartKey] ?? []
        return {
          ...prev,
          orders: ordersRes.success && ordersRes.data ? ordersRes.data : prev.orders,
          invoices: [srvInv, ...prev.invoices.filter((i) => i.id !== srvInv.id)],
          cartsByUserId: removeFromCartAfter
            ? {
                ...prev.cartsByUserId,
                [userCartKey]: existingCart.filter((c) => !checkedOutIds.has(c.id)),
              }
            : prev.cartsByUserId,
          checkoutDraft: removeFromCartAfter ? prev.checkoutDraft : [],
          reviewSelectedCartIds: removeFromCartAfter ? [] : prev.reviewSelectedCartIds,
        }
      })

      showToast(`Pesanan dibuat! Nomor Invoice: ${srvInv.invoiceNumber}`)
      return okResponse('Invoice berhasil diterbitkan.', srvInv)
    }

    // Fallback localStorage mode
    const registeredDomains = new Set<string>()
    for (const item of itemsToOrder) {
      if (item.domainAction === 'transfer' || item.type === 'domain_transfer' ||
          (item.type === 'hosting_domain' && item.domainAction === 'existing')) continue
      const domain = item.domainName.trim().toLowerCase()
      if (registeredDomains.has(domain) || !isLocalDomainAvailable(domain, revState.orders, revState.invoices)) {
        const message = t(
          `Domain ${domain} tidak tersedia untuk pendaftaran baru.`,
          `Domain ${domain} is unavailable for new registration.`,
        )
        showToast(message, 'error')
        return errorResponse(message, { domainName: message })
      }
      registeredDomains.add(domain)
    }
    const pm = STATIC_QRIS_PAYMENT_METHOD
    const breakdown = calculateBillingBreakdown(itemsToOrder, revState.includePpn11, 128, revState.products)
    const nowTag = new Date().toISOString().slice(0, 10).replaceAll('-', '')
    const seq = String(revState.orders.length + 1).padStart(4, '0')
    const orderId = Date.now()
    const orderNumber = `ORD-${nowTag}-${seq}`
    const invoiceNumber = `INV-${nowTag}-${seq}`

    const order: OrderRecord = {
      id: orderId,
      userId: currentUser.id,
      customerName: currentUser.name,
      orderNumber,
      totalAmountIdr: breakdown.totalDueIdr,
      orderStatus: 'pending',
      createdAt: getNowTimestamp(),
      items: [...itemsToOrder],
    }

    const invoice: InvoiceRecord = {
      id: orderId + 1,
      orderId,
      invoiceNumber,
      customerName: currentUser.name,
      customerEmail: currentUser.email,
      paymentMethodId: pm.id,
      paymentMethodName: pm.name,
      paymentStatus: 'unpaid',
      breakdown,
      itemsSummary: itemsToOrder.flatMap((c) => {
        if (c.productId) {
          const cycleText = c.billingCycle === 'annually' ? 'Siklus 1 Tahun' : 'Siklus Bulanan'
          const domainActionText =
            c.domainAction === 'transfer'
              ? `Transfer Domain (${c.domainName} — 1 Tahun)`
              : c.domainAction === 'existing'
                ? `Domain Eksternal (${c.domainName})`
                : `Registrasi Domain Resmi (${c.domainName} — 1 Tahun)`
          return [`${c.productName || 'Layanan Hosting'} (${cycleText})`, domainActionText]
        }
        return [`Domain — ${c.domainName} (1 Tahun)`]
      }),
      dueDate: '7 Hari Kalender',
      paidAt: null,
      createdAt: getNowTimestamp(),
    }

    setRevState((prev) => {
      const existingCart = prev.cartsByUserId[userCartKey] ?? []
      return {
        ...prev,
        orders: [order, ...prev.orders],
        invoices: [invoice, ...prev.invoices],
        cartsByUserId: removeFromCartAfter
          ? {
              ...prev.cartsByUserId,
              [userCartKey]: existingCart.filter((c) => !checkedOutIds.has(c.id)),
            }
          : prev.cartsByUserId,
        checkoutDraft: removeFromCartAfter ? prev.checkoutDraft : [],
        reviewSelectedCartIds: removeFromCartAfter ? [] : prev.reviewSelectedCartIds,
        logs: appendRevisionLog(
          prev,
          'payment',
          'UNPAID',
          `Invoice #${invoiceNumber} (${formatMoney(breakdown.totalDueIdr, 'IDR')}) via QRIS Statis diterbitkan untuk ${currentUser.name}`
        ),
      }
    })
    showToast(`Pesanan dibuat! Nomor Invoice: ${invoiceNumber}`)
    return okResponse('Invoice berhasil diterbitkan.', invoice)
  }

  function createOrderForReviewItems(): Promise<ApiResponse<InvoiceRecord>> {
    return createOrderForItems(reviewItems, revState.reviewSource === 'cart')
  }

  function createOrderAndInvoice(): Promise<ApiResponse<InvoiceRecord>> {
    return createOrderForItems(activeCart, true)
  }

  function clearPendingAuthItem() {
    setRevState((prev) => ({ ...prev, pendingAuthItem: null }))
  }

  async function submitTicket(payload: {
    department: SupportTicketItem['department']
    subject: string
    message: string
    invoiceNumber?: string
    userEmail?: string
    attachmentFile?: File | null
  }): Promise<ApiResponse<SupportTicketItem>> {
    if (!currentUser) return errorResponse('Silakan login sebelum mengirim tiket.')
    if (!payload.subject.trim() || !payload.message.trim()) {
      return errorResponse('Subjek dan pesan tiket wajib diisi.')
    }

    if (isBackendApiEnabled()) {
      let apiPayload: FormData | Record<string, string | undefined>
      if (payload.attachmentFile) {
        const fd = new FormData()
        fd.append('department', payload.department)
        fd.append('subject', payload.subject.trim())
        fd.append('message', payload.message.trim())
        if (payload.invoiceNumber?.trim()) {
          fd.append('invoiceNumber', payload.invoiceNumber.trim())
        }
        fd.append('attachment', payload.attachmentFile)
        apiPayload = fd
      } else {
        apiPayload = {
          department: payload.department,
          subject: payload.subject.trim(),
          message: payload.message.trim(),
          invoiceNumber: payload.invoiceNumber?.trim() || undefined,
        }
      }

      const res = await hostunerBackendApi.tickets.createTicket(apiPayload)
      if (!res.success || !res.data) {
        showToast(res.message, 'error')
        return res
      }

      const srvTicket = res.data
      setRevState((prev) => ({
        ...prev,
        tickets: [srvTicket, ...prev.tickets.filter((t) => t.id !== srvTicket.id)],
      }))
      showToast(`Tiket bantuan ${srvTicket.ticketNumber} berhasil dikirim!`)
      return okResponse('Tiket terkirim.', srvTicket)
    }

    const invoiceNumber = payload.invoiceNumber?.trim().replace(/^#/, '')
    const invoice = invoiceNumber ? revState.invoices.find((item) =>
      item.invoiceNumber.toLowerCase() === invoiceNumber.toLowerCase() &&
      item.customerEmail.toLowerCase() === currentUser.email.toLowerCase()
    ) : undefined
    if (payload.department === 'Konfirmasi Pembayaran') {
      if (role !== 'customer') return errorResponse('Konfirmasi pembayaran hanya tersedia untuk pelanggan.')
      if (!invoice || invoice.paymentStatus !== 'unpaid') {
        return errorResponse('Gunakan invoice milik akun ini yang masih menunggu pembayaran.', {
          invoiceNumber: 'Invoice belum dibayar diperlukan.',
        })
      }
      if (!payload.attachmentFile) return errorResponse('Lampirkan bukti pembayaran.')
    }
    if (invoiceNumber && !invoice) return errorResponse('Invoice tidak tersedia pada akun ini.')

    // Fallback localStorage mode
    const num = `#${Math.floor(100000 + Math.random() * 899999)}`
    const ticket: SupportTicketItem = {
      id: `t-${Date.now()}`,
      ticketNumber: num,
      userId: currentUser.id,
      userEmail: currentUser.email.toLowerCase(),
      department: payload.department,
      subject: payload.subject.trim(),
      message: payload.message.trim(),
      invoiceNumber: invoice?.invoiceNumber,
      status: 'Open',
      createdAt: getNowTimestamp(),
    }
    setRevState((prev) => ({
      ...prev,
      tickets: [ticket, ...prev.tickets],
      logs: appendRevisionLog(prev, 'payment', 'TICKET', `Tiket ${num} (${payload.department}) dikirim`),
    }))
    showToast(`Tiket bantuan ${num} berhasil dikirim!`)
    return okResponse('Tiket terkirim.', ticket)
  }

  async function updateTicketStatus(id: string, status: 'Answered' | 'Closed'): Promise<ApiResponse<SupportTicketItem>> {
    if (role !== 'admin') return errorResponse('Hanya administrator yang dapat mengubah status tiket.')
    const ticket = revState.tickets.find((item) => item.id === id)
    if (!ticket) return errorResponse('Tiket tidak ditemukan.')
    if (ticket.status === 'Closed' && status !== 'Closed') return errorResponse('Tiket sudah ditutup.')

    const usesBackend = isBackendApiEnabled()
    if (usesBackend && !ticket.numericId) return errorResponse('Tiket belum tersedia dari server.')
    const result = ticket.numericId && usesBackend
      ? await hostunerBackendApi.tickets.updateStatus(ticket.numericId, status)
      : okResponse('Status tiket diperbarui.', { ...ticket, status })
    if (!result.success || !result.data) return result

    const updated = result.data
    setRevState((prev) => ({
      ...prev,
      tickets: prev.tickets.map((item) => item.id === id ? updated : item),
    }))
    return result
  }

  async function saveProduct(
    product: Omit<HostingProduct, 'id'> & { id?: number }
  ): Promise<ApiResponse<HostingProduct>> {
    const isEdit = Boolean(product.id)

    if (isBackendApiEnabled()) {
      const res = await hostunerBackendApi.admin.saveProduct(product)
      if (!res.success || !res.data) {
        showToast(res.message, 'error')
        return res
      }
      const srvProd = res.data
      const logsRes = await hostunerBackendApi.admin.listLogs()
      setRevState((prev) => ({
        ...prev,
        products: isEdit
          ? prev.products.map((p) => (p.id === srvProd.id ? srvProd : p))
          : [srvProd, ...prev.products],
        logs: logsRes.success && logsRes.data ? logsRes.data : prev.logs,
      }))
      showToast(isEdit ? `Produk ${srvProd.name} diperbarui.` : `Produk ${srvProd.name} ditambahkan.`)
      return okResponse('Produk tersimpan.', srvProd)
    }

    const saved: HostingProduct = { ...product, id: product.id ?? Date.now() }
    setRevState((prev) => ({
      ...prev,
      products: isEdit ? prev.products.map((p) => (p.id === saved.id ? saved : p)) : [saved, ...prev.products],
      logs: appendRevisionLog(
        prev,
        'product',
        isEdit ? 'UPDATE' : 'CREATE',
        `${saved.name} (${saved.categorySlug}) — ${formatMoney(saved.priceMonthly, 'IDR')}/bln`
      ),
    }))
    showToast(isEdit ? `Produk ${saved.name} diperbarui.` : `Produk ${saved.name} ditambahkan.`)
    return okResponse('Produk tersimpan.', saved)
  }

  async function deleteProduct(productId: number): Promise<ApiResponse<null>> {
    const target = revState.products.find((p) => p.id === productId)

    if (isBackendApiEnabled()) {
      const res = await hostunerBackendApi.admin.deleteProduct(productId)
      if (!res.success) {
        showToast(res.message, 'error')
        return res
      }
      const logsRes = await hostunerBackendApi.admin.listLogs()
      setRevState((prev) => ({
        ...prev,
        products: prev.products.filter((p) => p.id !== productId),
        logs: logsRes.success && logsRes.data ? logsRes.data : prev.logs,
      }))
      showToast(`Produk ${target?.name ?? ''} dihapus.`, 'info')
      return okResponse('Produk dihapus.', null)
    }

    setRevState((prev) => ({
      ...prev,
      products: prev.products.filter((p) => p.id !== productId),
      logs: target ? appendRevisionLog(prev, 'product', 'DELETE', `Produk ${target.name} dihapus oleh Admin`) : prev.logs,
    }))
    showToast(`Produk ${target?.name ?? ''} dihapus.`, 'info')
    return okResponse('Produk dihapus.', null)
  }

  async function saveUser(
    user: Omit<UserAccount, 'id' | 'createdAt'> & { id?: number }
  ): Promise<ApiResponse<UserAccount>> {
    const isEdit = Boolean(user.id)

    if (isBackendApiEnabled()) {
      const res = await hostunerBackendApi.admin.saveUser(user)
      if (!res.success || !res.data) {
        showToast(res.message, 'error')
        return res
      }
      const srvUser = res.data
      const logsRes = await hostunerBackendApi.admin.listLogs()
      setRevState((prev) => ({
        ...prev,
        users: isEdit
          ? prev.users.map((u) => (u.id === srvUser.id ? srvUser : u))
          : [srvUser, ...prev.users],
        logs: logsRes.success && logsRes.data ? logsRes.data : prev.logs,
      }))
      showToast(`User ${srvUser.name} disimpan.`)
      return okResponse('User tersimpan.', srvUser)
    }

    const existing = user.id ? revState.users.find((u) => u.id === user.id) : undefined
    const saved: UserAccount = {
      ...user,
      id: user.id ?? Date.now(),
      createdAt: existing?.createdAt ?? getNowTimestamp(),
    }
    setRevState((prev) => ({
      ...prev,
      users: isEdit ? prev.users.map((u) => (u.id === saved.id ? saved : u)) : [saved, ...prev.users],
      logs: appendRevisionLog(prev, 'user', isEdit ? 'UPDATE' : 'CREATE', `Data akun ${saved.name} (${saved.role}) disimpan Admin`),
    }))
    showToast(`User ${saved.name} disimpan.`)
    return okResponse('User tersimpan.', saved)
  }

  async function deleteUser(userId: number): Promise<ApiResponse<null>> {
    const target = revState.users.find((u) => u.id === userId)

    if (isBackendApiEnabled()) {
      const res = await hostunerBackendApi.admin.deleteUser(userId)
      if (!res.success) {
        showToast(res.message, 'error')
        return res
      }
      const logsRes = await hostunerBackendApi.admin.listLogs()
      setRevState((prev) => ({
        ...prev,
        users: prev.users.filter((u) => u.id !== userId),
        logs: logsRes.success && logsRes.data ? logsRes.data : prev.logs,
      }))
      showToast('User dihapus.', 'info')
      return okResponse('User dihapus.', null)
    }

    setRevState((prev) => ({
      ...prev,
      users: prev.users.filter((u) => u.id !== userId),
      logs: target ? appendRevisionLog(prev, 'user', 'DELETE', `Akun ${target.email} dihapus oleh Admin`) : prev.logs,
    }))
    showToast('User dihapus.', 'info')
    return okResponse('User dihapus.', null)
  }

  async function markInvoicePaid(invoiceId: number): Promise<ApiResponse<InvoiceRecord>> {
    if (role !== 'admin') return errorResponse('Hanya administrator yang dapat menandai invoice lunas.')
    const inv = revState.invoices.find((i) => i.id === invoiceId)

    if (isBackendApiEnabled()) {
      const res = await hostunerBackendApi.admin.confirmInvoicePaid(invoiceId)
      if (!res.success || !res.data) {
        showToast(res.message, 'error')
        return res
      }
      const srvInv = res.data
      const [logsRes, ordersRes] = await Promise.all([
        hostunerBackendApi.admin.listLogs(),
        hostunerBackendApi.orders.listMyOrders(),
      ])
      setRevState((prev) => ({
        ...prev,
        invoices: prev.invoices.map((i) => (i.id === invoiceId ? srvInv : i)),
        orders:
          ordersRes.success && ordersRes.data
            ? ordersRes.data
            : prev.orders.map((o) =>
                o.id === srvInv.orderId ? { ...o, orderStatus: 'active' } : o
              ),
        logs: logsRes.success && logsRes.data ? logsRes.data : prev.logs,
      }))
      showToast(`Invoice #${srvInv.invoiceNumber} berstatus PAID & layanan aktif!`)
      return okResponse('Invoice berhasil dikonfirmasi PAID.', srvInv)
    }

    if (!inv) {
      return errorResponse('Invoice tidak ditemukan.')
    }
    if (inv.paymentStatus === 'expired') return errorResponse('Invoice yang kedaluwarsa tidak dapat dikonfirmasi.')
    if (revState.orders.some((order) => order.id === inv.orderId && order.orderStatus === 'cancelled')) {
      return errorResponse('Pesanan yang dibatalkan tidak dapat dikonfirmasi.')
    }
    if (inv.paymentStatus === 'paid') {
      const dupMsg = `Invoice #${inv.invoiceNumber} sudah berstatus PAID sebelumnya (pencegahan verifikasi ganda).`
      showToast(dupMsg, 'error')
      return errorResponse(dupMsg)
    }
    const now = new Date()
    const paidAt = getNowTimestamp()
    const activatedAt = now.toISOString().slice(0, 10)
    const expDate = new Date(now.getTime())
    expDate.setFullYear(expDate.getFullYear() + 1)
    const expiresAt = expDate.toISOString().slice(0, 10)
    const updatedInv: InvoiceRecord = { ...inv, paymentStatus: 'paid', paidAt }
    setRevState((prev) => ({
      ...prev,
      invoices: prev.invoices.map((i) => (i.id === invoiceId ? updatedInv : i)),
      orders: prev.orders.map((o) =>
        o.id === inv.orderId ? { ...o, orderStatus: 'active', activatedAt, expiresAt } : o
      ),
      logs: appendRevisionLog(
        prev,
        'payment',
        'PAID',
        `Invoice #${inv.invoiceNumber} (${formatMoney(inv.breakdown.totalDueIdr, 'IDR')}) dikonfirmasi LUNAS via QRIS Statis`
      ),
    }))
    showToast(`Invoice #${inv.invoiceNumber} berstatus PAID & layanan aktif!`)
    return okResponse('Invoice berhasil dikonfirmasi PAID.', updatedInv)
  }

  async function updateProfile(payload: {
    name?: string
    phone?: string
    company?: string
    address?: string
    city?: string
    postcode?: string
    country?: string
    currentPassword?: string
    newPassword?: string
  }): Promise<ApiResponse<UserAccount>> {
    if (!currentUser) {
      return errorResponse('Silakan login terlebih dahulu.')
    }

    if (isBackendApiEnabled()) {
      const res = await hostunerBackendApi.auth.updateProfile(payload)
      if (!res.success || !res.data) {
        showToast(res.message, 'error')
        return res
      }
      const updatedUser = res.data
      setRevState((prev) => ({
        ...prev,
        users: prev.users.map((u) => (u.id === updatedUser.id ? updatedUser : u)),
      }))
      showToast(res.message)
      return res
    }

    const updatedUser: UserAccount = {
      ...currentUser,
      name: payload.name?.trim() || currentUser.name,
      phone: payload.phone?.trim() || currentUser.phone,
      company: payload.company !== undefined ? payload.company.trim() || undefined : currentUser.company,
      address: payload.address !== undefined ? payload.address.trim() || undefined : currentUser.address,
      city: payload.city !== undefined ? payload.city.trim() || undefined : currentUser.city,
      postcode: payload.postcode !== undefined ? payload.postcode.trim() || undefined : currentUser.postcode,
      country: payload.country !== undefined ? payload.country.trim() || 'Indonesia' : currentUser.country,
    }
    setRevState((prev) => ({
      ...prev,
      users: prev.users.map((u) => (u.id === updatedUser.id ? updatedUser : u)),
    }))
    showToast('Profil akun berhasil diperbarui.')
    return okResponse('Profil akun berhasil diperbarui.', updatedUser)
  }

  async function addPaymentMethod(pm: Omit<PaymentMethod, 'id'>): Promise<ApiResponse<PaymentMethod>> {
    if (isBackendApiEnabled()) {
      const res = await hostunerBackendApi.portal.savePaymentChannel(pm)
      if (!res.success || !res.data) {
        showToast(res.message, 'error')
        return res
      }
      const srvPm = res.data
      const logsRes = await hostunerBackendApi.admin.listLogs()
      setRevState((prev) => ({
        ...prev,
        paymentMethods: [...prev.paymentMethods, srvPm],
        logs: logsRes.success && logsRes.data ? logsRes.data : prev.logs,
      }))
      showToast(`Kanal QRIS "${srvPm.name}" disimpan ke server.`)
      return res
    }

    const newPm: PaymentMethod = { ...pm, id: `qris-${Date.now()}` }
    setRevState((prev) => ({
      ...prev,
      paymentMethods: [...prev.paymentMethods, newPm],
      logs: appendRevisionLog(prev, 'payment', 'CREATE', `Pengaturan pembayaran "${newPm.name}" diperbarui Admin`),
    }))
    showToast(`Pengaturan pembayaran ${newPm.name} ditambahkan.`)
    return okResponse('Payment method added.', newPm)
  }

  async function updatePaymentMethod(pm: PaymentMethod): Promise<ApiResponse<PaymentMethod>> {
    if (isBackendApiEnabled()) {
      const res = await hostunerBackendApi.portal.savePaymentChannel(pm)
      if (!res.success || !res.data) {
        showToast(res.message, 'error')
        return res
      }
      const srvPm = res.data
      const logsRes = await hostunerBackendApi.admin.listLogs()
      setRevState((prev) => ({
        ...prev,
        paymentMethods: prev.paymentMethods.map((p) => (p.id === srvPm.id ? srvPm : p)),
        logs: logsRes.success && logsRes.data ? logsRes.data : prev.logs,
      }))
      showToast(`Kanal QRIS "${srvPm.name}" berhasil diperbarui.`)
      return res
    }

    setRevState((prev) => ({
      ...prev,
      paymentMethods: prev.paymentMethods.map((p) => (p.id === pm.id ? pm : p)),
      logs: appendRevisionLog(prev, 'payment', 'UPDATE', `Kanal pembayaran "${pm.name}" diperbarui Admin`),
    }))
    showToast(`Kanal QRIS "${pm.name}" berhasil diperbarui.`)
    return okResponse('Kanal pembayaran diperbarui.', pm)
  }

  async function togglePaymentMethod(pmId: string) {
    const target = revState.paymentMethods.find((p) => p.id === pmId)
    if (!target) return
    const toggled: PaymentMethod = { ...target, active: !target.active }

    if (isBackendApiEnabled()) {
      const res = await hostunerBackendApi.portal.savePaymentChannel(toggled)
      if (!res.success || !res.data) {
        showToast(res.message, 'error')
        return
      }
      const srvPm = res.data
      const logsRes = await hostunerBackendApi.admin.listLogs()
      setRevState((prev) => ({
        ...prev,
        paymentMethods: prev.paymentMethods.map((p) => (p.id === pmId ? srvPm : p)),
        logs: logsRes.success && logsRes.data ? logsRes.data : prev.logs,
      }))
      showToast('Status kanal QRIS diperbarui.', 'info')
      return
    }

    setRevState((prev) => ({
      ...prev,
      paymentMethods: prev.paymentMethods.map((p) => (p.id === pmId ? toggled : p)),
    }))
    showToast('Status metode pembayaran diubah.', 'info')
  }

  async function deletePaymentMethod(pmId: string) {
    if (isBackendApiEnabled()) {
      const res = await hostunerBackendApi.portal.deletePaymentChannel(pmId)
      if (!res.success) {
        showToast(res.message, 'error')
        return
      }
      const logsRes = await hostunerBackendApi.admin.listLogs()
      setRevState((prev) => ({
        ...prev,
        paymentMethods: prev.paymentMethods.filter((p) => p.id !== pmId),
        logs: logsRes.success && logsRes.data ? logsRes.data : prev.logs,
      }))
      showToast('Kanal pembayaran dihapus.', 'info')
      return
    }
    setRevState((prev) => ({
      ...prev,
      paymentMethods: prev.paymentMethods.filter((p) => p.id !== pmId),
    }))
    showToast('Kanal pembayaran dihapus.', 'info')
  }

  async function addAnnouncement(payload: { title: string; body: string }) {
    if (isBackendApiEnabled()) {
      const res = await hostunerBackendApi.content.createAnnouncement(payload)
      if (!res.success || !res.data) {
        showToast(res.message, 'error')
        return
      }
      const srvAnn = res.data
      const logsRes = await hostunerBackendApi.admin.listLogs()
      setRevState((prev) => ({
        ...prev,
        announcements: [srvAnn, ...prev.announcements],
        logs: logsRes.success && logsRes.data ? logsRes.data : prev.logs,
      }))
      showToast('Pengumuman dipublikasikan.')
      return
    }

    const realtime = buildRealtimeAnnouncementDates()
    const item: AnnouncementItem = {
      id: `ann-${Date.now()}`,
      dateLabel: realtime.dateLabel,
      monthGroup: realtime.monthGroup,
      title: payload.title,
      body: payload.body,
    }
    setRevState((prev) => ({
      ...prev,
      announcements: [item, ...prev.announcements],
      logs: appendRevisionLog(prev, 'product', 'NEWS', `Announcement baru "${payload.title}" dipublikasikan`),
    }))
    showToast('Pengumuman dipublikasikan.')
  }

  async function updateAnnouncement(id: string, payload: { title: string; body: string }) {
    if (isBackendApiEnabled()) {
      const res = await hostunerBackendApi.content.updateAnnouncement(id, payload)
      if (!res.success || !res.data) {
        showToast(res.message, 'error')
        return
      }
      const srvAnn = res.data
      const logsRes = await hostunerBackendApi.admin.listLogs()
      setRevState((prev) => ({
        ...prev,
        announcements: prev.announcements.map((a) => (a.id === id ? srvAnn : a)),
        logs: logsRes.success && logsRes.data ? logsRes.data : prev.logs,
      }))
      showToast('Pengumuman berhasil diperbarui.')
      return
    }

    setRevState((prev) => ({
      ...prev,
      announcements: prev.announcements.map((a) =>
        a.id === id ? { ...a, title: payload.title, body: payload.body } : a
      ),
      logs: appendRevisionLog(prev, 'product', 'UPDATE', `Pengumuman "${payload.title}" diperbarui Admin`),
    }))
    showToast('Pengumuman berhasil diperbarui.')
  }

  async function deleteAnnouncement(id: string) {
    if (isBackendApiEnabled()) {
      const res = await hostunerBackendApi.content.deleteAnnouncement(id)
      if (!res.success) {
        showToast(res.message, 'error')
        return
      }
      const logsRes = await hostunerBackendApi.admin.listLogs()
      setRevState((prev) => ({
        ...prev,
        announcements: prev.announcements.filter((a) => a.id !== id),
        logs: logsRes.success && logsRes.data ? logsRes.data : prev.logs,
      }))
      showToast('Pengumuman berhasil dihapus.', 'info')
      return
    }
    setRevState((prev) => ({
      ...prev,
      announcements: prev.announcements.filter((a) => a.id !== id),
    }))
    showToast('Pengumuman berhasil dihapus.', 'info')
  }

  async function addKbArticle(payload: { categorySlug: 'hosting' | 'vps'; title: string; content: string }) {
    if (isBackendApiEnabled()) {
      const res = await hostunerBackendApi.content.createKbArticle(payload)
      if (!res.success || !res.data) {
        showToast(res.message, 'error')
        return
      }
      const srvKb = res.data
      const logsRes = await hostunerBackendApi.admin.listLogs()
      setRevState((prev) => ({
        ...prev,
        kbArticles: [srvKb, ...prev.kbArticles],
        logs: logsRes.success && logsRes.data ? logsRes.data : prev.logs,
      }))
      showToast('Artikel Knowledgebase diterbitkan.')
      return
    }

    const item: KnowledgebaseArticle = {
      id: `kb-${Date.now()}`,
      slug: payload.title.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      categorySlug: payload.categorySlug,
      categoryLabel: payload.categorySlug === 'hosting' ? 'Hosting' : 'VPS',
      title: payload.title,
      snippet: payload.content.slice(0, 96) + '...',
      content: payload.content,
      views: 1,
      updatedAt: new Date().toISOString().slice(0, 10),
    }
    setRevState((prev) => ({
      ...prev,
      kbArticles: [item, ...prev.kbArticles],
      logs: appendRevisionLog(prev, 'product', 'ARTICLE', `Artikel KB "${payload.title}" diterbitkan`),
    }))
    showToast('Artikel Knowledgebase diterbitkan.')
  }

  async function updateKbArticle(
    id: string,
    payload: { categorySlug: 'hosting' | 'vps'; title: string; content: string }
  ) {
    if (isBackendApiEnabled()) {
      const res = await hostunerBackendApi.content.updateKbArticle(id, payload)
      if (!res.success || !res.data) {
        showToast(res.message, 'error')
        return
      }
      const srvKb = res.data
      const logsRes = await hostunerBackendApi.admin.listLogs()
      setRevState((prev) => ({
        ...prev,
        kbArticles: prev.kbArticles.map((k) => (k.id === id ? srvKb : k)),
        logs: logsRes.success && logsRes.data ? logsRes.data : prev.logs,
      }))
      showToast('Artikel Knowledgebase berhasil diperbarui.')
      return
    }

    setRevState((prev) => ({
      ...prev,
      kbArticles: prev.kbArticles.map((k) =>
        k.id === id
          ? {
              ...k,
              categorySlug: payload.categorySlug,
              categoryLabel: payload.categorySlug === 'hosting' ? 'Hosting' : 'VPS',
              title: payload.title,
              snippet: payload.content.slice(0, 96) + '...',
              content: payload.content,
              updatedAt: new Date().toISOString().slice(0, 10),
            }
          : k
      ),
    }))
    showToast('Artikel Knowledgebase berhasil diperbarui.')
  }

  async function deleteKbArticle(id: string) {
    if (isBackendApiEnabled()) {
      const res = await hostunerBackendApi.content.deleteKbArticle(id)
      if (!res.success) {
        showToast(res.message, 'error')
        return
      }
      const logsRes = await hostunerBackendApi.admin.listLogs()
      setRevState((prev) => ({
        ...prev,
        kbArticles: prev.kbArticles.filter((k) => k.id !== id),
        logs: logsRes.success && logsRes.data ? logsRes.data : prev.logs,
      }))
      showToast('Artikel Knowledgebase berhasil dihapus.', 'info')
      return
    }
    setRevState((prev) => ({
      ...prev,
      kbArticles: prev.kbArticles.filter((k) => k.id !== id),
    }))
    showToast('Artikel Knowledgebase berhasil dihapus.', 'info')
  }

  function resetDemoData() {
    setRevState(resetRevisionState())
    showToast('Data Hostuner di-reset ke kondisi awal (QRIS Statis).', 'info')
  }

  const localizedExposedState: PersistedStoreState = useMemo(() => {
    const cartForUser = refreshCartPrices(userCartKey ? (revState.cartsByUserId[userCartKey] ?? []) : [], revState.products)
    return localizeStateForLanguage(
      {
        users: revState.users,
        categories: revState.categories,
        products: revState.products,
        paymentMethods: revState.paymentMethods,
        announcements: revState.announcements,
        kbArticles: revState.kbArticles,
        downloads: revState.downloads,
        tickets: revState.tickets,
        orders: revState.orders,
        invoices: revState.invoices,
        logs: revState.logs,
        cart: cartForUser,
        activeUserId: revState.activeUserId,
        currency: revState.currency,
        includePpn11: revState.includePpn11,
      },
      language
    )
  }, [revState, userCartKey, language])

  return (
    <HostunerContext.Provider
      value={{
        state: localizedExposedState,
        currentUser,
        role,
        language,
        setLanguage,
        t,
        currency: revState.currency,
        setCurrency,
        includePpn11: revState.includePpn11,
        setIncludePpn11,
        formatPrice,
        toasts,
        showToast,
        dismissToast,
        loginUser,
        loginAsDemoCustomer,
        loginAsDemoAdmin,
        registerCustomer,
        verifyEmailToken,
        resendVerificationEmail,
        updateProfile,
        logoutUser,
        addToCart,
        updateCartItemCycle,
        removeFromCart,
        createOrderAndInvoice,
        submitTicket,
        updateTicketStatus,
        saveProduct,
        deleteProduct,
        saveUser,
        deleteUser,
        markInvoicePaid,
        addPaymentMethod,
        updatePaymentMethod,
        togglePaymentMethod,
        deletePaymentMethod,
        addAnnouncement,
        updateAnnouncement,
        deleteAnnouncement,
        addKbArticle,
        updateKbArticle,
        deleteKbArticle,
        resetDemoData,
      }}
    >
      <RevisionCartContext.Provider
        value={{
          reviewItems,
          reviewSource: revState.reviewSource,
          pendingAuthItem: revState.pendingAuthItem,
          startReviewFromCartSelection,
          moveReviewDraftToCart,
          createOrderForReviewItems,
          clearPendingAuthItem,
        }}
      >
        {children}
      </RevisionCartContext.Provider>
    </HostunerContext.Provider>
  )
}
