export type SamplePresetId =
  | 'kinetic-orbit'
  | 'prism-caustics'
  | 'polygon-nodes'
  | 'solar-horizon'
  | 'cyber-tunnel'
  | 'neon-waveform';

export interface SampleVideoPreset {
  id: SamplePresetId;
  title: string;
  category: string;
  description: string;
  durationSec: number;
  filenameSlug: string;
  accentHex: string;
  secondaryHex: string;
}

export const DEFAULT_SAMPLE_DURATION_SEC = 3;

export const SAMPLE_VIDEO_PRESETS: readonly SampleVideoPreset[] = [
  {
    id: 'kinetic-orbit',
    title: 'Kinetic Gold Orbit (3s)',
    category: '3D Motion & VFX',
    description:
      'Generated 3-second WebM kinetic orbital sphere clip for SHA-256 bytes32 hashing and perceptual dHash verification.',
    durationSec: DEFAULT_SAMPLE_DURATION_SEC,
    filenameSlug: 'kinetic_gold_orbit_3s',
    accentHex: '#F5D547',
    secondaryHex: '#FFFFFF',
  },
  {
    id: 'prism-caustics',
    title: 'Prism Refraction Matrix (3s)',
    category: '3D Motion & VFX',
    description:
      'Generated 3-second rotating geometric prism and spectral light beam clip for frame fingerprint matching.',
    durationSec: DEFAULT_SAMPLE_DURATION_SEC,
    filenameSlug: 'prism_refraction_matrix_3s',
    accentHex: '#38BDF8',
    secondaryHex: '#F5D547',
  },
  {
    id: 'polygon-nodes',
    title: 'Polygon Node Pulse (3s)',
    category: 'Tech & Documentary',
    description:
      'Generated 3-second isometric hexagonal network pulse clip designed for cross-platform re-upload detection.',
    durationSec: DEFAULT_SAMPLE_DURATION_SEC,
    filenameSlug: 'polygon_node_pulse_3s',
    accentHex: '#25C98A',
    secondaryHex: '#F5D547',
  },
  {
    id: 'solar-horizon',
    title: 'Solar Flare Horizon (3s)',
    category: 'Cinematography',
    description:
      'Generated 3-second concentric wave horizon clip for testing brightness-shift and crop resistance.',
    durationSec: DEFAULT_SAMPLE_DURATION_SEC,
    filenameSlug: 'solar_flare_horizon_3s',
    accentHex: '#F59E0B',
    secondaryHex: '#FEF08A',
  },
  {
    id: 'cyber-tunnel',
    title: 'Chronos Cyber Tunnel (3s)',
    category: 'Audio Visual',
    description:
      'Generated 3-second perspective tunnel corridor with dynamic reticle corners for sequence alignment tests.',
    durationSec: DEFAULT_SAMPLE_DURATION_SEC,
    filenameSlug: 'chronos_cyber_tunnel_3s',
    accentHex: '#E879F9',
    secondaryHex: '#38BDF8',
  },
  {
    id: 'neon-waveform',
    title: 'Spectral Equalizer Wave (3s)',
    category: 'Audio Visual',
    description:
      'Generated 3-second multi-band harmonic bar sequence for perceptual frame and spectral hashing.',
    durationSec: DEFAULT_SAMPLE_DURATION_SEC,
    filenameSlug: 'spectral_equalizer_wave_3s',
    accentHex: '#F5D547',
    secondaryHex: '#25C98A',
  },
] as const;

/**
 * Selects the next batch of sample presets to generate, prioritizing presets not yet in `existingIds`
 * before cycling cleanly through the catalog so "Load More Samples" always yields fresh variations.
 */
export function selectSamplePresetBatch(
  existingIds: readonly string[],
  batchSize = 3
): { presets: SampleVideoPreset[]; cycleIndex: number } {
  const safeBatchSize = Math.max(1, Math.min(batchSize, SAMPLE_VIDEO_PRESETS.length));
  const unseen = SAMPLE_VIDEO_PRESETS.filter((p) => !existingIds.includes(p.id));

  if (unseen.length >= safeBatchSize) {
    return {
      presets: unseen.slice(0, safeBatchSize),
      cycleIndex: Math.floor(existingIds.length / SAMPLE_VIDEO_PRESETS.length),
    };
  }

  const cycleIndex = Math.floor(existingIds.length / SAMPLE_VIDEO_PRESETS.length) + 1;
  const startOffset = existingIds.length % SAMPLE_VIDEO_PRESETS.length;
  const picked: SampleVideoPreset[] = [...unseen];

  for (let i = 0; picked.length < safeBatchSize; i++) {
    const candidate = SAMPLE_VIDEO_PRESETS[(startOffset + i) % SAMPLE_VIDEO_PRESETS.length];
    if (!picked.some((p) => p.id === candidate.id)) {
      picked.push(candidate);
    }
  }

  return { presets: picked, cycleIndex };
}
