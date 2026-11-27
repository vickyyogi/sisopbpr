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
