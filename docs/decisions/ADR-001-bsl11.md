# ADR-001 — Business Source License 1.1 (BUSL-1.1)

**Status:** Accepted  
**Date:** 2026-03-11  
**Deciders:** Kevin Thi (founder)

---

## Context

@kevinsearch needed a license that satisfies three conflicting forces:

1. **Free developer adoption** — the library must be free to use for development, evaluation, and non-commercial projects. Paywalling from day one kills adoption.
2. **Commercial IP protection** — prevent competitors from white-labeling or building competing search-as-a-service products without a commercial agreement.
3. **Enterprise trust** — enterprises hesitate to adopt libraries with no credible path to open-source. A perpetual proprietary license is a red flag for security and legal teams.

---

## Decision

Use **Business Source License 1.1 (BUSL-1.1)** with the following parameters:

| Parameter | Value |
|-----------|-------|
| Licensor | Kevin Thi |
| Change Date | 4 years from the date each file was committed |
| Change License | Apache License 2.0 |
| Additional Use Grant | Non-commercial use, internal business use, and evaluation are always permitted without a commercial license |

Complemented by `EULA.md` at the repo root which adds explicit no-compete and no-white-label clauses that BSL alone does not cover.

---

## Consequences

### Positive
- Free for individual developers, startups, and non-commercial projects → adoption not blocked
- Revenue path: any SaaS/product using @kevinsearch commercially must purchase a license
- Automatic conversion to Apache 2.0 after 4 years → community trust, no perpetual lock-in fear
- SPDX identifier `BUSL-1.1` is recognized by FOSSA, Snyk, and OpenSSF Scorecard

### Negative
- Not OSI-approved → some enterprise compliance scanners flag it as "non-standard"
- Some open-source communities avoid BUSL projects on principle
- Enforcement requires separate legal action — BSL is copyright protection only

---

## Alternatives Considered

| License | Rejected Because |
|---------|------------------|
| MIT | No protection — anyone can fork, rebrand, and sell a competing library |
| Apache 2.0 | Same as MIT for commercial use — no revenue path |
| GPL v3 | Copyleft repels proprietary product integrations — wrong use case |
| Elastic License 2.0 | No sunset clause — community concern; BUSL-1.1 has better enterprise acceptance |
| Commercial-only | Zero adoption — dev-first library requires free tier to build community |

---

## Review Schedule

Revisit this decision at v2.0.0 or when the first commercial license is signed — whichever comes first.
