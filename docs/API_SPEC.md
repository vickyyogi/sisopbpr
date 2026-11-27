# Spesifikasi API BPR-IMS

## Foundation

### `GET /api/v1/health`

Endpoint liveness yang tersedia pada API lokal. Respons sukses memiliki status HTTP 200 dengan `Content-Type: application/json`.

```json
{ "status": "ok" }
```

Respons hanya menunjukkan bahwa proses HTTP dapat menjawab. Endpoint tidak mengungkap detail konfigurasi atau menguji kesiapan database, identity provider, maupun CBS. Desain readiness dan akses dari luar loopback mengikuti review infrastruktur.

Implementasi dan smoke test untuk kontrak ini tercatat di task FND-001.
