'use client';

import React, { useRef, useEffect, useState, useCallback } from 'react';
import { AspectRatio, CaptionSettings, FPS, RESOLUTIONS, Scene } from '../../shared/types';
import { getCaptionAtTime } from '../services/CaptionRenderer';
import {
  AlertCircle,
  Loader2,
  Monitor,
  ZoomIn,
  ZoomOut,
  Maximize2,
  CheckCircle2,
  AlertTriangle,
  Smartphone,
  Subtitles
} from 'lucide-react';

interface PreviewStageProps {
  htmlCode: string;
  aspectRatio: AspectRatio;
  fps: FPS;
  currentTime: number;
  scenes?: Scene[];
  captionSettings?: CaptionSettings;
  onToggleCaptions?: () => void;
  reloadKey?: number;
  isDeterministic?: boolean;
  compatibilityWarnings?: string[];
  onBridgeReady?: () => void;
  onError?: (err: string) => void;
  iframeRef: React.RefObject<HTMLIFrameElement>;
}

let cachedBridgeScript: string | null = null;

export const PreviewStage: React.FC<PreviewStageProps> = ({
  htmlCode,
  aspectRatio,
  fps,
  currentTime,
  scenes = [],
  captionSettings,
  onToggleCaptions,
  reloadKey = 0,
  isDeterministic = true,
  compatibilityWarnings = [],
  onBridgeReady,
  onError,
  iframeRef
}) => {
  const viewportScrollRef = useRef<HTMLDivElement>(null);
  const [fitScale, setFitScale] = useState<number>(0.32);
  const [zoomMode, setZoomMode] = useState<'fit' | 'manual'>('fit');
  const [manualScale, setManualScale] = useState<number>(0.5);
  const [showSafeZones, setShowSafeZones] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [injectedSrcDoc, setInjectedSrcDoc] = useState<string>('');
  const [iframeMountId, setIframeMountId] = useState<number>(0);

  const resolution = RESOLUTIONS[aspectRatio];
  const effectiveScale = zoomMode === 'fit' ? fitScale : manualScale;

  // Measure viewport accurately with ResizeObserver
  const updateFitScale = useCallback(() => {
    if (!viewportScrollRef.current) return;
    const { clientWidth, clientHeight } = viewportScrollRef.current;
    const paddingX = 48;
    const paddingY = 64;
    const availWidth = Math.max(120, clientWidth - paddingX);
    const availHeight = Math.max(120, clientHeight - paddingY);

    const scaleX = availWidth / resolution.width;
    const scaleY = availHeight / resolution.height;
    const nextFit = Math.max(0.1, Math.min(scaleX, scaleY));
    setFitScale(nextFit);
  }, [resolution.width, resolution.height]);

  useEffect(() => {
    updateFitScale();
    const el = viewportScrollRef.current;
    if (!el || typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateFitScale);
      return () => window.removeEventListener('resize', updateFitScale);
    }

    const observer = new ResizeObserver(() => updateFitScale());
    observer.observe(el);
    return () => observer.disconnect();
  }, [updateFitScale]);

  // Reset zoom to fit when aspect ratio changes
  useEffect(() => {
    setZoomMode('fit');
  }, [aspectRatio]);

  // Inject HTML + bridge.js cleanly via fresh srcDoc mount (avoids global redeclaration errors)
  useEffect(() => {
    if (!htmlCode) return;

    let cancelled = false;
    setIsLoading(true);
    setPreviewError(null);

    const prepareSrcDoc = async () => {
      try {
        if (!cachedBridgeScript) {
          const res = await fetch('/bridge.js');
          if (res.ok) {
            cachedBridgeScript = await res.text();
          }
        }
      } catch (e) {}

      if (cancelled) return;

      let finalHtml = htmlCode;
      if (cachedBridgeScript) {
        if (finalHtml.includes('<head>')) {
          finalHtml = finalHtml.replace('<head>', `<head><script>${cachedBridgeScript}</script>`);
        } else if (finalHtml.includes('<html>')) {
          finalHtml = finalHtml.replace('<html>', `<html><head><script>${cachedBridgeScript}</script></head>`);
        } else {
          finalHtml = `<script>${cachedBridgeScript}</script>` + finalHtml;
        }
      }

      setInjectedSrcDoc(finalHtml);
      setIframeMountId((id) => id + 1);
      setTimeout(() => {
        if (!cancelled) setIsLoading(false);
      }, 250);
    };

    prepareSrcDoc();

    return () => {
      cancelled = true;
    };
  }, [htmlCode, reloadKey]);

  // Listen to iframe runtime errors
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.data && typeof event.data === 'object') {
        if (event.data.type === 'STUDIO_ERROR') {
          setPreviewError(event.data.error || 'Animation runtime error');
          if (onError) onError(event.data.error);
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onError]);

  // Zoom actions
  const handleZoomIn = () => {
    const base = zoomMode === 'fit' ? fitScale : manualScale;
    setZoomMode('manual');
    setManualScale(Math.min(2.0, Math.round((base + 0.1) * 100) / 100));
  };

  const handleZoomOut = () => {
    const base = zoomMode === 'fit' ? fitScale : manualScale;
    setZoomMode('manual');
    setManualScale(Math.max(0.1, Math.round((base - 0.1) * 100) / 100));
  };

  const handleFit = () => {
    setZoomMode('fit');
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      if (e.deltaY < 0) handleZoomIn();
      else handleZoomOut();
    }
  };

  const scaledWidth = Math.round(resolution.width * effectiveScale);
  const scaledHeight = Math.round(resolution.height * effectiveScale);

  return (
    <div className="flex-1 min-h-0 w-full bg-[#070A12] flex flex-col relative overflow-hidden select-none">
      {/* Preview Toolbar */}
      <div className="h-10 px-3 bg-studio-panel/80 border-b border-studio-border flex items-center justify-between flex-shrink-0 z-20 backdrop-blur">
        {/* Left: Resolution, FPS & Engine Mode */}
        <div className="flex items-center space-x-2">
          <span className="flex items-center space-x-1.5 px-2 py-0.5 rounded bg-studio-bg border border-studio-border text-[11px] font-mono text-studio-textSecondary">
            <Monitor className="w-3 h-3 text-studio-primary" />
            <span>{resolution.width} × {resolution.height}</span>
            <span className="text-studio-primary font-bold">({aspectRatio})</span>
          </span>

          <span className="px-2 py-0.5 rounded bg-studio-bg border border-studio-border text-[11px] font-mono text-studio-accent font-semibold">
            {fps} FPS
          </span>

          {isDeterministic ? (
            <span
              className="hidden sm:flex items-center space-x-1 px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-[10px] font-semibold text-emerald-400"
              title="Exact frame-by-frame deterministic rendering active"
            >
              <CheckCircle2 className="w-3 h-3" />
              <span>Deterministic</span>
            </span>
          ) : (
            <span
              className="hidden sm:flex items-center space-x-1 px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-[10px] font-semibold text-amber-300"
              title={compatibilityWarnings.join(' ') || 'Compatibility mode active'}
            >
              <AlertTriangle className="w-3 h-3" />
              <span>Compatibility Mode</span>
            </span>
          )}
        </div>

        {/* Center/Right: Overlay Toggles & Interactive Zoom Controls */}
        <div className="flex items-center space-x-2">
          {/* Instagram Safe Zone Toggle */}
          <button
            onClick={() => setShowSafeZones((s) => !s)}
            title="Toggle Instagram Reels / YouTube Shorts Safe-Zone Overlay"
            className={`flex items-center space-x-1 px-2 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
              showSafeZones
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                : 'bg-studio-bg text-studio-textSecondary hover:text-white border-studio-border'
            }`}
          >
            <Smartphone className="w-3 h-3" />
            <span className="hidden md:inline">Safe Zones</span>
          </button>

          {/* Auto-Burned Captions Toggle */}
          {onToggleCaptions && (
            <button
              onClick={onToggleCaptions}
              title="Toggle Auto-Burned Word-by-Word Reels Captions"
              className={`flex items-center space-x-1 px-2 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                captionSettings?.enabled
                  ? 'bg-studio-accent/20 text-studio-accent border-studio-accent/40'
                  : 'bg-studio-bg text-studio-textSecondary hover:text-white border-studio-border'
              }`}
            >
              <Subtitles className="w-3 h-3" />
              <span className="hidden md:inline">Captions</span>
            </button>
          )}

          {/* Zoom Controls */}
          <div className="flex items-center space-x-1 bg-studio-bg border border-studio-border rounded-lg p-0.5">
          <button
            onClick={handleZoomOut}
            title="Zoom Out"
            className="p-1 text-studio-textSecondary hover:text-white hover:bg-studio-panelSecondary rounded transition-colors"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>

          <span className="px-2 text-[11px] font-mono text-studio-text font-semibold min-w-[54px] text-center">
            {Math.round(effectiveScale * 100)}%
          </span>

          <button
            onClick={handleZoomIn}
            title="Zoom In"
            className="p-1 text-studio-textSecondary hover:text-white hover:bg-studio-panelSecondary rounded transition-colors"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>

          <div className="h-3.5 w-[1px] bg-studio-border mx-0.5" />

          <button
            onClick={handleFit}
            title="Fit Video to Viewport"
            className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-colors flex items-center space-x-1 ${
              zoomMode === 'fit'
                ? 'bg-studio-primary text-white'
                : 'text-studio-textSecondary hover:text-white hover:bg-studio-panelSecondary'
            }`}
          >
            <Maximize2 className="w-2.5 h-2.5" />
            <span>Fit</span>
          </button>

          <button
            onClick={() => {
              setZoomMode('manual');
              setManualScale(0.75);
            }}
            title="75% Zoom"
            className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold transition-colors hidden md:inline-block ${
              zoomMode === 'manual' && Math.abs(manualScale - 0.75) < 0.01
                ? 'bg-studio-primary text-white'
                : 'text-studio-textSecondary hover:text-white hover:bg-studio-panelSecondary'
            }`}
          >
            75%
          </button>

          <button
            onClick={() => {
              setZoomMode('manual');
              setManualScale(1.0);
            }}
            title="100% Native Pixel Zoom"
            className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold transition-colors hidden md:inline-block ${
              zoomMode === 'manual' && Math.abs(manualScale - 1.0) < 0.01
                ? 'bg-studio-primary text-white'
                : 'text-studio-textSecondary hover:text-white hover:bg-studio-panelSecondary'
            }`}
          >
            100%
          </button>
        </div>
        </div>
      </div>

      {/* Scrollable Stage Area */}
      <div
        ref={viewportScrollRef}
        onWheel={handleWheel}
        className="flex-1 min-h-0 w-full overflow-auto custom-scrollbar flex items-center justify-center p-4 relative"
        style={{
          backgroundImage: 'radial-gradient(#1e293b 1px, transparent 1px)',
          backgroundSize: '20px 20px'
        }}
      >
        {/* Loading Overlay */}
        {isLoading && (
          <div className="absolute inset-0 bg-[#070A12]/80 z-30 flex flex-col items-center justify-center space-y-2 backdrop-blur-sm">
            <Loader2 className="w-7 h-7 text-studio-primary animate-spin" />
            <span className="text-xs text-studio-textSecondary font-medium">Compiling & initializing animation...</span>
          </div>
        )}

        {/* Error Banner */}
        {previewError && (
          <div className="absolute top-3 left-4 right-4 z-40 p-3 bg-red-500/15 border border-red-500/40 rounded-xl flex items-start space-x-2.5 text-xs text-red-200 shadow-xl backdrop-blur-md">
            <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
            <div className="flex-1">
              <span className="font-bold">Animation Preview Error: </span>
              <span>{previewError}</span>
            </div>
          </div>
        )}

        {/* Exact Scaled Bounding Box (prevents flexbox collapse!) */}
        <div
          className="relative flex-shrink-0 m-auto"
          style={{
            width: `${scaledWidth}px`,
            height: `${scaledHeight}px`,
          }}
        >
          {/* Native Resolution Canvas Stage */}
          <div
            className="origin-top-left rounded-[28px] overflow-hidden shadow-[0_20px_70px_rgba(0,0,0,0.85)] border-[4px] border-[#253247] ring-1 ring-white/10 bg-[#050811] relative"
            style={{
              width: `${resolution.width}px`,
              height: `${resolution.height}px`,
              transform: `scale(${effectiveScale})`,
            }}
          >
            <iframe
              key={iframeMountId}
              ref={iframeRef}
              srcDoc={injectedSrcDoc || undefined}
              onLoad={() => {
                setIsLoading(false);
                if (onBridgeReady) onBridgeReady();
              }}
              title="RenderFrame Studio Viewport"
              sandbox="allow-scripts allow-same-origin"
              className="w-full h-full border-0 block bg-black"
            />

            {/* Live Word-by-Word Reels Captions Preview */}
            {(() => {
              const activeChunk = getCaptionAtTime(currentTime, scenes, captionSettings);
              if (!activeChunk || !captionSettings) return null;
              const topPercent =
                captionSettings.position === 'top'
                  ? '14%'
                  : captionSettings.position === 'center'
                  ? '48%'
                  : '75%';
              return (
                <div
                  className="pointer-events-none absolute left-10 right-10 flex flex-wrap justify-center items-center gap-x-4 gap-y-2 z-20"
                  style={{ top: topPercent, transform: 'translateY(-50%)' }}
                >
                  <div
                    className={`flex flex-wrap justify-center items-center gap-x-5 px-6 py-3 rounded-2xl ${
                      captionSettings.style === 'minimal' ? 'bg-black/75 backdrop-blur-sm' : ''
                    }`}
                  >
                    {activeChunk.words.map((word, idx) => {
                      const isActive = idx === activeChunk.activeWordIndex;
                      return (
                        <span
                          key={`${idx}-${word}`}
                          style={{
                            fontSize: `${Math.round((captionSettings.fontSize || 58) * (resolution.width / 1080))}px`,
                            fontWeight: 900,
                            fontFamily: '"Arial Black", Impact, sans-serif',
                            color: isActive ? captionSettings.highlightColor || '#FF8A1F' : '#FFFFFF',
                            transform: isActive ? 'scale(1.12)' : 'scale(1)',
                            textShadow:
                              isActive && captionSettings.style === 'neon'
                                ? `0 0 24px ${captionSettings.highlightColor || '#FF8A1F'}, 0 6px 14px #000`
                                : '-4px -4px 0 #000, 4px -4px 0 #000, -4px 4px 0 #000, 4px 4px 0 #000, 0 8px 18px rgba(0,0,0,0.9)',
                            transition: 'transform 60ms ease-out'
                          }}
                        >
                          {word}
                        </span>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* Instagram Reels / YouTube Shorts Safe-Zone Overlay */}
            {showSafeZones && (
              <div className="pointer-events-none absolute inset-0 z-30">
                {/* Top Header Danger Zone */}
                <div
                  className="absolute top-0 left-0 right-0 bg-red-500/20 border-b-2 border-dashed border-red-400/70 flex items-end justify-center pb-3"
                  style={{ height: aspectRatio === '9:16' ? '150px' : '90px' }}
                >
                  <span className="px-4 py-1 rounded bg-red-950/80 text-red-200 font-bold text-2xl">
                    TOP UI ZONE (Reels / Status Bar)
                  </span>
                </div>

                {/* Right Action Stack Danger Zone (Like / Comment / Share) */}
                {aspectRatio === '9:16' && (
                  <div
                    className="absolute right-0 bg-red-500/20 border-l-2 border-dashed border-red-400/70 flex flex-col items-center justify-center gap-10"
                    style={{ top: '760px', bottom: '360px', width: '140px' }}
                  >
                    <div className="w-16 h-16 rounded-full border-2 border-white/60 bg-black/40 flex items-center justify-center text-white text-xl font-bold">♥</div>
                    <div className="w-16 h-16 rounded-full border-2 border-white/60 bg-black/40 flex items-center justify-center text-white text-xl font-bold">💬</div>
                    <div className="w-16 h-16 rounded-full border-2 border-white/60 bg-black/40 flex items-center justify-center text-white text-xl font-bold">↗</div>
                  </div>
                )}

                {/* Bottom Caption & Music Bar Danger Zone */}
                <div
                  className="absolute bottom-0 left-0 right-0 bg-red-500/20 border-t-2 border-dashed border-red-400/70 flex items-start justify-center pt-5"
                  style={{ height: aspectRatio === '9:16' ? '360px' : '110px' }}
                >
                  <span className="px-4 py-1 rounded bg-red-950/80 text-red-200 font-bold text-2xl">
                    BOTTOM CAPTION & AUDIO UI ZONE
                  </span>
                </div>

                {/* Safe Content Box */}
                <div
                  className="absolute border-2 border-dashed border-emerald-400/80 rounded-2xl"
                  style={{
                    top: aspectRatio === '9:16' ? '160px' : '100px',
                    bottom: aspectRatio === '9:16' ? '370px' : '120px',
                    left: '40px',
                    right: aspectRatio === '9:16' ? '150px' : '40px',
                  }}
                >
                  <span className="inline-block m-3 px-3 py-1 rounded bg-emerald-950/85 text-emerald-300 font-bold text-xl">
                    SAFE CONTENT AREA
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
