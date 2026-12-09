import type {
  ActivityLog,
  AffiliateSummary,
  AnnouncementItem,
  ApiResponse,
  CartItem,
  ContactMessage,
  DownloadFileItem,
  HostingProduct,
  InvoiceRecord,
  KnowledgebaseArticle,
  OrderRecord,
  PaymentMethod,
  RegisterResult,
  ResendVerificationResult,
  ServerNodeStatus,
  StoreCategory,
  SupportTicketItem,
  UserAccount,
} from '../types/hostuner'

const RAW_API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() ?? ''
/**
 * In production builds (`import.meta.env.PROD`), default to same-origin `/api` when
 * `VITE_API_BASE_URL` is omitted so production deployments never silently fall back to localStorage.
 */
const EFFECTIVE_API_BASE = RAW_API_BASE || (import.meta.env.PROD ? '/api' : '')
export const BACKEND_API_BASE_URL = EFFECTIVE_API_BASE.replace(/\/+$/, '')

/**
 * Returns true when `VITE_API_BASE_URL` is configured (Backend Node.js REST API mode).
 * When false, the frontend runs in self-contained localStorage mode for previews & UAT.
 */
export function isBackendApiEnabled(): boolean {
  return BACKEND_API_BASE_URL.length > 0
}

export interface ApiResponseWithStatus<T> extends ApiResponse<T> {
  httpStatus: number
}

/**
 * Standard JSON HTTP client aligned with 05_SRS Section 5 (NFR-05):
 * - Always sends `credentials: 'include'` for HttpOnly JWT cookies.
 * - Normalizes responses into `{ success, message, data, errors, httpStatus }`.
 */
export async function apiRequestWithStatus<T>(
  path: string,
  init: RequestInit = {}
): Promise<ApiResponseWithStatus<T>> {
  if (!isBackendApiEnabled()) {
    return {
      success: false,
      httpStatus: 0,
      message: 'VITE_API_BASE_URL belum dikonfigurasi. Aplikasi berjalan dalam mode data lokal.',
      data: null,
    }
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  const headers = new Headers(init.headers)
  if (!(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  try {
    const response = await fetch(`${BACKEND_API_BASE_URL}${normalizedPath}`, {
      ...init,
      headers,
      credentials: 'include',
    })

    const json = (await response.json().catch(() => null)) as Partial<ApiResponse<T>> | null
    if (!response.ok || !json || json.success === false) {
      return {
        success: false,
        httpStatus: response.status,
        message: json?.message || `Permintaan gagal (HTTP ${response.status}).`,
        data: null,
        errors: json?.errors,
      }
    }

    return {
      success: true,
      httpStatus: response.status,
      message: json.message ?? 'OK',
      data: (json.data ?? null) as T | null,
      errors: json.errors,
    }
  } catch {
    return {
      success: false,
      httpStatus: 503,
      message: 'Tidak dapat terhubung ke server API Hostuner. Periksa koneksi atau status server backend.',
      data: null,
    }
  }
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {}
): Promise<ApiResponse<T>> {
  const { httpStatus: _status, ...rest } = await apiRequestWithStatus<T>(path, init)
  void _status
  return rest
}

export interface LoginApiPayload {
  email: string
  password: string
  roleHint?: 'customer' | 'admin'
  turnstileToken?: string
}

export interface RegisterApiPayload {
  name: string
  email: string
  password: string
  phone: string
  company?: string
  address?: string
  city?: string
  postcode?: string
  country?: string
  redirectTo?: string
  turnstileToken?: string
}

export interface CreateOrderApiPayload {
  items: CartItem[]
  paymentMethodId: 'qris-statis'
  includePpn11: boolean
}

export interface DomainCheckResult {
  domain: string
  available: boolean
  tld: string
  newPriceIdr: number
  transferPriceIdr: number
  renewalPriceIdr: number
  note: string
}

export interface UpdateProfileApiPayload {
  name?: string
  phone?: string
  company?: string
  address?: string
  city?: string
  postcode?: string
  country?: string
  currentPassword?: string
  newPassword?: string
}

/**
 * Typed REST API Endpoint Contract for Backend Handoff (Muhammad Hanif — Node.js + SQLite 3NF).
 * Matches 05_SRS (FR-01..FR-26) & 02_BACKEND_API_AND_DATABASE_CONTRACT.md.
 */
export const hostunerBackendApi = {
  auth: {
    me: () => apiRequestWithStatus<UserAccount>('/auth/me', { method: 'GET' }),
    updateProfile: (payload: UpdateProfileApiPayload) =>
      apiRequest<UserAccount>('/auth/me', {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    login: (payload: LoginApiPayload) =>
      apiRequest<UserAccount>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    register: (payload: RegisterApiPayload) =>
      apiRequest<RegisterResult>('/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    verifyEmail: (token: string) =>
      apiRequest<UserAccount>('/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ token }),
      }),
    resendVerification: (payload: { email: string; redirectTo?: string }) =>
      apiRequest<ResendVerificationResult>('/auth/resend-verification', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    logout: () => apiRequest<null>('/auth/logout', { method: 'POST' }),
  },
  catalog: {
    listCategories: () => apiRequest<StoreCategory[]>('/categories', { method: 'GET' }),
    listProducts: (categorySlug?: string) =>
      apiRequest<HostingProduct[]>(
        categorySlug ? `/products?category=${encodeURIComponent(categorySlug)}` : '/products',
        { method: 'GET' }
      ),
    checkDomain: (domain: string) =>
      apiRequest<DomainCheckResult>(`/domain/check?domain=${encodeURIComponent(domain)}`, {
        method: 'GET',
      }),
  },
  orders: {
    listMyOrders: () => apiRequest<OrderRecord[]>('/orders/me', { method: 'GET' }),
    listMyInvoices: () => apiRequest<InvoiceRecord[]>('/invoices/me', { method: 'GET' }),
    getInvoice: (invoiceNumber: string) =>
      apiRequestWithStatus<InvoiceRecord>(`/invoices/${encodeURIComponent(invoiceNumber)}`, {
        method: 'GET',
      }),
    createOrder: (payload: CreateOrderApiPayload) =>
      apiRequest<InvoiceRecord>('/orders', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
  },
  tickets: {
    listMyTickets: () => apiRequest<SupportTicketItem[]>('/tickets/me', { method: 'GET' }),
    updateStatus: (id: number, status: 'Answered' | 'Closed') =>
      apiRequest<SupportTicketItem>(`/tickets/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    createTicket: (payload: FormData | Record<string, string | undefined>) =>
      apiRequest<SupportTicketItem>('/tickets', {
        method: 'POST',
        body: payload instanceof FormData ? payload : JSON.stringify(payload),
      }),
    getAttachmentUrl: (ticketId: string | number) =>
      `${BACKEND_API_BASE_URL}/tickets/${encodeURIComponent(String(ticketId))}/attachment`,
  },
  content: {
    listAnnouncements: () => apiRequest<AnnouncementItem[]>('/announcements', { method: 'GET' }),
    createAnnouncement: (payload: { title: string; body: string }) =>
      apiRequest<AnnouncementItem>('/admin/announcements', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    updateAnnouncement: (id: string, payload: { title: string; body: string }) =>
      apiRequest<AnnouncementItem>(`/admin/announcements/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    deleteAnnouncement: (id: string) =>
      apiRequest<null>(`/admin/announcements/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    listKbArticles: () => apiRequest<KnowledgebaseArticle[]>('/kb', { method: 'GET' }),
    createKbArticle: (payload: { categorySlug: 'hosting' | 'vps'; title: string; content: string }) =>
      apiRequest<KnowledgebaseArticle>('/admin/kb', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    updateKbArticle: (
      id: string,
      payload: { categorySlug: 'hosting' | 'vps'; title: string; content: string }
    ) =>
      apiRequest<KnowledgebaseArticle>(`/admin/kb/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    deleteKbArticle: (id: string) =>
      apiRequest<null>(`/admin/kb/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    sendContactMessage: (payload: { name: string; email: string; subject: string; message: string }) =>
      apiRequest<null>('/contact', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    listContactMessages: () => apiRequest<ContactMessage[]>('/admin/contact-messages', { method: 'GET' }),
  },
  portal: {
    listDownloads: () => apiRequest<DownloadFileItem[]>('/downloads', { method: 'GET' }),
    getDownloadFileUrl: (downloadId: string) =>
      `${BACKEND_API_BASE_URL}/downloads/${encodeURIComponent(downloadId)}/file`,
    listNetworkNodes: () => apiRequest<ServerNodeStatus[]>('/network-status', { method: 'GET' }),
    listPaymentChannels: () => apiRequest<PaymentMethod[]>('/payment-channels', { method: 'GET' }),
    savePaymentChannel: (channel: Omit<PaymentMethod, 'id'> & { id?: string }) =>
      apiRequest<PaymentMethod>(
        channel.id ? `/admin/payment-channels/${encodeURIComponent(channel.id)}` : '/admin/payment-channels',
        {
          method: channel.id ? 'PUT' : 'POST',
          body: JSON.stringify(channel),
        }
      ),
    deletePaymentChannel: (channelId: string) =>
      apiRequest<null>(`/admin/payment-channels/${encodeURIComponent(channelId)}`, { method: 'DELETE' }),
    getAffiliateSummary: () => apiRequest<AffiliateSummary>('/affiliates', { method: 'GET' }),
    requestAffiliateWithdrawal: () =>
      apiRequest<AffiliateSummary>('/affiliates/withdraw', { method: 'POST' }),
  },
  admin: {
    saveProduct: (product: Omit<HostingProduct, 'id'> & { id?: number }) =>
      apiRequest<HostingProduct>(
        product.id ? `/admin/products/${product.id}` : '/admin/products',
        {
          method: product.id ? 'PUT' : 'POST',
          body: JSON.stringify(product),
        }
      ),
    deleteProduct: (productId: number) =>
      apiRequest<null>(`/admin/products/${productId}`, { method: 'DELETE' }),
    listUsers: () => apiRequest<UserAccount[]>('/admin/users', { method: 'GET' }),
    saveUser: (user: Omit<UserAccount, 'id' | 'createdAt'> & { id?: number }) =>
      apiRequest<UserAccount>(
        user.id ? `/admin/users/${user.id}` : '/admin/users',
        {
          method: user.id ? 'PUT' : 'POST',
          body: JSON.stringify(user),
        }
      ),
    deleteUser: (userId: number) =>
      apiRequest<null>(`/admin/users/${userId}`, { method: 'DELETE' }),
    listInvoices: () => apiRequest<InvoiceRecord[]>('/admin/invoices', { method: 'GET' }),
    confirmInvoicePaid: (invoiceId: number) =>
      apiRequest<InvoiceRecord>(`/admin/invoices/${invoiceId}/pay`, { method: 'PATCH' }),
    listLogs: () => apiRequest<ActivityLog[]>('/admin/logs', { method: 'GET' }),
  },
}
