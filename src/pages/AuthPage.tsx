import { useState, type FormEvent } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { ArrowLeft, Cloud, KeyRound, ShieldCheck } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { auth, googleAuthProvider } from '../lib/firebase';
import { api } from '../services/api';
import type { AppPage, UserProfile } from '../types/creatorshield';

interface AuthPageProps {
  onSuccess: (token: string, user: UserProfile) => void;
  onNavigate: (page: AppPage) => void;
}

type AuthMode = 'login' | 'signup' | 'forgot';

export function AuthPage({ onSuccess, onNavigate }: AuthPageProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [walletAddress, setWalletAddress] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setError(null);
    setInfo(null);
    setGoogleLoading(true);
    try {
      await signInWithPopup(auth, googleAuthProvider);
      // App.tsx listens to onAuthStateChanged to initialize Firestore & navigate to overview
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Google Sign-In could not be completed.';
      setError(message);
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await api.login(email, password);
        onSuccess(res.token, res.user);
      } else if (mode === 'signup') {
        const res = await api.register({ fullName, email, username, password, walletAddress });
        onSuccess(res.token, res.user);
      } else {
        const res = await api.forgotPassword(email);
        setInfo(res.message);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoAccess = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await api.loginDemo();
      onSuccess(res.token, res.user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to enter demo workspace.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#101010] text-white flex flex-col justify-between p-6">
      <div className="max-w-[1100px] w-full mx-auto flex items-center justify-between">
        <button
          type="button"
          onClick={() => onNavigate('landing')}
          className="inline-flex items-center gap-2 text-sm text-[#A3A3A3] hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Landing</span>
        </button>
        <BrandLogo size={28} />
      </div>

      <div className="max-w-md w-full mx-auto my-10 p-8 rounded-2xl border border-white/10 bg-[#191919] space-y-6">
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl font-bold text-white">
            {mode === 'login'
              ? 'Sign in to CreatorShield'
              : mode === 'signup'
                ? 'Create Creator Account'
                : 'Reset Password'}
          </h1>
          <p className="text-sm text-[#A3A3A3]">
            {mode === 'login'
              ? 'Access your cloud-synced video vault, perceptual scanner, and Polygon proofs.'
              : mode === 'signup'
                ? 'Register your creator identity to anchor video proofs.'
                : 'Enter your account email to receive recovery instructions.'}
          </p>
        </div>

        {/* Google Cloud Sync Sign-In */}
        <div className="space-y-2">
          <button
            type="button"
            disabled={googleLoading || loading}
            onClick={handleGoogleSignIn}
            className="w-full h-11 rounded-lg bg-white hover:bg-neutral-100 disabled:opacity-60 text-[#101010] font-semibold text-sm transition-colors flex items-center justify-center gap-2.5"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
              />
            </svg>
            <span>{googleLoading ? 'Connecting Google Account...' : 'Continue with Google (Cloud Sync)'}</span>
          </button>
          <p className="text-[11px] text-[#A3A3A3] flex items-center justify-center gap-1.5">
            <Cloud className="w-3.5 h-3.5 text-[#F5D547] shrink-0" />
            <span>Persists videos, hashes, scans & reports in Cloud Firestore</span>
          </p>
        </div>

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-white/10" />
          <span className="shrink mx-3 text-[11px] uppercase tracking-wider text-[#A3A3A3]">
            or email session
          </span>
          <div className="flex-grow border-t border-white/10" />
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#101010] border border-white/10">
          {(['login', 'signup', 'forgot'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setMode(tab);
                setError(null);
                setInfo(null);
              }}
              className={`py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === tab ? 'bg-[#F5D547] text-[#101010]' : 'text-[#A3A3A3] hover:text-white'
              }`}
            >
              {tab === 'login' ? 'Sign In' : tab === 'signup' ? 'Sign Up' : 'Recover'}
            </button>
          ))}
        </div>

        {error && (
          <div className="p-3 rounded-lg border border-[#F05252]/40 bg-[#F05252]/10 text-xs text-[#F05252] break-words">
            {error}
          </div>
        )}

        {info && (
          <div className="p-3 rounded-lg border border-[#25C98A]/40 bg-[#25C98A]/10 text-xs text-[#25C98A]">
            {info}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'signup' && (
            <>
              <div>
                <label htmlFor="auth-fullname" className="block text-xs font-medium text-[#A3A3A3] mb-1.5">
                  Full Name
                </label>
                <input
                  id="auth-fullname"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Elena Vance"
                  className="w-full h-10 px-3 rounded-lg bg-[#101010] border border-white/15 text-sm text-white focus:outline-none focus:border-[#F5D547]"
                />
              </div>

              <div>
                <label htmlFor="auth-username" className="block text-xs font-medium text-[#A3A3A3] mb-1.5">
                  Creator Username
                </label>
                <input
                  id="auth-username"
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="elenavance_studio"
                  className="w-full h-10 px-3 rounded-lg bg-[#101010] border border-white/15 text-sm text-white focus:outline-none focus:border-[#F5D547]"
                />
              </div>
            </>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-xs font-medium text-[#A3A3A3] mb-1.5">
              Email Address
            </label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="creator@studio.io"
              className="w-full h-10 px-3 rounded-lg bg-[#101010] border border-white/15 text-sm text-white focus:outline-none focus:border-[#F5D547]"
            />
          </div>

          {mode !== 'forgot' && (
            <div>
              <label htmlFor="auth-password" className="block text-xs font-medium text-[#A3A3A3] mb-1.5">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full h-10 px-3 rounded-lg bg-[#101010] border border-white/15 text-sm text-white focus:outline-none focus:border-[#F5D547]"
              />
            </div>
          )}

          {mode === 'signup' && (
            <div>
              <label htmlFor="auth-wallet" className="block text-xs font-medium text-[#A3A3A3] mb-1.5">
                Polygon Wallet Address (Optional)
              </label>
              <input
                id="auth-wallet"
                type="text"
                value={walletAddress}
                onChange={(e) => setWalletAddress(e.target.value)}
                placeholder="0x..."
                className="w-full h-10 px-3 rounded-lg bg-[#101010] border border-white/15 text-sm font-mono text-white focus:outline-none focus:border-[#F5D547]"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading || googleLoading}
            className="w-full h-11 rounded-lg bg-[#F5D547] hover:bg-[#E8C536] disabled:opacity-60 text-[#101010] font-semibold text-sm transition-colors flex items-center justify-center gap-2"
          >
            <KeyRound className="w-4 h-4" />
            <span>
              {loading
                ? 'Authenticating...'
                : mode === 'login'
                  ? 'Sign In'
                  : mode === 'signup'
                    ? 'Create Account'
                    : 'Send Recovery Link'}
            </span>
          </button>
        </form>

        <div className="pt-4 border-t border-white/10 space-y-3">
          <button
            type="button"
            disabled={loading || googleLoading}
            onClick={handleDemoAccess}
            className="w-full h-11 rounded-lg border border-[#F5D547]/40 bg-[#101010] hover:border-[#F5D547] text-white font-medium text-sm transition-colors flex items-center justify-center gap-2"
          >
            <ShieldCheck className="w-4 h-4 text-[#F5D547]" />
            <span>Enter Demo Workspace (Sample Data)</span>
          </button>
          <p className="text-xs text-[#A3A3A3] text-center">
            Demo mode pre-loads sample registered videos, fingerprint matches, and simulated Polygon Amoy proofs.
          </p>
        </div>
      </div>

      <div className="text-center text-xs text-[#A3A3A3]">
        CreatorShield · Firebase Cloud Firestore + Polygon Amoy Provenance · No seed phrases requested
      </div>
    </div>
  );
}

