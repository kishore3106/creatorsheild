import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, onIdTokenChanged, signOut } from 'firebase/auth';
import { DashboardLayout } from './components/DashboardLayout';
import { auth, testFirestoreConnection } from './lib/firebase';
import { api, setAuthToken } from './services/api';
import {
  computeDashboardFromCollections,
  ensureCreatorWorkspaceInFirestore,
  subscribeCreatorWorkspace,
} from './services/firestoreStore';
import type {
  AppPage,
  BlockchainRecord,
  CopyrightMatch,
  DashboardSummary,
  EvidenceReport,
  IntegrationStatus,
  MonitoringJob,
  NotificationItem,
  PlatformScan,
  ProtectedVideo,
  UserProfile,
} from './types/creatorshield';
import {
  DEPLOYED_CONTRACT_ADDRESS,
  connectMetaMaskWallet,
  getCurrentWalletState,
  subscribeMetaMaskEvents,
  type WalletConnectionState,
} from './utils/blockchain';
import { AuthPage } from './pages/AuthPage';
import { BlockchainPage } from './pages/BlockchainPage';
import { DetectionResultsPage } from './pages/DetectionResultsPage';
import { LandingPage } from './pages/LandingPage';
import { MediaStudioPage } from './pages/MediaStudioPage';
import { MonitoringPage } from './pages/MonitoringPage';
import { MyContentPage } from './pages/MyContentPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { OverviewPage } from './pages/OverviewPage';
import { RegisterContentPage } from './pages/RegisterContentPage';
import { ReportsPage } from './pages/ReportsPage';
import { ScannerPage } from './pages/ScannerPage';
import { SettingsPage } from './pages/SettingsPage';

export default function App() {
  const [page, setPage] = useState<AppPage>('landing');
  const [user, setUser] = useState<UserProfile | null>(null);
  const [cloudUid, setCloudUid] = useState<string | null>(null);
  const [integrationStatus, setIntegrationStatus] = useState<IntegrationStatus | null>(null);
  const [wallet, setWallet] = useState<WalletConnectionState>({
    connected: false,
    address: null,
    chainId: null,
    networkName: 'Polygon Amoy Testnet',
    isPolygonAmoy: false,
  });

  const [dashboard, setDashboard] = useState<DashboardSummary | null>(null);
  const [videos, setVideos] = useState<ProtectedVideo[]>([]);
  const [matches, setMatches] = useState<CopyrightMatch[]>([]);
  const [jobs, setJobs] = useState<MonitoringJob[]>([]);
  const [platformScans, setPlatformScans] = useState<PlatformScan[]>([]);
  const [blockchainRecords, setBlockchainRecords] = useState<
    Array<BlockchainRecord & { videoTitle: string; creatorName: string }>
  >([]);
  const [reports, setReports] = useState<EvidenceReport[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [scannerInitialVideoId, setScannerInitialVideoId] = useState<string | null>(null);
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [preloadedRegistration, setPreloadedRegistration] = useState<{
    file: File;
    title?: string;
    category?: string;
  } | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const workspaceUnsubRef = useRef<(() => void) | null>(null);
  const pageRef = useRef<AppPage>(page);
  pageRef.current = page;

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => setToastMessage(null), 3500);
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    if (cloudUid) {
      // Cloud Firestore workspace updates automatically via live onSnapshot subscriptions
      return;
    }
    setLoadingWorkspace(true);
    try {
      const [dashRes, vidRes, matchRes, jobRes, bcRes, repRes, notifRes] = await Promise.all([
        api.getDashboard(),
        api.getVideos(),
        api.getMatches(),
        api.getMonitoringJobs(),
        api.getBlockchainRecords(),
        api.getReports(),
        api.getNotifications(),
      ]);
      setDashboard(dashRes);
      setVideos(vidRes.videos);
      setMatches(matchRes.matches);
      setJobs(jobRes.jobs);
      setBlockchainRecords(bcRes.records);
      setReports(repRes.reports);
      setNotifications(notifRes.notifications);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to refresh workspace.');
    } finally {
      setLoadingWorkspace(false);
    }
  }, [cloudUid, showToast]);

  const handleAuthSuccess = useCallback(
    async (token: string, loggedUser: UserProfile) => {
      workspaceUnsubRef.current?.();
      workspaceUnsubRef.current = null;
      setCloudUid(null);
      setAuthToken(token);
      setUser(loggedUser);
      setPage('overview');
      setLoadingWorkspace(true);
      try {
        const [dashRes, vidRes, matchRes, jobRes, bcRes, repRes, notifRes] = await Promise.all([
          api.getDashboard(),
          api.getVideos(),
          api.getMatches(),
          api.getMonitoringJobs(),
          api.getBlockchainRecords(),
          api.getReports(),
          api.getNotifications(),
        ]);
        setDashboard(dashRes);
        setVideos(vidRes.videos);
        setMatches(matchRes.matches);
        setJobs(jobRes.jobs);
        setBlockchainRecords(bcRes.records);
        setReports(repRes.reports);
        setNotifications(notifRes.notifications);
      } catch (err: unknown) {
        showToast(err instanceof Error ? err.message : 'Unable to load workspace.');
      } finally {
        setLoadingWorkspace(false);
      }
    },
    [showToast]
  );

  const handleEnterDemo = useCallback(async () => {
    try {
      const res = await api.loginDemo();
      await handleAuthSuccess(res.token, res.user);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to enter Demo Mode.');
    }
  }, [handleAuthSuccess, showToast]);

  useEffect(() => {
    void testFirestoreConnection();

    api
      .getIntegrationStatus()
      .then(setIntegrationStatus)
      .catch(() => {});

    void getCurrentWalletState().then((state) => {
      if (state) setWallet(state);
    });

    const unsubscribeWallet = subscribeMetaMaskEvents(
      (accounts) => {
        if (accounts.length === 0) {
          setWallet({
            connected: false,
            address: null,
            chainId: null,
            networkName: 'Polygon Amoy Testnet',
            isPolygonAmoy: false,
          });
        } else {
          void getCurrentWalletState().then((state) => {
            if (state) setWallet(state);
          });
        }
      },
      () => {
        void getCurrentWalletState().then((state) => {
          if (state) setWallet(state);
        });
      }
    );

    const unsubIdToken = onIdTokenChanged(auth, async (fbUser) => {
      if (fbUser) {
        const idToken = await fbUser.getIdToken();
        setAuthToken(idToken);
      }
    });

    let autostartHandled = false;
    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      workspaceUnsubRef.current?.();
      workspaceUnsubRef.current = null;

      if (fbUser) {
        setLoadingWorkspace(true);
        try {
          const idToken = await fbUser.getIdToken();
          setAuthToken(idToken);
          setCloudUid(fbUser.uid);

          const profile = await ensureCreatorWorkspaceInFirestore(fbUser);
          setUser(profile);

          if (pageRef.current === 'landing' || pageRef.current === 'auth') {
            setPage('overview');
          }

          workspaceUnsubRef.current = subscribeCreatorWorkspace(fbUser.uid, {
            onUser: setUser,
            onVideos: setVideos,
            onBlockchain: setBlockchainRecords,
            onMatches: setMatches,
            onJobs: setJobs,
            onScans: setPlatformScans,
            onReports: setReports,
            onNotifications: setNotifications,
          });
        } catch (err: unknown) {
          showToast(err instanceof Error ? err.message : 'Unable to sync Cloud Firestore workspace.');
        } finally {
          setLoadingWorkspace(false);
        }
      } else {
        setCloudUid(null);
        const params = new URLSearchParams(window.location.search);
        if (!autostartHandled && params.get('autostart') === '1') {
          autostartHandled = true;
          void handleEnterDemo();
        }
      }
    });

    return () => {
      unsubscribeWallet();
      unsubIdToken();
      unsubAuth();
      workspaceUnsubRef.current?.();
      workspaceUnsubRef.current = null;
    };
  }, [handleEnterDemo, showToast]);

  const cloudDashboard = useMemo(() => {
    if (!cloudUid) return null;
    return computeDashboardFromCollections({
      videos,
      blockchainRecords,
      matches,
      jobs,
      scans: platformScans,
    });
  }, [cloudUid, videos, blockchainRecords, matches, jobs, platformScans]);

  const activeDashboard = cloudUid ? cloudDashboard : dashboard;

  const handleConnectWallet = async () => {
    try {
      const state = await connectMetaMaskWallet();
      setWallet(state);
      showToast(
        state.isPolygonAmoy
          ? `Connected MetaMask on Polygon Amoy: ${state.address?.slice(0, 8)}...`
          : `Connected ${state.address?.slice(0, 8)}... (Switch to Polygon Amoy 80002)`
      );
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Wallet connection unavailable.');
    }
  };

  const handleLogout = async () => {
    workspaceUnsubRef.current?.();
    workspaceUnsubRef.current = null;
    if (cloudUid) {
      try {
        await signOut(auth);
      } catch {
        // Proceed with local cleanup
      }
    }
    setCloudUid(null);
    setAuthToken(null);
    setUser(null);
    setDashboard(null);
    setVideos([]);
    setMatches([]);
    setJobs([]);
    setPlatformScans([]);
    setBlockchainRecords([]);
    setReports([]);
    setNotifications([]);
    setPage('landing');
  };

  const handleNavigate = (target: AppPage) => {
    if (target === 'landing' || target === 'auth') {
      setPage(target);
      return;
    }
    if (target === 'blockchain' && !user) {
      setPage('auth');
      showToast('Sign in or enter Demo Workspace to inspect full blockchain records.');
      return;
    }
    if (!user) {
      setPage('auth');
      return;
    }
    setPage(target);
  };

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <>
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl border border-[#F5D547]/50 bg-[#191919] text-xs font-medium text-white shadow-xl max-w-sm"
        >
          {toastMessage}
        </div>
      )}

      {page === 'landing' && (
        <LandingPage
          isAuthenticated={Boolean(user)}
          onNavigate={handleNavigate}
          onEnterDemo={handleEnterDemo}
        />
      )}

      {page === 'auth' && (
        <AuthPage onSuccess={handleAuthSuccess} onNavigate={handleNavigate} />
      )}

      {page !== 'landing' && page !== 'auth' && user && (
        <DashboardLayout
          activePage={page}
          onNavigate={handleNavigate}
          user={user}
          unreadNotifications={unreadCount}
          wallet={wallet}
          onConnectWallet={handleConnectWallet}
          onLogout={() => void handleLogout()}
          searchQuery={searchQuery}
          onSearchChange={(q) => {
            setSearchQuery(q);
            if (q && page === 'overview') setPage('my-content');
          }}
          demoModeActive={Boolean(integrationStatus?.demoModeActive)}
        >
          {page === 'overview' && (
            <OverviewPage
              summary={activeDashboard}
              loading={loadingWorkspace}
              onNavigate={handleNavigate}
              onSelectMatch={(m) => {
                setSelectedMatchId(m.id);
                setPage('results');
              }}
            />
          )}

          {page === 'my-content' && (
            <MyContentPage
              videos={videos}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              onNavigate={handleNavigate}
              onScanVideo={(vidId) => {
                setScannerInitialVideoId(vidId);
                setPage('scanner');
              }}
            />
          )}

          {page === 'register' && (
            <RegisterContentPage
              user={user}
              cloudUid={cloudUid}
              videos={videos}
              wallet={wallet}
              contractAddress={integrationStatus?.contractAddress ?? DEPLOYED_CONTRACT_ADDRESS}
              preloadedRegistration={preloadedRegistration}
              onConsumePreloadedRegistration={() => setPreloadedRegistration(null)}
              onConnectWallet={handleConnectWallet}
              onRegistered={() => {
                void loadWorkspaceData();
                showToast(
                  cloudUid
                    ? 'Video confirmed on Polygon Amoy & saved to Cloud Firestore.'
                    : 'Video fingerprinted and confirmed on Polygon Amoy.'
                );
              }}
              onNavigate={handleNavigate}
            />
          )}

          {page === 'studio' && (
            <MediaStudioPage
              onUseVideoForRegistration={(file, suggestedTitle, suggestedCategory) => {
                setPreloadedRegistration({
                  file,
                  title: suggestedTitle,
                  category: suggestedCategory,
                });
                setPage('register');
                showToast('3-second clip loaded into Register Content pipeline.');
              }}
            />
          )}

          {page === 'scanner' && (
            <ScannerPage
              videos={videos}
              initialVideoId={scannerInitialVideoId}
              cloudUid={cloudUid}
              creatorName={user.fullName}
              integrationStatus={integrationStatus}
              onMatchFound={(match) => {
                setSelectedMatchId(match.id);
                void loadWorkspaceData();
                setPage('results');
              }}
            />
          )}

          {page === 'results' && (
            <DetectionResultsPage
              matches={matches}
              videos={videos}
              cloudUid={cloudUid}
              selectedMatchId={selectedMatchId}
              onSelectMatchId={setSelectedMatchId}
              onMatchUpdated={(updated) => {
                setMatches((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
                void loadWorkspaceData();
                showToast(`Updated match status: ${updated.detectionStatus}`);
              }}
              onReportGenerated={(report) => {
                if (!cloudUid) {
                  setReports((prev) => [report, ...prev]);
                }
                setPage('reports');
                showToast('Evidence report generated.');
              }}
            />
          )}

          {page === 'monitoring' && (
            <MonitoringPage
              jobs={jobs}
              videos={videos}
              cloudUid={cloudUid}
              onRefresh={() => {
                void loadWorkspaceData();
                showToast('Monitoring schedules refreshed.');
              }}
            />
          )}

          {page === 'blockchain' && (
            <BlockchainPage
              records={blockchainRecords}
              wallet={wallet}
              onConnectWallet={handleConnectWallet}
              contractAddress={integrationStatus?.contractAddress ?? DEPLOYED_CONTRACT_ADDRESS}
              polygonRpcUrl={integrationStatus?.polygonRpcUrl}
            />
          )}

          {page === 'reports' && (
            <ReportsPage
              reports={reports}
              matches={matches}
              videos={videos}
              cloudUid={cloudUid}
              onReportCreated={(rep) => {
                if (!cloudUid) {
                  setReports((prev) => [rep, ...prev]);
                }
                showToast('Evidence report ready for PDF export.');
              }}
            />
          )}

          {page === 'notifications' && (
            <NotificationsPage
              notifications={notifications}
              cloudUid={cloudUid}
              onRefresh={() => void loadWorkspaceData()}
              onNavigate={handleNavigate}
            />
          )}

          {page === 'settings' && (
            <SettingsPage
              user={user}
              cloudUid={cloudUid}
              integrationStatus={integrationStatus}
              wallet={wallet}
              onConnectWallet={handleConnectWallet}
              onUserUpdated={(updated) => {
                setUser(updated);
                showToast('Creator profile saved.');
              }}
            />
          )}
        </DashboardLayout>
      )}
    </>
  );
}

