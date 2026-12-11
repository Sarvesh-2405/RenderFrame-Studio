/**
 * QuickExportService.ts
 * Real browser-side video recording using an offscreen Compositor Canvas,
 * deterministic frame-driven rendering via window.STUDIO_BRIDGE,
 * HTMLCanvasElement.captureStream(fps), Web Audio MediaStreamAudioDestinationNode,
 * and MediaRecorder with accurate MIME type detection.
 */

import { CaptionSettings, Scene } from '../../shared/types';
import { drawCaptionOnCanvas } from './CaptionRenderer';

export interface CodecInfo {
  mimeType: string;
  extension: 'mp4' | 'webm';
  label: string;
  isNativeMp4: boolean;
}

export interface QuickExportOptions {
  iframe: HTMLIFrameElement;
  width: number;
  height: number;
  audioStreamNode?: AudioNode;
  audioContext?: AudioContext;
  durationSeconds: number;
  fps: number;
  scenes?: Scene[];
  captionSettings?: CaptionSettings;
  onProgress?: (progressPercent: number, capturedFrames: number, totalFrames: number, estRemainingSec: number) => void;
  onStatusChange?: (statusText: string) => void;
  signal?: AbortSignal;
}

export class QuickExportService {
  /**
   * Detects best supported video container format in the user's browser.
   */
  public static getBestSupportedCodec(): CodecInfo {
    const candidates: Array<CodecInfo> = [
      {
        mimeType: 'video/mp4;codecs=avc1,mp4a.40.2',
        extension: 'mp4',
        label: 'MP4 (H.264 / AAC)',
        isNativeMp4: true
      },
      {
        mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
        extension: 'mp4',
        label: 'MP4 (H.264 / AAC)',
        isNativeMp4: true
      },
      {
        mimeType: 'video/webm;codecs=vp9,opus',
        extension: 'webm',
        label: 'WebM (VP9 / Opus)',
        isNativeMp4: false
      },
      {
        mimeType: 'video/webm;codecs=vp8,opus',
        extension: 'webm',
        label: 'WebM (VP8 / Opus)',
        isNativeMp4: false
      },
      {
        mimeType: 'video/webm',
        extension: 'webm',
        label: 'WebM Standard',
        isNativeMp4: false
      }
    ];

    if (typeof MediaRecorder !== 'undefined') {
      for (const candidate of candidates) {
        if (MediaRecorder.isTypeSupported(candidate.mimeType)) {
          return candidate;
        }
      }
    }

    return {
      mimeType: 'video/webm',
      extension: 'webm',
      label: 'WebM Fallback',
      isNativeMp4: false
    };
  }

  /**
   * Composites all canvases (or HTML/SVG DOM via foreignObject) from the iframe onto the target Export Canvas
   */
  private static async compositeIframeToCanvas(
    iframeDoc: Document,
    exportCanvas: HTMLCanvasElement,
    exportCtx: CanvasRenderingContext2D,
    targetW: number,
    targetH: number
  ): Promise<void> {
    exportCtx.fillStyle = '#050811';
    exportCtx.fillRect(0, 0, targetW, targetH);

    const canvases = Array.from(iframeDoc.querySelectorAll('canvas'));

    if (canvases.length > 0) {
      for (const srcCanvas of canvases) {
        if (srcCanvas.width === 0 || srcCanvas.height === 0) continue;

        // Fit source canvas cleanly inside target dimensions while preserving aspect ratio
        const srcRatio = srcCanvas.width / srcCanvas.height;
        const dstRatio = targetW / targetH;
        let drawW = targetW;
        let drawH = targetH;
        let drawX = 0;
        let drawY = 0;

        if (Math.abs(srcRatio - dstRatio) > 0.01) {
          if (srcRatio > dstRatio) {
            drawW = targetW;
            drawH = targetW / srcRatio;
            drawY = (targetH - drawH) / 2;
          } else {
            drawH = targetH;
            drawW = targetH * srcRatio;
            drawX = (targetW - drawW) / 2;
          }
        }

        exportCtx.drawImage(srcCanvas, drawX, drawY, drawW, drawH);
      }
      return;
    }

    // Fallback for pure HTML/CSS/SVG animations (no <canvas>):
    // Rasterize serialized DOM via SVG foreignObject
    try {
      const clone = iframeDoc.documentElement.cloneNode(true) as HTMLElement;
      // Remove scripts before SVG serialization
      clone.querySelectorAll('script').forEach((s) => s.remove());
      const serialized = new XMLSerializer().serializeToString(clone);
      const svgMarkup = `
        <svg xmlns="http://www.w3.org/2000/svg" width="${targetW}" height="${targetH}">
          <foreignObject width="100%" height="100%">
            ${serialized}
          </foreignObject>
        </svg>
      `;
      const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(svgBlob);
      await new Promise<void>((resolve) => {
        const img = new Image();
        img.onload = () => {
          exportCtx.drawImage(img, 0, 0, targetW, targetH);
          URL.revokeObjectURL(url);
          resolve();
        };
        img.onerror = () => {
          URL.revokeObjectURL(url);
          resolve();
        };
        img.src = url;
      });
    } catch (e) {
      // If cross-origin or foreignObject fails, keep background frame
    }
  }

  /**
   * Records animation deterministically frame-by-frame into a genuine downloadable video blob.
   */
  public static async recordAnimation(options: QuickExportOptions): Promise<{
    blob: Blob;
    url: string;
    filename: string;
    codec: CodecInfo;
    durationMs: number;
  }> {
    const {
      iframe,
      width,
      height,
      audioStreamNode,
      audioContext,
      durationSeconds,
      fps,
      scenes,
      captionSettings,
      onProgress,
      onStatusChange,
      signal
    } = options;

    const iframeWin = iframe.contentWindow as (Window & { STUDIO_BRIDGE?: any }) | null;
    const iframeDoc = iframe.contentDocument || iframeWin?.document;
    if (!iframeWin || !iframeDoc) {
      throw new Error('Preview iframe is not ready.');
    }

    const codec = this.getBestSupportedCodec();
    const filename = `renderframe-export.${codec.extension}`;

    if (onStatusChange) {
      if (!codec.isNativeMp4) {
        onStatusChange(`MP4 recording is not supported by this browser. Your video will be exported as WebM (${codec.label}).`);
      } else {
        onStatusChange(`Recording native ${codec.label}...`);
      }
    }

    // Create dedicated offscreen Compositor Canvas at exact target resolution
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = width;
    exportCanvas.height = height;
    const exportCtx = exportCanvas.getContext('2d');
    if (!exportCtx) {
      throw new Error('Could not initialize 2D export compositor context.');
    }

    // Ensure deterministic mode in iframe bridge
    if (iframeWin.STUDIO_BRIDGE) {
      iframeWin.STUDIO_BRIDGE.setDeterministicMode(true);
      if (typeof iframeWin.STUDIO_BRIDGE.setFps === 'function') {
        iframeWin.STUDIO_BRIDGE.setFps(fps);
      }
      await iframeWin.STUDIO_BRIDGE.renderFrame(0);
    }
    await this.compositeIframeToCanvas(iframeDoc, exportCanvas, exportCtx, width, height);
    if (scenes && captionSettings?.enabled) {
      drawCaptionOnCanvas(exportCtx, width, height, 0, scenes, captionSettings);
    }

    // 1. Capture video stream from compositor canvas
    const videoStream = exportCanvas.captureStream(fps);
    const combinedTracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

    // 2. Connect Web Audio mixer output if available (plus silent keepalive clock so MediaRecorder never stalls)
    let audioDest: MediaStreamAudioDestinationNode | null = null;
    let keepAliveOsc: OscillatorNode | null = null;
    if (audioContext && audioStreamNode) {
      if (audioContext.state === 'suspended') {
        try { await audioContext.resume(); } catch (e) {}
      }
      audioDest = audioContext.createMediaStreamDestination();
      audioStreamNode.connect(audioDest);

      try {
        keepAliveOsc = audioContext.createOscillator();
        const zeroGain = audioContext.createGain();
        zeroGain.gain.value = 0;
        keepAliveOsc.connect(zeroGain);
        zeroGain.connect(audioDest);
        keepAliveOsc.start();
      } catch (e) {}

      const audioTracks = audioDest.stream.getAudioTracks();
      if (audioTracks.length > 0) {
        combinedTracks.push(audioTracks[0]);
      }
    }

    const combinedStream = new MediaStream(combinedTracks);
    const recordedChunks: Blob[] = [];

    const recorder = new MediaRecorder(combinedStream, {
      mimeType: codec.mimeType,
      videoBitsPerSecond: 10_000_000 // 10 Mbps for crisp 1080p Reels
    });

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        recordedChunks.push(event.data);
      }
    };

    const totalFrames = Math.max(1, Math.round(durationSeconds * fps));
    const frameIntervalMs = 1000 / fps;
    const startWallMs = performance.now();

    return new Promise((resolve, reject) => {
      let isCleanedUp = false;
      let frameTimer: number | null = null;
      let isCancelled = false;

      const cleanup = () => {
        if (isCleanedUp) return;
        isCleanedUp = true;
        if (frameTimer !== null) clearTimeout(frameTimer);
        if (keepAliveOsc) {
          try { keepAliveOsc.stop(); keepAliveOsc.disconnect(); } catch (e) {}
        }
        combinedStream.getTracks().forEach((track) => track.stop());
        videoStream.getTracks().forEach((track) => track.stop());
        if (audioDest && audioStreamNode) {
          try { audioStreamNode.disconnect(audioDest); } catch (e) {}
        }
      };

      const onAbort = () => {
        isCancelled = true;
        if (recorder.state === 'recording') {
          try { recorder.stop(); } catch (e) {}
        }
        cleanup();
        reject(new Error('Quick Export cancelled by user.'));
      };

      if (signal) {
        if (signal.aborted) {
          onAbort();
          return;
        }
        signal.addEventListener('abort', onAbort, { once: true });
      }

      recorder.onstop = () => {
        if (signal) signal.removeEventListener('abort', onAbort);
        cleanup();
        if (isCancelled) return;

        const blob = new Blob(recordedChunks, { type: codec.mimeType });
        const url = URL.createObjectURL(blob);
        const totalDurationMs = Math.round(performance.now() - startWallMs);
        resolve({
          blob,
          url,
          filename,
          codec,
          durationMs: totalDurationMs
        });
      };

      recorder.onerror = (event: any) => {
        if (signal) signal.removeEventListener('abort', onAbort);
        cleanup();
        reject(new Error(`MediaRecorder error: ${event.error?.message || 'Recording failed'}`));
      };

      recorder.start(250);

      // Frame-driven real-time capture loop (exact timestamps at 1x pacing)
      let currentFrame = 0;

      const stepFrame = async () => {
        if (isCancelled) return;

        if (currentFrame >= totalFrames) {
          if (recorder.state === 'recording') {
            recorder.stop();
          }
          return;
        }

        const timestampSec = currentFrame / fps;

        try {
          if (iframeWin.STUDIO_BRIDGE) {
            await iframeWin.STUDIO_BRIDGE.renderFrame(timestampSec);
          }
          await this.compositeIframeToCanvas(iframeDoc, exportCanvas, exportCtx, width, height);
          if (scenes && captionSettings?.enabled) {
            drawCaptionOnCanvas(exportCtx, width, height, timestampSec, scenes, captionSettings);
          }
        } catch (err) {
          console.warn('[QuickExportService] Frame render warning:', err);
        }

        currentFrame++;
        const progress = Math.min(99, Math.round((currentFrame / totalFrames) * 100));
        const elapsedSec = (performance.now() - startWallMs) / 1000;
        const rate = currentFrame / Math.max(0.1, elapsedSec);
        const estRem = Math.max(0, Math.round((totalFrames - currentFrame) / Math.max(1, rate)));

        if (onProgress) {
          onProgress(progress, currentFrame, totalFrames, estRem);
        }

        // Schedule next frame aligned to wall clock so real-time audio stays synchronized
        const targetNextWallMs = startWallMs + currentFrame * frameIntervalMs;
        const delayMs = Math.max(1, targetNextWallMs - performance.now());
        frameTimer = window.setTimeout(stepFrame, delayMs);
      };

      stepFrame();
    });
  }

  public static triggerDownload(blobUrl: string, filename: string): void {
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }
}
