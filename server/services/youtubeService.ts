export interface YouTubeCandidate {
  videoId: string;
  title: string;
  channelTitle: string;
  channelId: string;
  publishedAt: string;
  thumbnailUrl: string;
  watchUrl: string;
  viewCount?: string;
  isDemo: boolean;
}

export interface YouTubeDiscoveryResponse {
  configured: boolean;
  source: 'YOUTUBE_DATA_API_V3' | 'DEMO_MODE';
  candidates: YouTubeCandidate[];
  notice: string;
}

export async function searchYouTubeCandidates(
  query: string,
  maxResults = 5
): Promise<YouTubeDiscoveryResponse> {
  const apiKey = process.env.YOUTUBE_API_KEY?.trim();

  if (!apiKey) {
    return {
      configured: false,
      source: 'DEMO_MODE',
      notice:
        'YOUTUBE_API_KEY is not configured in server secrets. Returning clearly labeled DEMO DATA candidates.',
      candidates: [
        {
          videoId: 'demo_yt_01',
          title: `${query.slice(0, 38)} — Free Loop Repost`,
          channelTitle: 'MotionVaultDaily (Demo)',
          channelId: 'UC_DEMO_01',
          publishedAt: new Date(Date.now() - 86400000 * 2).toISOString(),
          thumbnailUrl: '/src/assets/images/thumb_kinetic_synth_1795749372653.jpg',
          watchUrl: 'https://www.youtube.com/watch?v=demo_cs_8841',
          viewCount: '14,820',
          isDemo: true,
        },
        {
          videoId: 'demo_yt_02',
          title: `Compilation Edit: ${query.slice(0, 28)} [4K]`,
          channelTitle: 'VisualClipsArchive (Demo)',
          channelId: 'UC_DEMO_02',
          publishedAt: new Date(Date.now() - 86400000 * 5).toISOString(),
          thumbnailUrl: '/src/assets/images/thumb_optics_prism_1795749373734.jpg',
          watchUrl: 'https://www.youtube.com/watch?v=demo_cs_9105',
          viewCount: '4,310',
          isDemo: true,
        },
      ],
    };
  }

  const searchParams = new URLSearchParams({
    part: 'snippet',
    q: query,
    type: 'video',
    maxResults: String(Math.min(10, Math.max(1, maxResults))),
    key: apiKey,
  });

  const searchRes = await fetch(
    `https://www.googleapis.com/youtube/v3/search?${searchParams.toString()}`
  );
  if (!searchRes.ok) {
    const errText = await searchRes.text();
    throw new Error(`YouTube Data API search failed (${searchRes.status}): ${errText}`);
  }

  const searchJson = (await searchRes.json()) as {
    items?: Array<{
      id?: { videoId?: string };
      snippet?: {
        title?: string;
        channelTitle?: string;
        channelId?: string;
        publishedAt?: string;
        thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
      };
    }>;
  };

  const items = searchJson.items ?? [];
  const videoIds = items
    .map((item) => item.id?.videoId)
    .filter((id): id is string => Boolean(id));

  const viewMap = new Map<string, string>();
  if (videoIds.length > 0) {
    const videosParams = new URLSearchParams({
      part: 'statistics',
      id: videoIds.join(','),
      key: apiKey,
    });
    const videosRes = await fetch(
      `https://www.googleapis.com/youtube/v3/videos?${videosParams.toString()}`
    );
    if (videosRes.ok) {
      const videosJson = (await videosRes.json()) as {
        items?: Array<{ id?: string; statistics?: { viewCount?: string } }>;
      };
      for (const v of videosJson.items ?? []) {
        if (v.id && v.statistics?.viewCount) {
          viewMap.set(v.id, v.statistics.viewCount);
        }
      }
    }
  }

  const candidates: YouTubeCandidate[] = items
    .filter((item) => item.id?.videoId)
    .map((item) => {
      const vid = item.id!.videoId!;
      return {
        videoId: vid,
        title: item.snippet?.title ?? 'Untitled Video',
        channelTitle: item.snippet?.channelTitle ?? 'Unknown Channel',
        channelId: item.snippet?.channelId ?? '',
        publishedAt: item.snippet?.publishedAt ?? new Date().toISOString(),
        thumbnailUrl:
          item.snippet?.thumbnails?.high?.url ||
          item.snippet?.thumbnails?.medium?.url ||
          '/src/assets/images/thumb_kinetic_synth_1795749372653.jpg',
        watchUrl: `https://www.youtube.com/watch?v=${vid}`,
        viewCount: viewMap.get(vid),
        isDemo: false,
      };
    });

  return {
    configured: true,
    source: 'YOUTUBE_DATA_API_V3',
    candidates,
    notice: `Retrieved ${candidates.length} live public video candidates via YouTube Data API v3 (search.list + videos.list).`,
  };
}
