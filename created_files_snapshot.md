# One-time snapshot of created files (for external AI cross-check)

This file aggregates the code for selected files created during Phase 0 scaffold. Each section lists the file path followed by its contents in a fenced code block. Use this to cross-check with external tools.

---

## File: package.json

```json
{
  "name": "@kevinsearch/workspace",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "description": "@kevinsearch monorepo — Universal TypeScript Search Library",
  "packageManager": "pnpm@10.31.0",
  "engines": {
    "node": ">=20",
    "pnpm": ">=9"
  },
  "scripts": {
    "build": "turbo run build",
    "test": "turbo run test",
    "typecheck": "turbo run typecheck",
    "lint": "turbo run lint",
    "clean": "turbo run clean && rm -rf node_modules",
    "changeset": "changeset",
    "version-packages": "changeset version",
    "release": "turbo run build && changeset publish"
  },
  "devDependencies": {
    "@changesets/cli": "^2.30.0",
    "@typescript-eslint/eslint-plugin": "^8.56.1",
    "@typescript-eslint/parser": "^8.56.1",
    "@vitest/coverage-v8": "^3.2.4",
    "eslint": "^10.0.3",
    "fast-check": "^4.6.0",
    "prettier": "^3.8.1",
    "turbo": "^2.8.14",
    "typescript": "^5.0.0",
    "vitest": "^3.2.4"
  }
}
```

---

## File: pnpm-workspace.yaml

```yaml
packages:
  - "packages/*"
  - "packages/adapters/*"
  - "apps/*"
```

---

## File: tsconfig.base.json

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "lib": [
      "ES2022"
    ],
    "strict": true,
    "exactOptionalPropertyTypes": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true,
    "esModuleInterop": false,
    "skipLibCheck": true,
    "isolatedModules": true
  }
}
```

---

## File: .github/workflows/ci.yml

```yaml
name: CI

on:
  push:
    branches: [main, develop]
  pull_request:
    branches: [main]

jobs:
  ci:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: pnpm/action-setup@v4
        with:
          version: 10

      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: 'pnpm'

      - name: Install dependencies
        run: pnpm install --frozen-lockfile

      - name: Type check
        run: pnpm turbo typecheck

      - name: Lint
        run: pnpm turbo lint

      - name: Build
        run: pnpm turbo build

      - name: Test
        run: pnpm turbo test
```

---

## File: .changeset/config.json

```json
{
  "$schema": "https://unpkg.com/@changesets/config@3.1.3/schema.json",
  "changelog": "@changesets/cli/changelog",
  "commit": false,
  "fixed": [],
  "linked": [],
  "access": "public",
  "baseBranch": "main",
  "updateInternalDependencies": "patch",
  "ignore": ["playground"]
}
```

---

## File: eslint.config.js

```js
// @ts-check
import tseslint from "@typescript-eslint/eslint-plugin"
import tsparser from "@typescript-eslint/parser"
export default [
  {
    files: ["packages/**/src/**/*.ts"],
    plugins: { "@typescript-eslint": tseslint },
    languageOptions: { parser: tsparser },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/explicit-function-return-type": "warn",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "no-console": "warn",
    },
  },
  { ignores: ["**/dist/**","**/node_modules/**","**/coverage/**"] },
]
```

---

## File: vitest.config.ts

```ts
import { defineConfig } from 'vitest/config'
export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      thresholds: { lines: 80 },
    },
  },
})
```

---

## Package: packages/keyword

### File: packages/keyword/package.json

```json
{
  "name": "@kevinsearch/keyword",
  "version": "0.1.0",
  "private": false,
  "sideEffects": false,
  "main": "./dist/index.js",
  "module": "./dist/index.mjs",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "import": "./dist/index.mjs",
      "require": "./dist/index.js",
      "types": "./dist/index.d.ts"
    }
  },
  "scripts": {
    "build": "tsup",
    "test": "vitest run",
    "typecheck": "tsc --noEmit",
    "clean": "rm -rf dist"
  },
  "dependencies": {
    "@kevinsearch/core": "workspace:*"
  },
  "devDependencies": {
    "tsup": "8",
    "typescript": "^5.0.0",
    "vitest": "^3.0.0"
  }
}
```

### File: packages/keyword/tsconfig.json

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "rootDir": "./src",
    "outDir": "./dist"
  },
  "include": [
    "src"
  ]
}
```

### File: packages/keyword/tsup.config.ts

```ts
import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  sourcemap: true,
  clean: true,
  treeshake: true,
})
```

### File: packages/keyword/src/index.ts

```ts
// @kevinsearch/keyword phase 0 skeleton
export {}
```

---

## Package: packages/react

### File: packages/react/package.json

```json
{
  "name": "@kevinsearch/react",
  "version": "0.1.0",
  "private": false,
  "sideEffects": false,
  "main": "./dist/index.js",
  "module": "./dist/index.mjs",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "import": "./dist/index.mjs",
      "require": "./dist/index.js",
      "types": "./dist/index.d.ts"
    }
  },
  "scripts": {
    "build": "tsup",
    "test": "vitest run",
    "typecheck": "tsc --noEmit",
    "clean": "rm -rf dist"
  },
  "dependencies": {
    "@kevinsearch/core": "workspace:*"
  },
  "peerDependencies": {
    "react": ">=17",
    "react-dom": ">=17"
  },
  "devDependencies": {
    "@types/react": "^18.0.0",
    "tsup": "8",
    "typescript": "^5.0.0",
    "vitest": "^3.0.0"
  }
}
```

### File: packages/react/tsconfig.json

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "rootDir": "./src",
    "outDir": "./dist",
    "jsx": "react-jsx",
    "lib": ["ES2022", "DOM"]
  },
  "include": ["src"]
}
```

### File: packages/react/tsup.config.ts

```ts
import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  sourcemap: true,
  clean: true,
  treeshake: true,
})
```

### File: packages/react/src/index.ts

```ts
// @kevinsearch/react — Phase 0 skeleton
export {}
```

---

## Package: packages/core

### File: packages/core/src/index.ts

```ts
// @kevinsearch/core phase 0 skeleton
export {}
```

---

## Package: packages/adapters/memory

### File: packages/adapters/memory/package.json

```json
{
  "name": "@kevinsearch/adapter-memory",
  "version": "0.1.0",
  "private": false,
  "sideEffects": false,
  "main": "./dist/index.js",
  "module": "./dist/index.mjs",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "import": "./dist/index.mjs",
      "require": "./dist/index.js",
      "types": "./dist/index.d.ts"
    }
  },
  "scripts": {
    "build": "tsup",
    "test": "vitest run",
    "typecheck": "tsc --noEmit",
    "clean": "rm -rf dist"
  },
  "dependencies": {
    "@kevinsearch/core": "workspace:*"
  },
  "devDependencies": {
    "tsup": "8",
    "typescript": "^5.0.0",
    "vitest": "^3.0.0"
  }
}
```

### File: packages/adapters/memory/src/index.ts

```ts
// @kevinsearch/adapter-memory phase 0 skeleton
export {}
```

---

## Package: apps/playground

### File: apps/playground/package.json

```json
{
  "name": "playground",
  "version": "0.0.0",
  "private": true,
  "scripts": {
    "start": "tsx src/index.ts",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "@kevinsearch/core": "workspace:*",
    "@kevinsearch/keyword": "workspace:*"
  },
  "devDependencies": {
    "tsx": "^4.0.0",
    "typescript": "^5.0.0"
  }
}
```

### File: apps/playground/tsconfig.json

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "rootDir": "./src",
    "outDir": "./dist",
    "noEmit": true,
    "lib": ["ES2022", "DOM"]
  },
  "include": ["src"]
}
```

### File: apps/playground/src/index.ts

```ts
// @kevinsearch playground — developer sandbox, NOT published
console.log('@kevinsearch playground ready')
```

---

End of snapshot.
