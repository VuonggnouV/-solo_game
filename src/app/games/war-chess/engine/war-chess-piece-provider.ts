import * as THREE from 'three';
import { GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { PieceColor, PieceType } from './war-chess-models';
import { AttackPhase, PieceRig } from './war-chess-piece-rig';
import { CitadelProceduralPieceFactory } from './war-chess-procedural-pieces';

export interface GlbPieceConfig {
  url: string;
  targetHeight: number;
  yOffset?: number;
  rotY?: number;
  clips?: {
    idle?: string;
    move?: string;
    attack?: string;
  };
}

/**
 * Drop CC0 .glb models into `public/assets/war-chess/models/<type>.glb` and register them here!
 * Any piece type left unconfigured (or failing to load) seamlessly falls back to the upgraded
 * PBR procedural warrior with zero errors.
 */
export const GLB_MODEL_MAP: Partial<Record<PieceType, GlbPieceConfig>> = {
  // Example:
  // p: { url: 'assets/war-chess/models/p.glb', targetHeight: 0.92, rotY: 0 },
  // n: { url: 'assets/war-chess/models/n.glb', targetHeight: 1.18, rotY: 0 },
  // b: { url: 'assets/war-chess/models/b.glb', targetHeight: 1.24, rotY: 0 },
  // r: { url: 'assets/war-chess/models/r.glb', targetHeight: 1.16, rotY: 0 },
  // q: { url: 'assets/war-chess/models/q.glb', targetHeight: 1.38, rotY: 0 },
  // k: { url: 'assets/war-chess/models/k.glb', targetHeight: 1.48, rotY: 0 },
};

const TARGET_HEIGHT_DEFAULTS: Record<PieceType, number> = {
  p: 0.92,
  r: 1.15,
  n: 1.18,
  b: 1.24,
  q: 1.38,
  k: 1.48,
};

/**
 * 2-Layer Piece Provider:
 * (a) GLTFLoader layer with caching, SkeletonUtils cloning, Box3 scale & ground normalization,
 *     shared faction pedestal/aura, faction armor tinting, and AnimationMixer playback.
 * (b) Instant fallback to CitadelProceduralPieceFactory whenever a .glb is not present.
 */
export class WarChessPieceProvider {
  private readonly loader = new GLTFLoader();
  private readonly gltfCache = new Map<PieceType, Promise<GLTF | null>>();
  private readonly resolvedGltfs = new Map<PieceType, GLTF | null>();
  readonly procedural: CitadelProceduralPieceFactory;

  constructor(contactShadowTex: THREE.CanvasTexture, auraGlowTex: THREE.CanvasTexture) {
    this.procedural = new CitadelProceduralPieceFactory(contactShadowTex, auraGlowTex);
  }

  /** Preloads any configured GLB models in parallel without blocking initial render. */
  preloadConfiguredModels(onAnyLoaded?: () => void): void {
    const entries = Object.entries(GLB_MODEL_MAP) as [PieceType, GlbPieceConfig][];
    for (const [type, cfg] of entries) {
      if (this.gltfCache.has(type)) continue;
      const promise = this.loader
        .loadAsync(cfg.url)
        .then((gltf) => {
          this.resolvedGltfs.set(type, gltf);
          onAnyLoaded?.();
          return gltf;
        })
        .catch(() => {
          this.resolvedGltfs.set(type, null);
          return null;
        });
      this.gltfCache.set(type, promise);
    }
  }

  /** Creates a PieceRig synchronously: uses loaded GLB if ready, otherwise procedural PBR warrior. */
  createPiece(type: PieceType, color: PieceColor): PieceRig {
    const cfg = GLB_MODEL_MAP[type];
    const gltf = cfg ? this.resolvedGltfs.get(type) : null;
    if (cfg && gltf) {
      return this.buildGlbRig(gltf, cfg, type, color);
    }
    return this.procedural.createPieceRig(type, color);
  }

  private buildGlbRig(
    gltf: GLTF,
    cfg: GlbPieceConfig,
    type: PieceType,
    color: PieceColor
  ): PieceRig {
    const root = new THREE.Group();
    root.add(this.procedural.createFactionBase(type, color));

    const modelWrap = new THREE.Group();
    const cloned = SkeletonUtils.clone(gltf.scene);

    // Measure bounding box & normalize height + align feet cleanly onto pedestal (y = 0.14)
    const box = new THREE.Box3().setFromObject(cloned);
    const size = new THREE.Vector3();
    box.getSize(size);
    const targetH = cfg.targetHeight || TARGET_HEIGHT_DEFAULTS[type];
    const scale = size.y > 0.001 ? targetH / size.y : 1;
    cloned.scale.setScalar(scale);

    // Re-measure after scaling to center X/Z and place min.y flush at y = 0.14
    const scaledBox = new THREE.Box3().setFromObject(cloned);
    const center = new THREE.Vector3();
    scaledBox.getCenter(center);
    cloned.position.x -= center.x;
    cloned.position.z -= center.z;
    cloned.position.y -= scaledBox.min.y;
    cloned.position.y += 0.14 + (cfg.yOffset ?? 0);
    if (cfg.rotY) {
      cloned.rotation.y += cfg.rotY;
    }

    // Clone materials & apply faction tint so White vs Black always read clearly
    const tint = new THREE.Color(color === 'w' ? '#f2eadb' : '#3a4254');
    const clonedMats: THREE.Material[] = [];
    const hitFlashMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: '#ffffff',
      emissiveIntensity: 1.4,
    });
    clonedMats.push(hitFlashMat);

    const meshRefs: { mesh: THREE.Mesh; origMat: THREE.Material | THREE.Material[] }[] = [];
    cloned.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        if (Array.isArray(obj.material)) {
          obj.material = obj.material.map((m) => {
            const cm = m.clone();
            if ('color' in cm && cm.color instanceof THREE.Color) {
              cm.color.lerp(tint, color === 'w' ? 0.35 : 0.55);
            }
            clonedMats.push(cm);
            return cm;
          });
        } else if (obj.material) {
          const cm = obj.material.clone();
          if ('color' in cm && cm.color instanceof THREE.Color) {
            cm.color.lerp(tint, color === 'w' ? 0.35 : 0.55);
          }
          clonedMats.push(cm);
          obj.material = cm;
        }
        meshRefs.push({ mesh: obj, origMat: obj.material });
      }
    });

    modelWrap.add(cloned);
    root.add(modelWrap);
    root.rotation.y = color === 'w' ? Math.PI : 0;

    // Optional AnimationMixer if the GLB contains skeletal clips
    let mixer: THREE.AnimationMixer | null = null;
    if (gltf.animations && gltf.animations.length > 0) {
      mixer = new THREE.AnimationMixer(cloned);
      const idleClip =
        (cfg.clips?.idle && THREE.AnimationClip.findByName(gltf.animations, cfg.clips.idle)) ||
        gltf.animations[0];
      if (idleClip) {
        mixer.clipAction(idleClip).play();
      }
    }

    const isRanged = type === 'b' || type === 'q' || type === 'r';
    const phaseOffset = Math.random() * Math.PI * 2;

    return {
      root,
      type,
      color,
      isRanged,
      phaseOffset,

      updateIdle(totalTime: number, dt: number) {
        if (mixer) {
          mixer.update(dt);
        } else {
          const t = totalTime * 2.0 + phaseOffset;
          modelWrap.position.y = Math.sin(t) * 0.015;
        }
      },

      updateMove(_progress: number, stridePhase: number) {
        const stride = Math.sin(stridePhase);
        modelWrap.position.y = Math.abs(stride) * 0.12;
        modelWrap.rotation.x = 0.08;
      },

      updateAttack(phase: AttackPhase, phaseT: number) {
        const t = THREE.MathUtils.clamp(phaseT, 0, 1);
        if (phase === 'windup') {
          modelWrap.rotation.x = -t * 0.22;
        } else if (phase === 'hold') {
          modelWrap.rotation.x = -0.22;
        } else if (phase === 'strike') {
          const q = 1 - Math.pow(1 - t, 4);
          modelWrap.rotation.x = -0.22 + q * 0.48;
        } else if (phase === 'followthrough') {
          modelWrap.rotation.x = 0.26 * (1 - t * 0.4);
        } else {
          modelWrap.rotation.x = THREE.MathUtils.lerp(modelWrap.rotation.x, 0, t);
        }
      },

      resetPose() {
        modelWrap.position.set(0, 0, 0);
        modelWrap.rotation.set(0, 0, 0);
      },

      setHitFlash(active: boolean) {
        for (const r of meshRefs) {
          r.mesh.material = active ? hitFlashMat : r.origMat;
        }
      },

      getStrikeOriginWorld(out: THREE.Vector3): THREE.Vector3 {
        return out.copy(root.position).add(new THREE.Vector3(0, targetH * 0.65, 0));
      },

      dispose() {
        mixer?.stopAllAction();
        for (const m of clonedMats) m.dispose();
      },
    };
  }

  dispose(): void {
    this.procedural.dispose();
    this.gltfCache.clear();
    this.resolvedGltfs.clear();
  }
}
