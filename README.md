# RenderFrame Studio 🎬

> A Complete HTML-to-Video & Voiceover Production Studio with Deterministic Frame-by-Frame Rendering, Multi-Track Timeline, and Real-Time Audio Synchronization.

RenderFrame Studio turns interactive HTML, CSS, and Canvas animations into professionally rendered vertical (9:16), landscape (16:9), or square (1:1) videos ready for Instagram Reels, YouTube Shorts, and TikTok.

---

## 1. Key Features & Architecture

### A. Centralized Deterministic Animation Engine
- **Virtual Clock (`AnimationClock`)**: Isolates animation timing from real-world wall-clock jitter. Supports exact frame stepping ($frameNumber / fps$) at 30 FPS and 60 FPS.
- **Repeatable Rendering Contract**: Guarantees that rendering timestamp $t$ produces identical visual pixels every time.
- **Studio Bridge (`shared/bridge.js`)**: Injected into preview iframes and Playwright Chromium instances. Exposes `window.STUDIO_BRIDGE` with:
  - `seekTo(timeInSeconds)`
  - `renderFrame(timeInSeconds)`
  - `waitForFrame()`
  - `getDuration()`
  - `getScenes()`
  - `setDeterministicMode(enabled)`
  - `getCompatibilityReport()`

### B. Dual Video Export Engines
1. **Quick Export (Client-Side)**
   - Utilizes `HTMLCanvasElement.captureStream()`, Web Audio `MediaStreamAudioDestinationNode`, and `MediaRecorder`.
   - Inspects `MediaRecorder.isTypeSupported()` in order:
     - `video/mp4;codecs=avc1,mp4a.40.2`
     - `video/webm;codecs=vp9,opus`
     - `video/webm;codecs=vp8,opus`
     - `video/webm`
   - **Never mislabels WebM as MP4**. Downloads genuine `.mp4` or `.webm` with transparent codec disclosure.
2. **Studio Render MP4 (Server-Side)**
   - Headless Playwright Chromium frame capture.
   - Piped directly to FFmpeg `image2pipe` using backpressure flow control (`drain` event).
   - Encodes broadcast-grade H.264 video (`libx264`, `yuv420p`, CRF 18, `preset fast`, `+faststart`) and AAC 192k audio.
   - Real-time Server-Sent Events (SSE) streaming progress (`GET /api/render/:jobId/progress`).

### C. Multi-Track Timeline & Audio Studio
- **Multi-Track Timeline**:
  - Track 1: Video / Scene blocks (color-coded, duration proportional, boundary cuts).
  - Track 2: Voiceover clips.
  - Track 3: Background music / ambient synth waveform.
  - Track 4: Captions preview.
- **Interactive Playhead**: Scrubbing, click-to-seek, frame-by-frame stepping, and zoom controls.
- **Unified Web Audio API Mixer**:
  - Master, Voiceover, and Music gain faders with live visual waveform spectrum.
  - Built-in mathematical ambient sound synthesizer (zero copyright, pure Web Audio DSP oscillators & filters for *Documentary*, *Deep Space*, *Cyber Pulse*, and *Subtle Focus*).
  - Voiceover speed, pitch, volume sliders with browser SpeechSynthesis fallback and external API configuration.

### D. Starter Template — CPU vs GPU
- 51-second educational explainer video at 1080 × 1920 (9:16 vertical).
- 7 rich animated scenes:
  1. *Introduction* (Glowing dual chips, circuit lines, holographic typography)
  2. *What is a CPU?* (Instruction pipeline, 8 large cores, sequential processing)
  3. *What is a GPU?* (144-microcore die matrix, parallel thread streams)
  4. *Architectural Comparison* (Split-screen core layout, latency vs throughput)
  5. *Real-World Applications* (3D Gaming, AI & LLMs, OS tasks, Scientific simulations)
  6. *How They Work Together* (PCIe bus pipeline, CPU dispatching to GPU)
  7. *Conclusion* (Both Power the Future hero burst, call to action)

---

## 2. Directory Structure

```
RenderFrame Studio/
├── frontend/                     # Next.js 14+ App Router Frontend
│   ├── app/
│   │   ├── page.tsx              # Main studio workspace page
│   │   ├── layout.tsx            # App root layout
│   │   └── globals.css           # Tailwind CSS & custom studio styling
│   ├── components/
│   │   ├── TopBar.tsx            # Navigation, aspect ratio, FPS, quality, actions
│   │   ├── CodeEditor.tsx        # Monaco code editor with dark studio theme
│   │   ├── SceneInspector.tsx    # Editable scene cards (duration, VO, reordering)
│   │   ├── AudioStudio.tsx       # Unified mixer, ambient synth, VO tools
│   │   ├── PreviewStage.tsx      # Scaled responsive viewport with device frame
│   │   ├── TransportControls.tsx # Play, pause, replay, step, timecode, speeds
│   │   ├── Timeline.tsx          # Multi-track timeline with ruler & playhead
│   │   └── ExportModal.tsx       # Live render progress modal with video preview
│   ├── public/                   # Public assets & templates
│   │   ├── bridge.js             # Standardized browser bridge script
│   │   └── templates/
│   ├── services/
│   │   ├── QuickExportService.ts # Client MediaRecorder pipeline
│   │   ├── AudioEngineService.ts # Web Audio API mixer & ambient DSP
│   │   ├── ProjectStorageService.ts # IndexedDB persistence
│   │   └── SceneExtractor.ts     # Balanced bracket AST scene parser
│   ├── next.config.mjs
│   ├── tailwind.config.ts
│   └── tsconfig.json
│
├── backend/                      # Node.js + Express Render Server
│   ├── server.ts                 # Express entry point
│   ├── routes/
│   │   └── render.ts             # POST /api/render, SSE progress, download
│   ├── services/
│   │   ├── PlaywrightService.ts  # Headless Chromium frame capture
│   │   ├── FFmpegService.ts      # image2pipe H.264 / AAC encoding
│   │   ├── AudioService.ts       # Audio track multiplexing & synthesis
│   │   └── RenderService.ts      # Job management & lifecycle orchestration
│   └── utils/
│       └── ffmpegConfig.ts       # Automatic FFmpeg binary resolver
│
├── shared/                       # Shared modules
│   ├── AnimationClock.ts         # Virtual clock for frame determinism
│   ├── AnimationScheduler.ts     # Playback & frame scheduling loop
│   ├── bridge.js                 # Universal browser bridge
│   └── types.ts                  # Shared TypeScript interfaces
│
├── templates/
│   └── cpu-vs-gpu.html           # Full starter template
│
├── tests/
│   ├── deterministic-test.ts     # Pixel-by-pixel repeatability test
│   └── export-test.ts            # 30fps/60fps server render & ffprobe validation
│
├── package.json
└── README.md
```

---

## 3. Installation & Setup

### Prerequisites
- **Node.js**: v18.0.0 or higher (v20+ recommended).
- **npm** or **pnpm**.
- **Chromium for Playwright**: installed automatically via `npx playwright install chromium`.
- **FFmpeg**: Bundled cross-platform via `@ffmpeg-installer/ffmpeg` (zero system setup required on Windows, macOS, and Linux).

### Steps

1. **Clone or Navigate to the Workspace**:
   ```bash
   cd "RenderFrame Studio"
   ```

2. **Install Dependencies**:
   ```bash
   npm install
   ```

3. **Install Playwright Chromium**:
   ```bash
   npx playwright install chromium
   ```

4. **Verify FFmpeg Binary**:
   FFmpeg is automatically located from `@ffmpeg-installer/ffmpeg`.
   If you have a custom system FFmpeg, you can optionally set `FFMPEG_PATH` in `.env`:
   ```bash
   # Optional custom path:
   # FFMPEG_PATH="C:\ffmpeg\bin\ffmpeg.exe"
   ```

---

## 4. Running the Application

### Development Mode (Both Frontend + Backend)
Run concurrently on ports 3000 (Next.js) and 3001 (Express):
```bash
npm run dev
```

- Open **[http://localhost:3000](http://localhost:3000)** in your browser.
- The backend API runs on `http://localhost:3001`. Next.js automatically proxies all `/api/*` requests to port 3001.

### Standalone Production Build & Run
```bash
# Build frontend
npm run build

# Start both services
npm run start
```

---

## 5. Running the Test Suite

### Deterministic Repeatability Test (TEST A)
Validates that seeking to the same timestamp produces **0 diff pixels** across the entire 1080 × 1920 canvas:
```bash
npm run test:deterministic
```
Output:
```
[PASS] Template Loaded: Duration = 51s, Scenes Count = 7
Testing exact repeatability at t = 10.0s...
[RESULT] Pixel difference between first and second seek to 10.0s: 0 pixels.
✅ TEST A PASSED: Deterministic rendering is 100% pixel-perfect and repeatable!
```

### Video Export & Codec Verification (TESTS C, D, E)
Renders real MP4 files with Playwright + FFmpeg at 30 FPS and 60 FPS, validates codecs with `ffprobe`, and verifies error recovery:
```bash
npm run test:export
```
Output:
```
  ✓ Container: mov,mp4,m4a,3gp,3g2,mj2
  ✓ Video Codec: h264
  ✓ Resolution: 1080 × 1920
  ✓ Audio Codec: aac
✅ TEST C PASSED: 30 FPS H.264 MP4 export verified!
  ✓ 60 FPS Video Codec: h264
  ✓ 60 FPS Frame Rate: 60/1
✅ TEST D PASSED: 60 FPS H.264 MP4 export verified!
✅ TEST E PASSED: System gracefully caught error without crashing!
```

---

## 6. Export Limitations & Notes
- **Client Quick Export**:
  - In Chromium and Firefox on Windows, `MediaRecorder` defaults to high-definition WebM (`video/webm;codecs=vp9,opus` or `vp8`). Safari on macOS supports native MP4 recording.
  - Quick Export displays the exact format being recorded and names the downloaded file accordingly (`.webm` or `.mp4`).
- **Studio Server Render**:
  - Produces true broadcast-ready H.264 MP4 files with yuv420p color and AAC audio across all operating systems.

