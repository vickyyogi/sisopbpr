# ADR 0006 Audit Trail Foundation (Append-Only dan Correlation ID)

**Status** Disetujui pengguna pada 1 Desember 2026 untuk implementasi dan pengujian lokal AUDLOG-001 dengan data sintetis.  
**Cakupan** AUDLOG-001 pada Gate G1 Foundation  
**Rujukan** [Master PRD](../MASTER_PRD.md), [IAM PRD](../modules/IAM_PRD.md), [Security](../SECURITY.md), [ADR 0002](0002-postgresql-foundation.md), [ADR 0005](0005-iam-organization-scope.md), dan [DEC-008](../DECISIONS.md)

## Konteks

`PRD-FND-04`, `SEC-FND-03`, dan `IAM-AC-06` mensyaratkan agar aktivitas Foundation yang disetujui menghasilkan event audit yang memuat aktor, aksi, target, waktu, hasil, dan `correlation ID`, dapat ditelusuri oleh pemeriksa berwenang (`audit:events:read`), tidak mencatat kredensial/token/payload sensitif, serta dilindungi dari pengubahan atau penghapusan oleh proses runtime aplikasi.

## Keputusan Baseline G1 (DEC-008)

1. **Schema terpisah dan hak akses append-only (`audit.events`)**
   - Gunakan schema `audit` yang dimiliki oleh `bpr_iam_migrator`.
   - Role aplikasi `bpr_iam_runtime` hanya diberikan hak `SELECT` dan `INSERT` pada `audit.events` (beserta `USAGE, SELECT` pada sequence ID).
   - `bpr_iam_runtime` tidak memiliki hak `UPDATE`, `DELETE`, atau `TRUNCATE`. Upaya mengubah atau menghapus baris audit oleh proses aplikasi ditolak oleh PostgreSQL (`42501`).

2. **Allowlist event Foundation G1**
   - Kolom `action` dibatasi dengan constraint database dan tipe aplikasi pada lima event berikut:
     - `auth.login_succeeded`: sesi baru berhasil dibuat setelah callback OIDC valid.
     - `auth.logout`: sesi lokal berhasil diakhiri oleh pengguna.
     - `auth.session_rejected`: callback OIDC tidak valid, atau permintaan menyertakan cookie sesi yang tidak lagi valid/kedaluwarsa. Permintaan tanpa cookie sesi (pengunjung anonim) tidak dicatat.
     - `foundation.records.read`: pembacaan daftar atau detail resource sintetis berhasil.
     - `foundation.records.denied`: pembacaan daftar atau detail resource sintetis ditolak (`403 Forbidden`) karena ketiadaan permission atau pelanggaran cakupan cabang.
   - Kolom `outcome` dibatasi pada `'SUCCESS'` atau `'DENIED'`.

3. **Sanitasi melalui skema tanpa kolom payload bebas**
   - Tabel `audit.events` hanya menyimpan kolom terstruktur: `id`, `correlation_id`, `actor_issuer`, `actor_subject`, `action`, `entity_type`, `entity_id`, `organization_unit_id`, `outcome`, dan `created_at`.
   - Tabel tidak menyediakan kolom JSON/teks bebas untuk payload request, cookie, handle sesi, token CSRF, authorization code, PKCE verifier, ID token, maupun judul/isi record bisnis.
   - `entity_id` hanya disimpan bila cocok dengan pola pengenal aman (`^[A-Za-z0-9_-]{1,64}$`); input yang tidak lolos validasi format tidak disalin ke log audit.

4. **Correlation ID (`X-Correlation-Id`)**
   - Jika request menyertakan header `X-Correlation-Id` yang valid (`^[A-Za-z0-9._-]{8,64}$`), server mempertahankan nilai tersebut. Jika header tidak ada atau tidak sesuai pola, server membangkitkan UUID v4 baru.
   - Nilai `X-Correlation-Id` selalu dikembalikan pada header respons dan disimpan pada baris `audit.events` yang dipicu oleh request tersebut.

5. **Pembatasan pembaca audit (`GET /api/v1/audit/events`)**
   - Endpoint dilindungi oleh `PermissionGuard` dengan `@RequirePermission('audit:events:read')` yang hanya diberikan kepada role `AUDIT_REVIEWER`.
   - Role operasional seperti `BRANCH_VIEWER`, `HO_REVIEWER`, dan `SESSION_ONLY` ditolak (`HTTP 403`).
   - Cakupan pembaca audit mengikuti `scope_mode` assignment `AUDIT_REVIEWER`:
     - `ALL_UNITS` (dari unit `HEAD_OFFICE`): dapat menelusuri seluruh event audit pada unit aktif maupun event autentikasi tingkat sistem (`organization_unit_id IS NULL`).
     - `ASSIGNED_UNIT` (pada unit cabang): hanya dapat membaca event audit yang terkait dengan unit cabang yang ditugaskan (`organization_unit_id = ANY($allowed_unit_ids)`).
   - Mendukung filter query opsional `correlationId` dan `action`.

6. **Retensi**
   - Tidak ada penghapusan/pruning otomatis pada `audit.events` di Gate G1. Kebijakan retensi dan pengarsipan produksi tetap terbuka pada `DEC-008`.
