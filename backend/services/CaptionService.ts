import fs from 'fs';
import path from 'path';
import { CaptionSettings, Scene } from '../../shared/types';

function formatAssTime(seconds: number): string {
  const s = Math.max(0, seconds);
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = Math.floor(s % 60);
  const cs = Math.floor((s % 1) * 100);
  return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

/**
 * Converts hex color (#RRGGBB) to ASS BGR hex (&H00BBGGRR)
 */
function hexToAssColor(hex: string): string {
  const clean = (hex || '#FF8A1F').replace('#', '').trim();
  if (clean.length !== 6) return '&H001F8AFF';
  const r = clean.slice(0, 2);
  const g = clean.slice(2, 4);
  const b = clean.slice(4, 6);
  return `&H00${b}${g}${r}`.toUpperCase();
}

export class CaptionService {
  /**
   * Generates a Hormozi / Reels-style word-by-word highlighted ASS subtitle file
   * from scene voiceover scripts and timestamps.
   */
  public static generateAssFile(options: {
    jobDir: string;
    scenes: Scene[];
    captionSettings: CaptionSettings;
    width: number;
    height: number;
  }): string | null {
    const { jobDir, scenes, captionSettings, width, height } = options;

    if (!captionSettings?.enabled || !scenes || scenes.length === 0) {
      return null;
    }

    const activeScenes = scenes.filter((s) => s.vo && s.vo.trim().length > 0);
    if (activeScenes.length === 0) {
      return null;
    }

    const fontSize = Math.round((captionSettings.fontSize || 58) * (width / 1080));
    const highlightAss = hexToAssColor(captionSettings.highlightColor || '#FF8A1F');
    const whiteAss = '&H00FFFFFF';
    const outlineAss = '&H00000000';
    const backAss = captionSettings.style === 'minimal' ? '&H80000000' : '&H00000000';
    const borderStyle = captionSettings.style === 'minimal' ? 3 : 1;
    const outlineWidth = captionSettings.style === 'neon' ? 4 : 6;

    // Alignment: 2 = bottom-center, 5 = middle-center, 8 = top-center
    const alignment =
      captionSettings.position === 'top' ? 8 : captionSettings.position === 'center' ? 5 : 2;

    // Keep bottom captions comfortably above Instagram Reels bottom UI bar (360px on 1920h)
    const marginV =
      captionSettings.position === 'center'
        ? 0
        : captionSettings.position === 'top'
        ? Math.round(height * 0.12)
        : Math.round(height * 0.21);

    const header = [
      '[Script Info]',
      'ScriptType: v4.00+',
      `PlayResX: ${width}`,
      `PlayResY: ${height}`,
      'WrapStyle: 2',
      'ScaledBorderAndShadow: yes',
      '',
      '[V4+ Styles]',
      'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
      `Style: ReelsCaption,Arial Black,${fontSize},${whiteAss},${highlightAss},${outlineAss},${backAss},-1,0,0,0,100,100,1,0,${borderStyle},${outlineWidth},2,${alignment},70,70,${marginV},1`,
      '',
      '[Events]',
      'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text'
    ];

    const events: string[] = [];
    let sceneStart = 0;

    for (const sc of scenes) {
      const sceneDur = Math.max(0.5, Number(sc.duration) || 0);
      const text = (sc.vo || '').trim();

      if (text.length > 0) {
        const words = text.split(/\s+/).filter(Boolean);
        // Fit spoken window to uploaded audio duration if present, otherwise 88% of scene duration
        const spokenDuration = Math.min(sceneDur, sc.audioDuration ? sc.audioDuration : sceneDur * 0.9);
        const startOffset = sceneStart + 0.08;
        const effectiveSpan = Math.max(0.4, spokenDuration - 0.12);
        const wordDur = effectiveSpan / Math.max(1, words.length);

        // Group words into 3-word Hormozi chunks
        const chunkSize = 3;
        for (let i = 0; i < words.length; i += chunkSize) {
          const chunk = words.slice(i, i + chunkSize);

          for (let j = 0; j < chunk.length; j++) {
            const globalWordIdx = i + j;
            const wStart = startOffset + globalWordIdx * wordDur;
            const wEnd = startOffset + (globalWordIdx + 1) * wordDur;

            const styledWords = chunk.map((w, k) => {
              const displayWord =
                captionSettings.style === 'hormozi' ? w.toUpperCase() : w;
              if (k === j) {
                // Highlighted active word with subtle pop
                return `{\\c${highlightAss}\\fscx112\\fscy112}${displayWord}{\\r}`;
              }
              return `{\\c${whiteAss}\\fscx100\\fscy100}${displayWord}`;
            });

            events.push(
              `Dialogue: 0,${formatAssTime(wStart)},${formatAssTime(wEnd)},ReelsCaption,,0,0,0,,${styledWords.join(' ')}`
            );
          }
        }
      }

      sceneStart += sceneDur;
    }

    if (events.length === 0) {
      return null;
    }

    const assPath = path.join(jobDir, 'captions.ass');
    fs.writeFileSync(assPath, [...header, ...events].join('\n'), 'utf8');
    return assPath;
  }
}
