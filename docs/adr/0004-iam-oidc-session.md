# ADR 0004 Sesi OIDC Foundation

**Status** Disetujui pengguna untuk implementasi dan pengujian lokal IAM-001 pada 27 November 2026. Staging menunggu keputusan lingkungan.  
**Cakupan** IAM-001 dengan data sintetis  
**Rujukan** [IAM PRD](../modules/IAM_PRD.md), [Security](../SECURITY.md), [ADR PostgreSQL](0002-postgresql-foundation.md), dan [DEC-005](../DECISIONS.md)

## Konteks

Web Next.js dan API NestJS tersedia. API hanya menyediakan liveness. Belum ada konfigurasi identity provider, client OIDC, schema sesi, atau lingkungan staging yang terverifikasi. Keycloak adalah pilihan awal dari workflow pengembangan dan diajukan di ADR ini untuk development serta staging IAM-001.

## Keputusan yang disetujui untuk implementasi lokal

- Keycloak mengautentikasi pengguna. NestJS bertindak sebagai client OIDC confidential dan menyimpan sesi. Browser mengakses rute autentikasi NestJS melalui origin web yang sama. Lokal memakai proxy dengan tujuan loopback tetap. Staging memakai routing dan TLS yang disetujui oleh pengelola lingkungan, dengan hostname web dan Keycloak yang berbeda untuk membatasi cakupan cookie.
- Gunakan Authorization Code dengan PKCE S256. Server membuat state, nonce, dan code verifier per percobaan login. Redirect callback dan tujuan setelah logout berasal dari konfigurasi tetap dan didaftarkan secara persis pada client Keycloak.
- Backend memakai pustaka OIDC terpelihara untuk discovery, token exchange, dan validasi. Konfigurasi mematok issuer dan client per lingkungan. Callback memvalidasi state, nonce, signature, algoritma yang diizinkan, issuer, audience, waktu berlaku, serta authorized party bila relevan. Identitas internal sesi memakai pasangan issuer dan subject. Token OIDC dan secret client tidak dikirim ke JavaScript browser atau ditulis ke log.
- Browser menerima ID sesi acak dan opak. Cookie staging menggunakan prefiks `__Host-`, `Secure`, `HttpOnly`, `SameSite=Lax`, dan `Path=/` tanpa atribut Domain. Jika dev memakai HTTP, mode eksplisit hanya berlaku pada loopback, dengan nama cookie terpisah. Staging wajib menolak mode tersebut. Respons auth dan sesi memakai `Cache-Control: no-store`.
- Terapkan masa berlaku absolut tanpa refresh token untuk slice pertama. Batas sesi diperoleh dari konfigurasi yang disahkan per lingkungan dan tidak melebihi waktu berlaku ID token. Login sukses membuat ID sesi baru dan mengganti sesi lama yang terkait cookie browser. Cookie terhapus saat logout. Pencabutan sesi secara terpusat dan target waktu deprovisioning memerlukan keputusan lifecycle terpisah.
- Logout memakai POST, pemeriksaan Origin yang tepat, dan token CSRF per sesi melalui header khusus. Backend menghapus sesi lokal terlebih dahulu lalu dapat mengarahkan browser ke endpoint logout Keycloak. Keycloak memakai `client_id` dan redirect yang didaftarkan. Pengguna mungkin diminta mengonfirmasi logout. Sesi lokal tetap berakhir jika langkah Keycloak gagal. [Keycloak RP-Initiated Logout](https://www.keycloak.org/docs/latest/server_admin/index.html).

## Rancangan penyimpanan teknis

ADR ini mengajukan schema `iam_auth` untuk data teknis sesi. Tabel memakai primary key dari hash handle acak, timestamp UTC, dan indeks kedaluwarsa.

| Tabel | Data minimum | Operasi |
| --- | --- | --- |
| `iam_auth.oidc_login_transactions` | Hash handle, hash state, nonce, PKCE verifier, dan kedaluwarsa | Callback mengambil dan menghapus transaksi yang cocok dan belum kedaluwarsa secara atomik. Dua callback paralel hanya dapat mengonsumsi transaksi satu kali. |
| `iam_auth.sessions` | Hash handle, issuer, subject, token CSRF per sesi, waktu dibuat dan kedaluwarsa | API membaca sesi aktif, mengganti sesi pada login ulang, dan menghapus sesi saat logout. |

Prisma Migrate mencatat migrasi IAM di jalur riwayat aplikasi yang terpisah dari fixture FND-002. Migrator memiliki schema dan melakukan DDL. Role runtime memakai grant DML eksplisit hanya untuk tabel sesi yang diperlukan. Verifier bersifat sementara dan hanya tersedia bagi role server. Penghapusan transaksi dan sesi kedaluwarsa harus dibatasi per batch. Jalankan migrasi awal hanya pada PostgreSQL lokal/disposable dengan identitas sintetis. Persetujuan deployment atau migrasi staging diperlukan secara terpisah.

## Kontrak HTTP yang diajukan

| Rute | Perilaku |
| --- | --- |
| `GET /api/v1/auth/login` | Membuat transaksi, menetapkan cookie sementara, dan mengarahkan browser ke provider. |
| `GET /api/v1/auth/callback` | Memvalidasi transaksi dan respons OIDC sebelum membuat sesi. Berhasil diarahkan ke halaman aplikasi yang tetap. Kesalahan ditangani dengan respons aman tanpa token, detail provider, atau stack trace. |
| `GET /api/v1/auth/session` | Mengembalikan status sesi dan token CSRF untuk sesi valid. Sesi hilang, kedaluwarsa, atau telah dicabut menghasilkan HTTP 401. |
| `POST /api/v1/auth/logout` | Memvalidasi Origin dan token CSRF, mengakhiri sesi lokal, lalu memulai logout provider dengan tujuan akhir tetap. Permintaan dengan CSRF atau Origin salah menghasilkan HTTP 403. |

IAM-001 membuktikan autentikasi. Role aplikasi, permission, cabang, akses resource, dan maker-checker mengikuti review IAM-002/IAM-003 serta domain terkait. Alur pendaftaran pegawai, akses darurat, dan aturan pencabutan akses operasional tetap berada di DEC-005. Health endpoint tetap berfungsi sebagai liveness.

## MFA dan verifikasi

IT/Security perlu menyetujui alur MFA Keycloak dan nilai assurance yang diterima pada staging. Usulan untuk data sintetis adalah password dan TOTP dengan alur yang mewajibkan faktor kedua atau penyelesaian enrollment sebelum sesi dibuat. Backend menerima sesi staging hanya setelah claim assurance yang disetujui diverifikasi. Realm dan client lokal hanya untuk pengembangan.

| Pemeriksaan | Bukti yang diharapkan |
| --- | --- |
| Login dan MFA | Tester sintetis menuntaskan faktor kedua yang disyaratkan. Sesi aplikasi hanya dibuat setelah provider dan claim assurance valid. |
| Callback negatif | State, nonce, tanda tangan, issuer, audience, token kedaluwarsa, dan assurance salah ditolak. Uji pengulangan dan dua callback paralel memastikan tidak ada sesi ganda dari transaksi yang sama. |
| Sesi dan logout | Cookie memiliki atribut yang sesuai. Handle lama ditolak setelah logout atau kedaluwarsa. CSRF atau Origin tidak valid ditolak. Kegagalan logout provider tidak memulihkan sesi aplikasi. |
| Dependensi dan privilege | Uji startup konfigurasi invalid, discovery/JWKS gagal, role runtime ditolak saat DDL, serta regresi liveness, build, dan smoke test pada CI. |

Sebelum uji staging, tetapkan pemilik realm, URL dan origin yang disetujui, metode serta claim MFA, durasi transaksi dan sesi, pengaturan proksi/TLS, dan pengelola secret. Nilai konfigurasi rahasia diberikan melalui pengelola secret, dengan placeholder di repository.

## Alternatif

Menyimpan token di browser menambah paparan token pada klien. Penyimpanan sesi hanya dalam memori lebih sederhana untuk prototipe dan akan kehilangan sesi saat proses restart atau berpindah instance. PostgreSQL menyediakan state lintas instance dengan biaya review schema, pengelolaan masa berlaku, dan pemisahan privilege.

Rujukan protokol [RFC 9700](https://www.rfc-editor.org/rfc/rfc9700.html), [OpenID Connect Core](https://openid.net/specs/openid-connect-core-1_0.html), dan [Keycloak OIDC](https://www.keycloak.org/securing-apps/oidc-layers).
