# Backlog Foundation BPR-IMS

| ID | Pekerjaan | Status | Dependensi dan bukti penerimaan |
| --- | --- | --- | --- |
| FND-001 | Bootstrap workspace web dan API | REVIEW | Instalasi dari lockfile, lint, typecheck, build, dan smoke test. Lihat [handoff](handoffs/FND-001.md). |
| FND-002 | PostgreSQL lokal dan database pengujian | REVIEW | Migrasi dari database kosong, deploy ulang, dan pemisahan hak akses lulus. Lihat [handoff](handoffs/FND-002.md). |
| FND-003 | Pemeriksaan PR dan CI | REVIEW | Workflow dan pemeriksaan lokal tersedia. Konfirmasi remote, runner hosted, dan required status check masih terbuka. Lihat [handoff](handoffs/FND-003.md). |
| IAM-001 | Sesi OIDC | REVIEW | Implementasi dan uji lokal lulus. Review independen dan bukti MFA staging terbuka. Lihat [ADR 0004](../adr/0004-iam-oidc-session.md) dan [handoff](handoffs/IAM-001.md). |
| IAM-002 | Organisasi dan scope | REVIEW | Implementasi dan uji lokal lulus. Lihat [ADR 0005](../adr/0005-iam-organization-scope.md) dan [handoff](handoffs/IAM-002.md). |
| IAM-003 | Permission registry dan enforcement | REVIEW | Registry, guard default-deny, dan uji izin/scope terpisah lulus lokal. Lihat [handoff](handoffs/IAM-003.md). |
| AUDLOG-001 | Audit trail | REVIEW | Event append-only, `correlation ID`, dan pembaca terbatas lulus uji lokal. Lihat [ADR 0006](../adr/0006-audit-trail-foundation.md) dan [handoff](handoffs/AUDLOG-001.md). |
| UI-001 | Shell dan design system | REVIEW | Shell, navigasi berbasis capability, state loading/empty/error/forbidden/denied, tabel aksesibel, dan viewport kecil lulus uji lokal. Lihat [Design System](../DESIGN_SYSTEM.md) dan [handoff](handoffs/UI-001.md). |
| FND-004 | Verifikasi staging dan review G1 | BLOCKED | Bukti lokal G1 lulus (lint, typecheck, build, test, `test:db`, `test:iam`, security scan). Uji staging dan CI remote menunggu keputusan lingkungan (DEC-009, DEC-014), commit/PR, reviewer independen, dan persetujuan manusia. Lihat [handoff](handoffs/FND-004.md). |

Daftar ini mengikuti urutan yang diusulkan untuk Foundation pada review proyek. Rujukan keputusan desain ada pada [Decisions](../DECISIONS.md).
