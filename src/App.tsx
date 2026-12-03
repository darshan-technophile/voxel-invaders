import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  Crosshair,
  Globe,
  LogOut,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Trophy,
  UserCheck,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LeaderboardModal } from './components/LeaderboardModal';
import { auth, googleProvider } from './firebase/firebase';
import {
  detectPlayerLocation,
  requestPreciseGpsLocation,
  resolveTimezoneLocation,
} from './firebase/geolocation';
import {
  PlayStartResult,
  recordPlayStartToFirebase,
  sanitizePilotName,
  submitMatchToFirebase,
  subscribeGlobalStats,
  subscribeLeaderboard,
  subscribeLocationStats,
  subscribeRecentPlayEvents,
} from './firebase/leaderboardService';
import { soundEngine } from './game/audio';
import { PLAYER_COLOR_PRESETS } from './game/materials';
import {
  CameraMode,
  GeoLocationInfo,
  GlobalStatsSummary,
  HudSnapshot,
  LeaderboardEntry,
  LocationStatEntry,
  PlayEventEntry,
  PlayerColorId,
  PlayerShipType,
} from './game/types';
import { PLAYER_SHIP_META } from './game/voxelModels';
import { VoxelInvadersEngine } from './game/VoxelInvadersEngine';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  score: 0,
  highScoreLocal: 0,
  wave: 1,
  lives: 3,
  maxLives: 4,
  combo: 1,
  maxCombo: 1,
  kills: 0,
  powerUps: {
    tripleRemaining: 0,
    rapidRemaining: 0,
    shieldCharges: 0,
    empCharges: 1,
  },
  bossActive: false,
  bossHpRatio: 0,
  bossName: '',
  waveBanner: null,
  autoFire: true,
  cameraMode: 'tactical',
};

interface PendingRun {
  score: number;
  wave: number;
  kills: number;
  maxCombo: number;
  synced: boolean;
}

const SHIP_TYPES: PlayerShipType[] = ['interceptor', 'mantis', 'dreadnought'];
const COLOR_IDS: PlayerColorId[] = ['cyan', 'amber', 'crimson', 'emerald', 'violet'];
const CAMERA_MODES: { id: CameraMode; label: string; shortLabel: string }[] = [
  { id: 'tactical', label: 'Overhead', shortLabel: 'Overhead' },
  { id: 'third_person', label: 'Chase (3P)', shortLabel: 'Chase' },
  { id: 'pov', label: 'Ship POV', shortLabel: 'POV' },
];

function formatFirestoreErrorMessage(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : fallback;
  try {
    const parsed = JSON.parse(raw) as { error?: string; path?: string };
    if (parsed && typeof parsed.error === 'string') {
      return `Analytics sync error (${parsed.path || 'firestore'}): ${parsed.error}`;
    }
  } catch {
    // plain message
  }
  return raw || fallback;
}

function GameShell() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<VoxelInvadersEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [muted, setMuted] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);

  const [shipType, setShipType] = useState<PlayerShipType>(() => {
    try {
      const saved = localStorage.getItem('voxel_invaders_ship_type');
      if (saved === 'interceptor' || saved === 'mantis' || saved === 'dreadnought') {
        return saved;
      }
    } catch {
      // ignore
    }
    return 'interceptor';
  });

  const [colorId, setColorId] = useState<PlayerColorId>(() => {
    try {
      const saved = localStorage.getItem('voxel_invaders_color_id');
      if (
        saved === 'cyan' ||
        saved === 'amber' ||
        saved === 'crimson' ||
        saved === 'emerald' ||
        saved === 'violet'
      ) {
        return saved;
      }
    } catch {
      // ignore
    }
    return 'cyan';
  });

  // Auth & Profile
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [pilotName, setPilotName] = useState<string>(() => {
    try {
      return localStorage.getItem('voxel_invaders_pilot_name') || 'Pilot';
    } catch {
      return 'Pilot';
    }
  });

  // Location & Analytics
  const [playerLocation, setPlayerLocation] = useState<GeoLocationInfo>(() =>
    resolveTimezoneLocation()
  );
  const [gpsLoading, setGpsLoading] = useState(false);

  const [globalStats, setGlobalStats] = useState<GlobalStatsSummary | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [locationStats, setLocationStats] = useState<LocationStatEntry[]>([]);
  const [recentEvents, setRecentEvents] = useState<PlayEventEntry[]>([]);

  const [pendingRun, setPendingRun] = useState<PendingRun | null>(null);
  const [syncingScore, setSyncingScore] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [subscriptionError, setSubscriptionError] = useState<string | null>(null);
  const [localPlaysCount, setLocalPlaysCount] = useState<number>(() => {
    try {
      return Math.max(0, parseInt(localStorage.getItem('voxel_invaders_local_plays') || '0', 10) || 0);
    } catch {
      return 0;
    }
  });

  // Refs for latest values inside callbacks
  const userRef = useRef<User | null>(null);
  const pilotNameRef = useRef(pilotName);
  const locationRef = useRef(playerLocation);
  const locationDetectPromiseRef = useRef<Promise<GeoLocationInfo> | null>(null);
  const matchPlayLoggedRef = useRef(false);
  const userPlayLoggedRef = useRef(false);
  const playStartPromiseRef = useRef<Promise<PlayStartResult> | null>(null);
  const initialShipConfigRef = useRef<{
    shipType: PlayerShipType;
    colorId: PlayerColorId;
    cameraMode: CameraMode;
  }>({
    shipType,
    colorId,
    cameraMode: (() => {
      try {
        const saved = localStorage.getItem('voxel_invaders_camera_mode');
        if (saved === 'tactical' || saved === 'third_person' || saved === 'pov') {
          return saved;
        }
      } catch {
        // ignore
      }
      return 'tactical';
    })(),
  });

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    pilotNameRef.current = pilotName;
    try {
      localStorage.setItem('voxel_invaders_pilot_name', pilotName);
    } catch {
      // ignore
    }
  }, [pilotName]);

  useEffect(() => {
    locationRef.current = playerLocation;
  }, [playerLocation]);

  // Detect player location cleanly on mount
  useEffect(() => {
    let active = true;
    const detectPromise = detectPlayerLocation();
    locationDetectPromiseRef.current = detectPromise;
    detectPromise.then((loc) => {
      if (active) {
        locationRef.current = loc;
        setPlayerLocation(loc);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
      if (u?.displayName) {
        setPilotName((prev) =>
          prev === 'Pilot' ? sanitizePilotName(u.displayName!.split(' ')[0]) : prev
        );
      }
    });
    return () => unsub();
  }, []);

  // Real-time Firestore subscriptions once auth state resolves
  useEffect(() => {
    if (!authReady) return;
    setSubscriptionError(null);
    const handleSubError = (err: Error) => {
      console.warn('Firestore subscription notice:', err.message);
      setSubscriptionError(formatFirestoreErrorMessage(err, 'Unable to read live analytics.'));
    };

    const unsubGlobal = subscribeGlobalStats(setGlobalStats, handleSubError);
    const unsubBoard = subscribeLeaderboard(setLeaderboard, handleSubError);
    const unsubLoc = subscribeLocationStats(setLocationStats, handleSubError);
    const unsubEvents = subscribeRecentPlayEvents(setRecentEvents, handleSubError);

    return () => {
      unsubGlobal();
      unsubBoard();
      unsubLoc();
      unsubEvents();
    };
  }, [authReady]);

  const syncRun = useCallback(
    async (run: { score: number; wave: number; kills: number; maxCombo: number }) => {
      if (!userRef.current) return;
      setSyncingScore(true);
      setSyncError(null);
      try {
        if (playStartPromiseRef.current) {
          await playStartPromiseRef.current.catch(() => ({
            globalLogged: false,
            userLogged: false,
          }));
        }
        await submitMatchToFirebase({
          pilotName: pilotNameRef.current,
          score: run.score,
          wave: run.wave,
          kills: run.kills,
          maxCombo: run.maxCombo,
          location: locationRef.current,
          countPlay: !matchPlayLoggedRef.current,
          countUserPlay: !userPlayLoggedRef.current,
        });
        matchPlayLoggedRef.current = true;
        userPlayLoggedRef.current = true;
        setPendingRun({ ...run, synced: true });
      } catch (err) {
        setSyncError(formatFirestoreErrorMessage(err, 'Could not sync score.'));
      } finally {
        setSyncingScore(false);
      }
    },
    []
  );

  // Mount Three.js engine once
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const engine = new VoxelInvadersEngine(
      container,
      {
        onHudUpdate: (snapshot) => setHud(snapshot),
        onGameOver: (stats) => {
          setPendingRun({ ...stats, synced: false });
          if (userRef.current) {
            void syncRun(stats);
          }
        },
      },
      initialShipConfigRef.current
    );
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [syncRun]);

  // Persist & apply ship variety and color changes live
  useEffect(() => {
    try {
      localStorage.setItem('voxel_invaders_ship_type', shipType);
      localStorage.setItem('voxel_invaders_color_id', colorId);
    } catch {
      // ignore
    }
    engineRef.current?.setShipConfig(shipType, colorId);
  }, [shipType, colorId]);

  useEffect(() => {
    try {
      localStorage.setItem('voxel_invaders_camera_mode', hud.cameraMode);
    } catch {
      // ignore
    }
  }, [hud.cameraMode]);

  const handleStartGame = useCallback(() => {
    setPendingRun(null);
    setSyncError(null);
    matchPlayLoggedRef.current = false;
    userPlayLoggedRef.current = false;
    setLocalPlaysCount((prev) => {
      const next = prev + 1;
      try {
        localStorage.setItem('voxel_invaders_local_plays', String(next));
      } catch {
        // ignore
      }
      return next;
    });
    engineRef.current?.startNewGame();

    const logStart = async (): Promise<PlayStartResult> => {
      if (locationDetectPromiseRef.current) {
        await Promise.race([
          locationDetectPromiseRef.current.catch(() => locationRef.current),
          new Promise<void>((resolve) => setTimeout(resolve, 900)),
        ]);
      }
      const res = await recordPlayStartToFirebase({
        pilotName: pilotNameRef.current,
        location: locationRef.current,
      });
      if (res.globalLogged) matchPlayLoggedRef.current = true;
      if (res.userLogged) userPlayLoggedRef.current = true;
      return res;
    };

    const promise = logStart().catch((err) => {
      setSyncError(formatFirestoreErrorMessage(err, 'Could not log play telemetry.'));
      return { globalLogged: false, userLogged: false };
    });
    playStartPromiseRef.current = promise;
  }, []);

  // Title screen keyboard shortcut (Enter or Space to start)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (leaderboardOpen) {
        if (e.code === 'Escape') setLeaderboardOpen(false);
        return;
      }
      if (hud.phase === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        handleStartGame();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hud.phase, leaderboardOpen, handleStartGame]);

  const handleSignIn = async () => {
    setSyncError(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      if (result.user) {
        userRef.current = result.user;
        if (pendingRun && !pendingRun.synced) {
          await syncRun(pendingRun);
        }
      }
    } catch (err) {
      setSyncError(formatFirestoreErrorMessage(err, 'Google sign-in failed.'));
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
    } catch {
      // ignore
    }
  };

  const handleRequestGps = async () => {
    setGpsLoading(true);
    try {
      const precise = await requestPreciseGpsLocation(playerLocation);
      setPlayerLocation(precise);
    } catch {
      // Keep current IP/timezone location cleanly
    } finally {
      setGpsLoading(false);
    }
  };

  const handleToggleMute = () => {
    const nowMuted = soundEngine.toggleMute();
    setMuted(nowMuted);
  };

  const totalPlaysWorldwide = globalStats?.totalPlays ?? 0;
  const globalBest = leaderboard[0]?.score ?? 0;

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#050814] select-none">
      {/* Dedicated WebGL Mount Container (never re-rendered on HUD updates) */}
      <div
        ref={canvasMountRef}
        className="absolute inset-0 w-full h-full"
        aria-label="3D Voxel Space Invaders Playfield"
      />

      {/* COCKPIT POV VISOR RETICLE */}
      {hud.phase === 'playing' && hud.cameraMode === 'pov' && (
        <div
          className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center"
          aria-hidden="true"
        >
          <div className="relative w-28 h-20 opacity-50">
            <span className="absolute top-0 left-0 w-3.5 h-3.5 border-t-2 border-l-2 border-cyan-400" />
            <span className="absolute top-0 right-0 w-3.5 h-3.5 border-t-2 border-r-2 border-cyan-400" />
            <span className="absolute bottom-0 left-0 w-3.5 h-3.5 border-b-2 border-l-2 border-cyan-400" />
            <span className="absolute bottom-0 right-0 w-3.5 h-3.5 border-b-2 border-r-2 border-cyan-400" />
            <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 bg-cyan-300" />
          </div>
        </div>
      )}

      {/* TOP HUD BAR (Playing / Paused / Gameover) */}
      {hud.phase !== 'title' && (
        <header className="pointer-events-none fixed top-0 left-0 right-0 z-20 px-3 sm:px-5 pt-3 flex items-start justify-between gap-2">
          {/* Top-Left Telemetry Cluster */}
          <div className="bg-[#0a0f20]/90 border border-slate-700/60 rounded-xl px-3.5 py-2 flex flex-wrap items-center gap-x-4 gap-y-1">
            <div>
              <div className="text-[11px] text-slate-400 leading-none">Score</div>
              <div className="font-mono-num text-lg sm:text-xl font-bold text-cyan-400 leading-tight">
                {hud.score.toLocaleString()}
              </div>
            </div>
            <div className="h-6 w-px bg-slate-800" aria-hidden="true" />
            <div>
              <div className="text-[11px] text-slate-400 leading-none">Wave</div>
              <div className="font-mono-num text-base sm:text-lg font-bold text-slate-100 leading-tight">
                {hud.wave}
              </div>
            </div>
            <div className="h-6 w-px bg-slate-800" aria-hidden="true" />
            <div>
              <div className="text-[11px] text-slate-400 leading-none">Combo</div>
              <div className="font-mono-num text-base sm:text-lg font-bold text-amber-400 leading-tight">
                {hud.combo}x
              </div>
            </div>
            <div className="h-6 w-px bg-slate-800" aria-hidden="true" />
            <div>
              <div className="text-[11px] text-slate-400 leading-none">Hull</div>
              <div className="flex items-center gap-1 mt-1" aria-label={`${hud.lives} lives remaining`}>
                {Array.from({ length: hud.maxLives }).map((_, idx) => (
                  <span
                    key={idx}
                    className={`w-3 h-2.5 inline-block ${
                      idx < hud.lives ? 'bg-cyan-400' : 'bg-slate-800'
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Top-Right Compact Controls */}
          <div className="pointer-events-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => engineRef.current?.cycleCameraMode()}
              title="Switch Camera View (C)"
              aria-label={`Switch camera mode, current ${CAMERA_MODES.find((m) => m.id === hud.cameraMode)?.label ?? 'Overhead'}`}
              className="min-h-[44px] px-3 flex items-center gap-1.5 rounded-xl border bg-[#0a0f20]/90 border-slate-700/60 hover:border-cyan-400/70 text-slate-200 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Camera className="w-4 h-4 text-cyan-400" />
              <span className="hidden sm:inline">
                {CAMERA_MODES.find((m) => m.id === hud.cameraMode)?.shortLabel ?? 'Overhead'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => engineRef.current?.toggleAutoFire()}
              title="Toggle Auto-Fire"
              aria-label={hud.autoFire ? 'Disable auto-fire' : 'Enable auto-fire'}
              className={`min-h-[44px] px-3 flex items-center gap-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                hud.autoFire
                  ? 'bg-[#0a0f20]/90 border-cyan-500/60 text-cyan-300'
                  : 'bg-[#0a0f20]/90 border-slate-700/60 text-slate-400'
              }`}
            >
              <Crosshair className="w-4 h-4" />
              <span className="hidden sm:inline">
                {hud.autoFire ? 'Auto-Fire' : 'Manual'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={muted ? 'Unmute sound' : 'Mute sound'}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-[#0a0f20]/90 border border-slate-700/60 text-slate-200 hover:text-white cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => {
                if (hud.phase === 'playing') engineRef.current?.pauseGame();
                setLeaderboardOpen(true);
              }}
              aria-label="Open global leaderboard"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-[#0a0f20]/90 border border-slate-700/60 text-amber-300 hover:text-amber-200 cursor-pointer"
            >
              <Trophy className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (hud.phase === 'playing') engineRef.current?.pauseGame();
                else if (hud.phase === 'paused') engineRef.current?.resumeGame();
              }}
              aria-label={hud.phase === 'paused' ? 'Resume game' : 'Pause game'}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-[#0a0f20]/90 border border-slate-700/60 text-slate-200 hover:text-white cursor-pointer"
            >
              {hud.phase === 'paused' ? (
                <Play className="w-4 h-4" />
              ) : (
                <Pause className="w-4 h-4" />
              )}
            </button>
          </div>
        </header>
      )}

      {/* ACTIVE POWER-UPS & BOSS HP BAR */}
      {hud.phase === 'playing' && (
        <div className="pointer-events-none fixed top-[74px] left-0 right-0 z-10 px-4 flex flex-col items-center gap-2">
          {hud.bossActive && (
            <div className="w-full max-w-md bg-[#0a0f20]/90 border border-fuchsia-500/60 rounded-xl px-3.5 py-2">
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-display font-bold text-fuchsia-300">
                  {hud.bossName}
                </span>
                <span className="font-mono-num text-fuchsia-200">
                  {Math.ceil(hud.bossHpRatio * 100)}%
                </span>
              </div>
              <div className="w-full h-2 bg-slate-900 rounded-sm overflow-hidden">
                <div
                  className="h-full bg-fuchsia-500 transition-transform duration-100 origin-left"
                  style={{ transform: `scaleX(${hud.bossHpRatio})` }}
                />
              </div>
            </div>
          )}

          {(hud.powerUps.tripleRemaining > 0 ||
            hud.powerUps.rapidRemaining > 0 ||
            hud.powerUps.shieldCharges > 0 ||
            hud.powerUps.empCharges > 0) && (
            <div className="flex flex-wrap items-center justify-center gap-3 bg-[#0a0f20]/85 border border-slate-800 rounded-lg px-3 py-1 text-xs font-mono-num">
              {hud.powerUps.tripleRemaining > 0 && (
                <span className="text-cyan-300">
                  Spread {hud.powerUps.tripleRemaining.toFixed(1)}s
                </span>
              )}
              {hud.powerUps.rapidRemaining > 0 && (
                <span className="text-amber-300">
                  Rapid {hud.powerUps.rapidRemaining.toFixed(1)}s
                </span>
              )}
              {hud.powerUps.shieldCharges > 0 && (
                <span className="inline-flex items-center gap-1 text-emerald-300">
                  <Shield className="w-3.5 h-3.5" />
                  Aegis x{hud.powerUps.shieldCharges}
                </span>
              )}
              {hud.powerUps.empCharges > 0 && (
                <span className="inline-flex items-center gap-1 text-purple-300">
                  <Zap className="w-3.5 h-3.5" />
                  EMP x{hud.powerUps.empCharges}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* WAVE ANNOUNCEMENT BANNER */}
      {hud.phase === 'playing' && hud.waveBanner && (
        <div className="pointer-events-none fixed inset-x-0 top-1/3 z-10 flex justify-center px-4">
          <div className="bg-[#0a0f20]/90 border border-cyan-500/50 rounded-xl px-6 py-3 text-center">
            <div className="font-display text-xl sm:text-2xl font-bold tracking-wide text-slate-50">
              {hud.waveBanner}
            </div>
          </div>
        </div>
      )}

      {/* MOBILE THUMB CONTROLS + DESKTOP EMP TRIGGER */}
      {hud.phase === 'playing' && (
        <div className="pointer-events-none fixed bottom-0 left-0 right-0 z-20 px-3 sm:px-5 pb-2 flex flex-col gap-1.5">
          <div className="flex items-end justify-between">
            {/* Mobile 4-Way Movement Cluster */}
            <div className="pointer-events-auto grid grid-cols-3 gap-1.5 md:hidden">
              <div aria-hidden="true" />
              <button
                type="button"
                aria-label="Thrust Forward"
                onPointerDown={() => engineRef.current?.setTouchMoveAxis('z', -1)}
                onPointerUp={() => engineRef.current?.setTouchMoveAxis('z', 0)}
                onPointerLeave={() => engineRef.current?.setTouchMoveAxis('z', 0)}
                onPointerCancel={() => engineRef.current?.setTouchMoveAxis('z', 0)}
                className="w-12 h-11 rounded-xl bg-[#0a0f20]/90 border border-slate-700/80 active:bg-cyan-500/30 active:border-cyan-400 flex items-center justify-center text-slate-100 touch-none"
              >
                <ArrowUp className="w-5 h-5" />
              </button>
              <div aria-hidden="true" />
              <button
                type="button"
                aria-label="Steer Left"
                onPointerDown={() => engineRef.current?.setTouchMoveAxis('x', -1)}
                onPointerUp={() => engineRef.current?.setTouchMoveAxis('x', 0)}
                onPointerLeave={() => engineRef.current?.setTouchMoveAxis('x', 0)}
                onPointerCancel={() => engineRef.current?.setTouchMoveAxis('x', 0)}
                className="w-12 h-11 rounded-xl bg-[#0a0f20]/90 border border-slate-700/80 active:bg-cyan-500/30 active:border-cyan-400 flex items-center justify-center text-slate-100 touch-none"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                aria-label="Pull Back"
                onPointerDown={() => engineRef.current?.setTouchMoveAxis('z', 1)}
                onPointerUp={() => engineRef.current?.setTouchMoveAxis('z', 0)}
                onPointerLeave={() => engineRef.current?.setTouchMoveAxis('z', 0)}
                onPointerCancel={() => engineRef.current?.setTouchMoveAxis('z', 0)}
                className="w-12 h-11 rounded-xl bg-[#0a0f20]/90 border border-slate-700/80 active:bg-cyan-500/30 active:border-cyan-400 flex items-center justify-center text-slate-100 touch-none"
              >
                <ArrowDown className="w-5 h-5" />
              </button>
              <button
                type="button"
                aria-label="Steer Right"
                onPointerDown={() => engineRef.current?.setTouchMoveAxis('x', 1)}
                onPointerUp={() => engineRef.current?.setTouchMoveAxis('x', 0)}
                onPointerLeave={() => engineRef.current?.setTouchMoveAxis('x', 0)}
                onPointerCancel={() => engineRef.current?.setTouchMoveAxis('x', 0)}
                className="w-12 h-11 rounded-xl bg-[#0a0f20]/90 border border-slate-700/80 active:bg-cyan-500/30 active:border-cyan-400 flex items-center justify-center text-slate-100 touch-none"
              >
                <ArrowRight className="w-5 h-5" />
              </button>
            </div>

            <div className="hidden md:flex items-center gap-3 text-xs text-slate-400 bg-[#0a0f20]/80 border border-slate-800 rounded-lg px-3 py-1.5">
              <span>WASD / Arrows or Drag Move · Space Fire · C Camera · E Shockwave · Esc Pause</span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="text-slate-300 font-medium">Made by Darshan</span>
            </div>

            {/* Right Action Cluster: EMP Shockwave & Optional Manual Fire */}
            <div className="pointer-events-auto flex items-center gap-2">
              {hud.powerUps.empCharges > 0 && (
                <button
                  type="button"
                  onClick={() => engineRef.current?.triggerEmp()}
                  className="min-h-[48px] px-4 rounded-xl bg-purple-600/90 hover:bg-purple-500 active:scale-95 border border-purple-400/70 text-white font-semibold text-xs flex items-center gap-1.5 cursor-pointer transition-transform"
                >
                  <Zap className="w-4 h-4" />
                  <span>EMP ({hud.powerUps.empCharges})</span>
                </button>
              )}

              {!hud.autoFire && (
                <button
                  type="button"
                  aria-label="Fire Weapon"
                  onPointerDown={() => engineRef.current?.setTouchFire(true)}
                  onPointerUp={() => engineRef.current?.setTouchFire(false)}
                  onPointerLeave={() => engineRef.current?.setTouchFire(false)}
                  onPointerCancel={() => engineRef.current?.setTouchFire(false)}
                  className="md:hidden min-w-[68px] h-12 px-4 rounded-xl bg-cyan-500 active:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center justify-center touch-none"
                >
                  FIRE
                </button>
              )}
            </div>
          </div>

          <div className="md:hidden text-center text-[11px] font-medium text-slate-400">
            Made by Darshan
          </div>
        </div>
      )}

      {/* TITLE SCREEN OVERLAY */}
      {hud.phase === 'title' && (
        <div className="fixed inset-0 z-30 flex flex-col justify-between p-4 sm:p-8 pointer-events-none">
          {/* Top Bar: Worldwide Play Counter & Auth */}
          <div className="flex flex-wrap items-center justify-between gap-3 pointer-events-auto">
            <div className="bg-[#0a0f20]/90 border border-slate-800 rounded-xl px-3.5 py-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <span className="inline-flex items-center gap-1.5 text-slate-300">
                <Globe className="w-3.5 h-3.5 text-cyan-400" />
                <span>Plays Worldwide:</span>
                <strong className="font-mono-num text-cyan-400">
                  {totalPlaysWorldwide.toLocaleString()}
                </strong>
              </span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="text-slate-300">
                {playerLocation.city}, {playerLocation.countryCode}
              </span>
              {globalBest > 0 && (
                <>
                  <span className="text-slate-600 hidden sm:inline" aria-hidden="true">·</span>
                  <span className="hidden sm:inline text-slate-300">
                    World Record:{' '}
                    <strong className="font-mono-num text-amber-400">
                      {globalBest.toLocaleString()}
                    </strong>
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-[#0a0f20]/90 border border-slate-800 text-slate-200 hover:text-white cursor-pointer"
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>

              {user ? (
                <div className="flex items-center gap-2 bg-[#0a0f20]/90 border border-slate-800 rounded-xl px-3 py-1.5 min-h-[44px]">
                  <span className="text-xs text-slate-200 font-medium truncate max-w-[110px]">
                    {pilotName}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    aria-label="Sign out"
                    className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleSignIn()}
                  className="min-h-[44px] px-3.5 rounded-xl bg-[#0a0f20]/90 border border-slate-700 hover:border-cyan-400 text-xs font-semibold text-slate-100 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <UserCheck className="w-3.5 h-3.5 text-cyan-400" />
                  Sign in with Google
                </button>
              )}
            </div>
          </div>

          {/* Center-Bottom Title Lockup + Primary CTA */}
          <div className="my-auto flex flex-col items-center text-center max-w-xl mx-auto pointer-events-auto">
            {/* Bespoke Inline SVG Voxel Lockup */}
            <svg
              viewBox="0 0 560 112"
              className="w-full max-w-[460px] h-auto mb-3 drop-shadow-[0_8px_24px_rgba(6,182,212,0.22)]"
              role="img"
              aria-label="Voxel Invaders"
            >
              {/* Left & Right Voxel Ship Accents */}
              <g fill="#06B6D4">
                <rect x="18" y="34" width="12" height="12" />
                <rect x="6" y="46" width="12" height="24" />
                <rect x="18" y="46" width="24" height="12" />
                <rect x="42" y="46" width="12" height="24" />
                <rect x="18" y="70" width="12" height="12" fill="#F59E0B" />
              </g>
              <g fill="#06B6D4">
                <rect x="530" y="34" width="12" height="12" />
                <rect x="506" y="46" width="12" height="24" />
                <rect x="518" y="46" width="24" height="12" />
                <rect x="542" y="46" width="12" height="24" />
                <rect x="530" y="70" width="12" height="12" fill="#F59E0B" />
              </g>

              <text
                x="280"
                y="56"
                textAnchor="middle"
                fill="#F8FAFC"
                fontFamily="'Chakra Petch', sans-serif"
                fontWeight="700"
                fontSize="48"
                letterSpacing="4"
              >
                VOXEL INVADERS
              </text>
              <rect x="120" y="70" width="320" height="3" fill="#06B6D4" />
              <text
                x="280"
                y="96"
                textAnchor="middle"
                fill="#94A3B8"
                fontFamily="'Plus Jakarta Sans', sans-serif"
                fontWeight="600"
                fontSize="14"
                letterSpacing="3"
              >
                3D ORBITAL DEFENSE
              </text>
            </svg>

            <p className="text-sm text-slate-300 max-w-md mb-4 text-balance">
              Command your voxel starfighter across the orbital grid, weave through dynamic alien formations, and climb the live global leaderboard.
            </p>

            {/* Compact Hangar Ship Variety & Hull Color Selector */}
            <div className="w-full max-w-md bg-[#0a0f20]/90 border border-slate-800 rounded-2xl p-3.5 mb-5 space-y-3">
              <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Select Starfighter">
                {SHIP_TYPES.map((type) => {
                  const meta = PLAYER_SHIP_META[type];
                  const selected = shipType === type;
                  return (
                    <button
                      key={type}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setShipType(type)}
                      className={`min-h-[46px] px-2.5 py-2 rounded-xl border text-left transition-colors cursor-pointer ${
                        selected
                          ? 'bg-slate-800/90 border-cyan-400 text-slate-50'
                          : 'bg-[#060a18] border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                      }`}
                    >
                      <div className="font-display font-bold text-xs tracking-wide leading-tight">
                        {meta.name}
                      </div>
                      <div className="text-[10px] text-slate-400 leading-tight mt-0.5 truncate">
                        {meta.subtitle}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
                <span className="text-xs text-slate-400 font-medium">
                  Hull Paint: <strong className="text-slate-200">{PLAYER_COLOR_PRESETS[colorId].label}</strong>
                </span>
                <div className="flex items-center gap-2" role="radiogroup" aria-label="Select Hull Color">
                  {COLOR_IDS.map((cid) => {
                    const preset = PLAYER_COLOR_PRESETS[cid];
                    const selected = colorId === cid;
                    return (
                      <button
                        key={cid}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        aria-label={preset.label}
                        title={preset.label}
                        onClick={() => setColorId(cid)}
                        className={`w-7 h-7 rounded-lg border-2 transition-transform cursor-pointer ${
                          selected
                            ? 'border-white scale-110 ring-2 ring-white/30'
                            : 'border-slate-700 hover:border-slate-400'
                        }`}
                        style={{ backgroundColor: preset.swatch }}
                      />
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
                <span className="text-xs text-slate-400 font-medium inline-flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5 text-cyan-400" />
                  Camera
                </span>
                <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Select Camera View">
                  {CAMERA_MODES.map((mode) => {
                    const selected = hud.cameraMode === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => engineRef.current?.setCameraMode(mode.id)}
                        className={`min-h-[44px] px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          selected
                            ? 'bg-slate-800 border-cyan-400 text-cyan-300'
                            : 'bg-[#060a18] border-slate-800 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {mode.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full sm:w-auto">
              <button
                type="button"
                onClick={handleStartGame}
                className="min-h-[48px] px-8 py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 active:scale-[0.98] text-slate-950 font-display font-bold text-base tracking-wide transition-all cursor-pointer whitespace-nowrap shadow-lg shadow-cyan-500/20"
              >
                Start Mission
              </button>
              <button
                type="button"
                onClick={() => setLeaderboardOpen(true)}
                className="min-h-[48px] px-6 py-3 rounded-xl bg-[#0a0f20]/90 hover:bg-slate-800 border border-slate-700 text-slate-100 font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Trophy className="w-4 h-4 text-amber-400" />
                Global Leaderboard
              </button>
            </div>
          </div>

          {/* Single Flat Control Hint Line & Credit */}
          <div className="text-center text-xs text-slate-400 pointer-events-auto space-y-1">
            <div>
              WASD / Arrows or Drag Move · Space or Auto-Fire · C Camera · E Shockwave · Esc Pause
            </div>
            <div className="text-[11px] font-medium text-slate-300">
              Made by Darshan
            </div>
          </div>
        </div>
      )}

      {/* PAUSE MODAL */}
      {hud.phase === 'paused' && !leaderboardOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/75"
          role="dialog"
          aria-modal="true"
          aria-label="Game Paused"
        >
          <div className="w-full max-w-sm bg-[#0a0f20] border border-slate-700/80 rounded-2xl p-6 space-y-5">
            <div>
              <h2 className="font-display text-2xl font-bold text-slate-50">
                Mission Paused
              </h2>
              <p className="text-xs text-slate-400 mt-1 font-mono-num">
                Wave {hud.wave} · Score {hud.score.toLocaleString()}
              </p>
            </div>

            <div>
              <div className="text-xs text-slate-400 mb-2 flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5 text-cyan-400" />
                Camera View
              </div>
              <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Camera View">
                {CAMERA_MODES.map((mode) => {
                  const selected = hud.cameraMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => engineRef.current?.setCameraMode(mode.id)}
                      className={`min-h-[44px] px-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                        selected
                          ? 'bg-slate-800 border-cyan-400 text-cyan-300'
                          : 'bg-[#060a18] border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {mode.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => engineRef.current?.resumeGame()}
                className="min-h-[48px] w-full rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm cursor-pointer"
              >
                Resume Mission
              </button>
              <button
                type="button"
                onClick={handleStartGame}
                className="min-h-[44px] w-full rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Restart Wave 1
              </button>
              <button
                type="button"
                onClick={() => setLeaderboardOpen(true)}
                className="min-h-[44px] w-full rounded-xl bg-slate-900 border border-slate-700 hover:bg-slate-800 text-slate-200 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <Trophy className="w-4 h-4 text-amber-400" />
                Leaderboard & World Map
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.returnToTitle()}
                className="min-h-[44px] w-full rounded-xl text-slate-400 hover:text-white font-medium text-sm cursor-pointer"
              >
                Exit to Title
              </button>
            </div>

            <div className="pt-3 border-t border-slate-800/80 text-center text-[11px] font-medium text-slate-400">
              Made by Darshan
            </div>
          </div>
        </div>
      )}

      {/* GAME OVER MODAL */}
      {hud.phase === 'gameover' && !leaderboardOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/80"
          role="dialog"
          aria-modal="true"
          aria-label="Mission Over"
        >
          <div className="w-full max-w-md bg-[#0a0f20] border border-slate-700/80 rounded-2xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl font-bold text-rose-400">
                  Hull Destroyed
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Sector {playerLocation.city}, {playerLocation.countryCode}
                </p>
              </div>
              <div className="text-right">
                <div className="text-xs text-slate-400">Local Best</div>
                <div className="font-mono-num text-sm font-bold text-amber-400">
                  {hud.highScoreLocal.toLocaleString()}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="bg-[#060a18] border border-slate-800 rounded-xl p-3">
                <div className="text-xs text-slate-400">Final Score</div>
                <div className="font-mono-num text-2xl font-bold text-cyan-400">
                  {hud.score.toLocaleString()}
                </div>
              </div>
              <div className="bg-[#060a18] border border-slate-800 rounded-xl p-3">
                <div className="text-xs text-slate-400">Wave Reached</div>
                <div className="font-mono-num text-2xl font-bold text-slate-100">
                  {hud.wave}
                </div>
              </div>
              <div className="bg-[#060a18] border border-slate-800 rounded-xl p-3">
                <div className="text-xs text-slate-400">Invaders Destroyed</div>
                <div className="font-mono-num text-lg font-bold text-slate-200">
                  {hud.kills}
                </div>
              </div>
              <div className="bg-[#060a18] border border-slate-800 rounded-xl p-3">
                <div className="text-xs text-slate-400">Peak Combo</div>
                <div className="font-mono-num text-lg font-bold text-amber-400">
                  {hud.maxCombo}x
                </div>
              </div>
            </div>

            {/* Firebase Sync Banner */}
            <div className="bg-[#060a18] border border-slate-800 rounded-xl p-3.5 text-xs space-y-2.5">
              {user ? (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-300">
                    {syncingScore
                      ? 'Syncing score & global play location...'
                      : pendingRun?.synced
                        ? `Synced globally from ${playerLocation.city}, ${playerLocation.countryCode}`
                        : 'Ready to sync score'}
                  </span>
                  {!syncingScore && pendingRun && !pendingRun.synced && (
                    <button
                      type="button"
                      onClick={() => void syncRun(pendingRun)}
                      className="text-cyan-400 hover:text-cyan-300 font-semibold cursor-pointer"
                    >
                      Retry
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <span className="text-slate-300">
                    Play count &amp; location logged globally. Sign in to publish your score.
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleSignIn()}
                    className="min-h-[40px] px-3.5 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    Sign in & Sync
                  </button>
                </div>
              )}

              {syncError && (
                <div className="text-rose-300 break-words">{syncError}</div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={handleStartGame}
                className="min-h-[48px] flex-1 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-display font-bold text-sm cursor-pointer"
              >
                Play Again
              </button>
              <button
                type="button"
                onClick={() => setLeaderboardOpen(true)}
                className="min-h-[48px] flex-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <Trophy className="w-4 h-4 text-amber-400" />
                Leaderboard
              </button>
            </div>

            <div className="pt-3 border-t border-slate-800/80 text-center text-[11px] font-medium text-slate-400">
              Made by Darshan
            </div>
          </div>
        </div>
      )}

      {/* LEADERBOARD & WORLDWIDE LOCATION ANALYTICS MODAL */}
      <LeaderboardModal
        open={leaderboardOpen}
        onClose={() => setLeaderboardOpen(false)}
        leaderboard={leaderboard}
        globalStats={globalStats}
        locationStats={locationStats}
        recentEvents={recentEvents}
        playerLocation={playerLocation}
        onRequestGps={handleRequestGps}
        gpsLoading={gpsLoading}
        isSignedIn={Boolean(user)}
        onSignIn={handleSignIn}
        pilotName={pilotName}
        onPilotNameChange={(v) => setPilotName(v.slice(0, 24))}
        syncError={syncError}
        subscriptionError={subscriptionError}
        localPlaysCount={localPlaysCount}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <GameShell />
    </ErrorBoundary>
  );
}
