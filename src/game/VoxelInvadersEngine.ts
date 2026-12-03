import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { soundEngine } from './audio';
import { createVoxelMaterialLibrary, VoxelMaterialLibrary } from './materials';
import {
  ActivePowerUps,
  CameraMode,
  EnemyKind,
  EnemyMovementPattern,
  GamePhase,
  HudSnapshot,
  PlayerColorId,
  PlayerShipType,
  PowerUpKind,
} from './types';
import {
  createEnemyBoltGroup,
  createEnemyMesh,
  createPlayerBoltGroup,
  createPlayerShip,
  createPowerUpMesh,
  createSharedVoxelGeometries,
  SharedVoxelGeometries,
} from './voxelModels';

// Pre-allocated scratch objects for zero-GC 60fps render loop
const _scratchMat4 = new THREE.Matrix4();
const _scratchPos = new THREE.Vector3();
const _scratchQuat = new THREE.Quaternion();
const _scratchScale = new THREE.Vector3();
const _scratchColor = new THREE.Color();

interface EnemyEntity {
  id: number;
  kind: EnemyKind;
  pattern: EnemyMovementPattern;
  mesh: THREE.Group;
  hp: number;
  maxHp: number;
  points: number;
  baseX: number;
  baseZ: number;
  colIndex: number;
  rowIndex: number;
  x: number;
  y: number;
  z: number;
  hitFlashTimer: number;
  fireCooldown: number;
  patternPhase: number;
  // Striker swoop dive state
  diving: boolean;
  divePhase: number;
  diveOriginX: number;
  diveOriginZ: number;
  // Saucer / Boss movement
  isBonusUfo: boolean;
  ufoDir: number;
  bossPhase: number;
}

interface ProjectileEntity {
  mesh: THREE.Group;
  fromPlayer: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  damage: number;
}

interface PowerUpEntity {
  kind: PowerUpKind;
  mesh: THREE.Group;
  x: number;
  z: number;
  vz: number;
}

interface BunkerBrick {
  mesh: THREE.Mesh;
  x: number;
  z: number;
  hp: number;
}

const ARENA_HALF_W = 9.0;
const PLAYER_Z_START = 8.4;
const PLAYER_Z_MIN = 1.4;
const PLAYER_Z_MAX = 9.5;
const STAR_COUNT = 260;
const LOCAL_HIGH_SCORE_KEY = 'voxel_invaders_local_best_v1';

export class VoxelInvadersEngine {
  private container: HTMLElement;
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private onGameOver: (stats: {
    score: number;
    wave: number;
    kills: number;
    maxCombo: number;
  }) => void;

  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private cameraMode: CameraMode = 'tactical';
  private baseCamY = 16.5;
  private baseCamZ = 17.5;
  private baseCamFov = 50;
  private camOffsetX = 0;
  private camOffsetY = 16.5;
  private camOffsetZ = 9.1;
  private lookOffsetX = 0;
  private lookOffsetY = 0;
  private lookOffsetZ = -10.2;
  private camRoll = 0;
  private currentFov = 50;
  private envRenderTarget: THREE.WebGLRenderTarget;
  private mats: VoxelMaterialLibrary;
  private geos: SharedVoxelGeometries;

  private shipType: PlayerShipType = 'interceptor';
  private colorId: PlayerColorId = 'cyan';
  private playerGroup: THREE.Group;
  private playerShieldMesh: THREE.Mesh;
  private playerThrusters: THREE.Mesh[];
  private empRingMesh: THREE.Mesh;
  private empRingTimer = 0;

  private starMesh: THREE.InstancedMesh;
  private starPositions: Float32Array;
  private starSpeeds: Float32Array;

  private arenaFloor: THREE.Mesh;

  // Game state
  private phase: GamePhase = 'title';
  private score = 0;
  private highScoreLocal = 0;
  private wave = 1;
  private lives = 3;
  private readonly maxLives = 4;
  private combo = 1;
  private maxCombo = 1;
  private comboTimer = 0;
  private kills = 0;
  private autoFire = true;
  private waveBanner: string | null = null;
  private waveBannerTimer = 0;

  private powerUpsState: ActivePowerUps = {
    tripleRemaining: 0,
    rapidRemaining: 0,
    shieldCharges: 0,
    empCharges: 1,
  };

  // Player 2D plane physics (X strafe + Z forward/backward)
  private playerX = 0;
  private playerZ = PLAYER_Z_START;
  private playerTilt = 0;
  private playerPitch = 0;
  private playerInvulnTimer = 0;
  private fireCooldown = 0;

  // Relative pointer drag anchor for smooth X+Z mobile/mouse steering
  private pointerDown = false;
  private dragStartClientX = 0;
  private dragStartClientY = 0;
  private dragStartPlayerX = 0;
  private dragStartPlayerZ = PLAYER_Z_START;
  private targetDragX: number | null = null;
  private targetDragZ: number | null = null;

  // Formation state
  private enemies: EnemyEntity[] = [];
  private nextEnemyId = 1;
  private formationOffsetX = 0;
  private formationOffsetZ = 0;
  private formationDir = 1;
  private bonusUfoTimer = 11;
  private waveTransitionTimer = 0;

  private projectiles: ProjectileEntity[] = [];
  private powerUpDrops: PowerUpEntity[] = [];
  private bunkerBricks: BunkerBrick[] = [];

  // Juice
  private hitstopTimer = 0;
  private shakeIntensity = 0;
  private elapsed = 0;
  private lastTimestamp = 0;
  private hudSyncAccum = 0;

  // Input state
  private keys: Record<string, boolean> = {};
  private touchMoveX = 0;
  private touchMoveZ = 0;
  private touchFiring = false;

  // Loop handles
  private frameId = 0;
  private disposed = false;

  constructor(
    container: HTMLElement,
    callbacks: {
      onHudUpdate: (snapshot: HudSnapshot) => void;
      onGameOver: (stats: {
        score: number;
        wave: number;
        kills: number;
        maxCombo: number;
      }) => void;
    },
    initialConfig?: {
      shipType?: PlayerShipType;
      colorId?: PlayerColorId;
      cameraMode?: CameraMode;
    }
  ) {
    this.container = container;
    this.onHudUpdate = callbacks.onHudUpdate;
    this.onGameOver = callbacks.onGameOver;
    if (initialConfig?.shipType) this.shipType = initialConfig.shipType;
    if (initialConfig?.colorId) this.colorId = initialConfig.colorId;
    if (initialConfig?.cameraMode) this.cameraMode = initialConfig.cameraMode;

    try {
      const saved = localStorage.getItem(LOCAL_HIGH_SCORE_KEY);
      if (saved) this.highScoreLocal = Math.max(0, parseInt(saved, 10) || 0);
    } catch {
      // ignore storage errors
    }

    // Detect software WebGL (SwiftShader/llvmpipe)
    this.isSoftwareGl = (() => {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight
    );
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    // Scene & Fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x050814);
    this.scene.fog = new THREE.FogExp2(0x050814, 0.014);

    // Camera (0.2 near plane avoids clipping ship wingtips in Cockpit POV)
    this.camera = new THREE.PerspectiveCamera(
      52,
      (container.clientWidth || window.innerWidth) /
        (container.clientHeight || window.innerHeight),
      0.2,
      140
    );
    this.updateCameraLayout();

    // Studio Environment Reflection (mandatory on every device)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    // Warm/Cool Lighting Rig
    const hemi = new THREE.HemisphereLight(0x38bdf8, 0x090d1e, 0.95);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4e0, 2.2);
    keyLight.position.set(8, 22, 12);
    keyLight.castShadow = !this.isSoftwareGl;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 55;
    keyLight.shadow.camera.left = -14;
    keyLight.shadow.camera.right = 14;
    keyLight.shadow.camera.top = 14;
    keyLight.shadow.camera.bottom = -14;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x06b6d4, 1.35);
    rimLight.position.set(-10, 9, -16);
    this.scene.add(rimLight);

    // Shared materials & geometries
    this.mats = createVoxelMaterialLibrary(this.renderer, this.isSoftwareGl);
    this.mats.setPlayerColorScheme(this.colorId);
    this.geos = createSharedVoxelGeometries();

    // Tactical Orbital Grid Deck
    const floorGeo = new THREE.PlaneGeometry(34, 48);
    floorGeo.rotateX(-Math.PI / 2);
    this.arenaFloor = new THREE.Mesh(floorGeo, this.mats.arenaFloorMat);
    this.arenaFloor.position.set(0, -0.35, -2);
    this.arenaFloor.receiveShadow = true;
    this.scene.add(this.arenaFloor);

    // Subtle glowing side lane boundary rails
    const railGeo = new THREE.BoxGeometry(0.14, 0.14, 28);
    const leftRail = new THREE.Mesh(railGeo, this.mats.playerAccent);
    leftRail.position.set(-ARENA_HALF_W - 0.85, -0.24, -1);
    const rightRail = new THREE.Mesh(railGeo, this.mats.playerAccent);
    rightRail.position.set(ARENA_HALF_W + 0.85, -0.24, -1);
    this.scene.add(leftRail, rightRail);

    // Instanced Parallax Starfield (strictly below arena deck so stars never cross the playplane)
    const starGeo = new THREE.BoxGeometry(0.08, 0.08, 0.18);
    const starMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.starMesh = new THREE.InstancedMesh(starGeo, starMat, STAR_COUNT);
    this.starMesh.frustumCulled = false;
    this.starPositions = new Float32Array(STAR_COUNT * 3);
    this.starSpeeds = new Float32Array(STAR_COUNT);
    const starPalette = [0x94a3b8, 0x38bdf8, 0xcbd5e1, 0x64748b];
    for (let i = 0; i < STAR_COUNT; i++) {
      this.starPositions[i * 3] = (Math.random() - 0.5) * 70;
      this.starPositions[i * 3 + 1] = -15 + Math.random() * 12;
      this.starPositions[i * 3 + 2] = -45 + Math.random() * 65;
      this.starSpeeds[i] = 3.5 + Math.random() * 9;
      _scratchColor.setHex(starPalette[i % starPalette.length]);
      this.starMesh.setColorAt(i, _scratchColor);
    }
    if (this.starMesh.instanceColor) {
      this.starMesh.instanceColor.needsUpdate = true;
    }
    this.updateStarMatrices(0);
    this.starMesh.computeBoundingSphere();
    this.scene.add(this.starMesh);

    // Player Ship
    const playerBuilt = createPlayerShip(this.shipType, this.mats, this.geos);
    this.playerGroup = playerBuilt.group;
    this.playerShieldMesh = playerBuilt.shieldMesh;
    this.playerThrusters = playerBuilt.thrusters;
    this.playerGroup.position.set(0, 0, PLAYER_Z_START);
    this.scene.add(this.playerGroup);

    // EMP Shockwave Ring
    const ringGeo = new THREE.TorusGeometry(1, 0.14, 8, 32);
    ringGeo.rotateX(Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xc084fc,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.empRingMesh = new THREE.Mesh(ringGeo, ringMat);
    this.empRingMesh.visible = false;
    this.scene.add(this.empRingMesh);

    // Spawn attractive idle showcase wave on title screen
    this.spawnTitleShowcase();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.updateCamera(0.016, true);
    this.emitHud();
    this.lastTimestamp = performance.now();
    this.tick(this.lastTimestamp);
  }

  public setShipConfig(shipType: PlayerShipType, colorId: PlayerColorId): void {
    const shipChanged = this.shipType !== shipType;
    this.shipType = shipType;
    this.colorId = colorId;
    this.mats.setPlayerColorScheme(colorId);

    if (shipChanged) {
      const pos = this.playerGroup.position.clone();
      const rotZ = this.playerGroup.rotation.z;
      const rotX = this.playerGroup.rotation.x;
      const shieldVisible = this.playerShieldMesh.visible;
      this.scene.remove(this.playerGroup);

      const rebuilt = createPlayerShip(shipType, this.mats, this.geos);
      this.playerGroup = rebuilt.group;
      this.playerShieldMesh = rebuilt.shieldMesh;
      this.playerThrusters = rebuilt.thrusters;
      this.playerShieldMesh.visible = shieldVisible;
      this.playerGroup.position.copy(pos);
      this.playerGroup.rotation.z = rotZ;
      this.playerGroup.rotation.x = rotX;
      this.scene.add(this.playerGroup);
    }
  }

  public setCameraMode(mode: CameraMode): void {
    if (this.cameraMode === mode) return;
    this.cameraMode = mode;
    this.playerShieldMesh.visible =
      this.powerUpsState.shieldCharges > 0 && this.cameraMode !== 'pov';
    this.emitHud();
  }

  public cycleCameraMode(): void {
    const order: CameraMode[] = ['tactical', 'third_person', 'pov'];
    const idx = order.indexOf(this.cameraMode);
    const next = order[(idx + 1) % order.length];
    this.setCameraMode(next);
  }

  private updateCameraLayout(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const aspect = Math.max(0.45, w / Math.max(1, h));
    this.camera.aspect = aspect;

    if (aspect < 0.85) {
      this.baseCamFov = THREE.MathUtils.clamp(68 - aspect * 14, 54, 66);
      this.baseCamY = 21.5;
      this.baseCamZ = 22.0;
    } else if (aspect < 1.2) {
      this.baseCamFov = 56;
      this.baseCamY = 18.5;
      this.baseCamZ = 19.0;
    } else {
      this.baseCamFov = 50;
      this.baseCamY = 16.5;
      this.baseCamZ = 17.5;
    }
    this.camera.updateProjectionMatrix();
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);

    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.updateCameraLayout();
  };

  private handleWindowBlur = (): void => {
    this.keys = {};
    this.touchMoveX = 0;
    this.touchMoveZ = 0;
    this.touchFiring = false;
    this.pointerDown = false;
    this.targetDragX = null;
    this.targetDragZ = null;
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const activeTag = document.activeElement?.tagName;
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;

    this.keys[e.code] = true;

    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'ArrowDown') {
      if (this.phase === 'playing') {
        e.preventDefault();
      }
    }

    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (this.phase === 'playing') {
        this.pauseGame();
      } else if (this.phase === 'paused') {
        this.resumeGame();
      }
    }

    if (e.code === 'KeyC' || e.code === 'KeyV') {
      this.cycleCameraMode();
    }

    if (
      (e.code === 'KeyE' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') &&
      this.phase === 'playing'
    ) {
      this.triggerEmp();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys[e.code] = false;
  };

  private handlePointerDown = (e: PointerEvent): void => {
    soundEngine.unlock();
    if (this.phase !== 'playing') return;
    this.pointerDown = true;
    this.dragStartClientX = e.clientX;
    this.dragStartClientY = e.clientY;
    this.dragStartPlayerX = this.playerX;
    this.dragStartPlayerZ = this.playerZ;
    this.targetDragX = this.playerX;
    this.targetDragZ = this.playerZ;
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.pointerDown || this.phase !== 'playing') return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const worldW = ARENA_HALF_W * 2.1;
    const worldD = (PLAYER_Z_MAX - PLAYER_Z_MIN) * 1.4;
    const dx = ((e.clientX - this.dragStartClientX) / rect.width) * worldW;
    const dz = ((e.clientY - this.dragStartClientY) / (rect.height * 0.65)) * worldD;

    this.targetDragX = THREE.MathUtils.clamp(
      this.dragStartPlayerX + dx,
      -ARENA_HALF_W,
      ARENA_HALF_W
    );
    this.targetDragZ = THREE.MathUtils.clamp(
      this.dragStartPlayerZ + dz,
      PLAYER_Z_MIN,
      PLAYER_Z_MAX
    );
  };

  private handlePointerUp = (): void => {
    this.pointerDown = false;
    this.targetDragX = null;
    this.targetDragZ = null;
  };

  // Public touch/UI control hooks
  public setTouchMove(dx: -1 | 0 | 1, dz: -1 | 0 | 1 = 0): void {
    soundEngine.unlock();
    this.touchMoveX = dx;
    this.touchMoveZ = dz;
  }

  public setTouchMoveAxis(axis: 'x' | 'z', val: -1 | 0 | 1): void {
    soundEngine.unlock();
    if (axis === 'x') this.touchMoveX = val;
    else this.touchMoveZ = val;
  }

  public setTouchFire(firing: boolean): void {
    soundEngine.unlock();
    this.touchFiring = firing;
  }

  public setAutoFire(enabled: boolean): void {
    this.autoFire = enabled;
    this.emitHud();
  }

  public toggleAutoFire(): void {
    this.autoFire = !this.autoFire;
    this.emitHud();
  }

  public startNewGame(): void {
    soundEngine.unlock();
    this.clearEntities();
    this.score = 0;
    this.wave = 1;
    this.lives = 3;
    this.combo = 1;
    this.maxCombo = 1;
    this.comboTimer = 0;
    this.kills = 0;
    this.playerX = 0;
    this.playerZ = PLAYER_Z_START;
    this.playerTilt = 0;
    this.playerPitch = 0;
    this.playerInvulnTimer = 1.2;
    this.fireCooldown = 0;
    this.bonusUfoTimer = 10;
    this.waveTransitionTimer = 0;
    this.powerUpsState = {
      tripleRemaining: 0,
      rapidRemaining: 0,
      shieldCharges: 0,
      empCharges: 1,
    };

    this.buildBunkers();
    this.spawnWave(1);
    this.phase = 'playing';
    this.playerGroup.position.set(0, 0, PLAYER_Z_START);
    this.playerGroup.rotation.set(0, 0, 0);
    this.playerGroup.visible = true;
    this.emitHud();
  }

  public pauseGame(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.emitHud();
    }
  }

  public resumeGame(): void {
    if (this.phase === 'paused') {
      soundEngine.unlock();
      this.phase = 'playing';
      this.lastTimestamp = performance.now();
      this.emitHud();
    }
  }

  public returnToTitle(): void {
    this.clearEntities();
    this.phase = 'title';
    this.playerX = 0;
    this.playerZ = PLAYER_Z_START;
    this.playerGroup.position.set(0, 0, PLAYER_Z_START);
    this.playerGroup.rotation.set(0, 0, 0);
    this.playerGroup.visible = true;
    this.spawnTitleShowcase();
    this.emitHud();
  }

  public triggerEmp(): void {
    if (this.phase !== 'playing') return;
    if (this.powerUpsState.empCharges <= 0) return;

    this.powerUpsState.empCharges -= 1;
    this.empRingTimer = 0.65;
    this.empRingMesh.visible = true;
    this.empRingMesh.position.set(this.playerX, 0.4, this.playerZ - 2);
    this.empRingMesh.scale.set(0.5, 0.5, 0.5);
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.55);
    this.hitstopTimer = 0.04;
    soundEngine.playEmpBlast();

    // Clear all enemy projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (!p.fromPlayer) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    // Damage all active enemies
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      this.damageEnemy(i, 2, true);
    }

    this.emitHud();
  }

  private clearEntities(): void {
    for (const e of this.enemies) this.scene.remove(e.mesh);
    this.enemies = [];
    for (const p of this.projectiles) this.scene.remove(p.mesh);
    this.projectiles = [];
    for (const d of this.powerUpDrops) this.scene.remove(d.mesh);
    this.powerUpDrops = [];
    for (const b of this.bunkerBricks) this.scene.remove(b.mesh);
    this.bunkerBricks = [];
  }

  private buildBunkers(): void {
    const bunkerXPositions = [-5.6, 0, 5.6];
    const brickSize = 0.48;
    const pattern = [
      [1, 1, 1, 1, 1],
      [1, 1, 1, 1, 1],
      [1, 0, 0, 0, 1],
    ];

    for (const bx of bunkerXPositions) {
      for (let row = 0; row < pattern.length; row++) {
        for (let col = 0; col < pattern[row].length; col++) {
          if (pattern[row][col] === 0) continue;
          const mesh = new THREE.Mesh(this.geos.unitCube, this.mats.bunkerVoxel);
          const x = bx + (col - 2) * brickSize;
          const z = 5.2 + row * brickSize;
          mesh.position.set(x, 0.28, z);
          mesh.scale.set(brickSize * 0.92, 0.46, brickSize * 0.92);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          this.scene.add(mesh);
          this.bunkerBricks.push({ mesh, x, z, hp: 2 });
        }
      }
    }
  }

  private spawnTitleShowcase(): void {
    this.clearEntities();
    const kinds: EnemyKind[] = ['tank', 'striker', 'scout'];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 7; c++) {
        const kind = kinds[r];
        const x = (c - 3) * 2.1;
        const z = -9.0 + r * 2.1;
        this.spawnEnemy(kind, x, z, 1, false, 'sine_wave', r, c);
      }
    }
  }

  private spawnWave(waveNum: number): void {
    this.formationOffsetX = 0;
    this.formationOffsetZ = 0;
    this.formationDir = 1;

    const isBossWave = waveNum % 4 === 0;
    if (isBossWave) {
      this.waveBanner = `WAVE ${waveNum} · MOTHERSHIP`;
      this.waveBannerTimer = 2.6;
      soundEngine.playBossWarning();

      this.spawnEnemy('boss', 0, -9.2, waveNum, false, 'figure_eight', 0, 0);
      const escortCols = 5;
      for (let c = 0; c < escortCols; c++) {
        const x = (c - (escortCols - 1) / 2) * 2.6;
        const kind: EnemyKind = c % 2 === 0 ? 'striker' : 'scout';
        const pat: EnemyMovementPattern =
          c % 2 === 0 ? 'figure_eight' : 'sine_wave';
        this.spawnEnemy(kind, x, -5.8, waveNum, false, pat, 1, c);
      }
      this.emitHud();
      return;
    }

    this.waveBanner = `WAVE ${waveNum}`;
    this.waveBannerTimer = 2.0;

    const rows = Math.min(5, 3 + Math.floor((waveNum - 1) / 2));
    const cols = Math.min(8, 6 + Math.floor(waveNum / 3));
    const spacingX = 2.05;
    const spacingZ = 1.85;

    for (let r = 0; r < rows; r++) {
      let kind: EnemyKind = 'scout';
      let pattern: EnemyMovementPattern = 'sine_wave';

      if (r === 0 && waveNum >= 2) {
        kind = 'tank';
        pattern = waveNum >= 3 ? 'tracker' : 'march';
      } else if (r === 0 || (r === 1 && waveNum >= 2)) {
        kind = 'striker';
        pattern = waveNum % 2 === 0 ? 'figure_eight' : 'sine_wave';
      } else {
        kind = 'scout';
        pattern = r % 2 === 0 ? 'sine_wave' : 'march';
      }

      for (let c = 0; c < cols; c++) {
        const x = (c - (cols - 1) / 2) * spacingX;
        const z = -10.2 + r * spacingZ;
        this.spawnEnemy(kind, x, z, waveNum, false, pattern, r, c);
      }
    }
    this.emitHud();
  }

  private spawnEnemy(
    kind: EnemyKind,
    x: number,
    z: number,
    waveNum: number,
    isBonusUfo: boolean,
    pattern: EnemyMovementPattern = 'march',
    rowIndex = 0,
    colIndex = 0
  ): void {
    const mesh = createEnemyMesh(kind, this.mats, this.geos);
    mesh.position.set(x, 0, z);
    this.scene.add(mesh);

    let hp = 1;
    let points = 100;
    if (kind === 'striker') {
      hp = waveNum >= 5 ? 2 : 1;
      points = 180;
    } else if (kind === 'tank') {
      hp = 3 + Math.floor(waveNum / 3);
      points = 320;
    } else if (kind === 'boss') {
      if (isBonusUfo) {
        hp = 2;
        points = 500;
        mesh.scale.setScalar(0.75);
      } else {
        hp = 18 + waveNum * 4;
        points = 1500;
      }
    }

    this.enemies.push({
      id: this.nextEnemyId++,
      kind,
      pattern,
      mesh,
      hp,
      maxHp: hp,
      points,
      baseX: x,
      baseZ: z,
      colIndex,
      rowIndex,
      x,
      y: 0,
      z,
      hitFlashTimer: 0,
      fireCooldown: 1.2 + Math.random() * 2.8,
      patternPhase: colIndex * 0.55 + rowIndex * 0.9,
      diving: false,
      divePhase: 0,
      diveOriginX: x,
      diveOriginZ: z,
      isBonusUfo,
      ufoDir: x < 0 ? 1 : -1,
      bossPhase: 0,
    });
  }

  private spawnPlayerBolt(offsetX: number, vx: number): void {
    const mesh = createPlayerBoltGroup(this.mats, this.geos);
    const x = this.playerX + offsetX;
    const z = this.playerZ - 1.15;
    mesh.position.set(x, 0.42, z);
    if (vx !== 0) {
      mesh.rotation.y = Math.atan2(-vx, 24);
    }
    this.scene.add(mesh);
    this.projectiles.push({
      mesh,
      fromPlayer: true,
      x,
      y: 0.42,
      z,
      vx,
      vz: this.powerUpsState.rapidRemaining > 0 ? -31 : -24,
      damage: 1,
    });
  }

  private spawnEnemyBolt(x: number, z: number, vx: number, vz: number): void {
    const mesh = createEnemyBoltGroup(this.mats, this.geos);
    mesh.position.set(x, 0.48, z);
    this.scene.add(mesh);
    this.projectiles.push({
      mesh,
      fromPlayer: false,
      x,
      y: 0.48,
      z,
      vx,
      vz,
      damage: 1,
    });
  }

  private spawnPowerUp(x: number, z: number, guaranteed = false): void {
    if (!guaranteed && Math.random() > 0.19) return;
    const roll = Math.random();
    let kind: PowerUpKind = 'triple';
    if (roll < 0.28) kind = 'triple';
    else if (roll < 0.56) kind = 'rapid';
    else if (roll < 0.82) kind = 'shield';
    else kind = 'emp';

    const mesh = createPowerUpMesh(kind, this.mats, this.geos);
    mesh.position.set(x, 0, z);
    this.scene.add(mesh);
    this.powerUpDrops.push({
      kind,
      mesh,
      x,
      z,
      vz: 4.5,
    });
  }

  private setEnemyFlash(enemy: EnemyEntity, flash: boolean): void {
    enemy.mesh.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const m = child as THREE.Mesh;
        if (flash) {
          m.material = this.mats.hitFlash;
        } else if (m.userData.baseMaterial) {
          m.material = m.userData.baseMaterial as THREE.Material;
        }
      }
    });
  }

  private damageEnemy(index: number, dmg: number, fromEmp = false): void {
    const enemy = this.enemies[index];
    if (!enemy) return;
    enemy.hp -= dmg;
    enemy.hitFlashTimer = 0.08;
    this.setEnemyFlash(enemy, true);

    if (enemy.hp <= 0) {
      const isHeavy = enemy.kind === 'tank' || enemy.kind === 'boss';
      if (!fromEmp) {
        soundEngine.playExplosion(isHeavy);
      }

      if (isHeavy) {
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.042);
        this.shakeIntensity = Math.max(
          this.shakeIntensity,
          enemy.kind === 'boss' ? 0.55 : 0.25
        );
      }

      this.kills += 1;
      this.combo = Math.min(8, this.combo + 1);
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      this.comboTimer = 3.2;

      const gained = enemy.points * this.combo;
      this.score += gained;
      if (this.score > this.highScoreLocal) {
        this.highScoreLocal = this.score;
        try {
          localStorage.setItem(LOCAL_HIGH_SCORE_KEY, String(this.highScoreLocal));
        } catch {
          // ignore
        }
      }

      if (enemy.kind === 'boss' && !enemy.isBonusUfo) {
        this.spawnPowerUp(enemy.x - 1.0, enemy.z, true);
        this.spawnPowerUp(enemy.x + 1.0, enemy.z, true);
      } else {
        this.spawnPowerUp(enemy.x, enemy.z, enemy.isBonusUfo);
      }

      this.scene.remove(enemy.mesh);
      this.enemies.splice(index, 1);
    } else if (!fromEmp) {
      soundEngine.playHit();
    }
  }

  private damagePlayer(): void {
    if (this.playerInvulnTimer > 0 || this.phase !== 'playing') return;

    if (this.powerUpsState.shieldCharges > 0) {
      this.powerUpsState.shieldCharges -= 1;
      this.playerInvulnTimer = 1.0;
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.28);
      soundEngine.playShieldDeflect();
      this.emitHud();
      return;
    }

    this.lives -= 1;
    this.combo = 1;
    this.comboTimer = 0;
    this.playerInvulnTimer = 1.8;
    this.hitstopTimer = 0.06;
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.5);
    soundEngine.playPlayerDamage();

    if (this.lives <= 0) {
      this.lives = 0;
      this.phase = 'gameover';
      this.playerGroup.visible = false;
      this.emitHud();
      this.onGameOver({
        score: this.score,
        wave: this.wave,
        kills: this.kills,
        maxCombo: this.maxCombo,
      });
      return;
    }

    this.emitHud();
  }

  private updateStarMatrices(dt: number): void {
    const speedFactor = this.phase === 'playing' ? 1.3 : 0.7;
    for (let i = 0; i < STAR_COUNT; i++) {
      let z = this.starPositions[i * 3 + 2] + this.starSpeeds[i] * speedFactor * dt;
      if (z > 20) {
        z = -45;
        this.starPositions[i * 3] = (Math.random() - 0.5) * 65;
      }
      this.starPositions[i * 3 + 2] = z;

      _scratchPos.set(
        this.starPositions[i * 3],
        this.starPositions[i * 3 + 1],
        z
      );
      _scratchQuat.identity();
      _scratchScale.set(1, 1, this.phase === 'playing' ? 1.15 : 1.0);
      _scratchMat4.compose(_scratchPos, _scratchQuat, _scratchScale);
      this.starMesh.setMatrixAt(i, _scratchMat4);
    }
    this.starMesh.instanceMatrix.needsUpdate = true;
  }

  private tick = (now: number): void => {
    if (this.disposed) return;
    const rawDt = (now - this.lastTimestamp) / 1000;
    this.lastTimestamp = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this.stepSimulation(dt);
    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick(performance.now()));
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private stepSimulation(dt: number): void {
    this.elapsed += dt;
    this.updateStarMatrices(dt);
    this.mats.arenaFloorMat.map!.offset.y -=
      dt * (this.phase === 'playing' ? 0.55 : 0.18);

    // Title screen atmospheric idle camera + formation wave
    if (this.phase === 'title') {
      this.playerGroup.position.x = Math.sin(this.elapsed * 0.9) * 2.8;
      this.playerGroup.position.z =
        PLAYER_Z_START + Math.cos(this.elapsed * 0.6) * 0.6;
      this.playerGroup.rotation.z = -Math.cos(this.elapsed * 0.9) * 0.18;
      this.playerGroup.rotation.x = Math.sin(this.elapsed * 0.6) * 0.06;
      this.playerGroup.position.y = Math.sin(this.elapsed * 2.5) * 0.12;
      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i];
        e.mesh.position.x =
          e.baseX + Math.sin(this.elapsed * 1.4 + e.patternPhase) * 1.45;
        e.mesh.position.z =
          e.baseZ + Math.cos(this.elapsed * 1.1 + e.rowIndex * 0.7) * 0.55;
        e.mesh.position.y = Math.sin(this.elapsed * 2.2 + i * 0.35) * 0.16;
      }
      this.updateCamera(dt);
      return;
    }

    if (this.phase === 'paused' || this.phase === 'gameover') {
      this.updateCamera(dt);
      return;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      return;
    }

    if (this.waveBannerTimer > 0) {
      this.waveBannerTimer -= dt;
      if (this.waveBannerTimer <= 0) {
        this.waveBanner = null;
      }
    }

    if (this.combo > 1) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 1;
      }
    }

    if (this.powerUpsState.tripleRemaining > 0) {
      this.powerUpsState.tripleRemaining = Math.max(
        0,
        this.powerUpsState.tripleRemaining - dt
      );
    }
    if (this.powerUpsState.rapidRemaining > 0) {
      this.powerUpsState.rapidRemaining = Math.max(
        0,
        this.powerUpsState.rapidRemaining - dt
      );
    }

    // EMP Ring expansion
    if (this.empRingTimer > 0) {
      this.empRingTimer -= dt;
      const progress = 1 - Math.max(0, this.empRingTimer / 0.65);
      const scale = 0.5 + progress * 19;
      this.empRingMesh.scale.set(scale, 1, scale);
      (this.empRingMesh.material as THREE.MeshBasicMaterial).opacity =
        (1 - progress) * 0.85;
      if (this.empRingTimer <= 0) {
        this.empRingMesh.visible = false;
      }
    }

    // 4-Way Player Movement (Left/Right + Forward/Backward)
    const moveSpeedX = 13.5;
    const moveSpeedZ = 10.5;
    let moveAxisX = this.touchMoveX;
    let moveAxisZ = this.touchMoveZ;

    if (this.keys['ArrowLeft'] || this.keys['KeyA']) moveAxisX -= 1;
    if (this.keys['ArrowRight'] || this.keys['KeyD']) moveAxisX += 1;
    if (this.keys['ArrowUp'] || this.keys['KeyW']) moveAxisZ -= 1;
    if (this.keys['ArrowDown'] || this.keys['KeyS']) moveAxisZ += 1;

    moveAxisX = THREE.MathUtils.clamp(moveAxisX, -1, 1);
    moveAxisZ = THREE.MathUtils.clamp(moveAxisZ, -1, 1);

    const prevX = this.playerX;
    const prevZ = this.playerZ;

    if (moveAxisX !== 0 || moveAxisZ !== 0) {
      const len = Math.hypot(moveAxisX, moveAxisZ);
      const normX = len > 1 ? moveAxisX / len : moveAxisX;
      const normZ = len > 1 ? moveAxisZ / len : moveAxisZ;
      this.playerX += normX * moveSpeedX * dt;
      this.playerZ += normZ * moveSpeedZ * dt;
    } else if (this.targetDragX !== null && this.targetDragZ !== null) {
      this.playerX = THREE.MathUtils.damp(this.playerX, this.targetDragX, 16, dt);
      this.playerZ = THREE.MathUtils.damp(this.playerZ, this.targetDragZ, 16, dt);
    }

    this.playerX = THREE.MathUtils.clamp(this.playerX, -ARENA_HALF_W, ARENA_HALF_W);
    this.playerZ = THREE.MathUtils.clamp(this.playerZ, PLAYER_Z_MIN, PLAYER_Z_MAX);

    const vxPlayer = (this.playerX - prevX) / dt;
    const vzPlayer = (this.playerZ - prevZ) / dt;
    const targetTilt = THREE.MathUtils.clamp(-vxPlayer * 0.03, -0.35, 0.35);
    const targetPitch = THREE.MathUtils.clamp(vzPlayer * 0.02, -0.2, 0.2);

    this.playerTilt = THREE.MathUtils.damp(this.playerTilt, targetTilt, 14, dt);
    this.playerPitch = THREE.MathUtils.damp(this.playerPitch, targetPitch, 14, dt);

    this.playerGroup.position.set(
      this.playerX,
      Math.sin(this.elapsed * 5) * 0.06,
      this.playerZ
    );
    this.playerGroup.rotation.z = this.playerTilt;
    this.playerGroup.rotation.x = this.playerPitch;

    // Thruster pulse & invulnerability blink
    const thrustBoost = vzPlayer < -1 ? 1.35 : 1.0;
    const thrusterScale = (0.85 + Math.sin(this.elapsed * 28) * 0.25) * thrustBoost;
    for (const t of this.playerThrusters) {
      t.scale.z = 0.28 * thrusterScale;
    }

    if (this.playerInvulnTimer > 0) {
      this.playerInvulnTimer -= dt;
      this.playerGroup.visible = Math.floor(this.playerInvulnTimer * 18) % 2 === 0;
    } else {
      this.playerGroup.visible = true;
    }

    this.playerShieldMesh.visible =
      this.powerUpsState.shieldCharges > 0 && this.cameraMode !== 'pov';
    if (this.playerShieldMesh.visible) {
      this.playerShieldMesh.rotation.y += dt * 1.4;
      this.playerShieldMesh.rotation.x += dt * 0.6;
    }

    // Player firing (Space / Click / Touch Fire / Auto-Fire)
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    const wantsFire =
      this.autoFire ||
      this.touchFiring ||
      this.pointerDown ||
      this.keys['Space'];

    const fireRate = this.powerUpsState.rapidRemaining > 0 ? 0.13 : 0.25;
    if (wantsFire && this.fireCooldown <= 0) {
      this.fireCooldown = fireRate;
      soundEngine.playLaser(this.powerUpsState.rapidRemaining > 0);
      if (this.powerUpsState.tripleRemaining > 0) {
        this.spawnPlayerBolt(0, 0);
        this.spawnPlayerBolt(-0.45, -3.2);
        this.spawnPlayerBolt(0.45, 3.2);
      } else {
        this.spawnPlayerBolt(0, 0);
      }
    }

    // Bonus UFO timer on regular waves
    if (this.wave % 4 !== 0) {
      this.bonusUfoTimer -= dt;
      if (this.bonusUfoTimer <= 0) {
        this.bonusUfoTimer = 16 + Math.random() * 8;
        const startLeft = Math.random() < 0.5;
        this.spawnEnemy('boss', startLeft ? -11.5 : 11.5, -11.8, this.wave, true);
      }
    }

    // Formation movement & step-down
    const formationEnemies = this.enemies.filter(
      (e) => !e.diving && e.kind !== 'boss' && e.pattern !== 'tracker'
    );
    const speedRamp =
      1 +
      (this.wave - 1) * 0.14 +
      Math.max(0, 24 - this.enemies.length) * 0.04;
    const formSpeed = 1.65 * speedRamp;

    if (formationEnemies.length > 0) {
      this.formationOffsetX += this.formationDir * formSpeed * dt;
      let hitEdge = false;
      for (const e of formationEnemies) {
        const testX = e.baseX + this.formationOffsetX;
        if (
          (this.formationDir > 0 && testX >= ARENA_HALF_W - 0.6) ||
          (this.formationDir < 0 && testX <= -ARENA_HALF_W + 0.6)
        ) {
          hitEdge = true;
          break;
        }
      }
      if (hitEdge) {
        this.formationDir *= -1;
        this.formationOffsetZ += 0.48;
      }
    }

    // Update every enemy with distinct movement patterns
    const enemyBoltSpeed = 8.2 + Math.min(7.5, this.wave * 0.65);
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.patternPhase += dt;

      if (e.hitFlashTimer > 0) {
        e.hitFlashTimer -= dt;
        if (e.hitFlashTimer <= 0) {
          this.setEnemyFlash(e, false);
        }
      }

      if (e.isBonusUfo) {
        e.x += e.ufoDir * 5.8 * dt;
        e.z = -11.8 + Math.sin(e.patternPhase * 3.5) * 0.65;
        e.mesh.position.set(e.x, 0.35 + Math.sin(this.elapsed * 4) * 0.15, e.z);
        e.mesh.rotation.y += dt * 2.2;
        if (Math.abs(e.x) > 13.5) {
          this.scene.remove(e.mesh);
          this.enemies.splice(i, 1);
          continue;
        }
      } else if (e.kind === 'boss') {
        e.bossPhase += dt;
        // Boss alternates sweeping figure-8 and player-tracking lock
        const trackCycle = Math.sin(e.bossPhase * 0.45);
        const figureX = Math.sin(e.bossPhase * 1.1) * 6.5;
        const targetX =
          trackCycle > 0.35
            ? THREE.MathUtils.lerp(figureX, this.playerX, 0.65)
            : figureX;
        e.x = THREE.MathUtils.damp(e.x, targetX, 3.2, dt);
        e.z = -7.8 + Math.sin(e.bossPhase * 2.2) * 1.7;
        e.mesh.position.set(e.x, Math.sin(this.elapsed * 2.5) * 0.22, e.z);
        e.mesh.rotation.y = Math.sin(e.bossPhase * 0.95) * 0.28;
      } else if (e.kind === 'striker' && e.diving) {
        e.divePhase += dt;
        e.z += (5.0 + this.wave * 0.28) * dt;
        e.x = THREE.MathUtils.clamp(
          e.diveOriginX + Math.sin(e.divePhase * 5.4) * 3.2,
          -ARENA_HALF_W,
          ARENA_HALF_W
        );
        e.mesh.position.set(e.x, Math.sin(e.divePhase * 8) * 0.2, e.z);
        e.mesh.rotation.z = -Math.cos(e.divePhase * 5.4) * 0.38;
        if (e.z > PLAYER_Z_MAX + 2.2) {
          e.diving = false;
          e.z = e.baseZ + this.formationOffsetZ;
          e.mesh.rotation.z = 0;
        }
      } else if (e.pattern === 'tracker') {
        // Tracking maneuver: smoothly steers toward player X while weaving in Z
        const trackX = THREE.MathUtils.clamp(
          this.playerX + Math.sin(e.patternPhase * 1.8) * 1.4,
          -ARENA_HALF_W + 0.5,
          ARENA_HALF_W - 0.5
        );
        e.x = THREE.MathUtils.damp(e.x, trackX, 1.4 + this.wave * 0.08, dt);
        e.z = THREE.MathUtils.clamp(
          e.baseZ + this.formationOffsetZ + Math.sin(e.patternPhase * 1.6) * 1.1,
          -12,
          PLAYER_Z_MAX
        );
        e.mesh.position.set(
          e.x,
          Math.sin(this.elapsed * 3 + e.id * 0.5) * 0.14,
          e.z
        );
        e.mesh.rotation.y = THREE.MathUtils.clamp(
          (this.playerX - e.x) * 0.08,
          -0.35,
          0.35
        );
      } else if (e.pattern === 'figure_eight') {
        // Lemniscate figure-8 weaving around formation anchor
        const figX = Math.sin(e.patternPhase * 2.1) * 1.85;
        const figZ = Math.sin(e.patternPhase * 4.2) * 0.85;
        e.x = THREE.MathUtils.clamp(
          e.baseX + this.formationOffsetX + figX,
          -ARENA_HALF_W,
          ARENA_HALF_W
        );
        e.z = e.baseZ + this.formationOffsetZ + figZ;
        e.mesh.position.set(
          e.x,
          Math.sin(this.elapsed * 3.5 + e.id * 0.4) * 0.16,
          e.z
        );
        e.mesh.rotation.z = -Math.cos(e.patternPhase * 2.1) * 0.22;

        if (
          e.kind === 'striker' &&
          Math.random() < (0.045 + this.wave * 0.008) * dt
        ) {
          e.diving = true;
          e.divePhase = 0;
          e.diveOriginX = e.x;
          e.diveOriginZ = e.z;
        }
      } else if (e.pattern === 'sine_wave') {
        // Flowing sine-wave ribbon path
        const waveShiftX = Math.sin(this.elapsed * 2.2 + e.rowIndex * 0.9 + e.colIndex * 0.45) * 0.9;
        const waveShiftZ = Math.cos(this.elapsed * 2.0 + e.colIndex * 0.65) * 0.75;
        e.x = THREE.MathUtils.clamp(
          e.baseX + this.formationOffsetX + waveShiftX,
          -ARENA_HALF_W,
          ARENA_HALF_W
        );
        e.z = e.baseZ + this.formationOffsetZ + waveShiftZ;
        e.mesh.position.set(
          e.x,
          Math.sin(this.elapsed * 3.2 + e.id * 0.5) * 0.14,
          e.z
        );
        if (
          e.kind === 'striker' &&
          Math.random() < (0.04 + this.wave * 0.008) * dt
        ) {
          e.diving = true;
          e.divePhase = 0;
          e.diveOriginX = e.x;
          e.diveOriginZ = e.z;
        }
      } else {
        // Classic march
        e.x = e.baseX + this.formationOffsetX;
        e.z = e.baseZ + this.formationOffsetZ;
        e.mesh.position.set(
          e.x,
          Math.sin(this.elapsed * 3.2 + e.id * 0.6) * 0.12,
          e.z
        );
      }

      // Enemy firing + windup telegraph
      e.fireCooldown -= dt;
      if (e.fireCooldown <= 0.42 && e.fireCooldown > 0) {
        const pulse = 1 + Math.sin(this.elapsed * 35) * 0.1;
        e.mesh.scale.setScalar(e.isBonusUfo ? 0.75 * pulse : pulse);
      } else {
        e.mesh.scale.setScalar(e.isBonusUfo ? 0.75 : 1);
      }

      if (e.fireCooldown <= 0) {
        if (e.kind === 'boss' && !e.isBonusUfo) {
          e.fireCooldown = Math.max(0.9, 1.8 - this.wave * 0.05);
          this.spawnEnemyBolt(e.x, e.z + 1.1, 0, enemyBoltSpeed);
          this.spawnEnemyBolt(e.x - 1.4, e.z + 1.0, -2.5, enemyBoltSpeed * 0.95);
          this.spawnEnemyBolt(e.x + 1.4, e.z + 1.0, 2.5, enemyBoltSpeed * 0.95);
        } else if (e.kind === 'tank') {
          e.fireCooldown = Math.max(1.8, 3.6 - this.wave * 0.12) + Math.random();
          const dx = this.playerX - e.x;
          const dz = Math.max(2, this.playerZ - e.z);
          const aimVx = THREE.MathUtils.clamp(
            (dx / dz) * enemyBoltSpeed * 0.55,
            -4.0,
            4.0
          );
          this.spawnEnemyBolt(e.x, e.z + 0.8, aimVx, enemyBoltSpeed * 1.12);
        } else if (e.kind === 'striker') {
          e.fireCooldown =
            Math.max(1.6, 3.8 - this.wave * 0.14) + Math.random() * 1.5;
          this.spawnEnemyBolt(e.x - 0.35, e.z + 0.7, -1.3, enemyBoltSpeed);
          this.spawnEnemyBolt(e.x + 0.35, e.z + 0.7, 1.3, enemyBoltSpeed);
        } else if (!e.isBonusUfo) {
          e.fireCooldown =
            Math.max(2.2, 5.2 - this.wave * 0.18) + Math.random() * 2.5;
          this.spawnEnemyBolt(e.x, e.z + 0.6, 0, enemyBoltSpeed * 0.9);
        } else {
          e.fireCooldown = 99;
        }
      }

      // Check collision with player
      if (
        Math.abs(e.x - this.playerX) < 1.15 &&
        Math.abs(e.z - this.playerZ) < 1.1
      ) {
        this.damagePlayer();
        if (!e.isBonusUfo && e.kind !== 'boss') {
          this.damageEnemy(i, 99, true);
        }
        continue;
      }

      if (e.z >= PLAYER_Z_MAX + 0.8 && !e.diving && !e.isBonusUfo) {
        this.lives = 0;
        this.damagePlayer();
        break;
      }
    }

    // Update projectiles & collisions
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.mesh.position.set(p.x, p.y, p.z);
      if (!p.fromPlayer) {
        p.mesh.rotation.y += dt * 7;
        p.mesh.rotation.x += dt * 5;
      }

      if (p.z < -16 || p.z > 13 || Math.abs(p.x) > 13) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }

      // Bunker brick collision
      let hitBunker = false;
      for (let bIdx = this.bunkerBricks.length - 1; bIdx >= 0; bIdx--) {
        const b = this.bunkerBricks[bIdx];
        if (Math.abs(p.x - b.x) < 0.38 && Math.abs(p.z - b.z) < 0.45) {
          b.hp -= 1;
          if (b.hp <= 0) {
            this.scene.remove(b.mesh);
            this.bunkerBricks.splice(bIdx, 1);
          }
          hitBunker = true;
          break;
        }
      }
      if (hitBunker) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }

      if (p.fromPlayer) {
        let hit = false;
        for (let eIdx = this.enemies.length - 1; eIdx >= 0; eIdx--) {
          const e = this.enemies[eIdx];
          const hitRadiusX =
            e.kind === 'boss' && !e.isBonusUfo
              ? 2.15
              : e.kind === 'tank'
                ? 1.15
                : 0.85;
          const hitRadiusZ =
            e.kind === 'boss' && !e.isBonusUfo ? 1.3 : 0.85;
          if (
            Math.abs(p.x - e.x) < hitRadiusX &&
            Math.abs(p.z - e.z) < hitRadiusZ
          ) {
            this.damageEnemy(eIdx, p.damage);
            hit = true;
            break;
          }
        }
        if (hit) {
          this.scene.remove(p.mesh);
          this.projectiles.splice(i, 1);
        }
      } else {
        if (
          Math.abs(p.x - this.playerX) < 0.88 &&
          Math.abs(p.z - this.playerZ) < 0.85
        ) {
          this.scene.remove(p.mesh);
          this.projectiles.splice(i, 1);
          this.damagePlayer();
        }
      }
    }

    // Power-up drops
    for (let i = this.powerUpDrops.length - 1; i >= 0; i--) {
      const d = this.powerUpDrops[i];
      d.z += d.vz * dt;
      d.mesh.position.set(d.x, Math.sin(this.elapsed * 5 + i) * 0.15, d.z);
      d.mesh.rotation.y += dt * 3.0;

      if (
        Math.abs(d.x - this.playerX) < 1.15 &&
        Math.abs(d.z - this.playerZ) < 1.1
      ) {
        this.applyPowerUp(d.kind);
        this.scene.remove(d.mesh);
        this.powerUpDrops.splice(i, 1);
        continue;
      }

      if (d.z > PLAYER_Z_MAX + 3.5) {
        this.scene.remove(d.mesh);
        this.powerUpDrops.splice(i, 1);
      }
    }

    // Wave completion check
    const remainingCombat = this.enemies.filter((e) => !e.isBonusUfo);
    if (remainingCombat.length === 0) {
      if (this.waveTransitionTimer <= 0) {
        this.waveTransitionTimer = 1.4;
        soundEngine.playWaveClear();
        this.waveBanner = `SECTOR ${this.wave} CLEARED`;
        this.waveBannerTimer = 1.4;
      } else {
        this.waveTransitionTimer -= dt;
        if (this.waveTransitionTimer <= 0) {
          this.wave += 1;
          if (this.wave % 3 === 0 && this.lives < this.maxLives) {
            this.lives += 1;
          }
          this.spawnWave(this.wave);
        }
      }
    }

    this.updateCamera(dt);

    // Throttled HUD sync
    this.hudSyncAccum += dt;
    if (this.hudSyncAccum >= 0.07) {
      this.hudSyncAccum = 0;
      this.emitHud();
    }
  }

  private updateCamera(dt: number, immediate = false): void {
    const shipX = this.playerGroup.position.x;
    const shipY = this.playerGroup.position.y;
    const shipZ = this.playerGroup.position.z;
    const aspect = Math.max(0.45, this.camera.aspect);

    let desiredCamOffsetX = 0;
    let desiredCamOffsetY = this.baseCamY - shipY;
    let desiredCamOffsetZ = 0;
    let desiredLookOffsetX = 0;
    let desiredLookOffsetY = 0;
    let desiredLookOffsetZ = -10;
    let desiredRoll = 0;
    let desiredFov = this.baseCamFov;

    if (this.cameraMode === 'pov') {
      desiredFov = aspect < 0.85 ? 78 : aspect < 1.2 ? 73 : 68;
      desiredCamOffsetX = 0;
      desiredCamOffsetY = 1.02;
      desiredCamOffsetZ = -0.18;
      desiredLookOffsetX = 0;
      desiredLookOffsetY = 0.45 - this.playerGroup.rotation.x * 1.4 - shipY;
      desiredLookOffsetZ = -16.0;
      desiredRoll = -this.playerGroup.rotation.z * 0.45;
    } else if (this.cameraMode === 'third_person') {
      desiredFov = aspect < 0.85 ? 74 : aspect < 1.2 ? 68 : 62;
      desiredCamOffsetX = -shipX * 0.08;
      desiredCamOffsetY = aspect < 0.85 ? 3.2 : aspect < 1.2 ? 2.85 : 2.55;
      desiredCamOffsetZ = aspect < 0.85 ? 5.6 : aspect < 1.2 ? 5.0 : 4.4;
      desiredLookOffsetX = -shipX * 0.02;
      desiredLookOffsetY = 0.55 - shipY;
      desiredLookOffsetZ = -12.0;
      desiredRoll = -this.playerGroup.rotation.z * 0.25;
    } else {
      desiredFov = this.baseCamFov;
      desiredCamOffsetX = -shipX * 0.78;
      desiredCamOffsetY = this.baseCamY - shipY;
      desiredCamOffsetZ =
        this.baseCamZ + (shipZ - PLAYER_Z_START) * 0.25 - shipZ;
      desiredLookOffsetX = -shipX * 0.89;
      desiredLookOffsetY = -shipY;
      desiredLookOffsetZ = -1.8 - shipZ;
      desiredRoll = 0;
    }

    if (immediate) {
      this.camOffsetX = desiredCamOffsetX;
      this.camOffsetY = desiredCamOffsetY;
      this.camOffsetZ = desiredCamOffsetZ;
      this.lookOffsetX = desiredLookOffsetX;
      this.lookOffsetY = desiredLookOffsetY;
      this.lookOffsetZ = desiredLookOffsetZ;
      this.camRoll = desiredRoll;
      this.currentFov = desiredFov;
      this.camera.fov = desiredFov;
      this.camera.updateProjectionMatrix();
    } else {
      const speed = 9.0;
      this.camOffsetX = THREE.MathUtils.damp(this.camOffsetX, desiredCamOffsetX, speed, dt);
      this.camOffsetY = THREE.MathUtils.damp(this.camOffsetY, desiredCamOffsetY, speed, dt);
      this.camOffsetZ = THREE.MathUtils.damp(this.camOffsetZ, desiredCamOffsetZ, speed, dt);
      this.lookOffsetX = THREE.MathUtils.damp(this.lookOffsetX, desiredLookOffsetX, speed, dt);
      this.lookOffsetY = THREE.MathUtils.damp(this.lookOffsetY, desiredLookOffsetY, speed, dt);
      this.lookOffsetZ = THREE.MathUtils.damp(this.lookOffsetZ, desiredLookOffsetZ, speed, dt);
      this.camRoll = THREE.MathUtils.damp(this.camRoll, desiredRoll, 10, dt);

      if (Math.abs(this.currentFov - desiredFov) > 0.02) {
        this.currentFov = THREE.MathUtils.damp(this.currentFov, desiredFov, 8, dt);
        this.camera.fov = this.currentFov;
        this.camera.updateProjectionMatrix();
      }
    }

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeIntensity > 0.005) {
      const shakeScale = this.cameraMode === 'pov' ? 0.45 : 1.0;
      shakeX = (Math.random() - 0.5) * this.shakeIntensity * shakeScale;
      shakeY = (Math.random() - 0.5) * this.shakeIntensity * shakeScale;
      this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, 12, dt);
    } else {
      this.shakeIntensity = 0;
    }

    this.camera.position.set(
      shipX + this.camOffsetX + shakeX,
      shipY + this.camOffsetY + shakeY,
      shipZ + this.camOffsetZ
    );
    this.camera.lookAt(
      shipX + this.lookOffsetX,
      shipY + this.lookOffsetY,
      shipZ + this.lookOffsetZ
    );
    if (Math.abs(this.camRoll) > 0.0005) {
      this.camera.rotateZ(this.camRoll);
    }
  }

  private applyPowerUp(kind: PowerUpKind): void {
    soundEngine.playPowerUp();
    this.score += 150 * this.combo;

    if (kind === 'triple') {
      this.powerUpsState.tripleRemaining = 10.5;
    } else if (kind === 'rapid') {
      this.powerUpsState.rapidRemaining = 9.5;
    } else if (kind === 'shield') {
      this.powerUpsState.shieldCharges = Math.min(
        2,
        this.powerUpsState.shieldCharges + 1
      );
    } else if (kind === 'emp') {
      if (this.powerUpsState.empCharges >= 2) {
        this.triggerEmp();
      } else {
        this.powerUpsState.empCharges += 1;
      }
    }
    this.emitHud();
  }

  private emitHud(): void {
    const boss = this.enemies.find((e) => e.kind === 'boss' && !e.isBonusUfo);
    this.onHudUpdate({
      phase: this.phase,
      score: this.score,
      highScoreLocal: this.highScoreLocal,
      wave: this.wave,
      lives: this.lives,
      maxLives: this.maxLives,
      combo: this.combo,
      maxCombo: this.maxCombo,
      kills: this.kills,
      powerUps: { ...this.powerUpsState },
      bossActive: Boolean(boss),
      bossHpRatio: boss ? Math.max(0, boss.hp / boss.maxHp) : 0,
      bossName: boss
        ? `DREADNOUGHT MK-${Math.max(1, Math.floor(this.wave / 4))}`
        : '',
      waveBanner: this.waveBanner,
      autoFire: this.autoFire,
      cameraMode: this.cameraMode,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);

    this.clearEntities();
    this.arenaFloor.geometry.dispose();
    this.starMesh.geometry.dispose();
    (this.starMesh.material as THREE.Material).dispose();
    this.empRingMesh.geometry.dispose();
    (this.empRingMesh.material as THREE.Material).dispose();
    this.mats.dispose();
    this.geos.dispose();
    this.envRenderTarget.dispose();
    this.renderer.dispose();

    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
