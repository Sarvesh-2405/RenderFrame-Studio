import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import renderRouter from './routes/render';
import { getFfmpegPath } from './utils/ffmpegConfig';

const app = express();
const PORT = process.env.PORT || 3001;

// Middlewares
app.use(cors({ origin: '*' }));
app.use(express.json({ limit: '60mb' }));
app.use(express.urlencoded({ extended: true, limit: '60mb' }));

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    ffmpeg: getFfmpegPath(),
    uptime: process.uptime(),
    timestamp: Date.now()
  });
});

// Serve the starter template HTML directly
app.get('/api/template/cpu-vs-gpu', (req, res) => {
  const templatePath = path.resolve(process.cwd(), 'templates', 'cpu-vs-gpu.html');
  if (fs.existsSync(templatePath)) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(fs.readFileSync(templatePath, 'utf8'));
  } else {
    res.status(404).json({ error: 'Template not found' });
  }
});

// Mount render router
app.use('/api', renderRouter);

// Start server
const server = app.listen(PORT, () => {
  console.log(`[RenderFrame Studio Server] Backend active on http://localhost:${PORT}`);
  console.log(`[RenderFrame Studio Server] FFmpeg binary resolved: ${getFfmpegPath()}`);
});

// Graceful shutdown
function gracefulShutdown(signal: string) {
  console.log(`[RenderFrame Studio Server] Received ${signal}. Shutting down gracefully...`);
  server.close(() => {
    console.log('[RenderFrame Studio Server] HTTP server closed.');
    process.exit(0);
  });
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

export default app;

