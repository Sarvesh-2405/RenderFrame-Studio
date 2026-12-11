import { chromium, Browser, BrowserContext, Page } from 'playwright';
import path from 'path';
import fs from 'fs';

export interface FrameCaptureJob {
  htmlCode: string;
  width: number;
  height: number;
  fps: number;
  overrideDuration?: number;
  scenes?: Array<{ id?: string; number?: number; title?: string; duration: number; vo?: string }>;
  onFrame: (buffer: Buffer, frameIndex: number, totalFrames: number) => Promise<void>;
  onProgress?: (captured: number, total: number) => void;
  isCancelled?: () => boolean;
}

export class PlaywrightService {
  private browser: Browser | null = null;
  private bridgeScriptContent: string = '';

  constructor() {
    this.loadBridgeScript();
  }

  private loadBridgeScript(): void {
    const candidatePaths = [
      path.resolve(process.cwd(), 'shared', 'bridge.js'),
      path.resolve(__dirname, '..', '..', 'shared', 'bridge.js'),
      path.resolve(__dirname, 'shared', 'bridge.js')
    ];

    for (const p of candidatePaths) {
      if (fs.existsSync(p)) {
        this.bridgeScriptContent = fs.readFileSync(p, 'utf8');
        console.log(`[PlaywrightService] Loaded bridge script from ${p}`);
        return;
      }
    }

    console.warn('[PlaywrightService] Warning: bridge.js not found in standard paths');
  }

  private async getBrowser(): Promise<Browser> {
    if (this.browser && this.browser.isConnected()) {
      return this.browser;
    }

    console.log('[PlaywrightService] Launching headless Chromium browser...');
    this.browser = await chromium.launch({
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--disable-web-security',
        '--allow-file-access-from-files',
        '--font-render-hinting=none'
      ]
    });

    return this.browser;
  }

  /**
   * Captures all frames deterministically and passes each raw PNG buffer to onFrame.
   */
  public async captureFrames(job: FrameCaptureJob): Promise<{ totalFrames: number; duration: number }> {
    const { htmlCode, width, height, fps, onFrame, onProgress, isCancelled } = job;
    const browser = await this.getBrowser();

    let context: BrowserContext | null = null;
    let page: Page | null = null;

    try {
      context = await browser.newContext({
        viewport: { width, height },
        deviceScaleFactor: 1,
        bypassCSP: true
      });

      page = await context.newPage();

      // Ensure errors in page are caught
      page.on('pageerror', (err) => {
        console.error('[PlaywrightService Page Error]:', err);
      });

      // Prepare complete HTML with bridge injection
      let finalHtml = htmlCode;
      if (this.bridgeScriptContent) {
        if (finalHtml.includes('<head>')) {
          finalHtml = finalHtml.replace('<head>', `<head><script>${this.bridgeScriptContent}</script>`);
        } else if (finalHtml.includes('<html>')) {
          finalHtml = finalHtml.replace('<html>', `<html><head><script>${this.bridgeScriptContent}</script></head>`);
        } else {
          finalHtml = `<script>${this.bridgeScriptContent}</script>` + finalHtml;
        }
      }

      // Enable deterministic mode before page scripts execute so initial RAF/timers are captured
      await page.addInitScript(() => {
        (window as any).__INITIAL_DETERMINISTIC__ = true;
      });

      await page.setContent(finalHtml, {
        waitUntil: 'load',
        timeout: 30000
      });

      // Ensure bridge is initialized and set deterministic mode + synced scenes
      await page.evaluate(({ targetFps, syncScenes, targetDuration }) => {
        if (!window.STUDIO_BRIDGE) {
          throw new Error('window.STUDIO_BRIDGE is missing in animation document');
        }
        window.STUDIO_BRIDGE.setDeterministicMode(true);
        if (typeof (window.STUDIO_BRIDGE as any).setFps === 'function') {
          (window.STUDIO_BRIDGE as any).setFps(targetFps);
        }
        if (Array.isArray(syncScenes) && syncScenes.length > 0 && typeof window.STUDIO_BRIDGE.setScenes === 'function') {
          window.STUDIO_BRIDGE.setScenes(syncScenes);
        } else if (targetDuration && targetDuration > 0 && typeof window.STUDIO_BRIDGE.setDuration === 'function') {
          window.STUDIO_BRIDGE.setDuration(targetDuration);
        }
      }, {
        targetFps: fps,
        syncScenes: job.scenes || null,
        targetDuration: job.overrideDuration || null
      });

      // Query duration (respecting scene editor overrides if provided)
      const bridgeDuration: number = await page.evaluate(() => {
        return window.STUDIO_BRIDGE ? window.STUDIO_BRIDGE.getDuration() : 10;
      });
      const duration = job.overrideDuration && job.overrideDuration > 0 ? job.overrideDuration : bridgeDuration;

      if (!duration || duration <= 0) {
        throw new Error(`Invalid animation duration: ${duration}`);
      }

      const totalFrames = Math.max(1, Math.round(duration * fps));
      console.log(`[PlaywrightService] Deterministic capture started. Duration: ${duration}s, FPS: ${fps}, Total Frames: ${totalFrames}, Res: ${width}x${height}`);

      // Capture frames sequentially with 0 overlap
      for (let frameIndex = 0; frameIndex < totalFrames; frameIndex++) {
        if (isCancelled && isCancelled()) {
          console.log('[PlaywrightService] Capture job cancelled by user.');
          throw new Error('Render job was cancelled');
        }

        const timestamp = frameIndex / fps;

        // Render frame deterministically
        await page.evaluate(async (time) => {
          await window.STUDIO_BRIDGE!.renderFrame(time);
        }, timestamp);

        // Capture raw PNG screenshot (keep CSS animations paused at bridge's virtual currentTime)
        const buffer = await page.screenshot({
          type: 'png',
          animations: 'allow'
        });

        // Pass buffer to frame handler (FFmpeg pipe)
        await onFrame(buffer, frameIndex, totalFrames);

        if (onProgress && (frameIndex % 5 === 0 || frameIndex === totalFrames - 1)) {
          onProgress(frameIndex + 1, totalFrames);
        }
      }

      return { totalFrames, duration };
    } finally {
      if (page) {
        try { await page.close(); } catch (e) {}
      }
      if (context) {
        try { await context.close(); } catch (e) {}
      }
    }
  }

  public async close(): Promise<void> {
    if (this.browser) {
      try {
        await this.browser.close();
      } catch (e) {}
      this.browser = null;
    }
  }
}

