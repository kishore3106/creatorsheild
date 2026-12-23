import { useState, type FormEvent } from 'react';
import { CheckCircle2, Save, Wallet } from 'lucide-react';
import { StatusText } from '../components/StatusText';
import { api } from '../services/api';
import { updateCreatorProfileInFirestore } from '../services/firestoreStore';
import type { IntegrationStatus, UserProfile } from '../types/creatorshield';
import type { WalletConnectionState } from '../utils/blockchain';

interface SettingsPageProps {
  user: UserProfile;
  cloudUid: string | null;
  integrationStatus: IntegrationStatus | null;
  wallet: WalletConnectionState;
  onConnectWallet: () => void;
  onUserUpdated: (user: UserProfile) => void;
}

const SOCIAL_PLATFORMS = ['YouTube', 'Instagram', 'Facebook', 'TikTok'];

export function SettingsPage({
  user,
  cloudUid,
  integrationStatus,
  wallet,
  onConnectWallet,
  onUserUpdated,
}: SettingsPageProps) {
  const [fullName, setFullName] = useState(user.fullName);
  const [username, setUsername] = useState(user.username);
  const [walletAddress, setWalletAddress] = useState(user.walletAddress);
  const [connectedPlatforms, setConnectedPlatforms] = useState<string[]>(user.connectedPlatforms);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const toggleSocial = (plat: string) => {
    setConnectedPlatforms((prev) =>
      prev.includes(plat) ? prev.filter((p) => p !== plat) : [...prev, plat]
    );
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(null);
    setError(null);
    try {
      if (cloudUid) {
        await updateCreatorProfileInFirestore(cloudUid, {
          fullName,
          username,
          walletAddress,
          connectedPlatforms,
        });
        setSavedNotice('Creator profile synced to Cloud Firestore.');
      } else {
        const res = await api.updateProfile({
          fullName,
          username,
          walletAddress,
          connectedPlatforms,
        });
        onUserUpdated(res.user);
        setSavedNotice('Creator profile updated.');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-white">Settings & Integrations</h2>
        <p className="text-sm text-[#A3A3A3]">
          Manage your creator profile, connected social channels, Polygon wallet, and API integration status.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Profile Form */}
        <form
          onSubmit={handleSave}
          className="lg:col-span-7 p-6 rounded-xl border border-white/10 bg-[#191919] space-y-5"
        >
          <div className="flex items-center gap-4">
            <div
              className="w-14 h-14 rounded-xl flex items-center justify-center font-display text-xl font-bold text-[#101010] shrink-0"
              style={{ backgroundColor: user.avatarColor || '#F5D547' }}
            >
              {user.initials}
            </div>
            <div>
              <h3 className="font-display text-lg font-semibold text-white">{user.fullName}</h3>
              <p className="text-xs text-[#A3A3A3]">{user.email}</p>
            </div>
          </div>

          {savedNotice && (
            <div className="p-3 rounded-lg border border-[#25C98A]/40 bg-[#25C98A]/10 text-xs text-[#25C98A] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              <span>{savedNotice}</span>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg border border-[#F05252]/40 bg-[#F05252]/10 text-xs text-[#F05252]">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="set-name" className="block text-xs font-medium text-[#A3A3A3] mb-1.5">
                Full Name
              </label>
              <input
                id="set-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#101010] border border-white/15 text-sm text-white"
              />
            </div>

            <div>
              <label htmlFor="set-username" className="block text-xs font-medium text-[#A3A3A3] mb-1.5">
                Username
              </label>
              <input
                id="set-username"
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#101010] border border-white/15 text-sm text-white"
              />
            </div>

            <div className="sm:col-span-2">
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="set-wallet" className="text-xs font-medium text-[#A3A3A3]">
                  Polygon Wallet Address
                </label>
                <button
                  type="button"
                  onClick={() => {
                    onConnectWallet();
                    if (wallet.address) setWalletAddress(wallet.address);
                  }}
                  className="inline-flex items-center gap-1 text-xs text-[#F5D547] hover:underline"
                >
                  <Wallet className="w-3.5 h-3.5" />
                  <span>{wallet.address ? 'Use Connected MetaMask' : 'Connect MetaMask'}</span>
                </button>
              </div>
              <input
                id="set-wallet"
                type="text"
                value={walletAddress}
                onChange={(e) => setWalletAddress(e.target.value)}
                placeholder="0x..."
                className="w-full h-10 px-3 rounded-lg bg-[#101010] border border-white/15 text-sm font-mono text-white"
              />
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-[#A3A3A3]">
              Connected Social Platforms
            </span>
            <div className="flex flex-wrap gap-2">
              {SOCIAL_PLATFORMS.map((plat) => {
                const active = connectedPlatforms.includes(plat);
                return (
                  <button
                    key={plat}
                    type="button"
                    onClick={() => toggleSocial(plat)}
                    className={`px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors ${
                      active
                        ? 'bg-[#F5D547] text-[#101010] border-[#F5D547]'
                        : 'bg-[#101010] text-[#A3A3A3] border-white/15 hover:text-white'
                    }`}
                  >
                    {plat}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#F5D547] hover:bg-[#E8C536] text-[#101010] text-sm font-semibold"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save Creator Profile'}</span>
          </button>
        </form>

        {/* Server-Side Integration Readiness */}
        <div className="lg:col-span-5 p-6 rounded-xl border border-white/10 bg-[#191919] space-y-4">
          <div>
            <h3 className="font-display text-lg font-semibold text-white">
              Platform & Blockchain Integrations
            </h3>
            <p className="text-xs text-[#A3A3A3] mt-1">
              API credentials are managed strictly via server-side environment secrets and never exposed in browser code.
            </p>
          </div>

          <div className="divide-y divide-white/10 text-xs">
            <div className="py-3 flex items-center justify-between gap-3">
              <div>
                <div className="font-medium text-white">YouTube Data API v3</div>
                <div className="text-[#A3A3A3]">search.list, videos.list, channels.list</div>
              </div>
              <StatusText
                status={integrationStatus?.youtubeConfigured ? 'Active' : 'Demo Mode'}
              />
            </div>

            <div className="py-3 flex items-center justify-between gap-3">
              <div>
                <div className="font-medium text-white">Gemini AI Forensic Engine</div>
                <div className="text-[#A3A3A3]">Server-side @google/genai similarity reasoning</div>
              </div>
              <StatusText
                status={integrationStatus?.geminiConfigured ? 'Active' : 'Requires API Access'}
              />
            </div>

            <div className="py-3 flex items-center justify-between gap-3">
              <div>
                <div className="font-medium text-white">Meta / Instagram Graph</div>
                <div className="text-[#A3A3A3]">Authorized creator discovery + manual Reel URL</div>
              </div>
              <StatusText
                status={integrationStatus?.metaConfigured ? 'Active' : 'Requires API Access'}
              />
            </div>

            <div className="py-3 flex items-center justify-between gap-3">
              <div>
                <div className="font-medium text-white">Polygon Amoy Testnet (Chain 80002)</div>
                <div className="text-[#A3A3A3] font-mono text-[11px]">
                  {integrationStatus?.contractAddress || '0x39ED559626BD40746F85097cc842Ef36CC53f2fe'}
                </div>
              </div>
              <StatusText status="Active" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
