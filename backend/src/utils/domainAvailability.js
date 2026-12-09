export const DOMAIN_NAME_PATTERN = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/

// Authoritative registry endpoints from https://data.iana.org/rdap/dns.json.
const REGISTRY_URLS = new Map([
  ['com', 'https://rdap.verisign.com/com/v1/'],
  ['net', 'https://rdap.verisign.com/net/v1/'],
  ['id', 'https://rdap.pandi.id/rdap/'],
])
const REGISTRATION_SUFFIXES = new Set(['com', 'net', 'id', 'co.id', 'sch.id'])
const registryCache = new Map()
const pendingLookups = new Map()

const RESERVED_DOMAINS = new Set([
  'hostuner.com',
  'billing.hostuner.com',
  'google.com',
  'facebook.com',
  'uns.ac.id',
  'example.com',
])

export function isDomainAvailable(db, domainName) {
  if (RESERVED_DOMAINS.has(domainName)) return false

  const reservation = db.prepare(
    `SELECT oi.id
     FROM order_items oi
     JOIN orders o ON o.id = oi.order_id
     LEFT JOIN invoices i ON i.order_id = o.id
     WHERE LOWER(oi.domain_name) = ?
       AND COALESCE(oi.domain_action, 'register') != 'existing'
       AND (o.order_status = 'active' OR (
         o.order_status IN ('pending', 'processing') AND COALESCE(i.payment_status, 'unpaid') != 'expired'
       ))
     LIMIT 1`,
  ).get(domainName)

  return !reservation
}

export function isSupportedRegistration(domainName) {
  const [, ...suffix] = domainName.split('.')
  if (domainName === 'co.id' || domainName === 'sch.id') return false
  return REGISTRATION_SUFFIXES.has(suffix.join('.'))
}

async function requestRegistrationStatus(domainName) {
  const registry = REGISTRY_URLS.get(domainName.split('.').at(-1))
  try {
    const response = await fetch(`${registry}domain/${encodeURIComponent(domainName)}`, {
      headers: { Accept: 'application/rdap+json' },
      redirect: 'error',
      signal: AbortSignal.timeout(4000),
    })

    if (response.status !== 200) {
      void response.body?.cancel().catch(() => {})
      const mediaType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
      // Some registries return an empty RDAP response for a domain that has no record.
      return response.status === 404 && mediaType === 'application/rdap+json' ? true : null
    }

    const record = await response.json()
    if (record?.objectClassName === 'domain' &&
        String(record.ldhName).toLowerCase() === domainName) return false
    return null
  } catch {
    return null
  }
}

export async function checkRegistryAvailability(domainName, { fresh = false } = {}) {
  const cached = registryCache.get(domainName)
  if (!fresh && cached?.expiresAt > Date.now()) return cached.available

  const inFlight = pendingLookups.get(domainName)
  if (inFlight) return inFlight
  if (pendingLookups.size >= 64) return null

  const lookup = requestRegistrationStatus(domainName).then((available) => {
    registryCache.delete(domainName)
    if (available !== null) {
      if (registryCache.size >= 512) registryCache.delete(registryCache.keys().next().value)
      registryCache.set(domainName, { available, expiresAt: Date.now() + (available ? 30_000 : 300_000) })
    }
    return available
  }).finally(() => pendingLookups.delete(domainName))
  pendingLookups.set(domainName, lookup)
  return lookup
}
