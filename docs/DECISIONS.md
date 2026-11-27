# Log keputusan BPR-IMS

**Status** Draf untuk review  
**Tanggal draf** 27 November 2026  
**Rujukan** [Master PRD](MASTER_PRD.md), [Security](SECURITY.md), dan [IAM PRD](modules/IAM_PRD.md)

Catat pihak yang mengambil keputusan, tanggal, alasan, dan tautan bukti ketika keputusan dikonfirmasi. Peran pada daftar terbuka adalah usulan penanggung jawab sampai nama ditetapkan. Keputusan desain yang berdampak pada lintas domain, schema, otorisasi, atau integrasi perlu review dan persetujuan manusia sebelum implementasi.

## Konfirmasi yang tercatat

| ID | Tanggal | Konfirmasi | Sumber |
| --- | --- | --- | --- |
| DEC-001 | 27 November 2026 | Folder lokal sisopbpr adalah repository utama proyek. Pengguna mengizinkan inisialisasi Git dan penyusunan empat draf untuk review. | Arahan pengguna dalam chat. |
| DEC-002 | 27 November 2026 | Pengguna meminta pelaksanaan FND-001. G0 dan persetujuan desain yang berlaku tetap perlu dicatat sesuai workflow proyek. | Arahan pengguna dalam chat dan [workflow pengembangan](AI_AGENT_DEVELOPMENT_WORKFLOW.md). |
| DEC-012 | 27 November 2026 | Arahan pengguna untuk melanjutkan ditafsirkan sebagai izin menjalankan langkah bootstrap FND-001 dengan baseline awal. Persetujuan G0/G1 secara menyeluruh serta review desain lain tetap terbuka. | Arahan pengguna dalam chat dan [ADR Foundation](adr/0001-foundation-workspace.md). |
| DEC-013 | 27 November 2026 | Pengguna menyetujui ADR 0002 untuk FND-002, termasuk Prisma Migrate, pemisahan peran database, dan fixture migrasi disposable. | Arahan pengguna dalam chat dan [ADR 0002](adr/0002-postgresql-foundation.md). |
| DEC-014 | 27 November 2026 | Pengguna menyetujui ADR 0004 untuk implementasi IAM-001, termasuk OIDC dan schema sesi, dengan akun sintetis di lingkungan lokal/disposable. Parameter dan akses staging masih terbuka. | Arahan pengguna dalam chat dan [ADR 0004](adr/0004-iam-oidc-session.md). |

## Keputusan terbuka

| ID | Keputusan yang dibutuhkan | Usulan penanggung jawab | Pekerjaan yang bergantung |
| --- | --- | --- | --- |
| DEC-003 | Sahkan cakupan G0/G1, slice demonstrasi, kriteria keluar, dan pemilik persetujuan. | Pemilik proyek / Produk / Security | FND-001 dan gate G1 |
| DEC-004 | Setujui baseline monorepo dan ADR toolchain, termasuk versi, runtime, lockfile, remote, dan CI runner yang dipakai. | Engineering / DevOps | FND-001, FND-003 |
| DEC-005 | Pilih identity provider dan sahkan konfigurasi OIDC, MFA, sesi, provisioning, deprovisioning, serta akses darurat. | IT / Security | IAM-001, IAM-003 |
| DEC-006 | Sahkan model organisasi, assignment ganda, akses lintas cabang, sumber assignment, dan matriks permission. | Produk / Operations / Security | IAM-002, IAM-003 |
| DEC-007 | Sahkan cakupan aksi administratif, pemilik perubahan akses, delegasi, serta maker-checker yang berlaku. | Pemilik proses / Security | Mutasi administratif yang terdampak |
| DEC-008 | Tentukan klasifikasi data, cakupan event dan pembaca audit, retensi, perlindungan integritas, serta bukti yang dibutuhkan. | Security / Compliance / pemilik data | AUDLOG-001, gate G1 |
| DEC-009 | Putuskan lingkungan development/staging, akses container dan PostgreSQL, kapasitas, backup/restore, RPO/RTO, serta pemilik operasi. | DevOps / Infrastructure / Operations | FND-002, uji staging, gate produksi |
| DEC-010 | Konfirmasi vendor CBS, kontrak akses, pemetaan data, freshness, dan pemilik rekonsiliasi. | Pemilik CBS / Integrasi / Operations | Desain integrasi CBS |
| DEC-011 | Validasi sumber resmi kepatuhan dan applicability. Tetapkan pemilik aturan kredit, AML, audit, pengadaan, dan aturan domain lainnya. | Compliance / pemilik modul | PRD modul, Compliance Matrix, dan gate terkait |

## Kandidat ADR

- Bootstrap monorepo dan reproduksibilitas toolchain.
- Batas modul, kepemilikan schema, dan migrasi.
- Mekanisme sesi OIDC, model permission dan scope, serta pencabutan akses.
- Model audit, retensi, dan perlindungan integritas.

Isi tiap ADR dengan konteks, alternatif, keputusan, konsekuensi, status persetujuan, dan tautan task terkait.
