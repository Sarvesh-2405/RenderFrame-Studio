'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Code2, Layers, Music } from 'lucide-react';
import { TopBar } from '../components/TopBar';
import { CodeEditor } from '../components/CodeEditor';
import { SceneInspector } from '../components/SceneInspector';
import { AudioStudio } from '../components/AudioStudio';
import { PreviewStage } from '../components/PreviewStage';
import { TransportControls } from '../components/TransportControls';
import { Timeline } from '../components/Timeline';
import { ExportModal } from '../components/ExportModal';

import {
  Project,
  Scene,
  AudioSettings,
  CaptionSettings,
  NEURAL_VOICES,
  getVoiceDisplayName,
  RenderProgress,
  RESOLUTIONS
} from '../../shared/types';

const DEFAULT_CAPTION_SETTINGS: CaptionSettings = {
  enabled: true,
  style: 'hormozi',
  position: 'bottom',
  fontSize: 58,
  highlightColor: '#FF8A1F'
};
import { AnimationScheduler } from '../../shared/AnimationScheduler';
import { AudioEngineService } from '../services/AudioEngineService';
import { ProjectStorageService } from '../services/ProjectStorageService';
import { SceneExtractor } from '../services/SceneExtractor';
import { QuickExportService } from '../services/QuickExportService';

export default function StudioPage() {
  const [project, setProject] = useState<Project>({
    id: 'default-project',
    name: 'CPU vs GPU — Tech Explainer',
    aspectRatio: '9:16',
    fps: 30,
    quality: 'high',
    htmlCode: '',
    scenes: [],
    audioSettings: {
      voiceoverVolume: 1.0,
      musicVolume: 0.3,
      masterVolume: 1.0,
      musicFadeIn: 1.0,
      musicFadeOut: 2.0,
      musicLoop: true,
      ambientSynthEnabled: true,
      ambientPreset: 'documentary',
      voiceSpeed: 1.0,
      voicePitch: 1.0,
      voiceVolume: 1.0,
      neuralVoiceId: NEURAL_VOICES[0].id
    },
    captionSettings: DEFAULT_CAPTION_SETTINGS,
    createdAt: Date.now(),
    updatedAt: Date.now()
  });

  // Separate previewHtml so typing in Monaco doesn't reload iframe on every keystroke
  const [previewHtml, setPreviewHtml] = useState<string>('');
  const [previewReloadKey, setPreviewReloadKey] = useState<number>(0);

  const [activeTab, setActiveTab] = useState<'editor' | 'inspector' | 'audio'>('editor');
  const [activeSceneId, setActiveSceneId] = useState<string | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(false);
  const [isSaved, setIsSaved] = useState<boolean>(true);
  const [validationError, setValidationError] = useState<string | undefined>(undefined);

  // Bridge compatibility reporting
  const [isDeterministic, setIsDeterministic] = useState<boolean>(true);
  const [compatWarnings, setCompatWarnings] = useState<string[]>([]);

  // Playback & Animation Engine State
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1.0);
  const [isMuted, setIsMuted] = useState<boolean>(false);

  // Export Modal State
  const [isExportOpen, setIsExportOpen] = useState<boolean>(false);
  const [exportMode, setExportMode] = useState<'quick' | 'studio'>('quick');
  const [renderProgress, setRenderProgress] = useState<RenderProgress | null>(null);
  const [exportedVideoUrl, setExportedVideoUrl] = useState<string | null>(null);
  const [exportFilename, setExportFilename] = useState<string>('renderframe-export.mp4');
  const [activeJobId, setActiveJobId] = useState<string | null>(null);

  // Service Refs & Fresh State Refs (prevent stale closures in scheduler callbacks)
  const schedulerRef = useRef<AnimationScheduler | null>(null);
  const audioEngineRef = useRef<AudioEngineService | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const jsonImportRef = useRef<HTMLInputElement>(null);
  const eventSourceRef = useRef<EventSource | null>(null);
  const quickExportAbortRef = useRef<AbortController | null>(null);

  const totalDuration = project.scenes.reduce((sum, s) => sum + (Number(s.duration) || 0), 0) || 10;

  const scenesRef = useRef<Scene[]>(project.scenes);
  const totalDurationRef = useRef<number>(totalDuration);
  const playbackRateRef = useRef<number>(playbackRate);
  const fpsRef = useRef<number>(project.fps);

  useEffect(() => {
    scenesRef.current = project.scenes;
  }, [project.scenes]);

  useEffect(() => {
    totalDurationRef.current = totalDuration;
  }, [totalDuration]);

  useEffect(() => {
    playbackRateRef.current = playbackRate;
    audioEngineRef.current?.setPlaybackRate(playbackRate);
  }, [playbackRate]);

  useEffect(() => {
    fpsRef.current = project.fps;
    iframeRef.current?.contentWindow?.postMessage({ type: 'STUDIO_SET_FPS', fps: project.fps }, '*');
  }, [project.fps]);

  // Initialize AnimationScheduler & AudioEngine once
  useEffect(() => {
    const scheduler = new AnimationScheduler(project.fps, totalDuration);
    schedulerRef.current = scheduler;

    const audioEngine = new AudioEngineService(project.audioSettings);
    audioEngineRef.current = audioEngine;

    scheduler.onFrame((time) => {
      setCurrentTime(time);
      if (iframeRef.current?.contentWindow) {
        iframeRef.current.contentWindow.postMessage({ type: 'STUDIO_SEEK', time }, '*');
      }
      audioEngine.onPlaybackTick(time, scenesRef.current, playbackRateRef.current);
    });

    scheduler.onStateChange((playing, time) => {
      setIsPlaying(playing);
      setCurrentTime(time);
      if (playing) {
        iframeRef.current?.contentWindow?.postMessage({ type: 'STUDIO_SET_DETERMINISTIC', enabled: true }, '*');
        iframeRef.current?.contentWindow?.postMessage({ type: 'STUDIO_SET_FPS', fps: fpsRef.current }, '*');
        audioEngine.play(time, scenesRef.current, totalDurationRef.current, playbackRateRef.current, true);
      } else {
        audioEngine.pause();
      }
    });

    scheduler.onEnded(() => {
      setIsPlaying(false);
      audioEngine.stop();
    });

    return () => {
      scheduler.destroy();
      audioEngine.destroy();
    };
  }, []);

  // Keep scheduler & preview iframe synced with project duration, scenes, fps & playbackRate
  useEffect(() => {
    if (schedulerRef.current) {
      schedulerRef.current.setDuration(totalDuration);
      schedulerRef.current.setFps(project.fps);
      schedulerRef.current.setPlaybackRate(playbackRate);
    }
    if (iframeRef.current?.contentWindow && project.scenes.length > 0) {
      iframeRef.current.contentWindow.postMessage(
        { type: 'STUDIO_SET_SCENES', scenes: project.scenes },
        '*'
      );
    }
  }, [totalDuration, project.scenes, project.fps, playbackRate]);

  // Load starter template or restore previous project from IndexedDB on mount
  useEffect(() => {
    const initProject = async () => {
      const saved = await ProjectStorageService.loadLastProject();
      if (saved && saved.htmlCode) {
        setProject(saved);
        setPreviewHtml(saved.htmlCode);
        if (saved.scenes && saved.scenes.length > 0) {
          setActiveSceneId(saved.scenes[0].id);
        }
        audioEngineRef.current?.updateSettings(saved.audioSettings);
        audioEngineRef.current?.restoreProjectAudio(saved.scenes || [], saved.audioSettings?.musicUrl);
        return;
      }

      try {
        let res = await fetch('/api/template/cpu-vs-gpu');
        if (!res.ok) {
          res = await fetch('/templates/cpu-vs-gpu.html');
        }
        if (res.ok) {
          const html = await res.text();
          loadTemplateCode(html);
        }
      } catch (err) {
        try {
          const fallbackRes = await fetch('/templates/cpu-vs-gpu.html');
          if (fallbackRes.ok) {
            const html = await fallbackRes.text();
            loadTemplateCode(html);
          }
        } catch (e) {
          console.warn('Could not fetch starter template', e);
        }
      }
    };

    initProject();
  }, []);

  const loadTemplateCode = (html: string) => {
    const extraction = SceneExtractor.extractScenes(html);
    setProject((prev) => ({
      ...prev,
      htmlCode: html,
      scenes: extraction.scenes,
      updatedAt: Date.now()
    }));
    setPreviewHtml(html);
    setPreviewReloadKey((k) => k + 1);
    if (extraction.scenes.length > 0) {
      setActiveSceneId(extraction.scenes[0].id);
    }
    setValidationError(extraction.error);
    setHasUnsavedChanges(false);
    schedulerRef.current?.stop();
  };

  // Debounced auto-save to IndexedDB
  useEffect(() => {
    if (!project.htmlCode) return;
    setIsSaved(false);
    const timer = setTimeout(() => {
      ProjectStorageService.saveProject(project).then(() => {
        setIsSaved(true);
      });
    }, 1000);

    return () => clearTimeout(timer);
  }, [project]);

  // Listen to messages from Preview iframe (STUDIO_READY / STUDIO_METADATA)
  useEffect(() => {
    const handleWindowMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'STUDIO_READY' || data.type === 'STUDIO_METADATA') {
        if (data.compatibility) {
          setIsDeterministic(!!data.compatibility.isDeterministic);
          setCompatWarnings(data.compatibility.warnings || []);
        }
        // Sync current scene durations & initial frame once iframe bridge signals readiness
        if (scenesRef.current.length > 0) {
          iframeRef.current?.contentWindow?.postMessage({ type: 'STUDIO_SET_SCENES', scenes: scenesRef.current }, '*');
        }
        iframeRef.current?.contentWindow?.postMessage({ type: 'STUDIO_SET_FPS', fps: fpsRef.current }, '*');
        iframeRef.current?.contentWindow?.postMessage({ type: 'STUDIO_SEEK', time: schedulerRef.current?.currentTime || 0 }, '*');
      }
    };

    window.addEventListener('message', handleWindowMessage);
    return () => window.removeEventListener('message', handleWindowMessage);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.closest('.monaco-editor')) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.code === 'Escape') {
        handleStop();
      } else if (e.code === 'Home') {
        handleReplay();
      } else if (e.code === 'ArrowLeft') {
        handleStepFrame('prev');
      } else if (e.code === 'ArrowRight') {
        handleStepFrame('next');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  // Transport Handlers
  const handleTogglePlay = () => {
    if (!schedulerRef.current) return;
    if (isPlaying) {
      schedulerRef.current.pause();
    } else {
      schedulerRef.current.play();
    }
  };

  const handleStop = () => {
    schedulerRef.current?.stop();
    audioEngineRef.current?.stop();
  };

  const handleReplay = () => {
    schedulerRef.current?.replay();
  };

  const handleSeek = (seconds: number) => {
    schedulerRef.current?.seek(seconds);
    audioEngineRef.current?.seek(seconds, project.scenes, totalDuration, playbackRate);
  };

  const handleStepFrame = (direction: 'prev' | 'next') => {
    const delta = (1 / project.fps) * (direction === 'next' ? 1 : -1);
    handleSeek(Math.max(0, Math.min(totalDuration, currentTime + delta)));
  };

  const handleToggleMute = () => {
    const nextMute = !isMuted;
    setIsMuted(nextMute);
    audioEngineRef.current?.setMuted(nextMute);
  };

  // Code Editor Handlers
  const handleCodeChange = (newCode: string | undefined) => {
    const code = newCode || '';
    setProject((prev) => ({ ...prev, htmlCode: code }));
    setHasUnsavedChanges(true);
  };

  const handleSaveAndRun = () => {
    const extraction = SceneExtractor.extractScenes(project.htmlCode);
    setProject((prev) => ({
      ...prev,
      scenes: extraction.scenes.length > 0 ? extraction.scenes : prev.scenes,
      updatedAt: Date.now()
    }));
    setValidationError(extraction.error);
    setHasUnsavedChanges(false);
    setPreviewHtml(project.htmlCode);
    setPreviewReloadKey((k) => k + 1);
    handleStop();
  };

  const handleResetTemplate = async () => {
    try {
      let res = await fetch('/api/template/cpu-vs-gpu');
      if (!res.ok) {
        res = await fetch('/templates/cpu-vs-gpu.html');
      }
      if (res.ok) {
        const html = await res.text();
        loadTemplateCode(html);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleUploadHtml = (file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const content = e.target?.result as string;
      if (content) {
        loadTemplateCode(content);
      }
    };
    reader.readAsText(file);
  };

  // Scene Inspector Handlers
  const handleUpdateScene = (sceneId: string, updates: Partial<Scene>) => {
    setProject((prev) => {
      const updatedScenes = prev.scenes.map((s) => (s.id === sceneId ? { ...s, ...updates } : s));
      const targetScene = prev.scenes.find((s) => s.id === sceneId);

      let updatedCode = prev.htmlCode;
      if (targetScene) {
        updatedCode = SceneExtractor.updateSceneInCode(prev.htmlCode, targetScene.number, updates);
      }

      return {
        ...prev,
        scenes: updatedScenes,
        htmlCode: updatedCode,
        updatedAt: Date.now()
      };
    });
  };

  const handleAddScene = () => {
    setProject((prev) => {
      const newIndex = prev.scenes.length + 1;
      const newScene: Scene = {
        id: `scene-${Date.now()}`,
        number: newIndex,
        title: `Scene ${newIndex}`,
        duration: 5,
        vo: ''
      };
      return {
        ...prev,
        scenes: [...prev.scenes, newScene]
      };
    });
  };

  const handleDeleteScene = (sceneId: string) => {
    setProject((prev) => {
      const filtered = prev.scenes.filter((s) => s.id !== sceneId).map((s, idx) => ({ ...s, number: idx + 1 }));
      return {
        ...prev,
        scenes: filtered
      };
    });
  };

  const handleDuplicateScene = (sceneId: string) => {
    const source = project.scenes.find((s) => s.id === sceneId);
    if (!source) return;
    const duplicated: Scene = {
      ...source,
      id: `scene-${Date.now()}`,
      title: `${source.title} (Copy)`,
      number: project.scenes.length + 1
    };
    setProject((prev) => ({
      ...prev,
      scenes: [...prev.scenes, duplicated]
    }));
  };

  const handleReorderScene = (index: number, direction: 'up' | 'down') => {
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= project.scenes.length) return;

    setProject((prev) => {
      const items = [...prev.scenes];
      const temp = items[index];
      items[index] = items[targetIdx];
      items[targetIdx] = temp;
      const renumbered = items.map((s, i) => ({ ...s, number: i + 1 }));
      return { ...prev, scenes: renumbered };
    });
  };

  const handlePreviewScene = (sceneId: string) => {
    let accumulated = 0;
    for (const sc of project.scenes) {
      if (sc.id === sceneId) {
        handleSeek(accumulated);
        break;
      }
      accumulated += sc.duration;
    }
  };

  const handleUploadSceneAudio = async (sceneId: string, file: File) => {
    const buffer = await file.arrayBuffer();
    let audioDuration: number | undefined;
    if (audioEngineRef.current) {
      audioDuration = await audioEngineRef.current.setSceneAudio(sceneId, buffer);
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const currentScene = scenesRef.current.find((s) => s.id === sceneId);
      const updates: Partial<Scene> = {
        audioUrl: dataUrl,
        audioFileName: file.name,
        audioDuration,
        voiceId: undefined
      };
      // Automatically extend scene duration if uploaded voice audio is longer so it won't be cut off
      if (audioDuration && currentScene && audioDuration > currentScene.duration) {
        updates.duration = Number((audioDuration + 0.4).toFixed(1));
      }
      handleUpdateScene(sceneId, updates);
    };
    reader.readAsDataURL(file);
  };

  const handleSynthesizeVoiceover = async (sceneId: string, text: string, voiceId?: string): Promise<{ dataUrl: string; duration: number }> => {
    const chosenVoice = voiceId || project.audioSettings.neuralVoiceId || NEURAL_VOICES[0].id;
    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text,
        voice: chosenVoice,
        speed: project.audioSettings.voiceSpeed || 1.0
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.audioDataUrl) {
      throw new Error(data.message || data.error || 'Voice generation failed.');
    }

    // Load generated MP3 into AudioEngine & Scene
    const base64 = data.audioDataUrl.split(',')[1];
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

    const audioDuration = (await audioEngineRef.current?.setSceneAudio(sceneId, bytes.buffer)) || 0;
    const personName = getVoiceDisplayName(chosenVoice);

    setProject((prev) => {
      let updatedCode = prev.htmlCode;
      const updatedScenes = prev.scenes.map((sc) => {
        if (sc.id !== sceneId) return sc;
        const newDur = audioDuration && audioDuration > sc.duration
          ? Number((audioDuration + 0.4).toFixed(1))
          : sc.duration;
        updatedCode = SceneExtractor.updateSceneInCode(updatedCode, sc.number, { duration: newDur });
        return {
          ...sc,
          audioUrl: data.audioDataUrl,
          audioFileName: `Voice: ${personName}`,
          audioDuration,
          voiceId: chosenVoice,
          duration: newDur
        };
      });
      return {
        ...prev,
        scenes: updatedScenes,
        htmlCode: updatedCode,
        updatedAt: Date.now()
      };
    });

    return { dataUrl: data.audioDataUrl, duration: audioDuration };
  };

  const handleGenerateAllVoices = async (
    voiceId: string = NEURAL_VOICES[0].id,
    onStep?: (idx: number, total: number, title: string) => void,
    forceReplaceAll: boolean = false
  ): Promise<Scene[]> => {
    const currentScenes = [...scenesRef.current];
    const nextScenes: Scene[] = [];
    let updatedCode = project.htmlCode;
    const failedScenes: string[] = [];

    for (let i = 0; i < currentScenes.length; i++) {
      const sc = currentScenes[i];
      if (!sc.vo || !sc.vo.trim()) {
        nextScenes.push(sc);
        continue;
      }

      // Skip scenes that already have decoded audio unless forceReplaceAll is true
      if (!forceReplaceAll && sc.audioUrl && audioEngineRef.current?.hasSceneBuffer(sc.id)) {
        const newDur = sc.audioDuration && sc.audioDuration > sc.duration
          ? Number((sc.audioDuration + 0.4).toFixed(1))
          : sc.duration;
        nextScenes.push({ ...sc, duration: newDur });
        continue;
      }

      if (onStep) onStep(i + 1, currentScenes.length, sc.title);

      // When replacing all scenes, ALWAYS apply the newly chosen person voiceId
      const targetVoice = forceReplaceAll ? voiceId : (sc.voiceId || voiceId);

      try {
        const res = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: sc.vo,
            voice: targetVoice,
            speed: project.audioSettings.voiceSpeed || 1.0
          })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.audioDataUrl) {
          throw new Error(data.message || data.error || 'Voice generation failed');
        }

        const base64 = data.audioDataUrl.split(',')[1];
        const binary = atob(base64);
        const bytes = new Uint8Array(binary.length);
        for (let b = 0; b < binary.length; b++) bytes[b] = binary.charCodeAt(b);

        const audioDuration = (await audioEngineRef.current?.setSceneAudio(sc.id, bytes.buffer)) || sc.duration;
        const fittedDuration = Number(Math.max(sc.duration, audioDuration + 0.4).toFixed(1));
        updatedCode = SceneExtractor.updateSceneInCode(updatedCode, sc.number, { duration: fittedDuration });

        nextScenes.push({
          ...sc,
          audioUrl: data.audioDataUrl,
          audioFileName: `Voice: ${getVoiceDisplayName(targetVoice)}`,
          audioDuration,
          duration: fittedDuration,
          voiceId: targetVoice
        });
      } catch (err) {
        failedScenes.push(`Scene ${sc.number} (${sc.title})`);
        nextScenes.push(sc);
      }
    }

    setProject((prev) => ({
      ...prev,
      scenes: nextScenes,
      htmlCode: updatedCode,
      updatedAt: Date.now()
    }));

    if (failedScenes.length > 0) {
      throw new Error(`Could not generate voice for: ${failedScenes.join(', ')}. Please retry.`);
    }

    return nextScenes;
  };

  const handleUpdateCaptionSettings = (updates: Partial<CaptionSettings>) => {
    setProject((prev) => ({
      ...prev,
      captionSettings: { ...(prev.captionSettings || DEFAULT_CAPTION_SETTINGS), ...updates },
      updatedAt: Date.now()
    }));
  };

  const handleAutoFitAllToAudio = () => {
    const speed = Math.max(0.5, project.audioSettings.voiceSpeed || 1.0);
    setProject((prev) => {
      let updatedCode = prev.htmlCode;
      const updatedScenes = prev.scenes.map((sc) => {
        let targetSec = sc.audioDuration;
        if (!targetSec && sc.vo && sc.vo.trim()) {
          const words = sc.vo.trim().split(/\s+/).filter(Boolean).length;
          targetSec = (words / 2.4) / speed + 0.5;
        }
        if (targetSec && targetSec > 0) {
          const newDur = Number(Math.max(1.5, targetSec + 0.4).toFixed(1));
          updatedCode = SceneExtractor.updateSceneInCode(updatedCode, sc.number, { duration: newDur });
          return { ...sc, duration: newDur };
        }
        return sc;
      });
      return {
        ...prev,
        scenes: updatedScenes,
        htmlCode: updatedCode,
        updatedAt: Date.now()
      };
    });
  };

  // Audio Studio Handlers
  const handleUpdateAudioSettings = (updates: Partial<AudioSettings>) => {
    setProject((prev) => {
      const nextSettings = { ...prev.audioSettings, ...updates };
      audioEngineRef.current?.updateSettings(nextSettings);
      return { ...prev, audioSettings: nextSettings };
    });
  };

  const handleUploadBgm = async (file: File) => {
    const buffer = await file.arrayBuffer();
    if (audioEngineRef.current) {
      await audioEngineRef.current.setBackgroundMusic(buffer);
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      handleUpdateAudioSettings({ musicUrl: dataUrl, musicFileName: file.name });
    };
    reader.readAsDataURL(file);
  };

  // Quick Export (Client-Side Deterministic Frame-Driven Compositor + MediaRecorder)
  const handleQuickExport = async () => {
    const iframe = iframeRef.current;
    if (!iframe?.contentWindow) {
      alert('Preview frame is not loaded yet.');
      return;
    }

    handleStop();

    // Ensure latest code is loaded in preview before recording
    if (hasUnsavedChanges) {
      handleSaveAndRun();
      await new Promise((r) => setTimeout(r, 300));
    }

    const res = RESOLUTIONS[project.aspectRatio];
    const codec = QuickExportService.getBestSupportedCodec();

    setExportMode('quick');
    setExportedVideoUrl(null);
    setActiveJobId(null);
    setExportFilename(`renderframe-quick-export.${codec.extension}`);
    setIsExportOpen(true);

    const totalFrames = Math.max(1, Math.round(totalDuration * project.fps));
    setRenderProgress({
      jobId: 'client-quick-export',
      progress: 0,
      phase: codec.isNativeMp4
        ? `Preparing native ${codec.label}...`
        : `Browser lacks native MP4 MediaRecorder; exporting genuine ${codec.label}`,
      status: 'capturing_frames',
      totalFrames,
      capturedFrames: 0,
      fps: project.fps,
      outputResolution: `${res.width} × ${res.height}`
    });

    const abortController = new AbortController();
    quickExportAbortRef.current = abortController;

    // Auto-generate free neural voices for any scene with VO text that lacks a decoded audio clip
    let activeScenes = project.scenes;
    const needsVoice = activeScenes.some(
      (sc) => sc.vo && sc.vo.trim().length > 0 && !audioEngineRef.current?.hasSceneBuffer(sc.id)
    );
    if (needsVoice) {
      setRenderProgress({
        jobId: 'client-quick-export',
        progress: 2,
        phase: 'Generating free neural voiceovers for scenes...',
        status: 'preparing',
        totalFrames,
        capturedFrames: 0,
        fps: project.fps,
        outputResolution: `${res.width} × ${res.height}`
      });
      try {
        const activeVoice = project.audioSettings.neuralVoiceId || NEURAL_VOICES[0].id;
        activeScenes = await handleGenerateAllVoices(activeVoice, (idx, total, title) => {
          setRenderProgress((prev) =>
            prev
              ? {
                  ...prev,
                  progress: Math.round(2 + (idx / Math.max(1, total)) * 10),
                  phase: `Generating free neural voice (${idx}/${total}: ${title})...`
                }
              : null
          );
        }, false);
        iframe.contentWindow?.postMessage({ type: 'STUDIO_SET_SCENES', scenes: activeScenes }, '*');
      } catch (ttsErr) {
        console.warn('[QuickExport] Free neural TTS unavailable, exporting with music/existing audio:', ttsErr);
      }
    }

    if (abortController.signal.aborted) {
      quickExportAbortRef.current = null;
      return;
    }

    const activeTotalDuration = activeScenes.reduce((sum, s) => sum + (Number(s.duration) || 0), 0) || totalDuration;
    const activeTotalFrames = Math.max(1, Math.round(activeTotalDuration * project.fps));

    // Start Web Audio mixer at 1x speed (without SpeechSynthesis) so voice + music are captured cleanly
    audioEngineRef.current?.play(0, activeScenes, activeTotalDuration, 1.0, false);

    try {
      const result = await QuickExportService.recordAnimation({
        iframe,
        width: res.width,
        height: res.height,
        audioStreamNode: audioEngineRef.current?.getMasterOutputNode(),
        audioContext: audioEngineRef.current?.getContext(),
        durationSeconds: activeTotalDuration,
        fps: project.fps,
        scenes: activeScenes,
        captionSettings: project.captionSettings || DEFAULT_CAPTION_SETTINGS,
        signal: abortController.signal,
        onProgress: (percent, captured, total, estRem) => {
          setRenderProgress((prev) =>
            prev
              ? {
                  ...prev,
                  progress: Math.max(12, percent),
                  capturedFrames: captured,
                  totalFrames: activeTotalFrames,
                  estimatedRemainingSec: estRem,
                  phase: `Recording frame ${captured} / ${total} (${codec.extension.toUpperCase()})`
                }
              : null
          );
        },
        onStatusChange: (statusText) => {
          setRenderProgress((prev) => (prev ? { ...prev, phase: statusText } : null));
        }
      });

      audioEngineRef.current?.stop();
      setExportedVideoUrl(result.url);
      setRenderProgress({
        jobId: 'client-quick-export',
        progress: 100,
        phase: `Export Complete (${result.codec.label})`,
        status: 'completed',
        fileSizeBytes: result.blob.size,
        renderDurationMs: result.durationMs,
        outputResolution: `${res.width} × ${res.height}`
      });
    } catch (err: any) {
      audioEngineRef.current?.stop();
      const cancelled = abortController.signal.aborted;
      setRenderProgress({
        jobId: 'client-quick-export',
        progress: 0,
        phase: cancelled ? 'Cancelled by user' : 'Recording Error',
        status: cancelled ? 'cancelled' : 'failed',
        error: cancelled ? undefined : err.message
      });
    } finally {
      quickExportAbortRef.current = null;
    }
  };

  // Studio Render MP4 (Server-side Playwright + FFmpeg)
  const handleStudioRender = async (overrideScenes?: Scene[]) => {
    handleStop();
    const codeToRender = hasUnsavedChanges ? project.htmlCode : previewHtml || project.htmlCode;
    if (hasUnsavedChanges) {
      handleSaveAndRun();
    }

    let activeScenes = overrideScenes || project.scenes;

    setExportMode('studio');
    setExportedVideoUrl(null);
    setIsExportOpen(true);
    setExportFilename(`renderframe-reels-${project.aspectRatio.replace(':', 'x')}.mp4`);

    // Automatically generate free neural voices if any scene has VO text without audio yet
    if (!overrideScenes) {
      const needsVoice = activeScenes.some((sc) => sc.vo && sc.vo.trim().length > 0 && !sc.audioUrl);
      if (needsVoice) {
        setRenderProgress({
          jobId: 'initiating',
          progress: 2,
          phase: 'Generating free neural voiceovers for scenes...',
          status: 'preparing',
          outputResolution: `${RESOLUTIONS[project.aspectRatio].width} × ${RESOLUTIONS[project.aspectRatio].height}`,
          fps: project.fps
        });
        try {
          const activeVoice = project.audioSettings.neuralVoiceId || NEURAL_VOICES[0].id;
          activeScenes = await handleGenerateAllVoices(activeVoice, (idx, total, title) => {
            setRenderProgress((prev) =>
              prev
                ? {
                    ...prev,
                    progress: Math.round(2 + (idx / Math.max(1, total)) * 8),
                    phase: `Generating free neural voice (${idx}/${total}: ${title})...`
                  }
                : null
            );
          }, false);
        } catch (ttsErr) {
          console.warn('[StudioRender] Free neural TTS unavailable, proceeding with existing audio:', ttsErr);
        }
      }
    }

    setRenderProgress({
      jobId: 'initiating',
      progress: 5,
      phase: 'Submitting render job to server...',
      status: 'queued',
      outputResolution: `${RESOLUTIONS[project.aspectRatio].width} × ${RESOLUTIONS[project.aspectRatio].height}`,
      fps: project.fps
    });

    try {
      const res = await fetch('/api/render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          htmlCode: codeToRender,
          width: RESOLUTIONS[project.aspectRatio].width,
          height: RESOLUTIONS[project.aspectRatio].height,
          fps: project.fps,
          quality: project.quality,
          audioSettings: project.audioSettings,
          captionSettings: project.captionSettings || DEFAULT_CAPTION_SETTINGS,
          scenes: activeScenes
        })
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || `Server returned ${res.status}`);
      }

      const { jobId } = await res.json();
      setActiveJobId(jobId);

      if (eventSourceRef.current) {
        eventSourceRef.current.close();
      }

      const eventSource = new EventSource(`/api/render/${jobId}/progress`);
      eventSourceRef.current = eventSource;

      eventSource.onmessage = (event) => {
        try {
          const progress: RenderProgress = JSON.parse(event.data);
          setRenderProgress(progress);

          if (progress.status === 'completed') {
            eventSource.close();
            setExportedVideoUrl(`/api/render/${jobId}/download`);
          } else if (progress.status === 'failed' || progress.status === 'cancelled') {
            eventSource.close();
          }
        } catch (e) {}
      };

      eventSource.onerror = () => {
        eventSource.close();
        const pollInterval = setInterval(async () => {
          try {
            const statusRes = await fetch(`/api/render/${jobId}/status`);
            if (statusRes.ok) {
              const p: RenderProgress = await statusRes.json();
              setRenderProgress(p);
              if (p.status === 'completed') {
                clearInterval(pollInterval);
                setExportedVideoUrl(`/api/render/${jobId}/download`);
              } else if (p.status === 'failed' || p.status === 'cancelled') {
                clearInterval(pollInterval);
              }
            }
          } catch (e) {}
        }, 1000);
      };
    } catch (err: any) {
      setRenderProgress({
        jobId: 'failed',
        progress: 0,
        phase: 'Submission failed',
        status: 'failed',
        error: err.message
      });
    }
  };

  // 1-Click Pipeline: Generate Neural Voices -> Auto-Fit Video Length -> Render H.264 MP4 with Captions
  const handleAutoVoiceAndRender = async () => {
    handleStop();
    setExportMode('studio');
    setExportedVideoUrl(null);
    setIsExportOpen(true);
    setExportFilename(`renderframe-reels-${project.aspectRatio.replace(':', 'x')}.mp4`);

    setRenderProgress({
      jobId: 'auto-voice-pipeline',
      progress: 3,
      phase: 'Step 1/3: Generating neural voiceovers for scenes...',
      status: 'preparing',
      outputResolution: `${RESOLUTIONS[project.aspectRatio].width} × ${RESOLUTIONS[project.aspectRatio].height}`,
      fps: project.fps
    });

    try {
      const selectedVoice = project.audioSettings.neuralVoiceId || NEURAL_VOICES[0].id;
      const voicedScenes = await handleGenerateAllVoices(selectedVoice, (idx, total, title) => {
        setRenderProgress((prev) =>
          prev
            ? {
                ...prev,
                progress: Math.round(3 + (idx / Math.max(1, total)) * 12),
                phase: `Step 1/3: Generating neural voice (${idx}/${total}: ${title})...`
              }
            : null
        );
      });

      await handleStudioRender(voicedScenes);
    } catch (err: any) {
      setRenderProgress({
        jobId: 'auto-voice-failed',
        progress: 0,
        phase: 'Auto-Voice pipeline failed',
        status: 'failed',
        error: err?.message || 'Could not complete Auto-Voice pipeline'
      });
    }
  };

  const handleCancelRender = () => {
    if (exportMode === 'quick' && quickExportAbortRef.current) {
      quickExportAbortRef.current.abort();
      return;
    }
    if (activeJobId) {
      fetch(`/api/render/${activeJobId}/cancel`, { method: 'POST' }).catch(() => {});
    }
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
    }
  };

  const handleExportProjectJSON = () => {
    ProjectStorageService.exportProjectJSON(project);
  };

  const handleImportProjectJSON = () => {
    jsonImportRef.current?.click();
  };

  const handleFileImported = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      try {
        const imported = await ProjectStorageService.importProjectJSON(file);
        setProject(imported);
        setPreviewHtml(imported.htmlCode);
        setPreviewReloadKey((k) => k + 1);
        if (imported.scenes?.length > 0) {
          setActiveSceneId(imported.scenes[0].id);
        }
        audioEngineRef.current?.restoreProjectAudio(imported.scenes || [], imported.audioSettings?.musicUrl);
      } catch (err: any) {
        alert(`Failed to import project: ${err.message}`);
      }
    }
  };

  return (
    <div className="flex-1 flex flex-col h-screen w-screen overflow-hidden bg-studio-bg text-studio-text">
      <input
        type="file"
        ref={jsonImportRef}
        onChange={handleFileImported}
        accept=".json"
        className="hidden"
      />

      {/* Top Navigation Bar */}
      <TopBar
        projectName={project.name}
        onProjectNameChange={(name) => setProject((p) => ({ ...p, name }))}
        aspectRatio={project.aspectRatio}
        onAspectRatioChange={(aspectRatio) => setProject((p) => ({ ...p, aspectRatio }))}
        fps={project.fps}
        onFpsChange={(fps) => setProject((p) => ({ ...p, fps }))}
        quality={project.quality}
        onQualityChange={(quality) => setProject((p) => ({ ...p, quality }))}
        onRunPreview={handleSaveAndRun}
        onQuickExport={handleQuickExport}
        onStudioRender={() => handleStudioRender()}
        onAutoVoiceAndRender={handleAutoVoiceAndRender}
        onExportProjectJSON={handleExportProjectJSON}
        onImportProjectJSON={handleImportProjectJSON}
        onResetTemplate={handleResetTemplate}
        isSaved={isSaved}
      />

      {/* Main Studio Workspace: Left Panel (45%) & Right Panel (55%) */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Unified Left Panel */}
        <div className="w-[45%] min-w-[360px] h-full flex flex-col bg-studio-panel border-r border-studio-border">
          {/* Persistent Tab Bar */}
          <div className="h-11 bg-studio-panelSecondary border-b border-studio-border flex items-center px-3 space-x-1 flex-shrink-0">
            <button
              onClick={() => setActiveTab('editor')}
              className={`flex items-center space-x-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                activeTab === 'editor'
                  ? 'bg-studio-panel text-studio-primary border border-studio-border shadow-sm'
                  : 'text-studio-textSecondary hover:text-studio-text hover:bg-studio-panel/50'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>Code Editor</span>
              {hasUnsavedChanges && (
                <span className="w-1.5 h-1.5 rounded-full bg-studio-accent animate-pulse" title="Unsaved changes" />
              )}
            </button>

            <button
              onClick={() => setActiveTab('inspector')}
              className={`flex items-center space-x-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                activeTab === 'inspector'
                  ? 'bg-studio-panel text-studio-primary border border-studio-border shadow-sm'
                  : 'text-studio-textSecondary hover:text-studio-text hover:bg-studio-panel/50'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Scene Inspector</span>
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-studio-border text-studio-textSecondary">
                {project.scenes.length}
              </span>
            </button>

            <button
              onClick={() => setActiveTab('audio')}
              className={`flex items-center space-x-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                activeTab === 'audio'
                  ? 'bg-studio-panel text-studio-primary border border-studio-border shadow-sm'
                  : 'text-studio-textSecondary hover:text-studio-text hover:bg-studio-panel/50'
              }`}
            >
              <Music className="w-3.5 h-3.5" />
              <span>Audio Studio</span>
            </button>
          </div>

          {/* Keep CodeEditor mounted so Monaco state is preserved across tab switches */}
          <div className={activeTab === 'editor' ? 'flex-1 min-h-0 flex flex-col' : 'hidden'}>
            <CodeEditor
              code={project.htmlCode}
              aspectRatio={project.aspectRatio}
              onChange={handleCodeChange}
              onSave={handleSaveAndRun}
              onResetTemplate={handleResetTemplate}
              onUploadHtml={handleUploadHtml}
              hasUnsavedChanges={hasUnsavedChanges}
            />
          </div>

          {activeTab === 'inspector' && (
            <div className="flex-1 min-h-0 overflow-hidden">
              <SceneInspector
                scenes={project.scenes}
                activeSceneId={activeSceneId}
                onSelectScene={(id) => {
                  setActiveSceneId(id);
                  handlePreviewScene(id);
                }}
                onUpdateScene={handleUpdateScene}
                onAddScene={handleAddScene}
                onDeleteScene={handleDeleteScene}
                onDuplicateScene={handleDuplicateScene}
                onReorderScene={handleReorderScene}
                onPreviewScene={handlePreviewScene}
                onUploadSceneAudio={handleUploadSceneAudio}
                onSynthesizeVoiceover={async (sceneId, text, voiceId) => {
                  await handleSynthesizeVoiceover(sceneId, text, voiceId);
                }}
                onAutoFitAllToAudio={handleAutoFitAllToAudio}
                defaultVoiceId={project.audioSettings.neuralVoiceId || NEURAL_VOICES[0].id}
                voiceSpeed={project.audioSettings.voiceSpeed}
                validationError={validationError}
              />
            </div>
          )}

          {activeTab === 'audio' && (
            <div className="flex-1 min-h-0 overflow-hidden">
              <AudioStudio
                settings={project.audioSettings}
                onUpdateSettings={handleUpdateAudioSettings}
                captionSettings={project.captionSettings || DEFAULT_CAPTION_SETTINGS}
                onUpdateCaptionSettings={handleUpdateCaptionSettings}
                scenes={project.scenes}
                onUploadBgm={handleUploadBgm}
                onSynthesizeVoiceover={async (sceneId, text, voiceId) => {
                  await handleSynthesizeVoiceover(sceneId, text, voiceId);
                }}
                onGenerateAllVoices={async (voiceId, forceReplaceAll) => {
                  await handleGenerateAllVoices(voiceId, undefined, forceReplaceAll ?? true);
                }}
                isMuted={isMuted}
                onToggleMute={handleToggleMute}
              />
            </div>
          )}
        </div>

        {/* Right Panel: Live Preview Stage & Transport Controls */}
        <div className="flex-1 min-w-[400px] h-full flex flex-col overflow-hidden">
          <PreviewStage
            htmlCode={previewHtml}
            aspectRatio={project.aspectRatio}
            fps={project.fps}
            currentTime={currentTime}
            scenes={project.scenes}
            captionSettings={project.captionSettings || DEFAULT_CAPTION_SETTINGS}
            onToggleCaptions={() =>
              handleUpdateCaptionSettings({
                enabled: !(project.captionSettings?.enabled ?? true)
              })
            }
            reloadKey={previewReloadKey}
            isDeterministic={isDeterministic}
            compatibilityWarnings={compatWarnings}
            iframeRef={iframeRef}
          />

          <TransportControls
            isPlaying={isPlaying}
            onPlay={handleTogglePlay}
            onPause={handleTogglePlay}
            onStop={handleStop}
            onReplay={handleReplay}
            onStepFrame={handleStepFrame}
            currentTime={currentTime}
            totalDuration={totalDuration}
            scenes={project.scenes}
            playbackRate={playbackRate}
            onPlaybackRateChange={setPlaybackRate}
            isMuted={isMuted}
            onToggleMute={handleToggleMute}
          />
        </div>
      </div>

      {/* Multi-Track Timeline */}
      <Timeline
        currentTime={currentTime}
        totalDuration={totalDuration}
        scenes={project.scenes}
        audioSettings={project.audioSettings}
        activeSceneId={activeSceneId}
        onSeek={handleSeek}
        onSelectScene={(id) => {
          setActiveSceneId(id);
          setActiveTab('inspector');
        }}
      />

      {/* Export Progress Modal */}
      <ExportModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        exportMode={exportMode}
        progress={renderProgress}
        videoUrl={exportedVideoUrl}
        downloadFilename={exportFilename}
        onCancelRender={handleCancelRender}
      />
    </div>
  );
}
