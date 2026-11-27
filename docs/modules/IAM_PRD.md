# PRD Identity and Access Management

**Status** Draf untuk review  
**Tanggal draf** 27 November 2026  
**Rujukan** [Master PRD](../MASTER_PRD.md), [Security](../SECURITY.md), dan [Decisions](../DECISIONS.md)

## Tujuan dan cakupan Foundation

IAM memberi staf internal akses sesuai identitas, permission, dan cakupan organisasi yang disetujui. G1 mengusulkan login/logout melalui OIDC, MFA di staging, resolusi organisasi dan assignment, permission registry, serta demonstrasi akses baca pada resource sintetis. Event audit yang terpilih mengikuti desain audit Foundation. Desain saat ini mengandalkan fixture sintetis untuk assignment pada demonstrasi.

Antarmuka administrasi role/assignment, pengelolaan identitas mandiri, dan approval bisnis menunggu keputusan cakupan dan kewenangan. Jika sebuah aksi termasuk cakupan maker-checker, server wajib menegakkan pemisahan pembuat dan pemeriksa sesuai kebijakan yang disetujui.

## Aktor dan data yang diusulkan

| Aktor atau konsep | Kebutuhan desain |
| --- | --- |
| Staf internal | Identitas yang terkait ke identity provider. Assignment yang berlaku menentukan cakupan organisasi sesuai aturan yang disetujui. |
| IT / Security | Memiliki tanggung jawab operasional atas konfigurasi identitas, MFA, dan lifecycle akun sesuai penetapan proyek. |
| Pemilik organisasi atau akses | Menetapkan cabang/divisi, assignment, dan matriks akses. Nama peran serta hak perubahan masih terbuka. |
| Pemeriksa audit | Membutuhkan jalur yang berwenang bila pemeriksaan bukti IAM termasuk dalam cakupan audit yang disetujui. |
| Resource sintetis | Memiliki cakupan yang dapat ditentukan server untuk menguji daftar dan detail. Pemilik schema dan kontrak API ditetapkan dalam desain teknis. |

Konsep minimum untuk desain mencakup identitas staf, hubungan ke identitas penyedia, unit organisasi, assignment, permission, dan scope resource. ERD dan kontrak API akan menetapkan field, pengenal, batas transaksi, dan DTO setelah desain disetujui.

## Perilaku yang diminta

1. Sesi yang diterima berasal dari identity provider yang disetujui dan lolos validasi server. Login, logout, dan kedaluwarsa memiliki perilaku yang dapat diuji.
2. Server menentukan identitas dan assignment dari sumber yang tepercaya. Cakupan yang dikirim klien hanya dapat membatasi permintaan di dalam akses yang sudah diberikan.
3. Setiap operasi terlindungi memerlukan permission dan cakupan yang berlaku. Jika salah satu tidak terpenuhi, gunakan penolakan yang aman. Penelusuran daftar, detail, jumlah, dan metadata mengikuti cakupan yang sama.
4. Antarmuka dapat menampilkan navigasi berdasarkan akses dan memberi umpan balik yang bisa dipahami saat sesi habis atau akses ditolak. API menerapkan kontrol meskipun pengguna memanggilnya langsung.
5. Event IAM yang dicatat mengikuti klasifikasi dan cakupan yang disetujui. Log tidak memuat kredensial, token, atau data sensitif mentah.

## Skenario penerimaan Foundation

| ID | Skenario | Hasil yang diharapkan | Task |
| --- | --- | --- | --- |
| IAM-AC-01 | Pengguna sintetis login dengan MFA di staging dan membuka sesi. | Sesi valid diterima. Logout, kedaluwarsa, serta token tidak valid diuji sesuai kontrak sesi. | IAM-001 |
| IAM-AC-02 | Pengguna memiliki permission dan assignment sesuai resource. | Daftar dan detail hanya mengembalikan data yang berada dalam cakupan yang diberikan. | IAM-002, IAM-003 |
| IAM-AC-03 | Pengguna memiliki permission tetapi meminta ID cabang lain atau mengubah filter cabang. | Detail ditolak. Daftar, jumlah, dan metadata tidak membocorkan data di luar cakupan. | IAM-002, IAM-003 |
| IAM-AC-04 | Pengguna memiliki assignment tetapi tidak memiliki permission, atau assignment yang diperlukan tidak tersedia. | API menolak akses meskipun endpoint dipanggil langsung. Respons dan tampilan mengikuti kontrak kesalahan yang disetujui. | IAM-003, UI-001 |
| IAM-AC-05 | Hak pengguna dicabut sesuai prosedur yang disahkan. | Permintaan berikutnya mengikuti waktu dan mekanisme pencabutan yang disepakati, dengan bukti pengujian atas perilaku sesi. | IAM-003 |
| IAM-AC-06 | Skenario Foundation memicu event yang disetujui. | Pemeriksa berwenang dapat menelusuri event lewat correlation ID. Payload sensitif dan kredensial tidak tercatat. | AUDLOG-001, FND-004 |

Usulan verifikasi mencakup unit test kebijakan, integration test dengan database disposable untuk daftar dan detail, serta E2E staging dengan akun sintetis termasuk MFA. Shell diuji untuk keyboard, fokus, dan keadaan sesi berakhir atau akses ditolak.

## Pertanyaan review

- Identitas dan struktur organisasi mana yang menjadi sumber resmi? Bagaimana menangani assignment ganda, perubahan cabang, akses kantor pusat, dan akses auditor?
- Siapa yang berwenang memberi atau mencabut akses? Bagaimana status akses untuk staf nonaktif, sesi yang masih hidup, dan akses darurat?
- Apa standar MFA, masa berlaku sesi, dan waktu pencabutan yang disetujui?
- Aksi administratif mana yang termasuk G1? Mana yang memerlukan maker-checker, dan siapa pembuat serta pemeriksanya?
- Event apa yang perlu direkam, siapa yang dapat membacanya, dan bagaimana retensi serta perlindungan event diterapkan?

Jawaban dan persetujuan merujuk ke DEC-005 sampai DEC-008. Review desain identitas, organisasi, dan otorisasi mendahului implementasi yang bergantung padanya.
