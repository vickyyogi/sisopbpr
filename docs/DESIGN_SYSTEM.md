# Design System BPR-IMS (Foundation G1)

**Status** Baseline untuk UI-001. Sumber token dan prinsip berasal dari [AI Agent Development Workflow](../AI_AGENT_DEVELOPMENT_WORKFLOW.md) §8 dan [IAM PRD](../modules/IAM_PRD.md). Perubahan token atau kontrak komponen memerlukan review desain.

## Token Warna

| Token | Nilai | Pemakaian |
| --- | --- | --- |
| `--color-ink` | `#142B3B` | Teks utama, header, fokus |
| `--color-accent` | `#28785F` | Aksen aktif, garis indikator |
| `--color-accent-strong` | `#21654F` | Tombol utama, tautan |
| `--color-bg` | `#F4F6F9` | Latar halaman |
| `--color-surface` | `#FFFFFF` | Kartu, tabel, panel |
| `--color-muted` | `#55637A` | Teks sekunder, label kolom |
| `--color-line` | `#D7DEE7` | Garis pemisah dan batas |
| `--color-warning` | `#D69B35` | Garis/ikon peringatan (bukan teks) |
| `--color-warning-ink` | `#8A5A00` | Teks peringatan |
| `--color-danger-ink` | `#9B1C1C` | Teks galat dan sesi berakhir |

Kontras terukur pada latar `#F4F6F9` atau `#FFFFFF`:

- `#142B3B` pada `#F4F6F9` ≈ 13,5:1.
- `#55637A` pada `#F4F6F9` ≈ 5,6:1.
- `#FFFFFF` pada `#28785F` ≈ 5,4:1.
- `#8A5A00` pada `#F4F6F9` ≈ 5,5:1.
- `#9B1C1C` pada `#FFFFFF` ≈ 7,6:1.

Warna `#D69B35` tidak dipakai untuk teks normal karena kontras < 3:1; gunakan `--color-warning-ink` untuk teks.

## Spasi dan Tipografi

- Skala spasi 4/8/12/16/24/32 px (`--space-1` … `--space-8`).
- Radius `0.375rem`; satu nilai radius untuk semua komponen.
- Font: `Inter`, `Geist`, lalu `system-ui`. Tidak ada font web eksternal pada G1.
- Judul halaman memakai `h1`; judul bagian `h2`; satu `h1` per halaman.

## Struktur Shell

- `header` gelap (`--color-ink`) berisi merek dan kontrol sesi.
- `nav` dengan `aria-label="Navigasi utama"`; item ditentukan capability dari `GET /api/v1/auth/session`.
- `main` dengan `id="konten"` sebagai target tautan "Lewati ke konten utama".
- Nav menjadi horizontal dan dapat digulir pada viewport < 60rem; shell berubah satu kolom.

| Item navigasi | Rute | Capability |
| --- | --- | --- |
| Ringkasan | `/` | selalu (sesuai sesi) |
| Data Sintetis | `/foundation-records` | `foundation:synthetic_records:read` |
| Audit | `/audit-events` | `audit:events:read` |

Navigasi hanya menyembunyikan tautan; otorisasi tetap ditegakkan server (guard + scope unit). Menyembunyikan item bukan kontrol keamanan.

## Kontrak State Data

Setiap halaman data wajib menampilkan satu state pada satu waktu:

| State | Pemicu | Tampilan |
| --- | --- | --- |
| Loading | permintaan berjalan | `role="status"`, teks "Memuat…" |
| Empty | `items` kosong | `role="status"`, teks tanpa aksi |
| Forbidden | HTTP 403 | `role="alert"`, alasan + `Correlation ID` bila tersedia |
| Denied | HTTP 401 | `role="alert"`, ajakan masuk kembali |
| Error | jaringan/5xx | `role="alert"`, tombol "Coba lagi" |

State tidak boleh dibedakan hanya dengan warna: sertakan teks status.

## Aksesibilitas

- Semua kontrol dapat dijangkau keyboard; fokus terlihat (`:focus-visible`, outline 2px `--color-ink`, offset 3px; di header memakai warna permukaan).
- `aria-current="page"` pada item navigasi aktif.
- Tabel memakai `caption`, `th scope="col"`, dan tidak menyembunyikan header pada layar kecil (gulir horizontal).
- Tombol logout menampilkan proses ("Mengakhiri sesi…") dan menonaktifkan diri selama permintaan.
- Tanpa animasi wajib; tidak ada konten yang berkedip.

## Komponen G1

| Komponen | Kelas | Catatan |
| --- | --- | --- |
| Shell | `.app-shell`, `.app-header`, `.app-nav` | grid dua area, responsif satu kolom |
| Skip link | `.skip-link` | muncul saat fokus |
| Tombol/tautan aksi | `.session-action` | satu gaya utama, `:disabled` jelas |
| Tabel data | `.table-scroll` + `table` | pembungkus gulir, `caption` |
| State panel | `.state`, `.state--empty/forbidden/denied/error` | garis kiri menandai jenis state |
| Badge hasil | `.badge--success`, `.badge--denied` | selalu berisi teks, bukan warna saja |
