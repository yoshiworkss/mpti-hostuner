import type { AnnouncementItem, LanguageCode } from '../types/hostuner'

const ID_MONTH_NAMES = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const

const EN_MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const

const EN_SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const

const MONTH_NAME_TO_INDEX: Record<string, number> = {
  januari: 0, january: 0, jan: 0,
  februari: 1, february: 1, feb: 1,
  maret: 2, march: 2, mar: 2,
  april: 3, apr: 3,
  mei: 4, may: 4,
  juni: 5, june: 5, jun: 5,
  juli: 6, july: 6, jul: 6,
  agustus: 7, august: 7, aug: 7, agt: 7,
  september: 8, sep: 8,
  oktober: 9, october: 9, okt: 9, oct: 9,
  november: 10, nov: 10,
  desember: 11, december: 11, des: 11, dec: 11,
}

function getOrdinalSuffix(day: number): string {
  const mod100 = day % 100
  if (mod100 >= 11 && mod100 <= 13) return 'th'
  const mod10 = day % 10
  if (mod10 === 1) return 'st'
  if (mod10 === 2) return 'nd'
  if (mod10 === 3) return 'rd'
  return 'th'
}

export function buildRealtimeAnnouncementDates(): { dateLabel: string; monthGroup: string } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(new Date())
  const now = new Date()
  const year = Number(parts.find((p) => p.type === 'year')?.value ?? now.getFullYear())
  const monthIdx = Math.max(0, Math.min(11, Number(parts.find((p) => p.type === 'month')?.value ?? 1) - 1))
  const day = Number(parts.find((p) => p.type === 'day')?.value ?? 1)
  return {
    dateLabel: `${EN_SHORT_MONTHS[monthIdx]} ${day}${getOrdinalSuffix(day)}`,
    monthGroup: `${ID_MONTH_NAMES[monthIdx]} ${year}`,
  }
}

export function parseMonthGroupScore(monthGroup: string): number {
  const match = monthGroup.trim().match(/^([A-Za-z]+)\s+(\d{4})$/)
  if (!match) return 0
  const monthIdx = MONTH_NAME_TO_INDEX[match[1].toLowerCase()]
  const year = Number(match[2])
  if (monthIdx === undefined || Number.isNaN(year)) return 0
  return year * 100 + (monthIdx + 1)
}

export function parseAnnouncementSortScore(item: AnnouncementItem): number {
  const mgMatch = item.monthGroup.trim().match(/^([A-Za-z]+)\s+(\d{4})$/)
  const year = mgMatch ? Number(mgMatch[2]) : 2000
  const monthFromGroup = mgMatch ? (MONTH_NAME_TO_INDEX[mgMatch[1].toLowerCase()] ?? 0) : 0

  const dlMatch = item.dateLabel.trim().match(/^([A-Za-z]+)\s+(\d{1,2})/)
  const monthFromDate = dlMatch ? MONTH_NAME_TO_INDEX[dlMatch[1].toLowerCase()] : undefined
  const day = dlMatch ? Number(dlMatch[2]) : 1
  const month = monthFromDate !== undefined ? monthFromDate : monthFromGroup

  return year * 10000 + (month + 1) * 100 + day
}

export function sortAnnouncementsNewestFirst(items: AnnouncementItem[]): AnnouncementItem[] {
  return [...items].sort((a, b) => parseAnnouncementSortScore(b) - parseAnnouncementSortScore(a))
}

export function getTopRecentMonthGroups(
  items: AnnouncementItem[],
  maxMonths = 3
): Array<{ monthGroup: string; count: number }> {
  const counts = new Map<string, number>()
  for (const item of items) {
    const key = item.monthGroup.trim()
    if (!key) continue
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return Array.from(counts.entries())
    .map(([monthGroup, count]) => ({ monthGroup, count }))
    .sort((a, b) => parseMonthGroupScore(b.monthGroup) - parseMonthGroupScore(a.monthGroup))
    .slice(0, maxMonths)
}

export function formatMonthGroupLabel(monthGroup: string, language: LanguageCode): string {
  const match = monthGroup.trim().match(/^([A-Za-z]+)\s+(\d{4})$/)
  if (!match) return monthGroup
  const monthIdx = MONTH_NAME_TO_INDEX[match[1].toLowerCase()]
  if (monthIdx === undefined) return monthGroup
  const year = match[2]
  return language === 'English' ? `${EN_MONTH_NAMES[monthIdx]} ${year}` : `${ID_MONTH_NAMES[monthIdx]} ${year}`
}
