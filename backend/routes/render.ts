import express, { Request, Response } from 'express';
import { RenderService } from '../services/RenderService';
import { RenderRequest } from '../../shared/types';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { spawn } from 'child_process';

const router = express.Router();
const renderService = RenderService.getInstance();

/**
 * POST /api/render
 * Initiates a server-side frame-by-frame rendering job
 */
router.post('/render', (req: Request, res: Response) => {
  try {
    const { htmlCode, width = 1080, height = 1920, fps = 30, quality = 'high', audioTrackBase64, audioSettings, captionSettings, scenes } = req.body;

    if (!htmlCode || typeof htmlCode !== 'string' || htmlCode.trim().length === 0) {
      return res.status(400).json({ error: 'Valid HTML code is required' });
    }

    const renderRequest: RenderRequest = {
      htmlCode,
      width: parseInt(String(width), 10) || 1080,
      height: parseInt(String(height), 10) || 1920,
      fps: parseInt(String(fps), 10) || 30,
      quality: quality || 'high',
      audioTrackBase64: audioTrackBase64 || null,
      audioSettings: audioSettings || undefined,
      captionSettings: captionSettings || undefined,
      scenes: scenes || undefined
    };

    const jobId = renderService.createJob(renderRequest);

    return res.status(202).json({
      jobId,
      status: 'queued',
      message: 'Render job initiated successfully'
    });
  } catch (err: any) {
    console.error('[Route POST /api/render] Error:', err);
    return res.status(500).json({ error: err.message || 'Internal server error' });
  }
});

/**
 * GET /api/render/:jobId/progress
 * Server-Sent Events (SSE) live progress stream
 */
router.get('/render/:jobId/progress', (req: Request, res: Response) => {
  const { jobId } = req.params;
  const initial = renderService.getProgress(jobId);

  if (!initial) {
    return res.status(404).json({ error: `Job ${jobId} not found` });
  }

  // Set SSE headers
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  // Send keepalive comments periodically
  const keepAliveInterval = setInterval(() => {
    res.write(': keepalive\n\n');
  }, 15000);

  const unsubscribe = renderService.subscribeProgress(jobId, (progress) => {
    res.write(`data: ${JSON.stringify(progress)}\n\n`);

    if (progress.status === 'completed' || progress.status === 'failed' || progress.status === 'cancelled') {
      clearInterval(keepAliveInterval);
      setTimeout(() => {
        try { res.end(); } catch (e) {}
      }, 1000);
    }
  });

  req.on('close', () => {
    clearInterval(keepAliveInterval);
    unsubscribe();
  });
});

/**
 * GET /api/render/:jobId/status
 * Polling status fallback
 */
router.get('/render/:jobId/status', (req: Request, res: Response) => {
  const { jobId } = req.params;
  const progress = renderService.getProgress(jobId);

  if (!progress) {
    return res.status(404).json({ error: `Job ${jobId} not found` });
  }

  return res.json(progress);
});

/**
 * GET /api/render/:jobId/download
 * Downloads the resulting MP4 video
 */
router.get('/render/:jobId/download', (req: Request, res: Response) => {
  const { jobId } = req.params;
  const filePath = renderService.getOutputPath(jobId);

  if (!filePath || !fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Rendered video file not found or still processing' });
  }

  const stat = fs.statSync(filePath);
  res.setHeader('Content-Type', 'video/mp4');
  res.setHeader('Content-Length', stat.size);
  res.setHeader('Content-Disposition', `attachment; filename="renderframe-studio-${jobId.slice(0, 8)}.mp4"`);

  const readStream = fs.createReadStream(filePath);
  readStream.pipe(res);
});

/**
 * POST /api/render/:jobId/cancel
 * Cancels an ongoing render job
 */
router.post('/render/:jobId/cancel', (req: Request, res: Response) => {
  const { jobId } = req.params;
  const success = renderService.cancelJob(jobId);

  if (!success) {
    return res.status(404).json({ error: 'Job not found or already finished' });
  }

  return res.json({ success: true, message: 'Job cancellation requested' });
});

/**
 * POST /api/tts
 * AI voice generation endpoint with support for environment API key configuration
 */
router.post('/tts', async (req: Request, res: Response) => {
  const { text, voice, speed = 1.0 } = req.body;

  if (!text || typeof text !== 'string' || !text.trim()) {
    return res.status(400).json({ error: 'Text is required for TTS' });
  }

  const elevenLabsKey = process.env.ELEVENLABS_API_KEY;
  const openAiKey = process.env.OPENAI_API_KEY;

  // 1. OpenAI TTS (if configured)
  if (openAiKey) {
    try {
      const response = await fetch('https://api.openai.com/v1/audio/speech', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${openAiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: 'tts-1',
          input: text,
          voice: voice || 'alloy',
          speed: Number(speed) || 1.0
        })
      });

      if (!response.ok) {
        throw new Error(`OpenAI TTS responded with ${response.status}`);
      }

      const arrayBuffer = await response.arrayBuffer();
      const base64 = Buffer.from(arrayBuffer).toString('base64');
      return res.json({
        configured: true,
        provider: 'openai',
        audioDataUrl: `data:audio/mp3;base64,${base64}`
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  }

  // 2. ElevenLabs TTS (if configured)
  if (elevenLabsKey) {
    try {
      const voiceId = voice || '21m00Tcm4TlvDq8ikWAM'; // Default Rachel voice
      const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
        method: 'POST',
        headers: {
          'xi-api-key': elevenLabsKey,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          text,
          model_id: 'eleven_multilingual_v2'
        })
      });

      if (!response.ok) {
        throw new Error(`ElevenLabs TTS responded with ${response.status}`);
      }

      const arrayBuffer = await response.arrayBuffer();
      const base64 = Buffer.from(arrayBuffer).toString('base64');
      return res.json({
        configured: true,
        provider: 'elevenlabs',
        audioDataUrl: `data:audio/mp3;base64,${base64}`
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  }

  // 3. Free Built-in Neural TTS via Python edge-tts (zero API key required, with retries)
  const targetVoice = voice && String(voice).includes('Neural') ? String(voice) : 'en-US-AndrewNeural';
  const ratePct = Math.round(((Number(speed) || 1.0) - 1.0) * 100);
  const rateStr = `${ratePct >= 0 ? '+' : ''}${ratePct}%`;
  const cleanText = text.replace(/\s+/g, ' ').trim();

  const runEdgeTts = (): Promise<Buffer> => {
    const uid = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const tempAudio = path.join(os.tmpdir(), `rfs_tts_${uid}.mp3`);
    const tempTxt = path.join(os.tmpdir(), `rfs_txt_${uid}.txt`);
    fs.writeFileSync(tempTxt, cleanText, 'utf8');

    return new Promise<Buffer>((resolve, reject) => {
      const proc = spawn(
        'python',
        ['-m', 'edge_tts', '--voice', targetVoice, `--rate=${rateStr}`, '--file', tempTxt, '--write-media', tempAudio],
        { windowsHide: true }
      );
      let stderr = '';
      const timer = setTimeout(() => {
        try { proc.kill('SIGKILL'); } catch (e) {}
        reject(new Error('edge-tts timed out'));
      }, 20000);

      proc.stderr.on('data', (d) => { stderr += d.toString(); });
      proc.on('close', (code) => {
        clearTimeout(timer);
        try { if (fs.existsSync(tempTxt)) fs.unlinkSync(tempTxt); } catch (e) {}
        if (code === 0 && fs.existsSync(tempAudio) && fs.statSync(tempAudio).size > 0) {
          const buf = fs.readFileSync(tempAudio);
          try { fs.unlinkSync(tempAudio); } catch (e) {}
          resolve(buf);
        } else {
          try { if (fs.existsSync(tempAudio)) fs.unlinkSync(tempAudio); } catch (e) {}
          reject(new Error(stderr || `edge-tts exited with code ${code}`));
        }
      });
      proc.on('error', (err) => {
        clearTimeout(timer);
        try { if (fs.existsSync(tempTxt)) fs.unlinkSync(tempTxt); } catch (e) {}
        try { if (fs.existsSync(tempAudio)) fs.unlinkSync(tempAudio); } catch (e) {}
        reject(err);
      });
    });
  };

  let lastErr: any = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const audioBuf = await runEdgeTts();
      return res.json({
        configured: true,
        provider: 'edge-tts',
        voice: targetVoice,
        audioDataUrl: `data:audio/mp3;base64,${audioBuf.toString('base64')}`
      });
    } catch (err: any) {
      lastErr = err;
      if (attempt < 3) {
        await new Promise((r) => setTimeout(r, 400 * attempt));
      }
    }
  }

  return res.status(501).json({
    configured: false,
    message: `Neural TTS unavailable (${lastErr?.message || 'error'}). Check internet connection or upload MP3/WAV audio clips.`,
    fallbackAvailable: true
  });
});

export default router;

