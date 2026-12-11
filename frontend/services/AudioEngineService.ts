/**
 * AudioEngineService.ts
 * Complete Web Audio API unified mixer for uploaded voiceovers, synchronized
 * SpeechSynthesis fallback, background music, and warm ambient sound synthesis.
 */

import { AudioSettings, Scene, AmbientPreset } from '../../shared/types';

export class AudioEngineService {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private voGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private mixerBus: GainNode | null = null;

  // Background Music
  private musicBuffer: AudioBuffer | null = null;
  private musicSource: AudioBufferSourceNode | null = null;
  private musicFadeGain: GainNode | null = null;

  // Voiceover scene buffers
  private sceneBuffers: Map<string, AudioBuffer> = new Map();
  private activeVoSources: AudioBufferSourceNode[] = [];

  // Ambient Synthesizer Nodes
  private ambientOscillators: OscillatorNode[] = [];
  private ambientGain: GainNode | null = null;
  private ambientFilter: BiquadFilterNode | null = null;
  private lfo: OscillatorNode | null = null;

  // SpeechSynthesis synchronization state
  private lastSpokenSceneId: string | null = null;
  private currentPlaybackRate: number = 1.0;

  private isPlaying: boolean = false;
  private currentPlayheadSec: number = 0;
  private settings: AudioSettings;
  private isMuted: boolean = false;

  constructor(initialSettings: AudioSettings) {
    this.settings = { ...initialSettings };
  }

  private initContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      this.ctx = new AudioCtx();

      // Master speaker mute node -> destination
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.isMuted ? 0 : 1;
      this.masterGain.connect(this.ctx.destination);

      // Mixer bus (applies masterVolume; feeds both speakers and export recorder)
      this.mixerBus = this.ctx.createGain();
      this.mixerBus.gain.value = this.settings.masterVolume;
      this.mixerBus.connect(this.masterGain);

      // Sub-mixes
      this.voGain = this.ctx.createGain();
      this.voGain.gain.value = this.settings.voiceoverVolume;
      this.voGain.connect(this.mixerBus);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.settings.musicVolume;
      this.musicGain.connect(this.mixerBus);

      this.musicFadeGain = this.ctx.createGain();
      this.musicFadeGain.connect(this.musicGain);

      this.ambientGain = this.ctx.createGain();
      this.ambientGain.gain.value = 0.14; // Gentle background bed beneath voiceover
      this.ambientGain.connect(this.musicGain);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    return this.ctx;
  }

  public getContext(): AudioContext {
    return this.initContext();
  }

  public getMasterOutputNode(): AudioNode {
    this.initContext();
    return this.mixerBus!;
  }

  public updateSettings(newSettings: Partial<AudioSettings>): void {
    this.settings = { ...this.settings, ...newSettings };
    if (this.mixerBus && this.ctx) {
      this.mixerBus.gain.setValueAtTime(this.settings.masterVolume, this.ctx.currentTime);
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(this.isMuted ? 0 : 1, this.ctx.currentTime);
    }
    if (this.voGain && this.ctx) {
      this.voGain.gain.setValueAtTime(this.settings.voiceoverVolume, this.ctx.currentTime);
    }
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setValueAtTime(this.settings.musicVolume, this.ctx.currentTime);
    }
  }

  public setMuted(muted: boolean): void {
    this.isMuted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(muted ? 0 : 1, this.ctx.currentTime);
    }
    if (muted && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  public setPlaybackRate(rate: number): void {
    this.currentPlaybackRate = Math.max(0.25, rate || 1.0);
    for (const s of this.activeVoSources) {
      try {
        s.playbackRate.value = this.currentPlaybackRate;
      } catch (e) {}
    }
    if (this.musicSource) {
      try {
        this.musicSource.playbackRate.value = this.currentPlaybackRate;
      } catch (e) {}
    }
  }

  /**
   * Decodes an audio File or ArrayBuffer into an AudioBuffer
   */
  public async loadAudioData(data: ArrayBuffer | Blob): Promise<AudioBuffer> {
    const ctx = this.initContext();
    const arrayBuffer = data instanceof Blob ? await data.arrayBuffer() : data;
    return await ctx.decodeAudioData(arrayBuffer.slice(0));
  }

  /**
   * Decodes a base64 Data URL into an ArrayBuffer
   */
  private dataUrlToArrayBuffer(dataUrl: string): ArrayBuffer {
    const base64 = dataUrl.split(',')[1] || dataUrl;
    const binaryString = atob(base64);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes.buffer;
  }

  /**
   * Restores audio buffers from saved Project data URLs
   */
  public async restoreProjectAudio(scenes: Scene[], musicUrl?: string): Promise<Record<string, number>> {
    const durations: Record<string, number> = {};
    if (musicUrl && musicUrl.startsWith('data:audio/')) {
      try {
        await this.setBackgroundMusic(this.dataUrlToArrayBuffer(musicUrl));
      } catch (e) {}
    }
    for (const sc of scenes) {
      if (sc.audioUrl && sc.audioUrl.startsWith('data:audio/')) {
        try {
          durations[sc.id] = await this.setSceneAudio(sc.id, this.dataUrlToArrayBuffer(sc.audioUrl));
        } catch (e) {}
      }
    }
    return durations;
  }

  public async setBackgroundMusic(data: ArrayBuffer | Blob): Promise<number> {
    this.musicBuffer = await this.loadAudioData(data);
    return this.musicBuffer.duration;
  }

  public async setSceneAudio(sceneId: string, data: ArrayBuffer | Blob): Promise<number> {
    const buffer = await this.loadAudioData(data);
    this.sceneBuffers.set(sceneId, buffer);
    return buffer.duration;
  }

  public hasSceneBuffer(sceneId: string): boolean {
    return this.sceneBuffers.has(sceneId);
  }

  /**
   * Warm, subtle Ambient Synthesizer using filtered sine pads
   */
  private startAmbientSound(preset: AmbientPreset = 'documentary'): void {
    this.stopAmbientSound();
    const ctx = this.initContext();

    this.ambientFilter = ctx.createBiquadFilter();
    this.ambientFilter.type = 'lowpass';
    this.ambientFilter.frequency.value = 340;
    this.ambientFilter.Q.value = 1.2;
    this.ambientFilter.connect(this.ambientGain!);

    const frequencies = preset === 'deep_space'
      ? [55, 82.41, 110]
      : preset === 'cyber_pulse'
      ? [65.41, 98, 130.81]
      : preset === 'subtle_focus'
      ? [110, 164.81, 220]
      : [65.41, 130.81, 196.0]; // documentary warm C2-C3-G3 pad

    this.ambientOscillators = frequencies.map((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime);

      const oscGain = ctx.createGain();
      oscGain.gain.setValueAtTime(0.001, ctx.currentTime);
      oscGain.gain.exponentialRampToValueAtTime(0.18 / (idx + 1), ctx.currentTime + 0.8);
      osc.connect(oscGain);
      oscGain.connect(this.ambientFilter!);

      osc.start();
      return osc;
    });

    if (preset === 'cyber_pulse') {
      this.lfo = ctx.createOscillator();
      this.lfo.frequency.value = 1.5;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 120;
      this.lfo.connect(lfoGain);
      lfoGain.connect(this.ambientFilter.frequency);
      this.lfo.start();
    }
  }

  private stopAmbientSound(): void {
    for (const osc of this.ambientOscillators) {
      try { osc.stop(); osc.disconnect(); } catch (e) {}
    }
    this.ambientOscillators = [];

    if (this.lfo) {
      try { this.lfo.stop(); this.lfo.disconnect(); } catch (e) {}
      this.lfo = null;
    }
  }

  /**
   * Speaks a scene's VO script via browser SpeechSynthesis when no audio file is attached
   */
  private speakSceneVoiceover(scene: Scene, playbackRate: number): void {
    if (this.isMuted) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (!scene.vo || !scene.vo.trim()) return;

    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(scene.vo);
      const effectiveRate = Math.max(0.5, Math.min(3.0, (this.settings.voiceSpeed || 1.0) * (playbackRate || 1.0)));
      const effectiveVol = Math.max(
        0,
        Math.min(1, (this.settings.voiceVolume ?? 1.0) * (this.settings.voiceoverVolume ?? 1.0) * (this.settings.masterVolume ?? 1.0))
      );

      utterance.rate = effectiveRate;
      utterance.pitch = this.settings.voicePitch || 1.0;
      utterance.volume = effectiveVol;

      if (this.settings.selectedVoice) {
        const voices = window.speechSynthesis.getVoices();
        const found = voices.find((v) => v.name === this.settings.selectedVoice);
        if (found) utterance.voice = found;
      }

      window.speechSynthesis.speak(utterance);
    } catch (e) {
      console.warn('[AudioEngineService] SpeechSynthesis error:', e);
    }
  }

  /**
   * Find the scene active at timestamp t
   */
  private findSceneAtTime(timeSec: number, scenes: Scene[]): { scene: Scene; offset: number } | null {
    let accumulated = 0;
    for (const sc of scenes) {
      if (timeSec >= accumulated && timeSec < accumulated + sc.duration) {
        return { scene: sc, offset: timeSec - accumulated };
      }
      accumulated += sc.duration;
    }
    return null;
  }

  /**
   * Called each frame during playback so scene transitions automatically trigger VO
   */
  public onPlaybackTick(timeSec: number, scenes: Scene[], playbackRate: number = 1.0): void {
    if (!this.isPlaying) return;
    this.currentPlaybackRate = playbackRate;
    const match = this.findSceneAtTime(timeSec, scenes);
    if (!match) return;

    const { scene } = match;
    if (scene.id !== this.lastSpokenSceneId) {
      this.lastSpokenSceneId = scene.id;
      if (!this.sceneBuffers.has(scene.id)) {
        this.speakSceneVoiceover(scene, playbackRate);
      }
    }
  }

  /**
   * Synchronized playback across all tracks
   */
  public play(
    startTimeSec: number,
    scenes: Scene[] = [],
    totalDuration: number = 51,
    playbackRate: number = 1.0,
    enableSpeechSynthesis: boolean = true
  ): void {
    const ctx = this.initContext();
    this.stop();

    this.isPlaying = true;
    this.currentPlayheadSec = startTimeSec;
    this.currentPlaybackRate = playbackRate;

    // 1. Background Music
    if (this.musicBuffer && this.musicFadeGain) {
      this.musicSource = ctx.createBufferSource();
      this.musicSource.buffer = this.musicBuffer;
      this.musicSource.loop = this.settings.musicLoop;
      this.musicSource.playbackRate.value = playbackRate;
      this.musicSource.connect(this.musicFadeGain);

      const now = ctx.currentTime;
      const fadeIn = this.settings.musicFadeIn || 1.0;
      this.musicFadeGain.gain.cancelScheduledValues(now);
      this.musicFadeGain.gain.setValueAtTime(0.01, now);
      this.musicFadeGain.gain.exponentialRampToValueAtTime(1.0, now + fadeIn);

      const offset = startTimeSec % this.musicBuffer.duration;
      this.musicSource.start(0, offset);
    }

    // 2. Ambient Synthesizer
    if (this.settings.ambientSynthEnabled) {
      this.startAmbientSound(this.settings.ambientPreset);
    }

    // 3. Scene Voiceovers (uploaded audio buffers)
    let accumulatedTime = 0;
    for (const sc of scenes) {
      const buffer = this.sceneBuffers.get(sc.id);
      if (buffer) {
        const sceneStart = accumulatedTime;
        const sceneEnd = accumulatedTime + sc.duration;

        if (startTimeSec < sceneEnd) {
          const source = ctx.createBufferSource();
          source.buffer = buffer;
          source.playbackRate.value = playbackRate;
          source.connect(this.voGain!);

          if (startTimeSec >= sceneStart) {
            const bufferOffset = startTimeSec - sceneStart;
            source.start(ctx.currentTime, bufferOffset);
          } else {
            const delay = (sceneStart - startTimeSec) / Math.max(0.25, playbackRate);
            source.start(ctx.currentTime + delay, 0);
          }
          this.activeVoSources.push(source);
        }
      }
      accumulatedTime += sc.duration;
    }

    // 4. Fallback SpeechSynthesis for current scene if no audio file is attached
    if (enableSpeechSynthesis) {
      const match = this.findSceneAtTime(startTimeSec, scenes);
      if (match) {
        this.lastSpokenSceneId = match.scene.id;
        if (!this.sceneBuffers.has(match.scene.id)) {
          this.speakSceneVoiceover(match.scene, playbackRate);
        }
      }
    }
  }

  public pause(): void {
    this.stop();
  }

  public stop(): void {
    this.isPlaying = false;
    this.lastSpokenSceneId = null;

    if (this.musicSource) {
      try { this.musicSource.stop(); this.musicSource.disconnect(); } catch (e) {}
      this.musicSource = null;
    }

    for (const s of this.activeVoSources) {
      try { s.stop(); s.disconnect(); } catch (e) {}
    }
    this.activeVoSources = [];

    this.stopAmbientSound();

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch (e) {}
    }
  }

  public seek(seconds: number, scenes: Scene[] = [], totalDuration: number = 51, playbackRate: number = 1.0): void {
    this.currentPlayheadSec = seconds;
    if (this.isPlaying) {
      this.play(seconds, scenes, totalDuration, playbackRate);
    }
  }

  public destroy(): void {
    this.stop();
    if (this.ctx) {
      try { this.ctx.close(); } catch (e) {}
      this.ctx = null;
    }
  }
}
