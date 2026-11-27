# ADR 0001 Foundation workspace

**Status** Diterapkan untuk FND-001, menunggu review engineering  
**Tanggal** 27 November 2026  
**Rujukan** [Master PRD](../MASTER_PRD.md) dan [Decisions](../DECISIONS.md)

## Konteks

FND-001 memerlukan entry point web dan API yang dapat dibangun, diperiksa, dan diuji dari satu lockfile. Workflow mengusulkan Next.js, NestJS, pnpm, dan Turborepo untuk Foundation.

## Keputusan

Gunakan satu workspace pnpm dengan `apps/web` dan `apps/api`. Turborepo mengorkestrasi dev, lint, typecheck, build, dan test. Pin versi runtime dan package manager serta kunci dependensi transitif di lockfile. Paket bersama ditambahkan saat ada kontrak atau kode yang benar-benar digunakan bersama.

Next.js menggunakan App Router. NestJS menggunakan adapter Express dengan prefix `/api/v1`. Bootstrap hanya menyediakan halaman identitas proyek dan pemeriksaan liveness generik. Server lokal menggunakan loopback. Pengujian HTTP memakai port sementara yang dipilih OS.

## Alternatif dan konsekuensi

Workspace pnpm tanpa task runner dapat menjalankan kedua aplikasi, tetapi dependensi antartask dan cache build perlu dikelola terpisah. Pemisahan repository menambah koordinasi versi dan pipeline. Satu workspace dengan Turborepo memberi satu alur build dengan biaya tambahan berupa pemeliharaan konfigurasi task runner.

Desain database, identitas dan otorisasi, integrasi, konfigurasi runner/remote, serta deployment mengikuti keputusan masing-masing.
