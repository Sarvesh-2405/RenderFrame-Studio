import { AnimationClock } from './AnimationClock';

export type FrameCallback = (time: number, frame: number) => void | Promise<void>;
export type StateCallback = (isPlaying: boolean, time: number) => void;

export class AnimationScheduler {
  private clock: AnimationClock;
  private duration: number = 0;
  private isPlaying: boolean = false;
  private rafId: number | null = null;
  private lastWallTime: number = 0;
  private onFrameCallbacks: Set<FrameCallback> = new Set();
  private onStateCallbacks: Set<StateCallback> = new Set();
  private onEndedCallbacks: Set<() => void> = new Set();

  constructor(fps: number = 30, duration: number = 0) {
    this.clock = new AnimationClock(fps);
    this.duration = duration;
  }

  public getClock(): AnimationClock {
    return this.clock;
  }

  public setDuration(seconds: number): void {
    this.duration = Math.max(0, seconds);
    if (this.clock.currentTime > this.duration && this.duration > 0) {
      this.seek(this.duration);
    }
  }

  public getDuration(): number {
    return this.duration;
  }

  public setFps(fps: number): void {
    this.clock.setFps(fps);
  }

  public setPlaybackRate(rate: number): void {
    this.clock.setPlaybackRate(rate);
  }

  public get currentTime(): number {
    return this.clock.currentTime;
  }

  public get currentFrame(): number {
    return this.clock.currentFrame;
  }

  public get playing(): boolean {
    return this.isPlaying;
  }

  public onFrame(cb: FrameCallback): () => void {
    this.onFrameCallbacks.add(cb);
    return () => this.onFrameCallbacks.delete(cb);
  }

  public onStateChange(cb: StateCallback): () => void {
    this.onStateCallbacks.add(cb);
    return () => this.onStateCallbacks.delete(cb);
  }

  public onEnded(cb: () => void): () => void {
    this.onEndedCallbacks.add(cb);
    return () => this.onEndedCallbacks.delete(cb);
  }

  public async seek(seconds: number): Promise<void> {
    const clamped = Math.max(0, this.duration > 0 ? Math.min(seconds, this.duration) : seconds);
    this.clock.setTime(clamped);
    await this.notifyFrame();
    this.notifyState();
  }

  public play(): void {
    if (this.isPlaying) return;
    if (this.duration > 0 && this.clock.currentTime >= this.duration) {
      this.clock.setTime(0);
    }
    this.isPlaying = true;
    this.lastWallTime = performance.now();
    this.notifyState();
    this.loop();
  }

  public pause(): void {
    if (!this.isPlaying) return;
    this.isPlaying = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.notifyState();
  }

  public stop(): void {
    this.pause();
    this.seek(0);
  }

  public replay(): void {
    this.seek(0).then(() => this.play());
  }

  private loop = (): void => {
    if (!this.isPlaying) return;

    const now = performance.now();
    const deltaSec = (now - this.lastWallTime) / 1000;
    this.lastWallTime = now;

    // Advance clock by delta wall time scaled by playbackRate
    this.clock.advanceWallTime(deltaSec);

    if (this.duration > 0 && this.clock.currentTime >= this.duration) {
      this.clock.setTime(this.duration);
      this.notifyFrame();
      this.pause();
      Array.from(this.onEndedCallbacks).forEach((cb) => cb());
      return;
    }

    this.notifyFrame();
    this.rafId = requestAnimationFrame(this.loop);
  };

  private async notifyFrame(): Promise<void> {
    const t = this.clock.currentTime;
    const f = this.clock.currentFrame;
    const callbacks = Array.from(this.onFrameCallbacks);
    for (const cb of callbacks) {
      await cb(t, f);
    }
  }

  private notifyState(): void {
    const callbacks = Array.from(this.onStateCallbacks);
    for (const cb of callbacks) {
      cb(this.isPlaying, this.clock.currentTime);
    }
  }

  public destroy(): void {
    this.pause();
    this.onFrameCallbacks.clear();
    this.onStateCallbacks.clear();
    this.onEndedCallbacks.clear();
  }
}
