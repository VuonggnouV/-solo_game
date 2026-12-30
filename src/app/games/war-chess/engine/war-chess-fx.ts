import * as THREE from 'three';

interface TorchInstance {
  pos: THREE.Vector3;
  light: THREE.PointLight;
  flames: THREE.Sprite[];
  baseIntensity: number;
  phase: number;
}

interface PooledDebris {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  rotVel: THREE.Vector3;
  scale: number;
  life: number;
  maxLife: number;
}

interface ShockwaveItem {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

function createSoftGlowTexture(inner: string, mid: string, outer: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0, inner);
  grad.addColorStop(0.35, mid);
  grad.addColorStop(1, outer);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRuneRingTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(128, 128, 108, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(128, 128, 86, 0, Math.PI * 2);
  ctx.stroke();

  // 12 ancient geometric rune notches around the ring
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI * 2) / 12;
    const x1 = 128 + Math.cos(a) * 86;
    const y1 = 128 + Math.sin(a) * 86;
    const x2 = 128 + Math.cos(a) * 108;
    const y2 = 128 + Math.sin(a) * 108;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    const mx = 128 + Math.cos(a + Math.PI / 12) * 97;
    const my = 128 + Math.sin(a + Math.PI / 12) * 97;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(mx, my, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * High-performance VFX manager for War Chess 3D:
 * - Animated torch flames (multi-layer additive sprites + single Points ember system)
 * - Pooled InstancedMesh shattering debris (1 draw call!)
 * - Rotating ancient rune rings & soft contact shadow texture
 * - Expanding shockwave rings
 */
export class WarChessFxSystem {
  readonly group = new THREE.Group();
  readonly contactShadowTex: THREE.CanvasTexture;
  readonly runeRingTex: THREE.CanvasTexture;
  readonly auraGlowTex: THREE.CanvasTexture;

  private readonly flameTex: THREE.CanvasTexture;
  private readonly torches: TorchInstance[] = [];

  // Shared rising ember particle system for all 4 torches (1 draw call!)
  private readonly emberCount = 72;
  private readonly emberGeo: THREE.BufferGeometry;
  private readonly emberMat: THREE.PointsMaterial;
  private readonly emberData: { torchIdx: number; life: number; maxLife: number; vx: number; vy: number; vz: number }[] = [];

  // Pooled InstancedMesh debris (1 draw call for all armor/stone shards!)
  private readonly maxDebris = 48;
  private readonly debrisMesh: THREE.InstancedMesh;
  private readonly debrisPool: PooledDebris[] = [];
  private readonly dummy = new THREE.Object3D();
  private readonly tmpColor = new THREE.Color();

  // Shockwaves
  private readonly shockwaves: ShockwaveItem[] = [];
  private readonly disposables: { dispose: () => void }[] = [];

  constructor() {
    this.flameTex = createSoftGlowTexture(
      'rgba(255,250,210,1)',
      'rgba(255,140,35,0.85)',
      'rgba(255,50,10,0)'
    );
    this.auraGlowTex = createSoftGlowTexture(
      'rgba(255,255,255,0.75)',
      'rgba(255,255,255,0.28)',
      'rgba(255,255,255,0)'
    );
    this.contactShadowTex = createSoftGlowTexture(
      'rgba(10,14,22,0.52)',
      'rgba(10,14,22,0.24)',
      'rgba(10,14,22,0)'
    );
    this.runeRingTex = createRuneRingTexture();
    this.disposables.push(this.flameTex, this.auraGlowTex, this.contactShadowTex, this.runeRingTex);

    // Rising embers Points
    this.emberGeo = new THREE.BufferGeometry();
    const emberPositions = new Float32Array(this.emberCount * 3);
    this.emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPositions, 3));
    this.emberMat = new THREE.PointsMaterial({
      color: '#ffbe6b',
      size: 0.14,
      map: this.flameTex,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const embers = new THREE.Points(this.emberGeo, this.emberMat);
    embers.frustumCulled = false;
    this.group.add(embers);
    this.disposables.push(this.emberGeo, this.emberMat);

    // Pooled InstancedMesh shattering debris
    const shardGeo = new THREE.DodecahedronGeometry(0.11, 0);
    const shardMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.45,
      metalness: 0.55,
    });
    this.disposables.push(shardGeo, shardMat);
    this.debrisMesh = new THREE.InstancedMesh(shardGeo, shardMat, this.maxDebris);
    this.debrisMesh.castShadow = true;
    this.debrisMesh.frustumCulled = false;

    for (let i = 0; i < this.maxDebris; i++) {
      this.debrisPool.push({
        active: false,
        pos: new THREE.Vector3(0, -100, 0),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        rotVel: new THREE.Vector3(),
        scale: 0,
        life: 0,
        maxLife: 1,
      });
      this.dummy.position.set(0, -100, 0);
      this.dummy.scale.setScalar(0.0001);
      this.dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, this.dummy.matrix);
      this.debrisMesh.setColorAt(i, this.tmpColor.set('#ffffff'));
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.debrisMesh);
  }

  /** Adds a dynamic animated fire brazier at (x, y, z) without any cone mesh. */
  addTorchFire(x: number, y: number, z: number, enableLight = true): void {
    const pos = new THREE.Vector3(x, y, z);

    // Glowing coal bed at the base of the bowl
    const coalGeo = new THREE.CylinderGeometry(0.36, 0.24, 0.12, 10);
    const coalMat = new THREE.MeshStandardMaterial({
      color: '#3a1408',
      emissive: '#ff4d0a',
      emissiveIntensity: 1.8,
      roughness: 0.85,
    });
    this.disposables.push(coalGeo, coalMat);
    const coal = new THREE.Mesh(coalGeo, coalMat);
    coal.position.set(x, y - 0.05, z);
    this.group.add(coal);

    // 3 layered additive flame sprites (core + outer lick + warm halo)
    const flames: THREE.Sprite[] = [];
    const configs = [
      { color: '#fff2b2', sx: 0.58, sy: 0.92, dy: 0.28, opacity: 0.92 },
      { color: '#ff8a24', sx: 0.84, sy: 1.25, dy: 0.36, opacity: 0.72 },
      { color: '#ff5214', sx: 1.25, sy: 1.25, dy: 0.32, opacity: 0.32 },
    ];
    for (const cfg of configs) {
      const mat = new THREE.SpriteMaterial({
        map: this.flameTex,
        color: cfg.color,
        transparent: true,
        opacity: cfg.opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.disposables.push(mat);
      const sprite = new THREE.Sprite(mat);
      sprite.position.set(x, y + cfg.dy, z);
      sprite.scale.set(cfg.sx, cfg.sy, 1);
      this.group.add(sprite);
      flames.push(sprite);
    }

    const light = new THREE.PointLight('#ff8f34', enableLight ? 2.6 : 0, 10.5, 1.65);
    light.position.set(x, y + 0.65, z);
    this.group.add(light);

    const torchIdx = this.torches.length;
    this.torches.push({
      pos,
      light,
      flames,
      baseIntensity: enableLight ? 2.6 : 0,
      phase: torchIdx * 1.9,
    });

    // Seed ember particles belonging to this torch
    const perTorch = Math.floor(this.emberCount / 4);
    for (let i = 0; i < perTorch; i++) {
      this.emberData.push({
        torchIdx,
        life: Math.random() * 1.8,
        maxLife: 1.1 + Math.random() * 1.1,
        vx: (Math.random() - 0.5) * 0.45,
        vy: 1.0 + Math.random() * 1.1,
        vz: (Math.random() - 0.5) * 0.45,
      });
    }
  }

  /** Spawns directional shattering shards from the pooled InstancedMesh. */
  spawnShatterBurst(origin: THREE.Vector3, victimColor: 'w' | 'b', strikeDir?: THREE.Vector3): void {
    const primaryHex = victimColor === 'w' ? '#ebe3d0' : '#323948';
    const accentHex = victimColor === 'w' ? '#e5b94c' : '#dc2626';
    let spawned = 0;

    for (let i = 0; i < this.maxDebris && spawned < 20; i++) {
      const slot = this.debrisPool[i];
      if (slot.active) continue;

      slot.active = true;
      slot.life = 0;
      slot.maxLife = 0.85 + Math.random() * 0.45;
      slot.scale = 0.65 + Math.random() * 0.85;
      slot.pos.set(
        origin.x + (Math.random() - 0.5) * 0.35,
        0.35 + Math.random() * 0.65,
        origin.z + (Math.random() - 0.5) * 0.35
      );
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.6 + Math.random() * 3.1;
      slot.vel.set(
        Math.cos(angle) * speed + (strikeDir ? strikeDir.x * 1.8 : 0),
        2.5 + Math.random() * 3.1,
        Math.sin(angle) * speed + (strikeDir ? strikeDir.z * 1.8 : 0)
      );
      slot.rot.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      slot.rotVel.set(
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14
      );

      this.debrisMesh.setColorAt(i, this.tmpColor.set(spawned % 4 === 0 ? accentHex : primaryHex));
      spawned++;
    }
    if (this.debrisMesh.instanceColor) {
      this.debrisMesh.instanceColor.needsUpdate = true;
    }
  }

  spawnShockwave(origin: THREE.Vector3, colorHex: string): void {
    const geo = new THREE.RingGeometry(0.16, 0.36, 28);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(origin.x, 0.06, origin.z);
    this.group.add(mesh);
    this.shockwaves.push({ mesh, life: 0, maxLife: 0.48 });
  }

  update(totalTime: number, dt: number): void {
    // 1. Animate dynamic torch flames & flickering lights
    for (const t of this.torches) {
      const f1 = Math.sin(totalTime * 11.5 + t.phase);
      const f2 = Math.cos(totalTime * 18.3 + t.phase * 1.7);
      const flicker = f1 * 0.22 + f2 * 0.14;
      if (t.baseIntensity > 0) {
        t.light.intensity = t.baseIntensity + flicker * 1.25;
      }

      // Wind lean + lively vertical flicker on each flame layer
      const swayX = Math.sin(totalTime * 4.5 + t.phase) * 0.07;
      const swayZ = Math.cos(totalTime * 3.8 + t.phase) * 0.06;
      t.flames[0].position.set(t.pos.x + swayX * 0.6, t.pos.y + 0.28 + flicker * 0.06, t.pos.z + swayZ * 0.6);
      t.flames[0].scale.set(0.56 + flicker * 0.12, 0.9 + flicker * 0.26, 1);

      t.flames[1].position.set(t.pos.x + swayX, t.pos.y + 0.36 + flicker * 0.09, t.pos.z + swayZ);
      t.flames[1].scale.set(0.84 - flicker * 0.1, 1.22 + flicker * 0.34, 1);

      t.flames[2].scale.set(1.22 + flicker * 0.22, 1.22 + flicker * 0.22, 1);
    }

    // 2. Update rising embers in single Points buffer
    const posAttr = this.emberGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < this.emberData.length; i++) {
      const e = this.emberData[i];
      const torch = this.torches[e.torchIdx];
      if (!torch) continue;
      e.life += dt;
      if (e.life >= e.maxLife) {
        e.life = 0;
        e.vx = (Math.random() - 0.5) * 0.5;
        e.vy = 1.0 + Math.random() * 1.1;
        e.vz = (Math.random() - 0.5) * 0.5;
      }
      const p = e.life / e.maxLife;
      const ex = torch.pos.x + e.vx * e.life + Math.sin(totalTime * 3.5 + i) * 0.14 * p;
      const ey = torch.pos.y + 0.2 + e.vy * e.life;
      const ez = torch.pos.z + e.vz * e.life + Math.cos(totalTime * 3.1 + i) * 0.14 * p;
      posAttr.setXYZ(i, ex, ey, ez);
    }
    posAttr.needsUpdate = true;

    // 3. Update pooled shattering shards
    let dirtyDebris = false;
    for (let i = 0; i < this.maxDebris; i++) {
      const d = this.debrisPool[i];
      if (!d.active) continue;
      dirtyDebris = true;
      d.life += dt;
      d.vel.y -= 14.0 * dt;
      d.pos.addScaledVector(d.vel, dt);
      d.rot.x += d.rotVel.x * dt;
      d.rot.y += d.rotVel.y * dt;
      d.rot.z += d.rotVel.z * dt;

      if (d.pos.y < 0.08) {
        d.pos.y = 0.08;
        d.vel.y *= -0.4;
        d.vel.x *= 0.72;
        d.vel.z *= 0.72;
      }

      if (d.life >= d.maxLife) {
        d.active = false;
        this.dummy.position.set(0, -100, 0);
        this.dummy.scale.setScalar(0.0001);
      } else {
        const fade = d.life > d.maxLife * 0.6 ? Math.max(0.001, 1 - (d.life - d.maxLife * 0.6) / (d.maxLife * 0.4)) : 1;
        this.dummy.position.copy(d.pos);
        this.dummy.rotation.copy(d.rot);
        this.dummy.scale.setScalar(d.scale * fade);
      }
      this.dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (dirtyDebris) {
      this.debrisMesh.instanceMatrix.needsUpdate = true;
    }

    // 4. Update shockwaves
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.life += dt;
      const t = s.life / s.maxLife;
      s.mesh.scale.setScalar(1 + t * 3.8);
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - t);
      if (s.life >= s.maxLife) {
        this.group.remove(s.mesh);
        s.mesh.geometry.dispose();
        (s.mesh.material as THREE.Material).dispose();
        this.shockwaves.splice(i, 1);
      }
    }
  }

  dispose(): void {
    for (const s of this.shockwaves) {
      s.mesh.geometry.dispose();
      (s.mesh.material as THREE.Material).dispose();
    }
    this.shockwaves.length = 0;
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
