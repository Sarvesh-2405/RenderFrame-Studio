export type AspectRatio = '9:16' | '16:9' | '1:1';
export type FPS = 30 | 60;
export type Quality = 'standard' | 'high' | 'ultra';

export interface Resolution {
  width: number;
  height: number;
  label: string;
  ratio: AspectRatio;
}

export const RESOLUTIONS: Record<AspectRatio, { width: number; height: number; label: string }> = {
  '9:16': { width: 1080, height: 1920, label: '9:16 Vertical (1080 × 1920)' },
  '16:9': { width: 1920, height: 1080, label: '16:9 Landscape (1920 × 1080)' },
  '1:1': { width: 1080, height: 1080, label: '1:1 Square (1080 × 1080)' },
};

export const QUALITY_PRESETS: Record<Quality, { crf: number; label: string }> = {
  standard: { crf: 23, label: 'Standard — CRF 23' },
  high: { crf: 18, label: 'High — CRF 18' },
  ultra: { crf: 15, label: 'Ultra — CRF 15' },
};

export interface Scene {
  id: string;
  number: number;
  title: string;
  duration: number; // in seconds
  vo: string;
  audioUrl?: string; // audio data URL or blob URL
  audioFileName?: string;
  audioDuration?: number; // exact decoded audio length in seconds
  voiceId?: string;
  color?: string;
}

export type AmbientPreset = 'documentary' | 'deep_space' | 'cyber_pulse' | 'subtle_focus';

export interface AudioSettings {
  voiceoverVolume: number; // 0 to 1
  musicVolume: number;     // 0 to 1
  masterVolume: number;    // 0 to 1
  musicFadeIn: number;     // seconds
  musicFadeOut: number;    // seconds
  musicLoop: boolean;
  musicUrl?: string;
  musicFileName?: string;
  ambientSynthEnabled: boolean;
  ambientPreset: AmbientPreset;
  voiceSpeed: number;      // 0.75 to 1.5
  voicePitch: number;      // 0.8 to 1.2
  voiceVolume: number;     // 0 to 1
  selectedVoice?: string;
  neuralVoiceId?: string;
}

export type CaptionStyle = 'hormozi' | 'minimal' | 'neon';
export type CaptionPosition = 'bottom' | 'center' | 'top';

export interface CaptionSettings {
  enabled: boolean;
  style: CaptionStyle;
  position: CaptionPosition;
  fontSize: number;
  highlightColor: string;
}

export const NEURAL_VOICES = [
  { id: 'en-US-AndrewNeural', shortName: 'Andrew', label: 'Andrew (US Male · Documentary)' },
  { id: 'en-US-AvaNeural', shortName: 'Ava', label: 'Ava (US Female · Expressive)' },
  { id: 'en-US-BrianNeural', shortName: 'Brian', label: 'Brian (US Male · Deep Narrator)' },
  { id: 'en-US-EmmaNeural', shortName: 'Emma', label: 'Emma (US Female · Clear)' },
  { id: 'en-GB-RyanNeural', shortName: 'Ryan', label: 'Ryan (UK Male · Tech)' },
  { id: 'en-GB-SoniaNeural', shortName: 'Sonia', label: 'Sonia (UK Female · Crisp)' },
  { id: 'en-IN-PrabhatNeural', shortName: 'Prabhat', label: 'Prabhat (IN Male · Clear)' },
  { id: 'en-IN-NeerjaNeural', shortName: 'Neerja', label: 'Neerja (IN Female · Warm)' },
  { id: 'en-AU-WilliamNeural', shortName: 'William', label: 'William (AU Male · Casual)' }
] as const;

export function getVoiceDisplayName(voiceId?: string): string {
  if (!voiceId) return 'Default';
  const match = NEURAL_VOICES.find((v) => v.id === voiceId);
  if (match) return match.shortName;
  return voiceId;
}

export interface Project {
  id: string;
  name: string;
  aspectRatio: AspectRatio;
  fps: FPS;
  quality: Quality;
  htmlCode: string;
  scenes: Scene[];
  audioSettings: AudioSettings;
  captionSettings?: CaptionSettings;
  createdAt: number;
  updatedAt: number;
}

export type RenderJobStatus =
  | 'queued'
  | 'preparing'
  | 'launching_browser'
  | 'loading_assets'
  | 'capturing_frames'
  | 'mixing_audio'
  | 'encoding_video'
  | 'finalizing'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface RenderProgress {
  jobId: string;
  progress: number; // 0 - 100
  phase: string;
  status: RenderJobStatus;
  totalFrames?: number;
  capturedFrames?: number;
  encodedFrames?: number;
  fps?: number;
  estimatedRemainingSec?: number;
  error?: string;
  downloadUrl?: string;
  fileSizeBytes?: number;
  renderDurationMs?: number;
  outputResolution?: string;
}

export interface RenderRequest {
  htmlCode: string;
  width: number;
  height: number;
  fps: number;
  quality?: Quality;
  crf?: number;
  audioTrackBase64?: string | null;
  audioSettings?: AudioSettings;
  captionSettings?: CaptionSettings;
  scenes?: Scene[];
}

export interface StudioBridgeAPI {
  seekTo: (timeInSeconds: number) => Promise<void> | void;
  getDuration: () => number;
  getScenes: () => Array<{ duration: number; label: string; vo?: string }>;
  setScenes?: (scenes: Array<{ id?: string; number?: number; title?: string; duration: number; vo?: string }>) => void;
  setDuration?: (duration: number) => void;
  setDeterministicMode: (enabled: boolean) => void;
  renderFrame: (timeInSeconds: number) => Promise<void>;
  waitForFrame: () => Promise<void>;
  isDeterministic?: () => boolean;
  getCompatibilityReport?: () => {
    isDeterministic: boolean;
    hasRAF: boolean;
    hasUncontrolledTimers: boolean;
    hasCSSAnimations: boolean;
    canvasCount: number;
    warnings: string[];
  };
}

declare global {
  interface Window {
    STUDIO_BRIDGE?: StudioBridgeAPI;
  }
}

