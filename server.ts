import express from 'express';
import fs from 'fs';
import path from 'path';

const app = express();
app.disable('x-powered-by');

const distDir = path.resolve(import.meta.dirname, 'dist');
const indexHtmlPath = path.join(distDir, 'index.html');

app.get('/api/health', (_req, res) => {
  res.status(200).json({ ok: true });
});

app.use(
  express.static(distDir, {
    index: false,
    maxAge: '1d',
    setHeaders(res, filePath) {
      if (
        filePath.endsWith(`${path.sep}sw.js`) ||
        filePath.endsWith(`${path.sep}manifest.json`) ||
        filePath.endsWith(`${path.sep}index.html`)
      ) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      }
    },
  })
);

app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    next();
    return;
  }
  if (!fs.existsSync(indexHtmlPath)) {
    res.status(503).send('Application build not found. Run npm run build first.');
    return;
  }
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.sendFile(indexHtmlPath);
});

const port = process.env.NGINX_PORT
  ? Number(process.env.DEFAULT_APP_PORT) || 3000
  : Number(process.env.PORT) || 3000;

app.listen(port, '0.0.0.0', () => {
  console.log(`TAPZO server listening on http://0.0.0.0:${port}`);
});
