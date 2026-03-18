# @kevinsearch Distribution Guide

This guide covers how to install and deploy @kevinsearch packages across all target environments. Read the LICENSE and EULA.md before distributing or deploying commercially.

---

## Section 1 — Internal (Monorepo / Workspace)

Within this monorepo, packages reference each other via `workspace:*` protocol (pnpm workspaces). No registry calls are made.

```json
// package.json within the monorepo
{
  "dependencies": {
    "@kevinsearch/core": "workspace:*",
    "@kevinsearch/keyword": "workspace:*"
  }
}
```

Build all workspace packages before running the playground:

```bash
pnpm build        # Turborepo builds all packages in dependency order
pnpm --filter @kevinsearch/keyword build  # Build a single package
```

---

## Section 2 — Private Registry (Internal Team / Enterprise)

If publishing to a private npm registry (Verdaccio, GitHub Packages, AWS CodeArtifact, npm Enterprise), configure the following.

### .npmrc (project root or `~/.npmrc`)

```ini
# Scope all @kevinsearch packages to your private registry
@kevinsearch:registry=https://registry.your-org.com

# Auth token for private registry
//registry.your-org.com/:_authToken=${NPM_TOKEN}

# Public packages still resolve from npm
registry=https://registry.npmjs.org
```

### GitHub Actions — NPM_TOKEN Secret

Store your npm token as an **Actions secret** named `NPM_TOKEN`:

1. Go to your repository → Settings → Secrets → Actions
2. Add secret: `NPM_TOKEN` = your publish token
3. Use in CI:

```yaml
- name: Publish packages
  run: pnpm publish -r --no-git-checks
  env:
    NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}
```

### Provenance (npm ≥ 9.5, recommended)

Enable npm provenance attestation to link published packages to their CI/CD workflow:

```yaml
- name: Publish with provenance
  run: pnpm publish -r --no-git-checks --provenance
  env:
    NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}
  permissions:
    id-token: write   # Required for OIDC-based provenance
    contents: read
```

---

## Section 3 — Public npm

Publishing to the public npm registry requires:

1. npm account with access to the `@kevinsearch` scope
2. `NPM_TOKEN` set as a CI secret (see Section 2)
3. Changesets version bump applied before publish:

```bash
# Step 1 — Create a changeset
pnpm changeset

# Step 2 — Version packages (updates package.json + CHANGELOG.md)
pnpm changeset version

# Step 3 — Publish to npm
pnpm publish -r --no-git-checks
```

### dist-tags Strategy

| Tag | Command | Used For |
|-----|---------|----------|
| `latest` | `npm install @kevinsearch/keyword` | Stable releases |
| `next` | `npm install @kevinsearch/keyword@next` | Beta / RC releases before 1.0.0 |
| `enterprise` | `npm install @kevinsearch/keyword@enterprise` | Long-term support builds |

Apply a dist-tag after publish:

```bash
npm dist-tag add @kevinsearch/keyword@0.2.0 next
npm dist-tag add @kevinsearch/keyword@1.0.0 latest
```

---

## Section 4 — Serverless Deployment

### ⚠️ WARNING — Stream 3 (Agent / TransformersJSProvider) and Serverless

`TransformersJSProvider` uses `@xenova/transformers` which downloads ONNX models on first use. **This is incompatible with serverless cold-starts** in its default configuration.

| Issue | Impact |
|-------|--------|
| Cold-start model download | 2–15 s per cold-start (network + disk) |
| Bundle size | ONNX model files are 50–400 MB |
| Lambda `/tmp` size limit | 512 MB default (may overflow with large models) |

### Mitigation for Serverless

**Option A — Disable Stream 3 in serverless functions.** Use only `@kevinsearch/keyword` (Stream 1) and `@kevinsearch/scan` (Stream 2), which have zero cold-start overhead.

**Option B — Use a remote embedding provider.** Swap `TransformersJSProvider` for `OpenAIEmbeddingProvider` or `GeminiEmbeddingProvider` (Phase 3.7 opt-in). These make HTTP calls but have no cold-start disk I/O.

**Option C — Container-based Lambda (Section 5).** Pre-bake the ONNX model into the container image. Eliminates download latency at the cost of a larger image.

```typescript
// Stream 1 + 2 only — safe for any serverless runtime
import { KeywordEngine } from '@kevinsearch/keyword'
import { ScanEngine } from '@kevinsearch/scan'
import { InMemoryAdapter } from '@kevinsearch/adapter-memory'

const engine = new KeywordEngine(new InMemoryAdapter())
```

---

## Section 5 — Docker Container Deployment

### Pre-baking the ONNX Model (Stream 3)

When deploying `AgentEngine` in a container, download the model at **image build time** to eliminate cold-start latency at runtime.

```dockerfile
FROM node:22-alpine AS builder

WORKDIR /app
COPY package.json pnpm-lock.yaml .npmrc ./
RUN corepack enable && pnpm install --frozen-lockfile

COPY . .
RUN pnpm build

# Pre-download the default embedding model during image build
RUN node -e "
  const { pipeline } = require('@xenova/transformers');
  pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2')
    .then(() => { console.log('Model pre-baked.'); process.exit(0); });
"

FROM node:22-alpine AS runtime
WORKDIR /app
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
# Copy pre-baked model cache (avoids runtime download)
COPY --from=builder /root/.cache /root/.cache

ENV NODE_ENV=production
CMD ["node", "dist/index.js"]
```

### Environment Variables for Production

```bash
# Ollama (local LLM) — set to your Ollama server URL
OLLAMA_HOST=http://localhost:11434

# Override embedding model (optional — defaults to all-MiniLM-L6-v2)
KEVINSEARCH_EMBEDDING_MODEL=Xenova/all-MiniLM-L6-v2

# Force Node.js to find pre-baked model cache
HOME=/root
```

---

## Section 6 — Scale Selector

Choose your adapter based on dataset size. Mixing adapters in the same engine instance is **not supported**.

| Dataset Size | Adapter | Package | Notes |
|---|---|---|---|
| **0 – 10K records** | `InMemoryAdapter` | `@kevinsearch/adapter-memory` | Zero setup. All data in RAM. Resets on process restart. Best for dev, tests, small apps. |
| **10K – 1M records** | `SQLiteAdapter` | `@kevinsearch/adapter-sqlite` | File-based persistence. No server required. Uses `better-sqlite3` (synchronous). |
| **1M – 100M records** | `PostgresAdapter` | `@kevinsearch/adapter-postgres` | Requires PostgreSQL ≥ 14 with `pg_trgm` + optionally `pgvector`. Cursor pagination built-in. |
| **100M+ records** | Elasticsearch / Meilisearch | External service | Phase 3+ adapter. Pass a custom `IDataSource<T>` implementation. Not yet released. |
| **Vector search** | `pgvector` | `@kevinsearch/adapter-postgres` | Requires `pgvector` extension in Postgres. Used by `AgentEngine`'s `VectorStore`. |

### Quick Adapter Selection

```typescript
// 0–10K — zero setup
import { InMemoryAdapter } from '@kevinsearch/adapter-memory'

// 10K–1M — file persistence
import { SQLiteAdapter } from '@kevinsearch/adapter-sqlite'

// 1M–100M — full-scale SQL
import { PostgresAdapter } from '@kevinsearch/adapter-postgres'
```

---

## Section 7 — Version Stream Strategy (dist-tags)

@kevinsearch follows a three-track release strategy to allow gradual adoption at scale.

### Track Definitions

| Track | dist-tag | Audience | Stability | Install |
|-------|----------|----------|-----------|---------|
| **Stable** | `latest` | General use, production | Semver stable | `npm install @kevinsearch/keyword` |
| **Beta / RC** | `next` | Early adopters, pre-1.0.0 validation | May have breaking changes | `npm install @kevinsearch/keyword@next` |
| **Enterprise LTS** | `enterprise` | Long-term support customers | No breaking changes for 2 years | `npm install @kevinsearch/keyword@enterprise` |

### Phase → Track Mapping

| Phase | Version Range | Active Tag |
|-------|---------------|------------|
| Phase 0–3 (pre-stable) | `0.x.x` | `next` |
| Phase 4 GA | `1.0.0` | `latest` |
| Phase 4 LTS | LTS branch | `enterprise` |

### Pinning for Production

Always pin to a version range in `package.json`, not `@latest`:

```json
{
  "dependencies": {
    "@kevinsearch/core": "^1.0.0",
    "@kevinsearch/keyword": "^1.0.0"
  }
}
```

### Checking Available Tags

```bash
npm dist-tag ls @kevinsearch/keyword
```

---

## Additional Resources

- [LICENSE](./LICENSE) — Business Source License 1.1
- [EULA.md](./EULA.md) — End-User License Agreement (No-Compete, No White-Label)
- [PHASE3_ROADMAP.md](./PHASE3_ROADMAP.md) — Current roadmap and upcoming features
- npm: `https://www.npmjs.com/org/kevinsearch`
- GitHub: `https://github.com/kevinthi/kevinsearch`
- Issues: `https://github.com/kevinthi/kevinsearch/issues`
