import assert from 'node:assert/strict';
import test from 'node:test';
import { formatApiErrorMessage, normalizeSearchGroundingResult } from './grounding';

test('normalizeSearchGroundingResult preserves valid grounding response', () => {
  const result = normalizeSearchGroundingResult({
    summary: 'Found one mirror clip on public web.',
    sources: [
      { title: 'Mirror Page', uri: 'https://example.com/video' },
      { title: 'Duplicate URI', uri: 'https://example.com/video' },
    ],
    searchQueries: ['"Chronos Cyber Tunnel" reupload', ''],
  });

  assert.equal(result.summary, 'Found one mirror clip on public web.');
  assert.equal(result.sources.length, 1);
  assert.equal(result.sources[0].title, 'Mirror Page');
  assert.deepEqual(result.searchQueries, ['"Chronos Cyber Tunnel" reupload']);
});

test('normalizeSearchGroundingResult prevents undefined length crashes on partial objects', () => {
  const missingArrays = normalizeSearchGroundingResult({
    summary: 'Partial payload without arrays',
  });
  assert.equal(missingArrays.summary, 'Partial payload without arrays');
  assert.deepEqual(missingArrays.sources, []);
  assert.deepEqual(missingArrays.searchQueries, []);

  const empty = normalizeSearchGroundingResult(undefined);
  assert.deepEqual(empty.sources, []);
  assert.deepEqual(empty.searchQueries, []);
  assert.ok(empty.summary.length > 0);
});

test('normalizeSearchGroundingResult throws formatted error when error-only payload is passed', () => {
  assert.throws(
    () =>
      normalizeSearchGroundingResult({
        error: '{"error":{"code":429,"message":"You exceeded your current quota","status":"RESOURCE_EXHAUSTED"}}',
      }),
    /quota limit reached/i
  );
});

test('formatApiErrorMessage cleans HTML responses and Gemini quota JSON errors', () => {
  assert.match(
    formatApiErrorMessage('<!doctype html><html><body>502</body></html>'),
    /proxy returned HTML instead of JSON/i
  );
  assert.match(
    formatApiErrorMessage(
      '{"error":{"code":429,"message":"You exceeded your current quota","status":"RESOURCE_EXHAUSTED"}}'
    ),
    /quota limit reached/i
  );
});
