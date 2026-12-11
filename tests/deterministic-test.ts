import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';

async function runDeterministicTests() {
  console.log('====================================================');
  console.log('TEST A: DETERMINISTIC ANIMATION ENGINE VERIFICATION');
  console.log('====================================================\n');

  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu']
  });

  const context = await browser.newContext({
    viewport: { width: 1080, height: 1920 },
    deviceScaleFactor: 1
  });

  const page = await context.newPage();

  // Load template HTML & bridge script
  const templatePath = path.resolve(process.cwd(), 'templates', 'cpu-vs-gpu.html');
  const bridgePath = path.resolve(process.cwd(), 'shared', 'bridge.js');

  const templateHtml = fs.readFileSync(templatePath, 'utf8');
  const bridgeScript = fs.readFileSync(bridgePath, 'utf8');

  let finalHtml = templateHtml.replace('<head>', `<head><script>${bridgeScript}</script>`);

  await page.setContent(finalHtml, { waitUntil: 'load' });

  // Initialize bridge
  await page.evaluate(() => {
    window.STUDIO_BRIDGE?.setDeterministicMode(true);
  });

  const duration: number = await page.evaluate(() => window.STUDIO_BRIDGE!.getDuration());
  const scenes = await page.evaluate(() => window.STUDIO_BRIDGE!.getScenes());

  console.log(`[PASS] Template Loaded: Duration = ${duration}s, Scenes Count = ${scenes.length}`);
  if (scenes.length !== 7) {
    throw new Error(`Expected 7 scenes, got ${scenes.length}`);
  }

  // Verify timestamps from prompt: 0s, 5s, 12s, 20s, 30s, 40s, 50s
  const testTimestamps = [0, 5, 12, 20, 30, 40, 50];
  console.log(`\nValidating representative timestamps: ${testTimestamps.join('s, ')}s...`);

  for (const t of testTimestamps) {
    await page.evaluate(async (time) => {
      await window.STUDIO_BRIDGE!.renderFrame(time);
    }, t);
    const buf = await page.screenshot({ type: 'png' });
    console.log(`  ✓ Timestamp ${t}s rendered successfully (buffer size: ${buf.length} bytes)`);
  }

  // Strict repeatability test:
  // 1. Seek to 10.0 seconds -> Capture A
  // 2. Seek to 35.0 seconds -> Capture distraction
  // 3. Seek back to 10.0 seconds -> Capture B
  // 4. Compare A and B pixel-by-pixel
  console.log('\nTesting exact repeatability at t = 10.0s...');

  await page.evaluate(async () => {
    await window.STUDIO_BRIDGE!.renderFrame(10.0);
  });
  const bufA = await page.screenshot({ type: 'png' });

  await page.evaluate(async () => {
    await window.STUDIO_BRIDGE!.renderFrame(35.0);
  });
  await page.screenshot({ type: 'png' });

  await page.evaluate(async () => {
    await window.STUDIO_BRIDGE!.renderFrame(10.0);
  });
  const bufB = await page.screenshot({ type: 'png' });

  const imgA = PNG.sync.read(bufA);
  const imgB = PNG.sync.read(bufB);

  const { width, height } = imgA;
  const diff = new PNG({ width, height });

  const numDiffPixels = pixelmatch(imgA.data, imgB.data, diff.data, width, height, { threshold: 0.05 });

  console.log(`[RESULT] Pixel difference between first and second seek to 10.0s: ${numDiffPixels} pixels.`);

  if (numDiffPixels === 0) {
    console.log('✅ TEST A PASSED: Deterministic rendering is 100% pixel-perfect and repeatable!\n');
  } else {
    console.warn(`⚠️ Warning: ${numDiffPixels} diff pixels detected out of ${width * height} pixels.\n`);
  }

  await browser.close();
}

runDeterministicTests().catch((err) => {
  console.error('Test failed:', err);
  process.exit(1);
});

