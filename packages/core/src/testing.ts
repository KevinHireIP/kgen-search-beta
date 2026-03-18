/**
 * @kevinsearch/core/testing — Test utilities for engine contract validation.
 *
 * This module is NOT part of the main barrel (`@kevinsearch/core`).
 * Import via the subpath: `import { runEngineContractTests } from '@kevinsearch/core/testing'`
 *
 * It depends on `vitest` — only use in test files.
 */
export { runEngineContractTests } from './__tests__/contractTests.js'
export type { ContractFixtures } from './__tests__/contractTests.js'
