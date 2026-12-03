import * as THREE from 'three';
import { PlayerColorId } from './types';

export const PLAYER_COLOR_PRESETS: Record<
  PlayerColorId,
  {
    label: string;
    swatch: string;
    hull: number;
    accent: number;
    accentEmissive: number;
    thruster: number;
    bolt: number;
  }
> = {
  cyan: {
    label: 'Cobalt Cyan',
    swatch: '#06b6d4',
    hull: 0xe2e8f0,
    accent: 0x06b6d4,
    accentEmissive: 0x083344,
    thruster: 0x38bdf8,
    bolt: 0x22d3ee,
  },
  amber: {
    label: 'Solar Gold',
    swatch: '#f59e0b',
    hull: 0xfef3c7,
    accent: 0xf59e0b,
    accentEmissive: 0x451a03,
    thruster: 0xfbbf24,
    bolt: 0x38bdf8,
  },
  crimson: {
    label: 'Valkyrie Red',
    swatch: '#e11d48',
    hull: 0xfecdd3,
    accent: 0xe11d48,
    accentEmissive: 0x4c0519,
    thruster: 0xfb7185,
    bolt: 0x38bdf8,
  },
  emerald: {
    label: 'Jade Pulse',
    swatch: '#10b981',
    hull: 0xd1fae5,
    accent: 0x10b981,
    accentEmissive: 0x022c22,
    thruster: 0x34d399,
    bolt: 0x6ee7b7,
  },
  violet: {
    label: 'Nebula Violet',
    swatch: '#8b5cf6',
    hull: 0xede9fe,
    accent: 0x8b5cf6,
    accentEmissive: 0x2e1065,
    thruster: 0xa78bfa,
    bolt: 0xc4b5fd,
  },
};

export interface VoxelMaterialLibrary {
  textures: THREE.Texture[];
  materials: THREE.Material[];
  playerHull: THREE.MeshStandardMaterial;
  playerAccent: THREE.MeshStandardMaterial;
  playerCanopy: THREE.MeshPhysicalMaterial;
  playerThruster: THREE.MeshStandardMaterial;
  playerShield: THREE.MeshPhysicalMaterial;
  scoutBody: THREE.MeshStandardMaterial;
  scoutAccent: THREE.MeshStandardMaterial;
  strikerBody: THREE.MeshStandardMaterial;
  strikerAccent: THREE.MeshStandardMaterial;
  tankArmor: THREE.MeshStandardMaterial;
  tankCore: THREE.MeshStandardMaterial;
  bossHull: THREE.MeshStandardMaterial;
  bossTrim: THREE.MeshStandardMaterial;
  bossCore: THREE.MeshStandardMaterial;
  bunkerVoxel: THREE.MeshStandardMaterial;
  hitFlash: THREE.MeshStandardMaterial;
  playerBolt: THREE.MeshBasicMaterial;
  playerBoltCore: THREE.MeshBasicMaterial;
  enemyBolt: THREE.MeshBasicMaterial;
  enemyBoltCore: THREE.MeshBasicMaterial;
  arenaFloorMat: THREE.MeshStandardMaterial;
  powerUpMaterials: Record<'triple' | 'rapid' | 'shield' | 'emp', THREE.MeshStandardMaterial>;
  setPlayerColorScheme: (colorId: PlayerColorId) => void;
  dispose: () => void;
}

function createVoxelPanelAlbedoTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#e8edf5';
  ctx.fillRect(0, 0, size, size);

  // Subtle voxel bevel highlight & shadow frame
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, size - 6, size - 6);

  ctx.strokeStyle = 'rgba(15,23,42,0.28)';
  ctx.lineWidth = 5;
  ctx.strokeRect(1, 1, size - 2, size - 2);

  // Inner micro-panel seam
  ctx.strokeStyle = 'rgba(15,23,42,0.12)';
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 18, size - 36, size - 36);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createVoxelBumpTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = '#d8d8d8';
  ctx.fillRect(8, 8, size - 16, size - 16);

  ctx.strokeStyle = '#383838';
  ctx.lineWidth = 4;
  ctx.strokeRect(16, 16, size - 32, size - 32);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

function createArenaGridTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#070c1d';
  ctx.fillRect(0, 0, size, size);

  // Sub-grid
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.10)';
  ctx.lineWidth = 1;
  const step = 32;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  // Primary grid lines
  ctx.strokeStyle = 'rgba(6, 182, 212, 0.28)';
  ctx.lineWidth = 2;
  const major = 128;
  for (let i = 0; i <= size; i += major) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 12);
  return tex;
}

export function createVoxelMaterialLibrary(
  renderer: THREE.WebGLRenderer,
  isSoftwareGl: boolean
): VoxelMaterialLibrary {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const voxelMap = createVoxelPanelAlbedoTexture();
  voxelMap.anisotropy = maxAniso;

  const voxelBump = createVoxelBumpTexture();
  voxelBump.anisotropy = maxAniso;

  const arenaMap = createArenaGridTexture();
  arenaMap.anisotropy = maxAniso;

  const textures = [voxelMap, voxelBump, arenaMap];

  const playerHull = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    map: voxelMap,
    bumpMap: voxelBump,
    bumpScale: 0.03,
    roughness: 0.35,
    metalness: 0.65,
  });

  const playerAccent = new THREE.MeshStandardMaterial({
    color: 0x06b6d4,
    map: voxelMap,
    roughness: 0.25,
    metalness: 0.8,
    emissive: 0x083344,
    emissiveIntensity: 0.65,
  });

  const playerCanopy = new THREE.MeshPhysicalMaterial({
    color: 0x7dd3fc,
    roughness: 0.08,
    metalness: 0.1,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    transmission: isSoftwareGl ? 0 : 0.72,
    transparent: true,
    opacity: isSoftwareGl ? 0.55 : 0.92,
    ior: 1.55,
    thickness: 0.5,
  });

  const playerThruster = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 2.2,
    roughness: 0.7,
    metalness: 0.1,
  });

  const playerShield = new THREE.MeshPhysicalMaterial({
    color: 0x10b981,
    emissive: 0x059669,
    emissiveIntensity: 0.6,
    roughness: 0.15,
    metalness: 0.1,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    wireframe: true,
  });

  const scoutBody = new THREE.MeshStandardMaterial({
    color: 0x10b981,
    map: voxelMap,
    bumpMap: voxelBump,
    bumpScale: 0.03,
    roughness: 0.42,
    metalness: 0.35,
  });

  const scoutAccent = new THREE.MeshStandardMaterial({
    color: 0xa7f3d0,
    emissive: 0x34d399,
    emissiveIntensity: 1.4,
    roughness: 0.15,
    metalness: 0.2,
  });

  const strikerBody = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    map: voxelMap,
    bumpMap: voxelBump,
    bumpScale: 0.03,
    roughness: 0.28,
    metalness: 0.7,
  });

  const strikerAccent = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfbbf24,
    emissiveIntensity: 1.6,
    roughness: 0.8,
    metalness: 0.1,
  });

  const tankArmor = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    map: voxelMap,
    bumpMap: voxelBump,
    bumpScale: 0.04,
    roughness: 0.62,
    metalness: 0.55,
  });

  const tankCore = new THREE.MeshStandardMaterial({
    color: 0xf87171,
    emissive: 0xef4444,
    emissiveIntensity: 1.8,
    roughness: 0.2,
    metalness: 0.2,
  });

  const bossHull = new THREE.MeshStandardMaterial({
    color: 0x581c87,
    map: voxelMap,
    bumpMap: voxelBump,
    bumpScale: 0.04,
    roughness: 0.25,
    metalness: 0.82,
  });

  const bossTrim = new THREE.MeshStandardMaterial({
    color: 0xe879f9,
    map: voxelMap,
    roughness: 0.55,
    metalness: 0.4,
  });

  const bossCore = new THREE.MeshStandardMaterial({
    color: 0xf472b6,
    emissive: 0xd946ef,
    emissiveIntensity: 2.2,
    roughness: 0.15,
    metalness: 0.15,
  });

  const bunkerVoxel = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    map: voxelMap,
    roughness: 0.45,
    metalness: 0.3,
    emissive: 0x083344,
    emissiveIntensity: 0.35,
  });

  const hitFlash = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffffff,
    emissiveIntensity: 2.5,
    roughness: 0.2,
    metalness: 0.1,
  });

  const playerBoltCore = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    toneMapped: false,
  });

  const playerBolt = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });

  const enemyBoltCore = new THREE.MeshBasicMaterial({
    color: 0xfef2f2,
    toneMapped: false,
  });

  const enemyBolt = new THREE.MeshBasicMaterial({
    color: 0xff3b30,
    transparent: true,
    opacity: 0.86,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });

  const arenaFloorMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: arenaMap,
    roughness: 0.72,
    metalness: 0.3,
  });

  const powerUpMaterials: Record<'triple' | 'rapid' | 'shield' | 'emp', THREE.MeshStandardMaterial> = {
    triple: new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x0891b2,
      emissiveIntensity: 1.5,
      roughness: 0.25,
      metalness: 0.5,
    }),
    rapid: new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 1.5,
      roughness: 0.25,
      metalness: 0.5,
    }),
    shield: new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x059669,
      emissiveIntensity: 1.5,
      roughness: 0.25,
      metalness: 0.5,
    }),
    emp: new THREE.MeshStandardMaterial({
      color: 0xc084fc,
      emissive: 0x9333ea,
      emissiveIntensity: 1.6,
      roughness: 0.25,
      metalness: 0.5,
    }),
  };

  const materials: THREE.Material[] = [
    playerHull,
    playerAccent,
    playerCanopy,
    playerThruster,
    playerShield,
    scoutBody,
    scoutAccent,
    strikerBody,
    strikerAccent,
    tankArmor,
    tankCore,
    bossHull,
    bossTrim,
    bossCore,
    bunkerVoxel,
    hitFlash,
    playerBolt,
    playerBoltCore,
    enemyBolt,
    enemyBoltCore,
    arenaFloorMat,
    ...Object.values(powerUpMaterials),
  ];

  return {
    textures,
    materials,
    playerHull,
    playerAccent,
    playerCanopy,
    playerThruster,
    playerShield,
    scoutBody,
    scoutAccent,
    strikerBody,
    strikerAccent,
    tankArmor,
    tankCore,
    bossHull,
    bossTrim,
    bossCore,
    bunkerVoxel,
    hitFlash,
    playerBolt,
    playerBoltCore,
    enemyBolt,
    enemyBoltCore,
    arenaFloorMat,
    powerUpMaterials,
    setPlayerColorScheme: (colorId: PlayerColorId) => {
      const preset = PLAYER_COLOR_PRESETS[colorId] || PLAYER_COLOR_PRESETS.cyan;
      playerHull.color.setHex(preset.hull);
      playerAccent.color.setHex(preset.accent);
      playerAccent.emissive.setHex(preset.accentEmissive);
      playerThruster.color.setHex(preset.thruster);
      playerThruster.emissive.setHex(preset.thruster);
      playerBolt.color.setHex(preset.bolt);
    },
    dispose: () => {
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
