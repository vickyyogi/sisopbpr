# Handoff AUDLOG-001

**Status** REVIEW. Implementasi dan pengujian lokal selesai untuk audit trail append-only Foundation.

## Perubahan

- `packages/database/iam/schema.prisma` dan migrasi `20261202000000_audit_events`: schema `audit` dengan tabel `audit.events` (koridensi, aktor, aksi, entitas, unit, hasil, waktu). Constraint `CHECK` membatasi `action` ke lima event dan `outcome` ke `SUCCESS`/`DENIED`. `bpr_iam_runtime` hanya menerima `SELECT` dan `INSERT`.
- `infrastructure/iam/bootstrap-test.sql`: schema `audit` dimiliki `bpr_iam_migrator` dan `USAGE` diberikan ke `bpr_iam_runtime`.
- `apps/api/src/auth/auth.store.ts`: penulisan dan pembacaan event audit, plus lookup unit untuk atribusi penolakan filter.
- `apps/api/src/auth/auth.service.ts`: pencatatan `auth.login_succeeded`, `auth.logout`, `auth.session_rejected`, `foundation.records.read`, `foundation.records.denied`; endpoint pembaca `listAuditEvents` dengan filter allowlist dan cakupan unit.
- `apps/api/src/auth/auth.controller.ts`: header `X-Correlation-Id` diterapkan guard untuk semua route, `AuditEventsController` (`GET /api/v1/audit/events`) dengan `@RequirePermission('audit:events:read')`.
- `apps/api/src/auth/permissions.ts`: `AUDIT_ACTIONS` allowlist dan penanda `allUnits` pada keputusan akses.
- Uji: `apps/api/test/health.test.mjs` (kontrak 503, header koridensi, keputusan akses) dan `infrastructure/iam/iam.test.mjs` (append-only runtime, isolasi cakupan pembaca, sistem event, filter).
- Kontrak dan keputusan dicatat di [ADR 0006](../../adr/0006-audit-trail-foundation.md), [API Spec](../../API_SPEC.md), dan [DECISIONS](../../DECISIONS.md).

## Verifikasi lokal

| Pemeriksaan | Hasil |
| --- | --- |
| `pnpm lint`, `pnpm typecheck`, `pnpm build`, dan `pnpm test` | Exit 0. `GET /api/v1/audit/events` mengembalikan 503 (`no-store`) saat IAM nonaktif; header `X-Correlation-Id` diteruskan/dibangkitkan. |
| `pnpm test:iam` | Exit 0. Runtime ditolak (`42501`) saat `UPDATE`, `DELETE`, atau `TRUNCATE` `audit.events`. Event login, logout, pembacaan, dan penolakan tercatat. Auditor `ASSIGNED_UNIT` hanya melihat event cabangnya; auditor `ALL_UNITS` melihat event cabang dan autentikasi sistem. Filter `correlationId`/`action` tervalidasi. |
| `pnpm test:db` dan `node scripts/ci-security.mjs` | Exit 0. Fixture FND-002 lulus; Gitleaks dan Semgrep SAST 0 temuan. |

## Batas verifikasi dan handoff

Penulisan audit bersifat best effort: kegagalan menulis event tidak menggagalkan permintaan dan hanya menghasilkan peringatan, karena desain outbox/transaksional belum disetujui. Retensi, arsip, dan integrasi SIEM tetap terbuka di `DEC-008`. Event `audit.events` belum memiliki hash chain; deteksi manipulasi mengandalkan hak append-only dan pemisahan role database.
