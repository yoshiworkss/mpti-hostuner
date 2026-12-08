export const DOMAIN_NAME_PATTERN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/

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
