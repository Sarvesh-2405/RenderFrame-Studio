import { spawn, ChildProcessWithoutNullStreams } from 'child_process';
import fs from 'fs';
import path from 'path';
import { getFfmpegPath } from '../utils/ffmpegConfig';

export interface FFmpegEncodingOptions {
  width: number;
  height: number;
  fps: number;
  crf?: number;
  totalFrames: number;
  durationSeconds: number;
  outputPath: string;
  audioPath?: string | null;
  subtitlePath?: string | null;
  onProgress?: (progress: { encodedFrames: number; percent: number }) => void;
}

export class FFmpegService {
  private ffmpegPath: string;

  constructor() {
    this.ffmpegPath = getFfmpegPath();
  }

  /**
   * Spawns an FFmpeg process reading PNG images from pipe:0 and writing MP4 to outputPath.
   * Returns a controller with a writeFrame method (with backpressure handling) and an end method.
   */
  public createFramePipe(options: FFmpegEncodingOptions): {
    writeFrame: (buffer: Buffer) => Promise<void>;
    finish: () => Promise<void>;
    cancel: () => void;
  } {
    const {
      width,
      height,
      fps,
      crf = 18,
      totalFrames,
      durationSeconds,
      outputPath,
      audioPath,
      subtitlePath,
      onProgress
    } = options;

    const ffmpegArgs: string[] = [
      '-y', // Overwrite output
      '-framerate', String(fps),
      '-f', 'image2pipe',
      '-vcodec', 'png',
      '-i', 'pipe:0',
    ];

    // If audio is provided, add audio input
    const hasAudio = audioPath && fs.existsSync(audioPath);
    if (hasAudio) {
      ffmpegArgs.push('-i', audioPath);
    }

    let vfChain = `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2`;
    if (subtitlePath && fs.existsSync(subtitlePath)) {
      // Escape Windows drive colon and backslashes for FFmpeg libass filter
      const escapedSubPath = subtitlePath
        .replace(/\\/g, '/')
        .replace(/^([A-Za-z]):/, '$1\\:');
      vfChain += `,ass='${escapedSubPath}'`;
    }

    // Video filters & codec options
    ffmpegArgs.push(
      '-c:v', 'libx264',
      '-pix_fmt', 'yuv420p',
      '-preset', 'fast',
      '-crf', String(crf),
      '-r', String(fps),
      '-vf', vfChain,
      '-movflags', '+faststart'
    );

    if (hasAudio) {
      ffmpegArgs.push(
        '-c:a', 'aac',
        '-b:a', '192k',
        '-ar', '48000',
        '-t', String(durationSeconds) // Ensure exact match with animation duration
      );
    } else {
      ffmpegArgs.push('-an'); // No audio
      ffmpegArgs.push('-t', String(durationSeconds));
    }

    ffmpegArgs.push(outputPath);

    console.log(`[FFmpegService] Spawning FFmpeg: ${this.ffmpegPath} ${ffmpegArgs.join(' ')}`);

    const ffmpegProc: ChildProcessWithoutNullStreams = spawn(this.ffmpegPath, ffmpegArgs, {
      windowsHide: true,
    });

    let isClosed = false;
    let procError: Error | null = null;
    let encodedFrames = 0;

    // Track stderr for progress and error diagnostics
    let stderrLog = '';
    ffmpegProc.stderr.on('data', (chunk: Buffer) => {
      const text = chunk.toString();
      stderrLog += text;
      if (stderrLog.length > 8000) {
        stderrLog = stderrLog.slice(-4000);
      }

      // Regex matching: frame=  123 fps= 24 ...
      const frameMatch = text.match(/frame=\s*(\d+)/);
      if (frameMatch && frameMatch[1]) {
        encodedFrames = parseInt(frameMatch[1], 10);
        const percent = totalFrames > 0
          ? Math.min(100, Math.round((encodedFrames / totalFrames) * 100))
          : 0;
        if (onProgress) {
          onProgress({ encodedFrames, percent });
        }
      }
    });

    ffmpegProc.on('error', (err) => {
      console.error('[FFmpegService] Process spawn error:', err);
      procError = err;
    });

    const completionPromise = new Promise<void>((resolve, reject) => {
      ffmpegProc.on('close', (code) => {
        isClosed = true;
        if (code === 0) {
          console.log(`[FFmpegService] FFmpeg finished successfully. Output: ${outputPath}`);
          resolve();
        } else {
          const errMsg = `FFmpeg exited with code ${code}. Stderr: ${stderrLog.slice(-1000)}`;
          console.error(`[FFmpegService] ${errMsg}`);
          reject(procError || new Error(errMsg));
        }
      });
    });

    const writeFrame = async (buffer: Buffer): Promise<void> => {
      if (isClosed || procError) {
        throw procError || new Error('FFmpeg process is already closed');
      }

      return new Promise<void>((resolve, reject) => {
        const canContinue = ffmpegProc.stdin.write(buffer, (err) => {
          if (err) {
            reject(err);
          }
        });

        if (canContinue) {
          resolve();
        } else {
          // Handle backpressure
          ffmpegProc.stdin.once('drain', () => {
            resolve();
          });
        }
      });
    };

    const finish = async (): Promise<void> => {
      return new Promise<void>((resolve, reject) => {
        try {
          ffmpegProc.stdin.end(() => {
            completionPromise.then(resolve).catch(reject);
          });
        } catch (e) {
          completionPromise.then(resolve).catch(reject);
        }
      });
    };

    const cancel = () => {
      if (!isClosed) {
        try {
          ffmpegProc.kill('SIGKILL');
        } catch (e) {}
      }
    };

    return { writeFrame, finish, cancel };
  }
}

