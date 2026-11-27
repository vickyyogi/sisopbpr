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
| `GET /api/v1/auth/session` | HTTP 200 dengan `{ "authenticated": true, "csrfToken": "…" }` untuk sesi aktif. HTTP 401 jika sesi hilang atau kedaluwarsa. |
| `POST /api/v1/auth/logout` | Memerlukan header `Origin` sesuai origin aplikasi dan `X-CSRF-Token` dari sesi aktif. HTTP 200 dengan `{ "logoutUrl": "…" }` setelah sesi lokal dihapus. Browser melanjutkan navigasi ke URL yang dikembalikan. Origin atau CSRF salah menghasilkan HTTP 403. Permintaan dengan Origin yang benar serta sesi yang hilang menghasilkan HTTP 401. |

Jika IAM dinonaktifkan atau penyimpanan tidak tersedia, operasi autentikasi menghasilkan HTTP 503 dan liveness tetap tersedia. Browser hanya menerima cookie sesi opak.
