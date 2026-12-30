import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Chess, Move, Square } from 'chess.js';
import { LastMove } from '../../chess/models/chess.models';
import { WarChessAudio } from './war-chess-audio';
import { buildCitadelPbrBoard, CitadelBoardAssets } from './war-chess-board-materials';
import { buildCitadelPbrEnvironment, CitadelEnvironmentHandle } from './war-chess-environment';
import { WarChessFxSystem } from './war-chess-fx';
import { PieceColor, PieceType, WarChessAssetFactory, WarriorRig } from './war-chess-models';
import { WarChessPieceProvider } from './war-chess-piece-provider';
import { AttackPhase, PieceRig } from './war-chess-piece-rig';

export type CameraPreset = 'tactical' | 'low' | 'top';
export type WarChessStyleId = 'so-khai' | 'citadel-pbr';

export interface WarBoardMoveEvent {
  from: Square;
  to: Square;
}

export interface WarPromotionEvent {
  from: Square;
  to: Square;
  color: 'w' | 'b';
}

interface ActiveMoveAnim {
  rig: PieceRig;
  fromSq: Square;
  toSq: Square;
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  victimRig: PieceRig | null;
  phase: 'approach' | 'windup' | 'hold' | 'strike' | 'followthrough' | 'settle';
  elapsed: number;
  approachDur: number;
  isRanged: boolean;
  impactTriggered: boolean;
  lastStepIndex: number;
  projectile: THREE.Mesh | null;
  slashArc: THREE.Mesh | null;
  savedCamPos: THREE.Vector3 | null;
  savedCamTarget: THREE.Vector3 | null;
}

function wrapLegacyWarriorRig(legacy: WarriorRig): PieceRig {
  const isRanged = legacy.type === 'b' || legacy.type === 'q' || legacy.type === 'r';
  const defaultWeaponX = legacy.weaponPivot.rotation.x;
  return {
    root: legacy.root,
    type: legacy.type,
    color: legacy.color,
    isRanged,
    phaseOffset: legacy.phaseOffset,
    updateIdle(totalTime: number) {
      const t = totalTime * 2.1 + legacy.phaseOffset;
      legacy.body.position.y = legacy.baseY + Math.sin(t) * 0.016;
      if (legacy.magicTip) legacy.magicTip.rotation.y = totalTime * 1.8 + legacy.phaseOffset;
    },
    updateMove(_progress: number, stridePhase: number) {
      const stride = Math.sin(stridePhase);
      legacy.body.position.y = legacy.baseY + Math.abs(stride) * (legacy.type === 'n' ? 0.22 : 0.11);
      if (legacy.leftLeg && legacy.rightLeg) {
        legacy.leftLeg.rotation.x = stride * 0.6;
        legacy.rightLeg.rotation.x = -stride * 0.6;
      }
      if (legacy.horseGroup) legacy.horseGroup.rotation.x = -Math.abs(stride) * 0.16;
    },
    updateAttack(phase: AttackPhase, phaseT: number) {
      const t = THREE.MathUtils.clamp(phaseT, 0, 1);
      if (phase === 'windup') {
        legacy.weaponPivot.rotation.x = -t * 1.15;
        if (legacy.horseGroup) legacy.horseGroup.rotation.x = -t * 0.42;
      } else if (phase === 'hold') {
        legacy.weaponPivot.rotation.x = -1.15;
      } else if (phase === 'strike') {
        legacy.weaponPivot.rotation.x = -1.15 + t * 2.15;
        if (legacy.horseGroup) legacy.horseGroup.rotation.x = -0.42 + t * 0.56;
      } else if (phase === 'followthrough') {
        legacy.weaponPivot.rotation.x = 1.0;
      } else {
        legacy.weaponPivot.rotation.x = THREE.MathUtils.lerp(legacy.weaponPivot.rotation.x, defaultWeaponX, t);
        if (legacy.horseGroup) legacy.horseGroup.rotation.x = THREE.MathUtils.lerp(legacy.horseGroup.rotation.x, 0, t);
      }
    },
    resetPose() {
      legacy.body.position.y = legacy.baseY;
      legacy.weaponPivot.rotation.x = defaultWeaponX;
      if (legacy.leftLeg) legacy.leftLeg.rotation.x = 0;
      if (legacy.rightLeg) legacy.rightLeg.rotation.x = 0;
      if (legacy.horseGroup) legacy.horseGroup.rotation.x = 0;
    },
    setHitFlash() {
      // Legacy baseline keeps original look
    },
    getStrikeOriginWorld(out: THREE.Vector3) {
      return out.copy(legacy.root.position).add(new THREE.Vector3(0, 1.05, 0));
    },
    dispose() {
      // Legacy geometries removed with root
    },
  };
}

interface DebrisShard {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
  maxLife: number;
}

interface ShockwaveRing {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

interface BrazierFlame {
  mesh: THREE.Mesh;
  light: THREE.PointLight;
  baseIntensity: number;
  phase: number;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;
const TILE_SIZE = 1.1;

export class WarChessScene {
  private readonly container: HTMLElement;
  private readonly visualStyle: WarChessStyleId;
  private readonly isMobileDevice: boolean;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly assets: WarChessAssetFactory | null;
  private readonly pbrFx: WarChessFxSystem | null;
  private readonly pbrEnv: CitadelEnvironmentHandle | null;
  private readonly pbrBoard: CitadelBoardAssets | null;
  private readonly pieceProvider: WarChessPieceProvider | null;
  readonly audio = new WarChessAudio();

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly boardPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.02);
  private readonly planeHit = new THREE.Vector3();
  private pointerDownPos = { x: 0, y: 0 };

  private readonly tileMeshes = new Map<Square, THREE.Mesh>();
  private readonly tilePickables: THREE.Object3D[] = [];
  private readonly pieceRigs = new Map<Square, PieceRig>();
  private readonly rotatingMarkers: THREE.Mesh[] = [];
  private readonly piecesGroup = new THREE.Group();
  private readonly markersGroup = new THREE.Group();
  private readonly vfxGroup = new THREE.Group();

  // Animated environment elements
  private readonly banners: { mesh: THREE.Mesh; baseX: number; phase: number }[] = [];
  private readonly flames: BrazierFlame[] = [];
  private dustPoints: THREE.Points | null = null;

  // Dynamic VFX & Combat state
  private activeAnim: ActiveMoveAnim | null = null;
  private readonly debris: DebrisShard[] = [];
  private readonly shockwaves: ShockwaveRing[] = [];
  private hitstopRemaining = 0;
  private shakeIntensity = 0;

  // Board / Game state
  private fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  private chess = new Chess();
  private flipped = false;
  private interactive = true;
  private cameraHoldLocked = false;
  private allowedColor: 'w' | 'b' | null = 'w';
  private actionCamEnabled = true;
  private currentPreset: CameraPreset = 'tactical';
  private selectedSquare: Square | null = null;
  private hoveredSquare: Square | null = null;
  private lastMove: LastMove | null = null;

  // Callbacks
  onMoveSelected?: (ev: WarBoardMoveEvent) => void;
  onPromotionRequired?: (ev: WarPromotionEvent) => void;

  // Loop
  private rafId: number | null = null;
  private lastFrameTime = performance.now();
  private totalTime = 0;
  private disposed = false;

  // Camera smooth transition target
  private camLerpPos: THREE.Vector3 | null = null;
  private camLerpTarget: THREE.Vector3 | null = null;

  // Bound event listeners
  private readonly handleResizeBound: () => void;
  private readonly handlePointerDownBound: (e: PointerEvent) => void;
  private readonly handlePointerUpBound: (e: PointerEvent) => void;
  private readonly handlePointerMoveBound: (e: PointerEvent) => void;

  constructor(container: HTMLElement, visualStyle: WarChessStyleId = 'citadel-pbr') {
    this.container = container;
    this.visualStyle = visualStyle;
    this.isMobileDevice =
      typeof window !== 'undefined' &&
      (window.innerWidth < 768 || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent));

    // Renderer: Full DPR (capped at 1.75 on mobile / 2 on desktop), ACES Filmic, crisp shadows
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.isMobileDevice ? 1.75 : 2));
    this.renderer.setSize(container.clientWidth || 800, container.clientHeight || 600);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = visualStyle === 'citadel-pbr' ? 0.92 : 0.96;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    // Scene
    this.scene = new THREE.Scene();

    // Camera
    const aspect = (container.clientWidth || 800) / Math.max(1, container.clientHeight || 600);
    this.camera = new THREE.PerspectiveCamera(42, aspect, 0.2, 220);

    // OrbitControls (disabled for free canvas drag — camera is controlled via dedicated hold-button + 2nd-finger zoom)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enabled = false;
    this.controls.enableDamping = false;
    this.controls.maxPolarAngle = Math.PI * 0.455;
    this.controls.minPolarAngle = 0.22;
    this.controls.minDistance = 5.5;
    this.controls.maxDistance = 34;
    this.controls.enablePan = false;
    this.controls.target.set(0, 0.35, 0);

    this.scene.add(this.piecesGroup);
    this.scene.add(this.markersGroup);
    this.scene.add(this.vfxGroup);

    if (visualStyle === 'citadel-pbr') {
      this.assets = null;
      this.pbrFx = new WarChessFxSystem();
      this.scene.add(this.pbrFx.group);
      this.pbrEnv = buildCitadelPbrEnvironment(this.scene, this.renderer, this.pbrFx, this.isMobileDevice);
      this.pbrBoard = buildCitadelPbrBoard(TILE_SIZE);
      this.scene.add(this.pbrBoard.group);
      this.pieceProvider = new WarChessPieceProvider(
        this.pbrFx.contactShadowTex,
        this.pbrFx.auraGlowTex
      );
      this.pieceProvider.preloadConfiguredModels(() => {
        if (!this.disposed && !this.activeAnim) {
          this.syncPiecesImmediate();
        }
      });
    } else {
      this.pbrFx = null;
      this.pbrEnv = null;
      this.pbrBoard = null;
      this.pieceProvider = null;
      this.assets = new WarChessAssetFactory();
      this.scene.fog = new THREE.FogExp2('#d2b798', 0.0115);
      this.buildSkyAndLighting();
      this.buildCitadelEnvironment();
      this.buildBoard();
    }

    this.syncPiecesImmediate();
    this.applyCameraPreset('tactical', true);

    // Listeners
    this.handleResizeBound = () => this.resize();
    this.handlePointerDownBound = (e) => {
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
    };
    this.handlePointerUpBound = (e) => this.onPointerUp(e);
    this.handlePointerMoveBound = (e) => this.onPointerMove(e);

    window.addEventListener('resize', this.handleResizeBound);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDownBound);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUpBound);
    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMoveBound);

    this.lastFrameTime = performance.now();
    this.loop();
  }

  private buildSkyAndLighting(): void {
    // Sun direction: Golden Hour late afternoon (elevation ~18°, low from the west-southwest)
    const sunElev = THREE.MathUtils.degToRad(18);
    const sunAzim = THREE.MathUtils.degToRad(225);
    const sunDir = new THREE.Vector3(
      Math.cos(sunElev) * Math.sin(sunAzim),
      Math.sin(sunElev),
      Math.cos(sunElev) * Math.cos(sunAzim)
    ).normalize();

    // Custom Atmospheric Sky Dome (no flat color — warm golden horizon to alpine blue zenith)
    const skyGeo = new THREE.SphereGeometry(115, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uSunDir: { value: sunDir },
        uZenith: { value: new THREE.Color('#3a69a8') },
        uMidSky: { value: new THREE.Color('#86abcf') },
        uHorizon: { value: new THREE.Color('#f4c48a') },
        uSunColor: { value: new THREE.Color('#fff2d2') },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir;
        uniform vec3 uZenith;
        uniform vec3 uMidSky;
        uniform vec3 uHorizon;
        uniform vec3 uSunColor;
        varying vec3 vWorldDir;
        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(uHorizon, uMidSky, smoothstep(0.0, 0.28, h));
          col = mix(col, uZenith, smoothstep(0.24, 0.85, h));
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          float sunHalo = pow(sunDot, 14.0) * 0.42;
          float sunDisc = smoothstep(0.996, 0.9992, sunDot) * 1.4;
          col += uSunColor * (sunHalo + sunDisc);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.scene.add(new THREE.Mesh(skyGeo, skyMat));

    // Primary Sun DirectionalLight
    const sun = new THREE.DirectionalLight('#ffd8a0', 2.95);
    sun.position.copy(sunDir).multiplyScalar(28);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 6;
    sun.shadow.camera.far = 56;
    const d = 11;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
    this.scene.add(sun);

    // Sky/Ground HemisphereLight (sky-tinted shadows, never grey/black!)
    const hemi = new THREE.HemisphereLight('#9ec2e8', '#6a553c', 0.72);
    this.scene.add(hemi);

    // Subtle cool rim light from opposite sky side for silhouette readability
    const rim = new THREE.DirectionalLight('#9ec5f0', 0.55);
    rim.position.set(16, 10, 14);
    this.scene.add(rim);
  }

  private buildCitadelEnvironment(): void {
    // Elevated Stone Citadel Courtyard Terrace
    const assets = this.assets!;
    const courtyard = new THREE.Mesh(
      new THREE.CylinderGeometry(12.2, 13.4, 1.6, 8),
      assets.stoneFrameMat
    );
    courtyard.position.y = -1.02;
    courtyard.rotation.y = Math.PI / 8;
    courtyard.receiveShadow = true;
    this.scene.add(courtyard);

    // Lower Highland Cliff Base
    const cliffMat = new THREE.MeshStandardMaterial({
      color: '#5a534a',
      roughness: 0.92,
      metalness: 0.04,
    });
    const cliff = new THREE.Mesh(new THREE.CylinderGeometry(14.5, 24, 12, 12), cliffMat);
    cliff.position.y = -7.8;
    this.scene.add(cliff);

    // Battlement Stone Crenellations around the courtyard perimeter
    const merlonMat = new THREE.MeshStandardMaterial({
      color: '#766d62',
      roughness: 0.85,
      metalness: 0.05,
    });
    const wallRadius = 10.6;
    for (let i = 0; i < 20; i++) {
      const angle = (i * Math.PI * 2) / 20;
      const merlon = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.95, 0.55), merlonMat);
      merlon.position.set(Math.cos(angle) * wallRadius, 0.2, Math.sin(angle) * wallRadius);
      merlon.rotation.y = -angle + Math.PI / 2;
      merlon.castShadow = true;
      merlon.receiveShadow = true;
      this.scene.add(merlon);
    }

    // 4 Corner Iron Braziers with Warm Flickering Flames
    const brazierPositions: [number, number][] = [
      [-6.2, -6.2],
      [6.2, -6.2],
      [-6.2, 6.2],
      [6.2, 6.2],
    ];
    const ironMat = new THREE.MeshStandardMaterial({ color: '#272a30', roughness: 0.6, metalness: 0.75 });
    const flameMat = new THREE.MeshBasicMaterial({ color: '#ffae42' });

    brazierPositions.forEach(([bx, bz], idx) => {
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 1.35, 8), ironMat);
      stand.position.set(bx, 0.46, bz);
      stand.castShadow = true;
      this.scene.add(stand);

      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.25, 0.36, 8), ironMat);
      bowl.position.set(bx, 1.24, bz);
      bowl.castShadow = true;
      this.scene.add(bowl);

      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.68, 7), flameMat);
      flame.position.set(bx, 1.66, bz);
      this.scene.add(flame);

      const pLight = new THREE.PointLight('#ff9a3c', 2.4, 9.5, 1.6);
      pLight.position.set(bx, 2.0, bz);
      this.scene.add(pLight);

      this.flames.push({ mesh: flame, light: pLight, baseIntensity: 2.4, phase: idx * 1.7 });
    });

    // 4 Fluttering Faction War Banners (Royal Blue on White side +Z, Crimson on Black side -Z)
    const bannerConfigs: { x: number; z: number; color: string }[] = [
      { x: -6.6, z: 3.4, color: '#2556a8' },
      { x: 6.6, z: 3.4, color: '#2556a8' },
      { x: -6.6, z: -3.4, color: '#9e1c24' },
      { x: 6.6, z: -3.4, color: '#9e1c24' },
    ];
    bannerConfigs.forEach((cfg, idx) => {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 4.6, 8), ironMat);
      pole.position.set(cfg.x, 2.05, cfg.z);
      pole.castShadow = true;
      this.scene.add(pole);

      const finial = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), assets.bronzeFrameMat);
      finial.position.set(cfg.x, 4.45, cfg.z);
      this.scene.add(finial);

      const clothGeo = new THREE.PlaneGeometry(0.95, 2.1, 4, 8);
      const clothMat = new THREE.MeshStandardMaterial({
        color: cfg.color,
        roughness: 0.78,
        metalness: 0.05,
        side: THREE.DoubleSide,
      });
      const cloth = new THREE.Mesh(clothGeo, clothMat);
      cloth.position.set(cfg.x + (cfg.x > 0 ? -0.52 : 0.52), 3.15, cfg.z);
      cloth.castShadow = true;
      this.scene.add(cloth);
      this.banners.push({ mesh: cloth, baseX: cloth.position.x, phase: idx * 1.4 });
    });

    // Distant Highland Mountain Ring (fading into golden haze via FogExp2)
    const ridgeMat = new THREE.MeshStandardMaterial({
      color: '#5c6a7a',
      roughness: 0.95,
      metalness: 0.0,
    });
    for (let i = 0; i < 16; i++) {
      const angle = (i * Math.PI * 2) / 16 + 0.15;
      const dist = 42 + (i % 3) * 14;
      const height = 14 + ((i * 7) % 16);
      const radius = 12 + ((i * 5) % 9);
      const peak = new THREE.Mesh(new THREE.ConeGeometry(radius, height, 6), ridgeMat);
      peak.position.set(Math.cos(angle) * dist, height * 0.35 - 9, Math.sin(angle) * dist);
      peak.rotation.y = i * 0.9;
      this.scene.add(peak);
    }

    // Golden Afternoon Floating Dust Motes
    const moteCount = 90;
    const positions = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 18;
      positions[i * 3 + 1] = 0.6 + Math.random() * 6.5;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 18;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const moteMat = new THREE.PointsMaterial({
      color: '#ffe8b6',
      size: 0.09,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.dustPoints = new THREE.Points(moteGeo, moteMat);
    this.scene.add(this.dustPoints);
  }

  private buildBoard(): void {
    const assets = this.assets!;
    const boardSpan = TILE_SIZE * 8;

    // Ornate Stone & Bronze Plinth under the 8×8 board (kept cleanly BELOW tile top y = +0.02)
    const outerFrame = new THREE.Mesh(
      new THREE.BoxGeometry(boardSpan + 1.2, 0.42, boardSpan + 1.2),
      assets.stoneFrameMat
    );
    outerFrame.position.y = -0.28;
    outerFrame.receiveShadow = true;
    outerFrame.castShadow = true;
    this.scene.add(outerFrame);

    const bronzeTrim = new THREE.Mesh(
      new THREE.BoxGeometry(boardSpan + 0.36, 0.14, boardSpan + 0.36),
      assets.bronzeFrameMat
    );
    bronzeTrim.position.y = -0.09;
    bronzeTrim.receiveShadow = true;
    this.scene.add(bronzeTrim);

    // 64 Carved Marble & Basalt Tiles (top surface at y = +0.02, proudly above bronze trim!)
    const tileGeo = new THREE.BoxGeometry(TILE_SIZE * 0.985, 0.12, TILE_SIZE * 0.985);
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const sq = `${FILES[c]}${RANKS[r]}` as Square;
        const isLight = (r + c) % 2 === 0;
        const tile = new THREE.Mesh(
          tileGeo,
          isLight ? assets.lightTileMat : assets.darkTileMat
        );
        const pos = this.squareToWorld(sq);
        tile.position.set(pos.x, -0.04, pos.z);
        tile.receiveShadow = true;
        tile.userData['square'] = sq;
        this.scene.add(tile);
        this.tileMeshes.set(sq, tile);
        this.tilePickables.push(tile);
      }
    }
  }

  squareToWorld(sq: Square): THREE.Vector3 {
    const c = FILES.indexOf(sq[0] as (typeof FILES)[number]);
    const r = RANKS.indexOf(sq[1] as (typeof RANKS)[number]);
    const x = (c - 3.5) * TILE_SIZE;
    const z = (r - 3.5) * TILE_SIZE;
    return new THREE.Vector3(x, 0.02, z);
  }

  // --- Public API ---

  setInteractive(on: boolean): void {
    this.interactive = on;
    if (!on) {
      this.selectedSquare = null;
      this.rebuildMarkers();
    }
  }

  setAllowedColor(color: 'w' | 'b' | null): void {
    this.allowedColor = color;
  }

  setActionCam(enabled: boolean): void {
    this.actionCamEnabled = enabled;
  }

  setFlipped(flipped: boolean): void {
    if (this.flipped === flipped) return;
    this.flipped = flipped;
    this.applyCameraPreset('tactical', false);
  }

  setCameraHoldLock(locked: boolean): void {
    this.cameraHoldLocked = locked;
  }

  /** Rotate camera around the board center (called while holding the dedicated camera button). */
  orbitBy(deltaAzimuth: number, deltaPolar: number): void {
    this.camLerpPos = null;
    this.camLerpTarget = null;
    const offset = this.camera.position.clone().sub(this.controls.target);
    const spherical = new THREE.Spherical().setFromVector3(offset);
    spherical.theta += deltaAzimuth;
    spherical.phi = THREE.MathUtils.clamp(
      spherical.phi + deltaPolar,
      this.controls.minPolarAngle,
      this.controls.maxPolarAngle
    );
    offset.setFromSpherical(spherical);
    this.camera.position.copy(this.controls.target).add(offset);
    this.camera.lookAt(this.controls.target);
  }

  /** Zoom camera in/out (called when adding a 2nd finger while holding the camera button). */
  zoomBy(deltaRadius: number): void {
    this.camLerpPos = null;
    this.camLerpTarget = null;
    const offset = this.camera.position.clone().sub(this.controls.target);
    const spherical = new THREE.Spherical().setFromVector3(offset);
    spherical.radius = THREE.MathUtils.clamp(
      spherical.radius + deltaRadius,
      this.controls.minDistance,
      this.controls.maxDistance
    );
    offset.setFromSpherical(spherical);
    this.camera.position.copy(this.controls.target).add(offset);
    this.camera.lookAt(this.controls.target);
  }

  applyCameraPreset(preset: CameraPreset, instant = false): void {
    this.currentPreset = preset;
    const sideSign = this.flipped ? -1 : 1;

    // Adapt FOV & distance for portrait mobile screens so the entire 8×8 board always fits horizontally
    const aspect = Math.max(0.35, this.camera.aspect);
    const isPortrait = aspect < 0.85;
    const nextFov = isPortrait ? 50 : 42;
    if (this.camera.fov !== nextFov) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }

    const halfV = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
    const halfH = Math.max(0.18, halfV * aspect);
    // Board span is 8.8 (+0.36 bronze trim = 9.16); target 5.45 half-width so all 8 files + border fit comfortably
    const minDistForFullBoard = 5.45 / halfH;
    this.controls.maxDistance = Math.max(26, minDistForFullBoard * 1.45);

    let dir: THREE.Vector3;
    let desktopDist: number;
    if (preset === 'low') {
      dir = new THREE.Vector3(0, 4.4, 9.6 * sideSign).normalize();
      desktopDist = 10.6;
    } else if (preset === 'top') {
      dir = new THREE.Vector3(0, 13.8, 2.5 * sideSign).normalize();
      desktopDist = 14.0;
    } else {
      // Tactical 3D War Chess view (slightly steeper on portrait phones for clearer square readability)
      dir = new THREE.Vector3(
        isPortrait ? 0 : 0.4 * sideSign,
        isPortrait ? 10.2 : 8.2,
        9.8 * sideSign
      ).normalize();
      desktopDist = 12.8;
    }

    const finalDist = Math.max(desktopDist, minDistForFullBoard * (preset === 'low' ? 1.08 : 1.02));
    const targetPos = dir.multiplyScalar(finalDist);

    if (instant) {
      this.camera.position.copy(targetPos);
      this.controls.target.set(0, 0.35, 0);
      this.controls.update();
      this.camLerpPos = null;
      this.camLerpTarget = null;
    } else {
      this.camLerpPos = targetPos;
      this.camLerpTarget = new THREE.Vector3(0, 0.35, 0);
    }
  }

  updatePosition(nextFen: string, lastMove: LastMove | null): void {
    const prevFen = this.fen;

    // If a previous move animation was still running, settle it cleanly against prevFen first
    // so pieceRigs & piecesGroup are 100% consistent before starting the next move!
    if (this.activeAnim) {
      this.finishActiveAnimImmediately();
      this.syncPiecesImmediate();
    }

    this.fen = nextFen;
    this.lastMove = lastMove;
    this.selectedSquare = null;

    try {
      this.chess = new Chess(nextFen);
    } catch {
      this.chess = new Chess();
    }

    if (this.chess.inCheck()) {
      this.audio.playCheckHorn();
    }

    // Check if we can animate a smooth march / capture duel from lastMove
    if (prevFen !== nextFen && lastMove) {
      const fromSq = lastMove.from as Square;
      const toSq = lastMove.to as Square;
      const movingRig = this.pieceRigs.get(fromSq);

      if (movingRig) {
        const victimRig = this.pieceRigs.get(toSq) ?? null;
        this.pieceRigs.delete(fromSq);
        if (victimRig) {
          this.pieceRigs.delete(toSq);
        }

        const startPos = movingRig.root.position.clone();
        const endPos = this.squareToWorld(toSq);
        const dist = startPos.distanceTo(endPos);
        const isRanged = movingRig.type === 'b' || movingRig.type === 'q' || movingRig.type === 'r';

        // If this is a capture duel and Action Cam is enabled, save camera to swoop in
        let savedCamPos: THREE.Vector3 | null = null;
        let savedCamTarget: THREE.Vector3 | null = null;
        if (victimRig && this.actionCamEnabled) {
          savedCamPos = this.camera.position.clone();
          savedCamTarget = this.controls.target.clone();
          const mid = startPos.clone().lerp(endPos, 0.65);
          const zoomScale = this.camera.aspect < 0.85 ? 1.35 : 1;
          const sideOffset = new THREE.Vector3(
            3.4 * zoomScale,
            3.3 * zoomScale,
            (this.flipped ? -4.2 : 4.2) * zoomScale
          );
          this.camLerpPos = mid.clone().add(sideOffset);
          this.camLerpTarget = mid.clone().add(new THREE.Vector3(0, 0.6, 0));
        }

        this.activeAnim = {
          rig: movingRig,
          fromSq,
          toSq,
          startPos,
          endPos,
          victimRig,
          phase: victimRig && isRanged ? 'windup' : 'approach',
          elapsed: 0,
          approachDur: Math.min(0.65, Math.max(0.28, dist * 0.14)),
          isRanged,
          impactTriggered: false,
          lastStepIndex: -1,
          projectile: null,
          slashArc: null,
          savedCamPos,
          savedCamTarget,
        };

        this.rebuildMarkers();
        return;
      }
    }

    // Fallback (initial load, rematch, undo, castling sync)
    this.syncPiecesImmediate();
    this.rebuildMarkers();
  }

  private finishActiveAnimImmediately(): void {
    if (!this.activeAnim) return;
    if (this.activeAnim.projectile) {
      this.vfxGroup.remove(this.activeAnim.projectile);
    }
    if (this.activeAnim.slashArc) {
      this.vfxGroup.remove(this.activeAnim.slashArc);
    }
    this.piecesGroup.remove(this.activeAnim.rig.root);
    if (this.activeAnim.victimRig) {
      this.piecesGroup.remove(this.activeAnim.victimRig.root);
    }
    if (this.activeAnim.savedCamPos && this.activeAnim.savedCamTarget) {
      this.camLerpPos = this.activeAnim.savedCamPos;
      this.camLerpTarget = this.activeAnim.savedCamTarget;
    }
    this.activeAnim = null;
  }

  private syncPiecesImmediate(): void {
    // Always remove EVERY child of piecesGroup & dispose per-rig state (prevents ghost/cloned pieces & GPU leaks)
    for (const rig of this.pieceRigs.values()) {
      rig.dispose();
    }
    while (this.piecesGroup.children.length > 0) {
      this.piecesGroup.remove(this.piecesGroup.children[0]);
    }
    this.pieceRigs.clear();

    const board = this.chess.board();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const cell = board[r][c];
        if (!cell) continue;
        const sq = `${FILES[c]}${RANKS[r]}` as Square;
        const rig: PieceRig = this.pieceProvider
          ? this.pieceProvider.createPiece(cell.type as PieceType, cell.color as PieceColor)
          : wrapLegacyWarriorRig(this.assets!.createWarrior(cell.type as PieceType, cell.color as PieceColor));
        const pos = this.squareToWorld(sq);
        rig.root.position.copy(pos);
        this.piecesGroup.add(rig.root);
        this.pieceRigs.set(sq, rig);
      }
    }
  }

  private rebuildMarkers(): void {
    this.rotatingMarkers.length = 0;
    while (this.markersGroup.children.length > 0) {
      const child = this.markersGroup.children[0];
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        (child.material as THREE.Material).dispose();
      }
      this.markersGroup.remove(child);
    }

    // Last Move warm amber highlights
    if (this.lastMove) {
      for (const sqStr of [this.lastMove.from, this.lastMove.to]) {
        this.addSquareGlow(sqStr as Square, '#f59e0b', 0.28, 0.032);
      }
    }

    // Hover highlight
    if (this.hoveredSquare && this.interactive) {
      this.addSquareGlow(this.hoveredSquare, '#ffffff', 0.16, 0.034);
    }

    // Selected square + Legal targets (rotating ancient rune ring in Citadel PBR style!)
    if (this.selectedSquare && this.interactive) {
      this.addSquareGlow(this.selectedSquare, '#38bdf8', 0.42, 0.038);
      if (this.pbrFx) {
        this.addRuneMarker(this.selectedSquare, '#38bdf8', 1.02);
      }

      const moves = this.chess.moves({ square: this.selectedSquare, verbose: true }) as Move[];
      const seen = new Set<string>();
      for (const m of moves) {
        if (seen.has(m.to)) continue;
        seen.add(m.to);
        const targetSq = m.to as Square;
        const isCapture = Boolean(m.captured || m.isEnPassant());
        if (isCapture) {
          if (this.pbrFx) {
            this.addRuneMarker(targetSq, '#ef4444', 0.96);
          } else {
            this.addTargetRing(targetSq, '#ef4444', 0.44);
          }
        } else {
          this.addTargetDot(targetSq, '#38bdf8');
        }
      }
    }

    // King in check crimson aura
    if (this.chess.inCheck()) {
      const turn = this.chess.turn();
      const board = this.chess.board();
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const cell = board[r][c];
          if (cell && cell.type === 'k' && cell.color === turn) {
            const sq = `${FILES[c]}${RANKS[r]}` as Square;
            this.addSquareGlow(sq, '#dc2626', 0.58, 0.042);
            if (this.pbrFx) {
              this.addRuneMarker(sq, '#ef4444', 1.08);
            } else {
              this.addTargetRing(sq, '#ef4444', 0.48);
            }
          }
        }
      }
    }
  }

  private addRuneMarker(sq: Square, colorHex: string, size: number): void {
    if (!this.pbrFx) return;
    const pos = this.squareToWorld(sq);
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size),
      new THREE.MeshBasicMaterial({
        map: this.pbrFx.runeRingTex,
        color: colorHex,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(pos.x, 0.052, pos.z);
    this.markersGroup.add(mesh);
    this.rotatingMarkers.push(mesh);
  }

  private addSquareGlow(sq: Square, colorHex: string, opacity: number, y: number): void {
    const pos = this.squareToWorld(sq);
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(TILE_SIZE * 0.94, TILE_SIZE * 0.94),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity,
        depthWrite: false,
      })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(pos.x, y, pos.z);
    this.markersGroup.add(mesh);
  }

  private addTargetDot(sq: Square, colorHex: string): void {
    const pos = this.squareToWorld(sq);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.14, 0.24, 24),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pos.x, 0.046, pos.z);
    this.markersGroup.add(ring);
  }

  private addTargetRing(sq: Square, colorHex: string, radius: number): void {
    const pos = this.squareToWorld(sq);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(radius - 0.08, radius, 28),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pos.x, 0.048, pos.z);
    this.markersGroup.add(ring);
  }

  // --- Pointer / Raycasting ---

  private getSquareFromEvent(e: PointerEvent): Square | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointer, this.camera);

    // O(1) mathematical board-plane intersection (works seamlessly with InstancedMesh tiles!)
    if (this.raycaster.ray.intersectPlane(this.boardPlane, this.planeHit)) {
      const col = Math.floor(this.planeHit.x / TILE_SIZE + 4);
      const row = Math.floor(this.planeHit.z / TILE_SIZE + 4);
      if (col >= 0 && col < 8 && row >= 0 && row < 8) {
        return `${FILES[col]}${RANKS[row]}` as Square;
      }
    }
    return null;
  }

  private onPointerMove(e: PointerEvent): void {
    if (!this.interactive || this.cameraHoldLocked || this.activeAnim) return;
    const sq = this.getSquareFromEvent(e);
    if (sq !== this.hoveredSquare) {
      this.hoveredSquare = sq;
      this.renderer.domElement.style.cursor = sq ? 'pointer' : 'default';
      this.rebuildMarkers();
    }
  }

  private onPointerUp(e: PointerEvent): void {
    // Ignore drag-to-orbit gestures
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    if (Math.hypot(dx, dy) > 8) return;

    if (!this.interactive || this.cameraHoldLocked || this.activeAnim) return;
    const myColor = this.allowedColor;
    if (!myColor || this.chess.turn() !== myColor) return;

    const sq = this.getSquareFromEvent(e);
    if (!sq) {
      this.selectedSquare = null;
      this.rebuildMarkers();
      return;
    }

    if (this.selectedSquare === sq) {
      this.selectedSquare = null;
      this.rebuildMarkers();
      return;
    }

    // Attempt move if a piece is already selected
    if (this.selectedSquare) {
      const legal = (this.chess.moves({ square: this.selectedSquare, verbose: true }) as Move[]).filter(
        (m) => m.to === sq
      );
      if (legal.length > 0) {
        const from = this.selectedSquare;
        const isPromo = legal.some((m) => m.isPromotion());
        this.selectedSquare = null;
        this.rebuildMarkers();
        if (isPromo) {
          this.onPromotionRequired?.({ from, to: sq, color: myColor });
        } else {
          this.onMoveSelected?.({ from, to: sq });
        }
        return;
      }
    }

    // Otherwise select own piece
    const piece = this.chess.get(sq);
    if (piece && piece.color === myColor) {
      this.selectedSquare = sq;
      this.audio.playSelect();
    } else {
      this.selectedSquare = null;
    }
    this.rebuildMarkers();
  }

  // --- Combat VFX Helpers ---

  private spawnShatterDebris(origin: THREE.Vector3, victimColor: PieceColor): void {
    const shardMat = new THREE.MeshStandardMaterial({
      color: victimColor === 'w' ? '#e5dcc8' : '#2a2e38',
      roughness: 0.45,
      metalness: 0.55,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: victimColor === 'w' ? '#e5b94c' : '#dc2626',
      emissive: victimColor === 'w' ? '#f59e0b' : '#b91c1c',
      emissiveIntensity: 0.6,
      roughness: 0.3,
      metalness: 0.7,
    });

    for (let i = 0; i < 18; i++) {
      const size = 0.08 + Math.random() * 0.14;
      const geo = i % 3 === 0 ? new THREE.OctahedronGeometry(size, 0) : new THREE.BoxGeometry(size, size * 0.8, size * 1.2);
      const mesh = new THREE.Mesh(geo, i % 4 === 0 ? accentMat : shardMat);
      mesh.position.set(
        origin.x + (Math.random() - 0.5) * 0.35,
        0.35 + Math.random() * 0.65,
        origin.z + (Math.random() - 0.5) * 0.35
      );
      mesh.castShadow = true;
      this.vfxGroup.add(mesh);

      const angle = Math.random() * Math.PI * 2;
      const speed = 1.8 + Math.random() * 3.4;
      this.debris.push({
        mesh,
        vel: new THREE.Vector3(Math.cos(angle) * speed, 2.8 + Math.random() * 3.2, Math.sin(angle) * speed),
        rotVel: new THREE.Vector3(
          (Math.random() - 0.5) * 14,
          (Math.random() - 0.5) * 14,
          (Math.random() - 0.5) * 14
        ),
        life: 0,
        maxLife: 0.95 + Math.random() * 0.45,
      });
    }
  }

  private spawnShockwave(origin: THREE.Vector3, colorHex: string): void {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.15, 0.34, 28),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(origin.x, 0.08, origin.z);
    this.vfxGroup.add(mesh);
    this.shockwaves.push({ mesh, life: 0, maxLife: 0.45 });
  }

  // --- Main Render & Animation Loop ---

  private loop = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const now = performance.now();
    const rawDt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;

    // Pause heavy rendering when browser tab is hidden to save mobile battery
    if (typeof document !== 'undefined' && document.hidden) return;

    // Hitstop freeze frame for juicy combat impact!
    if (this.hitstopRemaining > 0) {
      this.hitstopRemaining -= rawDt;
      this.applyCameraShake();
      this.renderer.render(this.scene, this.camera);
      return;
    }

    this.totalTime += rawDt;

    if (this.pbrEnv && this.pbrFx) {
      this.pbrEnv.update(this.totalTime, rawDt);
      this.pbrFx.update(this.totalTime, rawDt);
    } else {
      this.updateEnvironment(rawDt);
    }
    for (const rm of this.rotatingMarkers) {
      rm.rotation.z += rawDt * 0.9;
    }

    this.updateIdleWarriors(rawDt);
    this.updateActiveAnimation(rawDt);
    this.updateVfx(rawDt);
    this.updateCameraLerp(rawDt);

    this.camera.lookAt(this.controls.target);
    this.applyCameraShake();
    this.renderer.render(this.scene, this.camera);
  };

  private updateEnvironment(dt: number): void {
    // Flickering corner braziers
    for (const f of this.flames) {
      const flicker = Math.sin(this.totalTime * 11 + f.phase) * 0.25 + Math.sin(this.totalTime * 19 + f.phase) * 0.14;
      f.light.intensity = f.baseIntensity + flicker * 1.1;
      f.mesh.scale.set(1 + flicker * 0.15, 1 + flicker * 0.28, 1 + flicker * 0.15);
    }

    // Wind-fluttering war banners
    for (const b of this.banners) {
      b.mesh.rotation.y = Math.sin(this.totalTime * 2.4 + b.phase) * 0.16;
      b.mesh.rotation.z = Math.cos(this.totalTime * 1.8 + b.phase) * 0.05;
    }

    // Drifting golden dust motes
    if (this.dustPoints) {
      const posAttr = this.dustPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < posAttr.count; i++) {
        let y = posAttr.getY(i) + dt * 0.16;
        let x = posAttr.getX(i) + Math.sin(this.totalTime * 0.5 + i) * dt * 0.08;
        if (y > 7.2) y = 0.6;
        if (x > 9) x = -9;
        posAttr.setXYZ(i, x, y, posAttr.getZ(i));
      }
      posAttr.needsUpdate = true;
    }
  }

  private updateIdleWarriors(dt: number): void {
    for (const rig of this.pieceRigs.values()) {
      if (this.activeAnim && this.activeAnim.rig === rig) continue;
      rig.updateIdle(this.totalTime, dt);
    }
  }

  private updateActiveAnimation(dt: number): void {
    const anim = this.activeAnim;
    if (!anim) return;

    anim.elapsed += dt;
    const { rig, startPos, endPos, victimRig } = anim;

    const toTarget = endPos.clone().sub(startPos);
    const faceAngle = Math.atan2(toTarget.x, toTarget.z);
    const defaultFacing = rig.color === 'w' ? Math.PI : 0;

    // Smoothly turn toward target during approach/windup/hold/strike
    if (anim.phase !== 'settle') {
      rig.root.rotation.y = this.lerpAngle(rig.root.rotation.y, faceAngle, Math.min(1, dt * 14));
    }

    if (anim.phase === 'approach') {
      const stopRatio =
        victimRig && !anim.isRanged
          ? Math.max(0.15, 1 - 0.72 / Math.max(0.8, startPos.distanceTo(endPos)))
          : 1;
      const dest = startPos.clone().lerp(endPos, stopRatio);
      const t = Math.min(1, anim.elapsed / anim.approachDur);
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

      rig.root.position.lerpVectors(startPos, dest, eased);
      rig.updateMove(t, t * Math.PI * (rig.type === 'n' ? 4 : 6));

      const stepIdx = Math.floor(t * 3);
      if (stepIdx > anim.lastStepIndex) {
        anim.lastStepIndex = stepIdx;
        this.audio.playMarchStep(rig.type === 'r' || rig.type === 'n');
      }

      if (t >= 1) {
        anim.elapsed = 0;
        if (victimRig) {
          anim.phase = 'windup';
        } else {
          this.completeMoveAndSync();
        }
      }
    } else if (anim.phase === 'windup') {
      const dur = 0.2;
      const t = Math.min(1, anim.elapsed / dur);
      rig.updateAttack('windup', t);
      if (t >= 1) {
        anim.elapsed = 0;
        anim.phase = 'hold';
      }
    } else if (anim.phase === 'hold') {
      // 0.08s anticipation pause for impactful 5-beat weight (guizang-game-skill)
      const dur = 0.08;
      const t = Math.min(1, anim.elapsed / dur);
      rig.updateAttack('hold', t);
      if (t >= 1) {
        anim.elapsed = 0;
        anim.phase = 'strike';
        const strikeOrigin = rig.getStrikeOriginWorld(new THREE.Vector3());
        if (anim.isRanged) {
          this.audio.playMagicBlast();
          const orbColor = rig.color === 'w' ? '#38bdf8' : '#ef4444';
          const proj = new THREE.Mesh(
            new THREE.SphereGeometry(0.18, 12, 12),
            new THREE.MeshBasicMaterial({ color: orbColor })
          );
          proj.position.copy(strikeOrigin);
          this.vfxGroup.add(proj);
          anim.projectile = proj;
        } else {
          this.audio.playSwordSlash();
          const arcColor = rig.color === 'w' ? '#fde68a' : '#f87171';
          const arc = new THREE.Mesh(
            new THREE.RingGeometry(0.45, 0.9, 22, 1, -Math.PI * 0.42, Math.PI * 0.84),
            new THREE.MeshBasicMaterial({
              color: arcColor,
              transparent: true,
              opacity: 0.92,
              blending: THREE.AdditiveBlending,
              side: THREE.DoubleSide,
              depthWrite: false,
            })
          );
          arc.position.copy(rig.root.position).add(new THREE.Vector3(0, 0.72, 0));
          arc.rotation.y = faceAngle;
          arc.rotation.x = Math.PI * 0.35;
          this.vfxGroup.add(arc);
          anim.slashArc = arc;
        }
      }
    } else if (anim.phase === 'strike') {
      const dur = anim.isRanged ? 0.32 : 0.18;
      const t = Math.min(1, anim.elapsed / dur);
      rig.updateAttack('strike', t);

      if (anim.projectile) {
        const pStart = rig.getStrikeOriginWorld(new THREE.Vector3());
        const pEnd = endPos.clone().add(new THREE.Vector3(0, 0.65, 0));
        anim.projectile.position.lerpVectors(pStart, pEnd, t);
        anim.projectile.scale.setScalar(1 + Math.sin(t * Math.PI) * 0.45);
      }

      if (anim.slashArc) {
        anim.slashArc.rotation.z = -t * 1.45;
        (anim.slashArc.material as THREE.MeshBasicMaterial).opacity = 1 - t;
      }

      // Brief hit flash on victim right before shatter
      if (t >= 0.62 && t < 0.78 && victimRig) {
        victimRig.setHitFlash(true);
      }

      if (t >= 0.78 && !anim.impactTriggered && victimRig) {
        anim.impactTriggered = true;
        const isHeavy = rig.type === 'q' || rig.type === 'r' || rig.type === 'k';
        this.hitstopRemaining = isHeavy ? 0.085 : 0.06;
        this.shakeIntensity = isHeavy ? 0.24 : 0.15;
        this.audio.playImpactShatter(isHeavy);

        const strikeDir = toTarget.clone().normalize();
        if (this.pbrFx) {
          this.pbrFx.spawnShatterBurst(endPos, victimRig.color, strikeDir);
          this.pbrFx.spawnShockwave(endPos, rig.color === 'w' ? '#38bdf8' : '#ef4444');
        } else {
          this.spawnShatterDebris(endPos, victimRig.color);
          this.spawnShockwave(endPos, rig.color === 'w' ? '#38bdf8' : '#ef4444');
        }
        victimRig.dispose();
        this.piecesGroup.remove(victimRig.root);
        anim.victimRig = null;
      }

      if (t >= 1) {
        if (anim.projectile) {
          this.vfxGroup.remove(anim.projectile);
          anim.projectile.geometry.dispose();
          (anim.projectile.material as THREE.Material).dispose();
          anim.projectile = null;
        }
        if (anim.slashArc) {
          this.vfxGroup.remove(anim.slashArc);
          anim.slashArc.geometry.dispose();
          (anim.slashArc.material as THREE.Material).dispose();
          anim.slashArc = null;
        }
        anim.elapsed = 0;
        anim.phase = 'followthrough';
      }
    } else if (anim.phase === 'followthrough') {
      const dur = 0.12;
      const t = Math.min(1, anim.elapsed / dur);
      rig.updateAttack('followthrough', t);
      if (t >= 1) {
        anim.elapsed = 0;
        anim.phase = 'settle';
        anim.startPos.copy(rig.root.position);
      }
    } else if (anim.phase === 'settle') {
      const dur = 0.32;
      const t = Math.min(1, anim.elapsed / dur);
      rig.root.position.lerpVectors(anim.startPos, endPos, t);
      rig.updateAttack('recover', t);
      rig.root.rotation.y = this.lerpAngle(rig.root.rotation.y, defaultFacing, Math.min(1, dt * 10));

      if (t >= 1) {
        rig.resetPose();
        if (anim.savedCamPos && anim.savedCamTarget) {
          this.camLerpPos = anim.savedCamPos;
          this.camLerpTarget = anim.savedCamTarget;
        }
        this.completeMoveAndSync();
      }
    }
  }

  private completeMoveAndSync(): void {
    this.activeAnim = null;
    // Sync full board so promotions, castling rooks, and en-passant captures match FEN 100%
    this.syncPiecesImmediate();
    this.rebuildMarkers();
  }

  private updateVfx(dt: number): void {
    // Update shattering shards with gravity & marble floor bounce
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.life += dt;
      d.vel.y -= 13.5 * dt;
      d.mesh.position.addScaledVector(d.vel, dt);
      d.mesh.rotation.x += d.rotVel.x * dt;
      d.mesh.rotation.y += d.rotVel.y * dt;
      d.mesh.rotation.z += d.rotVel.z * dt;

      if (d.mesh.position.y < 0.08) {
        d.mesh.position.y = 0.08;
        d.vel.y *= -0.42;
        d.vel.x *= 0.72;
        d.vel.z *= 0.72;
      }

      const fadeStart = d.maxLife * 0.6;
      if (d.life > fadeStart) {
        const s = Math.max(0.001, 1 - (d.life - fadeStart) / (d.maxLife - fadeStart));
        d.mesh.scale.setScalar(s);
      }

      if (d.life >= d.maxLife) {
        this.vfxGroup.remove(d.mesh);
        d.mesh.geometry.dispose();
        this.debris.splice(i, 1);
      }
    }

    // Expanding shockwave rings
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.life += dt;
      const t = s.life / s.maxLife;
      s.mesh.scale.setScalar(1 + t * 3.6);
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - t);
      if (s.life >= s.maxLife) {
        this.vfxGroup.remove(s.mesh);
        s.mesh.geometry.dispose();
        (s.mesh.material as THREE.Material).dispose();
        this.shockwaves.splice(i, 1);
      }
    }
  }

  private updateCameraLerp(dt: number): void {
    if (!this.camLerpPos || !this.camLerpTarget) return;
    const alpha = Math.min(1, dt * 5.2);
    this.camera.position.lerp(this.camLerpPos, alpha);
    this.controls.target.lerp(this.camLerpTarget, alpha);
    if (
      this.camera.position.distanceTo(this.camLerpPos) < 0.05 &&
      this.controls.target.distanceTo(this.camLerpTarget) < 0.05
    ) {
      this.camLerpPos = null;
      this.camLerpTarget = null;
    }
  }

  private applyCameraShake(): void {
    if (this.shakeIntensity <= 0.002) return;
    this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity;
    this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity;
    this.shakeIntensity *= 0.84;
  }

  private lerpAngle(a: number, b: number, t: number): number {
    let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return a + diff * t;
  }

  resize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w <= 0 || h <= 0) return;
    const prevPortrait = this.camera.aspect < 0.85;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (prevPortrait !== (this.camera.aspect < 0.85)) {
      this.applyCameraPreset(this.currentPreset, false);
    }
  }

  dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResizeBound);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDownBound);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUpBound);
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMoveBound);
    this.finishActiveAnimImmediately();
    for (const rig of this.pieceRigs.values()) rig.dispose();
    this.pieceRigs.clear();
    this.controls.dispose();
    this.assets?.dispose();
    this.pbrEnv?.dispose();
    this.pbrBoard?.dispose();
    this.pbrFx?.dispose();
    this.pieceProvider?.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
