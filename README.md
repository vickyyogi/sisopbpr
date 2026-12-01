# BPR Integrated Management System

Foundation workspace for the internal BPR-IMS web and API applications. Project scope and controls are documented in the [Master PRD](docs/MASTER_PRD.md) and [security baseline](docs/SECURITY.md).

## Local setup

Use Node.js 22.23.5 and pnpm 11.25.0. Install pnpm as a Node CLI with `npm install --global pnpm@11.25.0` if needed.

```sh
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
pnpm test
```

`pnpm test` builds the applications before running HTTP smoke tests. Run `pnpm build` to build both applications separately from the tests.

Start the workspace locally with `pnpm dev`. The web application listens at `http://127.0.0.1:3000`. The API listens at `http://127.0.0.1:3001/api/v1/health`. The health response has one field, `"status": "ok"`, and indicates that the HTTP process is responding.

| Workspace | Purpose |
| --- | --- |
| `apps/web` | Next.js App Router entry point |
| `apps/api` | NestJS API entry point |

The bootstrap runs without external services. Follow the [workflow](docs/AI_AGENT_DEVELOPMENT_WORKFLOW.md) and use synthetic data for development and tests.

## PostgreSQL lokal

Gunakan Docker Compose dengan konteks Docker lokal. Buat berkas `.secrets/postgres-dev-password` yang berisi secret acak untuk database development. PowerShell dapat membuatnya tanpa menampilkan nilainya.

```powershell
[void][System.IO.Directory]::CreateDirectory('.secrets')
$secretFile = '.secrets/postgres-dev-password'
if (-not (Test-Path -LiteralPath $secretFile)) {
    node -e "require('node:fs').writeFileSync(process.argv[1], require('node:crypto').randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 })" $secretFile
}
docker compose up -d --wait postgres
pnpm test:db
```

Database development tersedia di `127.0.0.1:55432` dengan nama `bpr_ims_dev`. Akun bootstrap `bpr_bootstrap` hanya untuk penyiapan infrastruktur lokal. Jalankan `docker compose stop postgres` untuk menghentikan layanan dengan tetap menyimpan volume dan secret. Mengganti isi file secret setelah inisialisasi tidak mengubah password pada database.

`pnpm test:db` membangun runner Prisma dari lockfile dan menyiapkan PostgreSQL sementara dengan jaringan internal, secret acak, dan proyek Compose unik. Pengujian menerapkan fixture migrasi yang tersimpan di `packages/database/test/fixtures`, menjalankannya ulang, memeriksa hak runtime, lalu membersihkan resource pengujian. Database development tidak perlu dimulai. Build pertama memerlukan akses registry paket dan image. Desain dan cakupan persetujuan tercatat di [ADR PostgreSQL](docs/adr/0002-postgresql-foundation.md).

## Uji coba lokal (demo)

Demo lokal memakai PostgreSQL Docker, provider OIDC sintetis di loopback, dan data sintetis. Tidak memerlukan Keycloak maupun kredensial nyata. Prasyarat: Docker aktif dan `pnpm install` sudah dijalankan.

```sh
pnpm demo:setup
pnpm demo
```

Buka `http://127.0.0.1:3000`. Halaman masuk demo menawarkan tiga peran sintetis:

| Peran | Capability | Cakupan |
| --- | --- | --- |
| Staf Cabang Bandung | `foundation:synthetic_records:read` | `BR-BDG` saja |
| Reviewer Kantor Pusat | `foundation:synthetic_records:read` | semua unit aktif |
| Auditor Internal | `audit:events:read` | semua unit + event autentikasi sistem |

`pnpm demo:setup` bersifat idempoten: menyalakan PostgreSQL development, membuat database `bpr_ims_iam` beserta role dan schema `iam_auth`/`audit`, menerapkan migrasi, dan mengisi unit, pengguna, assignment, serta record sintetis. Secret dibuat acak di `.secrets/` dan `apps/api/.env.local` hanya ditulis bila belum ada. `pnpm demo` menjalankan provider OIDC demo (`127.0.0.1:8081`), API (`3001`), dan web (`3000`); hentikan dengan `Ctrl+C`.

Provider OIDC demo hanya menerima alamat loopback dan memilih peran tanpa kata sandi; jangan dipakai di luar lingkungan lokal. Untuk memulai dari awal, hentikan demo lalu jalankan `docker compose down -v` dan hapus `.secrets/iam-migrator-password`, `.secrets/iam-runtime-password`, `.secrets/iam-client-secret`, `.secrets/demo.env`, serta `apps/api/.env.local` sebelum `pnpm demo:setup` lagi.

## Pemeriksaan CI

Jalankan perintah berikut dari root workspace untuk memeriksa perubahan lokal.

```sh
node scripts/ci-security.mjs
pnpm install --frozen-lockfile
pnpm audit --audit-level high
pnpm lint
pnpm typecheck
pnpm build
pnpm test
pnpm test:db
```

Scanner dan pengujian database menggunakan Docker. Tambahkan `--history` pada perintah scanner di clone Git lengkap yang sudah memiliki commit untuk ikut memeriksa riwayat kandidat. Runner GitHub Actions memakai opsi tersebut. Detail rancangan dan langkah aktivasi ada di [ADR CI](docs/adr/0003-pr-checks.md).

## Login OIDC Foundation

```sh
pnpm test:iam
```

Pengujian membuat PostgreSQL dan Keycloak lokal yang disposable, mengimpor realm sintetis, dan menerapkan migrasi IAM. Container hanya memakai port loopback dinamis dan dihentikan setelah uji. Akun, secret client, dan secret TOTP fixture dibuat sementara di luar repository. Perintah memerlukan Docker lokal.

Untuk memakai konfigurasi development sendiri, salin `apps/api/.env.example` ke `apps/api/.env.local` dan gunakan realm serta akun sintetis pada loopback. Daftarkan callback `http://127.0.0.1:3000/api/v1/auth/callback` dan redirect logout `http://127.0.0.1:3000/`. Client confidential memerlukan Authorization Code, PKCE S256, dan ACR yang dipetakan ke alur MFA realm. Berkas contoh tidak menyediakan kredensial atau durasi yang disahkan.

Gunakan instance PostgreSQL development khusus IAM. Administrator lokal menyiapkan database `bpr_ims_iam`, login `bpr_iam_migrator` dan `bpr_iam_runtime`, schema `iam_auth` serta `audit` (masing-masing `AUTHORIZATION bpr_iam_migrator` dan `GRANT USAGE` ke runtime), serta ownership schema dan grant minimum sesuai [contoh bootstrap disposable](infrastructure/iam/bootstrap-test.sql). Jalankan konfigurasi migrasi `iam/prisma.config.mjs` dari paket database dengan `IAM_MIGRATOR_DATABASE_URL` yang menunjuk ke database lokal IAM dan role migrator. Contoh perintah tersedia di bawah.

```sh
pnpm --filter @bpr-ims/database exec prisma migrate deploy --config iam/prisma.config.mjs
pnpm dev
```

Tanpa konfigurasi IAM, API menjalankan liveness dan UI menunjukkan layanan login belum tersedia. Konfigurasi staging memerlukan HTTPS dan hostname terpisah untuk web dan provider, PostgreSQL dengan verifikasi TLS, ACR yang disetujui, serta routing dan pengelola secret per lingkungan. Jangan catat query callback, cookie, atau header CSRF pada log proksi. [ADR IAM-001](docs/adr/0004-iam-oidc-session.md).
