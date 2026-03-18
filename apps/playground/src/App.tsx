'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { KeywordEngine } from '@kevinsearch/keyword'
import { ScanEngine } from '@kevinsearch/scan'
import { AgentEngine, QueryClassifier, OllamaProvider, LLMRewriter } from '@kevinsearch/agent'
import { InMemoryAdapter } from '@kevinsearch/adapter-memory'
import { SearchBox, SearchHighlight, useSearchHistory } from '@kevinsearch/react'
import type { IResult, FilterClause } from '@kevinsearch/core'
import { mockCVs } from './data/mockCVs'
import type { MockCV } from './data/mockCVs'
import { CV_SCHEMA, indexedCVs } from './data/schema'
import type { IndexedCV } from './data/schema'

// ─── Types ────────────────────────────────────────────────────────────────────

type TabId = 'hybrid' | 'agent'
type OllamaStatus = 'checking' | 'online' | 'offline'
type ServerStatus = 'checking' | 'warming_up' | 'ready' | 'error'

// ─── Breadcrumb layer for incremental search ──────────────────────────────────

interface BreadcrumbLayer {
  id: number
  label: string
  filterKey?: string
  filterValue?: string
  resultCount: number
}

// ─── Skill colour palette ─────────────────────────────────────────────────────

const SKILL_COLORS: Record<string, string> = {
  React: 'bg-blue-500/20 text-blue-300',
  'React Native': 'bg-blue-500/20 text-blue-300',
  TypeScript: 'bg-blue-500/20 text-blue-200',
  JavaScript: 'bg-yellow-500/20 text-yellow-300',
  'Next.js': 'bg-slate-500/20 text-slate-300',
  Nuxt: 'bg-emerald-500/20 text-emerald-300',
  Vue: 'bg-emerald-500/20 text-emerald-300',
  Angular: 'bg-red-500/20 text-red-300',
  'Node.js': 'bg-green-500/20 text-green-300',
  NestJS: 'bg-red-500/20 text-red-300',
  Python: 'bg-green-500/20 text-green-300',
  FastAPI: 'bg-teal-500/20 text-teal-300',
  Django: 'bg-green-500/20 text-green-300',
  Flask: 'bg-gray-500/20 text-gray-300',
  Go: 'bg-cyan-500/20 text-cyan-300',
  Golang: 'bg-cyan-500/20 text-cyan-300',
  Java: 'bg-orange-500/20 text-orange-300',
  'Spring Boot': 'bg-orange-500/20 text-orange-300',
  Rust: 'bg-orange-500/20 text-orange-200',
  PHP: 'bg-purple-500/20 text-purple-300',
  Laravel: 'bg-red-500/20 text-red-300',
  Ruby: 'bg-red-500/20 text-red-300',
  Rails: 'bg-red-500/20 text-red-300',
  '.NET': 'bg-violet-500/20 text-violet-300',
  'C#': 'bg-violet-500/20 text-violet-300',
  Docker: 'bg-cyan-500/20 text-cyan-300',
  Kubernetes: 'bg-blue-500/20 text-blue-300',
  AWS: 'bg-yellow-500/20 text-yellow-300',
  Azure: 'bg-blue-500/20 text-blue-300',
  GraphQL: 'bg-pink-500/20 text-pink-300',
  TailwindCSS: 'bg-teal-500/20 text-teal-300',
  Tailwind: 'bg-teal-500/20 text-teal-300',
  PostgreSQL: 'bg-blue-500/20 text-blue-300',
  MySQL: 'bg-orange-500/20 text-orange-300',
  MongoDB: 'bg-green-500/20 text-green-300',
  Redis: 'bg-red-500/20 text-red-300',
  PyTorch: 'bg-red-500/20 text-red-300',
  TensorFlow: 'bg-orange-500/20 text-orange-300',
  'Apache Spark': 'bg-orange-500/20 text-orange-300',
  LangChain: 'bg-purple-500/20 text-purple-300',
  'OpenAI API': 'bg-emerald-500/20 text-emerald-200',
  RAG: 'bg-purple-500/20 text-purple-300',
  Terraform: 'bg-violet-500/20 text-violet-300',
  Prisma: 'bg-slate-500/20 text-slate-300',
  tRPC: 'bg-indigo-500/20 text-indigo-300',
  Redux: 'bg-purple-500/20 text-purple-300',
  Expo: 'bg-gray-500/20 text-gray-300',
}

const AVATAR_COLORS = [
  'bg-indigo-500', 'bg-violet-500', 'bg-blue-500', 'bg-teal-500',
  'bg-emerald-500', 'bg-rose-500', 'bg-amber-500', 'bg-cyan-500',
  'bg-purple-500', 'bg-pink-500',
]

function getSkillColor(skill: string): string {
  return SKILL_COLORS[skill] ?? 'bg-slate-500/20 text-slate-400'
}

function getAvatarColor(name: string): string {
  const hash = name.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0)
  return AVATAR_COLORS[hash % AVATAR_COLORS.length] ?? 'bg-gray-500'
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/)
  const first = parts[0]?.[0] ?? ''
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : ''
  return (first + last).toUpperCase()
}

// ─── Score normalization → % Match ────────────────────────────────────────────

function normalizeScore(score: number, maxScore: number): number {
  if (maxScore <= 0) return 0
  return Math.min(Math.round((score / maxScore) * 100), 100)
}

function getMatchColor(pct: number): string {
  if (pct >= 90) return 'text-emerald-400 bg-emerald-500/20 border-emerald-500/30'
  if (pct >= 70) return 'text-indigo-400 bg-indigo-500/20 border-indigo-500/30'
  if (pct >= 50) return 'text-amber-400 bg-amber-500/20 border-amber-500/30'
  return 'text-slate-400 bg-slate-500/20 border-slate-500/30'
}

// ─── AI Insight generator (lightweight heuristic) ─────────────────────────────

function generateInsight(cv: MockCV, query: string): string {
  const q = query.toLowerCase()
  const matchedSkills = cv.skills.filter((s) => q.includes(s.toLowerCase()))
  if (matchedSkills.length > 0) return `Khớp ${matchedSkills.length} kỹ năng: ${matchedSkills.slice(0, 3).join(', ')}`
  if (q.includes(cv.industry.toLowerCase())) return `Chuyên gia ngành ${cv.industry} · ${cv.experience} năm KN`
  if (q.includes(cv.location.toLowerCase())) return `Dựa tại ${cv.location} · ${cv.rating}★ đánh giá`
  if (cv.rating >= 4) return `Top performer · ${cv.rating}★ · ${cv.experience} năm kinh nghiệm`
  return `${cv.industry} · ${cv.experience} năm KN · $${cv.salary.toLocaleString()}/tháng`
}

// ─── CV Card component — dark Bento style ─────────────────────────────────────

function CVCard({
  cv,
  score,
  maxScore,
  highlights,
  streamLabel,
  query,
}: {
  cv: MockCV
  score?: number
  maxScore?: number
  highlights?: Record<string, string[]> | undefined
  streamLabel?: string
  query?: string
}) {
  const avatarColor = getAvatarColor(cv.name)
  const initials = getInitials(cv.name)
  const summaryHighlight = highlights?.['summary']?.[0]
  const pct = score !== undefined && maxScore !== undefined ? normalizeScore(score, maxScore) : undefined
  const insight = query ? generateInsight(cv, query) : undefined

  return (
    <div className="cv-card group bg-slate-800/50 backdrop-blur-sm rounded-2xl border border-slate-700/50 hover:border-indigo-500/40 p-5 flex flex-col gap-3 transition-all duration-300">
      {/* Header: avatar + name + % match */}
      <div className="flex items-start gap-3">
        <div
          className={`w-10 h-10 rounded-xl flex items-center justify-center text-white font-bold text-sm flex-shrink-0 shadow-lg ${avatarColor}`}
        >
          {initials}
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="font-semibold text-slate-100 truncate text-sm">{cv.name}</h3>
          <p className="text-sm text-indigo-400 font-medium truncate">{cv.title}</p>
        </div>
        {pct !== undefined && pct > 0 ? (
          <span
            className={`text-xs px-2.5 py-1 rounded-lg border font-semibold flex-shrink-0 ${getMatchColor(pct)}`}
            title={`Score: ${score?.toFixed(2)} · ${streamLabel ?? ''}`}
          >
            {pct}%
          </span>
        ) : score !== undefined && score > 0 ? (
          <span
            className="text-xs bg-indigo-500/20 text-indigo-400 border border-indigo-500/30 px-2 py-0.5 rounded-lg flex-shrink-0 font-mono"
            title={streamLabel ?? 'relevance score'}
          >
            {score.toFixed(2)}
          </span>
        ) : null}
      </div>

      {/* AI Insight line */}
      {insight && (
        <div className="flex items-center gap-1.5 text-xs text-emerald-400/80 bg-emerald-500/10 rounded-lg px-2.5 py-1.5 border border-emerald-500/20">
          <span className="flex-shrink-0">✦</span>
          <span className="truncate">{insight}</span>
        </div>
      )}

      {/* Meta row 1: industry · location · remote · status */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
        <span className="px-1.5 py-0.5 rounded-md bg-indigo-500/15 text-indigo-400 font-medium">{cv.industry}</span>
        <span className="flex items-center gap-0.5">📍 {cv.location}</span>
        {cv.remote && (
          <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400 font-medium">Remote</span>
        )}
        <span className={`px-1.5 py-0.5 rounded-md font-medium ${
          cv.status === 'active' ? 'bg-emerald-500/15 text-emerald-400' :
          cv.status === 'hired' ? 'bg-blue-500/15 text-blue-400' :
          'bg-amber-500/15 text-amber-400'
        }`}>
          {cv.status === 'active' ? 'Active' : cv.status === 'hired' ? 'Hired' : 'Pending'}
        </span>
      </div>

      {/* Meta row 2: experience · salary · rating */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
        <span>{cv.experience === 0 ? 'Intern' : `${cv.experience} năm KN`}</span>
        <span className="text-slate-600">·</span>
        <span className="font-medium text-slate-300">${cv.salary.toLocaleString()}<span className="text-slate-500">/th</span></span>
        <span className="text-slate-600">·</span>
        <span className="text-amber-400">{'★'.repeat(cv.rating)}<span className="text-slate-600">{'★'.repeat(5 - cv.rating)}</span></span>
      </div>

      {/* Skills tags */}
      <div className="flex flex-wrap gap-1.5">
        {cv.skills.slice(0, 5).map((skill) => (
          <span
            key={skill}
            className={`text-xs px-2 py-0.5 rounded-md font-medium ${getSkillColor(skill)}`}
          >
            {skill}
          </span>
        ))}
        {cv.skills.length > 5 && (
          <span className="text-xs px-2 py-0.5 rounded-md bg-slate-700/50 text-slate-500">
            +{cv.skills.length - 5}
          </span>
        )}
      </div>

      {/* Summary */}
      <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed">
        {summaryHighlight ? (
          <SearchHighlight text={summaryHighlight} />
        ) : (
          cv.summary.slice(0, 130) + (cv.summary.length > 130 ? '…' : '')
        )}
      </p>
    </div>
  )
}

// ─── Skeleton loader — dark theme ─────────────────────────────────────────────

function SkeletonCard() {
  return (
    <div className="bg-slate-800/50 rounded-2xl border border-slate-700/50 p-5 flex flex-col gap-3 animate-pulse">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-slate-700 flex-shrink-0" />
        <div className="flex-1">
          <div className="h-3.5 bg-slate-700 rounded w-1/2 mb-2" />
          <div className="h-3 bg-slate-700/60 rounded w-2/3" />
        </div>
      </div>
      <div className="h-7 bg-slate-700/40 rounded-lg w-full" />
      <div className="flex gap-2">
        <div className="h-3 bg-slate-700/60 rounded w-16" />
        <div className="h-3 bg-slate-700/60 rounded w-12" />
        <div className="h-3 bg-slate-700/60 rounded w-20" />
      </div>
      <div className="flex gap-1.5">
        <div className="h-5 bg-slate-700/50 rounded-md w-14" />
        <div className="h-5 bg-slate-700/50 rounded-md w-18" />
        <div className="h-5 bg-slate-700/50 rounded-md w-12" />
      </div>
      <div className="space-y-1.5">
        <div className="h-3 bg-slate-700/40 rounded w-full" />
        <div className="h-3 bg-slate-700/40 rounded w-3/4" />
      </div>
    </div>
  )
}

// ─── Empty state ──────────────────────────────────────────────────────────────

function EmptyState() {
  return (
    <div className="col-span-full flex flex-col items-center justify-center py-20 text-center">
      <div className="text-5xl mb-4 opacity-50">🔎</div>
      <h3 className="text-lg font-semibold text-slate-300 mb-2">Không tìm thấy ứng viên nào</h3>
      <p className="text-sm text-slate-500 max-w-xs">
        Thử với từ khoá khác hoặc tắt &ldquo;Tìm trên kết quả&rdquo; để search toàn bộ 200 CV.
      </p>
    </div>
  )
}

// ─── Toggle Switch ────────────────────────────────────────────────────────────

function ToggleSwitch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex items-center gap-2.5 cursor-pointer select-none group">
      <div className="relative">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="sr-only peer"
        />
        <div className="w-9 h-5 rounded-full bg-slate-700 peer-checked:bg-indigo-500 transition-colors duration-200" />
        <div className="absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-slate-400 peer-checked:bg-white peer-checked:translate-x-4 transition-all duration-200 shadow-sm" />
      </div>
      <span className="text-xs text-slate-400 group-hover:text-slate-300 transition-colors">{label}</span>
    </label>
  )
}

// ─── Star rating interactive ──────────────────────────────────────────────────

function StarRating({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [hover, setHover] = useState(0)
  return (
    <div className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          onClick={() => onChange(value === star ? 0 : star)}
          onMouseEnter={() => setHover(star)}
          onMouseLeave={() => setHover(0)}
          className="text-lg transition-transform hover:scale-110"
        >
          <span className={(hover || value) >= star ? 'text-amber-400' : 'text-slate-600'}>★</span>
        </button>
      ))}
      {value > 0 && (
        <span className="text-xs text-slate-500 ml-1">({value}+)</span>
      )}
    </div>
  )
}

// ─── Range Slider ─────────────────────────────────────────────────────────────

function RangeSlider({
  min,
  max,
  step,
  value,
  onChange,
  formatLabel,
}: {
  min: number
  max: number
  step: number
  value: number
  onChange: (v: number) => void
  formatLabel: (v: number) => string
}) {
  const pct = ((value - min) / (max - min)) * 100
  return (
    <div className="flex flex-col gap-1.5">
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="range-slider w-full h-1.5 rounded-full appearance-none cursor-pointer bg-slate-700"
        style={{ background: `linear-gradient(to right, #6366f1 0%, #6366f1 ${pct}%, #334155 ${pct}%, #334155 100%)` }}
      />
      <div className="flex justify-between text-xs text-slate-500">
        <span>{formatLabel(min)}</span>
        <span className="font-medium text-indigo-400">{formatLabel(value)}</span>
        <span>{formatLabel(max)}</span>
      </div>
    </div>
  )
}

// ─── Filter state ─────────────────────────────────────────────────────────────

interface FilterValues {
  salaryMin: string
  salaryMax: string
  location: string
  expMin: string
  industry: string
  remote: string
  status: string
  ratingMin: string
  titleSearch: string
  skillSearch: string
}

const EMPTY_FILTERS: FilterValues = {
  salaryMin: '', salaryMax: '', location: '', expMin: '',
  industry: '', remote: '', status: '', ratingMin: '',
  titleSearch: '', skillSearch: '',
}

// ─── FilterSidebar component — dark professional ──────────────────────────────

function FilterSidebar({
  values,
  onChange,
  onClear,
  hasFilters,
  locations,
  industries,
  incrementalMode,
  onIncrementalToggle,
  breadcrumbs,
  onBreadcrumbRemove,
}: {
  values: FilterValues
  onChange: <K extends keyof FilterValues>(key: K, value: FilterValues[K]) => void
  onClear: () => void
  hasFilters: boolean
  locations: readonly string[]
  industries: readonly string[]
  incrementalMode: boolean
  onIncrementalToggle: (v: boolean) => void
  breadcrumbs: BreadcrumbLayer[]
  onBreadcrumbRemove: (id: number) => void
}) {
  // Derived slider values
  const salaryVal = values.salaryMax ? Number(values.salaryMax) : 10000
  const expVal = values.expMin ? Number(values.expMin) : 0
  const ratingVal = values.ratingMin ? Number(values.ratingMin) : 0

  return (
    <aside className="bg-slate-800/60 backdrop-blur-sm rounded-2xl border border-slate-700/50 p-5 flex flex-col gap-5 sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto scrollbar-thin">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-slate-200 tracking-wide">Bộ lọc</h2>
        {hasFilters && (
          <button onClick={onClear} className="text-xs text-red-400 hover:text-red-300 transition-colors font-medium">
            Xoá hết
          </button>
        )}
      </div>

      {/* Incremental search toggle */}
      <div className="bg-slate-700/40 rounded-xl p-3 border border-slate-600/30">
        <ToggleSwitch checked={incrementalMode} onChange={onIncrementalToggle} label="Tìm trên kết quả hiện tại" />
        {incrementalMode && breadcrumbs.length > 0 && (
          <div className="flex flex-wrap gap-1 mt-2">
            {breadcrumbs.map((b) => (
              <span key={b.id} className="inline-flex items-center gap-1 text-xs px-2 py-0.5 bg-indigo-500/20 text-indigo-300 rounded-md border border-indigo-500/30">
                {b.label}
                <button onClick={() => onBreadcrumbRemove(b.id)} className="hover:text-white transition-colors ml-0.5">×</button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Salary slider */}
      <div className="flex flex-col gap-2">
        <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Mức lương tối đa</label>
        <RangeSlider
          min={500}
          max={10000}
          step={100}
          value={salaryVal}
          onChange={(v) => onChange('salaryMax', v === 10000 ? '' : String(v))}
          formatLabel={(v) => `$${v.toLocaleString()}`}
        />
      </div>

      {/* Experience slider */}
      <div className="flex flex-col gap-2">
        <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Kinh nghiệm tối thiểu</label>
        <RangeSlider
          min={0}
          max={25}
          step={1}
          value={expVal}
          onChange={(v) => onChange('expMin', v === 0 ? '' : String(v))}
          formatLabel={(v) => v === 0 ? 'Tất cả' : `${v} năm`}
        />
      </div>

      {/* Location dropdown */}
      <div className="flex flex-col gap-2">
        <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Địa điểm</label>
        <select
          value={values.location}
          onChange={(e) => onChange('location', e.target.value)}
          className="w-full px-3 py-2 rounded-xl bg-slate-700/60 border border-slate-600/50 text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 focus:border-indigo-500/50 transition-all appearance-none cursor-pointer"
        >
          <option value="">Tất cả thành phố</option>
          {locations.map((loc) => (
            <option key={loc} value={loc}>{loc}</option>
          ))}
        </select>
      </div>

      {/* Industry dropdown */}
      <div className="flex flex-col gap-2">
        <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Ngành nghề</label>
        <select
          value={values.industry}
          onChange={(e) => onChange('industry', e.target.value)}
          className="w-full px-3 py-2 rounded-xl bg-slate-700/60 border border-slate-600/50 text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 focus:border-indigo-500/50 transition-all appearance-none cursor-pointer"
        >
          <option value="">Tất cả ngành</option>
          {industries.map((ind) => (
            <option key={ind} value={ind}>{ind}</option>
          ))}
        </select>
      </div>

      {/* Remote toggle */}
      <div className="flex flex-col gap-2">
        <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Hình thức</label>
        <div className="flex gap-2">
          {[
            { val: '', label: 'Tất cả' },
            { val: 'true', label: 'Remote' },
            { val: 'false', label: 'On-site' },
          ].map((opt) => (
            <button
              key={opt.val}
              onClick={() => onChange('remote', opt.val)}
              className={`flex-1 text-xs py-1.5 rounded-lg border transition-all font-medium ${
                values.remote === opt.val
                  ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-300'
                  : 'bg-slate-700/40 border-slate-600/30 text-slate-400 hover:text-slate-300'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Status */}
      <div className="flex flex-col gap-2">
        <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Trạng thái</label>
        <div className="flex gap-1.5">
          {[
            { val: '', label: 'Tất cả', icon: '' },
            { val: 'active', label: 'Active', icon: '●' },
            { val: 'pending', label: 'Pending', icon: '○' },
            { val: 'hired', label: 'Hired', icon: '◉' },
          ].map((opt) => (
            <button
              key={opt.val}
              onClick={() => onChange('status', opt.val)}
              className={`flex-1 text-xs py-1.5 rounded-lg border transition-all font-medium ${
                values.status === opt.val
                  ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-300'
                  : 'bg-slate-700/40 border-slate-600/30 text-slate-400 hover:text-slate-300'
              }`}
            >
              {opt.icon && <span className={opt.val === 'active' ? 'text-emerald-400' : opt.val === 'hired' ? 'text-blue-400' : 'text-amber-400'}>{opt.icon} </span>}
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Star rating */}
      <div className="flex flex-col gap-2">
        <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Đánh giá tối thiểu</label>
        <StarRating value={ratingVal} onChange={(v) => onChange('ratingMin', v === 0 ? '' : String(v))} />
      </div>

      {/* Title search */}
      <div className="flex flex-col gap-2">
        <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Chức danh</label>
        <input
          type="text"
          value={values.titleSearch}
          onChange={(e) => onChange('titleSearch', e.target.value)}
          placeholder="VD: Senior, Lead…"
          className="w-full px-3 py-2 rounded-xl bg-slate-700/60 border border-slate-600/50 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 focus:border-indigo-500/50 transition-all"
        />
      </div>

      {/* Skill search */}
      <div className="flex flex-col gap-2">
        <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Kỹ năng</label>
        <input
          type="text"
          value={values.skillSearch}
          onChange={(e) => onChange('skillSearch', e.target.value)}
          placeholder="VD: React, Python…"
          className="w-full px-3 py-2 rounded-xl bg-slate-700/60 border border-slate-600/50 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 focus:border-indigo-500/50 transition-all"
        />
      </div>

      {/* Active filter pills */}
      {hasFilters && (
        <div className="flex flex-wrap gap-1.5 pt-3 border-t border-slate-700/50">
          {values.salaryMax && values.salaryMax !== '10000' && (
            <span className="filter-pill">≤ ${values.salaryMax}</span>
          )}
          {values.location && <span className="filter-pill">📍 {values.location}</span>}
          {values.expMin && <span className="filter-pill">≥ {values.expMin} năm</span>}
          {values.industry && <span className="filter-pill">{values.industry}</span>}
          {values.remote && <span className="filter-pill">{values.remote === 'true' ? 'Remote' : 'On-site'}</span>}
          {values.status && <span className="filter-pill">{values.status}</span>}
          {values.ratingMin && <span className="filter-pill">★ {values.ratingMin}+</span>}
          {values.titleSearch && <span className="filter-pill">{values.titleSearch}</span>}
          {values.skillSearch && <span className="filter-pill">{values.skillSearch}</span>}
        </div>
      )}
    </aside>
  )
}

// ─── Tab definitions ──────────────────────────────────────────────────────────

const TABS: { id: TabId; label: string; icon: string }[] = [
  { id: 'hybrid', label: 'Tìm kiếm nâng cao', icon: '🔎' },
  { id: 'agent', label: 'AI Agent', icon: '🤖' },
]

// ─── Derived constants ────────────────────────────────────────────────────────

const LOCATIONS = [...new Set(mockCVs.map((cv) => cv.location))].sort() as string[]
const INDUSTRIES = [...new Set(mockCVs.map((cv) => cv.industry))].sort() as string[]

// ─── Agent natural-language filter parser ─────────────────────────────────────

interface ParsedAgentQuery {
  textQuery: string
  filters: FilterClause[]
}

const LOCATION_MAP: Record<string, string> = {
  'hà nội': 'Hà Nội', 'hn': 'Hà Nội', 'hanoi': 'Hà Nội',
  'hồ chí minh': 'TP.HCM', 'hcm': 'TP.HCM', 'tp hcm': 'TP.HCM', 'tp.hcm': 'TP.HCM', 'sài gòn': 'TP.HCM',
  'đà nẵng': 'Đà Nẵng', 'da nang': 'Đà Nẵng',
  'cần thơ': 'Cần Thơ', 'can tho': 'Cần Thơ',
  'hải phòng': 'Hải Phòng', 'hai phong': 'Hải Phòng',
  'remote': 'Remote',
}

function parseAgentFilters(raw: string): ParsedAgentQuery {
  let text = raw.toLowerCase()
  const leaves: FilterClause[] = []

  const salaryRange = /(?:lương|luong|salary)\s+(?:từ|tu|from)\s+(\d+)\s*(?:\$|usd|vnd|k)?\s+(?:đến|den|to)\s+(\d+)\s*(?:\$|usd|vnd|k)?/i.exec(text)
  if (salaryRange) {
    leaves.push({ type: 'leaf', field: 'salary', operator: 'gte', value: Number(salaryRange[1]) })
    leaves.push({ type: 'leaf', field: 'salary', operator: 'lte', value: Number(salaryRange[2]) })
    text = text.replace(salaryRange[0], '')
  }

  const salaryMax = /(?:lương|luong|salary)\s*(?:dưới|duoi|below|tối đa|toi da|không quá|khong qua|under|<=|<)\s*(\d+)\s*(?:\$|usd|vnd|k)?/i.exec(text)
  if (salaryMax && !salaryRange) {
    leaves.push({ type: 'leaf', field: 'salary', operator: 'lte', value: Number(salaryMax[1]) })
    text = text.replace(salaryMax[0], '')
  }

  const salaryMin = /(?:lương|luong|salary)\s*(?:trên|tren|above|tối thiểu|toi thieu|ít nhất|it nhat|>=|>)\s*(\d+)\s*(?:\$|usd|vnd|k)?/i.exec(text)
  if (salaryMin && !salaryRange) {
    leaves.push({ type: 'leaf', field: 'salary', operator: 'gte', value: Number(salaryMin[1]) })
    text = text.replace(salaryMin[0], '')
  }

  const expOver = /(?:kinh nghiệm|kinh nghiem|kn|exp(?:erience)?)\s*(?:trên|tren|over|>=|>)\s*(\d+)\s*(?:năm|nam|y|yrs?)?/i.exec(text)
  if (expOver) {
    leaves.push({ type: 'leaf', field: 'experience', operator: 'gte', value: Number(expOver[1]) })
    text = text.replace(expOver[0], '')
  }

  const expMin = /(?:ít nhất|it nhat|tối thiểu|toi thieu|at least|>=)\s*(\d+)\s*(?:năm|nam|y|yrs?)/i.exec(text)
  if (expMin && !expOver) {
    leaves.push({ type: 'leaf', field: 'experience', operator: 'gte', value: Number(expMin[1]) })
    text = text.replace(expMin[0], '')
  }
  const expExact = /(\d+)\s*(?:năm|nam|y|yrs?)\s+(?:kinh nghiệm|kinh nghiem|kn|exp)/i.exec(text)
  if (expExact && !expOver && !expMin) {
    leaves.push({ type: 'leaf', field: 'experience', operator: 'gte', value: Number(expExact[1]) })
    text = text.replace(expExact[0], '')
  }

  const locKeys = Object.keys(LOCATION_MAP).sort((a, b) => b.length - a.length)
  const locPattern = new RegExp(
    `(?:ở\\s+|tại\\s+|o\\s+|tai\\s+|in\\s+|at\\s+)?(${locKeys.map(k => k.replace(/\./g, '\\.')).join('|')})`,
    'i',
  )
  const locMatch = locPattern.exec(text)
  if (locMatch) {
    const locRaw = (locMatch[1] ?? '').trim().toLowerCase()
    const mapped = LOCATION_MAP[locRaw]
    if (mapped) {
      leaves.push({ type: 'leaf', field: 'location', operator: 'eq', value: mapped })
      text = text.replace(locMatch[0], '')
    }
  }

  const industryMatch = /(?:ngành|nganh|lĩnh vực|linh vuc|industry)\s+([\p{L}\s]+?)(?:\s*[,.]|\s+(?:lương|luong|salary|kinh nghiệm|kn|exp|ở|tại|có|biết)|$)/iu.exec(text)
  if (industryMatch) {
    const rawInd = industryMatch[1]!.trim()
    const matched = INDUSTRIES.find((ind) => ind.toLowerCase() === rawInd.toLowerCase())
    if (matched) {
      leaves.push({ type: 'leaf', field: 'industry', operator: 'eq', value: matched })
      text = text.replace(industryMatch[0], industryMatch[0].replace(industryMatch[1]!, ''))
    }
  }

  const ratingMatch = /(?:đánh giá|danh gia|rating)\s*(?:>=|≥|từ|tu|trên|tren|at least)?\s*(\d+)\s*(?:sao|star)?|(?:(\d+)\s*(?:sao|star))/i.exec(text)
  if (ratingMatch) {
    const val = Number(ratingMatch[1] ?? ratingMatch[2])
    if (val >= 1 && val <= 5) {
      leaves.push({ type: 'leaf', field: 'rating', operator: 'gte', value: val })
      text = text.replace(ratingMatch[0], '')
    }
  }

  const statusMatch = /(?:trạng thái|trang thai|status)\s+(active|pending|hired)|\b(đang tìm|dang tim|đã tuyển|da tuyen|chờ duyệt|cho duyet)\b/i.exec(text)
  if (statusMatch) {
    const raw = (statusMatch[1] ?? statusMatch[2] ?? '').toLowerCase()
    const statusMap: Record<string, string> = {
      'active': 'active', 'đang tìm': 'active', 'dang tim': 'active',
      'pending': 'pending', 'chờ duyệt': 'pending', 'cho duyet': 'pending',
      'hired': 'hired', 'đã tuyển': 'hired', 'da tuyen': 'hired',
    }
    const mapped = statusMap[raw]
    if (mapped) {
      leaves.push({ type: 'leaf', field: 'status', operator: 'eq', value: mapped })
      text = text.replace(statusMatch[0], '')
    }
  }

  const textQuery = text
    .replace(/\b(tìm|tim|kiếm|kiem|cần|can|cho tôi|cho toi|giúp tôi|giup toi|muốn|muon|hãy|hay|giới thiệu|gioi thieu|ứng viên|ung vien)\b/gi, '')
    .replace(/[$<>]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()

  const finalText = textQuery || (leaves.length > 0 ? 'developer' : raw)
  const filters: FilterClause[] = leaves.length > 1 ? [{ type: 'and', children: leaves }] : leaves
  return { textQuery: finalText, filters }
}

// ─── buildFilters helper ──────────────────────────────────────────────────────

function buildFilters(f: FilterValues): FilterClause[] {
  const leaves: FilterClause[] = []
  if (f.salaryMin !== '') leaves.push({ type: 'leaf', field: 'salary', operator: 'gte', value: Number(f.salaryMin) })
  if (f.salaryMax !== '') leaves.push({ type: 'leaf', field: 'salary', operator: 'lte', value: Number(f.salaryMax) })
  if (f.location !== '') leaves.push({ type: 'leaf', field: 'location', operator: 'eq', value: f.location })
  if (f.expMin !== '') leaves.push({ type: 'leaf', field: 'experience', operator: 'gte', value: Number(f.expMin) })
  if (f.industry !== '') leaves.push({ type: 'leaf', field: 'industry', operator: 'eq', value: f.industry })
  if (f.remote !== '') leaves.push({ type: 'leaf', field: 'remote', operator: 'eq', value: f.remote === 'true' })
  if (f.status !== '') leaves.push({ type: 'leaf', field: 'status', operator: 'eq', value: f.status })
  if (f.ratingMin !== '') leaves.push({ type: 'leaf', field: 'rating', operator: 'gte', value: Number(f.ratingMin) })
  if (f.titleSearch !== '') leaves.push({ type: 'leaf', field: 'title', operator: 'contains', value: f.titleSearch })
  if (f.skillSearch !== '') leaves.push({ type: 'leaf', field: 'skillsText', operator: 'contains', value: f.skillSearch })
  return leaves.length > 1 ? [{ type: 'and', children: leaves }] : leaves
}

// ─── Filter → breadcrumb label ────────────────────────────────────────────────

function filterToLabel(key: string, val: string): string {
  switch (key) {
    case 'salaryMax': return `Lương ≤ $${val}`
    case 'salaryMin': return `Lương ≥ $${val}`
    case 'location': return val
    case 'expMin': return `${val}+ năm KN`
    case 'industry': return val
    case 'remote': return val === 'true' ? 'Remote' : 'On-site'
    case 'status': return val
    case 'ratingMin': return `${val}★+`
    case 'titleSearch': return `"${val}"`
    case 'skillSearch': return val
    default: return val
  }
}

// ─── Main App ─────────────────────────────────────────────────────────────────

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('hybrid')

  // ── Engines + adapters ─────────────────────────────────────
  const kwAdapter = useMemo(() => new InMemoryAdapter<IndexedCV>('id'), [])
  const scAdapter = useMemo(() => new InMemoryAdapter<IndexedCV>('id'), [])

  const kwEngine = useMemo(
    () =>
      new KeywordEngine<IndexedCV>(CV_SCHEMA, kwAdapter, {
        idField: 'id',
        facetFields: ['location'],
        contextWindow: 60,
      }),
    [kwAdapter],
  )

  const scEngine = useMemo(
    () => new ScanEngine<IndexedCV>(scAdapter),
    [scAdapter],
  )

  const agentEngine = useMemo(
    () =>
      new AgentEngine<IndexedCV>({
        keywordEngine: kwEngine,
        scanEngine: scEngine,
        idExtractor: (doc) => doc.id,
        classifier: new QueryClassifier(),
        rewriter: new LLMRewriter(
          new OllamaProvider({ modelName: 'llama3.2:1b' }),
          { systemPrompt: 'Bạn là chuyên gia tuyển dụng. Mọi chức danh hãy ưu tiên từ khóa tiếng Anh.' },
        ),
        systemPrompt: 'Bạn là chuyên gia tuyển dụng. Mọi chức danh hãy ưu tiên từ khóa tiếng Anh.',
      }),
    [kwEngine, scEngine],
  )

  // ── Indexing state (agent tab + incremental mode) ──────────
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let active = true
    void Promise.all([
      kwAdapter.insert(indexedCVs),
      scAdapter.insert(indexedCVs),
    ]).then(() => kwEngine.index(indexedCVs)).then(() => {
      if (active) setReady(true)
    })
    return () => { active = false }
  }, [kwAdapter, scAdapter, kwEngine])

  // ── Server health status (hybrid tab) ──────────────────────
  const [serverStatus, setServerStatus] = useState<ServerStatus>('checking')

  useEffect(() => {
    let disposed = false
    const poll = async (): Promise<void> => {
      try {
        const res = await fetch('/api/health')
        if (disposed) return
        if (res.ok) {
          const data = await res.json() as { status: 'ready' | 'warming_up' }
          setServerStatus(data.status)
          if (data.status !== 'ready') setTimeout(() => { void poll() }, 2000)
        } else {
          setServerStatus('error')
        }
      } catch {
        if (!disposed) {
          setServerStatus('error')
          setTimeout(() => { void poll() }, 3000)
        }
      }
    }
    void poll()
    return () => { disposed = true }
  }, [])

  // ── Tab 1: Hybrid state ────────────────────────────────────
  const [hybridQuery, setHybridQuery] = useState('')
  const [filters, setFilters] = useState<FilterValues>(EMPTY_FILTERS)
  const [hybridResults, setHybridResults] = useState<IResult<IndexedCV> | null>(null)
  const [hybridLoading, setHybridLoading] = useState(false)
  const kwInputRef = useRef<HTMLInputElement>(null)

  // Incremental search state
  const [incrementalMode, setIncrementalMode] = useState(false)
  const [lastResults, setLastResults] = useState<IndexedCV[]>([])
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbLayer[]>([])
  const breadcrumbIdRef = useRef(0)

  const { history, addEntry, clearHistory } = useSearchHistory({ maxItems: 8 })

  const hasFilters = Object.values(filters).some((v) => v !== '')

  const handleFilterChange = useCallback(
    <K extends keyof FilterValues>(key: K, value: FilterValues[K]) => {
      setFilters((prev) => ({ ...prev, [key]: value }))
    },
    [],
  )

  const clearFilters = useCallback(() => {
    setFilters(EMPTY_FILTERS)
    setBreadcrumbs([])
    setLastResults([])
  }, [])

  const handleKwSubmit = useCallback(
    (q: string) => { if (q.trim()) addEntry(q.trim()) },
    [addEntry],
  )

  // Breadcrumb removal — re-run search from that point
  const handleBreadcrumbRemove = useCallback((id: number) => {
    setBreadcrumbs((prev) => prev.filter((b) => b.id <= id).slice(0, -1))
    // Reset lastResults to force recompute
    setLastResults([])
  }, [])

  // Hybrid search — incremental path uses in-browser engine, normal path calls server API
  useEffect(() => {
    const hasKw = hybridQuery.trim() !== ''
    const hasF = Object.values(filters).some((v) => v !== '')
    if (!hasKw && !hasF) {
      setHybridResults(null)
      return
    }
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setHybridLoading(true)
      const builtFilters = buildFilters(filters)

      try {
        let result: IResult<IndexedCV>

        if (incrementalMode && lastResults.length > 0) {
          // Incremental: in-browser sub-engine on the narrowed result set
          if (!ready) { setHybridLoading(false); return }
          const tmpAdapter = new InMemoryAdapter<IndexedCV>('id')
          await tmpAdapter.insert(lastResults)

          if (hasKw) {
            const tmpKw = new KeywordEngine<IndexedCV>(CV_SCHEMA, tmpAdapter, { idField: 'id', contextWindow: 60 })
            await tmpKw.index(lastResults)
            result = await tmpKw.search({
              raw: hybridQuery,
              pagination: { type: 'offset', page: 0, size: 50 },
              options: { highlight: true },
              ...(builtFilters.length > 0 ? { filters: builtFilters } : {}),
            })
          } else {
            const tmpSc = new ScanEngine<IndexedCV>(tmpAdapter)
            await tmpSc.index(lastResults)
            result = await tmpSc.search({
              raw: '',
              filters: builtFilters,
              pagination: { type: 'offset', page: 0, size: 50 },
            })
          }
        } else {
          // Normal: call server API
          if (serverStatus !== 'ready') { setHybridLoading(false); return }
          const endpoint = hasKw ? '/api/search' : '/api/scan'
          const payload = hasKw
            ? { q: hybridQuery, page: 0, size: 50, ...(builtFilters.length > 0 ? { filters: builtFilters } : {}) }
            : { filters: builtFilters, page: 0, size: 50 }

          const resp = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: controller.signal,
          })
          if (controller.signal.aborted) return

          if (resp.status === 503) {
            setServerStatus('warming_up')
            setHybridLoading(false)
            return
          }
          if (!resp.ok) throw new Error(`Search API returned ${resp.status}`)
          result = await resp.json() as IResult<IndexedCV>
        }

        if (!controller.signal.aborted) {
          setHybridResults(result)
          setHybridLoading(false)

          // Save results for incremental mode
          if (incrementalMode && result.hits.length > 0) {
            setLastResults(result.hits.map((h) => h.doc))
            // Add breadcrumb for the active filter/query
            const activeFilterEntries = Object.entries(filters).filter(([, v]) => v !== '')
            const label = hasKw
              ? hybridQuery
              : activeFilterEntries.map(([k, v]) => filterToLabel(k, v)).join(' + ')
            if (label) {
              const newId = ++breadcrumbIdRef.current
              setBreadcrumbs((prev) => [...prev, { id: newId, label, resultCount: result.hits.length }])
            }
          }
        }
      } catch {
        if (!controller.signal.aborted) setHybridLoading(false)
      }
    }, 250)
    return () => { clearTimeout(timer); controller.abort() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, serverStatus, hybridQuery, filters, incrementalMode])

  // Reset incremental state when toggling off
  const handleIncrementalToggle = useCallback((v: boolean) => {
    setIncrementalMode(v)
    if (!v) {
      setLastResults([])
      setBreadcrumbs([])
    }
  }, [])

  // ── Tab 2: Agent state ─────────────────────────────────────
  const [agentQuery, setAgentQuery] = useState('')
  const [agentResults, setAgentResults] = useState<IResult<IndexedCV> | null>(null)
  const [agentLoading, setAgentLoading] = useState(false)
  const [ollamaStatus, setOllamaStatus] = useState<OllamaStatus>('checking')

  useEffect(() => {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 3000)
    fetch('http://localhost:11434/api/tags', { signal: controller.signal })
      .then((r) => { clearTimeout(timeoutId); setOllamaStatus(r.ok ? 'online' : 'offline') })
      .catch(() => { clearTimeout(timeoutId); setOllamaStatus('offline') })
    return () => { clearTimeout(timeoutId); controller.abort() }
  }, [])

  const [parsedAgentFilters, setParsedAgentFilters] = useState<FilterClause[]>([])
  const [parsedTextQuery, setParsedTextQuery] = useState('')

  useEffect(() => {
    if (!ready || agentQuery.trim() === '') { setAgentResults(null); return }
    const controller = new AbortController()
    const timer = setTimeout(() => {
      setAgentLoading(true)
      const { textQuery, filters: agentFilters } = parseAgentFilters(agentQuery)
      setParsedAgentFilters(agentFilters)
      setParsedTextQuery(textQuery)

      const searchPayload = {
        raw: textQuery,
        pagination: { type: 'offset' as const, page: 0, size: 50 },
        ...(agentFilters.length > 0 ? { filters: agentFilters } : {}),
      }

      void agentEngine
        .search(searchPayload)
        .then((res) => { if (!controller.signal.aborted) { setAgentResults(res); setAgentLoading(false) } })
        .catch(() => { if (!controller.signal.aborted) setAgentLoading(false) })
    }, 400)
    return () => { clearTimeout(timer); controller.abort() }
  }, [ready, agentQuery, agentEngine])

  // ── Suggestions ────────────────────────────────────────────
  const KW_SUGGESTIONS = ['React senior', 'Python backend', 'TypeScript', 'Node.js', 'Machine Learning', 'DevOps']
  const AGENT_SUGGESTIONS = [
    'Tìm dev frontend ở HN lương dưới 2000',
    'Senior React ngành IT 4 sao trở lên',
    'Backend Python ít nhất 5 năm đang tìm việc',
    'Ngành Finance ở Đà Nẵng lương trên 3000',
    'DevOps Kubernetes ở Hồ Chí Minh remote',
  ]

  // ── Derived labels ─────────────────────────────────────────
  const hasKw = hybridQuery.trim() !== ''
  const isHybrid = hasKw && hasFilters
  const hybridStreamLabel = isHybrid
    ? 'Hybrid (BM25 + Scan)'
    : hasKw
      ? 'Stream 1 — BM25'
      : 'Stream 2 — Scan'

  // Max score for normalization
  const hybridMaxScore = hybridResults?.hits?.[0]?.score ?? 1
  const agentMaxScore = agentResults?.hits?.[0]?.score ?? 1

  return (
    <div className="min-h-screen bg-slate-900 flex flex-col text-slate-100">
      {/* ── Header ─────────────────────────────────────────────── */}
      <header className="bg-slate-900/80 backdrop-blur-xl border-b border-slate-700/50 sticky top-0 z-30">
        <div className="max-w-[1440px] mx-auto px-6 py-3 flex items-center gap-5">
          <div className="flex items-center gap-2.5 flex-shrink-0">
            <div className="w-8 h-8 rounded-lg bg-indigo-500 flex items-center justify-center text-white text-sm font-bold shadow-lg shadow-indigo-500/20">K</div>
            <div>
              <div className="font-bold text-slate-100 text-sm leading-tight tracking-tight">@kevinsearch</div>
              <div className="text-xs text-indigo-400 font-medium leading-tight">playground</div>
            </div>
          </div>

          {/* Tab buttons */}
          <nav className="flex gap-1 bg-slate-800/80 rounded-xl p-1 border border-slate-700/50">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`text-xs px-4 py-2 rounded-lg font-medium transition-all duration-200 ${
                  activeTab === tab.id
                    ? 'bg-indigo-500 text-white shadow-lg shadow-indigo-500/20'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-700/50'
                }`}
              >
                {tab.icon} {tab.label}
              </button>
            ))}
          </nav>

          <div className="flex-1" />

          {/* Status */}
          <div className="hidden sm:flex items-center gap-2 flex-shrink-0 bg-slate-800/60 rounded-lg px-3 py-1.5 border border-slate-700/50">
            <span className={`w-2 h-2 rounded-full ${
              activeTab === 'hybrid'
                ? serverStatus === 'ready' ? 'bg-emerald-400 shadow-sm shadow-emerald-400/50' : serverStatus === 'error' ? 'bg-red-400' : 'bg-amber-400 animate-pulse'
                : ready ? 'bg-emerald-400 shadow-sm shadow-emerald-400/50' : 'bg-amber-400 animate-pulse'
            }`} />
            <span className="text-xs text-slate-400 font-medium">
              {activeTab === 'hybrid'
                ? serverStatus === 'ready' ? `${indexedCVs.length} CVs` : serverStatus === 'error' ? 'Server offline' : 'Loading…'
                : ready ? `${mockCVs.length} CVs` : 'Indexing…'}
            </span>
          </div>
        </div>
      </header>

      {/* ── Main content ───────────────────────────────────────── */}
      <main className="flex-1 max-w-[1440px] mx-auto w-full px-6 py-6">

        {/* ═══════════════════════════════════════════════════
            TAB 1 — HYBRID SEARCH
            ═══════════════════════════════════════════════════ */}
        {activeTab === 'hybrid' && (
          <div className="flex gap-6 items-start tab-enter">

            {/* ── Sidebar ──────────────────────────────────── */}
            <div className="w-72 flex-shrink-0">
              <FilterSidebar
                values={filters}
                onChange={handleFilterChange}
                onClear={clearFilters}
                hasFilters={hasFilters}
                locations={LOCATIONS}
                industries={INDUSTRIES}
                incrementalMode={incrementalMode}
                onIncrementalToggle={handleIncrementalToggle}
                breadcrumbs={breadcrumbs}
                onBreadcrumbRemove={handleBreadcrumbRemove}
              />
            </div>

            {/* ── Main ─────────────────────────────────────── */}
            <div className="flex-1 min-w-0">
              {/* Floating SearchBox */}
              <div className="mb-6">
                <SearchBox
                  onQueryChange={setHybridQuery}
                  onSubmit={handleKwSubmit}
                  debounceMs={250}
                  placeholder={
                    serverStatus === 'ready'
                      ? 'Tìm theo kỹ năng, vị trí, tên… (VD: React, Python, senior)'
                      : serverStatus === 'error'
                        ? '⚠️  Server không khả dụng — chạy: pnpm dev'
                        : '⏳ Đang khởi động server…'
                  }
                >
                  {({ value, onChange, onClear, inputProps }) => (
                    <div className="relative group">
                      <div className="absolute inset-y-0 left-4 flex items-center pointer-events-none">
                        <svg className="w-4.5 h-4.5 text-slate-500 group-focus-within:text-indigo-400 transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                        </svg>
                      </div>
                      <input
                        ref={kwInputRef}
                        value={value}
                        onChange={onChange}
                        {...inputProps}
                        disabled={serverStatus !== 'ready'}
                        className="w-full pl-11 pr-10 py-3.5 rounded-2xl bg-slate-800/80 border border-slate-700/50 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 focus:border-indigo-500/50 transition-all shadow-xl shadow-slate-900/50 disabled:opacity-50 disabled:cursor-not-allowed"
                      />
                      {value && (
                        <button
                          onClick={onClear}
                          className="absolute inset-y-0 right-4 flex items-center text-slate-500 hover:text-slate-300 transition-colors"
                          aria-label="Xoá tìm kiếm"
                        >
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                          </svg>
                        </button>
                      )}
                    </div>
                  )}
                </SearchBox>
              </div>

              {/* Suggestion chips + history — only once server is ready */}
              {hybridQuery.trim() === '' && serverStatus === 'ready' && (
                <div className="flex flex-wrap items-center gap-2 mb-5">
                  <span className="text-xs text-slate-500">Thử:</span>
                  {KW_SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      onClick={() => { setHybridQuery(s); if (kwInputRef.current) kwInputRef.current.value = s }}
                      className="text-xs px-3 py-1.5 rounded-lg bg-slate-800/60 border border-slate-700/40 text-slate-400 hover:border-indigo-500/40 hover:text-indigo-400 hover:bg-indigo-500/10 transition-all"
                    >
                      {s}
                    </button>
                  ))}
                  {history.length > 0 && (
                    <>
                      <span className="text-slate-700">·</span>
                      {history.slice(0, 3).map((entry) => (
                        <button
                          key={entry.timestamp}
                          onClick={() => { setHybridQuery(entry.query); if (kwInputRef.current) kwInputRef.current.value = entry.query }}
                          className="text-xs px-3 py-1.5 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 hover:border-indigo-500/40 transition-all"
                        >
                          ↻ {entry.query}
                        </button>
                      ))}
                      <button onClick={clearHistory} className="text-xs text-slate-600 hover:text-slate-400 transition-colors">
                        xoá
                      </button>
                    </>
                  )}
                </div>
              )}

              {/* Stats bar */}
              {(hasKw || hasFilters) && !hybridLoading && hybridResults && (
                <div className="flex flex-wrap items-center gap-3 mb-5 bg-slate-800/40 rounded-xl px-4 py-2.5 border border-slate-700/30">
                  <p className="text-sm text-slate-300">
                    <span className="font-bold text-slate-100">{hybridResults.total}</span> kết quả
                    <span className="text-slate-500"> · {hybridResults.metadata.took}ms</span>
                  </p>
                  <span className={`text-xs px-2.5 py-0.5 rounded-md font-medium ${
                    isHybrid ? 'bg-violet-500/20 text-violet-300' : hasKw ? 'bg-indigo-500/20 text-indigo-300' : 'bg-teal-500/20 text-teal-300'
                  }`}>
                    {hybridStreamLabel}
                  </span>
                  {incrementalMode && breadcrumbs.length > 0 && (
                    <span className="text-xs text-slate-500">
                      Tìm trong {lastResults.length} kết quả
                    </span>
                  )}
                </div>
              )}

              {!hasKw && !hasFilters && serverStatus === 'ready' && (
                <div className="flex items-center gap-2 mb-5">
                  <p className="text-sm text-slate-400">
                    Hiển thị <span className="font-semibold text-slate-200">{mockCVs.length}</span> ứng viên
                  </p>
                  <span className="text-slate-700">·</span>
                  <span className="text-xs text-slate-500">gõ từ khoá hoặc dùng bộ lọc bên trái</span>
                </div>
              )}

              {/* Results Bento grid */}
              <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4">
                {serverStatus !== 'ready' && !incrementalMode ? (
                  // Full-area warm-up skeleton (F3)
                  <>
                    <div className="col-span-full flex flex-col items-center justify-center py-10 gap-4">
                      {serverStatus === 'error' ? (
                        <>
                          <span className="text-4xl">⚠️</span>
                          <p className="font-semibold text-red-400">Không thể kết nối đến server</p>
                          <p className="text-xs text-slate-500">Hãy chạy: <code className="bg-slate-700/60 px-1.5 py-0.5 rounded font-mono">pnpm dev</code></p>
                        </>
                      ) : (
                        <>
                          <div className="w-10 h-10 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
                          <div className="text-center">
                            <p className="font-semibold text-slate-200">Hệ thống đang nạp Dữ liệu & Xây dựng Index...</p>
                            <p className="text-sm text-slate-500 mt-1">Thanh tìm kiếm sẽ kích hoạt sau khi sẵn sàng</p>
                          </div>
                        </>
                      )}
                    </div>
                    {serverStatus !== 'error' && Array.from({ length: 9 }).map((_, i) => <SkeletonCard key={i} />)}
                  </>
                ) : hasKw || hasFilters ? (
                  hybridLoading ? (
                    Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} />)
                  ) : hybridResults !== null && hybridResults.hits.length > 0 ? (
                    hybridResults.hits.map((hit, i) => (
                      <CVCard
                        key={i}
                        cv={hit.doc}
                        score={hit.score}
                        maxScore={hybridMaxScore}
                        highlights={hit.highlights}
                        streamLabel={hybridStreamLabel}
                        query={hybridQuery}
                      />
                    ))
                  ) : hybridResults !== null && hybridResults.hits.length === 0 ? (
                    <EmptyState />
                  ) : null
                ) : ready ? (
                  mockCVs.slice(0, 30).map((cv) => <CVCard key={cv.id} cv={cv} />)
                ) : (
                  Array.from({ length: 9 }).map((_, i) => <SkeletonCard key={i} />)
                )}
              </div>

              {/* Show more when browsing all */}
              {!hasKw && !hasFilters && ready && serverStatus === 'ready' && (
                <div className="text-center mt-6">
                  <span className="text-xs text-slate-500">
                    Hiển thị 30 / {mockCVs.length} · Dùng bộ lọc hoặc từ khoá để thu hẹp
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════
            TAB 2 — AI AGENT
            ═══════════════════════════════════════════════════ */}
        {activeTab === 'agent' && (
          <div className="max-w-3xl mx-auto tab-enter">
            {/* Title */}
            <div className="text-center mb-8">
              <div className="inline-flex items-center gap-2 mb-3">
                <span className={`text-3xl ${ollamaStatus === 'online' ? 'ai-pulse' : ''}`}>🤖</span>
              </div>
              <h1 className="text-2xl font-bold text-slate-100 mb-2">Trợ lý AI Tìm kiếm CV</h1>
              <p className="text-sm text-slate-500">Mô tả ứng viên bạn cần bằng ngôn ngữ tự nhiên</p>
            </div>

            {/* Ollama status */}
            <div
              className={`rounded-xl px-4 py-3 mb-6 text-sm flex items-center gap-2.5 border ${
                ollamaStatus === 'online'
                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                  : ollamaStatus === 'offline'
                    ? 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                    : 'bg-slate-800/60 text-slate-400 border-slate-700/50'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full flex-shrink-0 ${
                  ollamaStatus === 'online'
                    ? 'bg-emerald-400 shadow-sm shadow-emerald-400/50'
                    : ollamaStatus === 'offline'
                      ? 'bg-amber-400'
                      : 'bg-slate-500 animate-pulse'
                }`}
              />
              {ollamaStatus === 'checking' && 'Đang kiểm tra Ollama…'}
              {ollamaStatus === 'online' && 'Ollama đang chạy — AI Agent sẵn sàng'}
              {ollamaStatus === 'offline' && (
                <>Ollama offline — chế độ <strong>Classifier-only</strong> (miễn phí)</>
              )}
            </div>

            {/* Agent textarea */}
            <div className="relative mb-5">
              <textarea
                value={agentQuery}
                onChange={(e) => setAgentQuery(e.target.value)}
                placeholder="VD: Tìm dev frontend ở Hà Nội lương dưới 2000, biết React và TypeScript, ít nhất 3 năm kinh nghiệm…"
                rows={4}
                className="w-full px-4 py-4 rounded-2xl bg-slate-800/80 border border-slate-700/50 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-purple-500/50 focus:border-purple-500/50 transition-all shadow-xl shadow-slate-900/50 resize-none leading-relaxed"
              />
              {agentQuery && (
                <button
                  onClick={() => setAgentQuery('')}
                  className="absolute top-4 right-4 text-slate-500 hover:text-slate-300 transition-colors"
                  aria-label="Xoá"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              )}
            </div>

            {/* Suggestion chips */}
            {agentQuery.trim() === '' && (
              <div className="flex flex-wrap items-center gap-2 mb-6">
                <span className="text-xs text-slate-500">Thử hỏi:</span>
                {AGENT_SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    onClick={() => setAgentQuery(s)}
                    className="text-xs px-3 py-1.5 rounded-lg bg-slate-800/60 border border-slate-700/40 text-slate-400 hover:border-purple-500/40 hover:text-purple-400 hover:bg-purple-500/10 transition-all"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}

            {/* Agent stats bar */}
            {agentQuery.trim() !== '' && !agentLoading && agentResults && (
              <div className="flex flex-wrap items-center gap-3 mb-5 bg-slate-800/40 rounded-xl px-4 py-2.5 border border-slate-700/30">
                <p className="text-sm text-slate-300">
                  <span className="font-bold text-slate-100">{agentResults.total}</span> kết quả
                  <span className="text-slate-500"> · {agentResults.metadata.took}ms</span>
                </p>
                <span className="text-xs px-2.5 py-0.5 rounded-md bg-purple-500/20 text-purple-300 font-medium">
                  Stream 3 — AI Agent
                </span>
                {agentResults.metadata.llmExplanation && (
                  <span className="text-xs text-slate-500 italic">{agentResults.metadata.llmExplanation}</span>
                )}
                {/* Parsed filter chips */}
                {parsedAgentFilters.length > 0 && (
                  <div className="flex items-center gap-1.5 flex-wrap w-full mt-1">
                    <span className="text-xs text-slate-500">Đã lọc:</span>
                    {parsedTextQuery !== agentQuery && parsedTextQuery && (
                      <span className="text-xs px-2 py-0.5 bg-purple-500/15 text-purple-300 rounded-md border border-purple-500/20">
                        🔍 &ldquo;{parsedTextQuery}&rdquo;
                      </span>
                    )}
                    {parsedAgentFilters.flatMap((f, i) => {
                      const items: FilterClause[] = f.type === 'and' ? f.children : [f]
                      return items.map((leaf, j) => {
                        if (leaf.type !== 'leaf') return null
                        const label =
                          leaf.field === 'salary'
                            ? leaf.operator === 'lte' ? `lương ≤ $${leaf.value}` : `lương ≥ $${leaf.value}`
                            : leaf.field === 'experience'
                              ? `KN ≥ ${leaf.value} năm`
                              : leaf.field === 'location'
                                ? `📍 ${leaf.value as string}`
                                : leaf.field === 'industry'
                                  ? `${leaf.value as string}`
                                  : leaf.field === 'rating'
                                    ? `★ ≥ ${leaf.value}`
                                    : leaf.field === 'status'
                                      ? `${leaf.value as string}`
                                      : `${leaf.field}: ${leaf.value}`
                        return (
                          <span key={`${i}-${j}`} className="text-xs px-2 py-0.5 bg-amber-500/15 text-amber-300 rounded-md border border-amber-500/20">
                            {label}
                          </span>
                        )
                      })
                    })}
                  </div>
                )}
              </div>
            )}

            {agentQuery.trim() === '' && (
              <div className="flex items-center gap-2 mb-5">
                <p className="text-sm text-slate-400">
                  Hiển thị <span className="font-semibold text-slate-200">{mockCVs.length}</span> ứng viên
                </p>
                <span className="text-slate-700">·</span>
                <span className="text-xs text-slate-500">hỏi bằng ngôn ngữ tự nhiên</span>
              </div>
            )}

            {/* Results grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {agentQuery.trim() !== '' ? (
                agentLoading ? (
                  Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} />)
                ) : agentResults !== null && agentResults.hits.length > 0 ? (
                  agentResults.hits.map((hit, i) => (
                    <CVCard
                      key={i}
                      cv={hit.doc}
                      score={hit.score}
                      maxScore={agentMaxScore}
                      highlights={hit.highlights}
                      streamLabel="Agent score"
                      query={agentQuery}
                    />
                  ))
                ) : agentResults !== null && agentResults.hits.length === 0 ? (
                  <EmptyState />
                ) : null
              ) : ready ? (
                mockCVs.slice(0, 20).map((cv) => <CVCard key={cv.id} cv={cv} />)
              ) : (
                Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} />)
              )}
            </div>
          </div>
        )}
      </main>

      {/* ── Footer ─────────────────────────────────────────────── */}
      <footer className="border-t border-slate-800 bg-slate-900/80 backdrop-blur-sm">
        <div className="max-w-[1440px] mx-auto px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex items-center gap-3">
            <span className="font-medium text-slate-400">@kevinsearch</span>
            <span className="text-slate-700">·</span>
            <span>{activeTab === 'hybrid' ? 'Hybrid Search (Stream 1+2)' : 'AI Agent (Stream 3)'}</span>
            <span className="text-slate-700">·</span>
            <span>{activeTab === 'hybrid' ? 'SQLiteAdapter (server)' : 'InMemoryAdapter'}</span>
          </div>
          <div className="flex items-center gap-3">
            <span>200 CV mẫu</span>
            <span className="text-slate-700">·</span>
            <a
              href="https://github.com/kevinthi/kevinsearch"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-indigo-400 transition-colors"
            >
              GitHub ↗
            </a>
          </div>
        </div>
      </footer>
    </div>
  )
}
