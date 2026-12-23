import type { GroundingSource, SearchGroundingResult } from '../types/creatorshield';

export function formatApiErrorMessage(raw: unknown): string {
  const text = typeof raw === 'string' ? raw.trim() : raw instanceof Error ? raw.message : String(raw ?? '');
  if (!text) return 'Request failed. Please try again.';

  // Strip HTML error/proxy pages cleanly
  if (/^\s*<!doctype html|^\s*<html/i.test(text)) {
    return 'Backend server was restarting or temporarily unreachable (proxy returned HTML instead of JSON). Please wait a moment and retry.';
  }

  // Try unwrapping nested Gemini / Google API JSON error payloads
  try {
    const parsed = JSON.parse(text) as {
      error?: string | { code?: number; message?: string; status?: string };
      message?: string;
    };
    if (parsed && typeof parsed === 'object') {
      if (typeof parsed.error === 'string') {
        return formatApiErrorMessage(parsed.error);
      }
      if (parsed.error && typeof parsed.error === 'object') {
        const innerMsg = typeof parsed.error.message === 'string' ? parsed.error.message.trim() : '';
        if (parsed.error.code === 429 || parsed.error.status === 'RESOURCE_EXHAUSTED') {
          return 'Live Google Search Grounding quota limit reached for the current Gemini tier. Please retry shortly or run local perceptual dHash comparison.';
        }
        if (innerMsg) return innerMsg;
      }
      if (typeof parsed.message === 'string' && parsed.message.trim()) {
        return parsed.message.trim();
      }
    }
  } catch {
    // Plain text message
  }

  if (text.includes('RESOURCE_EXHAUSTED') || text.includes('exceeded your current quota')) {
    return 'Live Google Search Grounding quota limit reached for the current Gemini tier. Please retry shortly or run local perceptual dHash comparison.';
  }

  return text;
}

export function normalizeSearchGroundingResult(raw: unknown): SearchGroundingResult {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};

  if (typeof obj.error === 'string' && obj.error.trim() && typeof obj.summary !== 'string') {
    throw new Error(formatApiErrorMessage(obj.error));
  }

  const rawSources = Array.isArray(obj.sources) ? obj.sources : [];
  const sources: GroundingSource[] = [];
  const seenUris = new Set<string>();

  for (const item of rawSources) {
    if (!item || typeof item !== 'object') continue;
    const entry = item as Record<string, unknown>;
    const uri = typeof entry.uri === 'string' ? entry.uri.trim() : '';
    if (!uri || seenUris.has(uri)) continue;
    seenUris.add(uri);
    const title = typeof entry.title === 'string' && entry.title.trim() ? entry.title.trim() : uri;
    sources.push({ title, uri });
  }

  const rawQueries = Array.isArray(obj.searchQueries) ? obj.searchQueries : [];
  const searchQueries = rawQueries
    .filter((q): q is string => typeof q === 'string')
    .map((q) => q.trim())
    .filter((q) => q.length > 0);

  const summary =
    typeof obj.summary === 'string' && obj.summary.trim()
      ? obj.summary.trim()
      : 'No live search findings were returned for this query.';

  return {
    summary,
    sources,
    searchQueries,
  };
}
