import React from 'react';
import { GeoLocationInfo, LocationStatEntry } from '../game/types';

interface WorldLocationMapProps {
  locations: LocationStatEntry[];
  playerLocation: GeoLocationInfo;
}

function projectLatLng(lat: number, lng: number): { x: number; y: number } {
  const x = ((lng + 180) / 360) * 640;
  const y = ((90 - lat) / 180) * 300;
  return {
    x: Math.max(12, Math.min(628, x)),
    y: Math.max(12, Math.min(288, y)),
  };
}

// Simplified continental silhouettes in 640x300 equirectangular space
const CONTINENT_PATHS = [
  // North America
  'M 52 54 L 135 42 L 195 66 L 210 108 L 164 136 L 152 165 L 128 158 L 96 122 L 58 92 Z',
  // South America
  'M 162 172 L 215 178 L 236 218 L 204 275 L 178 278 L 166 226 Z',
  // Europe
  'M 294 52 L 368 44 L 384 82 L 342 102 L 298 96 Z',
  // Africa
  'M 295 114 L 366 112 L 396 154 L 378 232 L 336 248 L 314 192 L 288 152 Z',
  // Asia
  'M 378 46 L 548 48 L 575 95 L 535 142 L 468 154 L 412 135 L 380 96 Z',
  // Australia
  'M 505 198 L 574 196 L 586 244 L 542 258 L 502 232 Z',
];

export const WorldLocationMap: React.FC<WorldLocationMapProps> = ({
  locations,
  playerLocation,
}) => {
  const maxPlays = Math.max(1, ...locations.map((l) => l.plays));
  const selfPt = projectLatLng(playerLocation.lat, playerLocation.lng);

  return (
    <div className="relative w-full bg-[#060a18] border border-slate-800 rounded-xl overflow-hidden">
      <svg
        viewBox="0 0 640 300"
        className="w-full h-auto block"
        role="img"
        aria-label="Worldwide play locations map"
      >
        {/* Subtle lat/lng grid */}
        {[60, 120, 180, 240].map((y) => (
          <line
            key={`h-${y}`}
            x1={0}
            y1={y}
            x2={640}
            y2={y}
            stroke="rgba(56, 189, 248, 0.08)"
            strokeWidth={1}
          />
        ))}
        {[106, 213, 320, 426, 533].map((x) => (
          <line
            key={`v-${x}`}
            x1={x}
            y1={0}
            x2={x}
            y2={300}
            stroke="rgba(56, 189, 248, 0.08)"
            strokeWidth={1}
          />
        ))}

        {/* Stylized voxelized landmass silhouettes */}
        {CONTINENT_PATHS.map((d, idx) => (
          <path
            key={idx}
            d={d}
            fill="rgba(30, 41, 59, 0.72)"
            stroke="rgba(56, 189, 248, 0.22)"
            strokeWidth={1.2}
          />
        ))}

        {/* Recorded global location nodes */}
        {locations.map((loc) => {
          const pt = projectLatLng(loc.lat, loc.lng);
          const ratio = loc.plays / maxPlays;
          const size = 4 + ratio * 7;
          return (
            <g key={loc.locationKey}>
              <rect
                x={pt.x - size}
                y={pt.y - size}
                width={size * 2}
                height={size * 2}
                fill="rgba(6, 182, 212, 0.24)"
                stroke="rgba(34, 211, 238, 0.75)"
                strokeWidth={1}
              />
              <rect
                x={pt.x - 2.5}
                y={pt.y - 2.5}
                width={5}
                height={5}
                fill="#22d3ee"
              />
              <title>
                {`${loc.city}, ${loc.country} — ${loc.plays} plays (Best ${loc.bestScore.toLocaleString()})`}
              </title>
            </g>
          );
        })}

        {/* Current player marker */}
        <g>
          <rect
            x={selfPt.x - 6}
            y={selfPt.y - 6}
            width={12}
            height={12}
            fill="none"
            stroke="#f59e0b"
            strokeWidth={1.5}
          />
          <rect
            x={selfPt.x - 2.5}
            y={selfPt.y - 2.5}
            width={5}
            height={5}
            fill="#f59e0b"
          />
          <title>{`Your sector: ${playerLocation.city}, ${playerLocation.country}`}</title>
        </g>
      </svg>

      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-t border-slate-800/80 text-xs text-slate-400">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 bg-cyan-400 inline-block" />
            Active Play Sectors
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 bg-amber-400 inline-block" />
            Your Sector ({playerLocation.city}, {playerLocation.countryCode})
          </span>
        </div>
        <span className="font-mono-num text-slate-300">
          {locations.length} {locations.length === 1 ? 'region' : 'regions'} logged
        </span>
      </div>
    </div>
  );
};
