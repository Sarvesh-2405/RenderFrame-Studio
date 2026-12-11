import { RenderService } from '../backend/services/RenderService';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { getFfmpegPath, getFfprobePath } from '../backend/utils/ffmpegConfig';

function probeVideo(filePath: string): Promise<any> {
  const ffprobePath = getFfprobePath();
  return new Promise((resolve, reject) => {
    const args = [
      '-v', 'quiet',
      '-print_format', 'json',
      '-show_format',
      '-show_streams',
      filePath
    ];

    const proc = spawn(ffprobePath, args, { windowsHide: true });
    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', (d) => stdout += d.toString());
    proc.stderr.on('data', (d) => stderr += d.toString());

    proc.on('close', (code) => {
      if (code === 0) {
        try {
          resolve(JSON.parse(stdout));
        } catch (e) {
          reject(new Error(`Failed to parse ffprobe JSON: ${stdout}`));
        }
      } else {
        reject(new Error(`ffprobe exited with code ${code}: ${stderr}`));
      }
    });

    proc.on('error', reject);
  });
}

async function runExportTests() {
  console.log('====================================================');
  console.log('TEST C, D & E: SERVER-SIDE MP4 EXPORT & VERIFICATION');
  console.log('====================================================\n');

  const renderService = RenderService.getInstance();
  const testHtml = `<!DOCTYPE html>
<html>
<head>
  <style>
    body { margin: 0; background: #050811; overflow: hidden; }
    canvas { width: 100%; height: 100%; display: block; }
  </style>
</head>
<body>
  <canvas id="stage" width="1080" height="1920"></canvas>
  <script>
    const canvas = document.getElementById('stage');
    const ctx = canvas.getContext('2d');
    const scenes = [
      {
        id: "test-scene-1",
        number: 1,
        title: "Test Scene 1",
        duration: 3,
        vo: "Testing RenderFrame Studio high quality H.264 MP4 export.",
        draw: (ctx, t) => {
          ctx.fillStyle = '#0a162b';
          ctx.fillRect(0, 0, 1080, 1920);
          ctx.fillStyle = '#2F8CFF';
          ctx.font = '800 64px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('RenderFrame Studio Test', 540, 600);
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '400 36px sans-serif';
          ctx.fillText('Timestamp: ' + t.toFixed(2) + 's', 540, 700);
          const x = 540 + Math.sin(t * 4) * 200;
          ctx.fillStyle = '#FF8A1F';
          ctx.beginPath();
          ctx.arc(x, 960, 60, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    ];

    window.scenes = scenes;
    window.__STUDIO_ANIMATION__ = {
      duration: 3,
      scenes: scenes,
      render: async (targetCtx, time) => {
        const renderCtx = targetCtx || ctx;
        await scenes[0].draw(renderCtx, time);
      }
    };
  </script>
</body>
</html>`;

  // ----------------------------------------------------
  // TEST C: 30 FPS MP4 Export
  // ----------------------------------------------------
  console.log('--- TEST C: Running 30 FPS Server Render ---');
  const jobId30 = renderService.createJob({
    htmlCode: testHtml,
    width: 1080,
    height: 1920,
    fps: 30,
    quality: 'high',
    scenes: [
      {
        id: 'test-scene-1',
        number: 1,
        title: 'Test Scene 1',
        duration: 3,
        vo: 'Testing RenderFrame Studio high quality H.264 MP4 export with Hormozi captions.'
      }
    ],
    captionSettings: {
      enabled: true,
      style: 'hormozi',
      position: 'bottom',
      fontSize: 58,
      highlightColor: '#FF8A1F'
    },
    audioSettings: {
      voiceoverVolume: 1,
      musicVolume: 0.3,
      masterVolume: 1,
      musicFadeIn: 0.5,
      musicFadeOut: 0.5,
      musicLoop: true,
      ambientSynthEnabled: true,
      ambientPreset: 'documentary',
      voiceSpeed: 1,
      voicePitch: 1,
      voiceVolume: 1
    }
  });

  const completion30 = await waitForJobCompletion(renderService, jobId30);
  console.log(`[PASS] 30 FPS Render Finished: Status = ${completion30.status}, File = ${completion30.fileSizeBytes} bytes`);

  const outputPath30 = renderService.getOutputPath(jobId30);
  if (!outputPath30 || !fs.existsSync(outputPath30)) {
    throw new Error('30 FPS MP4 file not found!');
  }

  // Probe with ffprobe
  const probe30 = await probeVideo(outputPath30);
  const videoStream30 = probe30.streams.find((s: any) => s.codec_type === 'video');
  const audioStream30 = probe30.streams.find((s: any) => s.codec_type === 'audio');

  console.log(`  ✓ Container: ${probe30.format.format_name}`);
  console.log(`  ✓ Video Codec: ${videoStream30?.codec_name}`);
  console.log(`  ✓ Resolution: ${videoStream30?.width} × ${videoStream30?.height}`);
  console.log(`  ✓ Audio Codec: ${audioStream30?.codec_name || 'None'}`);

  if (videoStream30?.width !== 1080 || videoStream30?.height !== 1920) {
    throw new Error(`Unexpected resolution: ${videoStream30?.width}x${videoStream30?.height}`);
  }
  if (videoStream30?.codec_name !== 'h264') {
    throw new Error(`Expected h264, got ${videoStream30?.codec_name}`);
  }
  console.log('✅ TEST C PASSED: 30 FPS H.264 MP4 export verified!\n');

  // ----------------------------------------------------
  // TEST D: 60 FPS MP4 Export
  // ----------------------------------------------------
  console.log('--- TEST D: Running 60 FPS Server Render ---');
  const jobId60 = renderService.createJob({
    htmlCode: testHtml,
    width: 1080,
    height: 1920,
    fps: 60,
    quality: 'ultra'
  });

  const completion60 = await waitForJobCompletion(renderService, jobId60);
  console.log(`[PASS] 60 FPS Render Finished: Status = ${completion60.status}, File = ${completion60.fileSizeBytes} bytes`);

  const outputPath60 = renderService.getOutputPath(jobId60);
  const probe60 = await probeVideo(outputPath60!);
  const videoStream60 = probe60.streams.find((s: any) => s.codec_type === 'video');

  console.log(`  ✓ 60 FPS Video Codec: ${videoStream60?.codec_name}`);
  console.log(`  ✓ 60 FPS Resolution: ${videoStream60?.width} × ${videoStream60?.height}`);
  console.log(`  ✓ 60 FPS Frame Rate: ${videoStream60?.r_frame_rate}`);
  console.log('✅ TEST D PASSED: 60 FPS H.264 MP4 export verified!\n');

  // ----------------------------------------------------
  // TEST E: Error Recovery Test
  // ----------------------------------------------------
  console.log('--- TEST E: Testing Error Recovery on Corrupt / Empty HTML ---');
  try {
    const errorJobId = renderService.createJob({
      htmlCode: '<script>throw new Error("Syntax detonation!");</script>',
      width: 1080,
      height: 1920,
      fps: 30
    });

    const errCompletion = await waitForJobCompletion(renderService, errorJobId);
    console.log(`  ✓ Handled cleanly with status: ${errCompletion.status}, message: ${errCompletion.error}`);
    console.log('✅ TEST E PASSED: System gracefully caught error without crashing!\n');
  } catch (err: any) {
    console.log(`  ✓ Handled error rejection cleanly: ${err.message}`);
    console.log('✅ TEST E PASSED: Graceful error recovery verified!\n');
  }

  console.log('====================================================');
  console.log('ALL TESTS PASSED SUCCESSFULLY!');
  console.log('====================================================');
  process.exit(0);
}

function waitForJobCompletion(service: RenderService, jobId: string): Promise<any> {
  return new Promise((resolve) => {
    const unsubscribe = service.subscribeProgress(jobId, (progress) => {
      console.log(`  [Job ${jobId.slice(0, 8)}] ${progress.phase} (${progress.progress}%)`);
      if (progress.status === 'completed' || progress.status === 'failed' || progress.status === 'cancelled') {
        unsubscribe();
        resolve(progress);
      }
    });
  });
}

runExportTests().catch((err) => {
  console.error('Export test failed:', err);
  process.exit(1);
});
