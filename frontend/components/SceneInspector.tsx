'use client';

import React, { useRef } from 'react';
import {
  Play,
  Trash2,
  Copy,
  ArrowUp,
  ArrowDown,
  Plus,
  Mic,
  Clock,
  Volume2,
  FileText,
  AlertTriangle,
  Wand2,
  Minus,
  Sparkles
} from 'lucide-react';
import { Scene, NEURAL_VOICES, getVoiceDisplayName } from '../../shared/types';

interface SceneInspectorProps {
  scenes: Scene[];
  activeSceneId: string | null;
  onSelectScene: (sceneId: string) => void;
  onUpdateScene: (sceneId: string, updates: Partial<Scene>) => void;
  onAddScene: () => void;
  onDeleteScene: (sceneId: string) => void;
  onDuplicateScene: (sceneId: string) => void;
  onReorderScene: (index: number, direction: 'up' | 'down') => void;
  onPreviewScene: (sceneId: string) => void;
  onUploadSceneAudio: (sceneId: string, file: File) => void;
  onSynthesizeVoiceover?: (sceneId: string, text: string, voiceId?: string) => Promise<void>;
  onAutoFitAllToAudio?: () => void;
  defaultVoiceId?: string;
  voiceSpeed?: number;
  validationError?: string;
}

export const SceneInspector: React.FC<SceneInspectorProps> = ({
  scenes,
  activeSceneId,
  onSelectScene,
  onUpdateScene,
  onAddScene,
  onDeleteScene,
  onDuplicateScene,
  onReorderScene,
  onPreviewScene,
  onUploadSceneAudio,
  onSynthesizeVoiceover,
  onAutoFitAllToAudio,
  defaultVoiceId = NEURAL_VOICES[0].id,
  voiceSpeed = 1.0,
  validationError
}) => {
  const fileInputsRef = useRef<{ [key: string]: HTMLInputElement | null }>({});
  const [replacingId, setReplacingId] = React.useState<string | null>(null);

  const totalDuration = scenes.reduce((sum, s) => sum + (Number(s.duration) || 0), 0);

  // Estimate spoken script length if no audio file is attached (~2.4 words/sec at 1x)
  const estimateScriptSeconds = (voText: string): number => {
    const words = voText.trim().split(/\s+/).filter(Boolean).length;
    if (words === 0) return 0;
    return Number(((words / 2.4) / Math.max(0.5, voiceSpeed) + 0.5).toFixed(1));
  };

  return (
    <div className="h-full flex flex-col bg-studio-panel text-studio-text overflow-hidden">
      {/* Top Header */}
      <div className="p-3.5 border-b border-studio-border flex items-center justify-between gap-2 bg-studio-panelSecondary/50 flex-shrink-0">
        <div className="min-w-0">
          <h2 className="text-sm font-bold tracking-tight text-white flex items-center gap-2">
            <span>Scene Inspector</span>
            <span className="text-xs font-normal text-studio-textSecondary">
              ({scenes.length} {scenes.length === 1 ? 'scene' : 'scenes'} · {totalDuration.toFixed(1)}s)
            </span>
          </h2>
          <p className="text-[11px] text-studio-textSecondary mt-0.5 truncate">
            Adjust scene & video length freely so voiceovers never get cut off
          </p>
        </div>

        <div className="flex items-center space-x-1.5 flex-shrink-0">
          {onAutoFitAllToAudio && (
            <button
              onClick={onAutoFitAllToAudio}
              title="Automatically extend or shrink all scenes to match their voice audio or script length"
              className="flex items-center space-x-1 px-2.5 py-1.5 bg-studio-panelSecondary hover:bg-studio-panelHover text-studio-accent border border-studio-accent/30 rounded-lg text-[11px] font-semibold transition-all"
            >
              <Wand2 className="w-3 h-3" />
              <span>Fit All to Voice</span>
            </button>
          )}

          <button
            onClick={onAddScene}
            className="flex items-center space-x-1 px-2.5 py-1.5 bg-studio-primary hover:bg-studio-primaryHover text-white rounded-lg text-[11px] font-semibold shadow-sm transition-all"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Scene</span>
          </button>
        </div>
      </div>

      {/* Validation warning if custom code lacks structured scenes */}
      {validationError && (
        <div className="mx-3.5 mt-3 p-2.5 bg-yellow-500/10 border border-yellow-500/30 rounded-lg flex items-start space-x-2 text-[11px] text-yellow-200 flex-shrink-0">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5 text-yellow-400" />
          <div className="flex-1">
            <span className="font-semibold">Single-Scene Mode: </span>
            {validationError} You can still adjust the total video duration below to match your voiceover.
          </div>
        </div>
      )}

      {/* Scene Cards List */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3 custom-scrollbar">
        {scenes.map((scene, index) => {
          const isActive = scene.id === activeSceneId;
          const estimatedSec = estimateScriptSeconds(scene.vo || '');
          const targetAudioSec = scene.audioDuration || estimatedSec;
          const audioOverflows = targetAudioSec > scene.duration + 0.15;
          const recommendedDuration = Number(Math.max(1, targetAudioSec + 0.4).toFixed(1));

          return (
            <div
              key={scene.id}
              onClick={() => onSelectScene(scene.id)}
              className={`rounded-xl border transition-all duration-150 p-3.5 ${
                isActive
                  ? 'bg-studio-panelSecondary border-studio-primary shadow-lg shadow-studio-primary/5'
                  : 'bg-studio-panelSecondary/40 border-studio-border hover:border-studio-borderLight'
              }`}
            >
              {/* Scene Card Header */}
              <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
                <div className="flex items-center space-x-2 min-w-0">
                  <span className="w-6 h-6 rounded-md bg-studio-primary/20 text-studio-primary font-mono text-xs font-bold flex items-center justify-center border border-studio-primary/30 flex-shrink-0">
                    {index + 1}
                  </span>
                  <input
                    type="text"
                    value={scene.title}
                    onChange={(e) => onUpdateScene(scene.id, { title: e.target.value })}
                    className="bg-transparent border-b border-transparent hover:border-studio-border focus:border-studio-primary px-1 py-0.5 text-sm font-semibold text-white outline-none w-40 transition-colors"
                  />
                </div>

                {/* Duration Stepper & Actions */}
                <div className="flex items-center space-x-1.5">
                  <div className="flex items-center bg-studio-bg border border-studio-border rounded-md overflow-hidden">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onUpdateScene(scene.id, { duration: Math.max(0.5, Number((scene.duration - 0.5).toFixed(1))) });
                      }}
                      title="Decrease duration by 0.5s"
                      className="px-1.5 py-1 text-studio-textSecondary hover:text-white hover:bg-studio-panelSecondary transition-colors"
                    >
                      <Minus className="w-3 h-3" />
                    </button>

                    <div className="flex items-center space-x-1 px-1.5">
                      <Clock className="w-3 h-3 text-studio-accent" />
                      <input
                        type="number"
                        min="0.5"
                        max="600"
                        step="0.5"
                        value={scene.duration}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          onUpdateScene(scene.id, {
                            duration: Math.max(0.5, Math.min(600, parseFloat(e.target.value) || 1))
                          })
                        }
                        className="w-11 bg-transparent text-xs font-mono font-bold text-white text-center outline-none"
                      />
                      <span className="text-[10px] text-studio-textSecondary">s</span>
                    </div>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onUpdateScene(scene.id, { duration: Math.min(600, Number((scene.duration + 0.5).toFixed(1))) });
                      }}
                      title="Extend duration by 0.5s"
                      className="px-1.5 py-1 text-studio-textSecondary hover:text-white hover:bg-studio-panelSecondary transition-colors"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>

                  {/* Scene Card Actions */}
                  <div className="flex items-center space-x-0.5">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onPreviewScene(scene.id);
                      }}
                      title="Seek to scene"
                      className="p-1.5 text-studio-textSecondary hover:text-studio-primary hover:bg-studio-panel rounded transition-colors"
                    >
                      <Play className="w-3.5 h-3.5" />
                    </button>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onDuplicateScene(scene.id);
                      }}
                      title="Duplicate scene"
                      className="p-1.5 text-studio-textSecondary hover:text-white hover:bg-studio-panel rounded transition-colors"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>

                    {index > 0 && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onReorderScene(index, 'up');
                        }}
                        title="Move Up"
                        className="p-1.5 text-studio-textSecondary hover:text-white hover:bg-studio-panel rounded transition-colors"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {index < scenes.length - 1 && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onReorderScene(index, 'down');
                        }}
                        title="Move Down"
                        className="p-1.5 text-studio-textSecondary hover:text-white hover:bg-studio-panel rounded transition-colors"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {scenes.length > 1 && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteScene(scene.id);
                        }}
                        title="Delete Scene"
                        className="p-1.5 text-studio-textSecondary hover:text-studio-error hover:bg-studio-panel rounded transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Audio Overflow Warning & 1-Click Fit */}
              {audioOverflows && (
                <div className="mb-2.5 px-2.5 py-1.5 bg-amber-500/10 border border-amber-500/30 rounded-lg flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-amber-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0 text-amber-400" />
                    <span>
                      {scene.audioDuration
                        ? `Audio clip is ${scene.audioDuration.toFixed(1)}s (> ${scene.duration}s scene)`
                        : `Estimated speech is ~${estimatedSec}s (> ${scene.duration}s scene)`}
                    </span>
                  </span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdateScene(scene.id, { duration: recommendedDuration });
                    }}
                    className="px-2 py-0.5 bg-amber-500 hover:bg-amber-600 text-black font-bold rounded text-[10px] whitespace-nowrap transition-colors"
                  >
                    Extend to {recommendedDuration}s
                  </button>
                </div>
              )}

              {/* Voiceover Script Box */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-studio-textSecondary">
                  <span className="flex items-center gap-1">
                    <FileText className="w-3 h-3 text-studio-primary" />
                    Voiceover Script {estimatedSec > 0 && !scene.audioDuration ? `(~${estimatedSec}s)` : ''}
                  </span>
                  {(scene.audioFileName || scene.voiceId) && (
                    <span className="text-studio-success flex items-center gap-1 font-mono text-[10px]">
                      <Volume2 className="w-3 h-3" />
                      {scene.voiceId
                        ? `Voice: ${getVoiceDisplayName(scene.voiceId)}`
                        : scene.audioFileName}
                      {scene.audioDuration ? ` (${scene.audioDuration.toFixed(1)}s)` : ''}
                    </span>
                  )}
                </div>

                <textarea
                  value={scene.vo}
                  onChange={(e) => onUpdateScene(scene.id, { vo: e.target.value })}
                  placeholder="Enter voiceover script for this scene..."
                  rows={2}
                  className="w-full bg-studio-bg border border-studio-border focus:border-studio-primary/70 rounded-lg p-2 text-xs text-studio-text placeholder-studio-textMuted outline-none resize-none transition-colors"
                />

                {/* Per-Scene Voice Person Selector & Audio File Upload */}
                <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                  <div className="flex items-center space-x-1.5">
                    {onSynthesizeVoiceover && (
                      <div className="flex items-center space-x-1" onClick={(e) => e.stopPropagation()}>
                        <select
                          value={scene.voiceId || defaultVoiceId}
                          disabled={replacingId === scene.id}
                          onChange={async (e) => {
                            const newVoice = e.target.value;
                            if (!scene.vo?.trim()) {
                              onUpdateScene(scene.id, { voiceId: newVoice });
                              return;
                            }
                            setReplacingId(scene.id);
                            try {
                              await onSynthesizeVoiceover(scene.id, scene.vo, newVoice);
                            } finally {
                              setReplacingId(null);
                            }
                          }}
                          title="Choose or replace voice person for this scene"
                          className="bg-studio-bg border border-studio-border text-[11px] text-white rounded px-2 py-1 outline-none cursor-pointer max-w-[165px] truncate"
                        >
                          {NEURAL_VOICES.map((v) => (
                            <option key={v.id} value={v.id} className="bg-studio-panel text-white">
                              {v.label}
                            </option>
                          ))}
                        </select>
                        {replacingId === scene.id && (
                          <span className="text-[10px] text-studio-accent animate-pulse">Replacing...</span>
                        )}
                      </div>
                    )}

                    <input
                      type="file"
                      ref={(el) => { fileInputsRef.current[scene.id] = el; }}
                      accept="audio/*"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          onUploadSceneAudio(scene.id, file);
                        }
                      }}
                      className="hidden"
                    />
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        fileInputsRef.current[scene.id]?.click();
                      }}
                      className="flex items-center space-x-1 text-[11px] text-studio-textSecondary hover:text-studio-text bg-studio-bg px-2 py-1 rounded border border-studio-border hover:border-studio-borderLight transition-colors"
                    >
                      <Mic className="w-3 h-3 text-studio-accent" />
                      <span>{scene.audioFileName && !scene.voiceId ? 'Replace Clip' : 'Upload Audio'}</span>
                    </button>
                  </div>

                  {scene.audioDuration && Math.abs(scene.duration - scene.audioDuration) > 0.4 && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onUpdateScene(scene.id, { duration: Number((scene.audioDuration! + 0.3).toFixed(1)) });
                      }}
                      className="text-[11px] text-studio-primary hover:underline font-medium"
                    >
                      Match audio ({(scene.audioDuration + 0.3).toFixed(1)}s)
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
