import { useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  Film,
  ImagePlus,
  Loader2,
  ShieldCheck,
  Sparkles,
  UploadCloud,
  Wand2,
} from 'lucide-react';
import { api } from '../services/api';
import { SAMPLE_VIDEO_PRESETS, selectSamplePresetBatch } from '../utils/samplePresets';
import {
  generateSampleVideoBatch,
  type GeneratedSampleVideoItem,
} from '../utils/videoProcessor';

interface MediaStudioPageProps {
  onUseVideoForRegistration: (file: File, suggestedTitle?: string, suggestedCategory?: string) => void;
}

function readFileAsBase64(file: File): Promise<{ base64: string; mimeType: string; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const commaIdx = dataUrl.indexOf(',');
      const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : '';
      resolve({
        base64,
        mimeType: file.type || 'image/png',
        dataUrl,
      });
    };
    reader.onerror = () => reject(new Error('Unable to read image file.'));
    reader.readAsDataURL(file);
  });
}

async function dataUrlToFile(dataUrl: string, filename: string, mimeType: string): Promise<File> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  return new File([blob], filename, { type: mimeType || blob.type || 'video/mp4' });
}

export function MediaStudioPage({ onUseVideoForRegistration }: MediaStudioPageProps) {
  const editImageInputRef = useRef<HTMLInputElement | null>(null);
  const videoPhotoInputRef = useRef<HTMLInputElement | null>(null);

  // Free Browser 3s Sample Videos Gallery
  const [samples, setSamples] = useState<GeneratedSampleVideoItem[]>([]);
  const [samplesLoading, setSamplesLoading] = useState(false);
  const [samplesCycle, setSamplesCycle] = useState(0);
  const [sampleError, setSampleError] = useState<string | null>(null);

  // Create & Edit Images (gemini-nano-banana-2.1)
  const [imgPrompt, setImgPrompt] = useState('');
  const [imgAspectRatio, setImgAspectRatio] = useState<'1:1' | '16:9' | '9:16' | '4:3' | '3:4'>('16:9');
  const [imgSize, setImgSize] = useState<'1K' | '2K'>('1K');
  const [sourceImageDataUrl, setSourceImageDataUrl] = useState<string | null>(null);
  const [sourceImageBase64, setSourceImageBase64] = useState<string | null>(null);
  const [sourceImageMime, setSourceImageMime] = useState<string>('image/png');
  const [generatedImageUrl, setGeneratedImageUrl] = useState<string | null>(null);
  const [generatedImageCaption, setGeneratedImageCaption] = useState<string>('');
  const [imgLoading, setImgLoading] = useState(false);
  const [imgError, setImgError] = useState<string | null>(null);

  // Animate Image into Video (gemini-omni-1.2-flash via Interactions API)
  const [animPhotoDataUrl, setAnimPhotoDataUrl] = useState<string | null>(null);
  const [animPhotoBase64, setAnimPhotoBase64] = useState<string | null>(null);
  const [animPhotoMime, setAnimPhotoMime] = useState<string>('image/png');
  const [animPrompt, setAnimPrompt] = useState(
    'Smooth cinematic camera push with subtle light reflections across surfaces.'
  );
  const [animAspectRatio, setAnimAspectRatio] = useState<'16:9' | '9:16'>('16:9');
  const [animDuration, setAnimDuration] = useState<'3s' | '5s' | '10s'>('3s');
  const [animVideoUrl, setAnimVideoUrl] = useState<string | null>(null);
  const [animVideoMime, setAnimVideoMime] = useState<string>('video/mp4');
  const [animLoading, setAnimLoading] = useState(false);
  const [animError, setAnimError] = useState<string | null>(null);

  const handleGenerateSampleBatch = async () => {
    setSampleError(null);
    setSamplesLoading(true);
    try {
      const existingIds = samples.map((s) => s.preset.id);
      const { presets, cycleIndex } = selectSamplePresetBatch(existingIds, 3);
      const batch = await generateSampleVideoBatch(presets, cycleIndex);
      setSamples((prev) => [...batch, ...prev]);
      setSamplesCycle(cycleIndex + 1);
    } catch (err: unknown) {
      setSampleError(err instanceof Error ? err.message : 'Unable to generate 3-second sample videos.');
    } finally {
      setSamplesLoading(false);
    }
  };

  const handleSelectEditSourceImage = async (file: File) => {
    setImgError(null);
    const parsed = await readFileAsBase64(file);
    setSourceImageDataUrl(parsed.dataUrl);
    setSourceImageBase64(parsed.base64);
    setSourceImageMime(parsed.mimeType);
  };

  const handleSelectAnimPhoto = async (file: File) => {
    setAnimError(null);
    const parsed = await readFileAsBase64(file);
    setAnimPhotoDataUrl(parsed.dataUrl);
    setAnimPhotoBase64(parsed.base64);
    setAnimPhotoMime(parsed.mimeType);
  };

  const handleCreateOrEditImage = async () => {
    if (!imgPrompt.trim()) {
      setImgError('Enter a text prompt to generate or edit an image.');
      return;
    }
    setImgError(null);
    setImgLoading(true);
    try {
      const res = await api.generateOrEditImage({
        prompt: imgPrompt.trim(),
        aspectRatio: imgAspectRatio,
        imageSize: imgSize,
        sourceImageBase64: sourceImageBase64 || undefined,
        sourceImageMimeType: sourceImageBase64 ? sourceImageMime : undefined,
      });
      setGeneratedImageUrl(res.imageDataUrl);
      setGeneratedImageCaption(res.caption);
    } catch (err: unknown) {
      setImgError(
        err instanceof Error
          ? err.message
          : 'Image generation requires a paid Gemini API key in Settings > Secrets.'
      );
    } finally {
      setImgLoading(false);
    }
  };

  const handleSendGeneratedImageToAnimator = () => {
    if (!generatedImageUrl) return;
    const commaIdx = generatedImageUrl.indexOf(',');
    const meta = commaIdx >= 0 ? generatedImageUrl.slice(5, commaIdx) : 'image/png;base64';
    const mime = meta.split(';')[0] || 'image/png';
    const b64 = commaIdx >= 0 ? generatedImageUrl.slice(commaIdx + 1) : '';
    setAnimPhotoDataUrl(generatedImageUrl);
    setAnimPhotoBase64(b64);
    setAnimPhotoMime(mime);
    setAnimError(null);
  };

  const handleAnimateImage = async () => {
    if (!animPhotoBase64) {
      setAnimError('Upload a source photo first to animate it into a video.');
      return;
    }
    setAnimError(null);
    setAnimLoading(true);
    try {
      const res = await api.animateImageToVideo({
        imageBase64: animPhotoBase64,
        mimeType: animPhotoMime,
        prompt: animPrompt.trim(),
        aspectRatio: animAspectRatio,
        duration: animDuration,
      });
      setAnimVideoUrl(res.videoDataUrl);
      setAnimVideoMime(res.mimeType);
    } catch (err: unknown) {
      setAnimError(
        err instanceof Error
          ? err.message
          : 'Image-to-video animation requires a paid Gemini API key in Settings > Secrets.'
      );
    } finally {
      setAnimLoading(false);
    }
  };

  const handleRegisterAnimatedVideo = async () => {
    if (!animVideoUrl) return;
    const file = await dataUrlToFile(
      animVideoUrl,
      `creatorshield_animated_${animAspectRatio.replace(':', 'x')}_${animDuration}.mp4`,
      animVideoMime
    );
    onUseVideoForRegistration(file, 'Animated Creator Asset', '3D Motion & VFX');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-white">Creator Media Studio</h2>
          <p className="text-sm text-[#A3A3A3]">
            Generate instant 3-second browser sample videos for free, or create images and animate photos into 16:9 / 9:16 clips.
          </p>
        </div>
        <button
          type="button"
          disabled={samplesLoading}
          onClick={() => void handleGenerateSampleBatch()}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#F5D547] hover:bg-[#E8C536] disabled:opacity-50 text-[#101010] text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          {samplesLoading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Rendering 3s Videos...</span>
            </>
          ) : (
            <>
              <Film className="w-4 h-4" />
              <span>{samples.length > 0 ? 'Load More 3s Sample Videos' : 'Generate 3s Sample Videos'}</span>
            </>
          )}
        </button>
      </div>

      {/* Free Multi-Video 3-Second Sample Generator Section */}
      <section className="p-6 rounded-xl border border-white/10 bg-[#191919] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-white">
              Multi-Sample 3-Second Video Generator (Free · No API Key Needed)
            </h3>
            <p className="text-xs text-[#A3A3A3]">
              Generates 3 distinct playable 3.0s WebM videos per click ({SAMPLE_VIDEO_PRESETS.length} visual styles). Select any clip to hash and register on Polygon Amoy.
            </p>
          </div>
          {samples.length > 0 && (
            <span className="text-xs font-mono text-[#F5D547]">
              {samples.length} clip(s) ready · Batch {samplesCycle}
            </span>
          )}
        </div>

        {sampleError && (
          <div className="p-3 rounded-lg border border-[#F05252]/40 bg-[#F05252]/10 text-xs text-[#F05252]">
            {sampleError}
          </div>
        )}

        {samples.length === 0 ? (
          <div className="p-8 rounded-xl border border-dashed border-white/15 bg-[#101010] text-center space-y-3">
            <p className="text-sm text-white font-medium">
              Click &quot;Generate 3s Sample Videos&quot; to render 3 distinct 3-second test videos concurrently.
            </p>
            <button
              type="button"
              disabled={samplesLoading}
              onClick={() => void handleGenerateSampleBatch()}
              className="px-4 py-2 rounded-lg bg-[#F5D547] hover:bg-[#E8C536] text-[#101010] text-xs font-semibold"
            >
              {samplesLoading ? 'Generating 3s Clips...' : 'Generate 3 Sample Videos (3s Each)'}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {samples.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-white/10 bg-[#101010] overflow-hidden flex flex-col"
              >
                <video
                  src={item.previewUrl}
                  controls
                  muted
                  loop
                  playsInline
                  className="w-full aspect-video bg-black"
                />
                <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#F5D547]">
                      <span>{item.durationSec}.0s · {item.resolution}</span>
                      <span>{(item.file.size / 1024).toFixed(0)} KB</span>
                    </div>
                    <div className="text-sm font-semibold text-white mt-1 truncate">
                      {item.preset.title}
                    </div>
                    <div className="text-[11px] font-mono text-[#A3A3A3] truncate mt-0.5">
                      SHA-256: {item.sha256Preview.slice(0, 16)}...
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-2 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() =>
                        onUseVideoForRegistration(
                          item.file,
                          item.preset.title,
                          item.preset.category
                        )
                      }
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#F5D547] hover:bg-[#E8C536] text-[#101010] text-xs font-semibold"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Register Video</span>
                    </button>
                    <a
                      href={item.previewUrl}
                      download={item.file.name}
                      aria-label={`Download ${item.preset.title}`}
                      className="p-2 rounded-lg border border-white/15 hover:border-[#F5D547] text-white"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* AI Image & Video Generation Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Create & Edit Images (gemini-nano-banana-2.1) */}
        <section className="p-6 rounded-xl border border-white/10 bg-[#191919] space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold text-white flex items-center gap-2">
                <Wand2 className="w-4 h-4 text-[#F5D547]" />
                <span>Create &amp; Edit Images</span>
              </h3>
              <p className="text-xs text-[#A3A3A3] mt-0.5">
                Generate artwork or edit an uploaded image with Gemini Nano Banana 2.1 (paid API key required).
              </p>
            </div>
          </div>

          {imgError && (
            <div className="p-3 rounded-lg border border-[#F5A623]/40 bg-[#F5A623]/10 text-xs text-[#F5A623] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{imgError}</span>
            </div>
          )}

          <div>
            <label htmlFor="studio-img-prompt" className="block text-xs font-medium text-[#A3A3A3] mb-1.5">
              Image Prompt
            </label>
            <textarea
              id="studio-img-prompt"
              rows={3}
              value={imgPrompt}
              onChange={(e) => setImgPrompt(e.target.value)}
              placeholder="Describe the artwork to create or edits to apply..."
              className="w-full p-3 rounded-lg bg-[#101010] border border-white/15 text-sm text-white focus:outline-none focus:border-[#F5D547]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="studio-img-ratio" className="block text-xs font-medium text-[#A3A3A3] mb-1.5">
                Aspect Ratio
              </label>
              <select
                id="studio-img-ratio"
                value={imgAspectRatio}
                onChange={(e) =>
                  setImgAspectRatio(e.target.value as '1:1' | '16:9' | '9:16' | '4:3' | '3:4')
                }
                className="w-full h-10 px-3 rounded-lg bg-[#101010] border border-white/15 text-sm text-white focus:outline-none focus:border-[#F5D547]"
              >
                <option value="16:9">16:9 Landscape</option>
                <option value="9:16">9:16 Portrait</option>
                <option value="1:1">1:1 Square</option>
                <option value="4:3">4:3 Standard</option>
                <option value="3:4">3:4 Vertical</option>
              </select>
            </div>
            <div>
              <label htmlFor="studio-img-size" className="block text-xs font-medium text-[#A3A3A3] mb-1.5">
                Resolution
              </label>
              <select
                id="studio-img-size"
                value={imgSize}
                onChange={(e) => setImgSize(e.target.value as '1K' | '2K')}
                className="w-full h-10 px-3 rounded-lg bg-[#101010] border border-white/15 text-sm text-white focus:outline-none focus:border-[#F5D547]"
              >
                <option value="1K">1K Resolution</option>
                <option value="2K">2K Resolution</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={editImageInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleSelectEditSourceImage(file);
              }}
            />
            <button
              type="button"
              onClick={() => editImageInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/15 bg-[#101010] hover:border-[#F5D547] text-xs text-white"
            >
              <ImagePlus className="w-3.5 h-3.5 text-[#F5D547]" />
              <span>{sourceImageDataUrl ? 'Change Source Image' : 'Upload Image to Edit (Optional)'}</span>
            </button>
            {sourceImageDataUrl && (
              <button
                type="button"
                onClick={() => {
                  setSourceImageDataUrl(null);
                  setSourceImageBase64(null);
                }}
                className="text-xs text-[#A3A3A3] hover:text-white underline"
              >
                Clear source
              </button>
            )}
          </div>

          {sourceImageDataUrl && (
            <img
              src={sourceImageDataUrl}
              alt="Source image for editing"
              className="w-36 h-24 object-cover rounded-lg border border-white/10"
            />
          )}

          <button
            type="button"
            disabled={imgLoading}
            onClick={() => void handleCreateOrEditImage()}
            className="w-full h-10 rounded-lg bg-[#F5D547] hover:bg-[#E8C536] disabled:opacity-50 text-[#101010] font-semibold text-sm flex items-center justify-center gap-2"
          >
            {imgLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Generating Image...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>{sourceImageDataUrl ? 'Edit Image' : 'Create Image'}</span>
              </>
            )}
          </button>

          {generatedImageUrl && (
            <div className="p-4 rounded-xl bg-[#101010] border border-white/10 space-y-3">
              <img
                src={generatedImageUrl}
                alt="Generated creator asset"
                className="w-full rounded-lg border border-white/10"
              />
              {generatedImageCaption && (
                <p className="text-xs text-[#A3A3A3]">{generatedImageCaption}</p>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleSendGeneratedImageToAnimator}
                  className="px-3.5 py-2 rounded-lg bg-[#F5D547] text-[#101010] text-xs font-semibold"
                >
                  Animate This Image
                </button>
                <a
                  href={generatedImageUrl}
                  download="creatorshield_image.png"
                  className="px-3.5 py-2 rounded-lg border border-white/15 text-xs text-white hover:border-[#F5D547]"
                >
                  Download PNG
                </a>
              </div>
            </div>
          )}
        </section>

        {/* Animate Images into Video (gemini-omni-1.2-flash via Interactions API) */}
        <section className="p-6 rounded-xl border border-white/10 bg-[#191919] space-y-4">
          <div>
            <h3 className="font-display text-base font-semibold text-white flex items-center gap-2">
              <Film className="w-4 h-4 text-[#F5D547]" />
              <span>Animate Image into Video</span>
            </h3>
            <p className="text-xs text-[#A3A3A3] mt-0.5">
              Upload a photo and generate a 16:9 or 9:16 video via Omni Flash Interactions API (paid API key required).
            </p>
          </div>

          {animError && (
            <div className="p-3 rounded-lg border border-[#F5A623]/40 bg-[#F5A623]/10 text-xs text-[#F5A623] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{animError}</span>
            </div>
          )}

          <div className="p-4 rounded-xl border border-dashed border-white/15 bg-[#101010] space-y-3">
            <input
              ref={videoPhotoInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleSelectAnimPhoto(file);
              }}
            />
            {animPhotoDataUrl ? (
              <div className="flex items-center gap-4">
                <img
                  src={animPhotoDataUrl}
                  alt="Selected starting frame"
                  className="w-28 h-20 object-cover rounded-lg border border-white/10 shrink-0"
                />
                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-white">Starting Frame Loaded</div>
                  <button
                    type="button"
                    onClick={() => videoPhotoInputRef.current?.click()}
                    className="text-xs text-[#F5D547] hover:underline"
                  >
                    Upload different photo
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => videoPhotoInputRef.current?.click()}
                className="w-full py-4 flex flex-col items-center justify-center gap-2 text-xs text-[#A3A3A3] hover:text-white"
              >
                <UploadCloud className="w-5 h-5 text-[#F5D547]" />
                <span>Upload Source Photo (PNG, JPG, WebP)</span>
              </button>
            )}
          </div>

          <div>
            <label htmlFor="studio-anim-prompt" className="block text-xs font-medium text-[#A3A3A3] mb-1.5">
              Motion &amp; Scene Direction
            </label>
            <textarea
              id="studio-anim-prompt"
              rows={2}
              value={animPrompt}
              onChange={(e) => setAnimPrompt(e.target.value)}
              className="w-full p-3 rounded-lg bg-[#101010] border border-white/15 text-sm text-white focus:outline-none focus:border-[#F5D547]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <span className="block text-xs font-medium text-[#A3A3A3] mb-1.5">
                Video Aspect Ratio
              </span>
              <div className="grid grid-cols-2 gap-2">
                {(['16:9', '9:16'] as const).map((ratio) => (
                  <button
                    key={ratio}
                    type="button"
                    onClick={() => setAnimAspectRatio(ratio)}
                    className={`h-10 rounded-lg border text-xs font-medium transition-colors ${
                      animAspectRatio === ratio
                        ? 'bg-[#F5D547] text-[#101010] border-[#F5D547]'
                        : 'bg-[#101010] text-[#A3A3A3] border-white/15 hover:text-white'
                    }`}
                  >
                    {ratio === '16:9' ? '16:9 Landscape' : '9:16 Portrait'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="studio-anim-duration" className="block text-xs font-medium text-[#A3A3A3] mb-1.5">
                Clip Duration
              </label>
              <select
                id="studio-anim-duration"
                value={animDuration}
                onChange={(e) => setAnimDuration(e.target.value as '3s' | '5s' | '10s')}
                className="w-full h-10 px-3 rounded-lg bg-[#101010] border border-white/15 text-sm text-white focus:outline-none focus:border-[#F5D547]"
              >
                <option value="3s">3 Seconds (Default)</option>
                <option value="5s">5 Seconds</option>
                <option value="10s">10 Seconds</option>
              </select>
            </div>
          </div>

          <button
            type="button"
            disabled={animLoading || !animPhotoBase64}
            onClick={() => void handleAnimateImage()}
            className="w-full h-10 rounded-lg bg-[#F5D547] hover:bg-[#E8C536] disabled:opacity-50 text-[#101010] font-semibold text-sm flex items-center justify-center gap-2"
          >
            {animLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Animating Video ({animAspectRatio})...</span>
              </>
            ) : (
              <>
                <Film className="w-4 h-4" />
                <span>Generate {animDuration} Video ({animAspectRatio})</span>
              </>
            )}
          </button>

          {animVideoUrl && (
            <div className="p-4 rounded-xl bg-[#101010] border border-white/10 space-y-3">
              <video
                src={animVideoUrl}
                controls
                loop
                playsInline
                className={`w-full rounded-lg bg-black ${
                  animAspectRatio === '9:16' ? 'max-h-80 mx-auto object-contain' : 'aspect-video'
                }`}
              />
              <button
                type="button"
                onClick={() => void handleRegisterAnimatedVideo()}
                className="w-full py-2.5 rounded-lg bg-[#F5D547] hover:bg-[#E8C536] text-[#101010] text-xs font-semibold flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Protect &amp; Register On-Chain</span>
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
