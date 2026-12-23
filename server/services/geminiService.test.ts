import assert from 'node:assert/strict';
import test from 'node:test';
import { extractGroundingResult } from './geminiService';

test('extractGroundingResult deduplicates web citation URIs and keeps titles & queries', () => {
  const result = extractGroundingResult(
    'Found two public repost references on video platforms.',
    [
      {
        groundingMetadata: {
          webSearchQueries: ['"Kinetic Synthwave" reupload', '  ', 'CreatorShield video'],
          groundingChunks: [
            { web: { uri: 'https://www.youtube.com/watch?v=abc123', title: 'YouTube Re-upload' } },
            { web: { uri: 'https://www.youtube.com/watch?v=abc123', title: 'Duplicate URL' } },
            { web: { uri: 'https://example.com/mirror', title: '' } },
            {},
          ],
        },
      },
    ]
  );

  assert.equal(result.summary, 'Found two public repost references on video platforms.');
  assert.deepEqual(result.sources, [
    { title: 'YouTube Re-upload', uri: 'https://www.youtube.com/watch?v=abc123' },
    { title: 'https://example.com/mirror', uri: 'https://example.com/mirror' },
  ]);
  assert.deepEqual(result.searchQueries, ['"Kinetic Synthwave" reupload', 'CreatorShield video']);
});

test('extractGroundingResult provides safe fallback when response text and chunks are empty', () => {
  const result = extractGroundingResult(undefined, undefined);
  assert.equal(result.summary, 'No live search findings were returned for this query.');
  assert.deepEqual(result.sources, []);
  assert.deepEqual(result.searchQueries, []);
});
