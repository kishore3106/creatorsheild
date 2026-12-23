import type { FrameFingerprint, MatchedSegment, SimilarityTier } from '../types/creatorshield';

/**
 * Computes a 64-bit Difference Hash (dHash) from a 9x8 grayscale luminance array (72 values in [0, 255]).
 * Each row compares 8 adjacent horizontal pixel pairs: bit = left > right ? 1 : 0.
 * Brightness-invariant across uniform scaling and resilient to resizing/recompression.
 */
export function computeDHashFromGrayscale9x8(luma9x8: ArrayLike<number>): string {
  if (luma9x8.length < 72) {
    throw new Error(`Expected 72 luminance values (9x8), received ${luma9x8.length}`);
  }
  let hex = '';
  for (let row = 0; row < 8; row++) {
    let byteVal = 0;
    const rowOffset = row * 9;
    for (let col = 0; col < 8; col++) {
      const left = luma9x8[rowOffset + col];
      const right = luma9x8[rowOffset + col + 1];
      if (left > right) {
        byteVal |= 1 << (7 - col);
      }
    }
    hex += byteVal.toString(16).padStart(2, '0');
  }
  return hex;
}

/**
 * Computes Hamming distance between two equal-length hex dHash strings (0 = identical, 64 = completely inverted).
 */
export function computeHammingDistance(hashA: string, hashB: string): number {
  const cleanA = hashA.trim().toLowerCase();
  const cleanB = hashB.trim().toLowerCase();
  if (cleanA.length !== cleanB.length || cleanA.length === 0) {
    throw new Error('dHash strings must be non-empty and of equal length');
  }
  let distance = 0;
  for (let i = 0; i < cleanA.length; i++) {
    const xor = parseInt(cleanA[i], 16) ^ parseInt(cleanB[i], 16);
    if (Number.isNaN(xor)) {
      throw new Error('Invalid hexadecimal character in dHash');
    }
    // Popcount 4-bit nibble
    distance += ((xor >> 0) & 1) + ((xor >> 1) & 1) + ((xor >> 2) & 1) + ((xor >> 3) & 1);
  }
  return distance;
}

export function computePerceptualSimilarity(hashA: string, hashB: string): number {
  const totalBits = hashA.trim().length * 4;
  const dist = computeHammingDistance(hashA, hashB);
  const ratio = Math.max(0, 1 - dist / totalBits);
  return Math.round(ratio * 1000) / 10;
}

export function classifySimilarity(visualSimilarity: number, audioSimilarity: number): SimilarityTier {
  const combined = visualSimilarity * 0.72 + audioSimilarity * 0.28;
  if (combined >= 84 || visualSimilarity >= 86) return 'High similarity';
  if (combined >= 62 || visualSimilarity >= 65) return 'Medium similarity';
  return 'Low similarity';
}

/**
 * Computes cosine similarity (0-100%) between two normalized spectral audio fingerprint vectors.
 */
export function computeAudioSimilarity(vecA: number[], vecB: number[]): number {
  if (vecA.length === 0 || vecB.length === 0) return 0;
  const len = Math.min(vecA.length, vecB.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }
  if (normA === 0 || normB === 0) return 0;
  const cosine = Math.max(0, Math.min(1, dot / (Math.sqrt(normA) * Math.sqrt(normB))));
  return Math.round(cosine * 1000) / 10;
}

export interface SequenceComparisonReport {
  visualSimilarity: number;
  matchingFrameCount: number;
  totalFramesCompared: number;
  matchedSegments: MatchedSegment[];
  detectedModifications: string[];
}

/**
 * Aligns two frame fingerprint sequences, finds matching timestamps (even under partial reuse or speed shifts),
 * and infers likely transformations (brightness shift, cropping/re-encoding, partial clip reuse, speed scaling).
 */
export function analyzeFrameSequenceMatch(
  originalFrames: FrameFingerprint[],
  suspectedFrames: FrameFingerprint[],
  exactShaMatch = false
): SequenceComparisonReport {
  if (originalFrames.length === 0 || suspectedFrames.length === 0) {
    return {
      visualSimilarity: 0,
      matchingFrameCount: 0,
      totalFramesCompared: Math.max(originalFrames.length, suspectedFrames.length),
      matchedSegments: [],
      detectedModifications: [],
    };
  }

  if (exactShaMatch) {
    const durationEnd = originalFrames[originalFrames.length - 1]?.timestampSec ?? 0;
    return {
      visualSimilarity: 100,
      matchingFrameCount: originalFrames.length,
      totalFramesCompared: originalFrames.length,
      matchedSegments: [
        {
          originalStartSec: originalFrames[0]?.timestampSec ?? 0,
          originalEndSec: durationEnd,
          suspectedStartSec: suspectedFrames[0]?.timestampSec ?? 0,
          suspectedEndSec: suspectedFrames[suspectedFrames.length - 1]?.timestampSec ?? durationEnd,
          frameSimilarity: 100,
        },
      ],
      detectedModifications: ['Exact SHA-256 Bitstream Duplicate'],
    };
  }

  const pairScores: Array<{
    origIdx: number;
    suspIdx: number;
    sim: number;
    lumaDelta: number;
  }> = [];

  for (let s = 0; s < suspectedFrames.length; s++) {
    let bestSim = 0;
    let bestOrigIdx = 0;
    let bestLumaDelta = 0;

    for (let o = 0; o < originalFrames.length; o++) {
      const sim = computePerceptualSimilarity(originalFrames[o].dHash, suspectedFrames[s].dHash);
      if (sim > bestSim) {
        bestSim = sim;
        bestOrigIdx = o;
        bestLumaDelta = suspectedFrames[s].lumaMean - originalFrames[o].lumaMean;
      }
    }

    pairScores.push({
      origIdx: bestOrigIdx,
      suspIdx: s,
      sim: bestSim,
      lumaDelta: bestLumaDelta,
    });
  }

  const matchedPairs = pairScores.filter((p) => p.sim >= 72);
  const avgSim =
    pairScores.reduce((acc, p) => acc + p.sim, 0) / Math.max(1, pairScores.length);

  // Group contiguous matched frames into matched video segments
  const matchedSegments: MatchedSegment[] = [];
  let currentSegment: {
    origStart: number;
    origEnd: number;
    suspStart: number;
    suspEnd: number;
    sims: number[];
  } | null = null;

  for (const pair of pairScores) {
    if (pair.sim >= 72) {
      const oTime = originalFrames[pair.origIdx].timestampSec;
      const sTime = suspectedFrames[pair.suspIdx].timestampSec;
      if (!currentSegment) {
        currentSegment = {
          origStart: oTime,
          origEnd: oTime + 2,
          suspStart: sTime,
          suspEnd: sTime + 2,
          sims: [pair.sim],
        };
      } else {
        currentSegment.origEnd = Math.max(currentSegment.origEnd, oTime + 2);
        currentSegment.suspEnd = Math.max(currentSegment.suspEnd, sTime + 2);
        currentSegment.sims.push(pair.sim);
      }
    } else if (currentSegment) {
      const meanSegSim =
        currentSegment.sims.reduce((a, b) => a + b, 0) / currentSegment.sims.length;
      matchedSegments.push({
        originalStartSec: currentSegment.origStart,
        originalEndSec: currentSegment.origEnd,
        suspectedStartSec: currentSegment.suspStart,
        suspectedEndSec: currentSegment.suspEnd,
        frameSimilarity: Math.round(meanSegSim * 10) / 10,
      });
      currentSegment = null;
    }
  }

  if (currentSegment) {
    const meanSegSim =
      currentSegment.sims.reduce((a, b) => a + b, 0) / currentSegment.sims.length;
    matchedSegments.push({
      originalStartSec: currentSegment.origStart,
      originalEndSec: currentSegment.origEnd,
      suspectedStartSec: currentSegment.suspStart,
      suspectedEndSec: currentSegment.suspEnd,
      frameSimilarity: Math.round(meanSegSim * 10) / 10,
    });
  }

  const detectedModifications: string[] = [];
  if (matchedPairs.length > 0) {
    const meanAbsLumaDelta =
      matchedPairs.reduce((acc, p) => acc + Math.abs(p.lumaDelta), 0) / matchedPairs.length;
    if (meanAbsLumaDelta > 12) {
      detectedModifications.push('Brightness / Color Filter Shift');
    }
    if (avgSim >= 72 && avgSim < 96) {
      detectedModifications.push('Cropping / Re-encoding / Watermark Overlay');
    }
    if (suspectedFrames.length < originalFrames.length * 0.75) {
      detectedModifications.push('Partial Video Reuse (Clipped Segment)');
    }
    const origSpan =
      (originalFrames[originalFrames.length - 1]?.timestampSec ?? 0) -
      (originalFrames[0]?.timestampSec ?? 0);
    const suspSpan =
      (suspectedFrames[suspectedFrames.length - 1]?.timestampSec ?? 0) -
      (suspectedFrames[0]?.timestampSec ?? 0);
    if (origSpan > 0 && suspSpan > 0 && Math.abs(origSpan - suspSpan) / origSpan > 0.15) {
      detectedModifications.push('Playback Speed / Trim Adjustment');
    }
  }

  return {
    visualSimilarity: Math.round(avgSim * 10) / 10,
    matchingFrameCount: matchedPairs.length,
    totalFramesCompared: suspectedFrames.length,
    matchedSegments,
    detectedModifications,
  };
}

/**
 * Generates a deterministic spectral audio vector from arbitrary raw binary bytes
 * (used when Web Audio API cannot decode a raw container or on server-side analysis).
 */
export function buildSpectralSignatureFromBytes(bytes: Uint8Array, bins = 24): number[] {
  const vector = new Array<number>(bins).fill(0);
  if (bytes.length === 0) return vector;
  const stride = Math.max(1, Math.floor(bytes.length / 4096));
  for (let i = 0; i < bytes.length; i += stride) {
    const bin = (bytes[i] + (i % bins)) % bins;
    vector[bin] += bytes[i] / 255;
  }
  const maxVal = Math.max(...vector, 1);
  return vector.map((v) => Math.round((v / maxVal) * 1000) / 1000);
}
