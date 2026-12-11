import { CaptionSettings, Scene } from '../../shared/types';

export interface ActiveCaptionChunk {
  words: string[];
  activeWordIndex: number;
}

/**
 * Computes the active 3-word Hormozi / Reels caption chunk and highlighted word index
 * at timestamp `timeSec`.
 */
export function getCaptionAtTime(
  timeSec: number,
  scenes: Scene[],
  captionSettings?: CaptionSettings
): ActiveCaptionChunk | null {
  if (!captionSettings?.enabled || !scenes || scenes.length === 0) {
    return null;
  }

  let sceneStart = 0;
  let activeScene: Scene | null = null;
  for (const sc of scenes) {
    const dur = Math.max(0.5, Number(sc.duration) || 0);
    if (timeSec >= sceneStart && timeSec < sceneStart + dur) {
      activeScene = sc;
      break;
    }
    sceneStart += dur;
  }

  if (!activeScene || !activeScene.vo || !activeScene.vo.trim()) {
    return null;
  }

  const sceneDur = Math.max(0.5, Number(activeScene.duration) || 0);
  const spokenDuration = Math.min(sceneDur, activeScene.audioDuration ? activeScene.audioDuration : sceneDur * 0.9);
  const localT = timeSec - sceneStart;
  const startOffset = 0.08;

  if (localT < startOffset || localT > spokenDuration) {
    return null;
  }

  const words = activeScene.vo.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;

  const effectiveSpan = Math.max(0.4, spokenDuration - 0.12);
  const progress = Math.max(0, Math.min(0.9999, (localT - startOffset) / effectiveSpan));
  const globalWordIdx = Math.floor(progress * words.length);

  const chunkSize = 3;
  const chunkStart = Math.floor(globalWordIdx / chunkSize) * chunkSize;
  const chunkWords = words.slice(chunkStart, chunkStart + chunkSize).map((w) =>
    captionSettings.style === 'hormozi' ? w.toUpperCase() : w
  );

  return {
    words: chunkWords,
    activeWordIndex: globalWordIdx - chunkStart
  };
}

/**
 * Draws word-by-word Reels captions directly onto an HTML5 Canvas (used by Quick Export).
 */
export function drawCaptionOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeSec: number,
  scenes: Scene[],
  captionSettings?: CaptionSettings
): void {
  const chunk = getCaptionAtTime(timeSec, scenes, captionSettings);
  if (!chunk || !captionSettings) return;

  const fontSize = Math.round((captionSettings.fontSize || 58) * (width / 1080));
  const highlightColor = captionSettings.highlightColor || '#FF8A1F';
  const y =
    captionSettings.position === 'top'
      ? Math.round(height * 0.16)
      : captionSettings.position === 'center'
      ? Math.round(height * 0.5)
      : Math.round(height * 0.77);

  ctx.save();
  ctx.font = `900 ${fontSize}px "Arial Black", Impact, sans-serif`;
  ctx.textBaseline = 'middle';

  const gap = Math.round(fontSize * 0.32);
  const widths = chunk.words.map((w) => ctx.measureText(w).width);
  const totalW = widths.reduce((a, b) => a + b, 0) + gap * Math.max(0, chunk.words.length - 1);

  if (captionSettings.style === 'minimal') {
    const padX = 28;
    const padY = 16;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.beginPath();
    ctx.roundRect(width / 2 - totalW / 2 - padX, y - fontSize / 2 - padY, totalW + padX * 2, fontSize + padY * 2, 16);
    ctx.fill();
  }

  let cursorX = width / 2 - totalW / 2;
  ctx.textAlign = 'left';

  for (let i = 0; i < chunk.words.length; i++) {
    const word = chunk.words[i];
    const isActive = i === chunk.activeWordIndex;
    const wWidth = widths[i];

    ctx.save();
    const centerX = cursorX + wWidth / 2;
    ctx.translate(centerX, y);
    if (isActive) {
      ctx.scale(1.12, 1.12);
    }

    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(6, Math.round(fontSize * 0.16));
    ctx.strokeStyle = '#000000';
    ctx.shadowColor = isActive && captionSettings.style === 'neon' ? highlightColor : 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = isActive && captionSettings.style === 'neon' ? 24 : 10;

    ctx.strokeText(word, -wWidth / 2, 0);
    ctx.fillStyle = isActive ? highlightColor : '#FFFFFF';
    ctx.fillText(word, -wWidth / 2, 0);
    ctx.restore();

    cursorX += wWidth + gap;
  }

  ctx.restore();
}
