import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { createApp } from '../src/app.js'
import { closeDb } from '../src/config/db.js'
import { runSeed } from '../src/db/seed.js'

/**
 * Concurrency & Performance Load Test (SRS NF-01.1 & NF-01.3)
 * Verifies Hostuner-25 REST API handles >= 50 concurrent users stably
 * with 0% error rate and p95 response latency < 3,000 ms.
 */
const CONCURRENT_USERS = Number(process.env.LOAD_USERS || 50)
const P95_BUDGET_MS = Number(process.env.LOAD_P95_BUDGET_MS || 3000)

const ENDPOINTS = [
  '/health',
  '/categories',
  '/products',
  '/network-status',
  '/downloads',
  '/announcements',
  '/kb',
  '/domain/check?domain=hostuner-loadtest.sch.id',
]

function percentile(sortedValues, p) {
  if (!sortedValues.length) return 0
  const idx = Math.min(sortedValues.length - 1, Math.ceil((p / 100) * sortedValues.length) - 1)
  return sortedValues[Math.max(0, idx)]
}

async function runLoadTest() {
  console.log('====================================================================')
  console.log(`  HOSTUNER-25 CONCURRENCY LOAD TEST (SRS NF-01.3: ${CONCURRENT_USERS} CONCURRENT USERS)`)
  console.log('====================================================================')

  runSeed({ reset: false })
  const app = createApp()
  const server = app.listen(0)
  const { port } = server.address()
  const BASE = `http://127.0.0.1:${port}/api`

  const latenciesMs = []
  let successCount = 0
  let failureCount = 0
  const failures = []

  const suiteStart = performance.now()

  try {
    // Launch N virtual users concurrently; each user runs 4 sequential portal requests (200 total)
    const userTasks = Array.from({ length: CONCURRENT_USERS }, async (_, userIdx) => {
      for (let step = 0; step < 4; step += 1) {
        const endpoint = ENDPOINTS[(userIdx + step) % ENDPOINTS.length]
        const t0 = performance.now()
        try {
          const res = await fetch(`${BASE}${endpoint}`, {
            headers: { Origin: 'https://hostuner.yoshiworks.web.id' },
          })
          const payload = await res.json().catch(() => null)
          const elapsed = performance.now() - t0
          latenciesMs.push(elapsed)
          if (res.status === 200 && payload?.success === true) {
            successCount += 1
          } else {
            failureCount += 1
            failures.push(`user=${userIdx} ${endpoint} -> HTTP ${res.status}`)
          }
        } catch (err) {
          const elapsed = performance.now() - t0
          latenciesMs.push(elapsed)
          failureCount += 1
          failures.push(`user=${userIdx} ${endpoint} -> ${err.message}`)
        }
      }
    })

    await Promise.all(userTasks)
    const totalWallMs = performance.now() - suiteStart
    const sorted = [...latenciesMs].sort((a, b) => a - b)
    const totalReq = successCount + failureCount
    const avgMs = sorted.reduce((acc, v) => acc + v, 0) / Math.max(1, sorted.length)
    const p50Ms = percentile(sorted, 50)
    const p95Ms = percentile(sorted, 95)
    const p99Ms = percentile(sorted, 99)
    const maxMs = sorted[sorted.length - 1] || 0
    const rps = (totalReq / (totalWallMs / 1000)).toFixed(1)

    console.log(`  Concurrent Users  : ${CONCURRENT_USERS}`)
    console.log(`  Total Requests    : ${totalReq} (${successCount} OK / ${failureCount} FAIL)`)
    console.log(`  Total Wall Time   : ${totalWallMs.toFixed(1)} ms (${rps} req/sec)`)
    console.log(`  Latency (ms)      : avg=${avgMs.toFixed(1)} | p50=${p50Ms.toFixed(1)} | p95=${p95Ms.toFixed(1)} | p99=${p99Ms.toFixed(1)} | max=${maxMs.toFixed(1)}`)
    console.log(`  SRS NF-01 Budget  : p95 < ${P95_BUDGET_MS} ms, error rate = 0%`)

    if (failures.length > 0) {
      console.error('  Sample failures:', failures.slice(0, 5))
    }

    assert.equal(failureCount, 0, `Expected 0 failed requests, got ${failureCount}`)
    assert.ok(
      p95Ms < P95_BUDGET_MS,
      `Expected p95 latency (${p95Ms.toFixed(1)} ms) to be below ${P95_BUDGET_MS} ms`
    )

    console.log('====================================================================')
    console.log('  LOAD TEST PASSED: 50+ CONCURRENT USERS STABLE & UNDER 3s BUDGET')
    console.log('====================================================================')
  } finally {
    server.close()
    closeDb()
  }
}

runLoadTest().catch((err) => {
  console.error('[LOAD TEST FAILURE]', err)
  process.exit(1)
})
