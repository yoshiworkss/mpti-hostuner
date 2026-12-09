import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createApp } from '../src/app.js'
import { closeDb, getDb } from '../src/config/db.js'
import { assertProductionEnvSecurity, BACKEND_ROOT } from '../src/config/env.js'
import { runSeed } from '../src/db/seed.js'
import { createRateLimiter } from '../src/middleware/security.js'
import { escapeHtml } from '../src/services/emailService.js'

/**
 * End-to-End Automated Test Suite for Hostuner-25 Backend REST API.
 * Verifies all Priority 1 & Priority 2 endpoints, 3NF SQLite constraints,
 * VPS hardening (trust proxy, production JWT_SECRET fail-fast),
 * camelCase DTO contracts, and HTTP status codes (200/201/400/401/403/404/409/422).
 */
async function runAllTests() {
  console.log('====================================================================')
  console.log('  HOSTUNER-25 BACKEND AUTOMATED VERIFICATION SUITE')
  console.log('====================================================================')

  // Reset & seed clean database baseline
  runSeed({ reset: true })
  const realFetch = globalThis.fetch
  const registeredDomains = new Set(['youtube.com', 'instagram.com', 'google.co.id'])
  globalThis.fetch = async (input, options) => {
    const url = new URL(input)
    if (!['rdap.verisign.com', 'rdap.pandi.id'].includes(url.hostname)) return realFetch(input, options)

    const domain = decodeURIComponent(url.pathname.split('/').at(-1))
    if (domain === 'registry-down.com') return Response.json({ errorCode: 429 }, { status: 429 })
    if (domain === 'registry-bad-response.com') return new Response('<html>Not found</html>', { status: 404 })
    if (registeredDomains.has(domain)) {
      return Response.json({ objectClassName: 'domain', ldhName: domain.toUpperCase() })
    }
    return new Response(null, { status: 404, headers: { 'Content-Type': 'application/rdap+json' } })
  }
  const app = createApp()
  const server = app.listen(0)
  const { port } = server.address()
  const BASE = `http://127.0.0.1:${port}/api`

  let passed = 0
  function recordPass(label) {
    passed += 1
    console.log(`  [PASS #${String(passed).padStart(2, '0')}] ${label}`)
  }

  async function request(path, { method = 'GET', body, cookie, origin, referer, raw = false } = {}) {
    const headers = {}
    if (body !== undefined && !(body instanceof FormData)) {
      headers['Content-Type'] = 'application/json'
    }
    if (cookie) headers['Cookie'] = cookie
    if (origin) headers['Origin'] = origin
    if (referer) headers['Referer'] = referer

    const res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body:
        body === undefined
          ? undefined
          : body instanceof FormData
            ? body
            : JSON.stringify(body),
    })

    const setCookieHeader = res.headers.get('set-cookie') || ''
    const cookiePair = setCookieHeader ? setCookieHeader.split(';')[0] : null
    if (raw) {
      const buffer = Buffer.from(await res.arrayBuffer())
      return { status: res.status, headers: res.headers, cookie: cookiePair, buffer, json: null }
    }
    const json = await res.json().catch(() => null)
    return { status: res.status, headers: res.headers, cookie: cookiePair, json }
  }

  try {
    // 0. VPS Hardening Checks (Production Fail-Fast JWT_SECRET & Trust Proxy)
    {
      assert.throws(() => {
        assertProductionEnvSecurity('production', 'replace-with-strong-random-jwt-secret-in-production')
      }, /FATAL SECURITY/)
      assert.throws(() => {
        assertProductionEnvSecurity('production', '')
      }, /FATAL SECURITY/)
      assert.doesNotThrow(() => {
        assertProductionEnvSecurity('production', 'strong-production-random-secret-99887766')
      })
      recordPass('VPS Hardening: assertProductionEnvSecurity rejects default/empty JWT_SECRET in production')
    }

    // 1. Healthcheck, Trust Proxy & CORS Policy
    {
      const res = await request('/health', { origin: 'https://mpti-hostuner.vercel.app' })
      assert.equal(res.status, 200)
      assert.equal(res.json.success, true)
      assert.equal(res.json.data.trustProxy, true)
      assert.equal(res.json.data.paymentMethod, 'qris-statis')
      assert.equal(res.json.data.ppnRatePercent, 11)
      assert.equal(res.json.data.uniqueVerificationCodeIdr, 128)
      assert.equal(res.headers.get('access-control-allow-origin'), 'https://mpti-hostuner.vercel.app')
      assert.equal(res.headers.get('access-control-allow-credentials'), 'true')
      recordPass('GET /api/health (trustProxy: true) & CORS whitelist (https://mpti-hostuner.vercel.app) -> 200')

      const badCors = await request('/health', { origin: 'https://evil-attacker.example.com' })
      assert.equal(badCors.status, 403)
      assert.equal(badCors.json.success, false)
      recordPass('CORS rejects non-whitelisted origin -> 403')
    }

    // 2. Public Catalog (9 Categories, 15 Real Products, Domain Checker, Contact Us)
    {
      const catRes = await request('/categories')
      assert.equal(catRes.status, 200)
      assert.equal(catRes.json.data.length, 9)
      assert.equal(catRes.json.data[0].slug, 'hosting-iix')
      assert.equal(catRes.json.data[6].slug, 'paket-hosting-sekolah')
      recordPass('GET /api/categories returns 9 exact Hostuner categories -> 200')

      const prodRes = await request('/products')
      assert.equal(prodRes.status, 200)
      assert.equal(prodRes.json.data.length, 15)
      const hostingPro = prodRes.json.data.find((p) => p.slug === 'hosting-pro')
      assert.ok(hostingPro)
      assert.equal(hostingPro.categorySlug, 'hosting-iix')
      assert.equal(hostingPro.priceMonthly, 30000)
      assert.equal(hostingPro.priceAnnual, 306000)
      assert.ok(prodRes.json.data.every((plan) => plan.priceAnnual === Math.round(plan.priceMonthly * 12 * .85)))
      assert.equal(hostingPro.isFreeDomain, true)
      assert.ok(Array.isArray(hostingPro.specs))
      recordPass('GET /api/products returns 15 real products in camelCase DTO format -> 200')

      const filteredRes = await request('/products?category=paket-hosting-sekolah&freeDomain=true')
      assert.equal(filteredRes.status, 200)
      assert.equal(filteredRes.json.data.length, 1)
      assert.equal(filteredRes.json.data[0].stockLabel, '59 Available')
      recordPass('GET /api/products?category=paket-hosting-sekolah&freeDomain=true -> 200')

      const domOk = await request('/domain/check?domain=sman1surakarta.sch.id')
      assert.equal(domOk.status, 200)
      assert.equal(domOk.json.data.available, true)
      assert.equal(domOk.json.data.tld, '.sch.id')
      assert.equal(domOk.json.data.newPriceIdr, 55000)
      recordPass('GET /api/domain/check (available .sch.id domain) -> 200')

      const domTaken = await request('/domain/check?domain=portalbisniskami.com')
      assert.equal(domTaken.status, 200)
      assert.equal(domTaken.json.data.available, false)
      recordPass('GET /api/domain/check (domain already ordered) -> 200 (available: false)')

      for (const domain of registeredDomains) {
        const response = await request(`/domain/check?domain=${domain}`)
        assert.equal(response.status, 200)
        assert.equal(response.json.data.available, false)
      }
      assert.equal((await request('/domain/check?domain=registry-down.com')).status, 503)
      assert.equal((await request('/domain/check?domain=registry-bad-response.com')).status, 503)
      assert.equal((await request('/domain/check?domain=subdomain.youtube.com')).status, 422)
      recordPass('GET /api/domain/check checks registry records and rejects unknown availability')

      const domInvalid = await request('/domain/check?domain=invalid_domain')
      assert.equal(domInvalid.status, 422)
      assert.equal(domInvalid.json.success, false)
      recordPass('GET /api/domain/check (invalid domain format) -> 422')

      const contactInvalid = await request('/contact', {
        method: 'POST',
        body: {
          name: 'A',
          email: 'bukan-email',
          subject: 'Hi',
          message: 'Halo',
        },
      })
      assert.equal(contactInvalid.status, 422)
      assert.ok(contactInvalid.json.errors?.email)
      assert.ok(contactInvalid.json.errors?.name)
      recordPass('POST /api/contact validates email format & minimum field lengths -> 422')

      const contactOk = await request('/contact', {
        method: 'POST',
        body: {
          name: 'Calon Pelanggan UNS',
          email: 'calon@uns.ac.id',
          subject: 'Pertanyaan Paket Sekolah',
          message: 'Apakah gratis domain .sch.id sudah termasuk aktivasi?',
        },
      })
      assert.equal(contactOk.status, 201)
      recordPass('POST /api/contact stores pre-sales contact inquiry -> 201')
    }

    // 3. Authentication, Turnstile Verification & Password Hashing
    let budiCookie = null
    let sitiCookie = null
    let adminCookie = null
    let newCustomerId = null

    {
      const guestMe = await request('/auth/me')
      assert.equal(guestMe.status, 401)
      recordPass('GET /api/auth/me rejects unauthenticated Guest -> 401')

      const badCaptcha = await request('/auth/login', {
        method: 'POST',
        body: {
          email: 'budi@sman1solo.sch.id',
          password: 'Hostuner25!',
          turnstileToken: 'INVALID_TURNSTILE_TOKEN',
        },
      })
      assert.equal(badCaptcha.status, 400)
      assert.ok(badCaptcha.json.errors?.captcha)
      recordPass('POST /api/auth/login rejects invalid Turnstile token -> 400')

      const invalidLoginForm = await request('/auth/login', {
        method: 'POST',
        body: { email: 'not-an-email', password: '123' },
      })
      assert.equal(invalidLoginForm.status, 422)
      assert.ok(invalidLoginForm.json.errors?.email)
      assert.ok(invalidLoginForm.json.errors?.password)
      recordPass('POST /api/auth/login rejects malformed input -> 422')

      const wrongPass = await request('/auth/login', {
        method: 'POST',
        body: { email: 'budi@sman1solo.sch.id', password: 'WrongPassword123' },
      })
      assert.equal(wrongPass.status, 401)
      recordPass('POST /api/auth/login rejects wrong password -> 401')

      const customerAsAdmin = await request('/auth/login', {
        method: 'POST',
        body: {
          email: 'budi@sman1solo.sch.id',
          password: 'Hostuner25!',
          roleHint: 'admin',
        },
      })
      assert.equal(customerAsAdmin.status, 403)
      recordPass('POST /api/auth/login blocks customer from Admin login mode -> 403')

      const budiLogin = await request('/auth/login', {
        method: 'POST',
        body: { email: 'budi@sman1solo.sch.id', password: 'Hostuner25!' },
      })
      assert.equal(budiLogin.status, 200)
      assert.ok(budiLogin.cookie)
      assert.equal(budiLogin.json.data.email, 'budi@sman1solo.sch.id')
      assert.equal(budiLogin.json.data.role, 'customer')
      assert.equal('password' in budiLogin.json.data, false)
      budiCookie = budiLogin.cookie
      recordPass('POST /api/auth/login succeeds for Budi & issues HttpOnly JWT cookie (no password field) -> 200')

      const sitiLogin = await request('/auth/login', {
        method: 'POST',
        body: { email: 'siti@bisniskami.co.id', password: 'Hostuner25!' },
      })
      assert.equal(sitiLogin.status, 200)
      sitiCookie = sitiLogin.cookie

      const badPhoneLetters = await request('/auth/register', {
        method: 'POST',
        body: {
          name: 'Invalid Phone User',
          email: 'badphone@student.uns.ac.id',
          password: 'Hostuner25!',
          phone: 'abcdefgh',
        },
      })
      assert.equal(badPhoneLetters.status, 422)
      assert.ok(badPhoneLetters.json.errors?.phone)

      const badPhoneShortDigits = await request('/auth/register', {
        method: 'POST',
        body: {
          name: 'Short Phone User',
          email: 'shortphone@student.uns.ac.id',
          password: 'Hostuner25!',
          phone: '+62 --- 12',
        },
      })
      assert.equal(badPhoneShortDigits.status, 422)
      assert.ok(badPhoneShortDigits.json.errors?.phone)
      recordPass('POST /api/auth/register rejects non-digit letters & <8 pure digits in phone -> 422')

      const dupReg = await request('/auth/register', {
        method: 'POST',
        body: {
          name: 'Budi Duplicate',
          email: 'budi@sman1solo.sch.id',
          password: 'Hostuner25!',
          phone: '081226008891',
        },
      })
      assert.equal(dupReg.status, 409)
      recordPass('POST /api/auth/register rejects duplicate email -> 409')

      const newReg = await request('/auth/register', {
        method: 'POST',
        body: {
          name: 'Hanif Tester',
          email: 'hanif.tester@student.uns.ac.id',
          password: 'Hostuner25!',
          phone: '083172758008',
          company: 'D3 TI SV UNS',
          city: 'Surakarta',
        },
      })
      assert.equal(newReg.status, 201)
      assert.equal(newReg.cookie, null)
      assert.equal(newReg.json.data.role, 'customer')
      assert.equal(newReg.json.data.emailVerified, false)
      assert.equal(newReg.json.data.verificationRequired, true)
      assert.ok(newReg.json.data.verificationPreviewUrl)
      assert.equal('password' in newReg.json.data, false)
      newCustomerId = newReg.json.data.id

      // Verify password in SQLite is bcrypt-hashed & account awaits email verification
      const dbRow = getDb()
        .prepare(`SELECT password, email_verified, verification_token FROM users WHERE id = ?`)
        .get(newCustomerId)
      assert.ok(dbRow.password.startsWith('$2'))
      assert.equal(dbRow.email_verified, 0)
      assert.ok(dbRow.verification_token && dbRow.verification_token.length >= 32)
      recordPass('POST /api/auth/register creates unverified customer with bcrypt hash & verification token (no auto-login) -> 201')

      // UC-04 EX-02: Login MUST be rejected (403 EMAIL_NOT_VERIFIED) before email verification
      const unverifiedLogin = await request('/auth/login', {
        method: 'POST',
        body: { email: 'hanif.tester@student.uns.ac.id', password: 'Hostuner25!' },
      })
      assert.equal(unverifiedLogin.status, 403)
      assert.equal(unverifiedLogin.json.errors?.code, 'EMAIL_NOT_VERIFIED')
      recordPass('POST /api/auth/login blocks unverified account (UC-04 EX-02 / NF-02.7) -> 403')

      // Invalid token rejected -> 400
      const badTokenRes = await request('/auth/verify-email', {
        method: 'POST',
        body: { token: 'invalid-token-00000000000000000000' },
      })
      assert.equal(badTokenRes.status, 400)
      recordPass('POST /api/auth/verify-email rejects invalid token -> 400')

      // Resend verification rotates token cleanly -> 200
      const resendRes = await request('/auth/resend-verification', {
        method: 'POST',
        body: { email: 'hanif.tester@student.uns.ac.id' },
      })
      assert.equal(resendRes.status, 200)
      const rotatedPreviewUrl = resendRes.json.data.verificationPreviewUrl
      const rotatedToken = new URL(rotatedPreviewUrl).searchParams.get('token')
      assert.ok(rotatedToken && rotatedToken !== dbRow.verification_token)
      recordPass('POST /api/auth/resend-verification rotates verification token -> 200')

      // Verify email with valid token activates account -> 200
      const verifyOk = await request('/auth/verify-email', {
        method: 'POST',
        body: { token: rotatedToken },
      })
      assert.equal(verifyOk.status, 200)
      assert.equal(verifyOk.json.data.emailVerified, true)
      assert.ok(verifyOk.json.data.emailVerifiedAt)

      // Replay of used token must fail -> 400
      const replayVerify = await request('/auth/verify-email', {
        method: 'POST',
        body: { token: rotatedToken },
      })
      assert.equal(replayVerify.status, 400)
      recordPass('POST /api/auth/verify-email activates account & prevents token replay -> 200 / 400')

      // Login now succeeds after email verification -> 200
      const verifiedLogin = await request('/auth/login', {
        method: 'POST',
        body: { email: 'hanif.tester@student.uns.ac.id', password: 'Hostuner25!' },
      })
      assert.equal(verifiedLogin.status, 200)
      assert.ok(verifiedLogin.cookie)
      recordPass('POST /api/auth/login succeeds after email verification -> 200')
    }

    // 4. Seed Invoice #INV-2026-0892 & Strict Ownership Isolation
    {
      const guestInv = await request('/invoices/INV-2026-0892')
      assert.equal(guestInv.status, 401)
      recordPass('GET /api/invoices/INV-2026-0892 rejects Guest -> 401')

      const sitiInv = await request('/invoices/INV-2026-0892', { cookie: sitiCookie })
      assert.equal(sitiInv.status, 403)
      recordPass('GET /api/invoices/INV-2026-0892 rejects other customer (Siti viewing Budi invoice) -> 403')

      const missingInv = await request('/invoices/INV-2026-9999', { cookie: budiCookie })
      assert.equal(missingInv.status, 404)
      recordPass('GET /api/invoices/:invoiceNumber returns 404 for unknown invoice -> 404')

      const budiInv = await request('/invoices/INV-2026-0892', { cookie: budiCookie })
      assert.equal(budiInv.status, 200)
      assert.equal(budiInv.json.data.invoiceNumber, 'INV-2026-0892')
      assert.equal(budiInv.json.data.paymentMethodId, 'qris-statis')
      assert.equal(budiInv.json.data.breakdown.subtotalIdr, 360000)
      assert.equal(budiInv.json.data.breakdown.taxRatePercent, 11)
      assert.equal(budiInv.json.data.breakdown.taxAmountIdr, 39600)
      assert.equal(budiInv.json.data.breakdown.uniqueVerificationCodeIdr, 128)
      assert.equal(budiInv.json.data.breakdown.totalDueIdr, 399728)
      recordPass('GET /api/invoices/INV-2026-0892 returns exact Rp 399.728 breakdown to owner (Budi) -> 200')
    }

    // 5. Order Creation (Server-side Price Calculation, PPN 11% + Rp 128, Domain-Only Nullable product_id)
    {
      const bankTransferOrder = await request('/orders', {
        method: 'POST',
        cookie: budiCookie,
        body: {
          paymentMethodId: 'bca-va',
          items: [
            {
              type: 'hosting_domain',
              productId: 1,
              domainName: 'sekolahku.com',
              billingCycle: 'annually',
            },
          ],
        },
      })
      assert.equal(bankTransferOrder.status, 422)
      recordPass('POST /api/orders strictly rejects non-QRIS payment method (e.g. BCA) -> 422')

      // (a) Hosting + Annual Free Domain (with client attempting price tampering subtotalIdr: 100)
      const orderHostingFreeDom = await request('/orders', {
        method: 'POST',
        cookie: budiCookie,
        body: {
          paymentMethodId: 'qris-statis',
          includePpn11: true,
          items: [
            {
              id: 'cart-1',
              type: 'hosting_domain',
              productId: 7, // Hosting Pro (Rp 306.000/yr, isFreeDomain: true)
              domainName: 'akademiksolo.com',
              domainAction: 'register',
              billingCycle: 'annually',
              unitPriceIdr: 100, // tampered by client!
              subtotalIdr: 100, // tampered by client!
            },
          ],
        },
      })
      assert.equal(orderHostingFreeDom.status, 201)
      assert.equal(orderHostingFreeDom.json.data.breakdown.subtotalIdr, 306000)
      assert.equal(orderHostingFreeDom.json.data.breakdown.annualDiscountSavedIdr, 54000)
      assert.equal(orderHostingFreeDom.json.data.breakdown.domainPriceIdr, 0)
      assert.equal(orderHostingFreeDom.json.data.breakdown.taxRatePercent, 11)
      assert.equal(orderHostingFreeDom.json.data.breakdown.taxAmountIdr, 33660)
      assert.equal(orderHostingFreeDom.json.data.breakdown.uniqueVerificationCodeIdr, 128)
      assert.equal(orderHostingFreeDom.json.data.breakdown.totalDueIdr, 339788)
      recordPass('POST /api/orders recalculates server-side price (ignores tampered client price) + Free Domain -> 201')

      // (b) Domain-Only Order (`productId: null`)
      const orderDomainOnly = await request('/orders', {
        method: 'POST',
        cookie: sitiCookie,
        body: {
          paymentMethodId: 'qris-statis',
          includePpn11: true,
          items: [
            {
              id: 'cart-dom-1',
              type: 'domain_only',
              domainName: 'tokositi.co.id', // .co.id = Rp 275.000
              domainAction: 'register',
              billingCycle: 'annually',
              unitPriceIdr: 275000,
              subtotalIdr: 275000,
            },
          ],
        },
      })
      assert.equal(orderDomainOnly.status, 201)
      // Rp 275.000 + PPN 11% (Rp 30.250) + Kode Unik Rp 128 = Rp 305.378
      assert.equal(orderDomainOnly.json.data.breakdown.subtotalIdr, 275000)
      assert.equal(orderDomainOnly.json.data.breakdown.taxAmountIdr, 30250)
      assert.equal(orderDomainOnly.json.data.breakdown.uniqueVerificationCodeIdr, 128)
      assert.equal(orderDomainOnly.json.data.breakdown.totalDueIdr, 305378)
      recordPass('POST /api/orders succeeds for Domain-Only order (order_items.product_id = NULL) -> 201')

      const registerItem = { type: 'domain_only', domainName: 'checkout-concurrent.com', domainAction: 'register' }
      const makeOrder = (cookie, items) => request('/orders', { method: 'POST', cookie, body: { items } })
      const before = getDb().prepare('SELECT COUNT(*) AS count FROM invoices').get().count
      const externallyRegistered = await makeOrder(budiCookie, [{ ...registerItem, domainName: 'youtube.com' }])
      assert.equal(externallyRegistered.status, 409)
      const registryDown = await makeOrder(budiCookie, [{ ...registerItem, domainName: 'registry-down.com' }])
      assert.equal(registryDown.status, 503)
      const availableBeforeCheckout = await request('/domain/check?domain=recently-registered.com')
      assert.equal(availableBeforeCheckout.json.data.available, true)
      registeredDomains.add('recently-registered.com')
      const changedSinceSearch = await makeOrder(budiCookie, [{ ...registerItem, domainName: 'recently-registered.com' }])
      assert.equal(changedSinceSearch.status, 409)
      assert.equal(getDb().prepare('SELECT COUNT(*) AS count FROM invoices').get().count, before)
      recordPass('POST /api/orders refreshes registry checks before creating invoices')
      const unavailable = await makeOrder(budiCookie, [{ ...registerItem, domainName: 'hostuner.com' }])
      assert.equal(unavailable.status, 409)
      const duplicates = await makeOrder(budiCookie, [
        { ...registerItem, domainName: 'same-cart.com' }, { ...registerItem, domainName: 'SAME-CART.com' },
      ])
      assert.equal(duplicates.status, 409)
      const cartRollback = await request('/domain/check?domain=same-cart.com')
      assert.equal(cartRollback.json.data.available, true)
      const races = await Promise.all([makeOrder(budiCookie, [registerItem]), makeOrder(sitiCookie, [registerItem])])
      assert.deepEqual(races.map((result) => result.status).sort(), [201, 409])
      const availability = await request('/domain/check?domain=checkout-concurrent.com')
      assert.equal(availability.json.data.available, false)
      const transfer = await makeOrder(budiCookie, [{ ...registerItem, type: 'domain_transfer', domainAction: 'transfer' }])
      assert.equal(transfer.status, 201)
      const existing = await makeOrder(sitiCookie, [{
        type: 'hosting_domain', productId: 7, domainName: 'existing-domain.com', domainAction: 'existing',
      }])
      assert.equal(existing.status, 201)
      const stillAvailable = await request('/domain/check?domain=existing-domain.com')
      assert.equal(stillAvailable.json.data.available, true)
      recordPass('RF-05: availability, duplicate registrations, simultaneous checkout, and transfer/existing semantics')
    }

    // 6. Support Tickets (`requireAuth` on GET /api/tickets/me and POST /api/tickets, JSON & FormData)
    {
      const guestTickets = await request('/tickets/me')
      assert.equal(guestTickets.status, 401)
      const guestPostTicket = await request('/tickets', {
        method: 'POST',
        body: {
          department: 'Konfirmasi Pembayaran',
          subject: 'Tes Guest',
          message: 'Pesan dari guest tanpa login',
        },
      })
      assert.equal(guestPostTicket.status, 401)
      recordPass('GET /api/tickets/me & POST /api/tickets reject Guest (requireAuth) -> 401')

      // Payment Confirmation ticket WITHOUT attachment MUST be rejected -> 422
      const payNoFile = await request('/tickets', {
        method: 'POST',
        cookie: budiCookie,
        body: {
          department: 'Konfirmasi Pembayaran',
          subject: 'Konfirmasi tanpa bukti transfer',
          message: 'Saya sudah bayar tapi lupa melampirkan bukti.',
          invoiceNumber: 'INV-2026-0892',
        },
      })
      assert.equal(payNoFile.status, 422)
      assert.ok(payNoFile.json.errors?.attachment)

      // Technical Support ticket WITHOUT attachment remains optional -> 201 (UC-16 AP-01)
      const supportNoFile = await request('/tickets', {
        method: 'POST',
        cookie: budiCookie,
        body: {
          department: 'Support',
          subject: 'Bantuan setting DNS domain sekolah',
          message: 'Mohon panduan mengatur A record untuk subdomain cbt.',
        },
      })
      assert.equal(supportNoFile.status, 201)
      assert.equal(supportNoFile.json.data.hasAttachment, false)
      recordPass('POST /api/tickets enforces mandatory attachment on Konfirmasi Pembayaran (422) & optional on Support (201)')

      const formData = new FormData()
      formData.append('department', 'Konfirmasi Pembayaran')
      formData.append('subject', 'Bukti Scan QRIS INV-2026-0892 (FormData)')
      formData.append('message', 'Sudah transfer Rp 399.728 via QRIS Statis Hostuner.')
      formData.append('invoiceNumber', 'INV-2026-0892')
      const fakePngBlob = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' })
      formData.append('attachment', fakePngBlob, 'bukti-qris.png')

      const budiCreateTicket = await request('/tickets', {
        method: 'POST',
        cookie: budiCookie,
        body: formData,
      })
      assert.equal(budiCreateTicket.status, 201)
      assert.equal(budiCreateTicket.json.data.userEmail, 'budi@sman1solo.sch.id')
      assert.equal(budiCreateTicket.json.data.hasAttachment, true)
      assert.ok(budiCreateTicket.json.data.attachmentUrl)
      const linked = await request('/invoices/INV-2026-0892', { cookie: budiCookie })
      assert.equal(linked.json.data.paymentStatus, 'unpaid')
      const otherCustomerProof = await request('/tickets', { method: 'POST', cookie: sitiCookie, body: formData })
      assert.equal(otherCustomerProof.status, 422)
      recordPass('POST /api/tickets (multipart/form-data file upload) creates ticket for authenticated customer -> 201')

      // Authenticated Ticket Attachment Isolation (BE-04 / NF-02.8)
      const ticketNumericId = budiCreateTicket.json.data.numericId
      const guestAttach = await request(`/tickets/${ticketNumericId}/attachment`, { raw: true })
      assert.equal(guestAttach.status, 401)
      const sitiAttach = await request(`/tickets/${ticketNumericId}/attachment`, {
        cookie: sitiCookie,
        raw: true,
      })
      assert.equal(sitiAttach.status, 403)
      const budiAttach = await request(`/tickets/${ticketNumericId}/attachment`, {
        cookie: budiCookie,
        raw: true,
      })
      assert.equal(budiAttach.status, 200)
      assert.equal(budiAttach.headers.get('content-type'), 'image/png')
      assert.equal(budiAttach.buffer[0], 0x89)
      recordPass('GET /api/tickets/:id/attachment enforces 401 Guest, 403 Other User, 200 Owner (image/png)')
    }

    // 7. Admin Portal Guard, CRUD Product, CRUD User, Self-Delete Guard & UC-08 Atomic Confirm Paid
    {
      const customerAdminTry = await request('/admin/users', { cookie: budiCookie })
      assert.equal(customerAdminTry.status, 403)
      recordPass('GET /api/admin/users rejects Customer role -> 403')

      const adminLogin = await request('/auth/login', {
        method: 'POST',
        body: {
          email: 'admin@hostuner.com',
          password: 'Hostuner25!',
          roleHint: 'admin',
        },
      })
      assert.equal(adminLogin.status, 200)
      adminCookie = adminLogin.cookie
      recordPass('POST /api/auth/login succeeds for Super Administrator (admin@hostuner.com) -> 200')

      assert.equal((await request('/admin/contact-messages')).status, 401)
      assert.equal((await request('/admin/contact-messages', { cookie: budiCookie })).status, 403)
      const contactInbox = await request('/admin/contact-messages', { cookie: adminCookie })
      assert.equal(contactInbox.status, 200)
      const contactMessage = contactInbox.json.data.find((message) => message.subject === 'Pertanyaan Paket Sekolah')
      assert.ok(contactMessage)
      assert.equal(contactMessage.name, 'Calon Pelanggan UNS')
      assert.equal(contactMessage.email, 'calon@uns.ac.id')
      assert.equal(contactMessage.message, 'Apakah gratis domain .sch.id sudah termasuk aktivasi?')
      assert.match(contactMessage.createdAt, /^\d{4}-\d{2}-\d{2}/)
      recordPass('GET /api/admin/contact-messages shows saved contact submissions to admin only')

      const adminProof = await request('/tickets', {
        method: 'POST', cookie: adminCookie,
        body: { department: 'Konfirmasi Pembayaran', subject: 'Konfirmasi QRIS', message: 'Konfirmasi pembayaran pelanggan', invoiceNumber: 'INV-2026-0892' },
      })
      assert.equal(adminProof.status, 403)
      const visibleTickets = await request('/tickets/me', { cookie: adminCookie })
      const customerTicket = visibleTickets.json.data.find((ticket) => ticket.hasAttachment)
      const statusPath = `/tickets/${customerTicket.numericId}/status`
      const changeStatus = (cookie, status) => request(statusPath, { method: 'PATCH', cookie, body: { status } })
      assert.equal((await changeStatus(budiCookie, 'Closed')).status, 403)
      assert.equal((await changeStatus(adminCookie, 'Customer-Reply')).status, 422)
      assert.equal((await changeStatus(adminCookie, 'Answered')).json.data.status, 'Answered')
      assert.equal((await changeStatus(adminCookie, 'Closed')).json.data.status, 'Closed')
      assert.equal((await changeStatus(adminCookie, 'Answered')).status, 409)
      const refreshedTickets = await request('/tickets/me', { cookie: budiCookie })
      assert.equal(refreshedTickets.json.data.find((ticket) => ticket.id === customerTicket.id).status, 'Closed')
      recordPass('RF-12/20: customer submits proof, admin updates ticket, and invoice remains independent')

      // Admin CRUD Product
      const createProd = await request('/admin/products', {
        method: 'POST',
        cookie: adminCookie,
        body: {
          categorySlug: 'cloud-hosting-plesk',
          name: 'Plesk Cloud Starter',
          priceMonthly: 45000,
          priceAnnual: 459000,
          displayCycle: 'monthly',
          diskSpace: '2 GB NVMe',
          bandwidth: 'Unmetered',
          specs: ['2 GB NVMe Space', 'Plesk Onyx Panel', 'Free SSL'],
          isFreeDomain: false,
          isFeatured: true,
        },
      })
      assert.equal(createProd.status, 201)
      const createdProdId = createProd.json.data.id

      const updateProd = await request(`/admin/products/${createdProdId}`, {
        method: 'PUT',
        cookie: adminCookie,
        body: {
          categorySlug: 'cloud-hosting-plesk',
          name: 'Plesk Cloud Starter V2',
          priceMonthly: 50000,
          priceAnnual: 510000,
          displayCycle: 'monthly',
          diskSpace: '4 GB NVMe',
          bandwidth: 'Unmetered',
          specs: ['4 GB NVMe Space', 'Plesk Onyx Panel'],
          isFreeDomain: true,
          isFeatured: true,
        },
      })
      assert.equal(updateProd.status, 200)
      assert.equal(updateProd.json.data.name, 'Plesk Cloud Starter V2')
      assert.equal(updateProd.json.data.priceAnnual, 510000)

      const delUsedProd = await request('/admin/products/7', {
        method: 'DELETE',
        cookie: adminCookie,
      })
      assert.equal(delUsedProd.status, 409)
      recordPass('DELETE /api/admin/products/:id protects product referenced by order_items -> 409')

      const delNewProd = await request(`/admin/products/${createdProdId}`, {
        method: 'DELETE',
        cookie: adminCookie,
      })
      assert.equal(delNewProd.status, 200)
      recordPass('POST / PUT / DELETE /api/admin/products CRUD lifecycle -> 201 / 200')

      // Admin Self-Delete Protection
      const selfDel = await request('/admin/users/99', {
        method: 'DELETE',
        cookie: adminCookie,
      })
      assert.equal(selfDel.status, 400)
      recordPass('DELETE /api/admin/users/99 blocks Admin self-deletion -> 400')

      // Admin Suspend User & Verify Suspended Login Block
      const suspendUser = await request(`/admin/users/${newCustomerId}`, {
        method: 'PUT',
        cookie: adminCookie,
        body: {
          name: 'Hanif Tester',
          email: 'hanif.tester@student.uns.ac.id',
          phone: '083172758008',
          role: 'customer',
          status: 'SUSPENDED',
        },
      })
      assert.equal(suspendUser.status, 200)
      assert.equal(suspendUser.json.data.status, 'SUSPENDED')

      const suspendedLogin = await request('/auth/login', {
        method: 'POST',
        body: {
          email: 'hanif.tester@student.uns.ac.id',
          password: 'Hostuner25!',
        },
      })
      assert.equal(suspendedLogin.status, 403)
      recordPass('Suspended user account is blocked from logging in -> 403')

      const delTestUser = await request(`/admin/users/${newCustomerId}`, {
        method: 'DELETE',
        cookie: adminCookie,
      })
      assert.equal(delTestUser.status, 200)
      recordPass('PUT / DELETE /api/admin/users CRUD lifecycle -> 200')

      const adminCreatedUser = await request('/admin/users', {
        method: 'POST', cookie: adminCookie,
        body: { name: 'Admin CRUD QA', email: 'admin-create-qa@hostuner.test', phone: '081299988877', role: 'customer', status: 'ACTIVE' },
      })
      assert.equal(adminCreatedUser.status, 201)
      const adminUserId = adminCreatedUser.json.data.id
      const adminUserList = await request('/admin/users', { cookie: adminCookie })
      assert.ok(adminUserList.json.data.some((user) => user.id === adminUserId))
      assert.equal((await request(`/admin/users/${adminUserId}`, { method: 'DELETE', cookie: adminCookie })).status, 200)
      recordPass('RF-25.1: admin creates, lists, and deletes a disposable customer account')

      // UC-08 Confirm Invoice Paid (Atomic Transaction: invoice -> paid, paidAt filled, order -> active)
      const confirmPaid = await request('/admin/invoices/1/pay', {
        method: 'PATCH',
        cookie: adminCookie,
      })
      assert.equal(confirmPaid.status, 200)
      assert.equal(confirmPaid.json.data.paymentStatus, 'paid')
      assert.ok(confirmPaid.json.data.paidAt)

      const budiOrdersAfterPay = await request('/orders/me', { cookie: budiCookie })
      assert.equal(budiOrdersAfterPay.status, 200)
      const seedOrder101 = budiOrdersAfterPay.json.data.find((o) => o.id === 101)
      assert.ok(seedOrder101)
      assert.equal(seedOrder101.orderStatus, 'active')
      assert.ok(seedOrder101.activatedAt && /^\d{4}-\d{2}-\d{2}$/.test(seedOrder101.activatedAt))
      assert.ok(seedOrder101.expiresAt && /^\d{4}-\d{2}-\d{2}$/.test(seedOrder101.expiresAt))
      recordPass('PATCH /api/admin/invoices/1/pay (UC-08) atomically updates invoice->paid & order->active with activatedAt/expiresAt -> 200')

      // RF-17.4 Anti Double-Verification Guard -> 409 Conflict
      const doublePayAttempt = await request('/admin/invoices/1/pay', {
        method: 'PATCH',
        cookie: adminCookie,
      })
      assert.equal(doublePayAttempt.status, 409)
      recordPass('PATCH /api/admin/invoices/1/pay rejects double-verification on already PAID invoice (RF-17.4) -> 409')

      // RF-19.2 Invoice Date Range Filtering & Sorting
      const filteredInv = await request('/admin/invoices?from=2020-01-01&to=2035-12-31&sort=amount_desc', {
        cookie: adminCookie,
      })
      assert.equal(filteredInv.status, 200)
      assert.ok(filteredInv.json.data.length >= 2)
      assert.ok(
        filteredInv.json.data[0].breakdown.totalDueIdr >= filteredInv.json.data[1].breakdown.totalDueIdr
      )
      const emptyDateInv = await request('/admin/invoices?from=2099-01-01&to=2099-12-31', {
        cookie: adminCookie,
      })
      assert.equal(emptyDateInv.status, 200)
      assert.equal(emptyDateInv.json.data.length, 0)
      recordPass('GET /api/admin/invoices supports ?from=&to=&sort=amount_desc date filtering & sorting (RF-19.2) -> 200')

      // Admin can also inspect Customer ticket payment attachment (RF-17 / NF-02.8)
      const budiTicketsForAdmin = await request('/tickets/me', { cookie: adminCookie })
      const ticketWithFile = budiTicketsForAdmin.json.data.find((t) => t.hasAttachment)
      assert.ok(ticketWithFile)
      const adminAttach = await request(`/tickets/${ticketWithFile.numericId}/attachment`, {
        cookie: adminCookie,
        raw: true,
      })
      assert.equal(adminAttach.status, 200)
      assert.equal(adminAttach.headers.get('content-type'), 'image/png')
      recordPass('GET /api/tickets/:id/attachment allows Admin to inspect customer payment proof -> 200')

      // 36. Full E2E Smoke Flow (Wrong password -> Register -> Logout -> Incognito Re-login -> Checkout -> 403 Other User -> Admin Confirm PAID -> Remote Invoice PAID & Order Active)
      const smokeWrongLogin = await request('/auth/login', {
        method: 'POST',
        body: {
          email: 'budi@sman1solo.sch.id',
          password: 'SalahPassword999!',
          turnstileToken: 'turnstile-local-verified',
        },
      })
      assert.equal(smokeWrongLogin.status, 401)
      assert.equal(smokeWrongLogin.cookie, null)

      const smokeRegister = await request('/auth/register', {
        method: 'POST',
        body: {
          name: 'Raka Pratama',
          email: 'raka.smoke@hostuner.test',
          phone: '081277788899',
          password: 'Hostuner25!',
          company: 'SMK Negeri 5 Surakarta',
          address: 'Jl. Adi Sucipto No. 42',
          city: 'Surakarta',
          postcode: '57143',
          country: 'Indonesia',
          turnstileToken: 'turnstile-local-verified',
        },
      })
      assert.equal(smokeRegister.status, 201)
      assert.equal(smokeRegister.cookie, null)
      assert.equal(smokeRegister.json.data.verificationRequired, true)
      const rakaToken = new URL(smokeRegister.json.data.verificationPreviewUrl).searchParams.get('token')
      assert.ok(rakaToken)

      // Unverified login blocked -> 403
      const rakaBlockedLogin = await request('/auth/login', {
        method: 'POST',
        body: {
          email: 'raka.smoke@hostuner.test',
          password: 'Hostuner25!',
          turnstileToken: 'turnstile-local-verified',
        },
      })
      assert.equal(rakaBlockedLogin.status, 403)
      assert.equal(rakaBlockedLogin.json.errors?.code, 'EMAIL_NOT_VERIFIED')

      // Verify email via GET /api/auth/verify-email?token=... -> 200
      const rakaVerify = await request(`/auth/verify-email?token=${encodeURIComponent(rakaToken)}`)
      assert.equal(rakaVerify.status, 200)
      assert.equal(rakaVerify.json.data.emailVerified, true)

      // Now login succeeds & issues HttpOnly cookie
      const rakaRelogin = await request('/auth/login', {
        method: 'POST',
        body: {
          email: 'raka.smoke@hostuner.test',
          password: 'Hostuner25!',
          turnstileToken: 'turnstile-local-verified',
        },
      })
      assert.equal(rakaRelogin.status, 200)
      const rakaCookie = rakaRelogin.cookie
      assert.ok(rakaCookie && rakaCookie.includes('hostuner_token='))

      // Verify /api/auth/me returns full profile for bootstrapFromBackend merge into prev.users
      const rakaMe = await request('/auth/me', { cookie: rakaCookie })
      assert.equal(rakaMe.status, 200)
      assert.equal(rakaMe.json.data.email, 'raka.smoke@hostuner.test')
      assert.equal(rakaMe.json.data.emailVerified, true)

      // Checkout Hosting + Domain order -> QRIS invoice
      const rakaCheckout = await request('/orders', {
        method: 'POST',
        cookie: rakaCookie,
        body: {
          paymentMethodId: 'qris-statis',
          includePpn11: true,
          items: [
            {
              id: 'cart-smoke-1',
              type: 'hosting_domain',
              productId: 1,
              domainName: 'smkn5solo-smoke.sch.id',
              domainAction: 'register',
              billingCycle: 'annually',
            },
          ],
        },
      })
      assert.equal(rakaCheckout.status, 201)
      const rakaInvoiceNum = rakaCheckout.json.data.invoiceNumber
      const rakaInvoiceId = rakaCheckout.json.data.id

      // Other user (Budi) opening Raka's invoice gets 403
      const budiForbiddenOnRaka = await request(`/invoices/${encodeURIComponent(rakaInvoiceNum)}`, {
        cookie: budiCookie,
      })
      assert.equal(budiForbiddenOnRaka.status, 403)

      // Admin confirms PAID (UC-08) -> Remote GET /api/invoices/:invoiceNumber returns paymentStatus: 'paid' & order is 'active'
      const adminPayRaka = await request(`/admin/invoices/${rakaInvoiceId}/pay`, {
        method: 'PATCH',
        cookie: adminCookie,
      })
      assert.equal(adminPayRaka.status, 200)

      const rakaRemoteInvoiceAfterPay = await request(`/invoices/${encodeURIComponent(rakaInvoiceNum)}`, {
        cookie: rakaCookie,
      })
      assert.equal(rakaRemoteInvoiceAfterPay.status, 200)
      assert.equal(rakaRemoteInvoiceAfterPay.json.data.paymentStatus, 'paid')

      const rakaOrdersAfterPay = await request('/orders/me', { cookie: rakaCookie })
      assert.equal(rakaOrdersAfterPay.status, 200)
      assert.equal(rakaOrdersAfterPay.json.data[0].orderStatus, 'active')
      recordPass('Full E2E Smoke Flow (401 rollback -> Register -> Incognito Re-login -> Checkout QRIS -> 403 Ownership -> Admin UC-08 PAID -> Remote Invoice PAID & Order Active)')
    }

    // 8. Security Hardening (X-Powered-By, Security Headers, XSS Escape, CSRF Origin Guard, Rate Limiter)
    {
      const secRes = await request('/health', { origin: 'https://hostuner.yoshiworks.web.id' })
      assert.equal(secRes.status, 200)
      assert.equal(secRes.headers.get('x-powered-by'), null)
      assert.equal(secRes.headers.get('x-content-type-options'), 'nosniff')
      assert.equal(secRes.headers.get('x-frame-options'), 'DENY')
      assert.ok(secRes.headers.get('content-security-policy'))
      assert.equal(secRes.headers.get('access-control-allow-origin'), 'https://hostuner.yoshiworks.web.id')
      recordPass('Security Headers: X-Powered-By removed, nosniff/DENY/CSP set, hostuner.yoshiworks.web.id CORS allowed')

      // XSS escapeHtml check (NF-02.4)
      const escaped = escapeHtml(`<script>alert("xss")</script> & 'test'`)
      assert.equal(escaped, '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;test&#39;')
      recordPass('XSS Sanitization: emailService.escapeHtml encodes dangerous HTML characters (NF-02.4)')

      // CSRF Origin/Referer Guard on state-changing routes (NF-02.6)
      const csrfBadOrigin = await request('/contact', {
        method: 'POST',
        origin: 'https://evil-csrf-site.example.com',
        body: { name: 'Attacker', email: 'a@b.com', subject: 'CSRF', message: 'Forged POST' },
      })
      assert.equal(csrfBadOrigin.status, 403)

      const csrfBadReferer = await request('/contact', {
        method: 'POST',
        referer: 'https://evil-csrf-site.example.com/phish.html',
        body: { name: 'Attacker', email: 'a@b.com', subject: 'CSRF', message: 'Forged Referer' },
      })
      assert.equal(csrfBadReferer.status, 403)
      recordPass('CSRF Guard (NF-02.6): Rejects untrusted Origin & Referer on state-changing POST -> 403')

      // Sliding-window Rate Limiter unit verification
      const limiter = createRateLimiter({ windowMs: 10_000, maxRequests: 2, keyPrefix: 'unit' })
      let nextCalls = 0
      let blockedStatus = null
      let retryHeader = null
      const mockReq = { ip: '127.0.0.99' }
      const mockRes = {
        setHeader(k, v) {
          if (k === 'Retry-After') retryHeader = v
        },
        status(code) {
          blockedStatus = code
          return { json: () => {} }
        },
      }
      limiter(mockReq, mockRes, () => { nextCalls += 1 })
      limiter(mockReq, mockRes, () => { nextCalls += 1 })
      limiter(mockReq, mockRes, () => { nextCalls += 1 })
      assert.equal(nextCalls, 2)
      assert.equal(blockedStatus, 429)
      assert.ok(retryHeader)
      recordPass('Rate Limiter: Sliding-window middleware returns HTTP 429 + Retry-After upon exceeding quota')
    }

    // 9. Customer Profile Update & Password Change (BE-03 / RF-04.1)
    {
      const guestPutMe = await request('/auth/me', {
        method: 'PUT',
        body: { name: 'Anonymous' },
      })
      assert.equal(guestPutMe.status, 401)

      const updateProfile = await request('/auth/me', {
        method: 'PUT',
        cookie: budiCookie,
        body: {
          name: 'Budi Santoso, S.Pd.',
          phone: '081226008899',
          company: 'SMA Negeri 1 Surakarta (Updated)',
          city: 'Surakarta',
        },
      })
      assert.equal(updateProfile.status, 200)
      assert.equal(updateProfile.json.data.name, 'Budi Santoso, S.Pd.')
      assert.equal(updateProfile.json.data.phone, '081226008899')

      const wrongCurPw = await request('/auth/me', {
        method: 'PUT',
        cookie: budiCookie,
        body: {
          currentPassword: 'WrongOldPassword!',
          newPassword: 'NewPassword2026!',
        },
      })
      assert.equal(wrongCurPw.status, 422)

      const changePwOk = await request('/auth/me', {
        method: 'PUT',
        cookie: budiCookie,
        body: {
          currentPassword: 'Hostuner25!',
          newPassword: 'NewPassword2026!',
        },
      })
      assert.equal(changePwOk.status, 200)

      const loginWithNewPw = await request('/auth/login', {
        method: 'POST',
        body: { email: 'budi@sman1solo.sch.id', password: 'NewPassword2026!' },
      })
      assert.equal(loginWithNewPw.status, 200)
      budiCookie = loginWithNewPw.cookie
      recordPass('PUT /api/auth/me updates profile, validates currentPassword, and changes password (RF-04.1) -> 200 / 422')
    }

    // 10. Admin Full Content CRUD — Announcements & Knowledgebase (RF-25.3, RF-25.4)
    {
      const createAnn = await request('/admin/announcements', {
        method: 'POST',
        cookie: adminCookie,
        body: {
          title: 'Pemeliharaan Node IIX Solo',
          body: 'Jadwal pemeliharaan rutin node IIX Surakarta pukul 02.00 WIB selama 15 menit.',
          dateLabel: 'Nov 30th',
          monthGroup: 'November 2026',
        },
      })
      assert.equal(createAnn.status, 201)
      const annId = createAnn.json.data.id

      const updateAnn = await request(`/admin/announcements/${annId}`, {
        method: 'PUT',
        cookie: adminCookie,
        body: {
          title: 'Pemeliharaan Node IIX Solo (Selesai)',
          body: 'Pemeliharaan rutin node IIX Surakarta telah selesai dengan normal.',
        },
      })
      assert.equal(updateAnn.status, 200)
      assert.equal(updateAnn.json.data.title, 'Pemeliharaan Node IIX Solo (Selesai)')

      const delAnn = await request(`/admin/announcements/${annId}`, {
        method: 'DELETE',
        cookie: adminCookie,
      })
      assert.equal(delAnn.status, 200)
      recordPass('POST / PUT / DELETE /api/admin/announcements full CRUD lifecycle (RF-25.3) -> 201 / 200')

      const createKb = await request('/admin/kb', {
        method: 'POST',
        cookie: adminCookie,
        body: {
          categorySlug: 'vps',
          title: 'Konfigurasi Firewall UFW Proxmox VPS',
          content: 'Aktifkan port 22, 80, dan 443 melalui perintah ufw allow sebelum menjalankan ufw enable.',
        },
      })
      assert.equal(createKb.status, 201)
      const kbId = createKb.json.data.id

      const updateKb = await request(`/admin/kb/${kbId}`, {
        method: 'PUT',
        cookie: adminCookie,
        body: {
          categorySlug: 'vps',
          title: 'Konfigurasi Firewall UFW Proxmox VPS (Revisi)',
          content: 'Pastikan akses SSH diizinkan terlebih dahulu agar sesi VPS tidak terputus saat firewall diaktifkan.',
        },
      })
      assert.equal(updateKb.status, 200)
      assert.equal(updateKb.json.data.title, 'Konfigurasi Firewall UFW Proxmox VPS (Revisi)')

      const delKb = await request(`/admin/kb/${kbId}`, {
        method: 'DELETE',
        cookie: adminCookie,
      })
      assert.equal(delKb.status, 200)
      recordPass('POST / PUT / DELETE /api/admin/kb full CRUD lifecycle (RF-25.4) -> 201 / 200')
    }

    // 11. Full 16-Entity ERD Coverage: E-12 Downloads, E-13 Network Status, E-14 Payment Channels, E-15/E-16 Affiliates
    {
      // Verify SQLite schema contains all 16 ERD tables
      const tables = getDb()
        .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`)
        .all()
      assert.equal(tables.length, 16, `Expected 16 ERD tables, got ${tables.length}`)
      recordPass('SQLite 3NF Schema Verification: All 16 ERD tables (E-01 through E-16) exist')

      // E-12: Downloads + Real PDF Binary Stream (RF-23.2)
      const dlList = await request('/downloads')
      assert.equal(dlList.status, 200)
      assert.ok(dlList.json.data.length >= 3)

      const pdfRes = await request('/downloads/dl-1/file', { raw: true })
      assert.equal(pdfRes.status, 200)
      assert.equal(pdfRes.headers.get('content-type'), 'application/pdf')
      assert.ok(pdfRes.buffer.subarray(0, 8).toString('utf-8').startsWith('%PDF-1.4'))

      const adminAddDl = await request('/admin/downloads', {
        method: 'POST',
        cookie: adminCookie,
        body: {
          fileName: 'Panduan-Backup-SQLite.pdf',
          description: 'Panduan lengkap backup harian database SQLite.',
          fileSize: '920 KB',
          categorySlug: 'manuals',
        },
      })
      assert.equal(adminAddDl.status, 201)
      const adminDelDl = await request(`/admin/downloads/${adminAddDl.json.data.id}`, {
        method: 'DELETE',
        cookie: adminCookie,
      })
      assert.equal(adminDelDl.status, 200)
      recordPass('E-12 Downloads: GET /api/downloads, real %PDF-1.4 binary stream (/file), & Admin Create/Delete -> 200/201')

      // E-13: Public Network Status (NF-03.5) + Admin Node Update
      const guestNetStatus = await request('/network-status')
      assert.equal(guestNetStatus.status, 200)
      assert.equal(guestNetStatus.json.data.length, 4)

      const adminUpdateNode = await request('/admin/network-status/srv-1', {
        method: 'PUT',
        cookie: adminCookie,
        body: { httpStatus: 'Online', uptime: '99.99%', loadNote: 'Load average 0.30 — Optimal' },
      })
      assert.equal(adminUpdateNode.status, 200)
      assert.equal(adminUpdateNode.json.data.uptime, '99.99%')
      recordPass('E-13 Network Status: Public Guest access (NF-03.5) & Admin PUT node update -> 200')

      // E-14: Payment Channels (Strictly QRIS Statis Only)
      const channels = await request('/payment-channels')
      assert.equal(channels.status, 200)
      assert.ok(channels.json.data.some((c) => c.id === 'qris-statis'))

      const rejectBankChannel = await request('/admin/payment-channels', {
        method: 'POST',
        cookie: adminCookie,
        body: {
          name: 'Transfer Bank BCA',
          accountNumber: '1234567890',
          accountHolder: 'PT Hostuner',
        },
      })
      assert.equal(rejectBankChannel.status, 422)

      const addQrisChannel = await request('/admin/payment-channels', {
        method: 'POST',
        cookie: adminCookie,
        body: {
          name: 'QRIS Statis Cadangan — Hostuner Cabang Solo',
          accountNumber: 'ID1026000099999',
          accountHolder: 'PT Hostuner Webhosting Indonesia',
          verificationType: 'QRIS Statis + Kode Unik Rp 128',
        },
      })
      assert.equal(addQrisChannel.status, 201)
      const qrisChanId = addQrisChannel.json.data.id

      const editQrisChannel = await request(`/admin/payment-channels/${qrisChanId}`, {
        method: 'PUT',
        cookie: adminCookie,
        body: {
          name: 'QRIS Statis Cadangan — Solo Updated',
          accountNumber: 'ID1026000099999',
          accountHolder: 'PT Hostuner Webhosting Indonesia',
        },
      })
      assert.equal(editQrisChannel.status, 200)
      assert.equal(editQrisChannel.json.data.name, 'QRIS Statis Cadangan — Solo Updated')

      const delPrimaryChannel = await request('/admin/payment-channels/qris-statis', {
        method: 'DELETE',
        cookie: adminCookie,
      })
      assert.equal(delPrimaryChannel.status, 400)

      const delSecondaryChannel = await request(`/admin/payment-channels/${qrisChanId}`, {
        method: 'DELETE',
        cookie: adminCookie,
      })
      assert.equal(delSecondaryChannel.status, 200)
      recordPass('E-14 Payment Channels: QRIS-only policy (422 bank), primary delete guard (400), & CRUD -> 200/201')

      // E-15 & E-16: Affiliates (Auth-gated + Withdrawal Persistence + Duplicate 409)
      const guestAff = await request('/affiliates')
      assert.equal(guestAff.status, 401)

      const budiAff = await request('/affiliates', { cookie: budiCookie })
      assert.equal(budiAff.status, 200)
      assert.equal(budiAff.json.data.referralCode, 'HOSTUNER-AFF-108')
      assert.ok(budiAff.json.data.availableBalanceIdr > 0)
      assert.ok(budiAff.json.data.commissions.length >= 2)

      const withdrawOk = await request('/affiliates/withdraw', {
        method: 'POST',
        cookie: budiCookie,
      })
      assert.equal(withdrawOk.status, 200)
      assert.equal(withdrawOk.json.data.withdrawalStatus, 'requested')

      const withdrawDup = await request('/affiliates/withdraw', {
        method: 'POST',
        cookie: budiCookie,
      })
      assert.equal(withdrawDup.status, 409)
      recordPass('E-15/E-16 Affiliates: Auth guard (401), live DB referral/commissions, & withdraw persistence (200 / 409 dup)')
    }

    // 12. P0 + P1 Audit Remediation Regression Tests (H-01, H-03, H-04, H-07, M-01, M-02, M-07, M-08, M-09, M-12, M-13, L-03)
    {
      // M-13: /api/health must NOT expose allowedOrigins
      const healthSafe = await request('/health')
      assert.equal(healthSafe.status, 200)
      assert.equal('allowedOrigins' in healthSafe.json.data, false)
      recordPass('P1 M-13: GET /api/health does not expose allowedOrigins whitelist -> 200')

      // M-09: resend-verification returns uniform generic 200 for unknown & already-verified emails
      const resendUnknown = await request('/auth/resend-verification', {
        method: 'POST',
        body: { email: 'does-not-exist-999@example.com' },
      })
      const resendVerified = await request('/auth/resend-verification', {
        method: 'POST',
        body: { email: 'budi@sman1solo.sch.id' },
      })
      assert.equal(resendUnknown.status, 200)
      assert.equal(resendVerified.status, 200)
      assert.equal(resendUnknown.json.message, resendVerified.json.message)
      assert.equal(resendUnknown.json.data.verificationPreviewUrl, null)
      assert.equal(resendVerified.json.data.verificationPreviewUrl, null)
      recordPass('P1 M-09: POST /api/auth/resend-verification prevents user email enumeration -> uniform 200')

      // M-08: Admin cannot self-demote or self-suspend
      const selfDemote = await request('/admin/users/99', {
        method: 'PUT',
        cookie: adminCookie,
        body: {
          name: 'Super Admin Hostuner',
          email: 'admin@hostuner.com',
          phone: '081122334455',
          role: 'customer',
          status: 'ACTIVE',
        },
      })
      assert.equal(selfDemote.status, 400)

      const selfSuspend = await request('/admin/users/99', {
        method: 'PUT',
        cookie: adminCookie,
        body: {
          name: 'Super Admin Hostuner',
          email: 'admin@hostuner.com',
          phone: '081122334455',
          role: 'admin',
          status: 'SUSPENDED',
        },
      })
      assert.equal(selfSuspend.status, 400)
      recordPass('P1 M-08: PUT /api/admin/users/99 blocks Admin self-demotion & self-suspension -> 400')

      // H-01 & H-07: Renaming seed product preserves slug AND runSeed({ reset: false }) does not crash or overwrite admin edit
      const renameSeedProd = await request('/admin/products/4', {
        method: 'PUT',
        cookie: adminCookie,
        body: {
          categoryId: 1,
          name: 'Hosting Giga Edisi Audit',
          slug: 'hosting-giga-edisi-audit',
          priceMonthly: 39000,
          priceAnnual: 399000,
          displayCycle: 'monthly',
          diskSpace: '500 MB',
          bandwidth: 'Unmetered',
          specs: ['500 MB Space', 'Unmetered Bandwidth', 'Unlimited Email'],
          isFreeDomain: false,
          isFeatured: false,
        },
      })
      assert.equal(renameSeedProd.status, 200)
      assert.equal(renameSeedProd.json.data.name, 'Hosting Giga Edisi Audit')
      assert.equal(renameSeedProd.json.data.slug, 'hosting-giga')

      // Simulate backend restart (`runSeed({ reset: false })`)
      getDb().prepare('UPDATE products SET price_annual = ? WHERE id = 4').run(399000)
      assert.doesNotThrow(() => runSeed({ reset: false }))
      const afterRestartProds = await request('/products')
      assert.equal(afterRestartProds.status, 200)
      const gigaAfterRestart = afterRestartProds.json.data.find((p) => p.id === 4)
      assert.ok(gigaAfterRestart)
      assert.equal(gigaAfterRestart.name, 'Hosting Giga Edisi Audit')
      assert.equal(gigaAfterRestart.priceMonthly, 39000)
      assert.equal(gigaAfterRestart.priceAnnual, 397800)
      assert.equal(gigaAfterRestart.slug, 'hosting-giga')
      const historical = await request('/invoices/INV-2026-0892', { cookie: budiCookie })
      assert.equal(historical.json.data.breakdown.totalDueIdr, 399728)
      recordPass('RF-07/RF-10: restart normalizes catalog discount and keeps historical invoice and admin edits')

      // H-04: Budi has genuine active seed orders in DB (no frontend hardcoding needed)
      const budiOrdersRes = await request('/orders/me', { cookie: budiCookie })
      assert.equal(budiOrdersRes.status, 200)
      const activeOrders = budiOrdersRes.json.data.filter((o) => o.orderStatus === 'active')
      assert.ok(activeOrders.some((o) => o.id === 99 && o.items.some((i) => i.domainName === 'sman1solo.sch.id')))
      assert.ok(activeOrders.some((o) => o.id === 100 && o.items.some((i) => i.domainName === 'vps.sman1solo.sch.id')))
      recordPass('P0 H-04: GET /api/orders/me serves Budi real active services from DB (orders #99 & #100) -> 200')

      // M-01, M-02 & L-03: Accurate annual savings, dual-line itemsSummary (hosting + domain), & WIB invoice date tag
      const gigaOrder = await request('/orders', {
        method: 'POST',
        cookie: budiCookie,
        body: {
          paymentMethodId: 'qris-statis',
          items: [
            {
              type: 'hosting_domain',
              productId: 4, // Edited above: Rp 39.000 per month, with 15% off the annual rate.
              domainName: 'giga-audit.com',
              domainAction: 'register',
              billingCycle: 'annually',
            },
          ],
        },
      })
      assert.equal(gigaOrder.status, 201)
      assert.equal(gigaOrder.json.data.breakdown.annualDiscountSavedIdr, 70200)
      assert.equal(gigaOrder.json.data.breakdown.domainPriceIdr, 165000)
      assert.equal(gigaOrder.json.data.itemsSummary.length, 2)
      assert.ok(gigaOrder.json.data.itemsSummary[1].includes('giga-audit.com'))

      const wibParts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Jakarta',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(new Date())
      const wibY = wibParts.find((p) => p.type === 'year')?.value
      const wibM = wibParts.find((p) => p.type === 'month')?.value
      const wibD = wibParts.find((p) => p.type === 'day')?.value
      assert.ok(
        gigaOrder.json.data.invoiceNumber.startsWith(`INV-${wibY}${wibM}${wibD}-`),
        `Expected WIB date tag INV-${wibY}${wibM}${wibD}-, got ${gigaOrder.json.data.invoiceNumber}`
      )
      recordPass('P1 M-01/M-02/L-03: Exact annual saving, hosting+domain itemsSummary lines, & WIB invoice date tag -> 201')

      // M-07: Strict domain regex on POST /api/orders & ignore tampered productName on domain-only item
      const badDomainOrder = await request('/orders', {
        method: 'POST',
        cookie: budiCookie,
        body: {
          paymentMethodId: 'qris-statis',
          items: [{ type: 'domain_only', domainName: '<b>x</b> spasi.' }],
        },
      })
      assert.equal(badDomainOrder.status, 422)

      const tamperedDomainOrder = await request('/orders', {
        method: 'POST',
        cookie: budiCookie,
        body: {
          paymentMethodId: 'qris-statis',
          items: [
            {
              type: 'domain_only',
              domainName: 'clean-domain-audit.com',
              productName: '<script>alert(1)</script>',
            },
          ],
        },
      })
      assert.equal(tamperedDomainOrder.status, 201)
      assert.equal(tamperedDomainOrder.json.data.itemsSummary[0].includes('<script>'), false)
      assert.ok(tamperedDomainOrder.json.data.itemsSummary[0].includes('Registrasi Domain (.com)'))
      recordPass('P1 M-07: POST /api/orders rejects malformed domain (422) & ignores client-tampered productName')

      // M-12: Malformed JSON returns clean Indonesian 400 error (no raw parser leak)
      const malformedRes = await fetch(`${BASE}/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{"broken": ',
      })
      const malformedJson = await malformedRes.json()
      assert.equal(malformedRes.status, 400)
      assert.equal(malformedJson.success, false)
      assert.equal(/Unexpected|SyntaxError|JSON at position/i.test(malformedJson.message), false)
      recordPass('P1 M-12: Malformed JSON body returns sanitized Indonesian 400 without parser leak')

      // H-03: Logout permanently revokes JWT jti so replayed cookie is rejected with 401
      const freshLogin = await request('/auth/login', {
        method: 'POST',
        body: { email: 'siti@bisniskami.co.id', password: 'Hostuner25!' },
      })
      assert.equal(freshLogin.status, 200)
      const sitiReplayCookie = freshLogin.cookie
      const meBeforeLogout = await request('/auth/me', { cookie: sitiReplayCookie })
      assert.equal(meBeforeLogout.status, 200)

      const logoutRes = await request('/auth/logout', {
        method: 'POST',
        cookie: sitiReplayCookie,
      })
      assert.equal(logoutRes.status, 200)

      const meAfterLogout = await request('/auth/me', { cookie: sitiReplayCookie })
      assert.equal(meAfterLogout.status, 401)
      recordPass('P0 H-03: POST /api/auth/logout revokes JWT jti & blocks token replay -> 401')
    }

    // Cleanup any temporary proof-*.png files uploaded during the test run
    const uploadsDir = path.join(BACKEND_ROOT, 'uploads')
    if (fs.existsSync(uploadsDir)) {
      for (const file of fs.readdirSync(uploadsDir)) {
        if (file.startsWith('proof-')) {
          fs.unlinkSync(path.join(uploadsDir, file))
        }
      }
    }

    // Re-seed clean state after tests so database is left in pristine initial state
    runSeed({ reset: true })

    console.log('====================================================================')
    console.log(`  ALL ${passed} END-TO-END BACKEND TESTS PASSED (100% GREEN)`)
    console.log('====================================================================')
  } finally {
    globalThis.fetch = realFetch
    server.close()
    closeDb()
  }
}

runAllTests().catch((err) => {
  console.error('[TEST FAILURE]', err)
  process.exit(1)
})
