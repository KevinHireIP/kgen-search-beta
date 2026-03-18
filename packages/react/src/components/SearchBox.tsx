'use client'

import {
  type ChangeEvent,
  type FormEvent,
  type InputHTMLAttributes,
  type ReactElement,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'

// ─────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────

export interface SearchBoxRenderProps {
  /** Current value of the search input. */
  value: string
  /** Bind to the <input> onChange handler. */
  onChange: (e: ChangeEvent<HTMLInputElement>) => void
  /** Bind to the <form> onSubmit handler (optional — auto-submits on debounce). */
  onSubmit: (e: FormEvent) => void
  /** Programmatically clear the input. */
  onClear: () => void
  /** Props to spread onto the underlying <input> element (aria-*, role, etc.). */
  inputProps: InputHTMLAttributes<HTMLInputElement>
}

export interface SearchBoxProps {
  /** Current query value (controlled). */
  value?: string
  /** Fires on every debounced change. Use this to drive live search. */
  onQueryChange: (query: string) => void
  /** Fires when the form is explicitly submitted (Enter / submit button). */
  onSubmit?: (query: string) => void
  /** Debounce delay in ms. Default: 300. */
  debounceMs?: number
  /** Placeholder text passed through to inputProps. Default: 'Search…' */
  placeholder?: string
  /**
   * Render-prop — gives full rendering control to the consumer.
   * The component provides ZERO visual styling (headless pattern).
   *
   * @example
   * ```tsx
   * <SearchBox onQueryChange={setQuery}>
   *   {({ value, onChange, onClear, inputProps }) => (
   *     <div>
   *       <input value={value} onChange={onChange} {...inputProps} />
   *       {value && <button onClick={onClear}>✕</button>}
   *     </div>
   *   )}
   * </SearchBox>
   * ```
   */
  children: (props: SearchBoxRenderProps) => ReactElement
}

// ─────────────────────────────────────────────────────────────
// Component
// ─────────────────────────────────────────────────────────────

/**
 * `SearchBox` — Headless search input component.
 *
 * Manages debounced query state and delegates all rendering to the
 * consumer via the `children` render-prop.
 *
 * Architecture rules enforced:
 * - NO CSS, NO Tailwind classes, NO inline styles (headless pattern)
 * - NO engine import — purely a UI state manager
 * - `'use client'` declared: uses useState + useEffect
 *
 * Accessibility: the `inputProps` spread includes `role="searchbox"` and
 * `aria-label` defaults. Consumer can override via spreading their own props
 * after `{...inputProps}`.
 */
export function SearchBox({
  value: controlledValue,
  onQueryChange,
  onSubmit,
  debounceMs = 300,
  placeholder = 'Search…',
  children,
}: SearchBoxProps): ReactElement {
  const [internalValue, setInternalValue] = useState(controlledValue ?? '')
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const onQueryChangeRef = useRef(onQueryChange)
  const onSubmitRef = useRef(onSubmit)
  useEffect(() => { onQueryChangeRef.current = onQueryChange }, [onQueryChange])
  useEffect(() => { onSubmitRef.current = onSubmit }, [onSubmit])

  // Sync controlled value → internal state
  useEffect(() => {
    if (controlledValue !== undefined) {
      setInternalValue(controlledValue)
    }
  }, [controlledValue])

  const handleChange = useCallback((e: ChangeEvent<HTMLInputElement>): void => {
    const newValue = e.target.value
    setInternalValue(newValue)

    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
    }
    timerRef.current = setTimeout(() => {
      onQueryChangeRef.current(newValue)
    }, debounceMs)
  }, [debounceMs])

  // Cleanup timer on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current)
      }
    }
  }, [])

  const handleSubmit = useCallback((e: FormEvent): void => {
    e.preventDefault()
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    onQueryChangeRef.current(internalValue)
    onSubmitRef.current?.(internalValue)
  }, [internalValue])

  const handleClear = useCallback((): void => {
    setInternalValue('')
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    onQueryChangeRef.current('')
  }, [])

  const inputProps: InputHTMLAttributes<HTMLInputElement> = {
    role: 'searchbox',
    'aria-label': placeholder,
    type: 'search',
    autoComplete: 'off',
    autoCorrect: 'off',
    spellCheck: false,
    placeholder,
  }

  return children({
    value: internalValue,
    onChange: handleChange,
    onSubmit: handleSubmit,
    onClear: handleClear,
    inputProps,
  })
}
