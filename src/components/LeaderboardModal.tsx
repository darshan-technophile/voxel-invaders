import React, { useState } from 'react';
import { Globe, MapPin, Trophy, UserCheck, X } from 'lucide-react';
import {
  GeoLocationInfo,
  GlobalStatsSummary,
  LeaderboardEntry,
  LocationStatEntry,
  PlayEventEntry,
} from '../game/types';
import { WorldLocationMap } from './WorldLocationMap';

interface LeaderboardModalProps {
  open: boolean;
  onClose: () => void;
  leaderboard: LeaderboardEntry[];
  globalStats: GlobalStatsSummary | null;
  locationStats: LocationStatEntry[];
  recentEvents: PlayEventEntry[];
  playerLocation: GeoLocationInfo;
  onRequestGps: () => Promise<void>;
  gpsLoading: boolean;
  isSignedIn: boolean;
  onSignIn: () => Promise<void>;
  pilotName: string;
  onPilotNameChange: (name: string) => void;
  syncError: string | null;
  subscriptionError?: string | null;
  localPlaysCount?: number;
}

export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({
  open,
  onClose,
  leaderboard,
  globalStats,
  locationStats,
  recentEvents,
  playerLocation,
  onRequestGps,
  gpsLoading,
  isSignedIn,
  onSignIn,
  pilotName,
  onPilotNameChange,
  syncError,
  subscriptionError,
  localPlaysCount = 0,
}) => {
  const [tab, setTab] = useState<'scores' | 'locations'>('scores');

  if (!open) return null;

  const totalPlays = globalStats?.totalPlays ?? 0;
  const highestWave = globalStats?.highestWave ?? 1;
  const totalScoreAccumulated = globalStats?.totalScoreAccumulated ?? 0;
  const totalRegions = locationStats.length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80"
      role="dialog"
      aria-modal="true"
      aria-label="Global Leaderboard and Worldwide Analytics"
    >
      <div className="w-full max-w-3xl max-h-[90vh] flex flex-col bg-[#0a0f20] border border-slate-700/80 rounded-2xl overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-4 sm:px-6 py-4 border-b border-slate-800">
          <div className="min-w-0">
            <h2 className="font-display text-lg sm:text-xl font-bold text-slate-50 truncate">
              Global Leaderboard & Worldwide Plays
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 truncate">
              Real-time score synchronization and regional play telemetry
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close leaderboard"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg border border-slate-700/80 text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {subscriptionError && (
            <div className="text-xs text-rose-300 bg-rose-950/50 border border-rose-800/70 rounded-lg px-3 py-2">
              {subscriptionError}
            </div>
          )}

          {/* Worldwide Metrics Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-[#060a18] border border-slate-800 rounded-xl p-3 sm:p-3.5">
              <div className="text-xs text-slate-400">Plays Worldwide</div>
              <div className="font-mono-num text-xl sm:text-2xl font-bold text-cyan-400 mt-1">
                {totalPlays.toLocaleString()}
              </div>
              {localPlaysCount > 0 && (
                <div className="text-[10px] text-slate-500 mt-0.5 font-mono-num">
                  Your device: {localPlaysCount}
                </div>
              )}
            </div>
            <div className="bg-[#060a18] border border-slate-800 rounded-xl p-3 sm:p-3.5">
              <div className="text-xs text-slate-400">Active Regions</div>
              <div className="font-mono-num text-xl sm:text-2xl font-bold text-slate-100 mt-1">
                {totalRegions.toLocaleString()}
              </div>
            </div>
            <div className="bg-[#060a18] border border-slate-800 rounded-xl p-3 sm:p-3.5">
              <div className="text-xs text-slate-400">Peak Global Wave</div>
              <div className="font-mono-num text-xl sm:text-2xl font-bold text-amber-400 mt-1">
                {highestWave}
              </div>
            </div>
            <div className="bg-[#060a18] border border-slate-800 rounded-xl p-3 sm:p-3.5">
              <div className="text-xs text-slate-400">Global Score Sum</div>
              <div className="font-mono-num text-lg sm:text-xl font-bold text-emerald-400 mt-1 truncate">
                {totalScoreAccumulated.toLocaleString()}
              </div>
            </div>
          </div>

          {globalStats?.lastLocation && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 bg-[#060a18] border border-slate-800/80 rounded-xl px-3.5 py-2">
              <span>
                Latest Global Play:{' '}
                <strong className="text-slate-200">{globalStats.lastPilot || 'Pilot'}</strong>{' '}
                from{' '}
                <strong className="text-cyan-300">{globalStats.lastLocation}</strong>
              </span>
              {!isSignedIn && (
                <span className="text-amber-300">
                  All play counts &amp; locations tracked · Sign in to save scores
                </span>
              )}
            </div>
          )}

          {/* Interactive World Map */}
          <WorldLocationMap
            locations={locationStats}
            playerLocation={playerLocation}
          />

          {/* Pilot Identity & Location Controls */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#060a18] border border-slate-800 rounded-xl p-3.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
              <MapPin className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                {playerLocation.city}, {playerLocation.country}
              </span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => void onRequestGps()}
                disabled={gpsLoading}
                className="text-cyan-400 hover:text-cyan-300 underline underline-offset-2 font-medium cursor-pointer disabled:opacity-50 min-h-[32px]"
              >
                {gpsLoading ? 'Locating...' : 'Refine with GPS'}
              </button>
            </div>

            <div className="flex items-center gap-2">
              {isSignedIn ? (
                <div className="flex items-center gap-2">
                  <label htmlFor="pilot-callsign" className="text-xs text-slate-400 whitespace-nowrap">
                    Callsign:
                  </label>
                  <input
                    id="pilot-callsign"
                    type="text"
                    maxLength={24}
                    value={pilotName}
                    onChange={(e) => onPilotNameChange(e.target.value)}
                    className="w-32 sm:w-36 px-2.5 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-cyan-400"
                    placeholder="Pilot"
                  />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => void onSignIn()}
                  className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-lg bg-cyan-500 text-slate-950 font-semibold text-xs hover:bg-cyan-400 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <UserCheck className="w-4 h-4" />
                  Sign in with Google to Sync
                </button>
              )}
            </div>
          </div>

          {syncError && (
            <div className="text-xs text-rose-300 bg-rose-950/50 border border-rose-800/70 rounded-lg px-3 py-2">
              {syncError}
            </div>
          )}

          {/* Segmented Tab Switch */}
          <div className="flex items-center gap-1 p-1 bg-[#060a18] border border-slate-800 rounded-lg w-fit">
            <button
              type="button"
              onClick={() => setTab('scores')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                tab === 'scores'
                  ? 'bg-cyan-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Trophy className="w-3.5 h-3.5" />
              Top Pilots
            </button>
            <button
              type="button"
              onClick={() => setTab('locations')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                tab === 'locations'
                  ? 'bg-cyan-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              Plays by Location
            </button>
          </div>

          {/* Data Table */}
          {tab === 'scores' ? (
            <div className="border border-slate-800 rounded-xl overflow-hidden">
              {leaderboard.length === 0 ? (
                <div className="p-6 text-center text-sm text-slate-400">
                  No global scores synced yet. Complete a run and sign in with Google to claim #1.
                </div>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#060a18] border-b border-slate-800 text-xs text-slate-400">
                      <th className="py-2.5 px-3 font-medium">Rank</th>
                      <th className="py-2.5 px-3 font-medium">Pilot</th>
                      <th className="py-2.5 px-3 font-medium hidden sm:table-cell">Location</th>
                      <th className="py-2.5 px-3 font-medium text-right">Wave</th>
                      <th className="py-2.5 px-3 font-medium text-right">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 text-sm">
                    {leaderboard.map((entry, idx) => (
                      <tr key={entry.id} className="hover:bg-slate-800/30">
                        <td className="py-2.5 px-3 font-mono-num text-xs text-slate-400">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-100">
                          <div className="truncate max-w-[140px] sm:max-w-[200px]">
                            {entry.pilotName}
                          </div>
                          <div className="text-xs text-slate-400 sm:hidden">
                            {entry.city}, {entry.countryCode}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-xs text-slate-300 hidden sm:table-cell">
                          {entry.city}, {entry.countryCode}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-right text-slate-300">
                          {entry.wave}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-right font-bold text-cyan-400">
                          {entry.score.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          ) : (
            <div className="border border-slate-800 rounded-xl overflow-hidden">
              {locationStats.length === 0 ? (
                <div className="p-6 text-center text-sm text-slate-400">
                  No location telemetry recorded yet.
                </div>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#060a18] border-b border-slate-800 text-xs text-slate-400">
                      <th className="py-2.5 px-3 font-medium">Region</th>
                      <th className="py-2.5 px-3 font-medium text-right">Plays</th>
                      <th className="py-2.5 px-3 font-medium text-right">Regional Best</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 text-sm">
                    {locationStats.map((loc) => (
                      <tr key={loc.locationKey} className="hover:bg-slate-800/30">
                        <td className="py-2.5 px-3 text-slate-100 font-medium">
                          {loc.city}, {loc.country} ({loc.countryCode})
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-right font-semibold text-amber-400">
                          {loc.plays.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-right text-cyan-400">
                          {loc.bestScore.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* Recent Global Play Feed */}
          {recentEvents.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-400">
                Recent Global Sorties
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {recentEvents.slice(0, 6).map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 bg-[#060a18] border border-slate-800/80 rounded-lg text-xs"
                  >
                    <span className="truncate text-slate-200">
                      {ev.pilotName} · {ev.city}, {ev.countryCode}
                    </span>
                    <span className="font-mono-num text-cyan-400 shrink-0">
                      {ev.score.toLocaleString()} (W{ev.wave})
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
