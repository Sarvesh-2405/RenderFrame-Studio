'use client';

import React, { useRef, useState } from 'react';
import Editor, { OnMount, loader } from '@monaco-editor/react';
import {
  Upload,
  RotateCcw,
  Save,
  ClipboardPaste,
  Wand2,
  FileCode2,
  Sparkles,
  Check
} from 'lucide-react';
import { AspectRatio, RESOLUTIONS } from '../../shared/types';

// Use locally bundled Monaco Editor assets so it works 100% offline with zero CDN failures
if (typeof window !== 'undefined') {
  loader.config({ paths: { vs: '/monaco/vs' } });
}

interface CodeEditorProps {
  code: string;
  aspectRatio?: AspectRatio;
  onChange: (value: string | undefined) => void;
  onSave: () => void;
  onResetTemplate: () => void;
  onUploadHtml: (file: File) => void;
  hasUnsavedChanges: boolean;
}

export const CodeEditor: React.FC<CodeEditorProps> = ({
  code,
  aspectRatio = '9:16',
  onChange,
  onSave,
  onResetTemplate,
  onUploadHtml,
  hasUnsavedChanges
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const editorRef = useRef<any>(null);
  const [pasteHint, setPasteHint] = useState<string | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState<boolean>(false);

  const handleEditorDidMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;

    monaco.editor.defineTheme('renderframe-dark', {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: 'comment', foreground: '64748B', fontStyle: 'italic' },
        { token: 'keyword', foreground: '2F8CFF' },
        { token: 'string', foreground: '34D399' },
        { token: 'number', foreground: 'FF8A1F' },
        { token: 'tag', foreground: '60A5FA' },
        { token: 'attribute.name', foreground: '93C5FD' },
        { token: 'attribute.value', foreground: 'FCD34D' },
      ],
      colors: {
        'editor.background': '#0D1424',
        'editor.foreground': '#F5F7FA',
        'editorLineNumber.foreground': '#475569',
        'editorLineNumber.activeForeground': '#2F8CFF',
        'editor.lineHighlightBackground': '#151F33',
        'editorCursor.foreground': '#2F8CFF',
        'editor.selectionBackground': '#1E3A5F',
        'editorIndentGuide.background': '#1A2438',
        'editorIndentGuide.activeBackground': '#2A3B5C',
      }
    });

    monaco.editor.setTheme('renderframe-dark');

    // Ctrl+S / Cmd+S shortcut inside editor
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      onSave();
    });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadHtml(file);
      e.target.value = '';
    }
  };

  const handlePasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text && text.trim().length > 0) {
        onChange(text);
        setPasteHint('Pasted HTML! Click "Apply & Run" to preview.');
        setTimeout(() => setPasteHint(null), 3000);
      } else {
        setPasteHint('Clipboard is empty.');
        setTimeout(() => setPasteHint(null), 2000);
      }
    } catch {
      setPasteHint('Use Ctrl+V directly inside the editor.');
      setTimeout(() => setPasteHint(null), 2500);
    }
  };

  const handleFormat = () => {
    editorRef.current?.getAction('editor.action.formatDocument')?.run();
  };

  const handleCopyClaudePrompt = async () => {
    const res = RESOLUTIONS[aspectRatio];
    const safeNotes =
      aspectRatio === '9:16'
        ? 'Keep all key text & visuals inside Instagram Reels / YouTube Shorts safe margins: top >= 160px, bottom <= 1560px (leave bottom 360px clear for captions/UI), right <= 940px.'
        : `Keep all key text & visuals within comfortable 8% margins inside ${res.width}x${res.height}.`;

    const prompt = `Create a complete, single-file HTML5 Canvas animation for RenderFrame Studio.
Topic: [INSERT YOUR VIDEO TOPIC HERE]

STRICT TECHNICAL REQUIREMENTS:
1. Single self-contained HTML file with <canvas id="stage" width="${res.width}" height="${res.height}"></canvas> (${aspectRatio} aspect ratio).
2. ${safeNotes}
3. Make it visually rich (dark modern gradients, glowing effects, smooth easing, animated icons/diagrams, dynamic typography). Avoid static slides.
4. NEVER let text overflow any card or canvas boundary: always write and use a helper function \`drawWrappedText(ctx, text, x, y, maxWidth, lineHeight)\` using \`ctx.measureText()\` for any text inside cards or subtitles.
5. DO NOT use requestAnimationFrame, setInterval, setTimeout, or Math.random() inside draw() — all motion MUST be pure deterministic math from (t, globalTime) so frame-by-frame MP4 rendering is 100% repeatable.
6. Define a scenes array using this exact structure:
const scenes = [
  {
    id: "scene-1",
    number: 1,
    title: "Hook / Intro",
    duration: 5,
    vo: "Concise, punchy voiceover narration script for this scene.",
    draw: (ctx, t, globalTime) => {
      // t = seconds elapsed inside this scene (0 to duration)
      // Draw complete frame onto ${res.width}x${res.height} ctx
    }
  }
];
6. At the end of <script>, expose the RenderFrame Studio contract:
const totalDuration = scenes.reduce((s, x) => s + x.duration, 0);
window.scenes = scenes;
window.TOTAL_DURATION = totalDuration;
window.__STUDIO_ANIMATION__ = {
  duration: totalDuration,
  scenes: scenes,
  render: async function(targetCtx, time) {
    const c = targetCtx || ctx;
    const activeTotal = scenes.reduce((s, x) => s + (Number(x.duration) || 0), 0);
    const clamped = Math.max(0, Math.min(time, activeTotal));
    let elapsed = 0, active = scenes[0], sceneT = clamped;
    for (let i = 0; i < scenes.length; i++) {
      if (clamped >= elapsed && clamped < elapsed + scenes[i].duration) {
        active = scenes[i]; sceneT = clamped - elapsed; break;
      }
      elapsed += scenes[i].duration;
      if (i === scenes.length - 1) { active = scenes[i]; sceneT = scenes[i].duration; }
    }
    c.clearRect(0, 0, ${res.width}, ${res.height});
    await active.draw(c, sceneT, clamped);
  }
};
window.__STUDIO_ANIMATION__.render(ctx, 0);`;

    try {
      await navigator.clipboard.writeText(prompt);
      setCopiedPrompt(true);
      setPasteHint('Copied Claude prompt! Paste it into Claude.');
      setTimeout(() => {
        setCopiedPrompt(false);
        setPasteHint(null);
      }, 3000);
    } catch {
      setPasteHint('Clipboard blocked — allow clipboard permission.');
      setTimeout(() => setPasteHint(null), 2500);
    }
  };

  return (
    <div className="h-full flex flex-col bg-[#0D1424] overflow-hidden">
      {/* Editor Action Sub-bar */}
      <div className="h-10 bg-studio-panel/90 border-b border-studio-border px-3 flex items-center justify-between flex-shrink-0">
        <div className="flex items-center space-x-2 text-xs text-studio-textSecondary">
          <FileCode2 className="w-3.5 h-3.5 text-studio-primary" />
          <span className="font-mono text-[11px] text-studio-text">index.html</span>
          {hasUnsavedChanges && (
            <span className="px-1.5 py-0.5 rounded bg-studio-accent/15 border border-studio-accent/30 text-[10px] font-semibold text-studio-accent">
              Unsaved edits
            </span>
          )}
          {pasteHint && (
            <span className="text-[11px] text-emerald-400 font-medium">{pasteHint}</span>
          )}
        </div>

        <div className="flex items-center space-x-1.5">
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            accept=".html,.htm"
            className="hidden"
          />

          <button
            onClick={handleCopyClaudePrompt}
            title="Copy exact system prompt to paste into Claude / AI so generated HTML works 100% deterministically"
            className={`flex items-center space-x-1 px-2 py-1 text-[11px] font-semibold border rounded-md transition-all ${
              copiedPrompt
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                : 'bg-purple-500/15 hover:bg-purple-500/25 text-purple-300 border-purple-500/35'
            }`}
          >
            {copiedPrompt ? <Check className="w-3 h-3" /> : <Sparkles className="w-3 h-3" />}
            <span>{copiedPrompt ? 'Copied!' : 'Claude Prompt'}</span>
          </button>

          <button
            onClick={() => fileInputRef.current?.click()}
            title="Upload HTML file"
            className="flex items-center space-x-1 px-2 py-1 text-[11px] font-medium text-studio-textSecondary hover:text-white bg-studio-bg hover:bg-studio-panelSecondary border border-studio-border rounded-md transition-colors"
          >
            <Upload className="w-3 h-3 text-studio-primary" />
            <span>Upload HTML</span>
          </button>

          <button
            onClick={handlePasteFromClipboard}
            title="Replace editor with HTML from clipboard"
            className="hidden sm:flex items-center space-x-1 px-2 py-1 text-[11px] font-medium text-studio-textSecondary hover:text-white bg-studio-bg hover:bg-studio-panelSecondary border border-studio-border rounded-md transition-colors"
          >
            <ClipboardPaste className="w-3 h-3 text-studio-accent" />
            <span>Paste</span>
          </button>

          <button
            onClick={handleFormat}
            title="Auto-format HTML/JS code"
            className="p-1.5 text-studio-textSecondary hover:text-white hover:bg-studio-panelSecondary rounded-md transition-colors"
          >
            <Wand2 className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={onResetTemplate}
            title="Reset to starter CPU vs GPU template"
            className="p-1.5 text-studio-textSecondary hover:text-white hover:bg-studio-panelSecondary rounded-md transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={onSave}
            title="Apply code & reload preview (Ctrl+S)"
            className={`flex items-center space-x-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
              hasUnsavedChanges
                ? 'bg-studio-primary text-white hover:bg-studio-primaryHover shadow-sm'
                : 'bg-studio-panelSecondary text-studio-textSecondary hover:text-white border border-studio-border'
            }`}
          >
            <Save className="w-3 h-3" />
            <span>{hasUnsavedChanges ? 'Apply & Run' : 'Synced'}</span>
          </button>
        </div>
      </div>

      {/* Monaco Editor Canvas */}
      <div className="flex-1 min-h-0 w-full relative overflow-hidden">
        <Editor
          height="100%"
          language="html"
          value={code}
          onChange={onChange}
          onMount={handleEditorDidMount}
          loading={
            <div className="h-full w-full flex flex-col items-center justify-center bg-[#0D1424] text-studio-textSecondary text-xs space-y-2">
              <div className="w-5 h-5 border-2 border-studio-primary border-t-transparent rounded-full animate-spin" />
              <span>Initializing Code Editor...</span>
            </div>
          }
          options={{
            fontSize: 13,
            fontFamily: "'JetBrains Mono', 'Fira Code', Consolas, monospace",
            minimap: { enabled: false },
            scrollBeyondLastLine: false,
            wordWrap: 'on',
            lineNumbers: 'on',
            folding: true,
            automaticLayout: true,
            tabSize: 2,
            cursorBlinking: 'smooth',
            smoothScrolling: true,
            padding: { top: 10 },
          }}
        />
      </div>
    </div>
  );
};
