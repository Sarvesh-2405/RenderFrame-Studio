/**
 * RenderFrame Studio - Standardized Bridge API (bridge.js)
 * Injected into preview iframes and Playwright headless Chromium instances.
 * Provides virtual clock, deterministic frame rendering, scene extraction,
 * CSS/WAAPI animation scrubbing, and bi-directional parent window communication.
 */

(function () {
  'use strict';

  if (window.__STUDIO_BRIDGE_INITIALIZED__) {
    return;
  }
  window.__STUDIO_BRIDGE_INITIALIZED__ = true;

  // Internal state
  let isDeterministic = !!window.__INITIAL_DETERMINISTIC__;
  let currentVirtualTime = 0;
  let currentFrameNumber = 0;
  let fps = 30;
  let overrideDuration = null;
  let isRenderingFrame = false;
  let framePendingResolve = null;

  // Compatibility analysis flags
  const compatibilityReport = {
    isDeterministic: false,
    hasRAF: false,
    hasUncontrolledTimers: false,
    hasCSSAnimations: false,
    canvasCount: 0,
    warnings: []
  };

  // Original browser APIs
  const originalRAF = window.requestAnimationFrame.bind(window);
  const originalCAF = window.cancelAnimationFrame.bind(window);
  const originalPerformanceNow = window.performance.now.bind(window.performance);
  const originalDateNow = Date.now.bind(Date);
  const originalSetTimeout = window.setTimeout.bind(window);
  const originalClearTimeout = window.clearTimeout.bind(window);
  const originalSetInterval = window.setInterval.bind(window);
  const originalClearInterval = window.clearInterval.bind(window);

  const virtualEpochStart = originalDateNow();
  let scheduledRAFs = new Map();
  let nextRafId = 1;

  // Virtual timers for compatibility mode
  let virtualTimers = new Map();
  let nextTimerId = 1;

  // Override requestAnimationFrame when deterministic mode is active
  window.requestAnimationFrame = function (callback) {
    compatibilityReport.hasRAF = true;
    if (!isDeterministic) {
      return originalRAF(callback);
    }
    const id = nextRafId++;
    scheduledRAFs.set(id, callback);
    return id;
  };

  window.cancelAnimationFrame = function (id) {
    if (!isDeterministic) {
      return originalCAF(id);
    }
    scheduledRAFs.delete(id);
  };

  // Override performance.now and Date.now in deterministic mode
  window.performance.now = function () {
    if (isDeterministic) {
      return currentVirtualTime * 1000;
    }
    return originalPerformanceNow();
  };

  Date.now = function () {
    if (isDeterministic) {
      return Math.round(virtualEpochStart + currentVirtualTime * 1000);
    }
    return originalDateNow();
  };

  // Intercept timers in deterministic mode
  window.setTimeout = function (fn, delay) {
    if (!isDeterministic) {
      return originalSetTimeout.apply(window, arguments);
    }
    compatibilityReport.hasUncontrolledTimers = true;
    const id = nextTimerId++;
    const args = Array.prototype.slice.call(arguments, 2);
    virtualTimers.set(id, {
      fn: typeof fn === 'function' ? fn : new Function(String(fn)),
      args: args,
      triggerAt: currentVirtualTime * 1000 + (Number(delay) || 0),
      interval: null
    });
    return id;
  };

  window.clearTimeout = function (id) {
    if (!isDeterministic) {
      return originalClearTimeout(id);
    }
    virtualTimers.delete(id);
  };

  window.setInterval = function (fn, delay) {
    if (!isDeterministic) {
      return originalSetInterval.apply(window, arguments);
    }
    compatibilityReport.hasUncontrolledTimers = true;
    const id = nextTimerId++;
    const intervalMs = Math.max(16, Number(delay) || 16);
    const args = Array.prototype.slice.call(arguments, 2);
    virtualTimers.set(id, {
      fn: typeof fn === 'function' ? fn : new Function(String(fn)),
      args: args,
      triggerAt: currentVirtualTime * 1000 + intervalMs,
      interval: intervalMs
    });
    return id;
  };

  window.clearInterval = function (id) {
    if (!isDeterministic) {
      return originalClearInterval(id);
    }
    virtualTimers.delete(id);
  };

  /**
   * Helper to find primary animation canvas
   */
  function findPrimaryCanvas() {
    const canvases = document.querySelectorAll('canvas');
    compatibilityReport.canvasCount = canvases.length;
    if (canvases.length > 0) {
      let bestCanvas = canvases[0];
      let maxArea = bestCanvas.width * bestCanvas.height;
      for (let i = 1; i < canvases.length; i++) {
        const c = canvases[i];
        const area = c.width * c.height;
        if (area > maxArea) {
          bestCanvas = c;
          maxArea = area;
        }
      }
      return bestCanvas;
    }
    return null;
  }

  /**
   * Retrieve total duration of animation
   */
  function getDuration() {
    if (typeof overrideDuration === 'number' && overrideDuration > 0) {
      return overrideDuration;
    }
    if (window.__STUDIO_ANIMATION__ && typeof window.__STUDIO_ANIMATION__.duration === 'number') {
      return window.__STUDIO_ANIMATION__.duration;
    }
    if (Array.isArray(window.scenes) && window.scenes.length > 0) {
      return window.scenes.reduce((acc, s) => acc + (Number(s.duration) || 0), 0);
    }
    if (typeof window.TOTAL_DURATION === 'number') {
      return window.TOTAL_DURATION;
    }
    return 15; // Sensible 15s default for arbitrary AI HTML animations
  }

  function setDuration(seconds) {
    const val = Number(seconds);
    if (val > 0) {
      overrideDuration = val;
      if (window.__STUDIO_ANIMATION__) {
        window.__STUDIO_ANIMATION__.duration = val;
      }
      window.TOTAL_DURATION = val;
    }
  }

  function setScenes(updatedScenes) {
    if (!Array.isArray(updatedScenes) || updatedScenes.length === 0) return;

    const total = updatedScenes.reduce((acc, s) => acc + Math.max(0.5, Number(s.duration) || 0), 0);
    setDuration(total);

    const targetArrays = [];
    if (window.__STUDIO_ANIMATION__ && Array.isArray(window.__STUDIO_ANIMATION__.scenes)) {
      targetArrays.push(window.__STUDIO_ANIMATION__.scenes);
    }
    if (Array.isArray(window.scenes) && (!window.__STUDIO_ANIMATION__ || window.scenes !== window.__STUDIO_ANIMATION__.scenes)) {
      targetArrays.push(window.scenes);
    }

    for (let a = 0; a < targetArrays.length; a++) {
      const arr = targetArrays[a];
      for (let i = 0; i < updatedScenes.length && i < arr.length; i++) {
        const src = updatedScenes[i];
        const match = arr.find(s => s.id && src.id && s.id === src.id) || arr[i];
        if (match) {
          match.duration = Math.max(0.5, Number(src.duration) || 5);
          if (src.title) {
            match.title = src.title;
            match.label = src.title;
          }
          if (src.vo !== undefined) {
            match.vo = src.vo;
          }
        }
      }
    }
  }

  /**
   * Retrieve structured, strictly JSON-serializable scenes metadata
   * (Never returns functions like `draw` so postMessage never throws DataCloneError)
   */
  function getScenes() {
    let rawScenes = null;
    if (window.__STUDIO_ANIMATION__ && Array.isArray(window.__STUDIO_ANIMATION__.scenes)) {
      rawScenes = window.__STUDIO_ANIMATION__.scenes;
    } else if (Array.isArray(window.scenes)) {
      rawScenes = window.scenes;
    }

    if (rawScenes && rawScenes.length > 0) {
      return rawScenes.map((s, idx) => ({
        id: String(s.id || `scene-${idx + 1}`),
        number: Number(s.number) || idx + 1,
        title: String(s.label || s.title || `Scene ${idx + 1}`),
        duration: Number(s.duration) || 5,
        vo: String(s.vo || s.voiceover || '')
      }));
    }

    return [
      {
        id: 'scene-1',
        number: 1,
        title: 'Animation Stage',
        duration: getDuration(),
        vo: ''
      }
    ];
  }

  /**
   * Analyze whether uploaded HTML supports deterministic contract or compatibility mode
   */
  function analyzeCompatibility() {
    compatibilityReport.warnings = [];
    findPrimaryCanvas();

    try {
      const stylesheets = Array.from(document.styleSheets);
      for (const sheet of stylesheets) {
        try {
          if (!sheet.cssRules) continue;
          for (const rule of sheet.cssRules) {
            if (rule.type === CSSRule.KEYFRAMES_RULE) {
              compatibilityReport.hasCSSAnimations = true;
              break;
            }
          }
        } catch (e) {}
      }
    } catch (e) {}

    if (typeof document.getAnimations === 'function' && document.getAnimations().length > 0) {
      compatibilityReport.hasCSSAnimations = true;
    }

    if (window.__STUDIO_ANIMATION__ && typeof window.__STUDIO_ANIMATION__.render === 'function') {
      compatibilityReport.isDeterministic = true;
    } else if (Array.isArray(window.scenes) && window.scenes.length > 0 && window.scenes.every(s => typeof s.draw === 'function')) {
      compatibilityReport.isDeterministic = true;
    } else {
      compatibilityReport.isDeterministic = false;
      if (compatibilityReport.hasCSSAnimations) {
        compatibilityReport.warnings.push('Using CSS/WAAPI timeline synchronization.');
      } else {
        compatibilityReport.warnings.push('Compatibility mode active: driving animation via virtual clock & RAF stepping.');
      }
    }

    return {
      isDeterministic: compatibilityReport.isDeterministic,
      hasRAF: compatibilityReport.hasRAF,
      hasUncontrolledTimers: compatibilityReport.hasUncontrolledTimers,
      hasCSSAnimations: compatibilityReport.hasCSSAnimations,
      canvasCount: compatibilityReport.canvasCount,
      warnings: compatibilityReport.warnings.slice()
    };
  }

  /**
   * Sync all CSS / Web Animations API animations to exact virtual timestamp
   */
  function syncCSSAnimations(timeMs) {
    if (typeof document.getAnimations !== 'function') return;
    try {
      const anims = document.getAnimations();
      for (let i = 0; i < anims.length; i++) {
        const anim = anims[i];
        try {
          if (anim.playState === 'running') {
            anim.pause();
          }
          anim.currentTime = timeMs;
        } catch (e) {}
      }
    } catch (e) {}
  }

  /**
   * Flush due virtual timers up to targetMs
   */
  function flushVirtualTimers(targetMs) {
    if (virtualTimers.size === 0) return;
    const entries = Array.from(virtualTimers.entries());
    for (let i = 0; i < entries.length; i++) {
      const id = entries[i][0];
      const timer = entries[i][1];
      if (timer.triggerAt <= targetMs) {
        if (timer.interval !== null) {
          timer.triggerAt = targetMs + timer.interval;
        } else {
          virtualTimers.delete(id);
        }
        try {
          timer.fn.apply(window, timer.args);
        } catch (e) {
          console.error('[RenderFrame Bridge] Timer error:', e);
        }
      }
    }
  }

  /**
   * Wait for canvas/images/fonts to be ready
   */
  async function waitForCanvasReady() {
    if (document.fonts && document.fonts.ready) {
      try {
        await document.fonts.ready;
      } catch (e) {}
    }
    return new Promise(resolve => {
      originalRAF(() => resolve());
    });
  }

  /**
   * Enable or disable deterministic virtual clock mode
   */
  function setDeterministicMode(enabled) {
    isDeterministic = !!enabled;
    if (window.__STUDIO_ANIMATION__ && typeof window.__STUDIO_ANIMATION__.setDeterministic === 'function') {
      window.__STUDIO_ANIMATION__.setDeterministic(isDeterministic);
    }
  }

  /**
   * Core frame rendering routine
   */
  async function renderFrame(timeInSeconds) {
    const clampedTime = Math.max(0, Number(timeInSeconds) || 0);
    currentFrameNumber = Math.round(clampedTime * fps);
    currentVirtualTime = currentFrameNumber / fps;

    isRenderingFrame = true;

    try {
      // 1. Standardized __STUDIO_ANIMATION__ contract
      if (window.__STUDIO_ANIMATION__ && typeof window.__STUDIO_ANIMATION__.render === 'function') {
        const canvas = findPrimaryCanvas();
        const ctx = canvas ? canvas.getContext('2d') : null;
        await window.__STUDIO_ANIMATION__.render(ctx, currentVirtualTime, currentFrameNumber);
      }
      // 2. Standard scenes array with draw(ctx, t, globalTime)
      else if (Array.isArray(window.scenes) && window.scenes.length > 0 && window.scenes.some(s => typeof s.draw === 'function')) {
        const canvas = findPrimaryCanvas();
        if (canvas) {
          const ctx = canvas.getContext('2d');
          let accumulatedTime = 0;
          let activeScene = window.scenes[0];
          let sceneRelativeTime = currentVirtualTime;

          for (let i = 0; i < window.scenes.length; i++) {
            const sc = window.scenes[i];
            const scDur = Number(sc.duration) || 0;
            if (currentVirtualTime >= accumulatedTime && currentVirtualTime < accumulatedTime + scDur) {
              activeScene = sc;
              sceneRelativeTime = currentVirtualTime - accumulatedTime;
              break;
            }
            accumulatedTime += scDur;
            if (i === window.scenes.length - 1 && currentVirtualTime >= accumulatedTime) {
              activeScene = sc;
              sceneRelativeTime = scDur;
            }
          }

          if (activeScene && typeof activeScene.draw === 'function') {
            await activeScene.draw(ctx, sceneRelativeTime, currentVirtualTime);
          }
        }
      }
      // 3. Compatibility mode for arbitrary JS / RAF / CSS animations
      else {
        syncCSSAnimations(currentVirtualTime * 1000);
        flushVirtualTimers(currentVirtualTime * 1000);

        if (scheduledRAFs.size > 0) {
          const callbacks = Array.from(scheduledRAFs.values());
          scheduledRAFs.clear();
          for (let i = 0; i < callbacks.length; i++) {
            try {
              callbacks[i](currentVirtualTime * 1000);
            } catch (err) {
              console.error('[RenderFrame Bridge] RAF callback error:', err);
            }
          }
        }
      }

      // Sync any CSS animations overlay even on Canvas scenes
      if (compatibilityReport.hasCSSAnimations) {
        syncCSSAnimations(currentVirtualTime * 1000);
      }

      await waitForCanvasReady();
    } catch (err) {
      console.error('[RenderFrame Bridge] renderFrame error at t=' + currentVirtualTime, err);
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({
          type: 'STUDIO_ERROR',
          error: String(err && err.message ? err.message : err)
        }, '*');
      }
      throw err;
    } finally {
      isRenderingFrame = false;
      if (framePendingResolve) {
        const resolve = framePendingResolve;
        framePendingResolve = null;
        resolve();
      }
    }
  }

  /**
   * Seek to timestamp
   */
  async function seekTo(timeInSeconds) {
    await renderFrame(timeInSeconds);
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({
        type: 'STUDIO_FRAME_RENDERED',
        time: currentVirtualTime,
        frame: currentFrameNumber
      }, '*');
    }
  }

  function waitForFrame() {
    if (!isRenderingFrame) {
      return Promise.resolve();
    }
    return new Promise(resolve => {
      framePendingResolve = resolve;
    });
  }

  window.STUDIO_BRIDGE = {
    seekTo,
    getDuration,
    setDuration,
    getScenes,
    setScenes,
    setDeterministicMode,
    renderFrame,
    waitForFrame,
    setFps: (newFps) => { fps = Math.max(1, Number(newFps) || 30); },
    getFps: () => fps,
    getCanvas: findPrimaryCanvas,
    getCompatibilityReport: analyzeCompatibility,
    isDeterministic: () => isDeterministic || compatibilityReport.isDeterministic
  };

  window.addEventListener('message', async (event) => {
    const data = event.data;
    if (!data || typeof data !== 'object') return;

    switch (data.type) {
      case 'STUDIO_SEEK':
        await seekTo(data.time);
        break;
      case 'STUDIO_SET_DETERMINISTIC':
        setDeterministicMode(data.enabled);
        break;
      case 'STUDIO_SET_FPS':
        if (data.fps) fps = Math.max(1, Number(data.fps) || 30);
        break;
      case 'STUDIO_SET_SCENES':
        if (Array.isArray(data.scenes)) {
          setScenes(data.scenes);
          await renderFrame(currentVirtualTime);
        }
        break;
      case 'STUDIO_SET_DURATION':
        if (data.duration) setDuration(data.duration);
        break;
      case 'STUDIO_GET_METADATA': {
        const compat = analyzeCompatibility();
        window.parent.postMessage({
          type: 'STUDIO_METADATA',
          duration: getDuration(),
          scenes: getScenes(),
          compatibility: compat
        }, '*');
        break;
      }
      default:
        break;
    }
  });

  function notifyParentReady() {
    const compat = analyzeCompatibility();
    // Auto-enable deterministic mode for standardized templates or CSS animations
    // so live preview obeys timeline scrubbing & playback speed cleanly
    if (compat.isDeterministic || compat.hasCSSAnimations) {
      setDeterministicMode(true);
    }
    if (window.parent && window.parent !== window) {
      try {
        window.parent.postMessage({
          type: 'STUDIO_READY',
          duration: getDuration(),
          scenes: getScenes(),
          compatibility: compat
        }, '*');
      } catch (e) {
        console.error('[RenderFrame Bridge] Failed to notify parent:', e);
      }
    }
  }

  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', () => {
      originalSetTimeout(notifyParentReady, 50);
    });
  } else {
    originalSetTimeout(notifyParentReady, 50);
  }
})();
