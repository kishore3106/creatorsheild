import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'creatorshield.db');
export const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initializeDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      initials TEXT NOT NULL,
      avatar_color TEXT NOT NULL DEFAULT '#F5D547',
      wallet_address TEXT NOT NULL DEFAULT '',
      connected_platforms TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS videos (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      registration_id TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'Motion Design',
      publishing_links TEXT NOT NULL DEFAULT '[]',
      creator_name TEXT NOT NULL,
      original_file_url TEXT NOT NULL,
      thumbnail_url TEXT NOT NULL,
      sha256_hash TEXT NOT NULL,
      duration_sec REAL NOT NULL DEFAULT 0,
      resolution TEXT NOT NULL DEFAULT '1920x1080',
      file_size_bytes INTEGER NOT NULL DEFAULT 0,
      registration_status TEXT NOT NULL DEFAULT 'Protected',
      monitoring_enabled INTEGER NOT NULL DEFAULT 1,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_videos_user_id ON videos(user_id);
    CREATE INDEX IF NOT EXISTS idx_videos_sha256 ON videos(sha256_hash);

    CREATE TABLE IF NOT EXISTS fingerprints (
      id TEXT PRIMARY KEY,
      video_id TEXT NOT NULL UNIQUE,
      perceptual_hashes TEXT NOT NULL,
      audio_fingerprint TEXT NOT NULL,
      frame_timestamps TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS blockchain_records (
      id TEXT PRIMARY KEY,
      video_id TEXT NOT NULL,
      registration_id TEXT NOT NULL,
      content_hash TEXT NOT NULL,
      wallet_address TEXT NOT NULL,
      contract_address TEXT NOT NULL DEFAULT '',
      transaction_hash TEXT NOT NULL,
      block_number INTEGER NOT NULL,
      network TEXT NOT NULL,
      status TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0,
      registered_at TEXT NOT NULL,
      FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_blockchain_reg_id ON blockchain_records(registration_id);
    CREATE INDEX IF NOT EXISTS idx_blockchain_hash ON blockchain_records(content_hash);

    CREATE TABLE IF NOT EXISTS platform_scans (
      id TEXT PRIMARY KEY,
      video_id TEXT NOT NULL,
      platform TEXT NOT NULL,
      scan_status TEXT NOT NULL,
      videos_discovered INTEGER NOT NULL DEFAULT 0,
      fingerprints_compared INTEGER NOT NULL DEFAULT 0,
      is_demo INTEGER NOT NULL DEFAULT 0,
      scanned_at TEXT NOT NULL,
      FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS copyright_matches (
      id TEXT PRIMARY KEY,
      video_id TEXT NOT NULL,
      suspected_title TEXT NOT NULL,
      suspected_uploader TEXT NOT NULL,
      suspected_url TEXT NOT NULL,
      suspected_thumbnail_url TEXT NOT NULL,
      platform TEXT NOT NULL,
      visual_similarity REAL NOT NULL,
      audio_similarity REAL NOT NULL,
      matching_frame_count INTEGER NOT NULL DEFAULT 0,
      total_frames_compared INTEGER NOT NULL DEFAULT 0,
      similarity_classification TEXT NOT NULL,
      matched_segments TEXT NOT NULL,
      detected_modifications TEXT NOT NULL,
      detection_status TEXT NOT NULL DEFAULT 'Needs Review',
      ai_analysis_summary TEXT DEFAULT '',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_matches_video_id ON copyright_matches(video_id);

    CREATE TABLE IF NOT EXISTS monitoring_jobs (
      id TEXT PRIMARY KEY,
      video_id TEXT NOT NULL,
      platform TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'Continuous Monitoring',
      interval_hours INTEGER NOT NULL DEFAULT 6,
      status TEXT NOT NULL,
      last_scan TEXT NOT NULL,
      next_scan TEXT NOT NULL,
      candidates_checked INTEGER NOT NULL DEFAULT 0,
      matches_found INTEGER NOT NULL DEFAULT 0,
      is_demo INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT NOT NULL,
      related_page TEXT DEFAULT '',
      related_id TEXT DEFAULT '',
      is_read INTEGER NOT NULL DEFAULT 0,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id);

    CREATE TABLE IF NOT EXISTS evidence_reports (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL,
      report_url TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (match_id) REFERENCES copyright_matches(id) ON DELETE CASCADE
    );
  `);

  const bcColumns = db.prepare('PRAGMA table_info(blockchain_records)').all() as Array<{ name: string }>;
  if (!bcColumns.some((col) => col.name === 'contract_address')) {
    db.exec("ALTER TABLE blockchain_records ADD COLUMN contract_address TEXT NOT NULL DEFAULT '';");
  }

  seedDemoWorkspace();
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function seedDemoWorkspace(): void {
  const demoUserId = 'usr_demo_creator_01';
  const existing = db.prepare('SELECT id FROM users WHERE id = ?').get(demoUserId);
  if (existing) return;

  const now = new Date();
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600 * 1000).toISOString();
  const hoursAhead = (h: number) => new Date(now.getTime() + h * 3600 * 1000).toISOString();

  // Random non-loginable scrypt hash for demo account; demo login uses dedicated /api/auth/demo route
  const demoPasswordHash = hashPassword(crypto.randomBytes(32).toString('hex'));

  db.prepare(`
    INSERT INTO users (id, full_name, email, username, password_hash, initials, avatar_color, wallet_address, connected_platforms, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    demoUserId,
    'Elena Vance',
    'demo@creatorshield.io',
    'elenavance_studio',
    demoPasswordHash,
    'EV',
    '#F5D547',
    '0x71C9A4F2B8E103D5A92E8C44F11B09A2E5C38810',
    JSON.stringify(['YouTube', 'Instagram', 'TikTok']),
    hoursAgo(240)
  );

  const demoVideos = [
    {
      id: 'vid_demo_01',
      regId: 'CS-AMOY-2026-8841',
      title: 'Kinetic Synthwave — Studio Master Reel 4K',
      description: 'Original 3D ribbon motion sequence and procedural sound design master for commercial release.',
      category: '3D Motion & VFX',
      links: ['https://youtube.com/@elenavance/kinetic-synthwave'],
      thumb: '/src/assets/images/thumb_kinetic_synth_1795749372653.jpg',
      sha: '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
      dur: 142,
      res: '3840x2160',
      size: 48291020,
      tx: '0x4a7f2b91c08e3d65f12a8b90c3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2',
      block: 19482011,
      created: hoursAgo(120),
      frames: [
        { timestampSec: 0, dHash: 'a4c8e2f1903b7d55', lumaMean: 82.4 },
        { timestampSec: 20, dHash: 'a4c8e6f1903b7d51', lumaMean: 88.1 },
        { timestampSec: 40, dHash: 'b2d0c4e8127a9f33', lumaMean: 94.0 },
        { timestampSec: 60, dHash: 'b2d1c4e8127a9f3b', lumaMean: 91.5 },
        { timestampSec: 80, dHash: 'c8f0a21456de8012', lumaMean: 86.2 },
        { timestampSec: 100, dHash: 'd1e2f30495867a1b', lumaMean: 79.8 },
      ],
      audio: [0.85, 0.92, 0.78, 0.64, 0.51, 0.88, 0.94, 0.72, 0.61, 0.49, 0.38, 0.67],
    },
    {
      id: 'vid_demo_02',
      regId: 'CS-AMOY-2026-8904',
      title: 'Zero-Knowledge Architecture Explainer',
      description: 'Isometric architectural breakdown of cryptographic verification vaults and Merkle proofs.',
      category: 'Tech & Documentary',
      links: ['https://youtube.com/@elenavance/zk-explainer'],
      thumb: '/src/assets/images/thumb_cyber_vault_1795749372849.jpg',
      sha: '3c9c8e127b4104c51f2d987a6b5c4d3e2f1a0987654321fedcba0123456789ab',
      dur: 215,
      res: '2560x1440',
      size: 64120400,
      tx: '0x8b1c4e72a90f3d21e5b8c7a6d4f3e2b1a0c9d8e7f6a5b4c3d2e1f0a9b8c7d6e5',
      block: 19489420,
      created: hoursAgo(72),
      frames: [
        { timestampSec: 0, dHash: '1f2e3d4c5b6a7988', lumaMean: 64.2 },
        { timestampSec: 35, dHash: '1f2e3d4c5b6a7980', lumaMean: 68.7 },
        { timestampSec: 70, dHash: '2a3b4c5d6e7f8091', lumaMean: 72.1 },
        { timestampSec: 105, dHash: '3b4c5d6e7f8091a2', lumaMean: 70.4 },
      ],
      audio: [0.42, 0.58, 0.79, 0.91, 0.84, 0.66, 0.52, 0.44, 0.71, 0.82, 0.63, 0.55],
    },
    {
      id: 'vid_demo_03',
      regId: 'CS-AMOY-2026-9012',
      title: 'Harmonic Resonance — Foley & Spatial Audio Pack',
      description: 'Original brushed titanium acoustic visualizer and spatial audio synthesis demo.',
      category: 'Audio Visual',
      links: ['https://instagram.com/reel/CS9012'],
      thumb: '/src/assets/images/thumb_audio_horizon_1795749372817.jpg',
      sha: '7d4e9a2c1b0f8e3d6c5b4a392817161514131211100f0e0d0c0b0a0908070605',
      dur: 58,
      res: '1920x1080',
      size: 19402810,
      tx: '0x2e9d1c8b7a6f5e4d3c2b1a0f9e8d7c6b5a4f3e2d1c0b9a8f7e6d5c4b3a2f1e0d',
      block: 19493108,
      created: hoursAgo(36),
      frames: [
        { timestampSec: 0, dHash: '8899aabbccddeeff', lumaMean: 98.3 },
        { timestampSec: 15, dHash: '8899aabbcdddeeff', lumaMean: 101.2 },
        { timestampSec: 30, dHash: '778899aabbccddee', lumaMean: 96.7 },
        { timestampSec: 45, dHash: '66778899aabbccdd', lumaMean: 93.4 },
      ],
      audio: [0.95, 0.88, 0.91, 0.76, 0.84, 0.93, 0.89, 0.77, 0.68, 0.81, 0.90, 0.85],
    },
    {
      id: 'vid_demo_04',
      regId: 'CS-AMOY-2026-9105',
      title: 'Refraction Study IV — Optical Prism',
      description: 'Light caustic simulation rendered in studio conditions for broadcast package.',
      category: 'Cinematography',
      links: ['https://youtube.com/@elenavance/refraction-study'],
      thumb: '/src/assets/images/thumb_optics_prism_1795749373734.jpg',
      sha: '5a1b2c3d4e5f60718293a4b5c6d7e8f90112233445566778899aabbccddeeff0',
      dur: 94,
      res: '3840x2160',
      size: 35601100,
      tx: '0x6f5e4d3c2b1a0987654321fedcba9876543210abcdef1234567890abcdef12',
      block: 19498774,
      created: hoursAgo(14),
      frames: [
        { timestampSec: 0, dHash: 'f0e1d2c3b4a59687', lumaMean: 74.5 },
        { timestampSec: 30, dHash: 'e0d1c2b3a4958677', lumaMean: 77.2 },
        { timestampSec: 60, dHash: 'd0c1b2a394857667', lumaMean: 80.1 },
      ],
      audio: [0.32, 0.44, 0.51, 0.68, 0.74, 0.59, 0.48, 0.39, 0.45, 0.52, 0.40, 0.33],
    },
  ];

  const insertVideo = db.prepare(`
    INSERT INTO videos (id, user_id, registration_id, title, description, category, publishing_links, creator_name, original_file_url, thumbnail_url, sha256_hash, duration_sec, resolution, file_size_bytes, registration_status, monitoring_enabled, is_demo, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Protected', 1, 1, ?)
  `);
  const insertFingerprint = db.prepare(`
    INSERT INTO fingerprints (id, video_id, perceptual_hashes, audio_fingerprint, frame_timestamps, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const insertBlockchain = db.prepare(`
    INSERT INTO blockchain_records (id, video_id, registration_id, content_hash, wallet_address, transaction_hash, block_number, network, status, is_demo, registered_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'Polygon Amoy Testnet', 'Simulated (Demo)', 1, ?)
  `);

  for (const v of demoVideos) {
    insertVideo.run(
      v.id,
      demoUserId,
      v.regId,
      v.title,
      v.description,
      v.category,
      JSON.stringify(v.links),
      'Elena Vance',
      v.thumb,
      v.thumb,
      v.sha,
      v.dur,
      v.res,
      v.size,
      v.created
    );
    insertFingerprint.run(
      `fp_${v.id}`,
      v.id,
      JSON.stringify(v.frames),
      JSON.stringify(v.audio),
      JSON.stringify(v.frames.map((f) => f.timestampSec)),
      v.created
    );
    insertBlockchain.run(
      `bc_${v.id}`,
      v.id,
      v.regId,
      `0x${v.sha}`,
      '0x71C9A4F2B8E103D5A92E8C44F11B09A2E5C38810',
      v.tx,
      v.block,
      v.created
    );
  }

  const demoMatches = [
    {
      id: 'match_demo_01',
      videoId: 'vid_demo_01',
      suspectedTitle: 'FREE 3D Gold Wave Loop (No Copyright) [Repost]',
      suspectedUploader: '@MotionVaultDaily',
      suspectedUrl: 'https://www.youtube.com/watch?v=demo_cs_8841',
      suspectedThumb: '/src/assets/images/thumb_kinetic_synth_1795749372653.jpg',
      platform: 'YouTube',
      visualSim: 94.2,
      audioSim: 88.6,
      matchingFrames: 5,
      totalFrames: 6,
      classification: 'High similarity',
      segments: [
        { originalStartSec: 12, originalEndSec: 68, suspectedStartSec: 0, suspectedEndSec: 56, frameSimilarity: 95.1 },
        { originalStartSec: 84, originalEndSec: 118, suspectedStartSec: 58, suspectedEndSec: 92, frameSimilarity: 92.8 },
      ],
      mods: ['Cropped 16:9 -> 9:16 Center', 'Watermark Overlay Top-Right', 'Brightness +12%'],
      status: 'Needs Review',
      aiSummary: 'High structural match across 5 of 6 sampled frames. Frame geometry matches Kinetic Synthwave Master Reel with a 12% luminance lift and corner watermark overlay.',
      created: hoursAgo(4),
    },
    {
      id: 'match_demo_02',
      videoId: 'vid_demo_03',
      suspectedTitle: 'Aesthetic Titanium Rings Transition Reel',
      suspectedUploader: '@visual.edits.hq',
      suspectedUrl: 'https://www.instagram.com/reel/DEMO_CS_9012',
      suspectedThumb: '/src/assets/images/thumb_audio_horizon_1795749372817.jpg',
      platform: 'Instagram',
      visualSim: 89.4,
      audioSim: 18.2,
      matchingFrames: 4,
      totalFrames: 4,
      classification: 'High similarity',
      segments: [
        { originalStartSec: 4, originalEndSec: 36, suspectedStartSec: 0, suspectedEndSec: 28, frameSimilarity: 89.4 },
      ],
      mods: ['Audio Replacement Detected', '1.15x Playback Speed', 'Warm Contrast Filter'],
      status: 'Confirmed Match',
      aiSummary: 'Visual dHash sequence aligns with Harmonic Resonance despite complete background audio replacement and 15% speed increase.',
      created: hoursAgo(11),
    },
    {
      id: 'match_demo_03',
      videoId: 'vid_demo_02',
      suspectedTitle: 'Blockchain Nodes Explained in 60s',
      suspectedUploader: '@CryptoQuickClips',
      suspectedUrl: 'https://www.tiktok.com/@cryptoquickclips/video/demo_991',
      suspectedThumb: '/src/assets/images/thumb_cyber_vault_1795749372849.jpg',
      platform: 'TikTok',
      visualSim: 76.8,
      audioSim: 62.5,
      matchingFrames: 3,
      totalFrames: 4,
      classification: 'Medium similarity',
      segments: [
        { originalStartSec: 35, originalEndSec: 95, suspectedStartSec: 5, suspectedEndSec: 55, frameSimilarity: 76.8 },
      ],
      mods: ['Partial Video Reuse (Clipped Segment)', 'Large Caption Text Overlay'],
      status: 'Needs Review',
      aiSummary: 'Partial reuse detected in mid-roll segment with heavy subtitle overlays obscuring lower third frame regions.',
      created: hoursAgo(22),
    },
  ];

  const insertMatch = db.prepare(`
    INSERT INTO copyright_matches (id, video_id, suspected_title, suspected_uploader, suspected_url, suspected_thumbnail_url, platform, visual_similarity, audio_similarity, matching_frame_count, total_frames_compared, similarity_classification, matched_segments, detected_modifications, detection_status, ai_analysis_summary, is_demo, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);

  for (const m of demoMatches) {
    insertMatch.run(
      m.id,
      m.videoId,
      m.suspectedTitle,
      m.suspectedUploader,
      m.suspectedUrl,
      m.suspectedThumb,
      m.platform,
      m.visualSim,
      m.audioSim,
      m.matchingFrames,
      m.totalFrames,
      m.classification,
      JSON.stringify(m.segments),
      JSON.stringify(m.mods),
      m.status,
      m.aiSummary,
      m.created
    );
  }

  const demoJobs = [
    ['job_demo_01', 'vid_demo_01', 'YouTube', 'Continuous Monitoring', 6, 'Match Found', hoursAgo(4), hoursAhead(2), 148, 1],
    ['job_demo_02', 'vid_demo_02', 'TikTok', 'Continuous Monitoring', 12, 'Match Found', hoursAgo(8), hoursAhead(4), 92, 1],
    ['job_demo_03', 'vid_demo_03', 'Instagram', 'Manual Scan', 24, 'Requires API Access', hoursAgo(11), hoursAhead(13), 24, 1],
    ['job_demo_04', 'vid_demo_04', 'Public Web', 'Continuous Monitoring', 24, 'Active', hoursAgo(2), hoursAhead(22), 64, 0],
  ] as const;

  const insertJob = db.prepare(`
    INSERT INTO monitoring_jobs (id, video_id, platform, mode, interval_hours, status, last_scan, next_scan, candidates_checked, matches_found, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);
  for (const j of demoJobs) {
    insertJob.run(...j);
  }

  const demoScans = [
    ['scan_demo_01', 'vid_demo_01', 'YouTube', 'Match Detected', 42, 252, hoursAgo(4)],
    ['scan_demo_02', 'vid_demo_02', 'TikTok', 'Match Detected', 31, 124, hoursAgo(8)],
    ['scan_demo_03', 'vid_demo_04', 'Public Web', 'No Infringement Found', 19, 57, hoursAgo(2)],
  ] as const;

  const insertScan = db.prepare(`
    INSERT INTO platform_scans (id, video_id, platform, scan_status, videos_discovered, fingerprints_compared, is_demo, scanned_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?)
  `);
  for (const s of demoScans) {
    insertScan.run(...s);
  }

  const demoNotifications = [
    ['notif_demo_01', demoUserId, 'High Similarity Match Detected', 'Kinetic Synthwave — Studio Master Reel 4K matched 94.2% visual similarity on YouTube (@MotionVaultDaily).', 'match', 'results', 'match_demo_01', 0, hoursAgo(4)],
    ['notif_demo_02', demoUserId, 'Meta Graph Token Required', 'Continuous Instagram Reel discovery requires an authorized Meta Creator token or manual URL submission.', 'api', 'settings', '', 0, hoursAgo(10)],
    ['notif_demo_03', demoUserId, 'Polygon Amoy Anchor Recorded', 'Refraction Study IV — Optical Prism SHA-256 hash recorded under ID CS-AMOY-2026-9105 (Demo Mode).', 'blockchain', 'blockchain', 'vid_demo_04', 1, hoursAgo(14)],
    ['notif_demo_04', demoUserId, 'Scheduled Scan Completed', 'Public Web monitoring sweep checked 19 indexed pages for Refraction Study IV with 0 infringements.', 'scan', 'monitoring', 'job_demo_04', 1, hoursAgo(2)],
  ] as const;

  const insertNotif = db.prepare(`
    INSERT INTO notifications (id, user_id, title, message, type, related_page, related_id, is_read, is_demo, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);
  for (const n of demoNotifications) {
    insertNotif.run(...n);
  }

  db.prepare(`
    INSERT INTO evidence_reports (id, match_id, report_url, is_demo, created_at)
    VALUES (?, ?, ?, 1, ?)
  `).run('rep_demo_01', 'match_demo_02', '/api/reports/rep_demo_01/json', hoursAgo(10));
}
