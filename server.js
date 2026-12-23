const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { spawn, execFile } = require('child_process');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;

const UPLOAD_DIR = path.join(__dirname, 'uploads');
const OUTPUT_DIR = path.join(__dirname, 'outputs');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
fs.mkdirSync(OUTPUT_DIR, { recursive: true });

// Cek ffmpeg ada atau tidak
function checkFFmpeg() {
  return new Promise((resolve) => {
    execFile('ffmpeg', ['-version'], (err) => resolve(!err));
  });
}

// Preset kompresi: crf makin besar = makin kecil & makin burik
const PRESETS = {
  ringan:   { label: 'Ringan (kualitas bagus)', crf: 23, preset: 'medium', audioBitrate: '128k' },
  seimbang: { label: 'Seimbang (recommended)', crf: 28, preset: 'medium', audioBitrate: '128k' },
  kecil:    { label: 'Kecil Banget',            crf: 33, preset: 'fast',   audioBitrate: '96k'  },
};

function probe(file) {
  return new Promise((resolve, reject) => {
    execFile('ffprobe', [
      '-v', 'error',
      '-select_streams', 'v:0',
      '-show_entries', 'stream=width,height,codec_name',
      '-show_entries', 'format=duration',
      '-of', 'json',
      file,
    ], (err, stdout) => {
      if (err) return reject(err);
      try {
        const json = JSON.parse(stdout);
        const stream = (json.streams || [])[0] || {};
        resolve({
          width: stream.width || 0,
          height: stream.height || 0,
          duration: parseFloat(json.format?.duration || '0') || 0,
        });
      } catch (e) { reject(e); }
    });
  });
}

function hasAudioStream(file) {
  return new Promise((resolve) => {
    execFile('ffprobe', [
      '-v', 'error', '-select_streams', 'a',
      '-show_entries', 'stream=index', '-of', 'csv=p=0', file,
    ], (err, stdout) => resolve(!err && stdout.trim().length > 0));
  });
}

function parseTimeToSeconds(t) {
  const parts = t.split(':').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return 0;
  return parts[0] * 3600 + parts[1] * 60 + parts[2];
}

// Job store di memory: id -> job
const jobs = new Map();

const storage = multer.diskStorage({
  destination: UPLOAD_DIR,
  filename: (req, file, cb) => {
    const id = Date.now() + '-' + crypto.randomBytes(4).toString('hex');
    cb(null, id + path.extname(file.originalname).toLowerCase());
  },
});
const upload = multer({
  storage,
  limits: { fileSize: Infinity }, // tanpa batas ukuran — patokan akhirnya hanya ruang disk yang kosong
  fileFilter: (req, file, cb) => {
    const ok = /video|octet-stream/.test(file.mimetype) || /\.(mp4|mov|mkv|webm|avi|m4v)$/i.test(file.originalname);
    cb(ok ? null : new Error('File harus video (mp4/mov/mkv/webm/avi)'), ok);
  },
});

app.use(express.static(path.join(__dirname, 'public')));
app.use('/outputs', express.static(OUTPUT_DIR));

app.get('/api/health', async (req, res) => {
  res.json({ ok: true, ffmpeg: await checkFFmpeg() });
});

app.post('/api/compress', (req, res) => {
  upload.single('video')(req, res, async (err) => {
    if (err) return res.status(400).json({ error: err.message || 'Upload gagal' });
    if (!req.file) return res.status(400).json({ error: 'Pilih video dulu ya' });

    const presetKey = PRESETS[req.body.preset] ? req.body.preset : 'seimbang';
    const preset = PRESETS[presetKey];
    const maxHeight = parseInt(req.body.resolution || '720', 10); // 0 = original
    const jobId = crypto.randomBytes(6).toString('hex');
    const baseName = (path.parse(req.file.originalname).name.replace(/[^\w\- ]/g, '').replace(/\s+/g, '-').trim() || 'video');
    const outputName = `${baseName}-compressed-${jobId}.mp4`;
    const outputPath = path.join(OUTPUT_DIR, outputName);
    const inputPath = req.file.path;

    const job = {
      id: jobId,
      status: 'processing',
      progress: 0,
      originalName: req.file.originalname,
      originalSize: req.file.size,
      outputName,
      outputSize: null,
      savedPercent: null,
      error: null,
    };
    jobs.set(jobId, job);
    res.json({ jobId, ...job });

    try {
      const [info, audio] = await Promise.all([probe(inputPath), hasAudioStream(inputPath)]);
      job.duration = info.duration;
      job.hasAudio = audio;
      job.resolution = `${info.width}x${info.height}`;

      const args = ['-y', '-i', inputPath];

      // Resize hanya kalau video lebih besar dari target
      if (maxHeight > 0 && info.height > maxHeight) {
        args.push('-vf', `scale=-2:${maxHeight}`);
      }

      args.push(
        '-c:v', 'libx264',
        '-preset', preset.preset,
        '-crf', String(preset.crf),
        '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart',
      );

      // PENTING: suara tetap dipertahankan, di-encode ulang ke AAC biar kompatibel & kecil
      if (audio) {
        args.push('-c:a', 'aac', '-b:a', preset.audioBitrate, '-ac', '2');
      }

      args.push(outputPath);

      const ff = spawn('ffmpeg', args);
      let stderrTail = '';

      ff.stderr.on('data', (chunk) => {
        const text = chunk.toString();
        stderrTail = (stderrTail + text).slice(-4000);
        const m = text.match(/time=(\d+:\d+:\d+\.\d+)/);
        if (m && info.duration > 0) {
          job.progress = Math.min(99, Math.floor((parseTimeToSeconds(m[1]) / info.duration) * 100));
        }
      });

      ff.on('error', (e) => {
        job.status = 'error';
        job.error = 'Gagal menjalankan ffmpeg: ' + e.message;
      });

      ff.on('close', (code) => {
        fs.unlink(inputPath, () => {}); // file asli dibuang, hasil kompresi yang disimpan
        if (code !== 0 || !fs.existsSync(outputPath)) {
          job.status = 'error';
          job.error = (stderrTail.match(/Error[^\n]*/g) || ['FFmpeg gagal memproses video ini.'])[0];
          return;
        }
        job.status = 'done';
        job.progress = 100;
        job.outputSize = fs.statSync(outputPath).size;
        job.savedPercent = job.originalSize > 0
          ? Math.round((1 - job.outputSize / job.originalSize) * 100)
          : 0;
      });
    } catch (e) {
      job.status = 'error';
      job.error = 'Video tidak terbaca / rusak: ' + e.message;
      fs.unlink(inputPath, () => {});
    }
  });
});

app.get('/api/jobs/:id', (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) return res.status(404).json({ error: 'Job tidak ditemukan' });
  res.json(job);
});

app.get('/api/download/:name', (req, res) => {
  const file = path.basename(req.params.name);
  const filePath = path.join(OUTPUT_DIR, file);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'File tidak ditemukan' });
  res.download(filePath);
});

app.listen(PORT, () => {
  console.log(`\n  🎬 Video Compressor jalan di http://localhost:${PORT}\n`);
});
