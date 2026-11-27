# Baseline keamanan BPR-IMS

**Status** Draf untuk review Security, IT, dan Compliance  
**Tanggal draf** 27 November 2026  
**Rujukan** [Master PRD](MASTER_PRD.md), [workflow pengembangan](AI_AGENT_DEVELOPMENT_WORKFLOW.md), dan [keputusan terbuka](DECISIONS.md)

Kontrol berikut merangkum batas proyek dan rancangan Foundation yang perlu diperiksa. Status penerapan serta bukti kelulusan dicatat per task saat tersedia.

## Batas proyek

- Gunakan data sintetis untuk development, test, staging Foundation, log pengujian, dan screenshot. Jauhkan data nasabah nyata, dokumen identitas, kredensial, dan token dari artefak dan layanan AI.
- Simpan secret melalui environment atau pengelola secret yang disetujui. Contoh konfigurasi hanya memuat placeholder. Pisahkan kredensial dan akses antara development, staging, dan produksi.
- Terapkan default deny dan least privilege. API memeriksa permission serta cakupan organisasi dan resource pada setiap operasi yang dilindungi. Terapkan pemeriksaan yang sama pada daftar, pencarian, export, dan file saat fitur tersebut tersedia.
- Terapkan maker-checker di server pada aksi yang ditetapkan pemilik proses. Aksi tersebut harus menolak persetujuan oleh pembuatnya. Detail delegasi dan kewenangan memerlukan persetujuan.
- Dilarang menulis langsung ke CBS. Akses integrasi memerlukan kontrak resmi yang disetujui. Operasi produksi, migrasi, dan deployment mengikuti otorisasi eksplisit yang berlaku.

## Kontrol dan bukti Foundation

| ID | Kontrol yang diusulkan | Bukti penerimaan |
| --- | --- | --- |
| SEC-FND-01 | Validasi sesi dan token pada sisi yang menerima permintaan. Gunakan MFA melalui identity provider yang disetujui. Tetapkan mekanisme TLS, penyimpanan sesi, dan perlindungan request sesuai desain. | Login/MFA di staging, logout, kedaluwarsa, serta penolakan token tidak sah atau untuk aplikasi lain. Review CSRF bila autentikasi browser menggunakan cookie. |
| SEC-FND-02 | Hitung akses dari identitas dan assignment tepercaya. Periksa permission dan cakupan resource secara terpisah. | Uji izin yang sah, penolakan tanpa permission, assignment hilang, penolakan lintas cabang, dan cakupan daftar/jumlah/detail. Uji pencabutan akses sesuai perilaku yang disepakati. |
| SEC-FND-03 | Rekam event yang disetujui dengan aktor, aksi, target, waktu, hasil, dan correlation ID. Batasi pembaca dan lindungi event dari perubahan. | Uji pembacaan oleh peran yang berwenang, penolakan pembacaan tanpa izin, dan penolakan update/delete oleh peran runtime. Periksa bahwa payload, kredensial, dan token tidak terekam. Untuk mutasi yang terhubung, uji transaksi dan kegagalan. |
| SEC-FND-04 | Validasi input di server dan gunakan respons kesalahan yang aman. | Uji input tidak valid serta periksa respons dan log agar stack trace dan data sensitif tidak terekspos. |
| SEC-FND-05 | Gunakan dependency lockfile, review independen, dan pemeriksaan secret, dependency, serta analisis statis yang disetujui. | Bukti CI dan review tercatat. Tindak lanjuti temuan kritis/tinggi sebelum gate, dan bawa risiko residual ke pemilik. |

## Threat model awal

| Skenario | Permukaan | Pemeriksaan yang direncanakan |
| --- | --- | --- |
| Akses resource di luar cakupan | Penggantian ID, filter daftar, dan jumlah hasil | Uji dua pengguna sintetis dengan cakupan berbeda pada API daftar dan detail. |
| Eskalasi hak atau akses yang tertinggal | Assignment, perubahan peran, cache sesi | Uji akun tanpa assignment, perubahan izin, dan pencabutan sesuai desain. |
| Penyalahgunaan identitas atau sesi | Token, browser, dan alur logout | Uji token tidak sah dan kedaluwarsa, serta review penanganan sesi. |
| Penyalahgunaan internal dan perubahan bukti | Hak akses audit dan jalur administrasi | Review pemisahan akses, sanitasi event, perlindungan integritas, serta maker-checker jika berlaku. |
| Kebocoran rahasia dan data | Log, konfigurasi, screenshot, backup | Pemeriksaan secret, review log dan bukti uji, serta akses terbatas ke backup sesuai desain operasional. |

## Keputusan yang diperlukan

Security dan IT perlu menetapkan klasifikasi data, konfigurasi MFA dan sesi, kebijakan deprovisioning, akses darurat, pengelolaan kunci, dan desain audit termasuk retensi serta perlindungan integritas. Operations perlu menetapkan backup, restore, RPO/RTO, dan kesiapan lingkungan. Compliance memvalidasi sumber resmi, penerapan, dan bukti dalam Compliance Matrix. Nilai atau kewajiban yang belum disahkan tetap terbuka.

Sebelum rilis produksi, workflow meminta bukti pengujian keamanan dan pemulihan, UAT, review risiko, serta otorisasi rilis. Rancangan Foundation ini perlu diperluas ketika workflow, file, integrasi, dan data produksi masuk dalam cakupan.
