# CreatorShield

**AI-Powered Cross-Platform Digital Copyright Protection Using Blockchain**

> Protect Your Content. Own Your Creativity.

## Overview

CreatorShield helps video creators, YouTubers, Instagram creators, and studios protect original video works against unauthorized re-uploads and modifications (cropping, brightness shifts, watermarks, speed changes, audio replacement, and partial clip reuse).

## Core Features

- **Cryptographic & Perceptual Registration**: Computes SHA-256 file digests, 64-bit frame perceptual difference hashes (`dHash`), and 24-band audio spectral signatures.
- **Polygon Amoy Anchoring**: Smart contract (`contracts/CreatorShieldRegistry.sol`) records immutable SHA-256 proofs, Registration IDs, creator wallet addresses, and timestamps while keeping raw video files off-chain.
- **AI Copyright Scanner**: Discovers YouTube candidates via YouTube Data API v3 (`search.list`, `videos.list`) when configured, supports user-submitted URLs, and performs real frame-sequence & audio similarity comparisons on supplied modified clips.
- **Detection Results & Evidence Reports**: Side-by-side frame timeline inspection, Gemini AI forensic summaries (`@google/genai`), and downloadable PDF Certificates & Evidence Reports (`jsPDF`).
- **Continuous & Manual Monitoring**: Configurable recurring platform sweep schedules with status tracking (`Active`, `Paused`, `Match Found`, `Requires API Access`).
- **Demo Mode**: Clearly labeled pre-seeded sample workspace (`DEMO DATA`) so every workflow is testable before connecting external APIs.

## Technology Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Three.js, GSAP, `ethers` v6, `jsPDF`
- **Backend**: Node.js, Express, `tsx`, `multer`, `better-sqlite3`, `@google/genai`
- **Smart Contract**: Solidity `^0.8.20` (`contracts/CreatorShieldRegistry.sol`) targeting Polygon Amoy Testnet (`80002`)

## Installation & Running

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment variables in `.env` (never commit secrets):
   - `GEMINI_API_KEY`: Server-side Gemini AI key
   - `YOUTUBE_API_KEY`: Optional YouTube Data API v3 key
   - `POLYGON_AMOY_RPC_URL`: Polygon Amoy RPC endpoint
   - `CREATORSHIELD_CONTRACT_ADDRESS`: Deployed `CreatorShieldRegistry` contract address
   - `SESSION_SECRET`: Optional HMAC signing secret
3. Run development server (Express + Vite on port 3000):
   ```bash
   npm run dev
   ```
4. Build for production & run:
   ```bash
   npm run build
   npm start
   ```

## Database Schema

SQLite database (`data/creatorshield.db`, aligned with Cloudflare D1 relational structure) initializes automatically on startup with tables: `users`, `videos`, `fingerprints`, `blockchain_records`, `platform_scans`, `copyright_matches`, `monitoring_jobs`, `notifications`, and `evidence_reports`.

## Smart Contract Deployment

Deploy `contracts/CreatorShieldRegistry.sol` to Polygon Amoy (`chainId: 80002`) via Hardhat or Remix, then set `CREATORSHIELD_CONTRACT_ADDRESS` in your server environment. Never hardcode private keys or request seed phrases.
