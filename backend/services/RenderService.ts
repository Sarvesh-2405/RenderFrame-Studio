import fs from 'fs';
import path from 'path';
import { EventEmitter } from 'events';
import { v4 as uuidv4 } from 'uuid';
import { PlaywrightService } from './PlaywrightService';
import { FFmpegService } from './FFmpegService';
import { AudioService } from './AudioService';
import { CaptionService } from './CaptionService';
import { RenderProgress, RenderRequest, QUALITY_PRESETS } from '../../shared/types';

interface ActiveJob {
  id: string;
  request: RenderRequest;
  progress: RenderProgress;
  emitter: EventEmitter;
  isCancelled: boolean;
  outputPath: string;
  jobDir: string;
  cancelFfmpeg?: () => void;
}

export class RenderService {
  private static instance: RenderService;
  private jobs: Map<string, ActiveJob> = new Map();
  private playwrightService: PlaywrightService;
  private ffmpegService: FFmpegService;
  private audioService: AudioService;
  private tempBaseDir: string;

  private constructor() {
    this.playwrightService = new PlaywrightService();
    this.ffmpegService = new FFmpegService();
    this.audioService = new AudioService();
    this.tempBaseDir = path.join(process.cwd(), 'temp', 'renders');

    // Ensure temp dir exists
    if (!fs.existsSync(this.tempBaseDir)) {
      fs.mkdirSync(this.tempBaseDir, { recursive: true });
    }

    // Schedule cleanup of jobs older than 1 hour
    setInterval(() => this.cleanupOldJobs(), 15 * 60 * 1000);
  }

  public static getInstance(): RenderService {
    if (!RenderService.instance) {
      RenderService.instance = new RenderService();
    }
    return RenderService.instance;
  }

  public createJob(request: RenderRequest): string {
    const jobId = uuidv4();
    const jobDir = path.join(this.tempBaseDir, jobId);
    fs.mkdirSync(jobDir, { recursive: true });

    const outputPath = path.join(jobDir, `renderframe_${jobId}.mp4`);
    const emitter = new EventEmitter();

    const progress: RenderProgress = {
      jobId,
      progress: 0,
      phase: 'Preparing project',
      status: 'queued',
      totalFrames: 0,
      capturedFrames: 0,
      encodedFrames: 0,
      fps: request.fps,
      outputResolution: `${request.width} × ${request.height}`
    };

    const job: ActiveJob = {
      id: jobId,
      request,
      progress,
      emitter,
      isCancelled: false,
      outputPath,
      jobDir
    };

    this.jobs.set(jobId, job);

    // Start background rendering asynchronously
    this.executeRender(job).catch((err) => {
      console.error(`[RenderService] Uncaught error in job ${jobId}:`, err);
    });

    return jobId;
  }

  public getProgress(jobId: string): RenderProgress | null {
    const job = this.jobs.get(jobId);
    return job ? job.progress : null;
  }

  public subscribeProgress(jobId: string, listener: (progress: RenderProgress) => void): () => void {
    const job = this.jobs.get(jobId);
    if (!job) {
      return () => {};
    }
    job.emitter.on('progress', listener);
    // Send immediate current state
    listener(job.progress);
    return () => {
      job.emitter.off('progress', listener);
    };
  }

  public getOutputPath(jobId: string): string | null {
    const job = this.jobs.get(jobId);
    if (job && fs.existsSync(job.outputPath)) {
      return job.outputPath;
    }
    return null;
  }

  public cancelJob(jobId: string): boolean {
    const job = this.jobs.get(jobId);
    if (!job) return false;

    job.isCancelled = true;
    if (job.cancelFfmpeg) {
      job.cancelFfmpeg();
    }

    this.updateProgress(job, {
      progress: job.progress.progress,
      phase: 'Cancelled by user',
      status: 'cancelled'
    });

    return true;
  }

  private updateProgress(job: ActiveJob, updates: Partial<RenderProgress>): void {
    job.progress = { ...job.progress, ...updates };
    job.emitter.emit('progress', job.progress);
  }

  private async executeRender(job: ActiveJob): Promise<void> {
    const startTime = Date.now();
    const { request, jobDir, outputPath } = job;
    const { width, height, fps, quality = 'high' } = request;
    const crf = request.crf || QUALITY_PRESETS[quality]?.crf || 18;

    try {
      this.updateProgress(job, {
        progress: 5,
        phase: 'Launching Chromium browser',
        status: 'launching_browser'
      });

      if (job.isCancelled) return;

      this.updateProgress(job, {
        progress: 10,
        phase: 'Loading assets & initializing bridge',
        status: 'loading_assets'
      });

      // Quick preflight to inspect duration
      const tempHtmlPath = path.join(jobDir, 'index.html');
      fs.writeFileSync(tempHtmlPath, request.htmlCode, 'utf8');

      let audioTrackPath: string | null = null;
      let totalDuration = 10;

      // Create frame pipe connected to FFmpeg
      let ffmpegPipe: ReturnType<FFmpegService['createFramePipe']> | null = null;

      // Step 1: Capture frames
      this.updateProgress(job, {
        progress: 15,
        phase: 'Capturing deterministic frames',
        status: 'capturing_frames'
      });

      let capturedFrames = 0;
      let totalFrames = 0;

      const overrideDuration =
        request.scenes && request.scenes.length > 0
          ? request.scenes.reduce((sum, s) => sum + (Number(s.duration) || 0), 0)
          : undefined;

      const captureResult = await this.playwrightService.captureFrames({
        htmlCode: request.htmlCode,
        width,
        height,
        fps,
        overrideDuration,
        scenes: request.scenes,
        isCancelled: () => job.isCancelled,
        onFrame: async (buffer, frameIdx, total) => {
          if (job.isCancelled) return;

          if (!ffmpegPipe) {
            totalFrames = total;
            totalDuration = total / fps;

            // Prepare audio in parallel or before pipe starts
            try {
              audioTrackPath = await this.audioService.prepareAudioTrack({
                jobDir,
                totalDuration,
                audioTrackBase64: request.audioTrackBase64,
                audioSettings: request.audioSettings,
                scenes: request.scenes
              });
            } catch (err) {
              console.warn('[RenderService] Audio preparation warning:', err);
            }

            let subtitlePath: string | null = null;
            if (request.captionSettings?.enabled && request.scenes && request.scenes.length > 0) {
              try {
                subtitlePath = CaptionService.generateAssFile({
                  jobDir,
                  scenes: request.scenes,
                  captionSettings: request.captionSettings,
                  width,
                  height
                });
              } catch (err) {
                console.warn('[RenderService] Caption ASS generation warning:', err);
              }
            }

            ffmpegPipe = this.ffmpegService.createFramePipe({
              width,
              height,
              fps,
              crf,
              totalFrames,
              durationSeconds: totalDuration,
              outputPath,
              audioPath: audioTrackPath,
              subtitlePath,
              onProgress: (p) => {
                // Encoding progress (80% to 95%)
                const encProgress = Math.round(80 + (p.percent * 0.15));
                this.updateProgress(job, {
                  progress: encProgress,
                  phase: `Encoding H.264 MP4 (Frame ${p.encodedFrames}/${totalFrames})`,
                  status: 'encoding_video',
                  encodedFrames: p.encodedFrames
                });
              }
            });

            job.cancelFfmpeg = ffmpegPipe.cancel;
          }

          // Write frame with backpressure support
          await ffmpegPipe.writeFrame(buffer);
          capturedFrames = frameIdx + 1;

          // Frame capture progress (15% to 75%)
          const capPercent = Math.round(15 + ((capturedFrames / total) * 60));
          const elapsedSec = (Date.now() - startTime) / 1000;
          const framesRemaining = total - capturedFrames;
          const fpsCapture = capturedFrames / Math.max(0.1, elapsedSec);
          const estRemainingSec = Math.round(framesRemaining / Math.max(1, fpsCapture));

          this.updateProgress(job, {
            progress: capPercent,
            phase: `Capturing frame ${capturedFrames} of ${total}`,
            status: 'capturing_frames',
            capturedFrames,
            totalFrames,
            estimatedRemainingSec: estRemainingSec
          });
        }
      });

      if (job.isCancelled) {
        if (ffmpegPipe) (ffmpegPipe as any).cancel();
        return;
      }

      // Step 2: Finalize FFmpeg encoding
      this.updateProgress(job, {
        progress: 80,
        phase: 'Finishing H.264 video compression',
        status: 'encoding_video'
      });

      if (ffmpegPipe) {
        await (ffmpegPipe as any).finish();
      }

      this.updateProgress(job, {
        progress: 96,
        phase: 'Finalizing MP4 container & metadata',
        status: 'finalizing'
      });

      // Verify output file exists and has size
      if (!fs.existsSync(outputPath)) {
        throw new Error('FFmpeg failed to produce the output MP4 file');
      }

      const fileStats = fs.statSync(outputPath);
      const renderDurationMs = Date.now() - startTime;

      console.log(`[RenderService] Render completed! File size: ${(fileStats.size / (1024 * 1024)).toFixed(2)} MB, Took: ${(renderDurationMs/1000).toFixed(1)}s`);

      this.updateProgress(job, {
        progress: 100,
        phase: 'Rendering complete',
        status: 'completed',
        fileSizeBytes: fileStats.size,
        renderDurationMs,
        downloadUrl: `/api/render/${job.id}/download`
      });

    } catch (err: any) {
      console.error(`[RenderService] Render error for job ${job.id}:`, err);
      this.updateProgress(job, {
        progress: 0,
        phase: `Error: ${err?.message || 'Rendering failed'}`,
        status: 'failed',
        error: err?.message || 'Unknown rendering error'
      });
    }
  }

  private cleanupOldJobs(): void {
    const ONE_HOUR = 60 * 60 * 1000;
    const now = Date.now();

    for (const [id, job] of this.jobs.entries()) {
      try {
        if (fs.existsSync(job.jobDir)) {
          const stats = fs.statSync(job.jobDir);
          if (now - stats.mtimeMs > ONE_HOUR) {
            fs.rmSync(job.jobDir, { recursive: true, force: true });
            this.jobs.delete(id);
            console.log(`[RenderService] Cleaned up expired render job ${id}`);
          }
        }
      } catch (e) {}
    }
  }
}
