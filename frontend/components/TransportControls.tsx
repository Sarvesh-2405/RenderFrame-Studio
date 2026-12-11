'use client';

import React from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Square,
  Volume2,
  VolumeX,
  SkipBack,
  SkipForward
} from 'lucide-react';
import { Scene } from '../../shared/types';

interface TransportControlsProps {
  isPlaying: boolean;
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
  onReplay: () => void;
  onStepFrame: (direction: 'prev' | 'next') => void;
  currentTime: number;
  totalDuration: number;
  scenes: Scene[];
  playbackRate: number;
  onPlaybackRateChange: (rate: number) => void;
  isMuted: boolean;
  onToggleMute: () => void;
}

const SPEED_OPTIONS = [0.5, 1, 1.5, 2];

export const TransportControls: React.FC<TransportControlsProps> = ({
  isPlaying,
  onPlay,
  onPause,
  onStop,
  onReplay,
  onStepFrame,
  currentTime,
  totalDuration,
  scenes,
  playbackRate,
  onPlaybackRateChange,
  isMuted,
  onToggleMute
}) => {
  const formatTimecode = (seconds: number) => {
    const s = Math.max(0, seconds);
    const mins = Math.floor(s / 60);
    const secs = Math.floor(s % 60);
    const tenths = Math.floor((s % 1) * 10);
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
  };

  let currentScene: Scene | null = null;
  let elapsed = 0;
  for (const sc of scenes) {
    if (currentTime >= elapsed && currentTime <= elapsed + sc.duration) {
      currentScene = sc;
      break;
    }
    elapsed += sc.duration;
  }
  if (!currentScene && scenes.length > 0) {
    currentScene = scenes[scenes.length - 1];
  }

  return (
    <div className="h-14 bg-studio-panel border-t border-studio-border px-4 flex items-center justify-between gap-2 select-none z-20 flex-shrink-0">
      {/* Left: Timecode & Active Scene */}
      <div className="flex items-center space-x-2.5 min-w-0">
        <div className="flex items-baseline space-x-1.5 font-mono bg-studio-bg px-2.5 py-1 rounded-lg border border-studio-border flex-shrink-0">
          <span className="text-sm font-bold text-white tracking-wide">
            {formatTimecode(currentTime)}
          </span>
          <span className="text-xs text-studio-textMuted font-medium">/</span>
          <span className="text-xs text-studio-textSecondary">
            {formatTimecode(totalDuration)}
          </span>
          {playbackRate !== 1 && (
            <span className="ml-1.5 px-1.5 py-0.2 rounded bg-studio-accent/20 text-studio-accent text-[10px] font-bold">
              {playbackRate}x
            </span>
          )}
        </div>

        {currentScene && (
          <div className="hidden xl:flex items-center space-x-1.5 text-xs text-studio-textSecondary bg-studio-panelSecondary px-2.5 py-1 rounded-lg border border-studio-border truncate max-w-[200px]">
            <span className="w-1.5 h-1.5 rounded-full bg-studio-primary flex-shrink-0" />
            <span className="font-semibold text-studio-primary font-mono text-[11px] flex-shrink-0">
              S{currentScene.number}:
            </span>
            <span className="truncate text-studio-text">{currentScene.title}</span>
          </div>
        )}
      </div>

      {/* Center: Play, Pause, Replay, Stop, Step buttons */}
      <div className="flex items-center space-x-1.5 flex-shrink-0">
        <button
          onClick={onReplay}
          title="Replay from start (Home)"
          className="p-2 text-studio-textSecondary hover:text-white hover:bg-studio-panelSecondary rounded-lg transition-colors"
        >
          <RotateCcw className="w-4 h-4" />
        </button>

        <button
          onClick={() => onStepFrame('prev')}
          title="Previous Frame (Left Arrow)"
          className="p-2 text-studio-textSecondary hover:text-white hover:bg-studio-panelSecondary rounded-lg transition-colors"
        >
          <SkipBack className="w-4 h-4" />
        </button>

        <button
          onClick={isPlaying ? onPause : onPlay}
          title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
          className="w-10 h-10 rounded-xl bg-studio-primary hover:bg-studio-primaryHover text-white flex items-center justify-center shadow-lg shadow-studio-primary/25 transition-all active:scale-95"
        >
          {isPlaying ? (
            <Pause className="w-5 h-5 fill-current" />
          ) : (
            <Play className="w-5 h-5 fill-current ml-0.5" />
          )}
        </button>

        <button
          onClick={() => onStepFrame('next')}
          title="Next Frame (Right Arrow)"
          className="p-2 text-studio-textSecondary hover:text-white hover:bg-studio-panelSecondary rounded-lg transition-colors"
        >
          <SkipForward className="w-4 h-4" />
        </button>

        <button
          onClick={onStop}
          title="Stop & Reset (Esc)"
          className="p-2 text-studio-textSecondary hover:text-white hover:bg-studio-panelSecondary rounded-lg transition-colors"
        >
          <Square className="w-4 h-4 fill-current" />
        </button>
      </div>

      {/* Right: Interactive Speed Pills & Audio Mute */}
      <div className="flex items-center space-x-2 flex-shrink-0">
        <div
          className="flex items-center bg-studio-bg border border-studio-border p-0.5 rounded-lg"
          title="Playback Speed"
        >
          {SPEED_OPTIONS.map((rate) => {
            const active = playbackRate === rate;
            return (
              <button
                key={rate}
                onClick={() => onPlaybackRateChange(rate)}
                className={`px-2 py-1 rounded-md text-[11px] font-mono font-semibold transition-all ${
                  active
                    ? 'bg-studio-accent text-white shadow-sm'
                    : 'text-studio-textSecondary hover:text-white hover:bg-studio-panelSecondary'
                }`}
              >
                {rate}x
              </button>
            );
          })}
        </div>

        <button
          onClick={onToggleMute}
          title={isMuted ? 'Unmute Audio' : 'Mute Audio'}
          className={`p-2 rounded-lg border transition-colors ${
            isMuted
              ? 'bg-red-500/15 text-red-400 border-red-500/40'
              : 'text-studio-textSecondary hover:text-white hover:bg-studio-panelSecondary border-studio-border bg-studio-bg'
          }`}
        >
          {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
};
