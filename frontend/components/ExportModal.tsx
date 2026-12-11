'use client';

import React from 'react';
import {
  Download,
  CheckCircle2,
  AlertCircle,
  X,
  Loader2,
  Film,
  Sparkles,
  Clock,
  HardDrive,
  RefreshCw,
  Video
} from 'lucide-react';
import { RenderProgress } from '../../shared/types';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  exportMode: 'quick' | 'studio';
  progress: RenderProgress | null;
  videoUrl: string | null;
  downloadFilename: string;
  onCancelRender?: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  onClose,
  exportMode,
  progress,
  videoUrl,
  downloadFilename,
  onCancelRender
}) => {
  if (!isOpen) return null;

  const isCompleted = progress?.status === 'completed' || !!videoUrl;
  const isFailed = progress?.status === 'failed';
  const isCancelled = progress?.status === 'cancelled';
  const isRunning = !isCompleted && !isFailed && !isCancelled;

  const percent = progress?.progress ?? 0;
  const phase = progress?.phase || (exportMode === 'quick' ? 'Recording in browser...' : 'Initializing server render...');

  const formatFileSize = (bytes?: number) => {
    if (!bytes) return 'Calculating...';
    const mb = bytes / (1024 * 1024);
    return `${mb.toFixed(2)} MB`;
  };

  const handleDownloadClick = () => {
    if (videoUrl) {
      const a = document.createElement('a');
      a.href = videoUrl;
      a.download = downloadFilename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-in fade-in duration-200">
      <div className="w-full max-w-xl bg-studio-panel border border-studio-border rounded-2xl shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="p-4 border-b border-studio-border flex items-center justify-between bg-studio-panelSecondary/50">
          <div className="flex items-center space-x-2.5">
            <div className={`p-2 rounded-xl ${
              exportMode === 'studio'
                ? 'bg-studio-accent/15 text-studio-accent border border-studio-accent/30'
                : 'bg-studio-primary/15 text-studio-primary border border-studio-primary/30'
            }`}>
              {exportMode === 'studio' ? <Video className="w-5 h-5" /> : <Film className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="text-base font-bold text-white tracking-tight">
                {exportMode === 'studio' ? 'Studio Server-Side MP4 Render' : 'Client-Side Quick Export'}
              </h3>
              <p className="text-xs text-studio-textSecondary">
                {exportMode === 'studio'
                  ? 'Headless Chromium frame-by-frame + FFmpeg H.264 / AAC'
                  : 'Real-time Canvas captureStream & Web Audio mixing'}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-studio-textSecondary hover:text-white rounded-lg hover:bg-studio-panel transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-6">
          {/* Active Rendering State */}
          {isRunning && (
            <div className="space-y-5">
              {/* Progress Ring & Bar */}
              <div className="space-y-2">
                <div className="flex justify-between items-baseline text-sm">
                  <span className="font-semibold text-white flex items-center gap-2">
                    <Loader2 className="w-4 h-4 text-studio-primary animate-spin" />
                    {phase}
                  </span>
                  <span className="font-mono font-bold text-studio-primary text-base">
                    {percent}%
                  </span>
                </div>

                <div className="w-full h-3 bg-studio-bg rounded-full overflow-hidden border border-studio-border p-0.5">
                  <div
                    className="h-full bg-gradient-to-r from-studio-primary to-studio-accent rounded-full transition-all duration-200"
                    style={{ width: `${Math.max(2, percent)}%` }}
                  />
                </div>
              </div>

              {/* Progress Metadata stats */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs bg-studio-bg border border-studio-border p-3.5 rounded-xl">
                <div>
                  <span className="text-studio-textMuted block text-[10px] uppercase font-bold">Resolution</span>
                  <span className="font-mono text-white font-medium">{progress?.outputResolution || '1080 × 1920'}</span>
                </div>
                <div>
                  <span className="text-studio-textMuted block text-[10px] uppercase font-bold">Frames</span>
                  <span className="font-mono text-white font-medium">
                    {progress?.capturedFrames ? `${progress.capturedFrames} / ${progress.totalFrames}` : `${progress?.fps || 30} FPS`}
                  </span>
                </div>
                <div>
                  <span className="text-studio-textMuted block text-[10px] uppercase font-bold">Est. Remaining</span>
                  <span className="font-mono text-studio-accent font-medium">
                    {progress?.estimatedRemainingSec !== undefined ? `${progress.estimatedRemainingSec}s` : 'Calculating...'}
                  </span>
                </div>
              </div>

              {/* Cancel Button */}
              {onCancelRender && (
                <div className="flex justify-end pt-2">
                  <button
                    onClick={onCancelRender}
                    className="px-4 py-1.5 bg-studio-panelSecondary hover:bg-red-500/20 text-studio-textSecondary hover:text-red-400 border border-studio-border hover:border-red-500/40 rounded-lg text-xs font-semibold transition-all"
                  >
                    Cancel Render
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Completed State */}
          {isCompleted && (
            <div className="space-y-5 animate-in zoom-in-95 duration-200">
              <div className="p-3 bg-studio-success/10 border border-studio-success/30 rounded-xl flex items-center space-x-3 text-studio-success">
                <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
                <span className="text-xs font-semibold">Video production finished successfully! Output verified and ready for download.</span>
              </div>

              {/* Video Player Preview */}
              {videoUrl && (
                <div className="relative rounded-xl overflow-hidden border border-studio-border bg-black max-h-72 flex items-center justify-center">
                  <video
                    src={videoUrl}
                    controls
                    autoPlay
                    loop
                    className="max-h-72 w-auto max-w-full rounded"
                  />
                </div>
              )}

              {/* Video Stats */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs bg-studio-bg border border-studio-border p-3.5 rounded-xl">
                <div>
                  <span className="text-studio-textMuted block text-[10px] uppercase font-bold">Format</span>
                  <span className="font-mono text-studio-primary font-bold">{downloadFilename.split('.').pop()?.toUpperCase()}</span>
                </div>
                <div>
                  <span className="text-studio-textMuted block text-[10px] uppercase font-bold">File Size</span>
                  <span className="font-mono text-white font-medium">{formatFileSize(progress?.fileSizeBytes)}</span>
                </div>
                <div>
                  <span className="text-studio-textMuted block text-[10px] uppercase font-bold">Render Duration</span>
                  <span className="font-mono text-studio-accent font-medium">
                    {progress?.renderDurationMs ? `${(progress.renderDurationMs / 1000).toFixed(1)}s` : 'Completed'}
                  </span>
                </div>
              </div>

              {/* Download and Action Buttons */}
              <div className="flex items-center justify-end space-x-3 pt-2">
                <button
                  onClick={onClose}
                  className="px-4 py-2 bg-studio-panelSecondary hover:bg-studio-panelHover text-studio-text border border-studio-border rounded-xl text-xs font-semibold transition-colors"
                >
                  Close
                </button>

                <button
                  onClick={handleDownloadClick}
                  className="flex items-center space-x-2 px-5 py-2 bg-gradient-to-r from-studio-primary to-blue-600 hover:from-blue-600 hover:to-blue-700 text-white rounded-xl text-xs font-bold shadow-lg shadow-studio-primary/25 transition-all active:scale-95"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Video</span>
                </button>
              </div>
            </div>
          )}

          {/* Failed State */}
          {isFailed && (
            <div className="space-y-4">
              <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-xl flex items-start space-x-3 text-red-300">
                <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5 text-red-400" />
                <div>
                  <h4 className="text-sm font-bold text-red-200">Rendering Encountered an Error</h4>
                  <p className="text-xs mt-1 text-red-300/90">{progress?.error || 'Unknown error occurred during video production.'}</p>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  onClick={onClose}
                  className="px-4 py-2 bg-studio-panelSecondary hover:bg-studio-panelHover text-white border border-studio-border rounded-xl text-xs font-semibold transition-colors"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {/* Cancelled State */}
          {isCancelled && (
            <div className="space-y-4">
              <div className="p-4 bg-yellow-500/10 border border-yellow-500/30 rounded-xl text-xs text-yellow-300">
                Rendering job was cancelled by user. Temporary resources have been cleaned.
              </div>
              <div className="flex justify-end">
                <button
                  onClick={onClose}
                  className="px-4 py-2 bg-studio-panelSecondary hover:bg-studio-panelHover text-white border border-studio-border rounded-xl text-xs font-semibold transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

