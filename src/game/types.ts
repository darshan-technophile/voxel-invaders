export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type EnemyKind = 'scout' | 'striker' | 'tank' | 'boss';

export type EnemyMovementPattern =
  | 'march'
  | 'sine_wave'
  | 'figure_eight'
  | 'tracker'
  | 'swoop_dive';

export type PlayerShipType = 'interceptor' | 'mantis' | 'dreadnought';

export type PlayerColorId = 'cyan' | 'amber' | 'crimson' | 'emerald' | 'violet';

export type CameraMode = 'tactical' | 'third_person' | 'pov';

export interface PlayerShipConfig {
  shipType: PlayerShipType;
  colorId: PlayerColorId;
}

export type PowerUpKind = 'triple' | 'rapid' | 'shield' | 'emp';

export interface ActivePowerUps {
  tripleRemaining: number;
  rapidRemaining: number;
  shieldCharges: number;
  empCharges: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  score: number;
  highScoreLocal: number;
  wave: number;
  lives: number;
  maxLives: number;
  combo: number;
  maxCombo: number;
  kills: number;
  powerUps: ActivePowerUps;
  bossActive: boolean;
  bossHpRatio: number;
  bossName: string;
  waveBanner: string | null;
  autoFire: boolean;
  cameraMode: CameraMode;
}

export interface GeoLocationInfo {
  country: string;
  countryCode: string;
  city: string;
  lat: number;
  lng: number;
  locationKey: string;
  source: 'gps' | 'ip' | 'timezone';
}

export interface LeaderboardEntry {
  id: string;
  userId: string;
  pilotName: string;
  score: number;
  wave: number;
  kills: number;
  maxCombo: number;
  country: string;
  countryCode: string;
  city: string;
  lat: number;
  lng: number;
  createdAtMs: number;
}

export interface GlobalStatsSummary {
  totalPlays: number;
  totalScoreAccumulated: number;
  highestWave: number;
  lastLocation: string;
  lastPilot: string;
}

export interface LocationStatEntry {
  locationKey: string;
  country: string;
  countryCode: string;
  city: string;
  lat: number;
  lng: number;
  plays: number;
  bestScore: number;
}

export interface PlayEventEntry {
  id: string;
  pilotName: string;
  country: string;
  countryCode: string;
  city: string;
  score: number;
  wave: number;
  createdAtMs: number;
}
