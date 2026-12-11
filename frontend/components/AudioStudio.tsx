'use client';

import React, { useState, useRef, useEffect } from 'react';
import {
  Mic,
  Music,
  Sliders,
  Volume2,
  VolumeX,
  Sparkles,
  Upload,
  Play,
  Pause,
  Radio,
  FileAudio,
  Check,
  AlertCircle,
  Subtitles,
  Wand2
} from 'lucide-react';
import { AudioSettings, Scene, AmbientPreset, CaptionSettings, CaptionStyle, CaptionPosition, NEURAL_VOICES, getVoiceDisplayName } from '../../shared/types';

interface AudioStudioProps {
  settings: AudioSettings;
  onUpdateSettings: (updates: Partial<AudioSettings>) => void;
  captionSettings?: CaptionSettings;
  onUpdateCaptionSettings?: (updates: Partial<CaptionSettings>) => void;
  scenes: Scene[];
  onUploadBgm: (file: File) => void;
  onSynthesizeVoiceover: (sceneId: string, text: string, voiceId?: string) => Promise<void>;
  onGenerateAllVoices?: (voiceId: string, forceReplaceAll?: boolean) => Promise<void>;
  isMuted: boolean;
  onToggleMute: () => void;
}

export const AudioStudio: React.FC<AudioStudioProps> = ({
  settings,
  onUpdateSettings,
  captionSettings,
  onUpdateCaptionSettings,
  scenes,
  onUploadBgm,
  onSynthesizeVoiceover,
  onGenerateAllVoices,
  isMuted,
  onToggleMute
}) => {
  const bgmInputRef = useRef<HTMLInputElement>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const [isGeneratingVo, setIsGeneratingVo] = useState<string | null>(null);
  const [isGeneratingAll, setIsGeneratingAll] = useState<boolean>(false);
  const neuralVoice = settings.neuralVoiceId || NEURAL_VOICES[0].id;
  const [ttsFeedback, setTtsFeedback] = useState<string | null>(null);
  const [waveformBars, setWaveformBars] = useState<number[]>([]);
  const [availableVoices, setAvailableVoices] = useState<string[]>([]);

  useEffect(() => {
    const loadVoices = () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        const list = window.speechSynthesis.getVoices().map((v) => v.name);
        if (list.length > 0) setAvailableVoices(list);
      }
    };
    loadVoices();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }
  }, []);

  // Simulated visual waveform for audio studio interface
  useEffect(() => {
    const bars = Array.from({ length: 48 }, (_, i) => {
      const height = Math.sin(i * 0.3) * 0.4 + Math.cos(i * 0.15) * 0.3 + 0.4;
      return Math.max(0.1, Math.min(1.0, height));
    });
    setWaveformBars(bars);
  }, []);

  const handlePreviewSceneVoice = (scene: Scene) => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
    }

    // Play the actual generated/uploaded MP3/WAV clip if available so user hears the exact person voice
    if (scene.audioUrl) {
      try {
        const audio = new Audio(scene.audioUrl);
        audio.volume = Math.max(0, Math.min(1, (settings.voiceoverVolume ?? 1) * (settings.masterVolume ?? 1)));
        previewAudioRef.current = audio;
        const person = scene.voiceId ? getVoiceDisplayName(scene.voiceId) : 'Custom Audio';
        setTtsFeedback(`Playing Scene ${scene.number} (${person})...`);
        audio.onended = () => setTtsFeedback(null);
        audio.onerror = () => setTtsFeedback('Audio playback failed.');
        audio.play();
        return;
      } catch (e) {}
    }

    if (!scene.vo) {
      setTtsFeedback('Please write a voiceover script in the Scene Inspector first.');
      return;
    }

    if ('speechSynthesis' in window) {
      setTtsFeedback(`Speaking Scene ${scene.number} preview...`);
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(scene.vo);
      utterance.rate = settings.voiceSpeed || 1.0;
      utterance.pitch = settings.voicePitch || 1.0;
      utterance.volume = settings.voiceVolume || 1.0;
      if (settings.selectedVoice) {
        const found = window.speechSynthesis.getVoices().find((v) => v.name === settings.selectedVoice);
        if (found) utterance.voice = found;
      }
      utterance.onend = () => setTtsFeedback(null);
      utterance.onerror = () => setTtsFeedback('Speech synthesis error');
      window.speechSynthesis.speak(utterance);
    } else {
      setTtsFeedback('Browser speech synthesis is not supported on this device.');
    }
  };

  const handleAiTtsClick = async (scene: Scene, targetVoice?: string) => {
    if (!scene.vo) {
      setTtsFeedback('Please enter a voiceover script for this scene first.');
      return;
    }
    const chosenVoice = targetVoice || scene.voiceId || neuralVoice;
    setIsGeneratingVo(scene.id);
    setTtsFeedback(`Generating ${getVoiceDisplayName(chosenVoice)}'s voice for Scene ${scene.number}...`);
    try {
      await onSynthesizeVoiceover(scene.id, scene.vo, chosenVoice);
      setTtsFeedback(`Applied ${getVoiceDisplayName(chosenVoice)}'s voice to Scene ${scene.number}!`);
    } catch (err: any) {
      setTtsFeedback(err?.message || 'Voice generation failed.');
    } finally {
      setIsGeneratingVo(null);
    }
  };

  const handleGenerateAllClick = async () => {
    if (!onGenerateAllVoices) return;
    setIsGeneratingAll(true);
    const personName = getVoiceDisplayName(neuralVoice);
    setTtsFeedback(`Replacing all scenes with ${personName}'s voice and auto-fitting video lengths...`);
    try {
      await onGenerateAllVoices(neuralVoice, true);
      setTtsFeedback(`All scenes updated to ${personName}'s voice!`);
    } catch (err: any) {
      setTtsFeedback(err?.message || 'Bulk voice generation encountered an error.');
    } finally {
      setIsGeneratingAll(false);
    }
  };

  return (
    <div className="h-full flex flex-col bg-studio-panel text-studio-text overflow-y-auto p-5 custom-scrollbar space-y-6">
      {/* Title & Unified Mixer Section */}
      <div className="bg-studio-panelSecondary/60 border border-studio-border rounded-2xl p-5 shadow-lg">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center space-x-2.5">
            <div className="p-2 bg-studio-primary/10 border border-studio-primary/30 rounded-xl text-studio-primary">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white tracking-tight">Studio Audio Mixer</h2>
              <p className="text-xs text-studio-textSecondary">Web Audio API unified master & stem faders</p>
            </div>
          </div>

          <button
            onClick={onToggleMute}
            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
              isMuted
                ? 'bg-red-500/20 text-red-400 border-red-500/40'
                : 'bg-studio-bg text-studio-text hover:text-white border-studio-border'
            }`}
          >
            {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            <span>{isMuted ? 'Muted' : 'Mute Master'}</span>
          </button>
        </div>

        {/* 3 Channels: Master, Voiceover, Music */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
          {/* Master Volume */}
          <div className="bg-studio-bg border border-studio-border rounded-xl p-3.5 flex flex-col justify-between">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="font-bold text-white">Master Output</span>
              <span className="font-mono text-studio-primary">{Math.round(settings.masterVolume * 100)}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={settings.masterVolume}
              onChange={(e) => onUpdateSettings({ masterVolume: parseFloat(e.target.value) })}
              className="w-full accent-studio-primary cursor-pointer"
            />
          </div>

          {/* Voiceover Volume */}
          <div className="bg-studio-bg border border-studio-border rounded-xl p-3.5 flex flex-col justify-between">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="font-bold text-white">Voiceover Stem</span>
              <span className="font-mono text-studio-accent">{Math.round(settings.voiceoverVolume * 100)}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={settings.voiceoverVolume}
              onChange={(e) => onUpdateSettings({ voiceoverVolume: parseFloat(e.target.value) })}
              className="w-full accent-studio-accent cursor-pointer"
            />
          </div>

          {/* Music Volume */}
          <div className="bg-studio-bg border border-studio-border rounded-xl p-3.5 flex flex-col justify-between">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="font-bold text-white">Background Music</span>
              <span className="font-mono text-studio-success">{Math.round(settings.musicVolume * 100)}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={settings.musicVolume}
              onChange={(e) => onUpdateSettings({ musicVolume: parseFloat(e.target.value) })}
              className="w-full accent-studio-success cursor-pointer"
            />
          </div>
        </div>

        {/* Live Audio Waveform Visualization Bar */}
        <div className="mt-4 pt-3 border-t border-studio-border/60">
          <div className="flex items-end justify-between h-10 px-1 gap-1">
            {waveformBars.map((height, i) => (
              <div
                key={i}
                className="flex-1 bg-gradient-to-t from-studio-primary/40 to-studio-primary rounded-t-sm transition-all duration-300"
                style={{
                  height: `${height * (settings.masterVolume > 0 ? 100 : 5)}%`,
                  opacity: 0.3 + height * 0.7
                }}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Voiceover & AI Speech Section */}
      <div className="bg-studio-panelSecondary/60 border border-studio-border rounded-2xl p-5 shadow-lg space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <div className="p-2 bg-studio-accent/10 border border-studio-accent/30 rounded-xl text-studio-accent">
              <Mic className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white tracking-tight">Voiceover Studio & AI Synthesis</h2>
              <p className="text-xs text-studio-textSecondary">Configure speech synthesis and per-scene voice audio</p>
            </div>
          </div>
        </div>

        {ttsFeedback && (
          <div className="p-2.5 bg-studio-primary/10 border border-studio-primary/30 rounded-lg text-xs text-blue-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-studio-primary flex-shrink-0" />
            <span>{ttsFeedback}</span>
          </div>
        )}

        {/* Voice Parameters */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <div className="bg-studio-bg border border-studio-border rounded-xl p-3">
            <div className="flex justify-between text-xs mb-1.5">
              <span className="text-studio-textSecondary">Speed Rate</span>
              <span className="font-mono text-white">{settings.voiceSpeed}x</span>
            </div>
            <input
              type="range"
              min="0.7"
              max="1.5"
              step="0.05"
              value={settings.voiceSpeed}
              onChange={(e) => onUpdateSettings({ voiceSpeed: parseFloat(e.target.value) })}
              className="w-full accent-studio-accent cursor-pointer"
            />
          </div>

          <div className="bg-studio-bg border border-studio-border rounded-xl p-3">
            <div className="flex justify-between text-xs mb-1.5">
              <span className="text-studio-textSecondary">Voice Pitch</span>
              <span className="font-mono text-white">{settings.voicePitch}</span>
            </div>
            <input
              type="range"
              min="0.8"
              max="1.2"
              step="0.02"
              value={settings.voicePitch}
              onChange={(e) => onUpdateSettings({ voicePitch: parseFloat(e.target.value) })}
              className="w-full accent-studio-accent cursor-pointer"
            />
          </div>

          <div className="bg-studio-bg border border-studio-border rounded-xl p-3">
            <div className="flex justify-between text-xs mb-1.5">
              <span className="text-studio-textSecondary">Voice Volume</span>
              <span className="font-mono text-white">{Math.round(settings.voiceVolume * 100)}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={settings.voiceVolume}
              onChange={(e) => onUpdateSettings({ voiceVolume: parseFloat(e.target.value) })}
              className="w-full accent-studio-accent cursor-pointer"
            />
          </div>
        </div>

        {/* AI Neural Voice Selector & Bulk Replace */}
        <div className="bg-studio-bg border border-studio-border rounded-xl p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-semibold text-white">Neural AI Voice (Apply to All or Replace)</span>
            {onGenerateAllVoices && (
              <button
                onClick={handleGenerateAllClick}
                disabled={isGeneratingAll}
                className="flex items-center space-x-1.5 px-3 py-1.5 bg-gradient-to-r from-studio-accent to-orange-500 hover:from-orange-500 hover:to-orange-600 text-white rounded-lg text-[11px] font-bold shadow-sm transition-all disabled:opacity-50"
              >
                <Wand2 className="w-3.5 h-3.5" />
                <span>
                  {isGeneratingAll
                    ? `Applying ${getVoiceDisplayName(neuralVoice)}...`
                    : `Apply ${getVoiceDisplayName(neuralVoice)} to All Scenes`}
                </span>
              </button>
            )}
          </div>

          <select
            value={neuralVoice}
            onChange={(e) => onUpdateSettings({ neuralVoiceId: e.target.value })}
            className="w-full bg-studio-panelSecondary border border-studio-border text-xs text-white rounded-lg px-2.5 py-1.5 outline-none cursor-pointer"
          >
            {NEURAL_VOICES.map((v) => (
              <option key={v.id} value={v.id} className="bg-studio-panel text-white">
                {v.label}
              </option>
            ))}
          </select>
        </div>

        {/* Browser Preview Voice Selector */}
        {availableVoices.length > 0 && (
          <div className="bg-studio-bg border border-studio-border rounded-xl p-3 flex items-center justify-between gap-3">
            <span className="text-xs text-studio-textSecondary whitespace-nowrap">Preview Browser Voice</span>
            <select
              value={settings.selectedVoice || ''}
              onChange={(e) => onUpdateSettings({ selectedVoice: e.target.value })}
              className="flex-1 bg-studio-panelSecondary border border-studio-border text-xs text-white rounded-lg px-2.5 py-1.5 outline-none cursor-pointer truncate"
            >
              <option value="" className="bg-studio-panel text-white">Default System Voice</option>
              {availableVoices.map((name) => (
                <option key={name} value={name} className="bg-studio-panel text-white">
                  {name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Per-scene voice script, applied person badge & per-scene person replacement */}
        <div className="space-y-2 pt-2">
          <span className="text-xs font-semibold text-studio-textSecondary">Per-Scene Voiceover & Person Assignment:</span>
          <div className="max-h-64 overflow-y-auto space-y-2 pr-1 custom-scrollbar">
            {scenes.map((scene) => {
              const appliedPerson = scene.voiceId ? getVoiceDisplayName(scene.voiceId) : null;
              const isCustomUpload = scene.audioUrl && !scene.voiceId && scene.audioFileName;
              const isSceneReady = !!scene.audioUrl;

              return (
                <div key={scene.id} className="bg-studio-bg border border-studio-border rounded-lg p-2.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center space-x-2 truncate min-w-0">
                      <span className="px-1.5 py-0.5 rounded bg-studio-panelSecondary text-studio-primary font-mono font-bold text-[11px] flex-shrink-0">
                        S{scene.number}
                      </span>
                      <span className="text-studio-text truncate">{scene.vo || '(No script entered)'}</span>
                    </div>

                    {isSceneReady ? (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-semibold text-[10px] whitespace-nowrap flex-shrink-0">
                        {appliedPerson ? `Voice: ${appliedPerson}` : isCustomUpload ? 'Custom Audio' : 'Voice Ready'}
                        {scene.audioDuration ? ` · ${scene.audioDuration.toFixed(1)}s` : ''}
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 font-medium text-[10px] whitespace-nowrap flex-shrink-0">
                        Not generated
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    {/* Per-scene person picker */}
                    <select
                      value={scene.voiceId || neuralVoice}
                      disabled={isGeneratingVo === scene.id || isGeneratingAll}
                      onChange={(e) => handleAiTtsClick(scene, e.target.value)}
                      title="Pick or replace the speaker for this scene"
                      className="flex-1 bg-studio-panelSecondary border border-studio-border text-[11px] text-white rounded px-2 py-1 outline-none cursor-pointer truncate"
                    >
                      {NEURAL_VOICES.map((v) => (
                        <option key={v.id} value={v.id} className="bg-studio-panel text-white">
                          {v.label}
                        </option>
                      ))}
                    </select>

                    <div className="flex items-center space-x-1.5 flex-shrink-0">
                      <button
                        onClick={() => handlePreviewSceneVoice(scene)}
                        className="flex items-center space-x-1 px-2 py-1 bg-studio-panelSecondary hover:bg-studio-panelHover text-studio-text hover:text-white rounded border border-studio-border transition-colors text-[11px]"
                      >
                        <Play className="w-3 h-3 text-studio-primary" />
                        <span>Speak</span>
                      </button>
                      <button
                        onClick={() => handleAiTtsClick(scene, scene.voiceId || neuralVoice)}
                        disabled={isGeneratingVo === scene.id || isGeneratingAll}
                        className="flex items-center space-x-1 px-2 py-1 bg-studio-accent/15 hover:bg-studio-accent/25 text-studio-accent rounded border border-studio-accent/30 transition-colors text-[11px] disabled:opacity-50"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>{isGeneratingVo === scene.id ? 'Replacing...' : scene.audioUrl ? 'Replace' : 'Generate'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Background Music & Ambient Synthesizer Section */}
      <div className="bg-studio-panelSecondary/60 border border-studio-border rounded-2xl p-5 shadow-lg space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <div className="p-2 bg-studio-success/10 border border-studio-success/30 rounded-xl text-studio-success">
              <Music className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white tracking-tight">Background Music & Synthesizer</h2>
              <p className="text-xs text-studio-textSecondary">Mathematical ambient generator and custom audio tracks</p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <input
              type="file"
              ref={bgmInputRef}
              accept="audio/*"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onUploadBgm(file);
              }}
              className="hidden"
            />
            <button
              onClick={() => bgmInputRef.current?.click()}
              className="flex items-center space-x-1.5 px-3 py-1.5 bg-studio-bg hover:bg-studio-panelSecondary text-studio-text hover:text-white border border-studio-border rounded-lg text-xs font-semibold transition-colors"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{settings.musicFileName ? 'Replace BGM' : 'Upload BGM (MP3/WAV)'}</span>
            </button>
          </div>
        </div>

        {/* Ambient Sound Synthesizer Controls */}
        <div className="bg-studio-bg border border-studio-border rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <label className="flex items-center space-x-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.ambientSynthEnabled}
                onChange={(e) => onUpdateSettings({ ambientSynthEnabled: e.target.checked })}
                className="w-4 h-4 accent-studio-success rounded cursor-pointer"
              />
              <span className="text-xs font-bold text-white flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 text-studio-success" />
                Enable Built-in Documentary Ambient Synthesizer
              </span>
            </label>
            <span className="text-[11px] text-studio-success bg-studio-success/10 px-2 py-0.5 rounded border border-studio-success/20">
              Zero-Copyright Web Audio DSP
            </span>
          </div>

          {settings.ambientSynthEnabled && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
              {(['documentary', 'deep_space', 'cyber_pulse', 'subtle_focus'] as AmbientPreset[]).map((preset) => (
                <button
                  key={preset}
                  onClick={() => onUpdateSettings({ ambientPreset: preset })}
                  className={`p-2 rounded-lg text-xs font-medium border text-center transition-all capitalize ${
                    settings.ambientPreset === preset
                      ? 'bg-studio-success/20 border-studio-success text-white shadow-sm'
                      : 'bg-studio-panelSecondary border-studio-border text-studio-textSecondary hover:text-white'
                  }`}
                >
                  {preset.replace('_', ' ')}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Fade In, Fade Out & Loop Settings */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="bg-studio-bg border border-studio-border rounded-xl p-3">
            <div className="flex justify-between text-xs mb-1.5">
              <span className="text-studio-textSecondary">Fade-in Duration</span>
              <span className="font-mono text-white">{settings.musicFadeIn}s</span>
            </div>
            <input
              type="range"
              min="0"
              max="5"
              step="0.5"
              value={settings.musicFadeIn}
              onChange={(e) => onUpdateSettings({ musicFadeIn: parseFloat(e.target.value) })}
              className="w-full accent-studio-success cursor-pointer"
            />
          </div>

          <div className="bg-studio-bg border border-studio-border rounded-xl p-3">
            <div className="flex justify-between text-xs mb-1.5">
              <span className="text-studio-textSecondary">Fade-out Duration</span>
              <span className="font-mono text-white">{settings.musicFadeOut}s</span>
            </div>
            <input
              type="range"
              min="0"
              max="5"
              step="0.5"
              value={settings.musicFadeOut}
              onChange={(e) => onUpdateSettings({ musicFadeOut: parseFloat(e.target.value) })}
              className="w-full accent-studio-success cursor-pointer"
            />
          </div>

          <div className="bg-studio-bg border border-studio-border rounded-xl p-3 flex items-center justify-between">
            <span className="text-xs text-studio-textSecondary">Loop Audio</span>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={settings.musicLoop}
                onChange={(e) => onUpdateSettings({ musicLoop: e.target.checked })}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-studio-panelSecondary peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-studio-success"></div>
            </label>
          </div>
        </div>
      </div>

      {/* Auto-Burned Reels Captions (Hormozi Style) */}
      {captionSettings && onUpdateCaptionSettings && (
        <div className="bg-studio-panelSecondary/60 border border-studio-border rounded-2xl p-5 shadow-lg space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2.5">
              <div className="p-2 bg-purple-500/15 border border-purple-500/30 rounded-xl text-purple-400">
                <Subtitles className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-white tracking-tight">Auto-Burned Reels Captions</h2>
                <p className="text-xs text-studio-textSecondary">Word-by-word highlighted subtitles rendered into MP4 & preview</p>
              </div>
            </div>

            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={captionSettings.enabled}
                onChange={(e) => onUpdateCaptionSettings({ enabled: e.target.checked })}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-studio-bg border border-studio-border peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-purple-500"></div>
            </label>
          </div>

          {captionSettings.enabled && (
            <div className="space-y-3 pt-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Style */}
                <div className="bg-studio-bg border border-studio-border rounded-xl p-3 space-y-2">
                  <span className="text-xs text-studio-textSecondary block">Caption Style</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['hormozi', 'minimal', 'neon'] as CaptionStyle[]).map((st) => (
                      <button
                        key={st}
                        onClick={() => onUpdateCaptionSettings({ style: st })}
                        className={`py-1.5 rounded-lg text-[11px] font-semibold capitalize border transition-all ${
                          captionSettings.style === st
                            ? 'bg-purple-500/20 border-purple-400 text-white'
                            : 'bg-studio-panelSecondary border-studio-border text-studio-textSecondary hover:text-white'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Position */}
                <div className="bg-studio-bg border border-studio-border rounded-xl p-3 space-y-2">
                  <span className="text-xs text-studio-textSecondary block">Screen Position</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['bottom', 'center', 'top'] as CaptionPosition[]).map((pos) => (
                      <button
                        key={pos}
                        onClick={() => onUpdateCaptionSettings({ position: pos })}
                        className={`py-1.5 rounded-lg text-[11px] font-semibold capitalize border transition-all ${
                          captionSettings.position === pos
                            ? 'bg-purple-500/20 border-purple-400 text-white'
                            : 'bg-studio-panelSecondary border-studio-border text-studio-textSecondary hover:text-white'
                        }`}
                      >
                        {pos}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Highlight Color & Font Size */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-studio-bg border border-studio-border rounded-xl p-3 flex items-center justify-between">
                  <span className="text-xs text-studio-textSecondary">Highlight Color</span>
                  <div className="flex items-center space-x-1.5">
                    {['#FF8A1F', '#FACC15', '#22C55E', '#2F8CFF', '#EC4899'].map((col) => (
                      <button
                        key={col}
                        onClick={() => onUpdateCaptionSettings({ highlightColor: col })}
                        className={`w-5 h-5 rounded-full border-2 transition-transform ${
                          captionSettings.highlightColor === col ? 'border-white scale-110' : 'border-transparent'
                        }`}
                        style={{ backgroundColor: col }}
                      />
                    ))}
                  </div>
                </div>

                <div className="bg-studio-bg border border-studio-border rounded-xl p-3">
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-studio-textSecondary">Caption Size</span>
                    <span className="font-mono text-white">{captionSettings.fontSize}px</span>
                  </div>
                  <input
                    type="range"
                    min="36"
                    max="84"
                    step="2"
                    value={captionSettings.fontSize}
                    onChange={(e) => onUpdateCaptionSettings({ fontSize: parseInt(e.target.value, 10) })}
                    className="w-full accent-purple-500 cursor-pointer"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

