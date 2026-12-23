import type { FrameFingerprint } from '../types/creatorshield';
import {
  buildSpectralSignatureFromBytes,
  computeDHashFromGrayscale9x8,
} from './fingerprinting';

export interface ProcessedVideoResult {
  sha256Hash: string;
  durationSec: number;
  resolution: string;
  fileSizeBytes: number;
  perceptualHashes: FrameFingerprint[];
  audioFingerprint: number[];
  frameTimestamps: number[];
  previewThumbnailDataUrl: string;
}

export async function computeFileSha256(file: Blob): Promise<string> {
  const buffer = await file.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Extracts real frames from a user-selected video file using an offscreen <video> + <canvas> 9x8 downsampler,
 * computes 64-bit dHash perceptual fingerprints, duration, resolution, thumbnail, and spectral signature.
 */
export async function processVideoFileClient(
  file: File,
  onProgress?: (stage: string, pct: number) => void
): Promise<ProcessedVideoResult> {
  onProgress?.('Computing SHA-256 cryptographic digest', 15);
  const sha256Hash = await computeFileSha256(file);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const audioFingerprint = buildSpectralSignatureFromBytes(bytes, 24);

  onProgress?.('Extracting video metadata and frame sequence', 45);
  const objectUrl = URL.createObjectURL(file);

  try {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = objectUrl;

    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error('Video metadata timeout')), 10000);
      video.onloadedmetadata = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error('Unable to decode video stream in this browser.'));
      };
    });

    if (!Number.isFinite(video.duration) || video.duration <= 0) {
      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(() => resolve(), 1500);
        const onSeekedOrDur = () => {
          if (Number.isFinite(video.duration) && video.duration > 0) {
            window.clearTimeout(timer);
            video.removeEventListener('durationchange', onSeekedOrDur);
            video.removeEventListener('seeked', onSeekedOrDur);
            resolve();
          }
        };
        video.addEventListener('durationchange', onSeekedOrDur);
        video.addEventListener('seeked', onSeekedOrDur);
        try {
          video.currentTime = 1e6;
        } catch {
          window.clearTimeout(timer);
          resolve();
        }
      });
      try {
        video.currentTime = 0;
      } catch {
        // ignore seek reset failure
      }
    }

    const resolvedDur =
      Number.isFinite(video.duration) && video.duration > 0
        ? video.duration
        : video.seekable.length > 0 && Number.isFinite(video.seekable.end(0)) && video.seekable.end(0) > 0
          ? video.seekable.end(0)
          : 2;
    const durationSec = Math.round(resolvedDur * 10) / 10;
    const width = video.videoWidth || 1280;
    const height = video.videoHeight || 720;
    const resolution = `${width}x${height}`;

    const sampleCount = Math.min(8, Math.max(4, Math.floor(durationSec / 2) || 4));
    const canvas9x8 = document.createElement('canvas');
    canvas9x8.width = 9;
    canvas9x8.height = 8;
    const ctx9x8 = canvas9x8.getContext('2d', { willReadFrequently: true });

    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = 480;
    thumbCanvas.height = 270;
    const thumbCtx = thumbCanvas.getContext('2d');

    const perceptualHashes: FrameFingerprint[] = [];
    const frameTimestamps: number[] = [];
    let previewThumbnailDataUrl = '';

    for (let i = 0; i < sampleCount; i++) {
      const targetTime = Math.min(
        Math.max(0.05, durationSec - 0.05),
        (i / sampleCount) * durationSec + 0.05
      );

      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(() => resolve(), 1500);
        video.onseeked = () => {
          window.clearTimeout(timer);
          resolve();
        };
        video.currentTime = targetTime;
      });

      if (i === 0 && thumbCtx) {
        thumbCtx.drawImage(video, 0, 0, 480, 270);
        previewThumbnailDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.82);
      }

      if (ctx9x8) {
        ctx9x8.drawImage(video, 0, 0, 9, 8);
        const imgData = ctx9x8.getImageData(0, 0, 9, 8).data;
        const luma = new Float32Array(72);
        let sumLuma = 0;
        for (let p = 0; p < 72; p++) {
          const r = imgData[p * 4];
          const g = imgData[p * 4 + 1];
          const b = imgData[p * 4 + 2];
          const y = 0.299 * r + 0.587 * g + 0.114 * b;
          luma[p] = y;
          sumLuma += y;
        }
        const dHash = computeDHashFromGrayscale9x8(luma);
        const ts = Math.round(targetTime * 10) / 10;
        perceptualHashes.push({
          timestampSec: ts,
          dHash,
          lumaMean: Math.round((sumLuma / 72) * 10) / 10,
        });
        frameTimestamps.push(ts);
      }

      onProgress?.(`Computing perceptual dHash (${i + 1}/${sampleCount})`, 50 + Math.round(((i + 1) / sampleCount) * 40));
    }

    return {
      sha256Hash,
      durationSec,
      resolution,
      fileSizeBytes: file.size,
      perceptualHashes,
      audioFingerprint,
      frameTimestamps,
      previewThumbnailDataUrl,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

import {
  DEFAULT_SAMPLE_DURATION_SEC,
  SAMPLE_VIDEO_PRESETS,
  type SamplePresetId,
  type SampleVideoPreset,
} from './samplePresets';

export interface GeneratedSampleVideoItem {
  id: string;
  preset: SampleVideoPreset;
  file: File;
  previewUrl: string;
  durationSec: number;
  resolution: string;
  sha256Preview: string;
  variationSeed: number;
}

function drawPresetFrame(
  ctx: CanvasRenderingContext2D,
  preset: SampleVideoPreset,
  t: number,
  variant: 'original' | 'modified',
  variationSeed: number
): void {
  const width = 640;
  const height = 360;
  const bg = variant === 'modified' ? '#24221b' : '#101010';
  const offsetX = variant === 'modified' ? 18 : 0;
  const phase = variationSeed * 0.45;

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle dark architectural grid
  ctx.strokeStyle = variant === 'modified' ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.05)';
  ctx.lineWidth = 1;
  for (let gx = 40; gx < width; gx += 40) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, height);
    ctx.stroke();
  }
  for (let gy = 40; gy < height; gy += 40) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(width, gy);
    ctx.stroke();
  }

  const primary = variant === 'modified' ? '#FFE47A' : preset.accentHex;
  const secondary = preset.secondaryHex;

  switch (preset.id) {
    case 'prism-caustics': {
      ctx.save();
      ctx.translate(320 + offsetX, 180);
      ctx.rotate(t * Math.PI * 2 + phase);
      ctx.strokeStyle = primary;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(0, -105);
      ctx.lineTo(95, 0);
      ctx.lineTo(0, 105);
      ctx.lineTo(-95, 0);
      ctx.closePath();
      ctx.stroke();

      ctx.rotate(-t * Math.PI * 3);
      ctx.fillStyle = secondary;
      ctx.globalAlpha = 0.78;
      ctx.fillRect(-44, -44, 88, 88);
      ctx.restore();

      ctx.fillStyle = primary;
      ctx.beginPath();
      ctx.arc(110 + t * 420 + offsetX, 68 + Math.cos(t * Math.PI * 4) * 18, 16, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'polygon-nodes': {
      const cx = 320 + offsetX;
      const cy = 180;
      for (let ring = 0; ring < 3; ring++) {
        const radius = 38 + ring * 34 + Math.sin(t * Math.PI * 2 + ring + phase) * 10;
        ctx.strokeStyle = ring % 2 === 0 ? primary : secondary;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        for (let i = 0; i <= 6; i++) {
          const angle = (i / 6) * Math.PI * 2 + t * Math.PI * 0.6;
          const px = cx + Math.cos(angle) * radius;
          const py = cy + Math.sin(angle) * radius;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      ctx.fillStyle = primary;
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * Math.PI * 2 + t * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(angle) * 110, cy + Math.sin(angle) * 110, 11, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'solar-horizon': {
      const sunY = 230 - Math.sin(t * Math.PI) * 95;
      ctx.fillStyle = primary;
      ctx.beginPath();
      ctx.arc(320 + offsetX, sunY, 56, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = secondary;
      ctx.lineWidth = 3;
      for (let w = 0; w < 4; w++) {
        const r = 74 + ((t * 140 + w * 35) % 140);
        ctx.globalAlpha = Math.max(0.15, 1 - r / 220);
        ctx.beginPath();
        ctx.arc(320 + offsetX, sunY, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = variant === 'modified' ? '#2c291f' : '#161616';
      ctx.fillRect(0, 245, width, height - 245);
      ctx.strokeStyle = primary;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(60 + offsetX, 245);
      ctx.lineTo(580 + offsetX, 245);
      ctx.stroke();
      break;
    }
    case 'cyber-tunnel': {
      const cx = 320 + offsetX;
      const cy = 180;
      for (let i = 0; i < 6; i++) {
        const depth = (t * 2 + i / 6) % 1;
        const size = 40 + depth * 220;
        ctx.strokeStyle = i % 2 === 0 ? primary : secondary;
        ctx.lineWidth = 2 + depth * 3;
        ctx.strokeRect(cx - size, cy - size * 0.56, size * 2, size * 1.12);
      }
      ctx.fillStyle = primary;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(t * Math.PI * 4 + phase) * 55, cy + Math.sin(t * Math.PI * 4) * 35, 14, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'neon-waveform': {
      const bars = 16;
      const barWidth = 24;
      const startX = 76 + offsetX;
      for (let i = 0; i < bars; i++) {
        const norm = 0.25 + 0.75 * Math.abs(Math.sin(t * Math.PI * 4 + i * 0.48 + phase));
        const h = Math.round(norm * 190);
        ctx.fillStyle = i % 2 === 0 ? primary : secondary;
        ctx.fillRect(startX + i * 31, 180 - h / 2, barWidth, h);
      }
      break;
    }
    case 'kinetic-orbit':
    default: {
      ctx.fillStyle = primary;
      ctx.beginPath();
      ctx.arc(
        180 + t * 280 + offsetX,
        180 + Math.sin(t * Math.PI * 2 + phase) * 52,
        54,
        0,
        Math.PI * 2
      );
      ctx.fill();

      ctx.strokeStyle = secondary;
      ctx.lineWidth = 4;
      ctx.strokeRect(90 + offsetX, 70, 460, 220);

      ctx.fillStyle = primary;
      ctx.beginPath();
      ctx.arc(460 - t * 260 + offsetX, 180 - Math.cos(t * Math.PI * 2) * 44, 16, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
  }

  // Timecode bar & clean frame index for perceptual differentiation across 3.0s
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(60, 324, 520, 4);
  ctx.fillStyle = primary;
  ctx.fillRect(60, 324, Math.max(8, Math.round(520 * t)), 4);

  if (variant === 'modified') {
    ctx.fillStyle = 'rgba(255,255,255,0.68)';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('REPOST @CLIPHUB', 410, 312);
  }
}

/**
 * Generates a real playable 3-second WebM video file using HTML5 Canvas + MediaRecorder
 * so users can test real SHA-256 hashing and perceptual frame extraction without needing an external MP4 on disk.
 * Can optionally apply a simulated modification (brightness shift / watermark / crop) for local scanner testing.
 */
export async function generateTestVideoBlob(options?: {
  variant?: 'original' | 'modified';
  presetId?: SamplePresetId;
  durationSec?: number;
  variationSeed?: number;
}): Promise<File> {
  const variant = options?.variant ?? 'original';
  const preset =
    SAMPLE_VIDEO_PRESETS.find((p) => p.id === options?.presetId) ?? SAMPLE_VIDEO_PRESETS[0];
  const durationSec = Math.max(1, options?.durationSec ?? DEFAULT_SAMPLE_DURATION_SEC);
  const variationSeed = options?.variationSeed ?? 0;

  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 360;
  canvas.style.cssText =
    'position:fixed;left:0;top:0;width:640px;height:360px;opacity:0.001;pointer-events:none;z-index:-9999;';
  document.body.appendChild(canvas);

  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');

    drawPresetFrame(ctx, preset, 0, variant, variationSeed);

    const stream = canvas.captureStream(25);
    const videoTrack = stream.getVideoTracks()[0] as
      | (MediaStreamTrack & { requestFrame?: () => void })
      | undefined;

    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
      ? 'video/webm;codecs=vp8'
      : MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
    const recorder = new MediaRecorder(stream, { mimeType });
    const chunks: BlobPart[] = [];

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    const stopped = new Promise<Blob>((resolve) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
    });

    recorder.start(200);
    if (videoTrack && typeof videoTrack.requestFrame === 'function') {
      videoTrack.requestFrame();
    }
    await new Promise((r) => setTimeout(r, 80));

    // Record ~3.2s wall-clock so Chrome <video> displays full 0:03 duration
    const totalMs = Math.max(durationSec * 1000 + 200, 3200);
    const frameIntervalMs = 45;
    const startedAt = performance.now();

    while (true) {
      const elapsed = performance.now() - startedAt;
      const t = Math.min(1, elapsed / totalMs);
      drawPresetFrame(ctx, preset, t, variant, variationSeed);
      if (videoTrack && typeof videoTrack.requestFrame === 'function') {
        videoTrack.requestFrame();
      }
      if (elapsed >= totalMs) break;
      await new Promise((r) => setTimeout(r, frameIntervalMs));
    }

    if (recorder.state === 'recording') {
      try {
        recorder.requestData();
      } catch {
        // ignore if unsupported
      }
      await new Promise((r) => setTimeout(r, 60));
      recorder.stop();
    }
    const blob = await stopped;
    stream.getTracks().forEach((track) => track.stop());

    if (blob.size < 1024) {
      throw new Error(`Recorded WebM stream for ${preset.title} was empty (${blob.size} bytes).`);
    }

    const suffix = variationSeed > 0 ? `_v${variationSeed + 1}` : '';
    const filename =
      variant === 'modified'
        ? `suspected_reupload_${preset.filenameSlug}${suffix}.webm`
        : `${preset.filenameSlug}${suffix}.webm`;
    return new File([blob], filename, { type: 'video/webm' });
  } finally {
    canvas.remove();
  }
}

/**
 * Generates multiple distinct 3-second playable WebM sample videos concurrently in ~3.3 seconds wall-clock time,
 * with automatic sequential retry if the browser encoder drops an offscreen stream.
 */
export async function generateSampleVideoBatch(
  presets: SampleVideoPreset[],
  variationSeed = 0
): Promise<GeneratedSampleVideoItem[]> {
  const buildOne = async (preset: SampleVideoPreset): Promise<GeneratedSampleVideoItem> => {
    let file: File;
    try {
      file = await generateTestVideoBlob({
        variant: 'original',
        presetId: preset.id,
        durationSec: preset.durationSec,
        variationSeed,
      });
    } catch {
      file = await generateTestVideoBlob({
        variant: 'original',
        presetId: preset.id,
        durationSec: preset.durationSec,
        variationSeed,
      });
    }
    const sha256Preview = await computeFileSha256(file);
    return {
      id: `${preset.id}_${variationSeed}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      preset:
        variationSeed > 0
          ? {
              ...preset,
              title: `${preset.title.replace(/\s*\(3s\)$/, '')} Take ${variationSeed + 1} (3s)`,
            }
          : preset,
      file,
      previewUrl: URL.createObjectURL(file),
      durationSec: preset.durationSec,
      resolution: '640x360',
      sha256Preview,
      variationSeed,
    };
  };

  return Promise.all(presets.map((preset) => buildOne(preset)));
}

