/**
 * Structured data (JSON-LD) that tells Google what a page is about, so it can show
 * exam dates and FAQs more richly in search results. Only confirmed facts go in:
 * exam events come from schedule rows marked "verified", never from estimates.
 */
import { BRAND_NAME, BRAND_TAGLINE, SITE_URL } from '@/lib/brand'

type Json = Record<string, unknown>

/** Renders one JSON-LD block; "<" is escaped so text from the database can't close the script tag */
export function JsonLd({ data }: { data: Json | Json[] | null }) {
  if (!data || (Array.isArray(data) && data.length === 0)) return null
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
    />
  )
}

type ScheduleLike = {
  year: number | null
  session: string | null
  exam_date_start: string | null
  exam_date_end: string | null
  data_status: string | null
  source_url?: string | null
}

type ExamLike = {
  name: string
  slug: string
  description?: string | null
  conducting_body?: string | null
  official_url?: string | null
}

const isPlaceholder = (session: string | null) => !session || /^default$/i.test(session.trim())
const sameSitting = (a: ScheduleLike, b: ScheduleLike) =>
  a.exam_date_start === b.exam_date_start && (a.exam_date_end ?? a.exam_date_start) === (b.exam_date_end ?? b.exam_date_start)

/**
 * One schema.org Event per confirmed, upcoming exam sitting. Exams are held at many
 * centres, so the location is "Exam centres across India" rather than one address.
 */
export function examEvents(exam: ExamLike, schedules: ScheduleLike[], today = new Date().toISOString().slice(0, 10)): Json[] {
  const pageUrl = `${SITE_URL}/exams/${exam.slug}`
  return schedules
    .filter((s) => s.data_status === 'verified' && s.exam_date_start && (s.exam_date_end ?? s.exam_date_start).slice(0, 10) >= today)
    // A named session reads better than the placeholder "Default" when both rows describe the same sitting
    .sort((a, b) => a.exam_date_start!.localeCompare(b.exam_date_start!) || Number(isPlaceholder(a.session)) - Number(isPlaceholder(b.session)))
    .filter((s, i, all) => all.findIndex((o) => sameSitting(o, s)) === i)
    .map((s) => {
      const label = isPlaceholder(s.session) ? exam.name : `${exam.name} ${s.session}`
      return {
        '@context': 'https://schema.org',
        '@type': 'Event',
        name: label,
        description: exam.description || `${label}: exam dates, eligibility, syllabus and preparation on ${BRAND_NAME}.`,
        startDate: s.exam_date_start!.slice(0, 10),
        endDate: (s.exam_date_end ?? s.exam_date_start)!.slice(0, 10),
        eventStatus: 'https://schema.org/EventScheduled',
        eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
        location: {
          '@type': 'Place',
          name: 'Exam centres across India',
          address: { '@type': 'PostalAddress', addressCountry: 'IN' },
        },
        ...(exam.conducting_body
          ? { organizer: { '@type': 'Organization', name: exam.conducting_body, ...(exam.official_url ? { url: exam.official_url } : {}) } }
          : {}),
        url: pageUrl,
        ...(s.source_url ? { sameAs: s.source_url } : {}),
      }
    })
}

/** schema.org FAQPage from question/answer pairs; null when there are none */
export function faqPage(faqs: { question: string; answer: string }[]): Json | null {
  const items = faqs.filter((f) => f.question?.trim() && f.answer?.trim())
  if (!items.length) return null
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((f) => ({
      '@type': 'Question',
      name: f.question.trim(),
      acceptedAnswer: { '@type': 'Answer', text: f.answer.trim() },
    })),
  }
}

/** The site's name for Google's search results (shown above the page title) */
export function siteIdentity(): Json[] {
  return [
    { '@context': 'https://schema.org', '@type': 'WebSite', name: BRAND_NAME, url: `${SITE_URL}/`, description: BRAND_TAGLINE },
    { '@context': 'https://schema.org', '@type': 'Organization', name: BRAND_NAME, url: `${SITE_URL}/`, logo: `${SITE_URL}/brand/snova-mark-512.png` },
  ]
}
