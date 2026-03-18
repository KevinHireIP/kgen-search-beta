import { type CSSProperties, type HTMLAttributes, type ReactElement } from 'react'

// NOTE: No `'use client'` — this is a pure render component with no hooks or DOM state.

// ─────────────────────────────────────────────────────────────
// Sanitizer (XSS-safe whitelist approach)
// ─────────────────────────────────────────────────────────────

/**
 * Sanitizes a highlight string produced by the search engine.
 *
 * Security model:
 * - HTML-escape the ENTIRE input first (neutralises all injection vectors)
 * - Un-escape ONLY `<mark>` and `</mark>` — the only tags we trust
 * - All other HTML remains entity-escaped and renders as text
 *
 * This is safe for `dangerouslySetInnerHTML` because after transformation
 * the only executable HTML is `<mark>...</mark>`, which has no event handlers,
 * no src/href, and no script/style surface.
 */
export function sanitizeHighlight(raw: string): string {
  // Step 1 — entity-escape the full string
  const escaped = raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')

  // Step 2 — restore only <mark> and </mark>
  return escaped
    .replace(/&lt;mark&gt;/gi, '<mark>')
    .replace(/&lt;\/mark&gt;/gi, '</mark>')
}

// ─────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────

export interface SearchHighlightProps
  extends Omit<HTMLAttributes<HTMLSpanElement>, 'children' | 'dangerouslySetInnerHTML'> {
  /**
   * The text to render, optionally containing `<mark>` tags that wrap
   * highlighted match regions produced by the search engine
   * (e.g. `"foo <mark>bar</mark> baz"`).
   *
   * All HTML other than `<mark>` / `</mark>` is entity-escaped before
   * rendering — this component is safe against XSS. See `sanitizeHighlight`.
   */
  text: string
  /**
   * Override the wrapper element tag. Default: `"span"`.
   * Whatever the consumer provides, the container will have
   * `dangerouslySetInnerHTML` applied with the sanitized content.
   */
  as?: keyof HTMLElementTagNameMap
  /**
   * Optional additional className for the wrapper element.
   * (Consumer may use this for typography — the component itself adds no styles.)
   */
  className?: string
  /** Optional style — forwarded to the wrapper element. */
  style?: CSSProperties
}

// ─────────────────────────────────────────────────────────────
// Component
// ─────────────────────────────────────────────────────────────

/**
 * `SearchHighlight` — XSS-safe highlighted text renderer.
 *
 * Renders engine-produced highlight strings (text containing `<mark>` tags)
 * safely in React.
 *
 * Security: uses `dangerouslySetInnerHTML` ONLY after whitelist sanitization.
 * The sanitizer entity-escapes all HTML, then restores only `<mark>`/`</mark>`.
 * No other HTML passes through.
 *
 * Architecture rules enforced:
 * - `dangerouslySetInnerHTML` is the ONLY permitted usage point in this library
 * - Sanitizer is exported separately so it can be tested in isolation
 * - NO CSS, NO Tailwind classes (headless pattern)
 * - No `'use client'` needed — pure render with no hooks
 *
 * @example
 * ```tsx
 * // Engine returns: "The quick <mark>brown</mark> fox"
 * <SearchHighlight text={hit.highlights?.title?.[0] ?? String(hit.doc.title)} />
 * // Renders: The quick <mark>brown</mark> fox
 * // With CSS: mark { background: yellow; font-weight: bold; }
 * ```
 */
export function SearchHighlight({
  text,
  as: Tag = 'span',
  className,
  style,
  ...rest
}: SearchHighlightProps): ReactElement {
  const safeHtml = sanitizeHighlight(text)

  return (
    // eslint-disable-next-line react/no-danger
    <Tag
      {...rest}
      className={className}
      style={style}
      // This is the ONLY permitted dangerouslySetInnerHTML call in this library.
      // `safeHtml` is always produced by `sanitizeHighlight` which whitelists
      // only <mark>...</mark>. See sanitizeHighlight() above.
      dangerouslySetInnerHTML={{ __html: safeHtml }}
    />
  )
}
