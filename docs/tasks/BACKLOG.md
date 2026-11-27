# Backlog Foundation BPR-IMS

| ID | Pekerjaan | Status | Dependensi dan bukti penerimaan |
| --- | --- | --- | --- |
| FND-001 | Bootstrap workspace web dan API | REVIEW | Instalasi dari lockfile, lint, typecheck, build, dan smoke test. Lihat [handoff](handoffs/FND-001.md). |
| FND-002 | PostgreSQL lokal dan database pengujian | REVIEW | Migrasi dari database kosong, deploy ulang, dan pemisahan hak akses lulus. Lihat [handoff](handoffs/FND-002.md). |
| FND-003 | Pemeriksaan PR dan CI | REVIEW | Workflow dan pemeriksaan lokal tersedia. Konfirmasi remote, runner hosted, dan required status check masih terbuka. Lihat [handoff](handoffs/FND-003.md). |
| IAM-001 | Sesi OIDC | REVIEW | Implementasi dan uji lokal lulus. Review independen dan bukti MFA staging terbuka. Lihat [ADR 0004](../adr/0004-iam-oidc-session.md) dan [handoff](handoffs/IAM-001.md). |
| IAM-002 | Organisasi dan scope | BACKLOG | IAM-001, FND-002, dan persetujuan model organisasi. Uji izin serta penolakan lintas cabang di API. |
| IAM-003 | Permission registry dan enforcement | BACKLOG | IAM-002 serta matriks permission yang disetujui. Uji default deny, izin, dan scope secara terpisah. |
| AUDLOG-001 | Audit trail | BACKLOG | IAM-003, FND-002, serta keputusan tentang event dan pembaca audit. Uji sanitasi event, pencatatan, dan batas akses. |
| UI-001 | Shell dan design system | BACKLOG | FND-001 dan review desain. Integrasi akses memerlukan IAM-003. Periksa state yang disyaratkan, keyboard, kontras, dan viewport. |
| FND-004 | Verifikasi staging dan review G1 | BACKLOG | CI, IAM, audit trail, dan shell selesai direview. Tunjukkan MFA, akses sesuai scope, penolakan lintas scope, serta event audit dengan data sintetis. |

Daftar ini mengikuti urutan yang diusulkan untuk Foundation pada review proyek. Rujukan keputusan desain ada pada [Decisions](../DECISIONS.md).
