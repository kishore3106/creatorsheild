import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };
import { db } from './db';

const TOKEN_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;

export interface AuthenticatedUser {
  id: string;
  fullName: string;
  email: string;
  username: string;
  initials: string;
  avatarColor: string;
  walletAddress: string;
  connectedPlatforms: string[];
  createdAt: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
  authSource?: 'local' | 'firebase';
}

interface TokenPayload {
  sub: string;
  exp: number;
}

export function issueBearerToken(userId: string): string {
  const payload: TokenPayload = {
    sub: userId,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7, // 7 days
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${signature}`;
}

export function verifyBearerToken(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(encoded)
    .digest('base64url');

  const bufA = Buffer.from(providedSig);
  const bufB = Buffer.from(expectedSig);
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed.sub || Date.now() > parsed.exp) return null;
    return parsed.sub;
  } catch {
    return null;
  }
}

async function fetchGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  if (!forceRefresh && Date.now() < certsExpiresAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }

  const res = await fetch(GOOGLE_CERTS_URL);
  if (!res.ok) {
    throw new Error(`Unable to fetch Firebase public keys (${res.status})`);
  }
  const json = (await res.json()) as Record<string, string>;
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedCerts = json;
  certsExpiresAt = Date.now() + Math.max(60, maxAgeSec) * 1000;
  return cachedCerts;
}

interface FirebaseJwtPayload {
  aud?: string;
  iss?: string;
  sub?: string;
  exp?: number;
  iat?: number;
  email?: string;
  email_verified?: boolean;
  name?: string;
}

export async function verifyFirebaseIdToken(token: string): Promise<AuthenticatedUser | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const [headerB64, payloadB64, sigB64] = parts;
    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    if (header.alg !== 'RS256' || !header.kid) return null;

    const payload = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as FirebaseJwtPayload;

    const projectId = firebaseConfig.projectId;
    const expectedIss = `https://securetoken.google.com/${projectId}`;
    const nowSec = Math.floor(Date.now() / 1000);

    if (
      payload.aud !== projectId ||
      payload.iss !== expectedIss ||
      !payload.sub ||
      payload.sub.length > 128 ||
      typeof payload.exp !== 'number' ||
      payload.exp <= nowSec ||
      payload.email_verified !== true
    ) {
      return null;
    }

    let certs = await fetchGooglePublicCerts(false);
    let certPem = certs[header.kid];
    if (!certPem) {
      certs = await fetchGooglePublicCerts(true);
      certPem = certs[header.kid];
    }
    if (!certPem) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const isValid = verifier.verify(certPem, Buffer.from(sigB64, 'base64url'));
    if (!isValid) return null;

    const fullName = (payload.name || payload.email?.split('@')[0] || 'Creator').trim();
    const email = (payload.email || '').trim().toLowerCase();
    const username = (email.split('@')[0] || 'creator').replace(/[^a-z0-9_]/gi, '_').toLowerCase();
    const initials =
      fullName
        .split(/\s+/)
        .slice(0, 2)
        .map((s) => s[0]?.toUpperCase() || '')
        .join('') || 'CS';

    return {
      id: payload.sub,
      fullName,
      email,
      username,
      initials,
      avatarColor: '#F5D547',
      walletAddress: '',
      connectedPlatforms: ['YouTube', 'Instagram'],
      createdAt: new Date((payload.iat || nowSec) * 1000).toISOString(),
    };
  } catch {
    return null;
  }
}

export function mapUserRow(row: Record<string, unknown>): AuthenticatedUser {
  let platforms: string[] = [];
  try {
    platforms = JSON.parse(String(row.connected_platforms || '[]'));
  } catch {
    platforms = [];
  }
  return {
    id: String(row.id),
    fullName: String(row.full_name),
    email: String(row.email),
    username: String(row.username),
    initials: String(row.initials),
    avatarColor: String(row.avatar_color),
    walletAddress: String(row.wallet_address),
    connectedPlatforms: platforms,
    createdAt: String(row.created_at),
  };
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }

    const token = header.slice('Bearer '.length).trim();

    // 1. Local HMAC session token (Demo / Email-Password fallback)
    const localUserId = verifyBearerToken(token);
    if (localUserId) {
      const row = db
        .prepare('SELECT * FROM users WHERE id = ?')
        .get(localUserId) as Record<string, unknown> | undefined;

      if (!row) {
        res.status(401).json({ error: 'Account not found.' });
        return;
      }

      req.user = mapUserRow(row);
      req.authSource = 'local';
      next();
      return;
    }

    // 2. Firebase Auth ID token (Google Sign-In Cloud Workspace)
    const firebaseUser = await verifyFirebaseIdToken(token);
    if (firebaseUser) {
      req.user = firebaseUser;
      req.authSource = 'firebase';
      next();
      return;
    }

    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
  } catch (err: unknown) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Authentication verification failed.',
    });
  }
}

