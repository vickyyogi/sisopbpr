# Master PRD BPR-IMS

**Status** Draf untuk review  
**Tanggal draf** 27 November 2026  
**Persetujuan produk** Menunggu pemilik proyek  
**Sumber** [Workflow pengembangan](AI_AGENT_DEVELOPMENT_WORKFLOW.md) dan [instruksi proyek](../AGENTS.md)

## Tujuan dan batas sistem

BPR Integrated Management System mendukung proses internal BPR, termasuk pengelolaan pekerjaan, dokumen, keputusan, dan monitoring. Core Banking System (CBS) tetap menjadi sumber resmi data rekening dan transaksi. Akses CBS memerlukan kontrak integrasi yang disetujui. Penulisan langsung ke CBS dilarang.

Di luar cakupan BPR-IMS adalah penggantian CBS, pembukuan rekening, perubahan saldo, pencairan dana langsung, dan pengiriman laporan regulator secara otomatis tanpa otorisasi.

## Aktor dan hasil yang dituju

Pengguna adalah staf internal dan fungsi pengawasan bank yang mendapat akses sesuai tanggung jawabnya. Nama peran, struktur organisasi, cakupan lintas cabang, serta pemilik setiap proses menunggu penetapan. Pemilik proses mengesahkan kebutuhan dan skenario UAT modulnya. IT, Security, Compliance, dan Operations meninjau kontrol dan kesiapan sesuai tanggung jawab yang ditetapkan pemilik proyek.

| Gate | Cakupan yang diusulkan | Hasil yang diperiksa |
| --- | --- | --- |
| G0 | Discovery dan desain dasar | Cakupan, risiko, pemilik keputusan, dan keputusan desain yang diperlukan tercatat serta direview. |
| G1 | Repository, IAM, organisasi, permission, audit trail, CI, dan shell aplikasi | Login dengan MFA di staging, pengujian penolakan akses, dan bukti audit dengan data sintetis. |
| G2 | Workflow, task inbox, dokumen, notifikasi | Bukti akses dokumen, maker-checker, retry, dan penanganan tindakan serentak. |
| G3 | Loan Origination System (LOS) | Alur pengajuan sintetis sampai checklist realisasi administratif, sesuai desain yang disetujui. |
| G4 | CRM dan Collection | Proses lead dan penagihan dengan pembatasan cakupan serta bukti rekonsiliasi untuk data terintegrasi. |
| G5 | Risk, Internal Audit, dan AML/APU-PPT/PPPSPM | Bukti independensi pemeriksaan, kerahasiaan kasus, dan validasi aturan oleh pemilik proses. |
| G6 | ERP, Asset, Inventory, dan Procurement | Jejak aset/persediaan serta alur pengadaan sesuai desain dan aturan yang disetujui. |
| G7 | Kesiapan produksi | UAT, persetujuan rilis, pengujian pemulihan, dan rencana penanganan kegagalan perubahan. |

## Persyaratan Foundation untuk review

| ID | Kebutuhan | Kriteria penerimaan yang diusulkan | Rujukan pekerjaan |
| --- | --- | --- | --- |
| PRD-FND-01 | Workspace web dan API dapat dibangun secara berulang. | Checkout bersih dapat memasang dependensi dari lockfile serta menjalankan lint, typecheck, build, dan smoke test sesuai task. | FND-001, FND-003 |
| PRD-FND-02 | Staf dapat memakai sesi dari identity provider yang disetujui. | Staging dengan akun sintetis menunjukkan login dan MFA, logout, kedaluwarsa sesi, dan penolakan token tidak valid. | IAM-001, FND-004 |
| PRD-FND-03 | Akses dibatasi berdasarkan permission serta cakupan organisasi dan resource. | API mengizinkan akses yang sah dan menolak akses lintas cakupan pada daftar serta detail, termasuk jumlah dan metadata yang dapat membocorkan data. | IAM-002, IAM-003 |
| PRD-FND-04 | Aktivitas yang dipilih untuk audit dapat ditelusuri. | Skenario yang disetujui menghasilkan event yang dapat ditelusuri melalui correlation ID. Akses dan modifikasi event dibatasi serta diuji. | AUDLOG-001, FND-004 |
| PRD-FND-05 | Pengguna dapat menjalankan alur Foundation melalui shell yang konsisten. | Navigasi, keyboard dan fokus, kontras, serta keadaan loading, empty, error, dan forbidden direview dengan data sintetis. | UI-001 |

Slice G1 yang diusulkan memakai satu resource sintetis untuk akses baca dan satu event audit yang disetujui. Alur perubahan akses administratif memerlukan keputusan terpisah mengenai cakupan, kewenangan, dan maker-checker. Workflow bisnis, penyimpanan dokumen, dan integrasi CBS direncanakan di gate berikutnya.

## Dokumen pendukung dan keterlacakan

- [IAM PRD](modules/IAM_PRD.md) memuat aktor dan skenario penerimaan Foundation. PRD modul lain disiapkan sebelum implementasinya.
- [Security](SECURITY.md) memuat baseline kontrol dan bukti pemeriksaan. Pemilik Compliance memvalidasi applicability dan sumber resmi sebelum mengisi Compliance Matrix.
- [Decisions](DECISIONS.md) mencatat status persetujuan dan pertanyaan terbuka. Arsitektur, ADR, ERD, spesifikasi API, dan design system disiapkan sebelum pekerjaan yang bergantung pada desain tersebut.
- Backlog mencatat kebutuhan, task, penanggung jawab, dan gate. Handoff menghubungkan perubahan, hasil pengujian yang benar-benar dijalankan, review, dan persetujuan.

Target kapasitas, kinerja, ketersediaan, RPO/RTO, retensi, dan kebijakan domain menunggu keputusan pemilik yang berwenang. Kelulusan G1 memerlukan bukti CI dan hasil uji staging dengan data sintetis, review independen, serta persetujuan manusia.
