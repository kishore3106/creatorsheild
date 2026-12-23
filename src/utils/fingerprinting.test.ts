import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDHashFromGrayscale9x8,
  computeHammingDistance,
  computePerceptualSimilarity,
  classifySimilarity,
  computeAudioSimilarity,
  analyzeFrameSequenceMatch,
} from './fingerprinting';

test('computeDHashFromGrayscale9x8 produces 16-hex char (64-bit) hash invariant under uniform brightness shift', () => {
  const baseGradient = new Array<number>(72);
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 9; c++) {
      baseGradient[r * 9 + c] = c * 20 + r * 3;
    }
  }
  const brightened = baseGradient.map((v) => Math.min(255, v + 35));

  const hashA = computeDHashFromGrayscale9x8(baseGradient);
  const hashB = computeDHashFromGrayscale9x8(brightened);

  assert.equal(hashA.length, 16);
  assert.equal(hashA, hashB);
});

test('computeHammingDistance and computePerceptualSimilarity quantify bit-level similarity accurately', () => {
  assert.equal(computeHammingDistance('ffffffffffffffff', 'ffffffffffffffff'), 0);
  assert.equal(computeHammingDistance('ffffffffffffffff', '0000000000000000'), 64);
  assert.equal(computeHammingDistance('fffffffffffffffe', 'ffffffffffffffff'), 1);

  assert.equal(computePerceptualSimilarity('ffffffffffffffff', 'ffffffffffffffff'), 100);
  assert.equal(computePerceptualSimilarity('ffffffffffffffff', '0000000000000000'), 0);
  assert.ok(computePerceptualSimilarity('fffffffffffffffe', 'ffffffffffffffff') > 98);
});

test('classifySimilarity maps visual and audio scores into High, Medium, and Low tiers', () => {
  assert.equal(classifySimilarity(92, 85), 'High similarity');
  assert.equal(classifySimilarity(74, 65), 'Medium similarity');
  assert.equal(classifySimilarity(35, 20), 'Low similarity');
});

test('computeAudioSimilarity computes normalized cosine similarity', () => {
  assert.equal(computeAudioSimilarity([1, 2, 3], [1, 2, 3]), 100);
  assert.equal(computeAudioSimilarity([1, 0, 0], [0, 1, 0]), 0);
  assert.ok(computeAudioSimilarity([0.8, 0.5, 0.2], [0.75, 0.52, 0.25]) > 98);
});

test('analyzeFrameSequenceMatch detects partial reuse and brightness shifts across frame sequences', () => {
  const original = [
    { timestampSec: 0, dHash: 'aaaaaaaaaaaaaaaa', lumaMean: 90 },
    { timestampSec: 2, dHash: 'bbbbbbbbbbbbbbbb', lumaMean: 95 },
    { timestampSec: 4, dHash: 'cccccccccccccccc', lumaMean: 100 },
    { timestampSec: 6, dHash: 'dddddddddddddddd', lumaMean: 105 },
    { timestampSec: 8, dHash: 'eeeeeeeeeeeeeeee', lumaMean: 110 },
  ];

  // Partial clip (2 frames) with slight bit flips and +22 brightness shift
  const suspected = [
    { timestampSec: 0, dHash: 'bbbbbbbbbbbbbbba', lumaMean: 118 },
    { timestampSec: 2, dHash: 'cccccccccccccccd', lumaMean: 125 },
  ];

  const report = analyzeFrameSequenceMatch(original, suspected);
  assert.equal(report.matchingFrameCount, 2);
  assert.ok(report.visualSimilarity >= 90);
  assert.equal(report.matchedSegments.length, 1);
  assert.ok(report.detectedModifications.includes('Brightness / Color Filter Shift'));
  assert.ok(report.detectedModifications.includes('Partial Video Reuse (Clipped Segment)'));
});
