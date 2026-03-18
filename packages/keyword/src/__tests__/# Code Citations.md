# Code Citations

## License: unknown
https://github.com/dalfredostrowski/aptos_first_transaction_typescript/blob/ed316422b29824d716912d1d2035efe796d81016/.local/share/pnpm/store/v3/files/04/70dccc7fdd68b2a105e88a939bf4064c618d1c6bbefb3e2e1817728da9d136de6a51882645dd6db624277f65a7ec40affdd23ea568773b25669fc6a398b1c6

```
## SC Execution Brief — Phase 0 Setup Tasks

> **Scope:** Monorepo scaffold + tooling only. Zero implementation logic. Mỗi task có thể giao riêng lẻ.

---

### TASK-001 — Khởi tạo monorepo root

**Điều kiện tiên quyết:** Node.js ≥ 20, pnpm ≥ 9 đã cài

**Việc làm:**
```bash
mkdir -p "@kevinsearch"
cd "@kevinsearch"
pnpm init
git init
echo "node_modules\ndist\n.turbo\n*.tsbuildinfo" > .gitignore
```

**Tạo file `pnpm-workspace.yaml`:**
```yaml
packages:
  - "packages/*"
  - "packages/adapters/*"
  - "apps/*"
```

**Tạo file `turbo.json`:**
```json
{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**"]
    },
    "test": {
      "dependsOn": ["^build"],
      "cache": false
    },
    "lint": {},
    "typecheck": {
      "dependsOn": ["^build"]
    }
  }
}
```

**Cài dev deps root:**
```bash
pnpm add -D turbo typescript@5 @changesets/cli
```

**Deliverable:** `pnpm-workspace.yaml`, `turbo.json`, root `package.json` với `"private": true`

---

### TASK-002 — TypeScript base config

**Tạo file `tsconfig.base.json` ở root:**
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "lib": ["ES2022"],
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

**Deliverable:** `tsconfig.base.json` ở root

---

### TASK-003 — Tạo thư mục skeleton cho tất cả packages

**Chạy:**
```bash
mkdir -p packages/core/src
mkdir -p packages/keyword/src
mkdir -p packages/scan/src
mkdir -p packages/agent/src
mkdir -p packages/adapters/memory/src
mkdir -p packages/adapters/sqlite/src
mkdir -p packages/adapters/postgres/src
mkdir -p packages/react/src
mkdir -p apps/playground/src
```

Mỗi thư mục chỉ cần file rỗng `src/index.ts` để tsup nhận diện:
```bash
# Lặp cho từng package — chỉ tạo file rỗng
touch packages/core/src/index.ts
touch packages/keyword/src/index.ts
# ... tương tự cho các package còn lại
```

**Deliverable:** Cây thư mục đầy đủ, mỗi package có `src/index.ts` rỗng

---

### TASK-004 — `package.json` cho từng package

Mỗi package cần một `package.json` riêng với đúng cấu trúc. SC tạo từng file:

**`packages/core/package.json`:**
```json
{
  "name": "@kevinsearch/core",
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
    "lint": "tsc --noEmit",
    "typecheck": "tsc --noEmit"
  },
  "devDependencies": {
    "tsup": "^8.0.0",
    "typescript": "^5.0.0",
    "vitest": "^3.0.0"
  }
}
```

> 
```


## License: unknown
https://github.com/heartD-bytesD/low-code-docs/blob/3a5803bb76780f3f709b01e105ec33424aa2718d/docs/chore.md

```
## SC Execution Brief — Phase 0 Setup Tasks

> **Scope:** Monorepo scaffold + tooling only. Zero implementation logic. Mỗi task có thể giao riêng lẻ.

---

### TASK-001 — Khởi tạo monorepo root

**Điều kiện tiên quyết:** Node.js ≥ 20, pnpm ≥ 9 đã cài

**Việc làm:**
```bash
mkdir -p "@kevinsearch"
cd "@kevinsearch"
pnpm init
git init
echo "node_modules\ndist\n.turbo\n*.tsbuildinfo" > .gitignore
```

**Tạo file `pnpm-workspace.yaml`:**
```yaml
packages:
  - "packages/*"
  - "packages/adapters/*"
  - "apps/*"
```

**Tạo file `turbo.json`:**
```json
{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**"]
    },
    "test": {
      "dependsOn": ["^build"],
      "cache": false
    },
    "lint": {},
    "typecheck": {
      "dependsOn": ["^build"]
    }
  }
}
```

**Cài dev deps root:**
```bash
pnpm add -D turbo typescript@5 @changesets/cli
```

**Deliverable:** `pnpm-workspace.yaml`, `turbo.json`, root `package.json` với `"private": true`

---

### TASK-002 — TypeScript base config

**Tạo file `tsconfig.base.json` ở root:**
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "lib": ["ES2022"],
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

**Deliverable:** `tsconfig.base.json` ở root

---

### TASK-003 — Tạo thư mục skeleton cho tất cả packages

**Chạy:**
```bash
mkdir -p packages/core/src
mkdir -p packages/keyword/src
mkdir -p packages/scan/src
mkdir -p packages/agent/src
mkdir -p packages/adapters/memory/src
mkdir -p packages/adapters/sqlite/src
mkdir -p packages/adapters/postgres/src
mkdir -p packages/react/src
mkdir -p apps/playground/src
```

Mỗi thư mục chỉ cần file rỗng `src/index.ts` để tsup nhận diện:
```bash
# Lặp cho từng package — chỉ tạo file rỗng
touch packages/core/src/index.ts
touch packages/keyword/src/index.ts
# ... tương tự cho các package còn lại
```

**Deliverable:** Cây thư mục đầy đủ, mỗi package có `src/index.ts` rỗng

---

### TASK-004 — `package.json` cho từng package

Mỗi package cần một `package.json` riêng với đúng cấu trúc. SC tạo từng file:

**`packages/core/package.json`:**
```json
{
  "name": "@kevinsearch/core",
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
    "lint": "tsc --noEmit",
    "typecheck": "tsc --noEmit"
  },
  "devDependencies": {
    "tsup": "^8.0.0",
    "typescript": "^5.0.0",
    "vitest": "^3.0.0"
  }
}
```

> ⚠️ **Core MUST have ZERO `dependencies`** — chỉ `devDependencies`
```


## License: unknown
https://github.com/kyuki3rain/discord-to-line-test/blob/37211e5a26051f7fdc2412d20a439e48a5218887/.pnpm-store/v3/files/7e/20d93cf6b21d635c075b53c7ae2865f4157e85853005ae9b298072d713c5e75c208378249bba770eb4f80309f7e413ed915a53221d8db0aecb1bd2bdcef559

```
## SC Execution Brief — Phase 0 Setup Tasks

> **Scope:** Monorepo scaffold + tooling only. Zero implementation logic. Mỗi task có thể giao riêng lẻ.

---

### TASK-001 — Khởi tạo monorepo root

**Điều kiện tiên quyết:** Node.js ≥ 20, pnpm ≥ 9 đã cài

**Việc làm:**
```bash
mkdir -p "@kevinsearch"
cd "@kevinsearch"
pnpm init
git init
echo "node_modules\ndist\n.turbo\n*.tsbuildinfo" > .gitignore
```

**Tạo file `pnpm-workspace.yaml`:**
```yaml
packages:
  - "packages/*"
  - "packages/adapters/*"
  - "apps/*"
```

**Tạo file `turbo.json`:**
```json
{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**"]
    },
    "test": {
      "dependsOn": ["^build"],
      "cache": false
    },
    "lint": {},
    "typecheck": {
      "dependsOn": ["^build"]
    }
  }
}
```

**Cài dev deps root:**
```bash
pnpm add -D turbo typescript@5 @changesets/cli
```

**Deliverable:** `pnpm-workspace.yaml`, `turbo.json`, root `package.json` với `"private": true`

---

### TASK-002 — TypeScript base config

**Tạo file `tsconfig.base.json` ở root:**
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "lib": ["ES2022"],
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

**Deliverable:** `tsconfig.base.json` ở root

---

### TASK-003 — Tạo thư mục skeleton cho tất cả packages

**Chạy:**
```bash
mkdir -p packages/core/src
mkdir -p packages/keyword/src
mkdir -p packages/scan/src
mkdir -p packages/agent/src
mkdir -p packages/adapters/memory/src
mkdir -p packages/adapters/sqlite/src
mkdir -p packages/adapters/postgres/src
mkdir -p packages/react/src
mkdir -p apps/playground/src
```

Mỗi thư mục chỉ cần file rỗng `src/index.ts` để tsup nhận diện:
```bash
# Lặp cho từng package — chỉ tạo file rỗng
touch packages/core/src/index.ts
touch packages/keyword/src/index.ts
# ... tương tự cho các package còn lại
```

**Deliverable:** Cây thư mục đầy đủ, mỗi package có `src/index.ts` rỗng

---

### TASK-004 — `package.json` cho từng package

Mỗi package cần một `package.json` riêng với đúng cấu trúc. SC tạo từng file:

**`packages/core/package.json`:**
```json
{
  "name": "@kevinsearch/core",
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
    "lint": "tsc --noEmit",
    "typecheck": "tsc --noEmit"
  },
  "devDependencies": {
    "tsup": "^8.0.0",
    "typescript": "^5.0.0",
    "vitest": "^3.0.0"
  }
}
```

> ⚠️ **Core MUST have ZERO `dependencies`** — chỉ `devDependencies`
```


## License: unknown
https://github.com/dalfredostrowski/aptos_first_transaction_typescript/blob/ed316422b29824d716912d1d2035efe796d81016/.local/share/pnpm/store/v3/files/04/70dccc7fdd68b2a105e88a939bf4064c618d1c6bbefb3e2e1817728da9d136de6a51882645dd6db624277f65a7ec40affdd23ea568773b25669fc6a398b1c6

```
## SC Execution Brief — Phase 0 Setup Tasks

> **Scope:** Monorepo scaffold + tooling only. Zero implementation logic. Mỗi task có thể giao riêng lẻ.

---

### TASK-001 — Khởi tạo monorepo root

**Điều kiện tiên quyết:** Node.js ≥ 20, pnpm ≥ 9 đã cài

**Việc làm:**
```bash
mkdir -p "@kevinsearch"
cd "@kevinsearch"
pnpm init
git init
echo "node_modules\ndist\n.turbo\n*.tsbuildinfo" > .gitignore
```

**Tạo file `pnpm-workspace.yaml`:**
```yaml
packages:
  - "packages/*"
  - "packages/adapters/*"
  - "apps/*"
```

**Tạo file `turbo.json`:**
```json
{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**"]
    },
    "test": {
      "dependsOn": ["^build"],
      "cache": false
    },
    "lint": {},
    "typecheck": {
      "dependsOn": ["^build"]
    }
  }
}
```

**Cài dev deps root:**
```bash
pnpm add -D turbo typescript@5 @changesets/cli
```

**Deliverable:** `pnpm-workspace.yaml`, `turbo.json`, root `package.json` với `"private": true`

---

### TASK-002 — TypeScript base config

**Tạo file `tsconfig.base.json` ở root:**
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "lib": ["ES2022"],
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

**Deliverable:** `tsconfig.base.json` ở root

---

### TASK-003 — Tạo thư mục skeleton cho tất cả packages

**Chạy:**
```bash
mkdir -p packages/core/src
mkdir -p packages/keyword/src
mkdir -p packages/scan/src
mkdir -p packages/agent/src
mkdir -p packages/adapters/memory/src
mkdir -p packages/adapters/sqlite/src
mkdir -p packages/adapters/postgres/src
mkdir -p packages/react/src
mkdir -p apps/playground/src
```

Mỗi thư mục chỉ cần file rỗng `src/index.ts` để tsup nhận diện:
```bash
# Lặp cho từng package — chỉ tạo file rỗng
touch packages/core/src/index.ts
touch packages/keyword/src/index.ts
# ... tương tự cho các package còn lại
```

**Deliverable:** Cây thư mục đầy đủ, mỗi package có `src/index.ts` rỗng

---

### TASK-004 — `package.json` cho từng package

Mỗi package cần một `package.json` riêng với đúng cấu trúc. SC tạo từng file:

**`packages/core/package.json`:**
```json
{
  "name": "@kevinsearch/core",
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
    "lint": "tsc --noEmit",
    "typecheck": "tsc --noEmit"
  },
  "devDependencies": {
    "tsup": "^8.0.0",
    "typescript": "^5.0.0",
    "vitest": "^3.0.0"
  }
}
```

> 
```


## License: unknown
https://github.com/heartD-bytesD/low-code-docs/blob/3a5803bb76780f3f709b01e105ec33424aa2718d/docs/chore.md

```
## SC Execution Brief — Phase 0 Setup Tasks

> **Scope:** Monorepo scaffold + tooling only. Zero implementation logic. Mỗi task có thể giao riêng lẻ.

---

### TASK-001 — Khởi tạo monorepo root

**Điều kiện tiên quyết:** Node.js ≥ 20, pnpm ≥ 9 đã cài

**Việc làm:**
```bash
mkdir -p "@kevinsearch"
cd "@kevinsearch"
pnpm init
git init
echo "node_modules\ndist\n.turbo\n*.tsbuildinfo" > .gitignore
```

**Tạo file `pnpm-workspace.yaml`:**
```yaml
packages:
  - "packages/*"
  - "packages/adapters/*"
  - "apps/*"
```

**Tạo file `turbo.json`:**
```json
{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**"]
    },
    "test": {
      "dependsOn": ["^build"],
      "cache": false
    },
    "lint": {},
    "typecheck": {
      "dependsOn": ["^build"]
    }
  }
}
```

**Cài dev deps root:**
```bash
pnpm add -D turbo typescript@5 @changesets/cli
```

**Deliverable:** `pnpm-workspace.yaml`, `turbo.json`, root `package.json` với `"private": true`

---

### TASK-002 — TypeScript base config

**Tạo file `tsconfig.base.json` ở root:**
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "lib": ["ES2022"],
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

**Deliverable:** `tsconfig.base.json` ở root

---

### TASK-003 — Tạo thư mục skeleton cho tất cả packages

**Chạy:**
```bash
mkdir -p packages/core/src
mkdir -p packages/keyword/src
mkdir -p packages/scan/src
mkdir -p packages/agent/src
mkdir -p packages/adapters/memory/src
mkdir -p packages/adapters/sqlite/src
mkdir -p packages/adapters/postgres/src
mkdir -p packages/react/src
mkdir -p apps/playground/src
```

Mỗi thư mục chỉ cần file rỗng `src/index.ts` để tsup nhận diện:
```bash
# Lặp cho từng package — chỉ tạo file rỗng
touch packages/core/src/index.ts
touch packages/keyword/src/index.ts
# ... tương tự cho các package còn lại
```

**Deliverable:** Cây thư mục đầy đủ, mỗi package có `src/index.ts` rỗng

---

### TASK-004 — `package.json` cho từng package

Mỗi package cần một `package.json` riêng với đúng cấu trúc. SC tạo từng file:

**`packages/core/package.json`:**
```json
{
  "name": "@kevinsearch/core",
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
    "lint": "tsc --noEmit",
    "typecheck": "tsc --noEmit"
  },
  "devDependencies": {
    "tsup": "^8.0.0",
    "typescript": "^5.0.0",
    "vitest": "^3.0.0"
  }
}
```

> ⚠️ **Core MUST have ZERO `dependencies`** — chỉ `devDependencies`
```


## License: unknown
https://github.com/kyuki3rain/discord-to-line-test/blob/37211e5a26051f7fdc2412d20a439e48a5218887/.pnpm-store/v3/files/7e/20d93cf6b21d635c075b53c7ae2865f4157e85853005ae9b298072d713c5e75c208378249bba770eb4f80309f7e413ed915a53221d8db0aecb1bd2bdcef559

```
## SC Execution Brief — Phase 0 Setup Tasks

> **Scope:** Monorepo scaffold + tooling only. Zero implementation logic. Mỗi task có thể giao riêng lẻ.

---

### TASK-001 — Khởi tạo monorepo root

**Điều kiện tiên quyết:** Node.js ≥ 20, pnpm ≥ 9 đã cài

**Việc làm:**
```bash
mkdir -p "@kevinsearch"
cd "@kevinsearch"
pnpm init
git init
echo "node_modules\ndist\n.turbo\n*.tsbuildinfo" > .gitignore
```

**Tạo file `pnpm-workspace.yaml`:**
```yaml
packages:
  - "packages/*"
  - "packages/adapters/*"
  - "apps/*"
```

**Tạo file `turbo.json`:**
```json
{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**"]
    },
    "test": {
      "dependsOn": ["^build"],
      "cache": false
    },
    "lint": {},
    "typecheck": {
      "dependsOn": ["^build"]
    }
  }
}
```

**Cài dev deps root:**
```bash
pnpm add -D turbo typescript@5 @changesets/cli
```

**Deliverable:** `pnpm-workspace.yaml`, `turbo.json`, root `package.json` với `"private": true`

---

### TASK-002 — TypeScript base config

**Tạo file `tsconfig.base.json` ở root:**
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "lib": ["ES2022"],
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

**Deliverable:** `tsconfig.base.json` ở root

---

### TASK-003 — Tạo thư mục skeleton cho tất cả packages

**Chạy:**
```bash
mkdir -p packages/core/src
mkdir -p packages/keyword/src
mkdir -p packages/scan/src
mkdir -p packages/agent/src
mkdir -p packages/adapters/memory/src
mkdir -p packages/adapters/sqlite/src
mkdir -p packages/adapters/postgres/src
mkdir -p packages/react/src
mkdir -p apps/playground/src
```

Mỗi thư mục chỉ cần file rỗng `src/index.ts` để tsup nhận diện:
```bash
# Lặp cho từng package — chỉ tạo file rỗng
touch packages/core/src/index.ts
touch packages/keyword/src/index.ts
# ... tương tự cho các package còn lại
```

**Deliverable:** Cây thư mục đầy đủ, mỗi package có `src/index.ts` rỗng

---

### TASK-004 — `package.json` cho từng package

Mỗi package cần một `package.json` riêng với đúng cấu trúc. SC tạo từng file:

**`packages/core/package.json`:**
```json
{
  "name": "@kevinsearch/core",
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
    "lint": "tsc --noEmit",
    "typecheck": "tsc --noEmit"
  },
  "devDependencies": {
    "tsup": "^8.0.0",
    "typescript": "^5.0.0",
    "vitest": "^3.0.0"
  }
}
```

> ⚠️ **Core MUST have ZERO `dependencies`** — chỉ `devDependencies`
```


## License: unknown
https://github.com/heartD-bytesD/low-code-docs/blob/3a5803bb76780f3f709b01e105ec33424aa2718d/docs/chore.md

```
## SC Execution Brief — Phase 0 Setup Tasks

> **Scope:** Monorepo scaffold + tooling only. Zero implementation logic. Mỗi task có thể giao riêng lẻ.

---

### TASK-001 — Khởi tạo monorepo root

**Điều kiện tiên quyết:** Node.js ≥ 20, pnpm ≥ 9 đã cài

**Việc làm:**
```bash
mkdir -p "@kevinsearch"
cd "@kevinsearch"
pnpm init
git init
echo "node_modules\ndist\n.turbo\n*.tsbuildinfo" > .gitignore
```

**Tạo file `pnpm-workspace.yaml`:**
```yaml
packages:
  - "packages/*"
  - "packages/adapters/*"
  - "apps/*"
```

**Tạo file `turbo.json`:**
```json
{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**"]
    },
    "test": {
      "dependsOn": ["^build"],
      "cache": false
    },
    "lint": {},
    "typecheck": {
      "dependsOn": ["^build"]
    }
  }
}
```

**Cài dev deps root:**
```bash
pnpm add -D turbo typescript@5 @changesets/cli
```

**Deliverable:** `pnpm-workspace.yaml`, `turbo.json`, root `package.json` với `"private": true`

---

### TASK-002 — TypeScript base config

**Tạo file `tsconfig.base.json` ở root:**
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "lib": ["ES2022"],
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

**Deliverable:** `tsconfig.base.json` ở root

---

### TASK-003 — Tạo thư mục skeleton cho tất cả packages

**Chạy:**
```bash
mkdir -p packages/core/src
mkdir -p packages/keyword/src
mkdir -p packages/scan/src
mkdir -p packages/agent/src
mkdir -p packages/adapters/memory/src
mkdir -p packages/adapters/sqlite/src
mkdir -p packages/adapters/postgres/src
mkdir -p packages/react/src
mkdir -p apps/playground/src
```

Mỗi thư mục chỉ cần file rỗng `src/index.ts` để tsup nhận diện:
```bash
# Lặp cho từng package — chỉ tạo file rỗng
touch packages/core/src/index.ts
touch packages/keyword/src/index.ts
# ... tương tự cho các package còn lại
```

**Deliverable:** Cây thư mục đầy đủ, mỗi package có `src/index.ts` rỗng

---

### TASK-004 — `package.json` cho từng package

Mỗi package cần một `package.json` riêng với đúng cấu trúc. SC tạo từng file:

**`packages/core/package.json`:**
```json
{
  "name": "@kevinsearch/core",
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
    "lint": "tsc --noEmit",
    "typecheck": "tsc --noEmit"
  },
  "devDependencies": {
    "tsup": "^8.0.0",
    "typescript": "^5.0.0",
    "vitest": "^3.0.0"
  }
}
```

> ⚠️ **Core MUST have ZERO `dependencies`** — chỉ `devDependencies`

**`packages/keyword/package.json`** — th
```


## License: unknown
https://github.com/kyuki3rain/discord-to-line-test/blob/37211e5a26051f7fdc2412d20a439e48a5218887/.pnpm-store/v3/files/7e/20d93cf6b21d635c075b53c7ae2865f4157e85853005ae9b298072d713c5e75c208378249bba770eb4f80309f7e413ed915a53221d8db0aecb1bd2bdcef559

```
## SC Execution Brief — Phase 0 Setup Tasks

> **Scope:** Monorepo scaffold + tooling only. Zero implementation logic. Mỗi task có thể giao riêng lẻ.

---

### TASK-001 — Khởi tạo monorepo root

**Điều kiện tiên quyết:** Node.js ≥ 20, pnpm ≥ 9 đã cài

**Việc làm:**
```bash
mkdir -p "@kevinsearch"
cd "@kevinsearch"
pnpm init
git init
echo "node_modules\ndist\n.turbo\n*.tsbuildinfo" > .gitignore
```

**Tạo file `pnpm-workspace.yaml`:**
```yaml
packages:
  - "packages/*"
  - "packages/adapters/*"
  - "apps/*"
```

**Tạo file `turbo.json`:**
```json
{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**"]
    },
    "test": {
      "dependsOn": ["^build"],
      "cache": false
    },
    "lint": {},
    "typecheck": {
      "dependsOn": ["^build"]
    }
  }
}
```

**Cài dev deps root:**
```bash
pnpm add -D turbo typescript@5 @changesets/cli
```

**Deliverable:** `pnpm-workspace.yaml`, `turbo.json`, root `package.json` với `"private": true`

---

### TASK-002 — TypeScript base config

**Tạo file `tsconfig.base.json` ở root:**
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "lib": ["ES2022"],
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

**Deliverable:** `tsconfig.base.json` ở root

---

### TASK-003 — Tạo thư mục skeleton cho tất cả packages

**Chạy:**
```bash
mkdir -p packages/core/src
mkdir -p packages/keyword/src
mkdir -p packages/scan/src
mkdir -p packages/agent/src
mkdir -p packages/adapters/memory/src
mkdir -p packages/adapters/sqlite/src
mkdir -p packages/adapters/postgres/src
mkdir -p packages/react/src
mkdir -p apps/playground/src
```

Mỗi thư mục chỉ cần file rỗng `src/index.ts` để tsup nhận diện:
```bash
# Lặp cho từng package — chỉ tạo file rỗng
touch packages/core/src/index.ts
touch packages/keyword/src/index.ts
# ... tương tự cho các package còn lại
```

**Deliverable:** Cây thư mục đầy đủ, mỗi package có `src/index.ts` rỗng

---

### TASK-004 — `package.json` cho từng package

Mỗi package cần một `package.json` riêng với đúng cấu trúc. SC tạo từng file:

**`packages/core/package.json`:**
```json
{
  "name": "@kevinsearch/core",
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
    "lint": "tsc --noEmit",
    "typecheck": "tsc --noEmit"
  },
  "devDependencies": {
    "tsup": "^8.0.0",
    "typescript": "^5.0.0",
    "vitest": "^3.0.0"
  }
}
```

> ⚠️ **Core MUST have ZERO `dependencies`** — chỉ `devDependencies`

**`packages/keyword/package.json`** — th
```


## License: unknown
https://github.com/dalfredostrowski/aptos_first_transaction_typescript/blob/ed316422b29824d716912d1d2035efe796d81016/.local/share/pnpm/store/v3/files/04/70dccc7fdd68b2a105e88a939bf4064c618d1c6bbefb3e2e1817728da9d136de6a51882645dd6db624277f65a7ec40affdd23ea568773b25669fc6a398b1c6

```
## SC Execution Brief — Phase 0 Setup Tasks

> **Scope:** Monorepo scaffold + tooling only. Zero implementation logic. Mỗi task có thể giao riêng lẻ.

---

### TASK-001 — Khởi tạo monorepo root

**Điều kiện tiên quyết:** Node.js ≥ 20, pnpm ≥ 9 đã cài

**Việc làm:**
```bash
mkdir -p "@kevinsearch"
cd "@kevinsearch"
pnpm init
git init
echo "node_modules\ndist\n.turbo\n*.tsbuildinfo" > .gitignore
```

**Tạo file `pnpm-workspace.yaml`:**
```yaml
packages:
  - "packages/*"
  - "packages/adapters/*"
  - "apps/*"
```

**Tạo file `turbo.json`:**
```json
{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**"]
    },
    "test": {
      "dependsOn": ["^build"],
      "cache": false
    },
    "lint": {},
    "typecheck": {
      "dependsOn": ["^build"]
    }
  }
}
```

**Cài dev deps root:**
```bash
pnpm add -D turbo typescript@5 @changesets/cli
```

**Deliverable:** `pnpm-workspace.yaml`, `turbo.json`, root `package.json` với `"private": true`

---

### TASK-002 — TypeScript base config

**Tạo file `tsconfig.base.json` ở root:**
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "lib": ["ES2022"],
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

**Deliverable:** `tsconfig.base.json` ở root

---

### TASK-003 — Tạo thư mục skeleton cho tất cả packages

**Chạy:**
```bash
mkdir -p packages/core/src
mkdir -p packages/keyword/src
mkdir -p packages/scan/src
mkdir -p packages/agent/src
mkdir -p packages/adapters/memory/src
mkdir -p packages/adapters/sqlite/src
mkdir -p packages/adapters/postgres/src
mkdir -p packages/react/src
mkdir -p apps/playground/src
```

Mỗi thư mục chỉ cần file rỗng `src/index.ts` để tsup nhận diện:
```bash
# Lặp cho từng package — chỉ tạo file rỗng
touch packages/core/src/index.ts
touch packages/keyword/src/index.ts
# ... tương tự cho các package còn lại
```

**Deliverable:** Cây thư mục đầy đủ, mỗi package có `src/index.ts` rỗng

---

### TASK-004 — `package.json` cho từng package

Mỗi package cần một `package.json` riêng với đúng cấu trúc. SC tạo từng file:

**`packages/core/package.json`:**
```json
{
  "name": "@kevinsearch/core",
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
    "lint": "tsc --noEmit",
    "typecheck": "tsc --noEmit"
  },
  "devDependencies": {
    "tsup": "^8.0.0",
    "typescript": "^5.0.0",
    "vitest": "^3.0.0"
  }
}
```

> ⚠️ **Core MUST have ZERO `dependencies`** — chỉ `devDependencies`

**`packages/keyword/package.json`** — th
```


## License: unknown
https://github.com/make-story/study/blob/a248e67204a1b54ffa51a1303e376760e0c1680b/%EC%9D%B8%ED%94%84%EB%9D%BC/%EC%84%9C%EB%B2%84/NodeJS_NPM/NPM_%EB%B0%B0%ED%8F%AC_publish.md

```
## SC Execution Brief — Phase 0 Setup Tasks

> **Scope:** Monorepo scaffold + tooling only. Zero implementation logic. Mỗi task có thể giao riêng lẻ.

---

### TASK-001 — Khởi tạo monorepo root

**Điều kiện tiên quyết:** Node.js ≥ 20, pnpm ≥ 9 đã cài

**Việc làm:**
```bash
mkdir -p "@kevinsearch"
cd "@kevinsearch"
pnpm init
git init
echo "node_modules\ndist\n.turbo\n*.tsbuildinfo" > .gitignore
```

**Tạo file `pnpm-workspace.yaml`:**
```yaml
packages:
  - "packages/*"
  - "packages/adapters/*"
  - "apps/*"
```

**Tạo file `turbo.json`:**
```json
{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**"]
    },
    "test": {
      "dependsOn": ["^build"],
      "cache": false
    },
    "lint": {},
    "typecheck": {
      "dependsOn": ["^build"]
    }
  }
}
```

**Cài dev deps root:**
```bash
pnpm add -D turbo typescript@5 @changesets/cli
```

**Deliverable:** `pnpm-workspace.yaml`, `turbo.json`, root `package.json` với `"private": true`

---

### TASK-002 — TypeScript base config

**Tạo file `tsconfig.base.json` ở root:**
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "lib": ["ES2022"],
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

**Deliverable:** `tsconfig.base.json` ở root

---

### TASK-003 — Tạo thư mục skeleton cho tất cả packages

**Chạy:**
```bash
mkdir -p packages/core/src
mkdir -p packages/keyword/src
mkdir -p packages/scan/src
mkdir -p packages/agent/src
mkdir -p packages/adapters/memory/src
mkdir -p packages/adapters/sqlite/src
mkdir -p packages/adapters/postgres/src
mkdir -p packages/react/src
mkdir -p apps/playground/src
```

Mỗi thư mục chỉ cần file rỗng `src/index.ts` để tsup nhận diện:
```bash
# Lặp cho từng package — chỉ tạo file rỗng
touch packages/core/src/index.ts
touch packages/keyword/src/index.ts
# ... tương tự cho các package còn lại
```

**Deliverable:** Cây thư mục đầy đủ, mỗi package có `src/index.ts` rỗng

---

### TASK-004 — `package.json` cho từng package

Mỗi package cần một `package.json` riêng với đúng cấu trúc. SC tạo từng file:

**`packages/core/package.json`:**
```json
{
  "name": "@kevinsearch/core",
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
    "lint": "tsc --noEmit",
    "typecheck": "tsc --noEmit"
  },
  "devDependencies": {
    "tsup": "^8.0.0",
    "typescript": "^5.0.0",
    "vitest": "^3.0.0"
  }
}
```

> ⚠️ **Core MUST have ZERO `dependencies`** — chỉ `devDependencies`

**`packages/keyword/package.json`** — thêm dep core:
```json
{
  "name": "@kevinsearch/keyword",
  "version": "0.1.0",
  "private": false,
  "sideEffects": false,
  ...
  "dependencies": {
    "@kevinsearch/core": "workspace:*"
  }
}
```

Áp dụng pattern tương tự cho: `scan`, `agent`, `adapters/memory`, `adapters/sqlite`, `adapters/postgres`

**`packages/react/package.json`** — thêm peer dep:
```json
{
  "peerDependencies": {
    "react": ">=17",
    "react-dom": ">=17"
  },
  "dependencies": {
    "@kevinsearch/core": "workspace:*"
  }
}
```

**Deliverable:** 8 file `package.json` (core, keyword, scan, agent, memory, sqlite, postgres, react)

---

### TASK-005 — `tsconfig.json` cho từng package

Mỗi package extends base. Ví dụ `packages/core/tsconfig.json`:
```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "rootDir": "./src",
    "outDir": "./dist"
  },
  "include": ["src"]
}
```

**Deliverable:** 8 file `tsconfig.json`, tất cả đều `extends` root base

---

### TASK-006 — `tsup.config.ts` cho từng package

Mỗi package (trừ `apps/playground`) cần build config:

**`packages/core/tsup.config.ts`:**
```typescript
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

Pattern giống nhau cho tất cả packages. Chỉ `entry` có thể khác nếu cần sub-exports sau.

**Deliverable:** 8 file `tsup.config.ts`

---

### TASK-007 — Vitest config ở root

**Tạo `vitest.config.ts` ở root:**
```typescript
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      thresholds: {
        lines: 80,
      },
    },
  },
})
```

**Cài dependencies test ở root:**
```bash
pnpm add -D vitest @vitest/coverage-v8 fast-check
```

**Deliverable:** `vitest.config.ts` ở root

---

### TASK-008 — Changesets init

```bash
pnpm changeset init
```

Sau đó edit `.changeset/config.json`:
```json
{
  "$schema": "https://unpkg.com/@changesets/config@3.0.0/schema.json",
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

**Deliverable:** `.changeset/config.json` đã cấu hình

---

### TASK-009 — ESLint + Prettier config

**Cài:**
```bash
pnpm add -D eslint @typescript-eslint/parser @typescript-eslint/eslint-plugin prettier
```

**`eslint.config.js` ở root (flat config):**
```javascript
import tseslint from '@typescript-eslint/eslint-plugin'
import tsparser from '@typescript-eslint/parser'

export default [
  {
    files: ['packages/*/src/**/*.ts'],
    plugins: { '@typescript-eslint': tseslint },
    languageOptions: { parser: tsparser },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/explicit-function-return-type': 'warn',
      '@typescript-eslint/no-unused-vars': 'error',
    },
  },
]
```

**`.prettierrc`:**
```json
{
  "semi": false,
  "singleQuote": true,
  "trai
```


## License: MIT
https://github.com/CrispenGari/crazy-ts/blob/e74173e61217d73a3b81378cfca401d07a372bc9/02_NPM_PACKAGE/README.md

```
## SC Execution Brief — Phase 0 Setup Tasks

> **Scope:** Monorepo scaffold + tooling only. Zero implementation logic. Mỗi task có thể giao riêng lẻ.

---

### TASK-001 — Khởi tạo monorepo root

**Điều kiện tiên quyết:** Node.js ≥ 20, pnpm ≥ 9 đã cài

**Việc làm:**
```bash
mkdir -p "@kevinsearch"
cd "@kevinsearch"
pnpm init
git init
echo "node_modules\ndist\n.turbo\n*.tsbuildinfo" > .gitignore
```

**Tạo file `pnpm-workspace.yaml`:**
```yaml
packages:
  - "packages/*"
  - "packages/adapters/*"
  - "apps/*"
```

**Tạo file `turbo.json`:**
```json
{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**"]
    },
    "test": {
      "dependsOn": ["^build"],
      "cache": false
    },
    "lint": {},
    "typecheck": {
      "dependsOn": ["^build"]
    }
  }
}
```

**Cài dev deps root:**
```bash
pnpm add -D turbo typescript@5 @changesets/cli
```

**Deliverable:** `pnpm-workspace.yaml`, `turbo.json`, root `package.json` với `"private": true`

---

### TASK-002 — TypeScript base config

**Tạo file `tsconfig.base.json` ở root:**
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "lib": ["ES2022"],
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

**Deliverable:** `tsconfig.base.json` ở root

---

### TASK-003 — Tạo thư mục skeleton cho tất cả packages

**Chạy:**
```bash
mkdir -p packages/core/src
mkdir -p packages/keyword/src
mkdir -p packages/scan/src
mkdir -p packages/agent/src
mkdir -p packages/adapters/memory/src
mkdir -p packages/adapters/sqlite/src
mkdir -p packages/adapters/postgres/src
mkdir -p packages/react/src
mkdir -p apps/playground/src
```

Mỗi thư mục chỉ cần file rỗng `src/index.ts` để tsup nhận diện:
```bash
# Lặp cho từng package — chỉ tạo file rỗng
touch packages/core/src/index.ts
touch packages/keyword/src/index.ts
# ... tương tự cho các package còn lại
```

**Deliverable:** Cây thư mục đầy đủ, mỗi package có `src/index.ts` rỗng

---

### TASK-004 — `package.json` cho từng package

Mỗi package cần một `package.json` riêng với đúng cấu trúc. SC tạo từng file:

**`packages/core/package.json`:**
```json
{
  "name": "@kevinsearch/core",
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
    "lint": "tsc --noEmit",
    "typecheck": "tsc --noEmit"
  },
  "devDependencies": {
    "tsup": "^8.0.0",
    "typescript": "^5.0.0",
    "vitest": "^3.0.0"
  }
}
```

> ⚠️ **Core MUST have ZERO `dependencies`** — chỉ `devDependencies`

**`packages/keyword/package.json`** — thêm dep core:
```json
{
  "name": "@kevinsearch/keyword",
  "version": "0.1.0",
  "private": false,
  "sideEffects": false,
  ...
  "dependencies": {
    "@kevinsearch/core": "workspace:*"
  }
}
```

Áp dụng pattern tương tự cho: `scan`, `agent`, `adapters/memory`, `adapters/sqlite`, `adapters/postgres`

**`packages/react/package.json`** — thêm peer dep:
```json
{
  "peerDependencies": {
    "react": ">=17",
    "react-dom": ">=17"
  },
  "dependencies": {
    "@kevinsearch/core": "workspace:*"
  }
}
```

**Deliverable:** 8 file `package.json` (core, keyword, scan, agent, memory, sqlite, postgres, react)

---

### TASK-005 — `tsconfig.json` cho từng package

Mỗi package extends base. Ví dụ `packages/core/tsconfig.json`:
```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "rootDir": "./src",
    "outDir": "./dist"
  },
  "include": ["src"]
}
```

**Deliverable:** 8 file `tsconfig.json`, tất cả đều `extends` root base

---

### TASK-006 — `tsup.config.ts` cho từng package

Mỗi package (trừ `apps/playground`) cần build config:

**`packages/core/tsup.config.ts`:**
```typescript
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

Pattern giống nhau cho tất cả packages. Chỉ `entry` có thể khác nếu cần sub-exports sau.

**Deliverable:** 8 file `tsup.config.ts`

---

### TASK-007 — Vitest config ở root

**Tạo `vitest.config.ts` ở root:**
```typescript
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      thresholds: {
        lines: 80,
      },
    },
  },
})
```

**Cài dependencies test ở root:**
```bash
pnpm add -D vitest @vitest/coverage-v8 fast-check
```

**Deliverable:** `vitest.config.ts` ở root

---

### TASK-008 — Changesets init

```bash
pnpm changeset init
```

Sau đó edit `.changeset/config.json`:
```json
{
  "$schema": "https://unpkg.com/@changesets/config@3.0.0/schema.json",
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

**Deliverable:** `.changeset/config.json` đã cấu hình

---

### TASK-009 — ESLint + Prettier config

**Cài:**
```bash
pnpm add -D eslint @typescript-eslint/parser @typescript-eslint/eslint-plugin prettier
```

**`eslint.config.js` ở root (flat config):**
```javascript
import tseslint from '@typescript-eslint/eslint-plugin'
import tsparser from '@typescript-eslint/parser'

export default [
  {
    files: ['packages/*/src/**/*.ts'],
    plugins: { '@typescript-eslint': tseslint },
    languageOptions: { parser: tsparser },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/explicit-function-return-type': 'warn',
      '@typescript-eslint/no-unused-vars': 'error',
    },
  },
]
```

**`.prettierrc`:**
```json
{
  "semi": false,
  "singleQuote": true,
  "trai
```


## License: unknown
https://github.com/dnhyxc/front-end/blob/113bdb50a0ef3aecf28169a0e1344228121b14f3/markdown/pnpm-monorepo.md

```
## SC Execution Brief — Phase 0 Setup Tasks

> **Scope:** Monorepo scaffold + tooling only. Zero implementation logic. Mỗi task có thể giao riêng lẻ.

---

### TASK-001 — Khởi tạo monorepo root

**Điều kiện tiên quyết:** Node.js ≥ 20, pnpm ≥ 9 đã cài

**Việc làm:**
```bash
mkdir -p "@kevinsearch"
cd "@kevinsearch"
pnpm init
git init
echo "node_modules\ndist\n.turbo\n*.tsbuildinfo" > .gitignore
```

**Tạo file `pnpm-workspace.yaml`:**
```yaml
packages:
  - "packages/*"
  - "packages/adapters/*"
  - "apps/*"
```

**Tạo file `turbo.json`:**
```json
{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**"]
    },
    "test": {
      "dependsOn": ["^build"],
      "cache": false
    },
    "lint": {},
    "typecheck": {
      "dependsOn": ["^build"]
    }
  }
}
```

**Cài dev deps root:**
```bash
pnpm add -D turbo typescript@5 @changesets/cli
```

**Deliverable:** `pnpm-workspace.yaml`, `turbo.json`, root `package.json` với `"private": true`

---

### TASK-002 — TypeScript base config

**Tạo file `tsconfig.base.json` ở root:**
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "lib": ["ES2022"],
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

**Deliverable:** `tsconfig.base.json` ở root

---

### TASK-003 — Tạo thư mục skeleton cho tất cả packages

**Chạy:**
```bash
mkdir -p packages/core/src
mkdir -p packages/keyword/src
mkdir -p packages/scan/src
mkdir -p packages/agent/src
mkdir -p packages/adapters/memory/src
mkdir -p packages/adapters/sqlite/src
mkdir -p packages/adapters/postgres/src
mkdir -p packages/react/src
mkdir -p apps/playground/src
```

Mỗi thư mục chỉ cần file rỗng `src/index.ts` để tsup nhận diện:
```bash
# Lặp cho từng package — chỉ tạo file rỗng
touch packages/core/src/index.ts
touch packages/keyword/src/index.ts
# ... tương tự cho các package còn lại
```

**Deliverable:** Cây thư mục đầy đủ, mỗi package có `src/index.ts` rỗng

---

### TASK-004 — `package.json` cho từng package

Mỗi package cần một `package.json` riêng với đúng cấu trúc. SC tạo từng file:

**`packages/core/package.json`:**
```json
{
  "name": "@kevinsearch/core",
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
    "lint": "tsc --noEmit",
    "typecheck": "tsc --noEmit"
  },
  "devDependencies": {
    "tsup": "^8.0.0",
    "typescript": "^5.0.0",
    "vitest": "^3.0.0"
  }
}
```

> ⚠️ **Core MUST have ZERO `dependencies`** — chỉ `devDependencies`

**`packages/keyword/package.json`** — thêm dep core:
```json
{
  "name": "@kevinsearch/keyword",
  "version": "0.1.0",
  "private": false,
  "sideEffects": false,
  ...
  "dependencies": {
    "@kevinsearch/core": "workspace:*"
  }
}
```

Áp dụng pattern tương tự cho: `scan`, `agent`, `adapters/memory`, `adapters/sqlite`, `adapters/postgres`

**`packages/react/package.json`** — thêm peer dep:
```json
{
  "peerDependencies": {
    "react": ">=17",
    "react-dom": ">=17"
  },
  "dependencies": {
    "@kevinsearch/core": "workspace:*"
  }
}
```

**Deliverable:** 8 file `package.json` (core, keyword, scan, agent, memory, sqlite, postgres, react)

---

### TASK-005 — `tsconfig.json` cho từng package

Mỗi package extends base. Ví dụ `packages/core/tsconfig.json`:
```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "rootDir": "./src",
    "outDir": "./dist"
  },
  "include": ["src"]
}
```

**Deliverable:** 8 file `tsconfig.json`, tất cả đều `extends` root base

---

### TASK-006 — `tsup.config.ts` cho từng package

Mỗi package (trừ `apps/playground`) cần build config:

**`packages/core/tsup.config.ts`:**
```typescript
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

Pattern giống nhau cho tất cả packages. Chỉ `entry` có thể khác nếu cần sub-exports sau.

**Deliverable:** 8 file `tsup.config.ts`

---

### TASK-007 — Vitest config ở root

**Tạo `vitest.config.ts` ở root:**
```typescript
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      thresholds: {
        lines: 80,
      },
    },
  },
})
```

**Cài dependencies test ở root:**
```bash
pnpm add -D vitest @vitest/coverage-v8 fast-check
```

**Deliverable:** `vitest.config.ts` ở root

---

### TASK-008 — Changesets init

```bash
pnpm changeset init
```

Sau đó edit `.changeset/config.json`:
```json
{
  "$schema": "https://unpkg.com/@changesets/config@3.0.0/schema.json",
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

**Deliverable:** `.changeset/config.json` đã cấu hình

---

### TASK-009 — ESLint + Prettier config

**Cài:**
```bash
pnpm add -D eslint @typescript-eslint/parser @typescript-eslint/eslint-plugin prettier
```

**`eslint.config.js` ở root (flat config):**
```javascript
import tseslint from '@typescript-eslint/eslint-plugin'
import tsparser from '@typescript-eslint/parser'

export default [
  {
    files: ['packages/*/src/**/*.ts'],
    plugins: { '@typescript-eslint': tseslint },
    languageOptions: { parser: tsparser },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/explicit-function-return-type': 'warn',
      '@typescript-eslint/no-unused-vars': 'error',
    },
  },
]
```

**`.prettierrc`:**
```json
{
  "semi": false,
  "singleQuote": true,
  "trai
```


## License: unknown
https://github.com/make-story/study/blob/a248e67204a1b54ffa51a1303e376760e0c1680b/%EC%9D%B8%ED%94%84%EB%9D%BC/%EC%84%9C%EB%B2%84/NodeJS_NPM/NPM_%EB%B0%B0%ED%8F%AC_publish.md

```
## SC Execution Brief — Phase 0 Setup Tasks

> **Scope:** Monorepo scaffold + tooling only. Zero implementation logic. Mỗi task có thể giao riêng lẻ.

---

### TASK-001 — Khởi tạo monorepo root

**Điều kiện tiên quyết:** Node.js ≥ 20, pnpm ≥ 9 đã cài

**Việc làm:**
```bash
mkdir -p "@kevinsearch"
cd "@kevinsearch"
pnpm init
git init
echo "node_modules\ndist\n.turbo\n*.tsbuildinfo" > .gitignore
```

**Tạo file `pnpm-workspace.yaml`:**
```yaml
packages:
  - "packages/*"
  - "packages/adapters/*"
  - "apps/*"
```

**Tạo file `turbo.json`:**
```json
{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**"]
    },
    "test": {
      "dependsOn": ["^build"],
      "cache": false
    },
    "lint": {},
    "typecheck": {
      "dependsOn": ["^build"]
    }
  }
}
```

**Cài dev deps root:**
```bash
pnpm add -D turbo typescript@5 @changesets/cli
```

**Deliverable:** `pnpm-workspace.yaml`, `turbo.json`, root `package.json` với `"private": true`

---

### TASK-002 — TypeScript base config

**Tạo file `tsconfig.base.json` ở root:**
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "lib": ["ES2022"],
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

**Deliverable:** `tsconfig.base.json` ở root

---

### TASK-003 — Tạo thư mục skeleton cho tất cả packages

**Chạy:**
```bash
mkdir -p packages/core/src
mkdir -p packages/keyword/src
mkdir -p packages/scan/src
mkdir -p packages/agent/src
mkdir -p packages/adapters/memory/src
mkdir -p packages/adapters/sqlite/src
mkdir -p packages/adapters/postgres/src
mkdir -p packages/react/src
mkdir -p apps/playground/src
```

Mỗi thư mục chỉ cần file rỗng `src/index.ts` để tsup nhận diện:
```bash
# Lặp cho từng package — chỉ tạo file rỗng
touch packages/core/src/index.ts
touch packages/keyword/src/index.ts
# ... tương tự cho các package còn lại
```

**Deliverable:** Cây thư mục đầy đủ, mỗi package có `src/index.ts` rỗng

---

### TASK-004 — `package.json` cho từng package

Mỗi package cần một `package.json` riêng với đúng cấu trúc. SC tạo từng file:

**`packages/core/package.json`:**
```json
{
  "name": "@kevinsearch/core",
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
    "lint": "tsc --noEmit",
    "typecheck": "tsc --noEmit"
  },
  "devDependencies": {
    "tsup": "^8.0.0",
    "typescript": "^5.0.0",
    "vitest": "^3.0.0"
  }
}
```

> ⚠️ **Core MUST have ZERO `dependencies`** — chỉ `devDependencies`

**`packages/keyword/package.json`** — thêm dep core:
```json
{
  "name": "@kevinsearch/keyword",
  "version": "0.1.0",
  "private": false,
  "sideEffects": false,
  ...
  "dependencies": {
    "@kevinsearch/core": "workspace:*"
  }
}
```

Áp dụng pattern tương tự cho: `scan`, `agent`, `adapters/memory`, `adapters/sqlite`, `adapters/postgres`

**`packages/react/package.json`** — thêm peer dep:
```json
{
  "peerDependencies": {
    "react": ">=17",
    "react-dom": ">=17"
  },
  "dependencies": {
    "@kevinsearch/core": "workspace:*"
  }
}
```

**Deliverable:** 8 file `package.json` (core, keyword, scan, agent, memory, sqlite, postgres, react)

---

### TASK-005 — `tsconfig.json` cho từng package

Mỗi package extends base. Ví dụ `packages/core/tsconfig.json`:
```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "rootDir": "./src",
    "outDir": "./dist"
  },
  "include": ["src"]
}
```

**Deliverable:** 8 file `tsconfig.json`, tất cả đều `extends` root base

---

### TASK-006 — `tsup.config.ts` cho từng package

Mỗi package (trừ `apps/playground`) cần build config:

**`packages/core/tsup.config.ts`:**
```typescript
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

Pattern giống nhau cho tất cả packages. Chỉ `entry` có thể khác nếu cần sub-exports sau.

**Deliverable:** 8 file `tsup.config.ts`

---

### TASK-007 — Vitest config ở root

**Tạo `vitest.config.ts` ở root:**
```typescript
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      thresholds: {
        lines: 80,
      },
    },
  },
})
```

**Cài dependencies test ở root:**
```bash
pnpm add -D vitest @vitest/coverage-v8 fast-check
```

**Deliverable:** `vitest.config.ts` ở root

---

### TASK-008 — Changesets init

```bash
pnpm changeset init
```

Sau đó edit `.changeset/config.json`:
```json
{
  "$schema": "https://unpkg.com/@changesets/config@3.0.0/schema.json",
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

**Deliverable:** `.changeset/config.json` đã cấu hình

---

### TASK-009 — ESLint + Prettier config

**Cài:**
```bash
pnpm add -D eslint @typescript-eslint/parser @typescript-eslint/eslint-plugin prettier
```

**`eslint.config.js` ở root (flat config):**
```javascript
import tseslint from '@typescript-eslint/eslint-plugin'
import tsparser from '@typescript-eslint/parser'

export default [
  {
    files: ['packages/*/src/**/*.ts'],
    plugins: { '@typescript-eslint': tseslint },
    languageOptions: { parser: tsparser },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/explicit-function-return-type': 'warn',
      '@typescript-eslint/no-unused-vars': 'error',
    },
  },
]
```

**`.prettierrc`:**
```json
{
  "semi": false,
  "singleQuote": true,
  "trai
```


## License: MIT
https://github.com/CrispenGari/crazy-ts/blob/e74173e61217d73a3b81378cfca401d07a372bc9/02_NPM_PACKAGE/README.md

```
## SC Execution Brief — Phase 0 Setup Tasks

> **Scope:** Monorepo scaffold + tooling only. Zero implementation logic. Mỗi task có thể giao riêng lẻ.

---

### TASK-001 — Khởi tạo monorepo root

**Điều kiện tiên quyết:** Node.js ≥ 20, pnpm ≥ 9 đã cài

**Việc làm:**
```bash
mkdir -p "@kevinsearch"
cd "@kevinsearch"
pnpm init
git init
echo "node_modules\ndist\n.turbo\n*.tsbuildinfo" > .gitignore
```

**Tạo file `pnpm-workspace.yaml`:**
```yaml
packages:
  - "packages/*"
  - "packages/adapters/*"
  - "apps/*"
```

**Tạo file `turbo.json`:**
```json
{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**"]
    },
    "test": {
      "dependsOn": ["^build"],
      "cache": false
    },
    "lint": {},
    "typecheck": {
      "dependsOn": ["^build"]
    }
  }
}
```

**Cài dev deps root:**
```bash
pnpm add -D turbo typescript@5 @changesets/cli
```

**Deliverable:** `pnpm-workspace.yaml`, `turbo.json`, root `package.json` với `"private": true`

---

### TASK-002 — TypeScript base config

**Tạo file `tsconfig.base.json` ở root:**
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "lib": ["ES2022"],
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

**Deliverable:** `tsconfig.base.json` ở root

---

### TASK-003 — Tạo thư mục skeleton cho tất cả packages

**Chạy:**
```bash
mkdir -p packages/core/src
mkdir -p packages/keyword/src
mkdir -p packages/scan/src
mkdir -p packages/agent/src
mkdir -p packages/adapters/memory/src
mkdir -p packages/adapters/sqlite/src
mkdir -p packages/adapters/postgres/src
mkdir -p packages/react/src
mkdir -p apps/playground/src
```

Mỗi thư mục chỉ cần file rỗng `src/index.ts` để tsup nhận diện:
```bash
# Lặp cho từng package — chỉ tạo file rỗng
touch packages/core/src/index.ts
touch packages/keyword/src/index.ts
# ... tương tự cho các package còn lại
```

**Deliverable:** Cây thư mục đầy đủ, mỗi package có `src/index.ts` rỗng

---

### TASK-004 — `package.json` cho từng package

Mỗi package cần một `package.json` riêng với đúng cấu trúc. SC tạo từng file:

**`packages/core/package.json`:**
```json
{
  "name": "@kevinsearch/core",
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
    "lint": "tsc --noEmit",
    "typecheck": "tsc --noEmit"
  },
  "devDependencies": {
    "tsup": "^8.0.0",
    "typescript": "^5.0.0",
    "vitest": "^3.0.0"
  }
}
```

> ⚠️ **Core MUST have ZERO `dependencies`** — chỉ `devDependencies`

**`packages/keyword/package.json`** — thêm dep core:
```json
{
  "name": "@kevinsearch/keyword",
  "version": "0.1.0",
  "private": false,
  "sideEffects": false,
  ...
  "dependencies": {
    "@kevinsearch/core": "workspace:*"
  }
}
```

Áp dụng pattern tương tự cho: `scan`, `agent`, `adapters/memory`, `adapters/sqlite`, `adapters/postgres`

**`packages/react/package.json`** — thêm peer dep:
```json
{
  "peerDependencies": {
    "react": ">=17",
    "react-dom": ">=17"
  },
  "dependencies": {
    "@kevinsearch/core": "workspace:*"
  }
}
```

**Deliverable:** 8 file `package.json` (core, keyword, scan, agent, memory, sqlite, postgres, react)

---

### TASK-005 — `tsconfig.json` cho từng package

Mỗi package extends base. Ví dụ `packages/core/tsconfig.json`:
```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "rootDir": "./src",
    "outDir": "./dist"
  },
  "include": ["src"]
}
```

**Deliverable:** 8 file `tsconfig.json`, tất cả đều `extends` root base

---

### TASK-006 — `tsup.config.ts` cho từng package

Mỗi package (trừ `apps/playground`) cần build config:

**`packages/core/tsup.config.ts`:**
```typescript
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

Pattern giống nhau cho tất cả packages. Chỉ `entry` có thể khác nếu cần sub-exports sau.

**Deliverable:** 8 file `tsup.config.ts`

---

### TASK-007 — Vitest config ở root

**Tạo `vitest.config.ts` ở root:**
```typescript
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      thresholds: {
        lines: 80,
      },
    },
  },
})
```

**Cài dependencies test ở root:**
```bash
pnpm add -D vitest @vitest/coverage-v8 fast-check
```

**Deliverable:** `vitest.config.ts` ở root

---

### TASK-008 — Changesets init

```bash
pnpm changeset init
```

Sau đó edit `.changeset/config.json`:
```json
{
  "$schema": "https://unpkg.com/@changesets/config@3.0.0/schema.json",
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

**Deliverable:** `.changeset/config.json` đã cấu hình

---

### TASK-009 — ESLint + Prettier config

**Cài:**
```bash
pnpm add -D eslint @typescript-eslint/parser @typescript-eslint/eslint-plugin prettier
```

**`eslint.config.js` ở root (flat config):**
```javascript
import tseslint from '@typescript-eslint/eslint-plugin'
import tsparser from '@typescript-eslint/parser'

export default [
  {
    files: ['packages/*/src/**/*.ts'],
    plugins: { '@typescript-eslint': tseslint },
    languageOptions: { parser: tsparser },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/explicit-function-return-type': 'warn',
      '@typescript-eslint/no-unused-vars': 'error',
    },
  },
]
```

**`.prettierrc`:**
```json
{
  "semi": false,
  "singleQuote": true,
  "trai
```


## License: unknown
https://github.com/dnhyxc/front-end/blob/113bdb50a0ef3aecf28169a0e1344228121b14f3/markdown/pnpm-monorepo.md

```
## SC Execution Brief — Phase 0 Setup Tasks

> **Scope:** Monorepo scaffold + tooling only. Zero implementation logic. Mỗi task có thể giao riêng lẻ.

---

### TASK-001 — Khởi tạo monorepo root

**Điều kiện tiên quyết:** Node.js ≥ 20, pnpm ≥ 9 đã cài

**Việc làm:**
```bash
mkdir -p "@kevinsearch"
cd "@kevinsearch"
pnpm init
git init
echo "node_modules\ndist\n.turbo\n*.tsbuildinfo" > .gitignore
```

**Tạo file `pnpm-workspace.yaml`:**
```yaml
packages:
  - "packages/*"
  - "packages/adapters/*"
  - "apps/*"
```

**Tạo file `turbo.json`:**
```json
{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**"]
    },
    "test": {
      "dependsOn": ["^build"],
      "cache": false
    },
    "lint": {},
    "typecheck": {
      "dependsOn": ["^build"]
    }
  }
}
```

**Cài dev deps root:**
```bash
pnpm add -D turbo typescript@5 @changesets/cli
```

**Deliverable:** `pnpm-workspace.yaml`, `turbo.json`, root `package.json` với `"private": true`

---

### TASK-002 — TypeScript base config

**Tạo file `tsconfig.base.json` ở root:**
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "lib": ["ES2022"],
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

**Deliverable:** `tsconfig.base.json` ở root

---

### TASK-003 — Tạo thư mục skeleton cho tất cả packages

**Chạy:**
```bash
mkdir -p packages/core/src
mkdir -p packages/keyword/src
mkdir -p packages/scan/src
mkdir -p packages/agent/src
mkdir -p packages/adapters/memory/src
mkdir -p packages/adapters/sqlite/src
mkdir -p packages/adapters/postgres/src
mkdir -p packages/react/src
mkdir -p apps/playground/src
```

Mỗi thư mục chỉ cần file rỗng `src/index.ts` để tsup nhận diện:
```bash
# Lặp cho từng package — chỉ tạo file rỗng
touch packages/core/src/index.ts
touch packages/keyword/src/index.ts
# ... tương tự cho các package còn lại
```

**Deliverable:** Cây thư mục đầy đủ, mỗi package có `src/index.ts` rỗng

---

### TASK-004 — `package.json` cho từng package

Mỗi package cần một `package.json` riêng với đúng cấu trúc. SC tạo từng file:

**`packages/core/package.json`:**
```json
{
  "name": "@kevinsearch/core",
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
    "lint": "tsc --noEmit",
    "typecheck": "tsc --noEmit"
  },
  "devDependencies": {
    "tsup": "^8.0.0",
    "typescript": "^5.0.0",
    "vitest": "^3.0.0"
  }
}
```

> ⚠️ **Core MUST have ZERO `dependencies`** — chỉ `devDependencies`

**`packages/keyword/package.json`** — thêm dep core:
```json
{
  "name": "@kevinsearch/keyword",
  "version": "0.1.0",
  "private": false,
  "sideEffects": false,
  ...
  "dependencies": {
    "@kevinsearch/core": "workspace:*"
  }
}
```

Áp dụng pattern tương tự cho: `scan`, `agent`, `adapters/memory`, `adapters/sqlite`, `adapters/postgres`

**`packages/react/package.json`** — thêm peer dep:
```json
{
  "peerDependencies": {
    "react": ">=17",
    "react-dom": ">=17"
  },
  "dependencies": {
    "@kevinsearch/core": "workspace:*"
  }
}
```

**Deliverable:** 8 file `package.json` (core, keyword, scan, agent, memory, sqlite, postgres, react)

---

### TASK-005 — `tsconfig.json` cho từng package

Mỗi package extends base. Ví dụ `packages/core/tsconfig.json`:
```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "rootDir": "./src",
    "outDir": "./dist"
  },
  "include": ["src"]
}
```

**Deliverable:** 8 file `tsconfig.json`, tất cả đều `extends` root base

---

### TASK-006 — `tsup.config.ts` cho từng package

Mỗi package (trừ `apps/playground`) cần build config:

**`packages/core/tsup.config.ts`:**
```typescript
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

Pattern giống nhau cho tất cả packages. Chỉ `entry` có thể khác nếu cần sub-exports sau.

**Deliverable:** 8 file `tsup.config.ts`

---

### TASK-007 — Vitest config ở root

**Tạo `vitest.config.ts` ở root:**
```typescript
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      thresholds: {
        lines: 80,
      },
    },
  },
})
```

**Cài dependencies test ở root:**
```bash
pnpm add -D vitest @vitest/coverage-v8 fast-check
```

**Deliverable:** `vitest.config.ts` ở root

---

### TASK-008 — Changesets init

```bash
pnpm changeset init
```

Sau đó edit `.changeset/config.json`:
```json
{
  "$schema": "https://unpkg.com/@changesets/config@3.0.0/schema.json",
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

**Deliverable:** `.changeset/config.json` đã cấu hình

---

### TASK-009 — ESLint + Prettier config

**Cài:**
```bash
pnpm add -D eslint @typescript-eslint/parser @typescript-eslint/eslint-plugin prettier
```

**`eslint.config.js` ở root (flat config):**
```javascript
import tseslint from '@typescript-eslint/eslint-plugin'
import tsparser from '@typescript-eslint/parser'

export default [
  {
    files: ['packages/*/src/**/*.ts'],
    plugins: { '@typescript-eslint': tseslint },
    languageOptions: { parser: tsparser },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/explicit-function-return-type': 'warn',
      '@typescript-eslint/no-unused-vars': 'error',
    },
  },
]
```

**`.prettierrc`:**
```json
{
  "semi": false,
  "singleQuote": true,
  "trai
```


## License: unknown
https://github.com/make-story/study/blob/a248e67204a1b54ffa51a1303e376760e0c1680b/%EC%9D%B8%ED%94%84%EB%9D%BC/%EC%84%9C%EB%B2%84/NodeJS_NPM/NPM_%EB%B0%B0%ED%8F%AC_publish.md

```
## SC Execution Brief — Phase 0 Setup Tasks

> **Scope:** Monorepo scaffold + tooling only. Zero implementation logic. Mỗi task có thể giao riêng lẻ.

---

### TASK-001 — Khởi tạo monorepo root

**Điều kiện tiên quyết:** Node.js ≥ 20, pnpm ≥ 9 đã cài

**Việc làm:**
```bash
mkdir -p "@kevinsearch"
cd "@kevinsearch"
pnpm init
git init
echo "node_modules\ndist\n.turbo\n*.tsbuildinfo" > .gitignore
```

**Tạo file `pnpm-workspace.yaml`:**
```yaml
packages:
  - "packages/*"
  - "packages/adapters/*"
  - "apps/*"
```

**Tạo file `turbo.json`:**
```json
{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**"]
    },
    "test": {
      "dependsOn": ["^build"],
      "cache": false
    },
    "lint": {},
    "typecheck": {
      "dependsOn": ["^build"]
    }
  }
}
```

**Cài dev deps root:**
```bash
pnpm add -D turbo typescript@5 @changesets/cli
```

**Deliverable:** `pnpm-workspace.yaml`, `turbo.json`, root `package.json` với `"private": true`

---

### TASK-002 — TypeScript base config

**Tạo file `tsconfig.base.json` ở root:**
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "lib": ["ES2022"],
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

**Deliverable:** `tsconfig.base.json` ở root

---

### TASK-003 — Tạo thư mục skeleton cho tất cả packages

**Chạy:**
```bash
mkdir -p packages/core/src
mkdir -p packages/keyword/src
mkdir -p packages/scan/src
mkdir -p packages/agent/src
mkdir -p packages/adapters/memory/src
mkdir -p packages/adapters/sqlite/src
mkdir -p packages/adapters/postgres/src
mkdir -p packages/react/src
mkdir -p apps/playground/src
```

Mỗi thư mục chỉ cần file rỗng `src/index.ts` để tsup nhận diện:
```bash
# Lặp cho từng package — chỉ tạo file rỗng
touch packages/core/src/index.ts
touch packages/keyword/src/index.ts
# ... tương tự cho các package còn lại
```

**Deliverable:** Cây thư mục đầy đủ, mỗi package có `src/index.ts` rỗng

---

### TASK-004 — `package.json` cho từng package

Mỗi package cần một `package.json` riêng với đúng cấu trúc. SC tạo từng file:

**`packages/core/package.json`:**
```json
{
  "name": "@kevinsearch/core",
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
    "lint": "tsc --noEmit",
    "typecheck": "tsc --noEmit"
  },
  "devDependencies": {
    "tsup": "^8.0.0",
    "typescript": "^5.0.0",
    "vitest": "^3.0.0"
  }
}
```

> ⚠️ **Core MUST have ZERO `dependencies`** — chỉ `devDependencies`

**`packages/keyword/package.json`** — thêm dep core:
```json
{
  "name": "@kevinsearch/keyword",
  "version": "0.1.0",
  "private": false,
  "sideEffects": false,
  ...
  "dependencies": {
    "@kevinsearch/core": "workspace:*"
  }
}
```

Áp dụng pattern tương tự cho: `scan`, `agent`, `adapters/memory`, `adapters/sqlite`, `adapters/postgres`

**`packages/react/package.json`** — thêm peer dep:
```json
{
  "peerDependencies": {
    "react": ">=17",
    "react-dom": ">=17"
  },
  "dependencies": {
    "@kevinsearch/core": "workspace:*"
  }
}
```

**Deliverable:** 8 file `package.json` (core, keyword, scan, agent, memory, sqlite, postgres, react)

---

### TASK-005 — `tsconfig.json` cho từng package

Mỗi package extends base. Ví dụ `packages/core/tsconfig.json`:
```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "rootDir": "./src",
    "outDir": "./dist"
  },
  "include": ["src"]
}
```

**Deliverable:** 8 file `tsconfig.json`, tất cả đều `extends` root base

---

### TASK-006 — `tsup.config.ts` cho từng package

Mỗi package (trừ `apps/playground`) cần build config:

**`packages/core/tsup.config.ts`:**
```typescript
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

Pattern giống nhau cho tất cả packages. Chỉ `entry` có thể khác nếu cần sub-exports sau.

**Deliverable:** 8 file `tsup.config.ts`

---

### TASK-007 — Vitest config ở root

**Tạo `vitest.config.ts` ở root:**
```typescript
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      thresholds: {
        lines: 80,
      },
    },
  },
})
```

**Cài dependencies test ở root:**
```bash
pnpm add -D vitest @vitest/coverage-v8 fast-check
```

**Deliverable:** `vitest.config.ts` ở root

---

### TASK-008 — Changesets init

```bash
pnpm changeset init
```

Sau đó edit `.changeset/config.json`:
```json
{
  "$schema": "https://unpkg.com/@changesets/config@3.0.0/schema.json",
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

**Deliverable:** `.changeset/config.json` đã cấu hình

---

### TASK-009 — ESLint + Prettier config

**Cài:**
```bash
pnpm add -D eslint @typescript-eslint/parser @typescript-eslint/eslint-plugin prettier
```

**`eslint.config.js` ở root (flat config):**
```javascript
import tseslint from '@typescript-eslint/eslint-plugin'
import tsparser from '@typescript-eslint/parser'

export default [
  {
    files: ['packages/*/src/**/*.ts'],
    plugins: { '@typescript-eslint': tseslint },
    languageOptions: { parser: tsparser },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/explicit-function-return-type': 'warn',
      '@typescript-eslint/no-unused-vars': 'error',
    },
  },
]
```

**`.prettierrc`:**
```json
{
  "semi": false,
  "singleQuote": true,
  "trai
```


## License: MIT
https://github.com/CrispenGari/crazy-ts/blob/e74173e61217d73a3b81378cfca401d07a372bc9/02_NPM_PACKAGE/README.md

```
## SC Execution Brief — Phase 0 Setup Tasks

> **Scope:** Monorepo scaffold + tooling only. Zero implementation logic. Mỗi task có thể giao riêng lẻ.

---

### TASK-001 — Khởi tạo monorepo root

**Điều kiện tiên quyết:** Node.js ≥ 20, pnpm ≥ 9 đã cài

**Việc làm:**
```bash
mkdir -p "@kevinsearch"
cd "@kevinsearch"
pnpm init
git init
echo "node_modules\ndist\n.turbo\n*.tsbuildinfo" > .gitignore
```

**Tạo file `pnpm-workspace.yaml`:**
```yaml
packages:
  - "packages/*"
  - "packages/adapters/*"
  - "apps/*"
```

**Tạo file `turbo.json`:**
```json
{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**"]
    },
    "test": {
      "dependsOn": ["^build"],
      "cache": false
    },
    "lint": {},
    "typecheck": {
      "dependsOn": ["^build"]
    }
  }
}
```

**Cài dev deps root:**
```bash
pnpm add -D turbo typescript@5 @changesets/cli
```

**Deliverable:** `pnpm-workspace.yaml`, `turbo.json`, root `package.json` với `"private": true`

---

### TASK-002 — TypeScript base config

**Tạo file `tsconfig.base.json` ở root:**
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "lib": ["ES2022"],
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

**Deliverable:** `tsconfig.base.json` ở root

---

### TASK-003 — Tạo thư mục skeleton cho tất cả packages

**Chạy:**
```bash
mkdir -p packages/core/src
mkdir -p packages/keyword/src
mkdir -p packages/scan/src
mkdir -p packages/agent/src
mkdir -p packages/adapters/memory/src
mkdir -p packages/adapters/sqlite/src
mkdir -p packages/adapters/postgres/src
mkdir -p packages/react/src
mkdir -p apps/playground/src
```

Mỗi thư mục chỉ cần file rỗng `src/index.ts` để tsup nhận diện:
```bash
# Lặp cho từng package — chỉ tạo file rỗng
touch packages/core/src/index.ts
touch packages/keyword/src/index.ts
# ... tương tự cho các package còn lại
```

**Deliverable:** Cây thư mục đầy đủ, mỗi package có `src/index.ts` rỗng

---

### TASK-004 — `package.json` cho từng package

Mỗi package cần một `package.json` riêng với đúng cấu trúc. SC tạo từng file:

**`packages/core/package.json`:**
```json
{
  "name": "@kevinsearch/core",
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
    "lint": "tsc --noEmit",
    "typecheck": "tsc --noEmit"
  },
  "devDependencies": {
    "tsup": "^8.0.0",
    "typescript": "^5.0.0",
    "vitest": "^3.0.0"
  }
}
```

> ⚠️ **Core MUST have ZERO `dependencies`** — chỉ `devDependencies`

**`packages/keyword/package.json`** — thêm dep core:
```json
{
  "name": "@kevinsearch/keyword",
  "version": "0.1.0",
  "private": false,
  "sideEffects": false,
  ...
  "dependencies": {
    "@kevinsearch/core": "workspace:*"
  }
}
```

Áp dụng pattern tương tự cho: `scan`, `agent`, `adapters/memory`, `adapters/sqlite`, `adapters/postgres`

**`packages/react/package.json`** — thêm peer dep:
```json
{
  "peerDependencies": {
    "react": ">=17",
    "react-dom": ">=17"
  },
  "dependencies": {
    "@kevinsearch/core": "workspace:*"
  }
}
```

**Deliverable:** 8 file `package.json` (core, keyword, scan, agent, memory, sqlite, postgres, react)

---

### TASK-005 — `tsconfig.json` cho từng package

Mỗi package extends base. Ví dụ `packages/core/tsconfig.json`:
```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "rootDir": "./src",
    "outDir": "./dist"
  },
  "include": ["src"]
}
```

**Deliverable:** 8 file `tsconfig.json`, tất cả đều `extends` root base

---

### TASK-006 — `tsup.config.ts` cho từng package

Mỗi package (trừ `apps/playground`) cần build config:

**`packages/core/tsup.config.ts`:**
```typescript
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

Pattern giống nhau cho tất cả packages. Chỉ `entry` có thể khác nếu cần sub-exports sau.

**Deliverable:** 8 file `tsup.config.ts`

---

### TASK-007 — Vitest config ở root

**Tạo `vitest.config.ts` ở root:**
```typescript
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      thresholds: {
        lines: 80,
      },
    },
  },
})
```

**Cài dependencies test ở root:**
```bash
pnpm add -D vitest @vitest/coverage-v8 fast-check
```

**Deliverable:** `vitest.config.ts` ở root

---

### TASK-008 — Changesets init

```bash
pnpm changeset init
```

Sau đó edit `.changeset/config.json`:
```json
{
  "$schema": "https://unpkg.com/@changesets/config@3.0.0/schema.json",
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

**Deliverable:** `.changeset/config.json` đã cấu hình

---

### TASK-009 — ESLint + Prettier config

**Cài:**
```bash
pnpm add -D eslint @typescript-eslint/parser @typescript-eslint/eslint-plugin prettier
```

**`eslint.config.js` ở root (flat config):**
```javascript
import tseslint from '@typescript-eslint/eslint-plugin'
import tsparser from '@typescript-eslint/parser'

export default [
  {
    files: ['packages/*/src/**/*.ts'],
    plugins: { '@typescript-eslint': tseslint },
    languageOptions: { parser: tsparser },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/explicit-function-return-type': 'warn',
      '@typescript-eslint/no-unused-vars': 'error',
    },
  },
]
```

**`.prettierrc`:**
```json
{
  "semi": false,
  "singleQuote": true,
  "trai
```


## License: unknown
https://github.com/dnhyxc/front-end/blob/113bdb50a0ef3aecf28169a0e1344228121b14f3/markdown/pnpm-monorepo.md

```
## SC Execution Brief — Phase 0 Setup Tasks

> **Scope:** Monorepo scaffold + tooling only. Zero implementation logic. Mỗi task có thể giao riêng lẻ.

---

### TASK-001 — Khởi tạo monorepo root

**Điều kiện tiên quyết:** Node.js ≥ 20, pnpm ≥ 9 đã cài

**Việc làm:**
```bash
mkdir -p "@kevinsearch"
cd "@kevinsearch"
pnpm init
git init
echo "node_modules\ndist\n.turbo\n*.tsbuildinfo" > .gitignore
```

**Tạo file `pnpm-workspace.yaml`:**
```yaml
packages:
  - "packages/*"
  - "packages/adapters/*"
  - "apps/*"
```

**Tạo file `turbo.json`:**
```json
{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**"]
    },
    "test": {
      "dependsOn": ["^build"],
      "cache": false
    },
    "lint": {},
    "typecheck": {
      "dependsOn": ["^build"]
    }
  }
}
```

**Cài dev deps root:**
```bash
pnpm add -D turbo typescript@5 @changesets/cli
```

**Deliverable:** `pnpm-workspace.yaml`, `turbo.json`, root `package.json` với `"private": true`

---

### TASK-002 — TypeScript base config

**Tạo file `tsconfig.base.json` ở root:**
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "lib": ["ES2022"],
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

**Deliverable:** `tsconfig.base.json` ở root

---

### TASK-003 — Tạo thư mục skeleton cho tất cả packages

**Chạy:**
```bash
mkdir -p packages/core/src
mkdir -p packages/keyword/src
mkdir -p packages/scan/src
mkdir -p packages/agent/src
mkdir -p packages/adapters/memory/src
mkdir -p packages/adapters/sqlite/src
mkdir -p packages/adapters/postgres/src
mkdir -p packages/react/src
mkdir -p apps/playground/src
```

Mỗi thư mục chỉ cần file rỗng `src/index.ts` để tsup nhận diện:
```bash
# Lặp cho từng package — chỉ tạo file rỗng
touch packages/core/src/index.ts
touch packages/keyword/src/index.ts
# ... tương tự cho các package còn lại
```

**Deliverable:** Cây thư mục đầy đủ, mỗi package có `src/index.ts` rỗng

---

### TASK-004 — `package.json` cho từng package

Mỗi package cần một `package.json` riêng với đúng cấu trúc. SC tạo từng file:

**`packages/core/package.json`:**
```json
{
  "name": "@kevinsearch/core",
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
    "lint": "tsc --noEmit",
    "typecheck": "tsc --noEmit"
  },
  "devDependencies": {
    "tsup": "^8.0.0",
    "typescript": "^5.0.0",
    "vitest": "^3.0.0"
  }
}
```

> ⚠️ **Core MUST have ZERO `dependencies`** — chỉ `devDependencies`

**`packages/keyword/package.json`** — thêm dep core:
```json
{
  "name": "@kevinsearch/keyword",
  "version": "0.1.0",
  "private": false,
  "sideEffects": false,
  ...
  "dependencies": {
    "@kevinsearch/core": "workspace:*"
  }
}
```

Áp dụng pattern tương tự cho: `scan`, `agent`, `adapters/memory`, `adapters/sqlite`, `adapters/postgres`

**`packages/react/package.json`** — thêm peer dep:
```json
{
  "peerDependencies": {
    "react": ">=17",
    "react-dom": ">=17"
  },
  "dependencies": {
    "@kevinsearch/core": "workspace:*"
  }
}
```

**Deliverable:** 8 file `package.json` (core, keyword, scan, agent, memory, sqlite, postgres, react)

---

### TASK-005 — `tsconfig.json` cho từng package

Mỗi package extends base. Ví dụ `packages/core/tsconfig.json`:
```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "rootDir": "./src",
    "outDir": "./dist"
  },
  "include": ["src"]
}
```

**Deliverable:** 8 file `tsconfig.json`, tất cả đều `extends` root base

---

### TASK-006 — `tsup.config.ts` cho từng package

Mỗi package (trừ `apps/playground`) cần build config:

**`packages/core/tsup.config.ts`:**
```typescript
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

Pattern giống nhau cho tất cả packages. Chỉ `entry` có thể khác nếu cần sub-exports sau.

**Deliverable:** 8 file `tsup.config.ts`

---

### TASK-007 — Vitest config ở root

**Tạo `vitest.config.ts` ở root:**
```typescript
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      thresholds: {
        lines: 80,
      },
    },
  },
})
```

**Cài dependencies test ở root:**
```bash
pnpm add -D vitest @vitest/coverage-v8 fast-check
```

**Deliverable:** `vitest.config.ts` ở root

---

### TASK-008 — Changesets init

```bash
pnpm changeset init
```

Sau đó edit `.changeset/config.json`:
```json
{
  "$schema": "https://unpkg.com/@changesets/config@3.0.0/schema.json",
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

**Deliverable:** `.changeset/config.json` đã cấu hình

---

### TASK-009 — ESLint + Prettier config

**Cài:**
```bash
pnpm add -D eslint @typescript-eslint/parser @typescript-eslint/eslint-plugin prettier
```

**`eslint.config.js` ở root (flat config):**
```javascript
import tseslint from '@typescript-eslint/eslint-plugin'
import tsparser from '@typescript-eslint/parser'

export default [
  {
    files: ['packages/*/src/**/*.ts'],
    plugins: { '@typescript-eslint': tseslint },
    languageOptions: { parser: tsparser },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/explicit-function-return-type': 'warn',
      '@typescript-eslint/no-unused-vars': 'error',
    },
  },
]
```

**`.prettierrc`:**
```json
{
  "semi": false,
  "singleQuote": true,
  "trai
```

