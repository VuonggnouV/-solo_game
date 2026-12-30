import * as THREE from 'three';
import { PieceColor, PieceType } from './war-chess-models';
import { AttackPhase, PieceRig } from './war-chess-piece-rig';

interface PbrFactionPalette {
  armor: THREE.MeshStandardMaterial;
  trim: THREE.MeshStandardMaterial;
  cloth: THREE.MeshStandardMaterial;
  steel: THREE.MeshStandardMaterial;
  leather: THREE.MeshStandardMaterial;
  glow: THREE.MeshStandardMaterial;
  horseBody: THREE.MeshStandardMaterial;
  pedestal: THREE.MeshStandardMaterial;
  shieldFace: THREE.MeshStandardMaterial;
  hitFlash: THREE.MeshStandardMaterial;
}

function createArmorBumpTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 180; i++) {
    const x = (i * 37) % 128;
    const y = (i * 71) % 128;
    ctx.fillStyle = i % 2 === 0 ? '#969696' : '#6c6c6c';
    ctx.globalAlpha = 0.25;
    ctx.fillRect(x, y, 4, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createEmblemShieldTexture(color: PieceColor): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = color === 'w' ? '#1e4ea8' : '#8f161f';
  ctx.fillRect(0, 0, 128, 160);

  // Gold/bronze border
  ctx.strokeStyle = color === 'w' ? '#e7c15a' : '#d48b44';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, 114, 146);

  // Heraldic crest (cross for White Kingdom, chevron/flame for Iron Legion)
  ctx.fillStyle = color === 'w' ? '#f5d97c' : '#f2a154';
  if (color === 'w') {
    ctx.fillRect(54, 30, 20, 100);
    ctx.fillRect(30, 62, 68, 20);
  } else {
    ctx.beginPath();
    ctx.moveTo(64, 28);
    ctx.lineTo(96, 86);
    ctx.lineTo(64, 132);
    ctx.lineTo(32, 86);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Upgraded PBR procedural medieval warrior factory with shared geometries & materials
 * (zero GPU memory leaks across moves!).
 */
export class CitadelProceduralPieceFactory {
  private readonly palettes: Record<PieceColor, PbrFactionPalette>;
  private readonly contactShadowMat: THREE.MeshBasicMaterial;
  private readonly contactShadowGeo: THREE.PlaneGeometry;
  private readonly auraGeo: THREE.PlaneGeometry;
  private readonly auraMats: Record<PieceColor, THREE.MeshBasicMaterial>;
  private readonly sharedGeos: THREE.BufferGeometry[] = [];
  private readonly disposables: { dispose: () => void }[] = [];

  constructor(contactShadowTex: THREE.CanvasTexture, auraGlowTex: THREE.CanvasTexture) {
    const armorBump = createArmorBumpTexture();
    const shieldW = createEmblemShieldTexture('w');
    const shieldB = createEmblemShieldTexture('b');
    this.disposables.push(armorBump, shieldW, shieldB);

    this.palettes = {
      w: this.buildPalette('w', armorBump, shieldW),
      b: this.buildPalette('b', armorBump, shieldB),
    };

    this.contactShadowGeo = new THREE.PlaneGeometry(0.95, 0.95);
    this.contactShadowMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });

    this.auraGeo = new THREE.PlaneGeometry(0.92, 0.92);
    this.auraMats = {
      w: new THREE.MeshBasicMaterial({
        map: auraGlowTex,
        color: '#60a5fa',
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      b: new THREE.MeshBasicMaterial({
        map: auraGlowTex,
        color: '#ef4444',
        transparent: true,
        opacity: 0.26,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    };

    this.disposables.push(
      this.contactShadowGeo,
      this.contactShadowMat,
      this.auraGeo,
      this.auraMats.w,
      this.auraMats.b
    );
  }

  private regGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.sharedGeos.push(geo);
    return geo;
  }

  private buildPalette(
    color: PieceColor,
    bumpMap: THREE.CanvasTexture,
    shieldTex: THREE.CanvasTexture
  ): PbrFactionPalette {
    const hitFlash = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: '#ffffff',
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });

    if (color === 'w') {
      return {
        armor: new THREE.MeshStandardMaterial({
          color: '#ece6da',
          bumpMap,
          bumpScale: 0.012,
          roughness: 0.26,
          metalness: 0.68,
          envMapIntensity: 1.15,
        }),
        trim: new THREE.MeshStandardMaterial({
          color: '#e8bd4f',
          roughness: 0.22,
          metalness: 0.88,
          envMapIntensity: 1.3,
        }),
        cloth: new THREE.MeshStandardMaterial({
          color: '#2150a6',
          roughness: 0.78,
          metalness: 0.05,
        }),
        steel: new THREE.MeshStandardMaterial({
          color: '#e2ebf5',
          roughness: 0.16,
          metalness: 0.92,
          envMapIntensity: 1.35,
        }),
        leather: new THREE.MeshStandardMaterial({
          color: '#5a4332',
          roughness: 0.75,
          metalness: 0.1,
        }),
        glow: new THREE.MeshStandardMaterial({
          color: '#bae6fd',
          emissive: '#38bdf8',
          emissiveIntensity: 1.85,
          roughness: 0.15,
        }),
        horseBody: new THREE.MeshStandardMaterial({
          color: '#f3ede2',
          roughness: 0.58,
          metalness: 0.06,
        }),
        pedestal: new THREE.MeshStandardMaterial({
          color: '#dfd5c3',
          roughness: 0.42,
          metalness: 0.28,
        }),
        shieldFace: new THREE.MeshStandardMaterial({
          map: shieldTex,
          roughness: 0.45,
          metalness: 0.28,
        }),
        hitFlash,
      };
    }

    return {
      armor: new THREE.MeshStandardMaterial({
        color: '#394152',
        bumpMap,
        bumpScale: 0.014,
        roughness: 0.28,
        metalness: 0.78,
        envMapIntensity: 1.25,
      }),
      trim: new THREE.MeshStandardMaterial({
        color: '#d98f43',
        roughness: 0.26,
        metalness: 0.86,
        envMapIntensity: 1.25,
      }),
      cloth: new THREE.MeshStandardMaterial({
        color: '#a81c26',
        roughness: 0.75,
        metalness: 0.06,
      }),
      steel: new THREE.MeshStandardMaterial({
        color: '#8892a2',
        roughness: 0.22,
        metalness: 0.9,
        envMapIntensity: 1.3,
      }),
      leather: new THREE.MeshStandardMaterial({
        color: '#1f222b',
        roughness: 0.78,
        metalness: 0.18,
      }),
      glow: new THREE.MeshStandardMaterial({
        color: '#fdba74',
        emissive: '#ef4444',
        emissiveIntensity: 1.9,
        roughness: 0.15,
      }),
      horseBody: new THREE.MeshStandardMaterial({
        color: '#2c2930',
        roughness: 0.58,
        metalness: 0.14,
      }),
      pedestal: new THREE.MeshStandardMaterial({
        color: '#2b303a',
        roughness: 0.44,
        metalness: 0.4,
      }),
      shieldFace: new THREE.MeshStandardMaterial({
        map: shieldTex,
        roughness: 0.45,
        metalness: 0.32,
      }),
      hitFlash,
    };
  }

  /** Builds a shared pedestal + contact shadow + subtle faction aura for both procedural & GLB rigs. */
  createFactionBase(type: PieceType, color: PieceColor): THREE.Group {
    const pal = this.palettes[color];
    const baseGroup = new THREE.Group();
    const baseR = type === 'k' || type === 'q' ? 0.42 : type === 'r' || type === 'n' ? 0.4 : 0.35;

    // Soft contact shadow sitting right on the stone tile
    const shadow = new THREE.Mesh(this.contactShadowGeo, this.contactShadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.004;
    shadow.scale.setScalar(baseR * 2.55);
    baseGroup.add(shadow);

    // Subtle faction aura ring
    const aura = new THREE.Mesh(this.auraGeo, this.auraMats[color]);
    aura.rotation.x = -Math.PI / 2;
    aura.position.y = 0.009;
    aura.scale.setScalar(baseR * 2.35);
    baseGroup.add(aura);

    // 2-tier sculpted pedestal
    const ped = new THREE.Mesh(
      this.regGeo(new THREE.CylinderGeometry(baseR * 0.88, baseR, 0.14, 16)),
      pal.pedestal
    );
    ped.position.y = 0.07;
    ped.castShadow = true;
    ped.receiveShadow = true;
    baseGroup.add(ped);

    const trimRing = new THREE.Mesh(
      this.regGeo(new THREE.TorusGeometry(baseR * 0.91, 0.026, 8, 24)),
      pal.trim
    );
    trimRing.rotation.x = Math.PI / 2;
    trimRing.position.y = 0.135;
    baseGroup.add(trimRing);

    return baseGroup;
  }

  createPieceRig(type: PieceType, color: PieceColor): PieceRig {
    const pal = this.palettes[color];
    const root = new THREE.Group();
    const body = new THREE.Group();
    const weaponPivot = new THREE.Group();
    const shieldPivot = new THREE.Group();
    let leftLeg: THREE.Object3D | null = null;
    let rightLeg: THREE.Object3D | null = null;
    let horseGroup: THREE.Group | null = null;
    let magicTip: THREE.Object3D | null = null;
    let capeMesh: THREE.Mesh | null = null;

    root.add(this.createFactionBase(type, color));
    const baseY = 0.14;
    body.position.y = baseY;
    root.add(body);

    switch (type) {
      case 'p': {
        // Armored Vanguard Pawn: Greaves, Cuirass, Emblazoned Heater Shield, Sallet Helm & Broadsword
        const legs = this.addLegs(body, pal, 0.25, 0.065);
        leftLeg = legs.left;
        rightLeg = legs.right;

        const torso = new THREE.Mesh(this.regGeo(new THREE.CylinderGeometry(0.145, 0.165, 0.34, 10)), pal.armor);
        torso.position.y = 0.41;
        body.add(torso);

        const belt = new THREE.Mesh(this.regGeo(new THREE.CylinderGeometry(0.168, 0.168, 0.055, 10)), pal.trim);
        belt.position.y = 0.27;
        body.add(belt);

        const tabard = new THREE.Mesh(this.regGeo(new THREE.BoxGeometry(0.16, 0.28, 0.25)), pal.cloth);
        tabard.position.set(0, 0.34, 0.02);
        body.add(tabard);

        for (const s of [-1, 1]) {
          const pauldron = new THREE.Mesh(this.regGeo(new THREE.SphereGeometry(0.092, 10, 8)), pal.armor);
          pauldron.position.set(s * 0.2, 0.54, 0);
          body.add(pauldron);
        }

        const helm = new THREE.Mesh(this.regGeo(new THREE.CylinderGeometry(0.105, 0.122, 0.2, 10)), pal.armor);
        helm.position.y = 0.7;
        body.add(helm);
        const dome = new THREE.Mesh(
          this.regGeo(new THREE.SphereGeometry(0.106, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2)),
          pal.armor
        );
        dome.position.y = 0.8;
        body.add(dome);
        const visor = new THREE.Mesh(this.regGeo(new THREE.BoxGeometry(0.16, 0.04, 0.09)), pal.leather);
        visor.position.set(0, 0.71, 0.09);
        body.add(visor);
        const crest = new THREE.Mesh(this.regGeo(new THREE.BoxGeometry(0.038, 0.11, 0.19)), pal.cloth);
        crest.position.set(0, 0.88, -0.02);
        body.add(crest);

        // Broadsword
        weaponPivot.position.set(0.23, 0.48, 0.04);
        const hilt = new THREE.Mesh(this.regGeo(new THREE.CylinderGeometry(0.022, 0.024, 0.15, 6)), pal.leather);
        hilt.position.y = 0.04;
        weaponPivot.add(hilt);
        const guard = new THREE.Mesh(this.regGeo(new THREE.BoxGeometry(0.15, 0.032, 0.038)), pal.trim);
        guard.position.y = 0.12;
        weaponPivot.add(guard);
        const blade = new THREE.Mesh(this.regGeo(new THREE.BoxGeometry(0.056, 0.54, 0.02)), pal.steel);
        blade.position.y = 0.39;
        weaponPivot.add(blade);
        weaponPivot.rotation.x = 0.22;
        body.add(weaponPivot);

        // Heraldic Heater Shield
        shieldPivot.position.set(-0.23, 0.44, 0.12);
        const shield = new THREE.Mesh(this.regGeo(new THREE.BoxGeometry(0.24, 0.34, 0.04)), pal.shieldFace);
        shieldPivot.add(shield);
        body.add(shieldPivot);
        break;
      }

      case 'r': {
        // War Siege Bastion Tower: Octagonal Stone/Steel Keep, Archway, Banner & Arcane Siege Cannon
        const tower = new THREE.Mesh(this.regGeo(new THREE.CylinderGeometry(0.28, 0.35, 0.84, 8)), pal.armor);
        tower.position.y = 0.42;
        body.add(tower);

        // Recessed Dark Archway Gate
        const gate = new THREE.Mesh(this.regGeo(new THREE.BoxGeometry(0.16, 0.28, 0.08)), pal.leather);
        gate.position.set(0, 0.15, 0.3);
        body.add(gate);

        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2 + Math.PI / 4;
          const rib = new THREE.Mesh(this.regGeo(new THREE.BoxGeometry(0.065, 0.84, 0.085)), pal.trim);
          rib.position.set(Math.cos(a) * 0.3, 0.42, Math.sin(a) * 0.3);
          rib.rotation.y = -a;
          body.add(rib);
        }

        const banner = new THREE.Mesh(this.regGeo(new THREE.BoxGeometry(0.24, 0.38, 0.03)), pal.cloth);
        banner.position.set(0, 0.56, 0.31);
        body.add(banner);

        const parapet = new THREE.Mesh(this.regGeo(new THREE.CylinderGeometry(0.36, 0.31, 0.17, 8)), pal.armor);
        parapet.position.y = 0.9;
        body.add(parapet);

        const merlonGeo = this.regGeo(new THREE.BoxGeometry(0.14, 0.17, 0.12));
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI * 2) / 6;
          const m = new THREE.Mesh(merlonGeo, pal.armor);
          m.position.set(Math.cos(a) * 0.27, 1.05, Math.sin(a) * 0.27);
          m.rotation.y = -a;
          body.add(m);
        }

        weaponPivot.position.set(0, 0.98, 0.06);
        const cannon = new THREE.Mesh(this.regGeo(new THREE.CylinderGeometry(0.08, 0.1, 0.48, 10)), pal.leather);
        cannon.rotation.x = Math.PI / 2 - 0.12;
        cannon.position.z = 0.18;
        weaponPivot.add(cannon);
        const muzzleRing = new THREE.Mesh(this.regGeo(new THREE.TorusGeometry(0.085, 0.022, 8, 14)), pal.trim);
        muzzleRing.position.set(0, 0.04, 0.4);
        weaponPivot.add(muzzleRing);
        const core = new THREE.Mesh(this.regGeo(new THREE.OctahedronGeometry(0.08, 1)), pal.glow);
        core.position.set(0, 0.04, 0.38);
        weaponPivot.add(core);
        magicTip = core;
        body.add(weaponPivot);
        break;
      }

      case 'n': {
        // Armored Cavalry Charger: Warhorse with Barding, Mane, Tail + Plumed Lance Knight
        horseGroup = new THREE.Group();
        body.add(horseGroup);

        const legGeo = this.regGeo(new THREE.BoxGeometry(0.075, 0.35, 0.082));
        const legCoords: [number, number][] = [
          [-0.12, 0.22],
          [0.12, 0.22],
          [-0.12, -0.22],
          [0.12, -0.22],
        ];
        legCoords.forEach(([lx, lz], i) => {
          const leg = new THREE.Mesh(legGeo, pal.horseBody);
          leg.position.set(lx, 0.175, lz);
          horseGroup!.add(leg);
          if (i === 0) leftLeg = leg;
          if (i === 1) rightLeg = leg;
        });

        const hTorso = new THREE.Mesh(this.regGeo(new THREE.BoxGeometry(0.28, 0.29, 0.64)), pal.horseBody);
        hTorso.position.set(0, 0.45, 0);
        horseGroup.add(hTorso);

        // Tail
        const tail = new THREE.Mesh(this.regGeo(new THREE.ConeGeometry(0.055, 0.34, 6)), pal.leather);
        tail.position.set(0, 0.36, -0.37);
        tail.rotation.x = -0.35;
        horseGroup.add(tail);

        // Caparison Barding
        const barding = new THREE.Mesh(this.regGeo(new THREE.BoxGeometry(0.32, 0.26, 0.45)), pal.cloth);
        barding.position.set(0, 0.41, 0);
        horseGroup.add(barding);
        const bardTrim = new THREE.Mesh(this.regGeo(new THREE.BoxGeometry(0.33, 0.04, 0.46)), pal.trim);
        bardTrim.position.set(0, 0.28, 0);
        horseGroup.add(bardTrim);

        // Neck + Mane + Armored Chamfron Head
        const neck = new THREE.Mesh(this.regGeo(new THREE.BoxGeometry(0.16, 0.36, 0.19)), pal.horseBody);
        neck.position.set(0, 0.67, 0.25);
        neck.rotation.x = 0.32;
        horseGroup.add(neck);
        const mane = new THREE.Mesh(this.regGeo(new THREE.BoxGeometry(0.05, 0.32, 0.1)), pal.leather);
        mane.position.set(0, 0.72, 0.17);
        mane.rotation.x = 0.32;
        horseGroup.add(mane);
        const head = new THREE.Mesh(this.regGeo(new THREE.BoxGeometry(0.15, 0.17, 0.33)), pal.armor);
        head.position.set(0, 0.84, 0.37);
        head.rotation.x = 0.28;
        horseGroup.add(head);
        const horn = new THREE.Mesh(this.regGeo(new THREE.ConeGeometry(0.05, 0.19, 6)), pal.trim);
        horn.position.set(0, 0.93, 0.43);
        horn.rotation.x = 0.3;
        horseGroup.add(horn);

        // Rider
        const rider = new THREE.Mesh(this.regGeo(new THREE.CylinderGeometry(0.135, 0.155, 0.35, 8)), pal.armor);
        rider.position.set(0, 0.75, -0.04);
        horseGroup.add(rider);
        const helm = new THREE.Mesh(this.regGeo(new THREE.CylinderGeometry(0.098, 0.112, 0.2, 8)), pal.armor);
        helm.position.set(0, 1.02, -0.04);
        horseGroup.add(helm);
        const plume = new THREE.Mesh(this.regGeo(new THREE.ConeGeometry(0.065, 0.28, 7)), pal.cloth);
        plume.position.set(0, 1.18, -0.11);
        plume.rotation.x = -0.55;
        horseGroup.add(plume);

        // Jousting Lance
        weaponPivot.position.set(0.21, 0.78, 0.04);
        const lance = new THREE.Mesh(this.regGeo(new THREE.ConeGeometry(0.046, 1.02, 8)), pal.trim);
        lance.rotation.x = Math.PI / 2 - 0.18;
        lance.position.set(0, 0.08, 0.38);
        weaponPivot.add(lance);
        const vamplate = new THREE.Mesh(this.regGeo(new THREE.ConeGeometry(0.1, 0.16, 8)), pal.armor);
        vamplate.rotation.x = Math.PI / 2 - 0.18;
        vamplate.position.set(0, 0.02, 0.04);
        weaponPivot.add(vamplate);
        horseGroup.add(weaponPivot);

        shieldPivot.position.set(-0.21, 0.75, 0.04);
        const shield = new THREE.Mesh(this.regGeo(new THREE.BoxGeometry(0.2, 0.32, 0.04)), pal.shieldFace);
        shieldPivot.add(shield);
        horseGroup.add(shieldPivot);
        break;
      }

      case 'b': {
        // War Arch-Mage / Bishop: Layered Robes, Gilded Mitre, Floating Rotating Arcane Crystal Staff
        const robe = new THREE.Mesh(this.regGeo(new THREE.ConeGeometry(0.28, 0.88, 12)), pal.cloth);
        robe.position.y = 0.44;
        body.add(robe);

        const mantle = new THREE.Mesh(this.regGeo(new THREE.CylinderGeometry(0.175, 0.25, 0.28, 10)), pal.armor);
        mantle.position.y = 0.68;
        body.add(mantle);

        const stole = new THREE.Mesh(this.regGeo(new THREE.BoxGeometry(0.095, 0.68, 0.045)), pal.trim);
        stole.position.set(0, 0.46, 0.2);
        body.add(stole);

        const head = new THREE.Mesh(this.regGeo(new THREE.SphereGeometry(0.115, 10, 10)), pal.armor);
        head.position.y = 0.9;
        body.add(head);

        const mitre = new THREE.Mesh(this.regGeo(new THREE.ConeGeometry(0.125, 0.35, 8)), pal.trim);
        mitre.position.y = 1.12;
        body.add(mitre);

        weaponPivot.position.set(0.25, 0.58, 0.08);
        const staff = new THREE.Mesh(this.regGeo(new THREE.CylinderGeometry(0.026, 0.032, 1.1, 8)), pal.leather);
        staff.position.y = 0.1;
        weaponPivot.add(staff);
        const ring = new THREE.Mesh(this.regGeo(new THREE.TorusGeometry(0.1, 0.024, 8, 16)), pal.trim);
        ring.position.y = 0.7;
        weaponPivot.add(ring);
        const orb = new THREE.Mesh(this.regGeo(new THREE.OctahedronGeometry(0.082, 1)), pal.glow);
        orb.position.y = 0.7;
        weaponPivot.add(orb);
        magicTip = orb;
        body.add(weaponPivot);
        break;
      }

      case 'q': {
        // War Sovereign Queen: Flared Armored Gown, Flowing Cape, 5-Spire Crown + Radiant Scepter
        const gown = new THREE.Mesh(this.regGeo(new THREE.ConeGeometry(0.33, 0.96, 14)), pal.cloth);
        gown.position.y = 0.48;
        body.add(gown);

        const corset = new THREE.Mesh(this.regGeo(new THREE.CylinderGeometry(0.155, 0.22, 0.44, 10)), pal.armor);
        corset.position.y = 0.74;
        body.add(corset);

        capeMesh = new THREE.Mesh(this.regGeo(new THREE.BoxGeometry(0.4, 0.88, 0.045)), pal.cloth);
        capeMesh.position.set(0, 0.56, -0.21);
        capeMesh.rotation.x = 0.16;
        body.add(capeMesh);

        const collar = new THREE.Mesh(this.regGeo(new THREE.CylinderGeometry(0.23, 0.145, 0.18, 10, 1, true)), pal.trim);
        collar.position.y = 0.97;
        body.add(collar);

        const head = new THREE.Mesh(this.regGeo(new THREE.SphereGeometry(0.118, 10, 10)), pal.armor);
        head.position.y = 1.05;
        body.add(head);

        const crownBand = new THREE.Mesh(this.regGeo(new THREE.CylinderGeometry(0.13, 0.115, 0.085, 10)), pal.trim);
        crownBand.position.y = 1.16;
        body.add(crownBand);
        const spireGeo = this.regGeo(new THREE.ConeGeometry(0.034, 0.16, 6));
        for (let i = 0; i < 5; i++) {
          const a = (i * Math.PI * 2) / 5;
          const sp = new THREE.Mesh(spireGeo, pal.trim);
          sp.position.set(Math.cos(a) * 0.105, 1.26, Math.sin(a) * 0.105);
          body.add(sp);
        }
        const gem = new THREE.Mesh(this.regGeo(new THREE.OctahedronGeometry(0.065, 0)), pal.glow);
        gem.position.y = 1.3;
        body.add(gem);

        weaponPivot.position.set(0.29, 0.7, 0.08);
        const shaft = new THREE.Mesh(this.regGeo(new THREE.CylinderGeometry(0.025, 0.03, 1.16, 8)), pal.trim);
        shaft.position.y = 0.14;
        weaponPivot.add(shaft);
        const crystal = new THREE.Mesh(this.regGeo(new THREE.OctahedronGeometry(0.108, 0)), pal.glow);
        crystal.position.y = 0.76;
        weaponPivot.add(crystal);
        magicTip = crystal;
        body.add(weaponPivot);
        break;
      }

      case 'k': {
        // War Monarch King: Heavy Plate Armor, Flowing Royal Cape, Cross Crown & Greatblade
        const legs = this.addLegs(body, pal, 0.33, 0.088);
        leftLeg = legs.left;
        rightLeg = legs.right;

        const chest = new THREE.Mesh(this.regGeo(new THREE.CylinderGeometry(0.22, 0.205, 0.5, 10)), pal.armor);
        chest.position.y = 0.58;
        body.add(chest);

        capeMesh = new THREE.Mesh(this.regGeo(new THREE.BoxGeometry(0.48, 0.92, 0.055)), pal.cloth);
        capeMesh.position.set(0, 0.54, -0.23);
        capeMesh.rotation.x = 0.14;
        body.add(capeMesh);

        for (const s of [-1, 1]) {
          const p = new THREE.Mesh(this.regGeo(new THREE.SphereGeometry(0.132, 10, 8)), pal.trim);
          p.position.set(s * 0.27, 0.76, 0);
          body.add(p);
        }

        const helm = new THREE.Mesh(this.regGeo(new THREE.CylinderGeometry(0.135, 0.145, 0.25, 10)), pal.armor);
        helm.position.y = 0.97;
        body.add(helm);
        const visor = new THREE.Mesh(this.regGeo(new THREE.BoxGeometry(0.2, 0.045, 0.11)), pal.leather);
        visor.position.set(0, 0.98, 0.115);
        body.add(visor);
        const crown = new THREE.Mesh(this.regGeo(new THREE.CylinderGeometry(0.155, 0.14, 0.105, 10)), pal.trim);
        crown.position.y = 1.13;
        body.add(crown);

        const crossV = new THREE.Mesh(this.regGeo(new THREE.BoxGeometry(0.058, 0.28, 0.058)), pal.trim);
        crossV.position.y = 1.31;
        body.add(crossV);
        const crossH = new THREE.Mesh(this.regGeo(new THREE.BoxGeometry(0.22, 0.058, 0.058)), pal.trim);
        crossH.position.y = 1.34;
        body.add(crossH);

        weaponPivot.position.set(0.31, 0.66, 0.08);
        const grip = new THREE.Mesh(this.regGeo(new THREE.CylinderGeometry(0.03, 0.03, 0.24, 6)), pal.leather);
        grip.position.y = 0.02;
        weaponPivot.add(grip);
        const guard = new THREE.Mesh(this.regGeo(new THREE.BoxGeometry(0.26, 0.048, 0.055)), pal.trim);
        guard.position.y = 0.15;
        weaponPivot.add(guard);
        const blade = new THREE.Mesh(this.regGeo(new THREE.BoxGeometry(0.085, 0.82, 0.03)), pal.steel);
        blade.position.y = 0.57;
        weaponPivot.add(blade);
        weaponPivot.rotation.x = 0.16;
        body.add(weaponPivot);
        break;
      }
    }

    root.rotation.y = color === 'w' ? Math.PI : 0;
    const bodyMeshes: { mesh: THREE.Mesh; origMat: THREE.Material | THREE.Material[] }[] = [];
    body.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        bodyMeshes.push({ mesh: child, origMat: child.material });
      }
    });

    const isRanged = type === 'b' || type === 'q' || type === 'r';
    const phaseOffset = Math.random() * Math.PI * 2;
    const defaultWeaponRotX = weaponPivot.rotation.x;

    return {
      root,
      type,
      color,
      isRanged,
      phaseOffset,

      updateIdle(totalTime: number) {
        const t = totalTime * 2.0 + phaseOffset;
        body.position.y = baseY + Math.sin(t) * 0.018;
        body.scale.y = 1 + Math.sin(t) * 0.012;
        weaponPivot.rotation.x = defaultWeaponRotX + Math.sin(t * 0.8) * 0.04;
        if (magicTip) {
          magicTip.rotation.y = totalTime * 2.1 + phaseOffset;
        }
        if (capeMesh) {
          capeMesh.rotation.x = 0.15 + Math.sin(totalTime * 2.6 + phaseOffset) * 0.06;
        }
      },

      updateMove(_progress: number, stridePhase: number) {
        const stride = Math.sin(stridePhase);
        body.position.y = baseY + Math.abs(stride) * (type === 'n' ? 0.22 : 0.11);
        body.rotation.x = type === 'n' ? 0 : 0.09;
        if (leftLeg && rightLeg) {
          leftLeg.rotation.x = stride * 0.62;
          rightLeg.rotation.x = -stride * 0.62;
        }
        if (horseGroup) {
          horseGroup.rotation.x = -Math.abs(stride) * 0.16;
        }
      },

      // 5-beat combat animation (guizang-game-skill: windup -> hold -> quartic strike -> followthrough -> recover)
      updateAttack(phase: AttackPhase, phaseT: number) {
        const t = THREE.MathUtils.clamp(phaseT, 0, 1);
        if (phase === 'windup') {
          const ease = 1 - Math.pow(1 - t, 2);
          weaponPivot.rotation.x = defaultWeaponRotX - ease * 1.25;
          body.rotation.x = -ease * 0.14;
          if (horseGroup) horseGroup.rotation.x = -ease * 0.44;
        } else if (phase === 'hold') {
          // Anticipation freeze + tiny tension tremble
          weaponPivot.rotation.x = defaultWeaponRotX - 1.25 - Math.sin(t * Math.PI) * 0.08;
          body.rotation.x = -0.14;
          if (horseGroup) horseGroup.rotation.x = -0.44;
        } else if (phase === 'strike') {
          // Quartic ease-out explosive snap!
          const quartOut = 1 - Math.pow(1 - t, 4);
          weaponPivot.rotation.x = defaultWeaponRotX - 1.25 + quartOut * 2.45;
          body.rotation.x = -0.14 + quartOut * 0.34;
          if (horseGroup) horseGroup.rotation.x = -0.44 + quartOut * 0.62;
        } else if (phase === 'followthrough') {
          const ease = Math.sin(t * Math.PI);
          weaponPivot.rotation.x = defaultWeaponRotX + 1.2 + ease * 0.15;
          body.rotation.x = 0.2 - t * 0.08;
          if (horseGroup) horseGroup.rotation.x = 0.18 * (1 - t);
        } else {
          // Recover smoothly back to combat idle
          weaponPivot.rotation.x = THREE.MathUtils.lerp(weaponPivot.rotation.x, defaultWeaponRotX, t);
          body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, 0, t);
          if (horseGroup) horseGroup.rotation.x = THREE.MathUtils.lerp(horseGroup.rotation.x, 0, t);
        }
      },

      resetPose() {
        body.position.y = baseY;
        body.scale.set(1, 1, 1);
        body.rotation.set(0, 0, 0);
        weaponPivot.rotation.x = defaultWeaponRotX;
        if (leftLeg) leftLeg.rotation.x = 0;
        if (rightLeg) rightLeg.rotation.x = 0;
        if (horseGroup) horseGroup.rotation.x = 0;
      },

      setHitFlash(active: boolean) {
        for (const item of bodyMeshes) {
          item.mesh.material = active ? pal.hitFlash : item.origMat;
        }
      },

      getStrikeOriginWorld(out: THREE.Vector3): THREE.Vector3 {
        if (magicTip) {
          magicTip.getWorldPosition(out);
          return out;
        }
        return out.copy(root.position).add(new THREE.Vector3(0, 0.85, 0));
      },

      dispose() {
        // Shared geometries and materials are owned by CitadelProceduralPieceFactory!
        // Individual rig instances only need removal from parent group.
      },
    };
  }

  private addLegs(
    parent: THREE.Group,
    pal: PbrFactionPalette,
    height: number,
    radius: number
  ): { left: THREE.Object3D; right: THREE.Object3D } {
    const geo = this.regGeo(new THREE.CylinderGeometry(radius, radius * 1.12, height, 8));
    const left = new THREE.Mesh(geo, pal.leather);
    left.position.set(-0.088, height / 2, 0);
    parent.add(left);
    const right = new THREE.Mesh(geo, pal.leather);
    right.position.set(0.088, height / 2, 0);
    parent.add(right);
    return { left, right };
  }

  dispose(): void {
    for (const g of this.sharedGeos) g.dispose();
    this.sharedGeos.length = 0;
    for (const pal of Object.values(this.palettes)) {
      Object.values(pal).forEach((m) => m.dispose());
    }
    for (const d of this.disposables) d.dispose();
  }
}
