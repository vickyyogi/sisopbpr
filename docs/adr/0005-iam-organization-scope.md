# ADR 0005 Model Organisasi, Scope Cabang, dan Baseline Permission Foundation

**Status** Disetujui pengguna pada 1 Desember 2026 untuk memulai IAM-002 (dan acuan matriks IAM-003) pada lingkungan lokal/disposable.  
**Cakupan** IAM-002 dan baseline matriks permission IAM-003 dengan data sintetis  
**Rujukan** [IAM PRD](../modules/IAM_PRD.md), [Security](../SECURITY.md), [ADR 0002](0002-postgresql-foundation.md), [ADR 0004](0004-iam-oidc-session.md), dan [DEC-006](../DECISIONS.md)

## Konteks

IAM-001 telah menyediakan autentikasi OIDC dan penyimpanan sesi (`iam_auth.sessions`) yang mengikat handle sesi ke pasangan `(issuer, subject)`. Sesuai `PRD-FND-03`, `SEC-FND-02`, serta skenario `IAM-AC-02` sampai `IAM-AC-05`, autentikasi saja tidak memberikan akses ke resource. Server harus memetakan identitas sesi ke staf internal, menentukan cakupan unit organisasi dari assignment tepercaya, memeriksa permission dan cakupan secara terpisah, serta menolak akses lintas cabang pada daftar, jumlah, metadata, dan detail.

## Keputusan DEC-006 untuk Foundation G1

1. **Sumber kebenaran identitas dan assignment di server**
   - Identitas sesi `(issuer, subject)` dipetakan ke baris staf internal di PostgreSQL (`iam_auth.users`).
   - Unit organisasi, assignment, dan daftar permission per role disimpan dan dievaluasi di server dari database, bukan dari query parameter, header, atau klaim bebas yang dikirim browser.
   - Resolusi akses dilakukan dari tabel `iam_auth` pada setiap permintaan terlindungi. Jika staf dinonaktifkan (`active = false`) atau assignment dicabut, permintaan berikutnya menggunakan sesi yang masih aktif langsung kehilangan akses tanpa menunggu sesi kedaluwarsa (`IAM-AC-05`).
   - Pada Gate G1, data organisasi, assignment, dan resource sintetis disediakan sebagai fixture/seed deterministik oleh role migrator. Mutasi administratif dan maker-checker mengikuti `DEC-007`.

2. **Model unit organisasi dan resource bercakupan cabang**
   - Unit organisasi (`iam_auth.organization_units`) memiliki pengenal stabil, kode unit (`code`), nama, tipe unit (`HEAD_OFFICE` atau `BRANCH`), serta status `active`.
   - Setiap resource yang tunduk pada cakupan organisasi memiliki `organization_unit_id` wajib (foreign key ke `iam_auth.organization_units`).

3. **Assignment ganda dan resolusi cakupan per-permission**
   - Seorang staf dapat memiliki nol, satu, atau beberapa assignment aktif (`iam_auth.user_assignments`).
   - Setiap assignment mengikat `(user_id, role_code, organization_unit_id, scope_mode, active)`.
   - `scope_mode` hanya memiliki dua nilai yang diizinkan:
     - `ASSIGNED_UNIT`: cakupan terbatas pada `organization_unit_id` pada baris assignment tersebut (untuk unit aktif).
     - `ALL_UNITS`: cakupan mencakup seluruh unit organisasi aktif; hanya sah bila `organization_unit_id` pada assignment tersebut bertipe `HEAD_OFFICE` dan masih aktif (ditegakkan pada constraint/validasi server).
   - **Isolasi assignment ganda**: Cakupan dihitung **hanya dari assignment aktif yang role-nya memuat permission yang sedang diminta**. Memiliki `Role A` di Cabang Bandung dan `Role B` di Cabang Surabaya tidak memberi pengguna hak menjalankan aksi `Role A` pada data Cabang Surabaya.

4. **Matriks permission baseline Foundation G1**
   - Kode permission menggunakan format `<domain>:<resource>:<action>`.
   - Matriks baseline untuk pengujian Foundation (`IAM-002` dan `IAM-003`):

| Role (`role_code`) | Permission yang diberikan | `scope_mode` yang diizinkan | Tujuan verifikasi |
| --- | --- | --- | --- |
| `BRANCH_VIEWER` | `foundation:synthetic_records:read` | `ASSIGNED_UNIT` | Akses baca daftar dan detail hanya untuk cabang yang ditugaskan (`IAM-AC-02`, `IAM-AC-03`). |
| `HO_REVIEWER` | `foundation:synthetic_records:read` | `ALL_UNITS` (hanya dari unit `HEAD_OFFICE`) | Akses baca lintas cabang yang sah dari kantor pusat serta penyempitan filter cabang (`IAM-AC-02`). |
| `AUDIT_REVIEWER` | `audit:events:read` | `ASSIGNED_UNIT` | Memisahkan permission audit dari resource sintetis dan menguji isolasi permission per assignment (`IAM-AC-04`). |
| `SESSION_ONLY` | *(tidak ada permission resource)* | `ASSIGNED_UNIT` | Pengguna memiliki sesi dan assignment aktif tetapi tanpa permission resource; ditolak `403 Forbidden` (`IAM-AC-04`). |

5. **Penegakan cakupan pada daftar, filter, jumlah, dan detail**
   - **Penyempitan filter klien**: Jika klien mengirim filter `organizationUnitId` (atau `unitCode`), server memeriksa apakah unit tersebut berada di dalam himpunan cakupan efektif pengguna untuk permission tersebut. Jika berada di luar cakupan efektif, server menolak permintaan dengan `HTTP 403 Forbidden` (tidak mengembalikan daftar kosong palsu atau jumlah baris cabang lain).
   - **Daftar dan jumlah**: Jika klien tidak mengirim filter unit, query database membatasi hasil dan `totalCount` dengan `WHERE organization_unit_id = ANY($allowed_unit_ids)`.
   - **Detail per ID**: Permintaan detail (`GET /api/v1/foundation/records/:id`) terhadap ID resource yang berada di luar `$allowed_unit_ids` ditolak dengan `HTTP 403 Forbidden` dan respons error standar tanpa membocorkan isi maupun metadata resource cabang lain (`IAM-AC-03`).
   - **Default deny**: Sesi tidak valid menghasilkan `HTTP 401 Unauthorized`. Sesi valid tanpa staf aktif, tanpa assignment aktif, tanpa permission yang disyaratkan, atau di luar cakupan menghasilkan `HTTP 403 Forbidden`.

## Rancangan penyimpanan teknis (`packages/database/iam`)

Tabel ditempatkan pada schema `iam_auth` yang dimiliki oleh `bpr_iam_migrator`. Pada G1, role runtime (`bpr_iam_runtime`) hanya diberikan hak `SELECT` pada tabel organisasi, assignment, dan resource sintetis (read-only di runtime; sehingga proses aplikasi tidak dapat memodifikasi hak akses atau assignment).

| Tabel | Kolom utama dan constraint | Grant `bpr_iam_runtime` |
| --- | --- | --- |
| `iam_auth.organization_units` | `id` (PK), `code` (UNIQUE), `name`, `unit_type` (`HEAD_OFFICE` \| `BRANCH`), `active` (boolean) | `SELECT` |
| `iam_auth.users` | `id` (PK), `issuer`, `subject`, `username`, `active` (boolean); `UNIQUE (issuer, subject)` | `SELECT` |
| `iam_auth.user_assignments` | `id` (PK), `user_id` (FK `users`), `organization_unit_id` (FK `organization_units`), `role_code`, `scope_mode` (`ASSIGNED_UNIT` \| `ALL_UNITS`), `active` (boolean); indeks pada `(user_id, active)` | `SELECT` |
| `iam_auth.synthetic_branch_records` | `id` (PK), `organization_unit_id` (FK `organization_units`), `reference_code` (UNIQUE), `title`, `created_at`; indeks pada `(organization_unit_id, id)` | `SELECT` |

## Kontrak HTTP yang diajukan untuk IAM-002

Respons menggunakan `Cache-Control: no-store` dan `Referrer-Policy: no-referrer`.

| Rute | Perilaku |
| --- | --- |
| `GET /api/v1/auth/session` | Kontrak IAM-001 tetap dipertahankan (`{ "authenticated": true, "csrfToken": "…" }`) untuk kompatibilitas klien. |
| `GET /api/v1/foundation/records` | Memerlukan sesi aktif dan permission `foundation:synthetic_records:read`. Mendukung query opsional `unitCode`. Mengembalikan `{ "items": [...], "total": N, "scopeUnits": [...] }` yang telah dibatasi cakupan efektif. Filter `unitCode` di luar cakupan menghasilkan `HTTP 403`. |
| `GET /api/v1/foundation/records/:id` | Memerlukan sesi aktif dan permission `foundation:synthetic_records:read`. Mengembalikan detail record jika `organization_unit_id` termasuk cakupan efektif. Jika record milik cabang lain atau pengguna tidak memiliki cakupan/izin, menghasilkan `HTTP 403`. Jika ID tidak ditemukan, menghasilkan `HTTP 404`. |

## Pembagian slice IAM-002 dan IAM-003

- **IAM-002 (Fokus Organisasi & Scope)**:
  - Migrasi Prisma `iam_auth` untuk `organization_units`, `users`, `user_assignments`, dan `synthetic_branch_records` dengan grant `SELECT` bagi `bpr_iam_runtime`.
  - Resolusi identitas `(issuer, subject)` ke assignment organisasi aktif dan himpunan unit yang diizinkan.
  - Endpoint `GET /api/v1/foundation/records` dan `GET /api/v1/foundation/records/:id` beserta pengujian integrasi lintas cabang (Cabang A vs Cabang B vs Kantor Pusat vs pengguna dengan dua assignment berbeda cabang).
- **IAM-003 (Fokus Permission Registry & Enforcement Terpusat)**:
  - Registry permission deklaratif di `apps/api/src/auth/permissions.ts` (`PERMISSIONS`, `ROLE_PERMISSIONS`) dengan evaluasi murni `evaluatePermissionScope` yang menolak permission tidak terdaftar (`unregistered_permission`), assignment kosong/tidak valid (`no_assignment`), dan role tanpa permission (`missing_permission`).
  - `PermissionGuard` global (`APP_GUARD`) bersifat default deny: setiap route tanpa `@PublicRoute()` atau `@RequirePermission()` ditolak. Guard menaruh `AuthorizedScope` pada request, lalu controller menyempitkan unit (`narrowScopeUnits`) dan memeriksa unit record (`assertRecordUnitScope`) secara terpisah.
  - Pengujian unit registry dan guard di `apps/api/test/health.test.mjs`, serta pengujian integrasi default deny dan pencabutan akses di `infrastructure/iam/iam.test.mjs`.

## Alternatif yang dipertimbangkan

1. **Menyimpan cabang dan role di dalam klaim token OIDC / sesi saat login**: Ditolak untuk otorisasi utama karena perubahan cabang, penonaktifan staf, atau pencabutan assignment tidak akan berlaku sampai sesi kedaluwarsa, serta mencampur konfigurasi aplikasi internal dengan klaim penyedia identitas.
2. **Memberikan role runtime hak tulis (`INSERT`/`UPDATE`/`DELETE`) pada tabel assignment di G1**: Ditolak karena G1 belum mengimplementasikan alur administrasi dengan maker-checker (`DEC-007`). Membatasi `bpr_iam_runtime` hanya pada `SELECT` mencegah eskalasi hak akses melalui kompromi proses aplikasi.
