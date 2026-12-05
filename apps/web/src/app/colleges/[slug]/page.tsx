/* eslint-disable @typescript-eslint/no-explicit-any */
import { createServerSupabaseClient } from "@/lib/supabase-server";
import { notFound } from "next/navigation";
import Link from "next/link";
import SectionNav, { type NavSection } from "@/components/SectionNav";
import { Metadata } from "next";
import SaveCollegeButton from "@/components/SaveCollegeButton";
import EnrollmentChart from "@/components/college/EnrollmentChart";
import PlacementCharts from "@/components/college/PlacementCharts";
import PlacementSummary from "@/components/college/PlacementSummary";
import type { PlacementRow } from "@/lib/placements";
import CutoffTrendsChart from "@/components/college/CutoffTrendsChart";
import CutoffExplorer, { type OfficialCutoff } from "@/components/college/CutoffExplorer";
import OfficialCollegeCutoffs, { type OfficialNoticeCutoff } from "@/components/college/OfficialCollegeCutoffs";
import CollegeFaqs from "@/components/college/CollegeFaqs";
import { JsonLd, faqPage } from "@/lib/structured-data";
import CollegeScholarshipsSummary, { type InstituteScholarship, type LinkedScholarship } from "@/components/college/CollegeScholarshipsSummary";
import CollegeReviews from "@/components/college/CollegeReviews";
import EstimateNote from "@/components/EstimateNote";
import { getEstimates } from "@/lib/estimates";
import { buildValueRows, payback, rupees, PROGRAMMES } from "@/lib/college-value";

import {
  MapPin,
  GraduationCap,
  ExternalLink,
  Building2,
  BookOpen,
  Star,
  CalendarDays,
  ArrowLeft,
  BadgeCheck,
  Trophy,
  Users,
  Award,
  IndianRupee,
  ChevronRight,
  Sparkles,
  ClipboardList,
  Heart,
  Home,
} from "lucide-react";

const TYPE_COLORS: Record<string, string> = {
  Government: "bg-green-100 text-green-800",
  Private: "bg-blue-100 text-blue-700",
  Deemed: "bg-purple-100 text-purple-700",
};

const NAAC_COLORS: Record<string, string> = {
  "A++": "bg-emerald-100 text-emerald-700",
  "A+": "bg-green-100 text-green-800",
  A: "bg-lime-100 text-lime-700",
  "B+": "bg-yellow-100 text-yellow-700",
};

function formatStudents(n: number | null): string | null {
  if (!n) return null;
  if (n >= 100000) return `${(n / 100000).toFixed(1)}L`;
  if (n >= 10000) return `${(n / 1000).toFixed(0)}K`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return `${n}`;
}

function formatFees(min: number | null, max: number | null): string {
  if (min === 0 && max === 0) return "Free / Govt Subsidized";
  if (!min && !max) return "Fee info N/A";
  // Up to two decimals, without trailing zeros: ₹11.75L, ₹18L, ₹2.3Cr
  const short = (v: number) => String(Math.round(v * 100) / 100);
  const fmt = (n: number) => {
    if (n >= 10000000) return `₹${short(n / 10000000)}Cr`;
    if (n >= 100000) return `₹${short(n / 100000)}L`;
    if (n >= 1000) return `₹${(n / 1000).toFixed(0)}K`;
    return `₹${n}`;
  };
  if (min && max && min === max) return `${fmt(min)}/yr`;
  if (min && max && min !== max) return `${fmt(min)} – ${fmt(max)}/yr`;
  if (min) return `From ${fmt(min)}/yr`;
  return `Up to ${fmt(max!)}/yr`;
}


// "On this page" links; sections a college has no data for are left out by the bar itself.
// Cutoffs appear once: the official tables when there are any, else the summary card.
const COLLEGE_SECTIONS: NavSection[] = [
  { id: "overview", label: "Overview" },
  { id: "fees", label: "Fees" },
  { id: "courses", label: "Courses" },
  { id: "admission", label: "Admission" },
  { id: "cutoffs", label: "Cutoffs" },
  { id: "official-cutoffs", label: "Cutoffs" },
  { id: "cutoff-summary", label: "Cutoffs" },
  { id: "placements", label: "Placements" },
  { id: "fees-vs-salary", label: "Fees vs salary" },
  { id: "scholarships", label: "Scholarships" },
  { id: "campus", label: "Campus life" },
  { id: "faqs", label: "FAQs" },
  { id: "reviews", label: "Reviews" },
];

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const supabase = await createServerSupabaseClient();
  
  // Try the slug as-is first
  let { data: college } = await supabase
    .from("colleges")
    .select("name, type, state, city, nirf_rank, naac_grade, annual_fees_min, annual_fees_max, total_students, established_year")
    .eq("slug", slug)
    .maybeSingle();

  // If not found, try replacing underscores with hyphens
  if (!college && slug.includes('_')) {
    const altSlug = slug.replace(/_/g, '-');
    const { data: altCollege } = await supabase
      .from("colleges")
      .select("name, type, state, city, nirf_rank, naac_grade, annual_fees_min, annual_fees_max, total_students, established_year")
      .eq("slug", altSlug)
      .maybeSingle();
    if (altCollege) college = altCollege;
  }

  if (!college) {
    return {
      title: "College Not Found | Snova",
      description: "The college you are looking for does not exist.",
    };
  }

  const feesText = formatFees(college.annual_fees_min, college.annual_fees_max);
  const rankText = college.nirf_rank ? `NIRF Rank #${college.nirf_rank}` : "NIRF Ranking N/A";
  const gradeText = college.naac_grade ? `NAAC Grade ${college.naac_grade}` : "";
  const studentsText = college.total_students ? `${(college.total_students / 1000).toFixed(0)}K+ students` : "";

  const description = `${college.name}: ${rankText}, ${gradeText}, ${feesText}, ${studentsText}. Located in ${college.city}, ${college.state}. Established ${college.established_year}. Courses, placements, cutoffs, and admissions.`;

  return {
    title: `${college.name} - Rankings, Fees, Courses & Admissions 2026 | Snova`,
    description,
    keywords: `${college.name}, ${college.type} college, ${college.city} ${college.state}, ${rankText}, ${feesText}, ${college.naac_grade}, college admissions, NIRF ranking`,
    openGraph: {
      type: "article",
      locale: "en_IN",
      url: `/colleges/${slug}`,
      title: `${college.name} - ${rankText}, ${feesText}`,
      description,
      siteName: "Snova",
    },
    twitter: {
      card: "summary_large_image",
      title: `${college.name} | Snova`,
      description,
    },
    alternates: {
      canonical: `/colleges/${slug}`,
    },
  };
}

export default async function CollegeDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  // ✅ Await params — required in Next.js 15/16
  const { slug } = await params;

  const supabase = await createServerSupabaseClient();

  const { data: collegeRaw } = await supabase
    .from("colleges")
    .select("*")
    .eq("slug", slug)
    .single();

  if (!collegeRaw) notFound();

  const college = collegeRaw as any;
  // Details the official sources do not publish: labelled estimates
  const est = await getEstimates(supabase, "college", college.id);
  // Shown in the quick stats only where the official field is empty, always marked
  const studentsEst = !college.total_students && est.total_students?.value_min != null ? est.total_students : null;
  const naacEst = !college.naac_grade ? est.naac_grade ?? null : null;

  const { data: coursesRaw } = await supabase
    .from("college_courses")
    .select("*")
    .eq("college_id", college.id)
    .order("degree_type");

  const courses: any[] = coursesRaw ?? [];

  // Official JoSAA data runs to thousands of rows per college; PostgREST returns 1000 per request
  const cutoffsAll: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data: page } = await supabase
      .from("college_exam_cutoffs")
      .select("id, year, category, quota, program_name, opening_rank, cutoff_rank, cutoff_score, round, source_type, source_url, exams(name, slug), college_courses(course_name)")
      .eq("college_id", college.id)
      .order("year", { ascending: false })
      .order("id")
      .range(from, from + 999);
    cutoffsAll.push(...(page ?? []));
    if (!page || page.length < 1000) break;
  }
  // JoSAA (JEE) ranks have their own explorer; other exams' official notices get a plain table
  const isJosaaRow = (c: any) => ["jee-main", "jee-advanced"].includes(c.exams?.slug);
  const officialCutoffs: OfficialCutoff[] = cutoffsAll
    .filter((c) => c.source_type === "official" && isJosaaRow(c))
    .map((c) => ({ ...c, exam_name: c.exams?.name ?? null }));
  const noticeCutoffs: OfficialNoticeCutoff[] = cutoffsAll
    .filter((c) => c.source_type === "official" && !isJosaaRow(c))
    .map((c) => ({ ...c, exam_name: c.exams?.name ?? null }));
  const cutoffs: any[] = cutoffsAll.filter((c) => c.source_type !== "official");
  // Sidebar: the most competitive programmes in the latest official year (OPEN, gender-neutral)
  const latestCutoffYear = officialCutoffs[0]?.year;
  const topCutoffs = officialCutoffs
    .filter((c) => c.year === latestCutoffYear && c.category === "OPEN" && (c.quota === "AI" || c.quota === "OS"))
    .sort((a, b) => (a.cutoff_rank ?? Infinity) - (b.cutoff_rank ?? Infinity))
    .slice(0, 5);

  // Shaped for the trend chart (unverified rows only) — only series with 2+ real years render anything
  const cutoffTrendData = cutoffs.map((c: any) => ({
    year: c.year,
    category: c.category,
    cutoff_score: c.cutoff_score,
    cutoff_rank: c.cutoff_rank,
    exam_name: c.exams?.name ?? null,
    course_name: c.college_courses?.course_name ?? null,
  }));

  const { data: placementsRaw } = await supabase
    .from("college_placements")
    .select("*")
    .eq("college_id", college.id)
    .order("year", { ascending: false });

  const placements = (placementsRaw ?? []) as PlacementRow[];
  // Fees vs median salary for each programme with both (same rules as /colleges/value)
  const valueRows = buildValueRows([college as any], courses, placements as any);

  // year-wise student enrollment as the institution reported it to NIRF — powers the students-vs-years chart
  const { data: enrollmentRaw } = await supabase
    .from("college_enrollment_history")
    .select("year, total_students, academic_year, source_url")
    .eq("college_id", college.id)
    .eq("source_type", "nirf")
    .order("year", { ascending: false })
    .limit(8);

  const enrollmentHistory: any[] = enrollmentRaw ?? [];

  // Scholarships: the institute's own (read from its site) and the government schemes linked to it
  const { data: schemeRows } = await supabase
    .from("college_scholarships")
    .select("match_type, relevance_note, scholarships ( name, slug, provider, is_active )")
    .eq("college_id", college.id)
    .limit(100);
  const linkedScholarships: LinkedScholarship[] = ((schemeRows ?? []) as any[])
    .filter((r) => r.scholarships && r.scholarships.is_active !== false)
    .map((r) => ({ match_type: r.match_type, relevance_note: r.relevance_note, name: r.scholarships.name, slug: r.scholarships.slug, provider: r.scholarships.provider }));
  const ownScholarships: InstituteScholarship[] = Array.isArray(college.institute_scholarships) ? college.institute_scholarships : [];

  // commonly asked questions
  const { data: faqsRaw } = await supabase
    .from("college_faqs")
    .select("id, question, answer")
    .eq("college_id", college.id)
    .order("order_index", { ascending: true });

  const faqs: any[] = faqsRaw ?? [];

  // NEW: scholarships & govt schemes that apply to this specific college
  const { data: scholarshipsRaw } = await supabase
    .from("college_scholarships_detail")
    .select("*")
    .eq("college_id", college.id)
    .order("amount_max", { ascending: false, nullsFirst: false });

  const scholarships: any[] = scholarshipsRaw ?? [];

  // Group courses by degree type
  const degreeGroups = courses.reduce<Record<string, any[]>>((acc, c) => {
    const key = c.degree_type || "Other";
    if (!acc[key]) acc[key] = [];
    acc[key].push(c);
    return acc;
  }, {});

  const degreeOrder = [
    "Undergraduate",
    "Postgraduate",
    "Integrated",
    "Doctoral",
    "Diploma",
    "Other",
  ];
  const sortedDegrees = Object.keys(degreeGroups).sort(
    (a, b) => degreeOrder.indexOf(a) - degreeOrder.indexOf(b),
  );

  const isTopRanked = college.nirf_rank && college.nirf_rank <= 10;
  const typeColor = TYPE_COLORS[college.type] ?? "bg-gray-100 text-gray-700";
  const naacColor = college.naac_grade
    ? (NAAC_COLORS[college.naac_grade] ?? "bg-gray-100 text-gray-600")
    : "";

  const bestKnownFor: string[] = Array.isArray(college.best_known_for)
    ? college.best_known_for
    : [];

  return (
    <div className="min-h-screen bg-gray-50">
      <JsonLd data={faqPage(faqs)} />
      {/* Accent bar */}
      <div
        className={`h-1.5 ${isTopRanked ? "bg-gradient-to-r from-yellow-400 to-orange-500" : "bg-gradient-to-r from-indigo-500 to-purple-600"}`}
      />

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Back */}
        <Link
          href="/colleges"
          className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-indigo-600 mb-6 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Colleges
        </Link>

        {/* Header Card */}
        <div id="overview" className="bg-white rounded-2xl border border-gray-200 p-6 mb-6 shadow-sm scroll-mt-32">
          <div className="flex flex-col sm:flex-row sm:items-start gap-4">
            {/* Logo */}
            {college.logo_url && (
              <div className="flex-shrink-0 w-16 h-16 rounded-xl border border-gray-100 bg-white flex items-center justify-center overflow-hidden shadow-sm">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={college.logo_url}
                  alt={`${college.name} logo`}
                  className="w-12 h-12 object-contain"
                />
              </div>
            )}

            <div className="flex-1">
              {/* Badges */}
              <div className="flex flex-wrap items-center gap-2 mb-3">
                <span
                  className={`text-xs font-medium px-2.5 py-1 rounded-full ${typeColor}`}
                >
                  {college.type}
                </span>
                {college.naac_grade && (
                  <span
                    className={`text-xs font-semibold px-2.5 py-1 rounded-full ${naacColor}`}
                  >
                    NAAC {college.naac_grade}
                  </span>
                )}
                {college.is_featured && (
                  <span className="flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full bg-amber-50 text-amber-700">
                    <Star className="w-3 h-3 fill-amber-400 text-amber-400" />{" "}
                    Featured
                  </span>
                )}
                {college.established_year && (
                  <span className="text-xs text-gray-500 flex items-center gap-1">
                    <CalendarDays className="w-3 h-3" /> Est.{" "}
                    {college.established_year}
                  </span>
                )}
              </div>

              <h1 className="text-2xl font-bold text-gray-900 mb-2">
                {college.name}
              </h1>

              <div className="flex items-center gap-1.5 text-gray-500 text-sm">
                <MapPin className="w-4 h-4" />
                {college.city ? `${college.city}, ` : ""}
                {college.state}
                {college.country ? `, ${college.country}` : ""}
              </div>
              {college.about && (
                <p className="text-sm text-gray-600 mt-3 leading-relaxed">
                  {college.about}
                </p>
              )}
            </div>

            {/* Rank Badges */}
            <div className="flex sm:flex-col gap-3 flex-shrink-0">
              {(college.nirf_rank || college.nirf_band) && (
                <div
                  className="text-center bg-indigo-50 border border-indigo-100 rounded-xl px-4 py-3 min-w-[80px] max-w-[160px]"
                  title={college.nirf_note ?? undefined}
                >
                  <Trophy className="w-4 h-4 text-indigo-500 mx-auto mb-1" />
                  <div className={`${college.nirf_rank ? "text-2xl" : "text-lg"} font-bold text-indigo-700`}>
                    {college.nirf_rank ? `#${college.nirf_rank}` : college.nirf_band}
                  </div>
                  <div className="text-xs text-indigo-600 font-medium">
                    NIRF{college.nirf_year ? ` ${college.nirf_year}` : ""}{college.nirf_category && college.nirf_category !== "Overall" ? ` · ${college.nirf_category}` : ""}
                  </div>
                  {college.nirf_note && <div className="text-[11px] text-indigo-600 mt-1 leading-tight">{college.nirf_note}</div>}
                </div>
              )}
              {college.qs_rank && (
                <div className="text-center bg-amber-50 border border-amber-100 rounded-xl px-4 py-3 min-w-[80px]">
                  <Award className="w-4 h-4 text-amber-500 mx-auto mb-1" />
                  <div className="text-2xl font-bold text-amber-700">
                    #{college.qs_rank}
                  </div>
                  <div className="text-xs text-amber-400 font-medium">
                    QS Rank
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Quick Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-5 pt-5 border-t border-gray-100">
            <div className="text-center">
              <BookOpen className="w-5 h-5 text-indigo-600 mx-auto mb-1" />
              <div className="text-lg font-semibold text-gray-800">
                {courses.length > 0 ? courses.length : "—"}
              </div>
              <div className="text-xs text-gray-500">Courses</div>
            </div>
            <div className="text-center">
              <Users className="w-5 h-5 text-green-400 mx-auto mb-1" />
              <div className="text-lg font-semibold text-gray-800">
                {formatStudents(college.total_students) ??
                  (studentsEst ? (
                    <span title="Estimate, not officially verified">
                      ~{studentsEst.value_min}–{studentsEst.value_max}
                      <span className="text-amber-700">*</span>
                    </span>
                  ) : "—")}
              </div>
              <div className="text-xs text-gray-500">Students</div>
            </div>
            <div className="text-center">
              <Building2 className="w-5 h-5 text-purple-400 mx-auto mb-1" />
              <div className="text-lg font-semibold text-gray-800">
                {college.type}
              </div>
              <div className="text-xs text-gray-500">Type</div>
            </div>
            <div className="text-center">
              <BadgeCheck className="w-5 h-5 text-orange-400 mx-auto mb-1" />
              <div className="text-lg font-semibold text-gray-800">
                {college.naac_grade ??
                  (naacEst ? (
                    <span className="text-base" title="Not officially verified">
                      {naacEst.value_text}
                      <span className="text-amber-700">*</span>
                    </span>
                  ) : "—")}
              </div>
              <div className="text-xs text-gray-500">NAAC Grade</div>
            </div>
          </div>
          {(studentsEst || naacEst) && (
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer text-xs text-amber-700">
                <span className="text-amber-700">*</span> Not officially verified: how{" "}
                {[studentsEst && "the student count", naacEst && "the NAAC status"].filter(Boolean).join(" and ")} were worked out
              </summary>
              <div className="mt-2 space-y-2">
                {studentsEst && <EstimateNote estimate={studentsEst} title="Students" />}
                {naacEst && <EstimateNote estimate={naacEst} title="NAAC grade" />}
              </div>
            </details>
          )}

          {/* Fees Banner */}
          {(college.annual_fees_min !== null ||
            college.annual_fees_max !== null) && (
            <div className="mt-5 flex items-center gap-3 p-3 bg-green-50 border border-green-100 rounded-xl">
              <IndianRupee className="w-5 h-5 text-green-700 flex-shrink-0" />
              <div>
                <p className="text-sm font-semibold text-green-800">
                  {formatFees(college.annual_fees_min, college.annual_fees_max)}
                </p>
                {college.fee_note && (
                  <p className="text-xs text-green-700 mt-0.5">
                    {college.fee_note}
                  </p>
                )}
                {/* A fee read from the college's own fee notice links to it; any other figure says so */}
                {college.fees_source_url ? (
                  <a href={college.fees_source_url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs text-emerald-700 hover:underline">
                    <BadgeCheck className="w-3.5 h-3.5" /> Official fee notice
                  </a>
                ) : (
                  <p className="mt-1 text-xs text-amber-700">
                    Not yet confirmed from the college&apos;s official fee notice — check its website before relying on it.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Website Button */}
          {college.website_url && (
            <div className="mt-5 flex flex-wrap gap-3">
              <a
                href={college.website_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium px-5 py-2.5 rounded-lg transition-colors"
              >
                Visit Official Website <ExternalLink className="w-4 h-4" />
              </a>
              <SaveCollegeButton collegeId={college.id} />
            </div>
          )}
        </div>

        <SectionNav sections={COLLEGE_SECTIONS} className="-mx-4 px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0 bg-gray-50 mb-4" />

        {/* Why Join This College */}
        {(college.why_join || bestKnownFor.length > 0) && (
          <div className="bg-gradient-to-br from-indigo-600 to-purple-600 rounded-2xl p-6 mb-6 shadow-sm text-white">
            <h2 className="text-lg font-semibold mb-3 flex items-center gap-2">
              <Heart className="w-5 h-5" /> Why Join {college.name}?
            </h2>
            {college.why_join && (
              <p className="text-sm text-indigo-50 leading-relaxed mb-4">
                {college.why_join}
              </p>
            )}
            {bestKnownFor.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-indigo-200 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" /> What it&apos;s best at
                </p>
                <div className="flex flex-wrap gap-2">
                  {bestKnownFor.map((tag: string) => (
                    <span
                      key={tag}
                      className="text-xs font-medium px-3 py-1.5 rounded-full bg-white/15 border border-white/20 backdrop-blur-sm"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* NEW: Scholarships & Govt Schemes for this specific college */}
        {scholarships.length > 0 && (
          <div className="mb-6">
            <Link
              href={`/colleges/${slug}/scholarships`}
              className="group flex items-center justify-between gap-4 bg-gradient-to-br from-emerald-600 to-teal-700 text-white rounded-2xl p-4 sm:p-6 hover:shadow-lg transition"
            >
              <div>
                <h2 className="text-lg sm:text-xl font-bold flex items-center gap-2">
                  <Award className="w-5 h-5 sm:w-6 sm:h-6" />
                  Scholarships & Schemes
                </h2>
                <p className="text-emerald-100 text-xs sm:text-sm mt-1">
                  {scholarships.length} scholarship{scholarships.length > 1 ? 's' : ''} available for {college.name}
                </p>
              </div>
              <span className="text-xl sm:text-2xl shrink-0 transition-transform group-hover:translate-x-1">→</span>
            </Link>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Courses */}
          <div className="lg:col-span-2 space-y-6">
            <div id="courses" className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm scroll-mt-32">
              <h2 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-indigo-500" />
                Courses Offered
                {courses.length > 0 && (
                  <span className="text-sm font-normal text-gray-500">
                    ({courses.length} total)
                  </span>
                )}
              </h2>

              {courses.length > 0 ? (
                <div className="space-y-5">
                  {sortedDegrees.map((degree) => (
                    <div key={degree}>
                      <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2 flex items-center gap-2">
                        <span
                          className={`w-2 h-2 rounded-full ${
                            degree === "Undergraduate"
                              ? "bg-blue-400"
                              : degree === "Postgraduate"
                                ? "bg-purple-400"
                                : degree === "Doctoral"
                                  ? "bg-rose-400"
                                  : "bg-gray-400"
                          }`}
                        />
                        {degree}
                        <span className="font-normal normal-case">
                          ({degreeGroups[degree].length})
                        </span>
                      </h3>
                      <div className="space-y-2">
                        {degreeGroups[degree].map((course: any) => (
                          <div
                            key={course.id}
                            className="flex items-center justify-between p-3 bg-gray-50 hover:bg-indigo-50 rounded-lg transition-colors"
                          >
                            <div>
                              <p className="text-sm font-medium text-gray-800">
                                {course.course_name}
                              </p>
                              <p className="text-xs text-gray-500 mt-0.5">
                                {course.duration_years} year
                                {course.duration_years > 1 ? "s" : ""}
                                {course.total_seats
                                  ? ` · ${course.total_seats} seats`
                                  : ""}
                              </p>
                              {course.eligibility && (
                                <p className="text-xs text-gray-500 mt-1 max-w-xl">
                                  <span className="font-medium text-gray-600">Eligibility: </span>
                                  {course.eligibility}
                                  {course.eligibility_source_url && (
                                    <a href={course.eligibility_source_url} target="_blank" rel="noopener noreferrer" className="ml-1 text-emerald-700 hover:underline">(official)</a>
                                  )}
                                </p>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              {(course.annual_fees_min || course.annual_fees_max) && (
                                <span
                                  className="text-xs font-medium text-green-700 bg-green-50 px-2 py-1 rounded-full whitespace-nowrap"
                                  title={course.fee_note ?? undefined}
                                >
                                  {formatFees(course.annual_fees_min, course.annual_fees_max)}
                                </span>
                              )}
                              <span
                                className={`text-xs font-medium px-2 py-1 rounded-full ${
                                  degree === "Undergraduate"
                                    ? "bg-blue-50 text-blue-600"
                                    : degree === "Postgraduate"
                                      ? "bg-purple-50 text-purple-600"
                                      : degree === "Doctoral"
                                        ? "bg-rose-50 text-rose-700"
                                        : "bg-gray-100 text-gray-600"
                                }`}
                              >
                                {degree === "Undergraduate"
                                  ? "UG"
                                  : degree === "Postgraduate"
                                    ? "PG"
                                    : degree === "Doctoral"
                                      ? "PhD"
                                      : "Diploma"}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-10">
                  <BookOpen className="w-8 h-8 text-gray-200 mx-auto mb-2" />
                  <p className="text-sm text-gray-500">
                    Course details coming soon
                  </p>
                </div>
              )}
            </div>

            {/* Application window of the current admission cycle, from the college's own site */}
            {college.application_closes && new Date(`${college.application_closes}T23:59:59`) >= new Date() && (
              <div className="bg-indigo-50 border border-indigo-100 rounded-2xl p-5 text-sm text-indigo-900">
                <span className="font-semibold">Applications {college.application_opens ? `open ${new Date(`${college.application_opens}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })} and ` : ""}close {new Date(`${college.application_closes}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}.</span>
                {college.application_source_url && (
                  <a href={college.application_source_url} target="_blank" rel="noopener noreferrer" className="ml-1 text-emerald-700 hover:underline">Official notice</a>
                )}
              </div>
            )}

            {/* Admission Process */}
            {college.admission_process && (
              <div id="admission" className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm scroll-mt-32">
                <h2 className="text-lg font-semibold text-gray-900 mb-3 flex items-center gap-2">
                  <ClipboardList className="w-5 h-5 text-indigo-500" />
                  Admission Process
                </h2>
                <p className="text-sm text-gray-600 leading-relaxed whitespace-pre-line">
                  {college.admission_process}
                </p>
              </div>
            )}

            {/* Academic Highlights */}
            {college.academic_highlights && (
              <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
                <h2 className="text-lg font-semibold text-gray-900 mb-3 flex items-center gap-2">
                  <Award className="w-5 h-5 text-indigo-500" />
                  Academics
                </h2>
                <p className="text-sm text-gray-600 leading-relaxed whitespace-pre-line">
                  {college.academic_highlights}
                </p>
              </div>
            )}

            {/* Campus Life */}
            {college.campus_life && (
              <div id="campus" className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm scroll-mt-32">
                <h2 className="text-lg font-semibold text-gray-900 mb-3 flex items-center gap-2">
                  <Home className="w-5 h-5 text-indigo-500" />
                  Campus Life
                </h2>
                <p className="text-sm text-gray-600 leading-relaxed">
                  {college.campus_life}
                </p>
              </div>
            )}

            {/* Student Enrollment Trend (bar chart, last 6-8 years) */}
            {enrollmentHistory.length === 0 && est.enrollment ? (
              <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
                <h2 className="text-lg font-semibold text-gray-900 mb-3">Student Enrollment Trend</h2>
                <EstimateNote estimate={est.enrollment} />
              </div>
            ) : (
              <EnrollmentChart data={enrollmentHistory} />
            )}

            {/* Placement Trends — click to expand (avg & highest package vs year, last 5 years) */}
            <div id="placements" className="space-y-6 scroll-mt-32">
              <PlacementCharts data={placements} />
              {placements.length === 0 && est.placements && (
                <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
                  <h2 className="text-lg font-semibold text-gray-900 mb-3">Placement Data</h2>
                  <EstimateNote estimate={est.placements} />
                </div>
              )}
            </div>

            {/* Admission Cutoff Trends — click to expand, only shown for exam/category series with 2+ real years */}
            <CutoffExplorer rows={officialCutoffs} />
            <OfficialCollegeCutoffs rows={noticeCutoffs} />
            {officialCutoffs.length === 0 && noticeCutoffs.length === 0 && <CutoffTrendsChart cutoffs={cutoffTrendData} />}

            <div id="scholarships" className="scroll-mt-32">
              <CollegeScholarshipsSummary own={ownScholarships} linked={linkedScholarships} collegeSlug={college.slug} />
            </div>

            {/* FAQs */}
            <div id="faqs" className="scroll-mt-32">
              <CollegeFaqs faqs={faqs} />
            </div>

            {/* Student ratings & comments */}
            <div id="reviews" className="scroll-mt-32">
              <CollegeReviews collegeId={college.id} />
            </div>
          </div>

          {/* Sidebar */}
          <div className="space-y-5">
            {/* Exam Cutoffs */}
            <div id="cutoff-summary" className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm scroll-mt-32">
              <h2 className="text-base font-semibold text-gray-900 mb-4 flex items-center gap-2">
                <Trophy className="w-5 h-5 text-orange-500" /> Admission Cutoffs
              </h2>
              {topCutoffs.length > 0 ? (
                <div>
                  <p className="text-xs text-gray-500 mb-3">
                    {topCutoffs[0].exam_name} {latestCutoffYear}, OPEN, closing rank (JoSAA {topCutoffs[0].round})
                  </p>
                  <ul className="space-y-2">
                    {topCutoffs.map((c) => (
                      <li key={`${c.program_name}-${c.quota}`} className="flex justify-between gap-3 text-sm">
                        <span className="text-gray-700 line-clamp-2">{c.program_name}</span>
                        <span className="font-medium text-gray-900 tabular-nums shrink-0">{c.cutoff_rank?.toLocaleString("en-IN")}</span>
                      </li>
                    ))}
                  </ul>
                  <a href="#cutoffs" className="mt-3 inline-flex items-center gap-1 text-xs text-emerald-700 hover:underline">
                    <BadgeCheck className="w-3.5 h-3.5" /> Official · see every programme and category
                  </a>
                </div>
              ) : noticeCutoffs.length > 0 ? (
                <div>
                  <p className="text-xs text-gray-500 mb-3">
                    {noticeCutoffs[0].exam_name} {noticeCutoffs[0].year}, last rank or score admitted
                  </p>
                  <ul className="space-y-2">
                    {noticeCutoffs.filter((c) => c.year === noticeCutoffs[0].year && c.exam_name === noticeCutoffs[0].exam_name).slice(0, 5).map((c, i) => (
                      <li key={i} className="flex justify-between gap-3 text-sm">
                        <span className="text-gray-700 line-clamp-2">{c.program_name ?? "All programmes"} · {c.category}</span>
                        <span className="font-medium text-gray-900 tabular-nums shrink-0">
                          {c.cutoff_rank != null ? c.cutoff_rank.toLocaleString("en-IN") : c.cutoff_score ?? "—"}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <a href="#official-cutoffs" className="mt-3 inline-flex items-center gap-1 text-xs text-emerald-700 hover:underline">
                    <BadgeCheck className="w-3.5 h-3.5" /> Official notice · see every programme and category
                  </a>
                </div>
              ) : cutoffs.length > 0 ? (
                <div className="space-y-3">
                  <p className="text-xs text-amber-700">Unverified figures; not yet confirmed from an official counselling source.</p>
                  {cutoffs.map((cutoff: any) => (
                    <div
                      key={cutoff.id}
                      className="p-3 bg-gray-50 rounded-lg hover:bg-orange-50 transition-colors"
                    >
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-medium text-gray-800">
                          {cutoff.exams?.name ?? "Exam"}
                        </p>
                        <span className="text-xs text-gray-500">
                          {cutoff.year}
                        </span>
                      </div>
                      <p className="text-xs text-gray-500 mt-1">
                        {cutoff.cutoff_score
                          ? `Min Score: ${cutoff.cutoff_score}`
                          : cutoff.cutoff_rank
                            ? `Rank: #${cutoff.cutoff_rank}`
                            : "See official site"}
                        {cutoff.category ? ` · ${cutoff.category}` : ""}
                      </p>
                    </div>
                  ))}
                </div>
              ) : est.college_cutoffs ? (
                <EstimateNote estimate={est.college_cutoffs} />
              ) : (
                <p className="text-sm text-gray-500 text-center py-4">
                  Cutoff data coming soon
                </p>
              )}
              <Link
                href="/exams"
                className="mt-4 block text-center text-sm text-indigo-600 hover:text-indigo-800 font-medium"
              >
                Browse all exams →
              </Link>
            </div>

            {/* Placements: official NIRF figures first, third-party numbers only when labelled */}
            <PlacementSummary rows={placements} />
            {valueRows.length > 0 && (
              <div id="fees-vs-salary" className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5 scroll-mt-32">
                <h3 className="text-sm font-semibold text-gray-900 mb-3 flex items-center gap-2">
                  <IndianRupee className="w-4 h-4 text-indigo-500" /> Fees vs salary
                </h3>
                <ul className="space-y-3">
                  {valueRows.map((r) => (
                    <li key={r.programme} className="text-sm">
                      <p className="text-xs text-gray-500">{PROGRAMMES.find((p) => p.key === r.programme)?.label}</p>
                      <p className="text-gray-700">
                        {rupees(r.totalFee)} course fee{r.feeOfficial ? "" : " (approx.)"} · {rupees(r.median)} median salary
                      </p>
                      <p className="font-medium text-gray-900">Paid back in {payback(r.ratio)}</p>
                    </li>
                  ))}
                </ul>
                <Link href="/colleges/value" className="mt-3 block text-xs font-medium text-indigo-600 hover:text-indigo-800">
                  Compare with other colleges →
                </Link>
              </div>
            )}
            {/* (an estimate for colleges with no placement figures is shown in the main column) */}
            {college.annual_fees_min == null && college.annual_fees_max == null && est.fees && (
              <EstimateNote estimate={est.fees} title="Annual fees" />
            )}

            {/* Fees Summary */}
            <div id="fees" className="bg-green-50 rounded-2xl border border-green-100 p-5 scroll-mt-32">
              <h3 className="text-sm font-semibold text-green-800 mb-3 flex items-center gap-2">
                <IndianRupee className="w-4 h-4" /> Fee Summary
              </h3>
              <div className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-green-700">Annual Fees</span>
                  <span className="font-semibold text-green-800">
                    {formatFees(
                      college.annual_fees_min,
                      college.annual_fees_max,
                    )}
                  </span>
                </div>
                {college.fee_note && (
                  <p className="text-xs text-green-700 mt-1">
                    {college.fee_note}
                  </p>
                )}
                <p className="text-xs text-green-700 mt-2">
                  * Fees are approximate. Check official website for exact
                  figures.
                </p>
              </div>
            </div>

            {/* Quick Links */}
            <div className="bg-indigo-50 rounded-2xl border border-indigo-100 p-5">
              <h3 className="text-sm font-semibold text-indigo-800 mb-3">
                Explore More
              </h3>
              <div className="space-y-2">
                {[
                  {
                    href: "/careers",
                    icon: GraduationCap,
                    label: "Browse Careers",
                  },
                  {
                    href: "/recommend",
                    icon: BadgeCheck,
                    label: "Get Recommendations",
                  },
                  { href: "/exams", icon: Trophy, label: "View All Exams" },
                  { href: "/colleges", icon: Building2, label: "All Colleges" },
                ].map(({ href, icon: Icon, label }) => (
                  <Link
                    key={label}
                    href={href}
                    className="flex items-center gap-2 text-sm text-indigo-700 hover:text-indigo-900 transition-colors group"
                  >
                    <Icon className="w-4 h-4" />
                    {label}
                    <ChevronRight className="w-3 h-3 ml-auto opacity-0 group-hover:opacity-100 transition-opacity" />
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
