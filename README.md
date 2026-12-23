# 🎬 Video Compressor

Kompres video jadi jauh lebih ringan pakai **Node.js + FFmpeg** — lewat Web UI sederhana, tinggal upload.

> 🔊 **Suaranya tetap dipertahankan!** Audio di-encode ulang ke AAC stereo biar kompatibel di semua player dan ukurannya ikut kecil.

## Screenshot

![Screenshot aplikasi Video Compressor](docs/screenshot.png)

_Hasil kompresan nyata: video 450,1 MB → 17,9 MB (hemat 96%), suara tetap ada._

## Fitur

- 📤 Upload via klik / drag & drop (MP4, MOV, MKV, WebM, AVI — tanpa batas ukuran, patokannya ruang disk kosong)
- 🎚️ 3 level kompresi: Ringan / Seimbang / Kecil Banget
- 📐 Pilihan resolusi maksimum: Original / 1080p / 720p / 480p
- 📊 Progress bar realtime + info hemat berapa persen
- ⬇️ Download hasil kompresi langsung dari browser
- 🧹 File asli yang di-upload otomatis dihapus setelah selesai diproses

## Syarat

- [Node.js](https://nodejs.org/) (versi 16+)
- **FFmpeg** + **ffprobe** harus terinstall dan ada di PATH

```bash
# Cek sudah terinstall atau belum
node -v
ffmpeg -version
ffprobe -version

# Belum ada? Install dulu:
# Ubuntu/Debian
sudo apt install ffmpeg
# macOS
brew install ffmpeg
# Windows: download dari https://ffmpeg.org/download.html
```

## Cara Menjalankan

```bash
# 1. Masuk ke folder proyek
cd /home/vyn/project/video-compressor

# 2. Install dependency (sekali saja, pertama kali)
npm install

# 3. Jalankan server
npm start
```

Lalu buka di browser:

```
http://localhost:3000
```

### Cara pakai

1. **Upload / drag-drop** video ke kotak yang tersedia
2. Pilih **level kompresi**
3. Pilih **resolusi maksimum** (video tidak akan diperbesar, hanya dikecilkan kalau lebih besar dari target)
4. Klik **Kompres Sekarang 🚀**
5. Tunggu progress-nya sampai 100%, lalu klik **Download Video**

### Ganti port (opsional)

Kalau port 3000 sudah dipakai aplikasi lain:

```bash
PORT=8080 npm start
# lalu buka http://localhost:8080
```

## Level Kompresi

| Preset   | CRF | FFmpeg preset | Audio    | Keterangan                         |
|----------|-----|---------------|----------|------------------------------------|
| Ringan   | 23  | medium        | 128 kbps | Kualitas bagus, ukuran agak kecil  |
| Seimbang | 28  | medium        | 128 kbps | ⭐ Rekomendasi — jauh lebih kecil, kualitas masih oke |
| Kecil    | 33  | fast          | 96 kbps  | Paling kecil, kualitas mulai turun |

Semakin besar nilai CRF, semakin kecil hasil tapi semakin burik gambarnya.

## Contoh Hasil

Video `2026-12-23 13-40-51.mp4` (1280×720, 2,8 MB):

| Pengaturan          | Hasil    | Hemat  |
|---------------------|----------|--------|
| Seimbang + 720p     | 135 KB   | 95% 🎉 |
| Kecil Banget + 480p | 74 KB    | 97% 🎉 |

## Cara Kerja

1. Video di-upload ke folder `uploads/` (server: Express + Multer)
2. Server membaca info video pakai `ffprobe` (resolusi, durasi, ada tidaknya audio)
3. FFmpeg mengompres: video → H.264 (`libx264`, CRF sesuai preset), audio → AAC stereo, output MP4 dengan `+faststart` (bisa diputar sebelum selesai di-download)
4. Progress diambil dari output FFmpeg (`time=...`) lalu ditampilkan ke UI
5. Hasil disimpan di `outputs/`, file asli dihapus, lalu kamu bisa download hasilnya

## Struktur Proyek

```
video-compressor/
├── server.js            # Backend: Express + Multer + spawn ffmpeg/ffprobe
├── public/
│   └── index.html       # Web UI: drag & drop, pilihan preset, progress bar
├── uploads/             # File asli (sementara, otomatis dibersihkan)
├── outputs/             # Hasil video yang sudah dikompresi
├── docs/
│   └── screenshot.png   # Screenshot aplikasi (ditampilkan di README)
├── package.json
└── README.md
```

## API (kalau mau dipakai dari script lain)

| Endpoint              | Method | Keterangan                                  |
|-----------------------|--------|---------------------------------------------|
| `/api/health`         | GET    | Cek server + FFmpeg tersedia                |
| `/api/compress`       | POST   | Upload video (`video`), `preset`, `resolution` → balikan `jobId` |
| `/api/jobs/:id`       | GET    | Status & progress job (`processing`/`done`/`error`) |
| `/api/download/:name` | GET    | Download file hasil dari folder `outputs/`  |

Contoh pakai `curl`:

```bash
curl -F "video=@videoku.mp4" -F "preset=seimbang" -F "resolution=720" \
  http://localhost:3000/api/compress
# {"jobId":"16832bfe5fe5", ...}

curl http://localhost:3000/api/jobs/16832bfe5fe5
# {"status":"done","progress":100,"outputName":"videoku-compressed-....mp4", ...}
```

## Troubleshooting

| Masalah | Solusi |
|---------|--------|
| `FFmpeg gagal...` / health `ffmpeg: false` | FFmpeg belum terinstall — lihat bagian Syarat di atas |
| Port 3000 sudah dipakai | Jalankan dengan port lain: `PORT=8080 npm start` |
| Upload ditolak | Pastikan file-nya video (MP4/MOV/MKV/WebM/AVI) dan ruang disk kosong masih cukup (file asli + hasilnya disimpan sementara) |
| Hasil masih besar | Pakai preset **Kecil Banget** + resolusi **480p** |
| Hasil terlalu burik | Pakai preset **Ringan** + resolusi lebih tinggi |
| Lupa matikan server | Tekan `Ctrl+C` di terminal yang menjalankan `npm start` |

## Catatan

- Hasil selalu format **MP4 (H.264 + AAC)** — paling kompatibel di mana-mana.
- Folder `outputs/` akan terisi hasil kompresi; file di sana tidak otomatis terhapus, bersihkan manual kalau sudah tidak terpakai.
- Semua proses jalan di mesin sendiri (lokal), tidak ada video yang dikirim ke internet.

---

Dibuat pakai Node.js + Express + FFmpeg. Gas kompress! 🚀
