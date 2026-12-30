import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

const app = express();

// Serve only the public app directories and root web assets.
app.use('/data', express.static(path.join(__dirname, 'data'), { dotfiles: 'ignore' }));
app.use('/icons', express.static(path.join(__dirname, 'icons'), { dotfiles: 'ignore' }));
app.use('/sounds', express.static(path.join(__dirname, 'sounds'), {
  dotfiles: 'ignore',
  setHeaders(res, filePath) {
    if (filePath.endsWith('.m4a')) res.setHeader('Content-Type', 'audio/mp4');
  },
}));
app.use('/src', express.static(path.join(__dirname, 'src'), { dotfiles: 'ignore' }));

app.get('/manifest.webmanifest', (_req, res) => {
  res.type('application/manifest+json');
  res.sendFile(path.join(__dirname, 'manifest.webmanifest'));
});

app.get('/sw.js', (_req, res) => {
  res.type('application/javascript');
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'sw.js'));
});

app.get(['/', '/index.html'], (_req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`Squish Lab listening on http://${HOST}:${PORT}`);
});
