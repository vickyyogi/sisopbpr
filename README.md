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

Gunakan instance PostgreSQL development khusus IAM. Administrator lokal menyiapkan database `bpr_ims_iam`, login `bpr_iam_migrator` dan `bpr_iam_runtime`, serta ownership schema dan grant minimum sesuai [contoh bootstrap disposable](infrastructure/iam/bootstrap-test.sql). Jalankan konfigurasi migrasi `iam/prisma.config.mjs` dari paket database dengan `IAM_MIGRATOR_DATABASE_URL` yang menunjuk ke database lokal IAM dan role migrator. Contoh perintah tersedia di bawah.

```sh
pnpm --filter @bpr-ims/database exec prisma migrate deploy --config iam/prisma.config.mjs
pnpm dev
```

Tanpa konfigurasi IAM, API menjalankan liveness dan UI menunjukkan layanan login belum tersedia. Konfigurasi staging memerlukan HTTPS dan hostname terpisah untuk web dan provider, PostgreSQL dengan verifikasi TLS, ACR yang disetujui, serta routing dan pengelola secret per lingkungan. Jangan catat query callback, cookie, atau header CSRF pada log proksi. [ADR IAM-001](docs/adr/0004-iam-oidc-session.md).
