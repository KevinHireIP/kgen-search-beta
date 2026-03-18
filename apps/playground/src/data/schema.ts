/**
 * Shared schema, types, and pre-indexed data for all playground demos.
 *
 * IndexedCV extends MockCV with `skillsText` — a plain string version of
 * the `skills: string[]` array. KeywordEngine.index() only processes fields
 * with type 'text' whose value is a plain string; string[] is skipped.
 */

import type { ISchemaMap } from '@kevinsearch/core'
import { mockCVs } from './mockCVs.js'
import type { MockCV } from './mockCVs.js'

export type IndexedCV = MockCV & { skillsText: string }

export const CV_SCHEMA: ISchemaMap = {
  id: { type: 'text', searchable: false },
  name: { type: 'text', searchable: true, boost: 3 },
  title: { type: 'text', searchable: true, boost: 4 },
  skillsText: { type: 'text', searchable: true, boost: 2 },
  location: { type: 'text', searchable: true, boost: 1, filterable: true },
  summary: { type: 'text', searchable: true, boost: 1 },
  industry: { type: 'text', searchable: true, boost: 1, filterable: true },
  experience: { type: 'number', searchable: false, filterable: true },
  salary: { type: 'number', searchable: false, filterable: true },
  rating: { type: 'number', searchable: false, filterable: true },
  remote: { type: 'boolean', searchable: false, filterable: true },
  status: { type: 'text', searchable: false, filterable: true },
  joinedDate: { type: 'text', searchable: false, filterable: true },
}

export const indexedCVs: IndexedCV[] = mockCVs.map((cv) => ({
  ...cv,
  skillsText: cv.skills.join(' '),
}))
