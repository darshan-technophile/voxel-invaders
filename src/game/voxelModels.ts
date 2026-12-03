import * as THREE from 'three';
import { VoxelMaterialLibrary } from './materials';
import { EnemyKind, PlayerShipType, PowerUpKind } from './types';

function addVoxelPart(
  group: THREE.Group,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  sx = 1,
  sy = 1,
  sz = 1,
  castShadow = true
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.scale.set(sx, sy, sz);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  mesh.userData.baseMaterial = mat;
  group.add(mesh);
  return mesh;
}

export interface SharedVoxelGeometries {
  unitCube: THREE.BoxGeometry;
  bevelHex: THREE.CylinderGeometry;
  playerBoltCoreGeo: THREE.BoxGeometry;
  playerBoltHaloGeo: THREE.BoxGeometry;
  enemyBoltCoreGeo: THREE.OctahedronGeometry;
  enemyBoltHaloGeo: THREE.OctahedronGeometry;
  dispose: () => void;
}

export function createSharedVoxelGeometries(): SharedVoxelGeometries {
  const unitCube = new THREE.BoxGeometry(1, 1, 1);
  const bevelHex = new THREE.CylinderGeometry(0.5, 0.5, 1, 6);
  const playerBoltCoreGeo = new THREE.BoxGeometry(0.11, 0.11, 1.35);
  const playerBoltHaloGeo = new THREE.BoxGeometry(0.28, 0.28, 1.55);
  const enemyBoltCoreGeo = new THREE.OctahedronGeometry(0.18, 0);
  const enemyBoltHaloGeo = new THREE.OctahedronGeometry(0.36, 0);
  return {
    unitCube,
    bevelHex,
    playerBoltCoreGeo,
    playerBoltHaloGeo,
    enemyBoltCoreGeo,
    enemyBoltHaloGeo,
    dispose: () => {
      unitCube.dispose();
      bevelHex.dispose();
      playerBoltCoreGeo.dispose();
      playerBoltHaloGeo.dispose();
      enemyBoltCoreGeo.dispose();
      enemyBoltHaloGeo.dispose();
    },
  };
}

export function createPlayerBoltGroup(
  mats: VoxelMaterialLibrary,
  geos: SharedVoxelGeometries
): THREE.Group {
  const group = new THREE.Group();
  const core = new THREE.Mesh(geos.playerBoltCoreGeo, mats.playerBoltCore);
  const halo = new THREE.Mesh(geos.playerBoltHaloGeo, mats.playerBolt);
  halo.renderOrder = 5;
  group.add(core, halo);
  return group;
}

export function createEnemyBoltGroup(
  mats: VoxelMaterialLibrary,
  geos: SharedVoxelGeometries
): THREE.Group {
  const group = new THREE.Group();
  const core = new THREE.Mesh(geos.enemyBoltCoreGeo, mats.enemyBoltCore);
  const halo = new THREE.Mesh(geos.enemyBoltHaloGeo, mats.enemyBolt);
  halo.renderOrder = 5;
  group.add(core, halo);
  return group;
}

export const PLAYER_SHIP_META: Record<
  PlayerShipType,
  { name: string; subtitle: string }
> = {
  interceptor: { name: 'Valkyrie', subtitle: 'Balanced Delta' },
  mantis: { name: 'Mantis', subtitle: 'Forward Scythe' },
  dreadnought: { name: 'Aegis', subtitle: 'Twin-Hull Heavy' },
};

/**
 * Composite 9-11 part voxel player ships across 3 distinct silhouettes.
 */
export function createPlayerShip(
  shipType: PlayerShipType,
  mats: VoxelMaterialLibrary,
  geos: SharedVoxelGeometries
): { group: THREE.Group; shieldMesh: THREE.Mesh; thrusters: THREE.Mesh[] } {
  const group = new THREE.Group();
  const c = geos.unitCube;
  const thrusters: THREE.Mesh[] = [];

  if (shipType === 'mantis') {
    // 10-part Forward-Swept Mantis Scythe
    addVoxelPart(group, c, mats.playerHull, 0, 0.34, 0.1, 0.56, 0.36, 1.65);
    addVoxelPart(group, c, mats.playerCanopy, 0, 0.58, -0.18, 0.38, 0.24, 0.85, false);
    // Twin forward-swept scythe wing blades
    addVoxelPart(group, c, mats.playerHull, -0.78, 0.3, -0.15, 0.92, 0.16, 0.52);
    addVoxelPart(group, c, mats.playerHull, 0.78, 0.3, -0.15, 0.92, 0.16, 0.52);
    addVoxelPart(group, c, mats.playerAccent, -1.16, 0.32, -0.68, 0.26, 0.22, 1.12);
    addVoxelPart(group, c, mats.playerAccent, 1.16, 0.32, -0.68, 0.26, 0.22, 1.12);
    // Rear outrigger fins & dorsal spine
    addVoxelPart(group, c, mats.playerAccent, 0, 0.58, 0.62, 0.16, 0.38, 0.58);
    addVoxelPart(group, c, mats.playerHull, -0.58, 0.28, 0.62, 0.42, 0.16, 0.48);
    addVoxelPart(group, c, mats.playerHull, 0.58, 0.28, 0.62, 0.42, 0.16, 0.48);
    // Twin rear thrusters
    thrusters.push(
      addVoxelPart(group, c, mats.playerThruster, -0.28, 0.32, 0.98, 0.22, 0.22, 0.3, false),
      addVoxelPart(group, c, mats.playerThruster, 0.28, 0.32, 0.98, 0.22, 0.22, 0.3, false)
    );
  } else if (shipType === 'dreadnought') {
    // 11-part Heavy Twin-Hull Aegis Corvette
    addVoxelPart(group, c, mats.playerHull, 0, 0.42, 0.18, 1.1, 0.52, 1.18);
    addVoxelPart(group, c, mats.playerCanopy, 0, 0.76, 0.05, 0.56, 0.26, 0.62, false);
    // Twin heavy armored forward sponsons
    addVoxelPart(group, c, mats.playerHull, -0.78, 0.36, -0.28, 0.48, 0.44, 1.55);
    addVoxelPart(group, c, mats.playerHull, 0.78, 0.36, -0.28, 0.48, 0.44, 1.55);
    // Forward ramming nose caps & turret barrels
    addVoxelPart(group, c, mats.playerAccent, -0.78, 0.38, -1.16, 0.36, 0.28, 0.32);
    addVoxelPart(group, c, mats.playerAccent, 0.78, 0.38, -1.16, 0.36, 0.28, 0.32);
    addVoxelPart(group, c, mats.playerAccent, 0, 0.36, -0.62, 0.46, 0.26, 0.52);
    // Quad thruster array
    thrusters.push(
      addVoxelPart(group, c, mats.playerThruster, -0.78, 0.34, 0.66, 0.28, 0.26, 0.32, false),
      addVoxelPart(group, c, mats.playerThruster, 0.78, 0.34, 0.66, 0.28, 0.26, 0.32, false),
      addVoxelPart(group, c, mats.playerThruster, -0.26, 0.36, 0.88, 0.22, 0.22, 0.28, false),
      addVoxelPart(group, c, mats.playerThruster, 0.26, 0.36, 0.88, 0.22, 0.22, 0.28, false)
    );
  } else {
    // 9-part Classic Valkyrie Delta Interceptor
    addVoxelPart(group, c, mats.playerHull, 0, 0.35, 0.05, 0.72, 0.45, 1.55);
    addVoxelPart(group, c, mats.playerAccent, 0, 0.32, -0.92, 0.38, 0.28, 0.55);
    addVoxelPart(group, c, mats.playerCanopy, 0, 0.66, -0.15, 0.44, 0.28, 0.72, false);
    addVoxelPart(group, c, mats.playerHull, -0.78, 0.28, 0.28, 0.88, 0.18, 0.85);
    addVoxelPart(group, c, mats.playerHull, 0.78, 0.28, 0.28, 0.88, 0.18, 0.85);
    addVoxelPart(group, c, mats.playerAccent, -1.16, 0.34, -0.12, 0.2, 0.22, 0.92);
    addVoxelPart(group, c, mats.playerAccent, 1.16, 0.34, -0.12, 0.2, 0.22, 0.92);
    addVoxelPart(group, c, mats.playerAccent, 0, 0.68, 0.56, 0.16, 0.42, 0.52);
    thrusters.push(
      addVoxelPart(group, c, mats.playerThruster, -0.34, 0.32, 0.92, 0.24, 0.24, 0.28, false),
      addVoxelPart(group, c, mats.playerThruster, 0.34, 0.32, 0.92, 0.24, 0.24, 0.28, false)
    );
  }

  // Holographic Aegis Shield Dome (hidden unless shieldCharges > 0)
  const shieldMesh = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.55, 1),
    mats.playerShield
  );
  shieldMesh.position.set(0, 0.4, 0);
  shieldMesh.renderOrder = 10;
  shieldMesh.visible = false;
  group.add(shieldMesh);

  return { group, shieldMesh, thrusters };
}

/**
 * Composite 7-10 part enemy voxel ships per archetype.
 */
export function createEnemyMesh(
  kind: EnemyKind,
  mats: VoxelMaterialLibrary,
  geos: SharedVoxelGeometries
): THREE.Group {
  const group = new THREE.Group();
  const c = geos.unitCube;

  if (kind === 'scout') {
    // 7-part Voxel Crab Drone
    addVoxelPart(group, c, mats.scoutBody, 0, 0.45, 0, 0.95, 0.48, 0.68);
    addVoxelPart(group, c, mats.scoutBody, 0, 0.76, 0.06, 0.56, 0.26, 0.44);
    addVoxelPart(group, c, mats.scoutAccent, -0.22, 0.5, 0.38, 0.18, 0.18, 0.12, false);
    addVoxelPart(group, c, mats.scoutAccent, 0.22, 0.5, 0.38, 0.18, 0.18, 0.12, false);
    addVoxelPart(group, c, mats.scoutBody, -0.64, 0.35, 0.18, 0.26, 0.32, 0.56);
    addVoxelPart(group, c, mats.scoutBody, 0.64, 0.35, 0.18, 0.26, 0.32, 0.56);
    addVoxelPart(group, c, mats.scoutAccent, 0, 0.22, -0.35, 0.38, 0.18, 0.22, false);
  } else if (kind === 'striker') {
    // 7-part Swept Dart Striker
    addVoxelPart(group, c, mats.strikerBody, 0, 0.42, 0.12, 0.52, 0.34, 1.15);
    addVoxelPart(group, c, mats.strikerAccent, 0, 0.4, 0.78, 0.26, 0.22, 0.36);
    addVoxelPart(group, c, mats.strikerBody, -0.68, 0.36, -0.08, 0.78, 0.16, 0.64);
    addVoxelPart(group, c, mats.strikerBody, 0.68, 0.36, -0.08, 0.78, 0.16, 0.64);
    addVoxelPart(group, c, mats.strikerAccent, -0.96, 0.44, 0.18, 0.18, 0.34, 0.38);
    addVoxelPart(group, c, mats.strikerAccent, 0.96, 0.44, 0.18, 0.18, 0.34, 0.38);
    addVoxelPart(group, c, mats.strikerAccent, 0, 0.62, -0.18, 0.28, 0.2, 0.45);
  } else if (kind === 'tank') {
    // 9-part Armored Heavy Dreadnought
    addVoxelPart(group, c, mats.tankArmor, 0, 0.52, 0, 1.25, 0.68, 1.05);
    addVoxelPart(group, c, mats.tankArmor, -0.82, 0.6, 0, 0.44, 0.58, 0.88);
    addVoxelPart(group, c, mats.tankArmor, 0.82, 0.6, 0, 0.44, 0.58, 0.88);
    addVoxelPart(group, c, mats.tankCore, 0, 0.55, 0.54, 0.52, 0.36, 0.18, false);
    addVoxelPart(group, c, mats.tankArmor, 0, 0.96, -0.1, 0.76, 0.28, 0.66);
    addVoxelPart(group, c, mats.tankCore, -0.58, 0.3, 0.64, 0.22, 0.22, 0.46);
    addVoxelPart(group, c, mats.tankCore, 0.58, 0.3, 0.64, 0.22, 0.22, 0.46);
    addVoxelPart(group, c, mats.tankArmor, -0.44, 0.46, -0.62, 0.3, 0.3, 0.28);
    addVoxelPart(group, c, mats.tankArmor, 0.44, 0.46, -0.62, 0.3, 0.3, 0.28);
  } else {
    // 10-part Orbital Mothership / Saucer Boss
    addVoxelPart(group, geos.bevelHex, mats.bossHull, 0, 0.6, 0, 3.2, 0.55, 2.2);
    addVoxelPart(group, c, mats.bossTrim, 0, 1.05, 0, 1.85, 0.46, 1.3);
    addVoxelPart(group, c, mats.bossCore, 0, 0.42, 0.92, 0.95, 0.34, 0.34, false);
    addVoxelPart(group, c, mats.bossHull, -1.75, 0.52, 0.25, 0.65, 0.42, 1.35);
    addVoxelPart(group, c, mats.bossHull, 1.75, 0.52, 0.25, 0.65, 0.42, 1.35);
    addVoxelPart(group, c, mats.bossCore, -1.75, 0.46, 1.05, 0.28, 0.28, 0.42, false);
    addVoxelPart(group, c, mats.bossCore, 1.75, 0.46, 1.05, 0.28, 0.28, 0.42, false);
    addVoxelPart(group, c, mats.bossTrim, -0.9, 1.25, -0.2, 0.32, 0.4, 0.32);
    addVoxelPart(group, c, mats.bossTrim, 0.9, 1.25, -0.2, 0.32, 0.4, 0.32);
    addVoxelPart(group, c, mats.bossCore, 0, 1.42, 0, 0.55, 0.26, 0.55, false);
  }

  return group;
}

/**
 * 4-part rotating voxel power-up capsule.
 */
export function createPowerUpMesh(
  kind: PowerUpKind,
  mats: VoxelMaterialLibrary,
  geos: SharedVoxelGeometries
): THREE.Group {
  const group = new THREE.Group();
  const mat = mats.powerUpMaterials[kind];
  const c = geos.unitCube;

  addVoxelPart(group, c, mat, 0, 0.5, 0, 0.55, 0.55, 0.55, false);
  addVoxelPart(group, c, mats.playerHull, -0.34, 0.5, 0, 0.14, 0.72, 0.26, false);
  addVoxelPart(group, c, mats.playerHull, 0.34, 0.5, 0, 0.14, 0.72, 0.26, false);
  addVoxelPart(group, c, mat, 0, 0.92, 0, 0.28, 0.16, 0.28, false);

  return group;
}
