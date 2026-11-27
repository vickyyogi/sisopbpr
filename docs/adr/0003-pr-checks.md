# ADR 0003 Pemeriksaan PR dan CI

**Status** Kandidat untuk review Engineering, DevOps, dan Security  
**Cakupan** FND-003

Workspace belum memiliki remote atau runner yang terkonfirmasi. Rancangan menggunakan GitHub Actions pada runner hosted `ubuntu-24.04`. Perintah verifikasi juga dapat dijalankan lokal dengan Node, pnpm, Git, dan Docker Compose. Konfirmasi remote dan persetujuan penggunaan runner tetap dicatat di [Decisions](../DECISIONS.md).

## Pemeriksaan

- Checkout kandidat perubahan dengan riwayat lengkap. Gitleaks memeriksa file yang akan masuk Git dan riwayat yang terjangkau dari kandidat. Nilai temuan disamarkan pada log.
- Semgrep menjalankan aturan repositori untuk evaluasi kode dinamis, pemanggilan shell dari `node:child_process`, dan API SQL mentah Prisma yang tidak aman. Aturan awal ini merupakan baseline terfokus.
- Instal dependensi dari lockfile. Audit dependensi memblokir temuan high dan critical. Lint, typecheck, build, smoke test web/API, dan uji migrasi PostgreSQL disposable memblokir job jika gagal.
- Smoke test Foundation mencakup HTTP dan migrasi. Skenario E2E bisnis dan UAT ditambahkan sesuai cakupan modul.

## Kontrol runner dan merge

Workflow memakai `pull_request`, `merge_group`, dan `workflow_dispatch`. Izin checkout dibatasi pada `contents: read`. Kredensial Git tidak dipersistenkan. Versi action dipin ke commit, dan image scanner dipin ke digest. Scanner menjalankan salinan sumber yang diperlukan dengan mount read-only dan jaringan container dinonaktifkan.

Setelah platform disetujui, pemilik repository harus menjalankan satu PR uji, mengonfirmasi hasil job **Foundation verification**, lalu menetapkannya sebagai required status check pada branch yang dilindungi. Review independen tetap berlaku. Perubahan workflow dan aturan scanner perlu direview sebagai bagian dari kontrol tersebut.

Rujukan [GitHub Actions secure use](https://docs.github.com/en/actions/reference/security/secure-use), [Gitleaks](https://github.com/gitleaks/gitleaks), dan [Semgrep CLI](https://docs.semgrep.dev/cli-reference).
