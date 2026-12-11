/**
 * SceneExtractor.ts
 * Robust parser and code synchronizer for the scenes array.
 * Uses balanced bracket parsing rather than fragile single-line regex.
 */

import { Scene } from '../../shared/types';

export interface ExtractionResult {
  success: boolean;
  scenes: Scene[];
  error?: string;
}

export class SceneExtractor {
  /**
   * Extracts scenes array from HTML / JavaScript code.
   */
  public static extractScenes(code: string): ExtractionResult {
    if (!code || typeof code !== 'string') {
      return {
        success: false,
        scenes: [],
        error: 'Empty code provided'
      };
    }

    try {
      // Find where scenes array starts: 'const scenes = [', 'window.scenes = [', 'scenes = [', or 'scenes: ['
      const match = code.match(/(?:const|let|var)\s+scenes\s*=\s*\[|window\.scenes\s*=\s*\[|\bscenes\s*[:=]\s*\[/);
      if (!match || match.index === undefined) {
        return {
          success: false,
          scenes: [
            {
              id: 'scene-1',
              number: 1,
              title: 'Default Animation',
              duration: 10,
              vo: ''
            }
          ],
          error: 'No `const scenes = [...]` array found in code. Custom animation will be treated as single scene.'
        };
      }

      const startIndex = match.index + match[0].length - 1; // Position of '['
      const arrayCode = this.extractBalancedBracket(code, startIndex);

      if (!arrayCode) {
        return {
          success: false,
          scenes: [],
          error: 'Unclosed scenes array bracket'
        };
      }

      // Parse individual scene objects inside the array
      const scenes = this.parseSceneObjects(arrayCode);

      if (scenes.length === 0) {
        return {
          success: false,
          scenes: [],
          error: 'Found scenes array but could not parse any scene items'
        };
      }

      return {
        success: true,
        scenes
      };
    } catch (err: any) {
      return {
        success: false,
        scenes: [],
        error: `Scene parsing error: ${err.message}`
      };
    }
  }

  /**
   * Finds the matching closing bracket for '[' at startIndex
   */
  private static extractBalancedBracket(code: string, startIndex: number): string | null {
    let depth = 0;
    let inString: string | null = null;
    let isEscaped = false;

    for (let i = startIndex; i < code.length; i++) {
      const char = code[i];

      if (isEscaped) {
        isEscaped = false;
        continue;
      }

      if (char === '\\') {
        isEscaped = true;
        continue;
      }

      if (inString) {
        if (char === inString) {
          inString = null;
        }
        continue;
      }

      if (char === '"' || char === "'" || char === '`') {
        inString = char;
        continue;
      }

      if (char === '[') {
        depth++;
      } else if (char === ']') {
        depth--;
        if (depth === 0) {
          return code.substring(startIndex, i + 1);
        }
      }
    }

    return null;
  }

  /**
   * Parses individual scene items from the bracketed array
   */
  private static parseSceneObjects(arrayCode: string): Scene[] {
    const scenes: Scene[] = [];
    let depth = 0;
    let objStartIndex = -1;
    let inString: string | null = null;
    let isEscaped = false;

    // Scan inside '[' ... ']'
    for (let i = 1; i < arrayCode.length - 1; i++) {
      const char = arrayCode[i];

      if (isEscaped) {
        isEscaped = false;
        continue;
      }

      if (char === '\\') {
        isEscaped = true;
        continue;
      }

      if (inString) {
        if (char === inString) inString = null;
        continue;
      }

      if (char === '"' || char === "'" || char === '`') {
        inString = char;
        continue;
      }

      if (char === '{') {
        if (depth === 0) {
          objStartIndex = i;
        }
        depth++;
      } else if (char === '}') {
        depth--;
        if (depth === 0 && objStartIndex !== -1) {
          const objStr = arrayCode.substring(objStartIndex, i + 1);
          const parsed = this.parseSingleSceneObject(objStr, scenes.length + 1);
          if (parsed) {
            scenes.push(parsed);
          }
          objStartIndex = -1;
        }
      }
    }

    return scenes;
  }

  private static parseSingleSceneObject(objStr: string, index: number): Scene | null {
    // Extract duration
    const durMatch = objStr.match(/duration\s*:\s*([\d.]+)/);
    const duration = durMatch ? parseFloat(durMatch[1]) : 5;

    // Extract title / label
    const titleMatch = objStr.match(/(?:title|label)\s*:\s*(["'`])((?:\\.|[^\\])*?)\1/);
    const title = titleMatch ? titleMatch[2] : `Scene ${index}`;

    // Extract vo
    const voMatch = objStr.match(/(?:vo|voiceover)\s*:\s*(["'`])((?:\\.|[^\\])*?)\1/);
    const vo = voMatch ? voMatch[2] : '';

    // Extract id
    const idMatch = objStr.match(/id\s*:\s*(["'`])((?:\\.|[^\\])*?)\1/);
    const id = idMatch ? idMatch[2] : `scene-${index}`;

    return {
      id,
      number: index,
      title,
      duration,
      vo
    };
  }

  /**
   * Updates a scene's duration, title, or vo in the HTML code string,
   * preserving all custom draw() functions and structure.
   */
  public static updateSceneInCode(code: string, sceneNumber: number, updates: Partial<Scene>): string {
    const result = this.extractScenes(code);
    if (!result.success) return code;

    // Find the scene object in code
    const match = code.match(/(?:const|let|var)\s+scenes\s*=\s*\[|window\.scenes\s*=\s*\[|\bscenes\s*[:=]\s*\[/);
    if (!match || match.index === undefined) return code;

    const startIndex = match.index + match[0].length - 1;
    const arrayCode = this.extractBalancedBracket(code, startIndex);
    if (!arrayCode) return code;

    let depth = 0;
    let objStartIndex = -1;
    let count = 0;
    let targetStart = -1;
    let targetEnd = -1;

    for (let i = 1; i < arrayCode.length - 1; i++) {
      const char = arrayCode[i];
      if (char === '{') {
        if (depth === 0) objStartIndex = i;
        depth++;
      } else if (char === '}') {
        depth--;
        if (depth === 0 && objStartIndex !== -1) {
          count++;
          if (count === sceneNumber) {
            targetStart = startIndex + objStartIndex;
            targetEnd = startIndex + i + 1;
            break;
          }
          objStartIndex = -1;
        }
      }
    }

    if (targetStart === -1 || targetEnd === -1) return code;

    const originalObj = code.substring(targetStart, targetEnd);
    let modifiedObj = originalObj;

    if (updates.duration !== undefined) {
      modifiedObj = modifiedObj.replace(/(duration\s*:\s*)[\d.]+/, `$1${updates.duration}`);
    }
    if (updates.title !== undefined) {
      modifiedObj = modifiedObj.replace(/((?:title|label)\s*:\s*)(["'`])(?:\\.|[^\\])*?\2/, `$1"${updates.title}"`);
    }
    if (updates.vo !== undefined) {
      const escapedVo = updates.vo.replace(/"/g, '\\"');
      if (/(?:vo|voiceover)\s*:/.test(modifiedObj)) {
        modifiedObj = modifiedObj.replace(/((?:vo|voiceover)\s*:\s*)(["'`])(?:\\.|[^\\])*?\2/, `$1"${escapedVo}"`);
      } else {
        // Insert vo property before the last closing brace
        modifiedObj = modifiedObj.replace(/\}\s*$/, `  vo: "${escapedVo}",\n}`);
      }
    }

    return code.substring(0, targetStart) + modifiedObj + code.substring(targetEnd);
  }
}

