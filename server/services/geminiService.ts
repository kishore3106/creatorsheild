import { GoogleGenAI, Type } from '@google/genai';

function getGeminiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface AiSimilarityInput {
  originalTitle: string;
  suspectedTitle: string;
  platform: string;
  visualSimilarity: number;
  audioSimilarity: number;
  detectedModifications: string[];
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface SearchGroundingResult {
  summary: string;
  sources: GroundingSource[];
  searchQueries: string[];
}

interface RawGroundingCandidate {
  groundingMetadata?: {
    groundingChunks?: Array<{
      web?: {
        uri?: string;
        title?: string;
      };
    }>;
    webSearchQueries?: string[];
  };
}

export function extractGroundingResult(
  text: string | undefined,
  candidates: RawGroundingCandidate[] | undefined
): SearchGroundingResult {
  const metadata = candidates?.[0]?.groundingMetadata;
  const rawChunks = metadata?.groundingChunks ?? [];
  const seenUris = new Set<string>();
  const sources: GroundingSource[] = [];

  for (const chunk of rawChunks) {
    const uri = chunk?.web?.uri?.trim();
    if (!uri || seenUris.has(uri)) continue;
    seenUris.add(uri);
    sources.push({
      title: chunk.web?.title?.trim() || uri,
      uri,
    });
  }

  const searchQueries = Array.isArray(metadata?.webSearchQueries)
    ? metadata.webSearchQueries.filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
    : [];

  return {
    summary: (text ?? '').trim() || 'No live search findings were returned for this query.',
    sources,
    searchQueries,
  };
}

export async function analyzeMatchWithGemini(input: AiSimilarityInput): Promise<{
  summary: string;
  recommendedAction: string;
  confidenceNote: string;
}> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Analyze this automated copyright detection comparison and provide a concise forensic summary, recommended creator action, and an evidentiary note distinguishing machine similarity from legal proof.
Original Video: "${input.originalTitle}"
Suspected Video: "${input.suspectedTitle}" on ${input.platform}
Visual Perceptual Similarity (dHash): ${input.visualSimilarity}%
Audio Spectral Similarity: ${input.audioSimilarity}%
Detected Modifications: ${input.detectedModifications.join(', ') || 'None'}`,
    config: {
      systemInstruction:
        'You are a technical digital media forensics analyst for CreatorShield. Be objective, concise, and never state that similarity percentages alone constitute legal proof.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          recommendedAction: { type: Type.STRING },
          confidenceNote: { type: Type.STRING },
        },
        required: ['summary', 'recommendedAction', 'confidenceNote'],
      },
    },
  });

  const raw = (response.text ?? '{}').trim();
  return JSON.parse(raw) as {
    summary: string;
    recommendedAction: string;
    confidenceNote: string;
  };
}

export async function searchCopyrightGroundingWithGemini(input: {
  videoTitle: string;
  creatorName: string;
  platforms: string[];
  publishingLinks?: string[];
  suspectedUrl?: string;
}): Promise<SearchGroundingResult> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }

  const officialLinks = (input.publishingLinks || []).filter(Boolean).join(', ') || 'None specified';
  const prompt = [
    `Use live Google Search to check public web pages and video platforms (${input.platforms.join(', ') || 'YouTube, Instagram, TikTok, Public Web'}) for public re-uploads, mirror channels, compilation clips, or references matching this protected video:`,
    `Video Title: "${input.videoTitle}"`,
    `Original Creator: "${input.creatorName}"`,
    `Official Creator URLs (do not flag these as unauthorized): ${officialLinks}`,
    input.suspectedUrl ? `Suspected URL to investigate: ${input.suspectedUrl}` : '',
    'Summarize any public URLs, channel references, or repost discussions found, clearly distinguishing verified public web results from unverified claims. Keep it concise.',
  ]
    .filter(Boolean)
    .join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      tools: [{ googleSearch: {} }],
      systemInstruction:
        'You are a digital copyright discovery assistant for CreatorShield. Only report public URLs and facts grounded in search results. Never fabricate URLs or claim legal ownership adjudication.',
    },
  });

  return extractGroundingResult(
    response.text,
    response.candidates as RawGroundingCandidate[] | undefined
  );
}

export async function searchPlatformPolicyWithGemini(input: {
  platform: string;
  videoTitle: string;
  suspectedUrl?: string;
}): Promise<SearchGroundingResult> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }

  const prompt = [
    `Find the current official copyright infringement / DMCA takedown reporting procedure and official submission portal for ${input.platform}.`,
    `Context: Creator is preparing technical evidence (SHA-256 hash, perceptual dHash frame timestamps, and blockchain proof) for "${input.videoTitle}".`,
    input.suspectedUrl ? `Reported platform URL: ${input.suspectedUrl}` : '',
    'List the official copyright reporting form URL(s), required documentation fields, and concise submission steps.',
  ]
    .filter(Boolean)
    .join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      tools: [{ googleSearch: {} }],
      systemInstruction:
        'You are a copyright compliance guide for CreatorShield. Provide factual instructions grounded strictly in current official platform documentation.',
    },
  });

  return extractGroundingResult(
    response.text,
    response.candidates as RawGroundingCandidate[] | undefined
  );
}

export interface ImageGenerateOrEditInput {
  prompt: string;
  aspectRatio?: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
  imageSize?: '1K' | '2K' | '4K';
  sourceImageBase64?: string;
  sourceImageMimeType?: string;
}

export async function generateOrEditImageWithGemini(input: ImageGenerateOrEditInput): Promise<{
  imageDataUrl: string;
  mimeType: string;
  caption: string;
}> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }

  const parts: Array<{ text: string } | { inlineData: { data: string; mimeType: string } }> = [];
  if (input.sourceImageBase64 && input.sourceImageMimeType) {
    parts.push({
      inlineData: {
        data: input.sourceImageBase64,
        mimeType: input.sourceImageMimeType,
      },
    });
  }
  parts.push({ text: input.prompt });

  const response = await ai.models.generateContent({
    model: 'gemini-nano-banana-2.1',
    contents: { parts },
    config: {
      imageConfig: {
        aspectRatio: input.aspectRatio || '1:1',
        imageSize: input.imageSize || '1K',
      },
    },
  });

  let imageDataUrl = '';
  let mimeType = 'image/png';
  const textNotes: string[] = [];

  for (const part of response.candidates?.[0]?.content?.parts ?? []) {
    if (part.inlineData?.data) {
      mimeType = part.inlineData.mimeType ?? 'image/png';
      imageDataUrl = `data:${mimeType};base64,${part.inlineData.data}`;
    } else if (part.text) {
      textNotes.push(part.text);
    }
  }

  if (!imageDataUrl) {
    throw new Error(
      textNotes.join(' ').trim() || 'Model did not return an image asset for this prompt.'
    );
  }

  return {
    imageDataUrl,
    mimeType,
    caption: textNotes.join(' ').trim(),
  };
}

export interface AnimateImageToVideoInput {
  imageBase64: string;
  mimeType: string;
  prompt: string;
  aspectRatio: '16:9' | '9:16';
  duration?: '3s' | '5s' | '10s';
}

export async function animateImageToVideoWithGemini(
  input: AnimateImageToVideoInput
): Promise<{
  videoDataUrl: string;
  mimeType: string;
  aspectRatio: '16:9' | '9:16';
  duration: string;
}> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }

  const duration = input.duration || '3s';
  const interaction = await ai.interactions.create(
    {
      model: 'gemini-omni-1.2-flash',
      input: [
        {
          type: 'image',
          mime_type: input.mimeType,
          data: input.imageBase64,
        },
        {
          type: 'text',
          text: input.prompt,
        },
      ],
      background: false,
      store: false,
      stream: false,
      response_format: {
        type: 'video',
        aspect_ratio: input.aspectRatio,
        duration,
        resolution: '720p',
      },
    },
    { timeout: 300000 }
  );

  const videoPart = interaction.output_video as
    | { data?: string; uri?: string; mime_type?: string }
    | null
    | undefined;

  if (videoPart?.data) {
    const mime = videoPart.mime_type || 'video/mp4';
    return {
      videoDataUrl: `data:${mime};base64,${videoPart.data}`,
      mimeType: mime,
      aspectRatio: input.aspectRatio,
      duration,
    };
  }

  if (videoPart?.uri) {
    return {
      videoDataUrl: videoPart.uri,
      mimeType: videoPart.mime_type || 'video/mp4',
      aspectRatio: input.aspectRatio,
      duration,
    };
  }

  throw new Error('Omni Flash Interactions API completed without returning a video output.');
}


