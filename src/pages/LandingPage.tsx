import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  FileCheck2,
  Fingerprint,
  Globe,
  Layers,
  Lock,
  Radio,
  Shield,
  Video,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { HeroShieldCanvas } from '../components/HeroShieldCanvas';
import type { AppPage } from '../types/creatorshield';

interface LandingPageProps {
  isAuthenticated: boolean;
  onNavigate: (page: AppPage) => void;
  onEnterDemo: () => void;
}

export function LandingPage({ isAuthenticated, onNavigate, onEnterDemo }: LandingPageProps) {
  const heroRef = useRef<HTMLDivElement | null>(null);
  const [spotlight, setSpotlight] = useState({ x: 50, y: 30 });

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.from('.hero-stagger', {
        y: 20,
        opacity: 0,
        duration: 0.65,
        stagger: 0.09,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      });
    }, heroRef);
    return () => ctx.revert();
  }, []);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / Math.max(1, rect.width)) * 100);
    const y = Math.round(((e.clientY - rect.top) / Math.max(1, rect.height)) * 100);
    setSpotlight({ x, y });
  };

  return (
    <div
      ref={heroRef}
      onMouseMove={handleMouseMove}
      className="min-h-screen bg-[#101010] text-white relative overflow-x-hidden"
    >
      {/* Subtle interactive mouse-following ambient light */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 transition-opacity duration-300"
        style={{
          background: `radial-gradient(640px circle at ${spotlight.x}% ${spotlight.y}%, rgba(245, 213, 71, 0.08), transparent 65%)`,
        }}
      />

      {/* 3-Zone Top Navigation Contract */}
      <header className="relative z-20 border-b border-white/10 bg-[#101010]/90 sticky top-0">
        <div className="max-w-[1320px] mx-auto px-6 h-18 py-4 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5D547] rounded"
          >
            <BrandLogo size={32} />
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#A3A3A3]" aria-label="Primary">
            <a href="#workflow" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              How It Works
            </a>
            <a href="#detection" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              AI Detection
            </a>
            <a href="#blockchain" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Blockchain
            </a>
            <a href="#platforms" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Platforms
            </a>
            <a href="#security" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Security
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => (isAuthenticated ? onNavigate('overview') : onNavigate('auth'))}
              className="px-5 py-2.5 rounded-lg bg-[#F5D547] hover:bg-[#E8C536] text-[#101010] text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              {isAuthenticated ? 'Open Workspace' : 'Protect My Content'}
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section id="top" className="relative z-10 max-w-[1320px] mx-auto px-6 pt-12 pb-20 lg:pt-20 lg:pb-28">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-center">
          <div className="lg:col-span-6 space-y-6">
            <p className="hero-stagger text-xs font-medium tracking-wide text-[#F5D547]">
              AI-Powered Cross-Platform Copyright Protection · Polygon Blockchain
            </p>

            <h1
              className="hero-stagger font-display font-bold tracking-tight text-white leading-[1.06]"
              style={{ fontSize: 'clamp(2.5rem, 4.4vw, 4.1rem)', textWrap: 'balance' }}
            >
              Your Creativity Deserves Protection.
            </h1>

            <p className="hero-stagger text-base sm:text-lg text-[#A3A3A3] leading-relaxed max-w-xl">
              Register your original content on blockchain. Detect unauthorized copies across platforms with AI-powered content fingerprinting.
            </p>

            <div className="hero-stagger flex flex-wrap items-center gap-4 pt-2">
              <button
                type="button"
                onClick={() => (isAuthenticated ? onNavigate('register') : onNavigate('auth'))}
                className="inline-flex items-center gap-2.5 px-6 py-3.5 rounded-lg bg-[#F5D547] hover:bg-[#E8C536] text-[#101010] font-semibold text-sm transition-colors whitespace-nowrap"
              >
                <span>Protect My Content</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onEnterDemo}
                className="inline-flex items-center gap-2.5 px-6 py-3.5 rounded-lg border border-white/20 bg-[#191919] hover:border-[#F5D547] text-white font-semibold text-sm transition-colors whitespace-nowrap"
              >
                <span>Explore Platform</span>
              </button>
            </div>

            <div className="hero-stagger pt-6 border-t border-white/10 grid grid-cols-3 gap-6 max-w-lg">
              <div>
                <div className="font-mono text-xl font-semibold text-white tabular-nums">SHA-256</div>
                <div className="text-xs text-[#A3A3A3] mt-1">Cryptographic Digest</div>
              </div>
              <div>
                <div className="font-mono text-xl font-semibold text-[#F5D547] tabular-nums">64-bit dHash</div>
                <div className="text-xs text-[#A3A3A3] mt-1">Frame Fingerprinting</div>
              </div>
              <div>
                <div className="font-mono text-xl font-semibold text-white tabular-nums">Polygon</div>
                <div className="text-xs text-[#A3A3A3] mt-1">Amoy Timestamp Proof</div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 h-[430px] sm:h-[500px] lg:h-[560px] rounded-2xl border border-white/10 bg-[#141414] overflow-hidden relative">
            <HeroShieldCanvas />
          </div>
        </div>
      </section>

      {/* 01. How CreatorShield Works */}
      <section id="workflow" className="relative z-10 border-t border-white/10 bg-[#141414] py-20">
        <div className="max-w-[1320px] mx-auto px-6">
          <div className="max-w-2xl mb-14">
            <p className="text-xs font-medium text-[#F5D547] mb-2">01. End-to-End Protection Pipeline</p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white" style={{ textWrap: 'balance' }}>
              How CreatorShield Works
            </h2>
            <p className="text-[#A3A3A3] mt-3 leading-relaxed">
              Every uploaded video passes through deterministic hashing, multi-frame perceptual extraction, audio spectral profiling, and immutable on-chain proof anchoring.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                step: '01',
                title: 'Upload & Hash',
                desc: 'Original MP4, MOV, or WebM assets are validated and digested into a unique SHA-256 checksum without exposing raw media on-chain.',
                icon: Video,
              },
              {
                step: '02',
                title: 'Perceptual & Audio DNA',
                desc: 'Extract keyframe sequences into 64-bit dHash signatures alongside spectral audio vectors resilient to re-encoding.',
                icon: Fingerprint,
              },
              {
                step: '03',
                title: 'Polygon Proof Anchor',
                desc: 'Anchor your Registration ID, SHA-256 digest, and creator wallet timestamp to the CreatorShieldRegistry smart contract.',
                icon: Layers,
              },
              {
                step: '04',
                title: 'Scan & Evidence Reports',
                desc: 'Compare suspected re-uploads across platforms, inspect matched frames side-by-side, and export forensic PDF reports.',
                icon: FileCheck2,
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="p-6 rounded-xl border border-white/10 bg-[#191919] flex flex-col justify-between gap-5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-sm text-[#F5D547] tabular-nums">{item.step}</span>
                    <Icon className="w-5 h-5 text-[#F5D547]" />
                  </div>
                  <div>
                    <h3 className="font-display text-lg font-semibold text-white mb-2">{item.title}</h3>
                    <p className="text-sm text-[#A3A3A3] leading-relaxed">{item.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 02. Blockchain Registration & AI-Powered Video Detection */}
      <section id="detection" className="relative z-10 border-t border-white/10 py-20">
        <div className="max-w-[1320px] mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div id="blockchain" className="lg:col-span-5 p-8 rounded-xl border border-white/10 bg-[#191919] flex flex-col justify-between gap-6">
            <div>
              <p className="text-xs font-medium text-[#F5D547] mb-2">02. Immutable Timestamping</p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-white mb-3">
                Blockchain Copyright Registration
              </h2>
              <p className="text-sm text-[#A3A3A3] leading-relaxed mb-6">
                Video files remain stored securely off-chain. Only the cryptographic SHA-256 digest, creator wallet address, and UTC block timestamp are written to Polygon Amoy via Solidity smart contracts.
              </p>

              <div className="p-4 rounded-lg bg-[#101010] border border-white/10 font-mono text-xs space-y-2 text-[#A3A3A3]">
                <div className="flex justify-between gap-2">
                  <span>Contract</span>
                  <span className="text-white truncate">0x39ED...3f2fe</span>
                </div>
                <div className="flex justify-between">
                  <span>Network</span>
                  <span className="text-[#F5D547]">Polygon Amoy (80002)</span>
                </div>
                <div className="flex justify-between">
                  <span>On-Chain Payload</span>
                  <span className="text-white">bytes32 contentHash</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('blockchain')}
              className="inline-flex items-center gap-2 text-sm font-semibold text-[#F5D547] hover:text-[#E8C536]"
            >
              <span>Verify a Registration Hash</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="lg:col-span-7 p-8 rounded-xl border border-white/10 bg-[#191919] flex flex-col justify-between gap-6">
            <div>
              <p className="text-xs font-medium text-[#F5D547] mb-2">03. Beyond Exact Checksums</p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-white mb-3">
                AI-Powered Modified Video Detection
              </h2>
              <p className="text-sm text-[#A3A3A3] leading-relaxed mb-6">
                Re-uploaders rarely leave files untouched. CreatorShield combines perceptual frame hashing, temporal sequence alignment, audio spectral similarity, and AI visual analysis to catch edited copies.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                {[
                  'Cropping & 9:16 vertical reframing',
                  'Brightness, contrast & color filters',
                  'Corner watermarks & text overlays',
                  'Speed scaling (1.1x–1.5x) & trims',
                  'Audio replacement or pitch shifts',
                  'Partial clip reuse in compilations',
                ].map((cap) => (
                  <div key={cap} className="flex items-center gap-2.5 text-white/90">
                    <CheckCircle2 className="w-4 h-4 text-[#25C98A] shrink-0" />
                    <span>{cap}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-4">
              <span className="text-xs text-[#A3A3A3]">
                Machine similarity scores provide technical forensic indicators rather than legal adjudication.
              </span>
              <button
                type="button"
                onClick={onEnterDemo}
                className="inline-flex items-center gap-2 text-sm font-semibold text-[#F5D547] hover:text-[#E8C536] whitespace-nowrap"
              >
                <span>Launch Scanner Demo</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 04. Cross-Platform Monitoring & Supported Platforms */}
      <section id="platforms" className="relative z-10 border-t border-white/10 bg-[#141414] py-20">
        <div className="max-w-[1320px] mx-auto px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-5 space-y-4">
              <p className="text-xs font-medium text-[#F5D547]">04. Cross-Platform Monitoring</p>
              <h2 className="font-display text-3xl font-bold text-white" style={{ textWrap: 'balance' }}>
                Supported Platforms & Transparent Access
              </h2>
              <p className="text-sm text-[#A3A3A3] leading-relaxed">
                CreatorShield uses official platform APIs where authorized and explicit user-supplied clip inspection where platform scraping is restricted.
              </p>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[
                {
                  name: 'YouTube Data API v3',
                  detail: 'Live public video discovery via search.list, videos.list, and channels.list when YOUTUBE_API_KEY is connected.',
                  icon: Globe,
                },
                {
                  name: 'Instagram & Facebook',
                  detail: 'Authorized Meta creator integration plus direct Reel / video URL and clip upload verification.',
                  icon: Radio,
                },
                {
                  name: 'TikTok & Short-Form',
                  detail: 'Detects 9:16 vertical crops, speed adjustments, and overlay captions via user-submitted clip matching.',
                  icon: Cpu,
                },
                {
                  name: 'Public Web Discovery',
                  detail: 'Modular indexed discovery adhering strictly to robots policies and permitted search APIs.',
                  icon: Shield,
                },
              ].map((plat) => {
                const Icon = plat.icon;
                return (
                  <div key={plat.name} className="p-5 rounded-xl border border-white/10 bg-[#191919] space-y-2.5">
                    <div className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4 text-[#F5D547]" />
                      <h3 className="font-display font-semibold text-white">{plat.name}</h3>
                    </div>
                    <p className="text-xs text-[#A3A3A3] leading-relaxed">{plat.detail}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 05. Security Architecture & Final CTA */}
      <section id="security" className="relative z-10 border-t border-white/10 py-20">
        <div className="max-w-[1320px] mx-auto px-6">
          <div className="p-8 sm:p-12 rounded-2xl border border-[#F5D547]/30 bg-[#191919] flex flex-col lg:flex-row items-start lg:items-center justify-between gap-8">
            <div className="max-w-2xl space-y-3">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-[#F5D547]">
                <Lock className="w-3.5 h-3.5" />
                <span>Zero-Key-Exposure Security Architecture</span>
              </div>
              <h2 className="font-display text-3xl sm:text-4xl font-bold text-white" style={{ textWrap: 'balance' }}>
                Ready to anchor your original video library?
              </h2>
              <p className="text-sm text-[#A3A3A3] leading-relaxed">
                Private video uploads stay isolated, API credentials remain server-side, and MetaMask never shares your seed phrase. Test the full workflow immediately in Demo Mode or register your own video.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4 shrink-0">
              <button
                type="button"
                onClick={() => (isAuthenticated ? onNavigate('register') : onNavigate('auth'))}
                className="px-6 py-3.5 rounded-lg bg-[#F5D547] hover:bg-[#E8C536] text-[#101010] font-semibold text-sm transition-colors whitespace-nowrap"
              >
                Protect My Content
              </button>
              <button
                type="button"
                onClick={onEnterDemo}
                className="px-6 py-3.5 rounded-lg border border-white/20 bg-[#101010] hover:border-[#F5D547] text-white font-semibold text-sm transition-colors whitespace-nowrap"
              >
                Enter Demo Dashboard
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-white/10 py-8 px-6 text-xs text-[#A3A3A3]">
        <div className="max-w-[1320px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <BrandLogo size={22} />
            <span>· Protect Your Content. Own Your Creativity.</span>
          </div>
          <div className="flex items-center gap-6">
            <button type="button" onClick={() => onNavigate('blockchain')} className="hover:text-white transition-colors">
              Verify Hash
            </button>
            <button type="button" onClick={() => onNavigate('auth')} className="hover:text-white transition-colors">
              Creator Sign In
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
