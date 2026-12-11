import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { getFfmpegPath } from '../utils/ffmpegConfig';
import { AudioSettings, Scene } from '../../shared/types';

export class AudioService {
  private ffmpegPath: string;

  constructor() {
    this.ffmpegPath = getFfmpegPath();
  }

  /**
   * Prepares the final mixed audio file for video multiplexing.
   * Supports:
   * 1. Direct base64 audio buffer from client Web Audio mixer.
   * 2. Per-scene voiceover audio clips combined with background music / ambient track.
   * 3. Ambient documentary drone synthesis using FFmpeg filters.
   */
  public async prepareAudioTrack(options: {
    jobDir: string;
    totalDuration: number;
    audioTrackBase64?: string | null;
    audioSettings?: AudioSettings;
    scenes?: Scene[];
  }): Promise<string | null> {
    const { jobDir, totalDuration, audioTrackBase64, audioSettings, scenes } = options;
    const finalAudioPath = path.join(jobDir, 'mixed_audio.wav');

    // Case 1: Client provided a mixed audio track (WAV / WebM / AAC encoded in base64)
    if (audioTrackBase64 && typeof audioTrackBase64 === 'string' && audioTrackBase64.length > 50) {
      try {
        const cleanBase64 = audioTrackBase64.replace(/^data:audio\/\w+;base64,/, '');
        const buffer = Buffer.from(cleanBase64, 'base64');
        const rawAudioPath = path.join(jobDir, 'client_audio_raw.bin');
        fs.writeFileSync(rawAudioPath, buffer);

        // Convert client audio to clean 48kHz stereo WAV matching exact duration
        await this.convertAudio(rawAudioPath, finalAudioPath, totalDuration);
        if (fs.existsSync(finalAudioPath)) {
          return finalAudioPath;
        }
      } catch (err) {
        console.error('[AudioService] Failed to process client audio track:', err);
      }
    }

    // Case 2: Per-scene audio files provided
    const scenesWithAudio = (scenes || []).filter(s => s.audioUrl && s.audioUrl.startsWith('data:audio/'));
    const hasMusic = audioSettings?.musicUrl && audioSettings.musicUrl.startsWith('data:audio/');
    const useAmbient = audioSettings?.ambientSynthEnabled ?? true;

    if (scenesWithAudio.length > 0 || hasMusic || useAmbient) {
      try {
        return await this.synthesizeOrMixProjectAudio({
          jobDir,
          totalDuration,
          audioSettings,
          scenes: scenes || [],
          hasMusic: !!hasMusic,
          useAmbient
        });
      } catch (err) {
        console.warn('[AudioService] Mix fallback error:', err);
      }
    }

    return null;
  }

  /**
   * Normalizes audio file to standard 48kHz stereo WAV with exact duration trimming
   */
  private convertAudio(inputPath: string, outputPath: string, duration: number): Promise<void> {
    return new Promise((resolve, reject) => {
      const args = [
        '-y',
        '-i', inputPath,
        '-t', String(duration),
        '-ar', '48000',
        '-ac', '2',
        outputPath
      ];

      const proc = spawn(this.ffmpegPath, args, { windowsHide: true });
      proc.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`Audio conversion failed with code ${code}`));
      });
      proc.on('error', reject);
    });
  }

  /**
   * Generates a documentary-grade ambient soundscape using mathematical oscillator equations in FFmpeg.
   */
  public generateAmbientAudio(outputPath: string, duration: number, preset: string = 'documentary'): Promise<void> {
    return new Promise((resolve, reject) => {
      // Documentary preset: Deep warm synth drone at 55Hz (A1) and 110Hz (A2) + slight shimmer
      let expr = '0.08*sin(2*PI*55*t)+0.04*sin(2*PI*110*t)+0.02*sin(2*PI*220*t)+0.015*sin(2*PI*330*t)';

      if (preset === 'deep_space') {
        expr = '0.09*sin(2*PI*40*t)+0.05*sin(2*PI*80*t)+0.02*sin(2*PI*160*t)';
      } else if (preset === 'cyber_pulse') {
        expr = '0.07*sin(2*PI*65*t)+0.05*sin(2*PI*130*t)*(0.5+0.5*sin(2*PI*2*t))';
      }

      const args = [
        '-y',
        '-f', 'lavfi',
        '-i', `aevalsrc=${expr}:s=48000:d=${duration}`,
        '-af', `afade=t=in:ss=0:d=1.5,afade=t=out:st=${Math.max(0, duration - 2)}:d=2`,
        '-ac', '2',
        outputPath
      ];

      const proc = spawn(this.ffmpegPath, args, { windowsHide: true });
      proc.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`Ambient synthesis failed with code ${code}`));
      });
      proc.on('error', reject);
    });
  }

  private async synthesizeOrMixProjectAudio(options: {
    jobDir: string;
    totalDuration: number;
    audioSettings?: AudioSettings;
    scenes: Scene[];
    hasMusic: boolean;
    useAmbient: boolean;
  }): Promise<string> {
    const { jobDir, totalDuration, audioSettings, scenes, hasMusic, useAmbient } = options;
    const finalAudioPath = path.join(jobDir, 'mixed_audio.wav');

    // Generate or prepare background music bed (either custom uploaded BGM or ambient synth)
    const bgmPath = path.join(jobDir, 'bgm_base.wav');
    let hasBgmFile = false;

    if (hasMusic && audioSettings?.musicUrl) {
      try {
        const bgmRawPath = path.join(jobDir, 'bgm_raw.mp3');
        const cleanBgm = audioSettings.musicUrl.replace(/^data:audio\/[^;]+;base64,/, '');
        fs.writeFileSync(bgmRawPath, Buffer.from(cleanBgm, 'base64'));
        const fadeIn = audioSettings.musicFadeIn ?? 1.0;
        const fadeOut = audioSettings.musicFadeOut ?? 2.0;
        const loopArgs = audioSettings.musicLoop ? ['-stream_loop', '-1'] : [];
        await new Promise<void>((resolve, reject) => {
          const proc = spawn(
            this.ffmpegPath,
            [
              '-y',
              ...loopArgs,
              '-i', bgmRawPath,
              '-t', String(totalDuration),
              '-af', `afade=t=in:ss=0:d=${fadeIn},afade=t=out:st=${Math.max(0, totalDuration - fadeOut)}:d=${fadeOut}`,
              '-ar', '48000',
              '-ac', '2',
              bgmPath
            ],
            { windowsHide: true }
          );
          proc.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`BGM prepare failed ${code}`))));
          proc.on('error', reject);
        });
        hasBgmFile = fs.existsSync(bgmPath);
      } catch (err) {
        console.warn('[AudioService] Failed to prepare custom BGM, falling back to ambient:', err);
      }
    }

    if (!hasBgmFile && useAmbient) {
      await this.generateAmbientAudio(
        bgmPath,
        totalDuration,
        audioSettings?.ambientPreset || 'documentary'
      );
      hasBgmFile = fs.existsSync(bgmPath);
    }

    // If neither BGM nor ambient, generate silent stereo bed so adelay mixing stays consistent
    if (!hasBgmFile) {
      await new Promise<void>((resolve, reject) => {
        const proc = spawn(
          this.ffmpegPath,
          ['-y', '-f', 'lavfi', '-i', `anullsrc=r=48000:cl=stereo:d=${totalDuration}`, bgmPath],
          { windowsHide: true }
        );
        proc.on('close', (code) => (code === 0 ? resolve() : reject()));
        proc.on('error', reject);
      });
    }

    const scenesWithAudio = scenes.filter((s) => s.audioUrl && s.audioUrl.startsWith('data:audio/'));
    if (scenesWithAudio.length === 0) {
      return bgmPath;
    }

    // Save individual scene audio clips with proper extensions and mix at exact scene timestamps
    const inputArgs: string[] = ['-y', '-i', bgmPath];
    const bgmVol = hasBgmFile ? (audioSettings?.musicVolume ?? 0.3) : 0;
    let filterGraph = `[0:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,volume=${bgmVol}[a0];`;
    let mixInputs = '[a0]';
    let inputIndex = 1;

    let accumulatedTime = 0;
    for (const sc of scenes) {
      if (sc.audioUrl && sc.audioUrl.startsWith('data:audio/')) {
        const isWav = sc.audioUrl.startsWith('data:audio/wav') || sc.audioUrl.startsWith('data:audio/x-wav');
        const ext = isWav ? 'wav' : 'mp3';
        const scAudioFile = path.join(jobDir, `vo_scene_${sc.number}_${inputIndex}.${ext}`);
        const base64Data = sc.audioUrl.replace(/^data:audio\/[^;]+;base64,/, '');
        fs.writeFileSync(scAudioFile, Buffer.from(base64Data, 'base64'));

        inputArgs.push('-i', scAudioFile);
        const delayMs = Math.max(0, Math.round(accumulatedTime * 1000));
        const vol = (audioSettings?.voiceoverVolume ?? 1.0) * (audioSettings?.voiceVolume ?? 1.0);
        // Normalize mono/stereo to 48kHz stereo before adelay so amix never fails or drops channels
        filterGraph += `[${inputIndex}:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,volume=${vol},adelay=${delayMs}|${delayMs}[a${inputIndex}];`;
        mixInputs += `[a${inputIndex}]`;
        inputIndex++;
      }
      accumulatedTime += Number(sc.duration) || 0;
    }

    const masterVol = audioSettings?.masterVolume ?? 1.0;
    // Compensate for FFmpeg amix 1/N attenuation so voiceovers remain full volume
    filterGraph += `${mixInputs}amix=inputs=${inputIndex}:duration=longest:dropout_transition=0,volume=${(inputIndex * masterVol).toFixed(2)}[outa]`;

    return new Promise((resolve) => {
      const fullArgs = [
        ...inputArgs,
        '-filter_complex', filterGraph,
        '-map', '[outa]',
        '-t', String(totalDuration),
        '-ar', '48000',
        '-ac', '2',
        finalAudioPath
      ];

      const proc = spawn(this.ffmpegPath, fullArgs, { windowsHide: true });
      let stderr = '';
      proc.stderr.on('data', (d) => { stderr += d.toString(); });
      proc.on('close', (code) => {
        if (code === 0 && fs.existsSync(finalAudioPath)) {
          resolve(finalAudioPath);
        } else {
          console.error('[AudioService] Voiceover mix failed (code ' + code + '):', stderr.slice(-800));
          resolve(bgmPath);
        }
      });
      proc.on('error', (err) => {
        console.error('[AudioService] Spawn error:', err);
        resolve(bgmPath);
      });
    });
  }
}

