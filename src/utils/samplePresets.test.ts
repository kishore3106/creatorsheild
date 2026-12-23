import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SAMPLE_DURATION_SEC,
  SAMPLE_VIDEO_PRESETS,
  selectSamplePresetBatch,
} from './samplePresets';

test('every sample preset defines a 3-second duration and distinct metadata', () => {
  assert.ok(SAMPLE_VIDEO_PRESETS.length >= 6);
  const ids = new Set<string>();
  for (const preset of SAMPLE_VIDEO_PRESETS) {
    assert.equal(preset.durationSec, DEFAULT_SAMPLE_DURATION_SEC);
    assert.equal(preset.durationSec, 3);
    assert.ok(preset.title.trim().length > 0);
    assert.ok(preset.filenameSlug.trim().length > 0);
    assert.equal(ids.has(preset.id), false);
    ids.add(preset.id);
  }
});

test('selectSamplePresetBatch yields non-overlapping 3-video batches before cycling', () => {
  const first = selectSamplePresetBatch([], 3);
  assert.equal(first.presets.length, 3);
  assert.equal(first.cycleIndex, 0);

  const second = selectSamplePresetBatch(
    first.presets.map((p) => p.id),
    3
  );
  assert.equal(second.presets.length, 3);
  const overlap = second.presets.filter((p) => first.presets.some((f) => f.id === p.id));
  assert.equal(overlap.length, 0);

  const third = selectSamplePresetBatch(
    [...first.presets, ...second.presets].map((p) => p.id),
    3
  );
  assert.equal(third.presets.length, 3);
  assert.ok(third.cycleIndex >= 1);
});
