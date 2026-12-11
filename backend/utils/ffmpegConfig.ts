import fs from 'fs';
import path from 'path';
import ffmpeg from 'fluent-ffmpeg';

let resolvedFfmpegPath: string | null = null;
let resolvedFfprobePath: string | null = null;

export function getFfmpegPath(): string {
  if (resolvedFfmpegPath && fs.existsSync(resolvedFfmpegPath)) {
    return resolvedFfmpegPath;
  }

  // 1. Check process.env.FFMPEG_PATH
  if (process.env.FFMPEG_PATH && fs.existsSync(process.env.FFMPEG_PATH)) {
    resolvedFfmpegPath = process.env.FFMPEG_PATH;
    ffmpeg.setFfmpegPath(resolvedFfmpegPath);
    return resolvedFfmpegPath;
  }

  // 2. Check @ffmpeg-installer/ffmpeg
  try {
    const installer = require('@ffmpeg-installer/ffmpeg');
    if (installer && installer.path && fs.existsSync(installer.path)) {
      resolvedFfmpegPath = installer.path;
      ffmpeg.setFfmpegPath(resolvedFfmpegPath);
      return resolvedFfmpegPath;
    }
  } catch (e) {}

  // 3. Check Playwright bundled ffmpeg
  const localAppData = process.env.LOCALAPPDATA || (process.env.USERPROFILE ? path.join(process.env.USERPROFILE, 'AppData', 'Local') : '');
  if (localAppData) {
    const pwFfmpeg = path.join(localAppData, 'ms-playwright', 'ffmpeg-1013', 'ffmpeg-win64.exe');
    if (fs.existsSync(pwFfmpeg)) {
      resolvedFfmpegPath = pwFfmpeg;
      ffmpeg.setFfmpegPath(resolvedFfmpegPath);
      return resolvedFfmpegPath;
    }
  }

  // 4. Default to system PATH 'ffmpeg'
  resolvedFfmpegPath = 'ffmpeg';
  return resolvedFfmpegPath;
}

export function getFfprobePath(): string {
  if (resolvedFfprobePath && fs.existsSync(resolvedFfprobePath)) {
    return resolvedFfprobePath;
  }

  if (process.env.FFPROBE_PATH && fs.existsSync(process.env.FFPROBE_PATH)) {
    resolvedFfprobePath = process.env.FFPROBE_PATH;
    ffmpeg.setFfprobePath(resolvedFfprobePath);
    return resolvedFfprobePath;
  }

  try {
    const ffprobeInstaller = require('@ffprobe-installer/ffprobe');
    if (ffprobeInstaller && ffprobeInstaller.path && fs.existsSync(ffprobeInstaller.path)) {
      resolvedFfprobePath = ffprobeInstaller.path;
      ffmpeg.setFfprobePath(resolvedFfprobePath);
      return resolvedFfprobePath;
    }
  } catch (e) {}

  resolvedFfprobePath = 'ffprobe';
  return resolvedFfprobePath;
}

// Initialize on import
try {
  getFfmpegPath();
  getFfprobePath();
} catch (e) {
  console.warn('[FFmpegConfig] Failed to auto-resolve FFmpeg binaries on import', e);
}

