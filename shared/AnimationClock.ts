/**
 * AnimationClock.ts
 * Centralized virtual clock for deterministic frame rendering and playback synchronization.
 */

export class AnimationClock {
  private _currentTime: number = 0;
  private _currentFrame: number = 0;
  private _fps: number = 30;
  private _isDeterministic: boolean = false;
  private _playbackRate: number = 1.0;

  constructor(fps: number = 30) {
    this.setFps(fps);
  }

  public setFps(fps: number): void {
    if (fps <= 0) throw new Error('FPS must be greater than 0');
    this._fps = fps;
    this._currentFrame = Math.round(this._currentTime * this._fps);
  }

  public get fps(): number {
    return this._fps;
  }

  public get currentTime(): number {
    return this._currentTime;
  }

  public get currentFrame(): number {
    return this._currentFrame;
  }

  public get isDeterministic(): boolean {
    return this._isDeterministic;
  }

  public setDeterministicMode(enabled: boolean): void {
    this._isDeterministic = enabled;
  }

  public get playbackRate(): number {
    return this._playbackRate;
  }

  public setPlaybackRate(rate: number): void {
    if (rate <= 0) throw new Error('Playback rate must be positive');
    this._playbackRate = rate;
  }

  /**
   * Set time to an exact second timestamp, aligning to the nearest frame.
   */
  public setTime(seconds: number): number {
    const clampedSec = Math.max(0, seconds);
    this._currentFrame = Math.round(clampedSec * this._fps);
    this._currentTime = this._currentFrame / this._fps;
    return this._currentTime;
  }

  /**
   * Step to an exact frame index.
   */
  public setFrame(frameNumber: number): number {
    this._currentFrame = Math.max(0, Math.floor(frameNumber));
    this._currentTime = this._currentFrame / this._fps;
    return this._currentTime;
  }

  /**
   * Advance one frame in deterministic mode.
   */
  public nextFrame(): number {
    this._currentFrame += 1;
    this._currentTime = this._currentFrame / this._fps;
    return this._currentTime;
  }

  /**
   * Advance time based on delta wall time and playback rate (for real-time preview).
   */
  public advanceWallTime(deltaSeconds: number): number {
    if (this._isDeterministic) {
      // In deterministic mode, wall clock delta is ignored; only explicit frames advance time.
      return this._currentTime;
    }
    const delta = deltaSeconds * this._playbackRate;
    this._currentTime = Math.max(0, this._currentTime + delta);
    this._currentFrame = Math.round(this._currentTime * this._fps);
    return this._currentTime;
  }

  public reset(): void {
    this._currentTime = 0;
    this._currentFrame = 0;
  }
}

