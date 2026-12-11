'use client';

import React, { useState } from 'react';
import {
  Film,
  Play,
  Download,
  Video,
  Settings,
  FolderOpen,
  Save,
  Sparkles
} from 'lucide-react';
import { AspectRatio, FPS, Quality } from '../../shared/types';

interface TopBarProps {
  projectName: string;
  onProjectNameChange: (name: string) => void;
  aspectRatio: AspectRatio;
  onAspectRatioChange: (ratio: AspectRatio) => void;
  fps: FPS;
  onFpsChange: (fps: FPS) => void;
  quality: Quality;
  onQualityChange: (quality: Quality) => void;
  onRunPreview: () => void;
  onQuickExport: () => void;
  onStudioRender: () => void;
  onAutoVoiceAndRender?: () => void;
  onExportProjectJSON: () => void;
  onImportProjectJSON: () => void;
  onResetTemplate: () => void;
  isSaved: boolean;
}

export const TopBar: React.FC<TopBarProps> = ({
  projectName,
  onProjectNameChange,
  aspectRatio,
  onAspectRatioChange,
  fps,
  onFpsChange,
  quality,
  onQualityChange,
  onRunPreview,
  onQuickExport,
  onStudioRender,
  onAutoVoiceAndRender,
  onExportProjectJSON,
  onImportProjectJSON,
  onResetTemplate,
  isSaved
}) => {
  const [showSettingsMenu, setShowSettingsMenu] = useState(false);
  const [isEditingName, setIsEditingName] = useState(false);
  const [tempName, setTempName] = useState(projectName);

  const handleNameSubmit = () => {
    setIsEditingName(false);
    if (tempName.trim()) {
      onProjectNameChange(tempName.trim());
    } else {
      setTempName(projectName);
    }
  };

  return (
    <header className="h-14 bg-studio-panel border-b border-studio-border px-3.5 flex items-center justify-between gap-3 select-none z-30 flex-shrink-0">
      {/* Left section: Logo & Project Name */}
      <div className="flex items-center space-x-3 min-w-0">
        <div className="flex items-center space-x-2 flex-shrink-0">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-studio-primary to-studio-accent p-[1.5px] flex items-center justify-center shadow-lg shadow-studio-primary/20">
            <div className="w-full h-full bg-studio-bg rounded-[6px] flex items-center justify-center">
              <Film className="w-4 h-4 text-studio-primary" />
            </div>
          </div>
          <span className="text-sm font-bold tracking-tight text-studio-text flex items-center gap-1.5 whitespace-nowrap">
            RenderFrame
            <span className="text-studio-primary font-mono text-[10px] px-1.5 py-0.5 rounded bg-studio-primary/10 border border-studio-primary/30">
              STUDIO
            </span>
          </span>
        </div>

        <div className="h-4 w-[1px] bg-studio-border flex-shrink-0" />

        {/* Project Title & Save Status */}
        <div className="flex items-center space-x-2 min-w-0">
          {isEditingName ? (
            <input
              type="text"
              value={tempName}
              onChange={(e) => setTempName(e.target.value)}
              onBlur={handleNameSubmit}
              onKeyDown={(e) => e.key === 'Enter' && handleNameSubmit()}
              autoFocus
              className="bg-studio-bg border border-studio-primary text-xs px-2 py-1 rounded text-studio-text font-medium outline-none w-44"
            />
          ) : (
            <button
              onClick={() => {
                setTempName(projectName);
                setIsEditingName(true);
              }}
              title="Click to rename project"
              className="text-xs font-medium text-studio-text hover:text-studio-primary transition-colors px-2 py-1 rounded hover:bg-studio-panelSecondary truncate max-w-[160px] xl:max-w-[230px]"
            >
              {projectName}
            </button>
          )}

          <div
            className="flex items-center space-x-1 text-xs text-studio-textMuted flex-shrink-0"
            title="Auto-saved locally to IndexedDB"
          >
            <span
              className={`w-2 h-2 rounded-full ${
                isSaved ? 'bg-studio-success shadow-[0_0_8px_rgba(34,197,94,0.6)]' : 'bg-studio-warning'
              }`}
            />
            <span className="text-[11px] hidden xl:inline">{isSaved ? 'Saved' : 'Saving'}</span>
          </div>
        </div>
      </div>

      {/* Center section: Aspect Ratio, FPS, Quality */}
      <div className="hidden lg:flex items-center space-x-2 bg-studio-bg/90 border border-studio-border px-2.5 py-1 rounded-lg flex-shrink-0">
        <select
          value={aspectRatio}
          onChange={(e) => onAspectRatioChange(e.target.value as AspectRatio)}
          title="Output Aspect Ratio & Resolution"
          className="bg-studio-panelSecondary border border-studio-border text-xs text-studio-text rounded px-2 py-1 outline-none hover:border-studio-primary transition-colors cursor-pointer"
        >
          <option value="9:16" className="bg-studio-panel text-white">9:16 Reels (1080×1920)</option>
          <option value="16:9" className="bg-studio-panel text-white">16:9 Landscape (1920×1080)</option>
          <option value="1:1" className="bg-studio-panel text-white">1:1 Square (1080×1080)</option>
        </select>

        <div className="h-3.5 w-[1px] bg-studio-border" />

        <select
          value={fps}
          onChange={(e) => onFpsChange(Number(e.target.value) as FPS)}
          title="Target Frame Rate"
          className="bg-studio-panelSecondary border border-studio-border text-xs text-studio-text rounded px-2 py-1 outline-none hover:border-studio-primary transition-colors cursor-pointer font-mono"
        >
          <option value={30} className="bg-studio-panel text-white">30 FPS</option>
          <option value={60} className="bg-studio-panel text-white">60 FPS</option>
        </select>

        <div className="h-3.5 w-[1px] bg-studio-border" />

        <select
          value={quality}
          onChange={(e) => onQualityChange(e.target.value as Quality)}
          title="H.264 Encoding Quality (CRF)"
          className="bg-studio-panelSecondary border border-studio-border text-xs text-studio-text rounded px-2 py-1 outline-none hover:border-studio-primary transition-colors cursor-pointer"
        >
          <option value="standard" className="bg-studio-panel text-white">Standard (CRF 23)</option>
          <option value="high" className="bg-studio-panel text-white">High (CRF 18)</option>
          <option value="ultra" className="bg-studio-panel text-white">Ultra (CRF 15)</option>
        </select>
      </div>

      {/* Right section: Action Buttons */}
      <div className="flex items-center space-x-2 flex-shrink-0">
        <button
          onClick={onRunPreview}
          title="Apply HTML code changes and refresh preview"
          className="flex items-center space-x-1.5 px-3 py-1.5 bg-studio-panelSecondary hover:bg-studio-panelHover text-studio-primary hover:text-blue-400 border border-studio-border hover:border-studio-primary/50 rounded-lg text-xs font-semibold transition-all whitespace-nowrap"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          <span>Run & Preview</span>
        </button>

        <button
          onClick={onQuickExport}
          title="Fast browser-side video capture (WebM / MP4)"
          className="flex items-center space-x-1.5 px-3 py-1.5 bg-studio-panelSecondary hover:bg-studio-panelHover text-studio-text hover:text-white border border-studio-border hover:border-studio-borderLight rounded-lg text-xs font-semibold transition-all whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5 text-studio-textSecondary" />
          <span>Quick Export</span>
        </button>

        {onAutoVoiceAndRender && (
          <button
            onClick={onAutoVoiceAndRender}
            title="1-Click Pipeline: Generate neural voices for all scenes → Auto-fit durations → Render H.264 MP4 with captions"
            className="hidden xl:flex items-center space-x-1.5 px-3 py-1.5 bg-purple-600/90 hover:bg-purple-500 text-white rounded-lg text-xs font-semibold transition-all shadow-md shadow-purple-500/20 active:scale-95 whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Auto-Voice & Render</span>
          </button>
        )}

        <button
          onClick={onStudioRender}
          title="Server-side Playwright + FFmpeg H.264 MP4 render (Best for Instagram Reels)"
          className="flex items-center space-x-1.5 px-3.5 py-1.5 bg-gradient-to-r from-studio-accent to-orange-500 hover:from-orange-500 hover:to-orange-600 text-white rounded-lg text-xs font-semibold transition-all shadow-md shadow-studio-accent/20 active:scale-95 whitespace-nowrap"
        >
          <Video className="w-3.5 h-3.5" />
          <span>Studio Render MP4</span>
        </button>

        {/* Settings Menu Dropdown */}
        <div className="relative">
          <button
            onClick={() => setShowSettingsMenu(!showSettingsMenu)}
            title="Project Options"
            className="p-2 text-studio-textSecondary hover:text-studio-text hover:bg-studio-panelSecondary rounded-lg transition-colors border border-transparent hover:border-studio-border"
          >
            <Settings className="w-4 h-4" />
          </button>

          {showSettingsMenu && (
            <div
              className="absolute right-0 mt-2 w-52 bg-studio-panel border border-studio-border rounded-xl shadow-2xl py-1.5 z-50 text-xs font-medium"
              onMouseLeave={() => setShowSettingsMenu(false)}
            >
              <button
                onClick={() => {
                  onExportProjectJSON();
                  setShowSettingsMenu(false);
                }}
                className="w-full text-left px-3.5 py-2 hover:bg-studio-panelSecondary flex items-center space-x-2.5 text-studio-text hover:text-white"
              >
                <Save className="w-3.5 h-3.5 text-studio-primary" />
                <span>Export Project JSON</span>
              </button>

              <button
                onClick={() => {
                  onImportProjectJSON();
                  setShowSettingsMenu(false);
                }}
                className="w-full text-left px-3.5 py-2 hover:bg-studio-panelSecondary flex items-center space-x-2.5 text-studio-text hover:text-white"
              >
                <FolderOpen className="w-3.5 h-3.5 text-studio-accent" />
                <span>Import Project JSON</span>
              </button>

              <div className="my-1 border-t border-studio-border" />

              <button
                onClick={() => {
                  if (confirm('Reset editor to the starter CPU vs GPU template?')) {
                    onResetTemplate();
                  }
                  setShowSettingsMenu(false);
                }}
                className="w-full text-left px-3.5 py-2 hover:bg-studio-panelSecondary flex items-center space-x-2.5 text-studio-warning hover:text-yellow-400"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Reset CPU vs GPU Template</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
