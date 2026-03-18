# Migration Guides

Migration guides are published here for each major version of @kevinsearch.

## Versions

_No migration guides yet. The first guide will be published for v1.0.0 → v2.0.0._

---

## Deprecation Policy

- **Breaking change = semver MAJOR** + migration guide (mandatory before release)
- Old API receives `@deprecated` JSDoc for **one full MINOR version** before removal
- `npm deprecate @kevinsearch/core@"<2.0.0"` runs immediately after v2.0.0 publish
- Enterprise clients receive **6-month advance notice** for any MAJOR change

---

## Guide Template

Each future migration guide follows this structure:

```
docs/migration/v{N}-to-v{M}.md
├── Summary of breaking changes
├── Before / After code snippets for each breaking change
├── Automated codemod (if available — jscodeshift or ts-morph)
└── Timeline: deprecation date → removal date
```

---

## How to Contribute a Migration Guide

1. Copy the template above into `docs/migration/vN-to-vM.md`
2. Open a PR against `main` with the label `documentation`
3. Link from the relevant `CHANGELOG.md` entry
