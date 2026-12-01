# Spesifikasi API BPR-IMS

## Foundation

### `GET /api/v1/health`

Endpoint liveness yang tersedia pada API lokal. Respons sukses memiliki status HTTP 200 dengan `Content-Type: application/json`.

```json
{ "status": "ok" }
```

Respons hanya menunjukkan bahwa proses HTTP dapat menjawab. Endpoint tidak mengungkap detail konfigurasi atau menguji kesiapan database, identity provider, maupun CBS. Desain readiness dan akses dari luar loopback mengikuti review infrastruktur.

Implementasi dan smoke test untuk kontrak ini tercatat di task FND-001.

## IAM-001

Rute autentikasi dilayani oleh NestJS melalui origin web yang sama. Respons menggunakan `Cache-Control: no-store` dan `Referrer-Policy: no-referrer`.

| Rute | Respons |
| --- | --- |
| `GET /api/v1/auth/login` | HTTP 303 ke Keycloak dan cookie transaksi sementara. |
| `GET /api/v1/auth/callback` | HTTP 303 ke `/` setelah sesi dibuat, atau ke `/?auth=failed` jika transaksi atau respons identitas tidak valid. |
| `GET /api/v1/auth/session` | HTTP 200 dengan `{ "authenticated": true, "csrfToken": "…", "capabilities": ["foundation:synthetic_records:read"] }` untuk sesi aktif. `capabilities` hanya memuat permission terdaftar yang benar-benar dimiliki staf pada assignment aktif dan cakupan yang sah; daftar kosong berarti sesi aktif tanpa permission resource. HTTP 401 jika sesi hilang atau kedaluwarsa. |
| `POST /api/v1/auth/logout` | Memerlukan header `Origin` sesuai origin aplikasi dan `X-CSRF-Token` dari sesi aktif. HTTP 200 dengan `{ "logoutUrl": "…" }` setelah sesi lokal dihapus. Browser melanjutkan navigasi ke URL yang dikembalikan. Origin atau CSRF salah menghasilkan HTTP 403. Permintaan dengan Origin yang benar serta sesi yang hilang menghasilkan HTTP 401. |

Jika IAM dinonaktifkan atau penyimpanan tidak tersedia, operasi autentikasi menghasilkan HTTP 503 dan liveness tetap tersedia. Browser hanya menerima cookie sesi opak.

## IAM-002

Endpoint resource sintetis bercakupan organisasi dilayani melalui origin web yang sama dengan header `Cache-Control: no-store` dan `Referrer-Policy: no-referrer`.

| Rute | Respons |
| --- | --- |
| `GET /api/v1/foundation/records` | Memerlukan cookie sesi aktif dan assignment aktif dengan permission `foundation:synthetic_records:read`. Mendukung query opsional `unitCode` (`^[A-Z0-9_-]{2,32}$`). HTTP 200 mengembalikan `{ "items": [{ "id": "…", "referenceCode": "…", "title": "…", "unitCode": "…" }], "total": N, "scopeUnits": ["…"] }` yang dibatasi pada unit aktif dalam cakupan pengguna. Filter `unitCode` tidak valid menghasilkan HTTP 400. Sesi hilang/kedaluwarsa menghasilkan HTTP 401. Staf nonaktif, tanpa assignment, tanpa permission, atau filter `unitCode` di luar cakupan menghasilkan HTTP 403. |
| `GET /api/v1/foundation/records/:id` | Memerlukan cookie sesi aktif dan assignment aktif dengan permission `foundation:synthetic_records:read`. HTTP 200 mengembalikan `{ "id": "…", "referenceCode": "…", "title": "…", "unitCode": "…" }` bila record berada dalam cakupan unit aktif pengguna. Format `id` tidak valid menghasilkan HTTP 400. Sesi hilang/kedaluwarsa menghasilkan HTTP 401. Record milik cabang di luar cakupan atau unit nonaktif menghasilkan HTTP 403 tanpa membocorkan isi record. Record tidak ditemukan menghasilkan HTTP 404. |

Jika IAM dinonaktifkan atau penyimpanan tidak tersedia, endpoint menghasilkan HTTP 503.

## IAM-003

Registry permission dan penegakan default deny berlaku pada seluruh route API.

- `PermissionGuard` terpasang sebagai `APP_GUARD`. Route tanpa `@PublicRoute()` (misalnya `GET /api/v1/health` dan `/api/v1/auth/*`) dan tanpa `@RequirePermission()` ditolak dengan HTTP 401 (sesi hilang) atau HTTP 403 (sesi valid tanpa permission terdaftar).
- Kode permission terdaftar (`PERMISSIONS`): `foundation:synthetic_records:read` dan `audit:events:read`. Permission di luar registry selalu ditolak.
- Matriks role: `BRANCH_VIEWER` dan `HO_REVIEWER` memegang `foundation:synthetic_records:read`; `AUDIT_REVIEWER` memegang `audit:events:read`; `SESSION_ONLY` tidak memegang permission resource.
- Pemeriksaan permission dan cakupan dijalankan terpisah: guard memvalidasi session, staf aktif, assignment aktif, `scope_mode`, dan permission; controller membatasi daftar/detail ke unit yang diizinkan.

## AUDLOG-001

Event audit append-only dengan `correlation ID` dan pembaca terbatas.

- Setiap respons menyertakan header `X-Correlation-Id`. Nilai dari klien dipertahankan bila cocok `^[A-Za-z0-9._-]{8,64}$`; selain itu server membangkitkan UUID v4.
- Event yang dicatat: `auth.login_succeeded`, `auth.logout`, `auth.session_rejected`, `foundation.records.read`, `foundation.records.denied`.
- `audit.events` tidak menyimpan cookie, token, handle sesi, kode otorisasi, atau isi/title record. Aktor disimpan sebagai `actor_issuer`/`actor_subject`; proses runtime hanya memiliki hak `SELECT` dan `INSERT`.

| Rute | Respons |
| --- | --- |
| `GET /api/v1/audit/events` | Memerlukan sesi aktif dan permission `audit:events:read` (role `AUDIT_REVIEWER`). HTTP 200 mengembalikan `{ "items": [{ "correlationId": "…", "actorSubject": "…", "action": "…", "entityType": "…", "entityId": "…", "organizationUnitId": "…", "outcome": "SUCCESS" \| "DENIED", "createdAt": "…" }] }` maksimum 200 baris terbaru. Assignment `ASSIGNED_UNIT` hanya menerima event unit tersebut; `ALL_UNITS` dari `HEAD_OFFICE` juga menerima event autentikasi tingkat sistem (`organizationUnitId` null). Filter opsional `correlationId` (`^[A-Za-z0-9._-]{8,64}$`) dan `action` (allowlist) yang tidak valid menghasilkan HTTP 400. Sesi hilang menghasilkan HTTP 401; tanpa permission audit menghasilkan HTTP 403. |
