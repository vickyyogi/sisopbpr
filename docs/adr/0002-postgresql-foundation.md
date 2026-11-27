# ADR 0002 PostgreSQL Foundation

**Status** Disetujui pengguna untuk FND-002 pada 27 November 2026.  
**Rujukan** [Security](../SECURITY.md), [Decisions](../DECISIONS.md), dan [backlog](../tasks/BACKLOG.md).

## Lingkungan lokal

Gunakan image resmi PostgreSQL 17.12 untuk development dan pengujian. Database development `bpr_ims_dev` menyimpan data pada volume khusus proyek dan membuka port 55432 pada loopback. Database pengujian `bpr_ims_test` memakai proyek Compose unik per eksekusi. Database pengujian menggunakan penyimpanan sementara, secret acak per eksekusi, dan tidak mempublikasikan port. Kedua lingkungan memakai data sintetis.

Akun bootstrap digunakan untuk inisialisasi infrastruktur dan smoke test. Akun tersebut memiliki hak administratif PostgreSQL. Aplikasi belum menerima kredensial ini dan belum terhubung ke database.

## Toolchain dan cakupan fixture

Paket `@bpr-ims/database` memin Prisma 7.10.1. pnpm hanya mengizinkan lifecycle script Prisma dan engine pada versi yang dipin. Override `effect` 3.22.1 dibatasi pada `@prisma/config@7.10.1` untuk menutup advisory yang ditemukan pada versi transitive bawaan. [Advisory effect](https://github.com/advisories/GHSA-7589-6fvf-x4pw).

Runner Prisma menggunakan image Node yang dipin dan berjalan di jaringan internal pengujian. Konfigurasi fixture menetapkan host, database, dan schema pengujian. Kredensial berbeda dibuat per peran untuk setiap run dan dibaca dari secret file sementara. Aplikasi tidak memakai koneksi fixture.

## Desain yang disetujui untuk FND-002

1. Buat paket database terpisah dengan Prisma Migrate. Pin versi Prisma yang kompatibel dengan runtime proyek pada saat implementasi. Simpan konfigurasi Prisma dan riwayat migrasi yang direview di paket tersebut.
2. Pisahkan peran bootstrap, migrasi, dan runtime. Peran migrasi memiliki schema yang dikelola dan hak DDL yang diperlukan. Peran runtime bukan pemilik schema serta tidak memiliki hak membuat database, role, atau objek. Grant runtime ditetapkan eksplisit sesuai kebutuhan objek. Review dan cabut grant publik yang tidak diperlukan pada database atau schema aplikasi.
3. Gunakan schema per domain setelah pemilik dan kontraknya disetujui. Untuk FND-002, uji migrasi dengan satu fixture teknis terpisah yang hanya berlaku di database disposable. Schema dan data fixture tersebut tidak menjadi schema aplikasi. Schema domain pertama mengikuti review task modul yang relevan.
4. Jalankan migrasi yang sudah direview ke database disposable kosong, cek riwayat/hasil migrasi, lalu jalankan ulang untuk memastikan tidak ada perubahan tambahan. Verifikasi runtime dapat melakukan operasi yang diberikan dan ditolak saat mencoba DDL. Tambahkan skenario upgrade ketika ada migrasi kedua.
5. Buat runner yang mengambil target dan kredensial dari lingkungan pengujian miliknya sendiri. Runner tidak menerima URL database eksternal. Gunakan pemisahan koneksi dan kredensial untuk migrasi serta runtime. Pengaturan staging dan produksi memerlukan desain serta otorisasi terpisah.

Satu akun untuk migrasi dan runtime akan memberi proses aplikasi hak DDL yang tidak diperlukan. Memakai satu database development untuk pengujian akan membuat test bergantung pada keadaan lokal dan membuka risiko perubahan terhadap data development. Dua lingkungan terpisah mempermudah reset pengujian dan memerlukan pengelolaan konfigurasi yang terpisah.

Rujukan teknis [PostgreSQL 17.12](https://www.postgresql.org/docs/17/release-17-12.html), [image resmi PostgreSQL](https://hub.docker.com/_/postgres), dan [workflow Prisma Migrate](https://www.prisma.io/docs/orm/v7/prisma-migrate/workflows/development-and-production).
