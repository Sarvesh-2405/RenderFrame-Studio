'use client';

import React, { useRef, useState, useEffect } from 'react';
import {
  Film,
  Mic,
  Music,
  Subtitles,
  ZoomIn,
  ZoomOut,
  Clock,
  Layers
} from 'lucide-react';
import { Scene, AudioSettings, getVoiceDisplayName } from '../../shared/types';

interface TimelineProps {
  currentTime: number;
  totalDuration: number;
  scenes: Scene[];
  audioSettings: AudioSettings;
  activeSceneId: string | null;
  onSeek: (seconds: number) => void;
  onSelectScene: (sceneId: string) => void;
}

export const Timeline: React.FC<TimelineProps> = ({
  currentTime,
  totalDuration,
  scenes,
  audioSettings,
  activeSceneId,
  onSeek,
  onSelectScene
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const trackAreaRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState<number>(24); // pixels per second
  const [isScrubbing, setIsScrubbing] = useState<boolean>(false);

  // Scene colors
  const sceneColors = [
    '#2F8CFF', '#10B981', '#8B5CF6', '#FF8A1F', '#EC4899', '#06B6D4', '#F59E0B'
  ];

  const totalWidth = Math.max(800, totalDuration * zoom);

  // Time ruler markings
  const stepSeconds = zoom > 35 ? 2 : zoom > 18 ? 5 : 10;
  const tickCount = Math.ceil(totalDuration / stepSeconds) + 1;
  const ticks = Array.from({ length: tickCount }, (_, i) => i * stepSeconds);

  // Handle playhead scrubbing
  const handleSeekFromEvent = (e: React.MouseEvent<HTMLDivElement> | MouseEvent) => {
    if (!trackAreaRef.current) return;
    const rect = trackAreaRef.current.getBoundingClientRect();
    const scrollLeft = containerRef.current?.scrollLeft || 0;
    const clientX = e.clientX;
    const clickX = clientX - rect.left;
    const targetSeconds = Math.max(0, Math.min(totalDuration, clickX / zoom));
    onSeek(targetSeconds);
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    setIsScrubbing(true);
    handleSeekFromEvent(e);
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (isScrubbing) {
        handleSeekFromEvent(e);
      }
    };

    const handleMouseUp = () => {
      if (isScrubbing) {
        setIsScrubbing(false);
      }
    };

    if (isScrubbing) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isScrubbing, zoom, totalDuration]);

  // Playhead position in pixels
  const playheadX = currentTime * zoom;

  return (
    <div className="h-56 bg-studio-panel border-t border-studio-border flex flex-col select-none relative">
      {/* Timeline Controls Header */}
      <div className="h-8 bg-studio-panelSecondary/80 border-b border-studio-border px-3 flex items-center justify-between text-xs text-studio-textSecondary">
        <div className="flex items-center space-x-3">
          <span className="font-bold text-white flex items-center gap-1.5 text-[11px]">
            <Layers className="w-3.5 h-3.5 text-studio-primary" />
            TIMELINE TRACKS
          </span>
          <span className="text-[11px] font-mono text-studio-textMuted">
            {scenes.length} Scenes • {totalDuration.toFixed(1)}s Total
          </span>
        </div>

        {/* Zoom Controls */}
        <div className="flex items-center space-x-1.5">
          <button
            onClick={() => setZoom((z) => Math.max(12, z - 6))}
            title="Zoom Out"
            className="p-1 text-studio-textSecondary hover:text-white rounded hover:bg-studio-panel transition-colors"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono text-[10px] w-8 text-center text-studio-textSecondary">{zoom}px/s</span>
          <button
            onClick={() => setZoom((z) => Math.min(60, z + 6))}
            title="Zoom In"
            className="p-1 text-studio-textSecondary hover:text-white rounded hover:bg-studio-panel transition-colors"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main Track Workspace */}
      <div className="flex-1 flex overflow-hidden">
        {/* Track Headers (Fixed Left Column) */}
        <div className="w-36 bg-studio-panelSecondary/90 border-r border-studio-border flex flex-col text-[11px] font-medium text-studio-textSecondary flex-shrink-0 z-10">
          <div className="h-6 border-b border-studio-border px-2 flex items-center text-[10px] text-studio-textMuted">
            TRACK NAME
          </div>
          {/* Track 1: Video */}
          <div className="h-10 border-b border-studio-border/60 px-2.5 flex items-center space-x-2 text-white bg-studio-panel/40">
            <Film className="w-3.5 h-3.5 text-studio-primary" />
            <span>1. Video Scenes</span>
          </div>
          {/* Track 2: Voiceover */}
          <div className="h-9 border-b border-studio-border/60 px-2.5 flex items-center space-x-2 text-white bg-studio-panel/40">
            <Mic className="w-3.5 h-3.5 text-studio-accent" />
            <span>2. Voiceover</span>
          </div>
          {/* Track 3: BGM */}
          <div className="h-9 border-b border-studio-border/60 px-2.5 flex items-center space-x-2 text-white bg-studio-panel/40">
            <Music className="w-3.5 h-3.5 text-studio-success" />
            <span>3. Music / Synth</span>
          </div>
          {/* Track 4: Captions */}
          <div className="h-8 px-2.5 flex items-center space-x-2 text-white bg-studio-panel/40">
            <Subtitles className="w-3.5 h-3.5 text-purple-400" />
            <span>4. Captions</span>
          </div>
        </div>

        {/* Scrollable Timeline Area */}
        <div
          ref={containerRef}
          className="flex-1 overflow-x-auto overflow-y-hidden relative custom-scrollbar bg-[#090D18]"
          onMouseDown={handleMouseDown}
        >
          <div
            ref={trackAreaRef}
            className="h-full relative cursor-pointer"
            style={{ width: `${totalWidth}px` }}
          >
            {/* Time Ruler */}
            <div className="h-6 border-b border-studio-border/80 relative bg-studio-panelSecondary/30">
              {ticks.map((sec) => (
                <div
                  key={sec}
                  className="absolute top-0 bottom-0 border-l border-studio-border/50 pl-1 flex items-center pointer-events-none"
                  style={{ left: `${sec * zoom}px` }}
                >
                  <span className="text-[9px] font-mono text-studio-textMuted">{sec}s</span>
                </div>
              ))}
            </div>

            {/* Track 1: Scene Blocks */}
            <div className="h-10 border-b border-studio-border/50 relative flex items-center py-1">
              {(() => {
                let accumulated = 0;
                return scenes.map((scene, idx) => {
                  const left = accumulated * zoom;
                  const width = Math.max(2, scene.duration * zoom);
                  accumulated += scene.duration;
                  const color = sceneColors[idx % sceneColors.length];
                  const isSelected = scene.id === activeSceneId;

                  return (
                    <div
                      key={scene.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSeek(left / zoom);
                        onSelectScene(scene.id);
                      }}
                      className={`absolute top-1 bottom-1 rounded-md px-2 flex items-center justify-between text-xs font-semibold text-white overflow-hidden transition-all shadow-sm border ${
                        isSelected
                          ? 'ring-2 ring-white border-white'
                          : 'border-white/20 hover:brightness-110'
                      }`}
                      style={{
                        left: `${left}px`,
                        width: `${width - 2}px`,
                        backgroundColor: color + 'CC',
                      }}
                    >
                      <span className="truncate text-[11px] font-medium">
                        {idx + 1}. {scene.title}
                      </span>
                      <span className="font-mono text-[9px] text-white/80 flex-shrink-0 ml-1">
                        {scene.duration}s
                      </span>
                    </div>
                  );
                });
              })()}
            </div>

            {/* Track 2: Voiceover Blocks */}
            <div className="h-9 border-b border-studio-border/50 relative flex items-center py-1 bg-studio-panel/20">
              {(() => {
                let accumulated = 0;
                return scenes.map((scene) => {
                  const left = accumulated * zoom;
                  const width = Math.max(2, scene.duration * zoom);
                  accumulated += scene.duration;
                  const hasVo = !!scene.vo || !!scene.audioFileName;

                  if (!hasVo) return null;

                  return (
                    <div
                      key={`vo-${scene.id}`}
                      className="absolute top-1 bottom-1 rounded bg-studio-accent/25 border border-studio-accent/50 px-2 flex items-center text-[10px] text-studio-accent font-medium overflow-hidden"
                      style={{
                        left: `${left}px`,
                        width: `${width - 2}px`,
                      }}
                    >
                      <Mic className="w-2.5 h-2.5 mr-1 flex-shrink-0" />
                      <span className="truncate">
                        {scene.voiceId
                          ? `${getVoiceDisplayName(scene.voiceId)} · ${scene.vo || 'Voice'}`
                          : scene.audioFileName || scene.vo}
                      </span>
                    </div>
                  );
                });
              })()}
            </div>

            {/* Track 3: Background Music Track */}
            <div className="h-9 border-b border-studio-border/50 relative flex items-center py-1 bg-studio-panel/10">
              <div
                className="absolute top-1 bottom-1 rounded bg-studio-success/20 border border-studio-success/40 px-2.5 flex items-center justify-between text-[10px] text-studio-success font-medium overflow-hidden"
                style={{
                  left: 0,
                  width: `${totalDuration * zoom}px`,
                }}
              >
                <div className="flex items-center space-x-1.5 truncate">
                  <Music className="w-3 h-3 flex-shrink-0" />
                  <span className="truncate">
                    {audioSettings.musicFileName || (audioSettings.ambientSynthEnabled ? `Ambient Synthesizer (${audioSettings.ambientPreset})` : 'Ambient Drone')}
                  </span>
                </div>
                <span className="font-mono text-[9px] text-studio-success/80">Vol: {Math.round(audioSettings.musicVolume * 100)}%</span>
              </div>
            </div>

            {/* Track 4: Captions Track */}
            <div className="h-8 relative flex items-center py-1 bg-studio-panel/20">
              {(() => {
                let accumulated = 0;
                return scenes.map((scene) => {
                  const left = accumulated * zoom;
                  const width = Math.max(2, scene.duration * zoom);
                  accumulated += scene.duration;

                  if (!scene.vo) return null;

                  return (
                    <div
                      key={`cap-${scene.id}`}
                      className="absolute top-1 bottom-1 rounded bg-purple-500/20 border border-purple-500/30 px-2 flex items-center text-[10px] text-purple-300 font-normal overflow-hidden"
                      style={{
                        left: `${left}px`,
                        width: `${width - 2}px`,
                      }}
                    >
                      <span className="truncate">"{scene.vo}"</span>
                    </div>
                  );
                });
              })()}
            </div>

            {/* Draggable Playhead */}
            <div
              className="absolute top-0 bottom-0 pointer-events-none z-30 transition-[left] duration-75"
              style={{ left: `${playheadX}px` }}
            >
              {/* Playhead Marker Pin */}
              <div className="relative -left-2.5 top-0 w-5 h-4 flex items-center justify-center">
                <div className="w-0 h-0 border-l-[6px] border-l-transparent border-r-[6px] border-r-transparent border-t-[8px] border-t-red-500 drop-shadow" />
              </div>
              {/* Vertical red cursor line */}
              <div className="w-[2px] h-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.8)]" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

