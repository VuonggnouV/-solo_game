import * as THREE from 'three';

export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type PieceColor = 'w' | 'b';

export interface WarriorRig {
  root: THREE.Group;
  body: THREE.Group;
  weaponPivot: THREE.Group;
  shieldPivot: THREE.Group;
  leftLeg: THREE.Object3D | null;
  rightLeg: THREE.Object3D | null;
  horseGroup: THREE.Group | null;
  magicTip: THREE.Object3D | null;
  baseY: number;
  type: PieceType;
  color: PieceColor;
  phaseOffset: number;
}

interface FactionPalette {
  armor: THREE.MeshStandardMaterial;
  trim: THREE.MeshStandardMaterial;
  cloth: THREE.MeshStandardMaterial;
  steel: THREE.MeshStandardMaterial;
  darkAccent: THREE.MeshStandardMaterial;
  glow: THREE.MeshStandardMaterial;
  horseBody: THREE.MeshStandardMaterial;
  pedestal: THREE.MeshStandardMaterial;
}

export class WarChessAssetFactory {
  private readonly palettes: Record<PieceColor, FactionPalette>;
  readonly lightTileMat: THREE.MeshStandardMaterial;
  readonly darkTileMat: THREE.MeshStandardMaterial;
  readonly stoneFrameMat: THREE.MeshStandardMaterial;
  readonly bronzeFrameMat: THREE.MeshStandardMaterial;

  constructor() {
    this.palettes = {
      w: this.createFactionPalette('w'),
      b: this.createFactionPalette('b'),
    };

    this.lightTileMat = new THREE.MeshStandardMaterial({
      map: this.createMarbleTexture('#e9e0cf', '#d5c7ae', '#f5efe2'),
      roughness: 0.42,
      metalness: 0.08,
    });

    this.darkTileMat = new THREE.MeshStandardMaterial({
      map: this.createMarbleTexture('#353b45', '#262b34', '#495260'),
      roughness: 0.5,
      metalness: 0.14,
    });

    this.stoneFrameMat = new THREE.MeshStandardMaterial({
      map: this.createMarbleTexture('#6d655b', '#564f47', '#82796e'),
      roughness: 0.82,
      metalness: 0.06,
    });

    this.bronzeFrameMat = new THREE.MeshStandardMaterial({
      color: '#b88b4a',
      roughness: 0.34,
      metalness: 0.78,
    });
  }

  private createFactionPalette(color: PieceColor): FactionPalette {
    if (color === 'w') {
      // Sunlit Silver-Gold Royal Kingdom
      return {
        armor: new THREE.MeshStandardMaterial({
          color: '#ebe6dc',
          roughness: 0.3,
          metalness: 0.58,
        }),
        trim: new THREE.MeshStandardMaterial({
          color: '#e5b94c',
          roughness: 0.24,
          metalness: 0.84,
        }),
        cloth: new THREE.MeshStandardMaterial({
          color: '#2556a8',
          roughness: 0.76,
          metalness: 0.06,
        }),
        steel: new THREE.MeshStandardMaterial({
          color: '#dce5f0',
          roughness: 0.2,
          metalness: 0.88,
        }),
        darkAccent: new THREE.MeshStandardMaterial({
          color: '#5a4a3a',
          roughness: 0.72,
          metalness: 0.15,
        }),
        glow: new THREE.MeshStandardMaterial({
          color: '#7dd3fc',
          emissive: '#38bdf8',
          emissiveIntensity: 1.6,
          roughness: 0.2,
          metalness: 0.1,
        }),
        horseBody: new THREE.MeshStandardMaterial({
          color: '#f2ece1',
          roughness: 0.62,
          metalness: 0.08,
        }),
        pedestal: new THREE.MeshStandardMaterial({
          color: '#dfd5c3',
          roughness: 0.45,
          metalness: 0.25,
        }),
      };
    }

    // Obsidian-Crimson Iron Legion (tuned for clear silhouette & specular contrast against dark basalt)
    return {
      armor: new THREE.MeshStandardMaterial({
        color: '#3a4152',
        roughness: 0.3,
        metalness: 0.72,
      }),
      trim: new THREE.MeshStandardMaterial({
        color: '#d89248',
        roughness: 0.28,
        metalness: 0.84,
      }),
      cloth: new THREE.MeshStandardMaterial({
        color: '#b8202a',
        roughness: 0.7,
        metalness: 0.08,
      }),
      steel: new THREE.MeshStandardMaterial({
        color: '#6b7280',
        roughness: 0.28,
        metalness: 0.86,
      }),
      darkAccent: new THREE.MeshStandardMaterial({
        color: '#191c24',
        roughness: 0.75,
        metalness: 0.2,
      }),
      glow: new THREE.MeshStandardMaterial({
        color: '#fb923c',
        emissive: '#ef4444',
        emissiveIntensity: 1.7,
        roughness: 0.2,
        metalness: 0.1,
      }),
      horseBody: new THREE.MeshStandardMaterial({
        color: '#252328',
        roughness: 0.64,
        metalness: 0.14,
      }),
      pedestal: new THREE.MeshStandardMaterial({
        color: '#2a2d36',
        roughness: 0.46,
        metalness: 0.38,
      }),
    };
  }

  private createMarbleTexture(baseHex: string, veinHex: string, specHex: string): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, 256, 256);

      // Subtle mottled stone patches
      for (let i = 0; i < 65; i++) {
        const x = (i * 53) % 256;
        const y = (i * 97) % 256;
        const r = 12 + (i % 24);
        ctx.fillStyle = i % 2 === 0 ? specHex : veinHex;
        ctx.globalAlpha = 0.08;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Delicate stone veins
      ctx.globalAlpha = 0.16;
      ctx.strokeStyle = veinHex;
      ctx.lineWidth = 1.6;
      for (let v = 0; v < 5; v++) {
        ctx.beginPath();
        let x = v * 55;
        let y = 0;
        ctx.moveTo(x, y);
        for (let s = 1; s <= 8; s++) {
          x += Math.sin(s * 1.4 + v) * 16;
          y = s * 32;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      // Crisp stone bevel border
      ctx.globalAlpha = 0.2;
      ctx.strokeStyle = specHex;
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, 252, 252);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  private enableShadows(obj: THREE.Object3D): void {
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
  }

  createWarrior(type: PieceType, color: PieceColor): WarriorRig {
    const pal = this.palettes[color];
    const root = new THREE.Group();
    const body = new THREE.Group();
    const weaponPivot = new THREE.Group();
    const shieldPivot = new THREE.Group();
    let leftLeg: THREE.Object3D | null = null;
    let rightLeg: THREE.Object3D | null = null;
    let horseGroup: THREE.Group | null = null;
    let magicTip: THREE.Object3D | null = null;

    // Ornate War-Base Pedestal with Faction Ring
    const baseRadius = type === 'k' || type === 'q' ? 0.42 : type === 'r' || type === 'n' ? 0.4 : 0.34;
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(baseRadius * 0.9, baseRadius, 0.14, 16),
      pal.pedestal
    );
    pedestal.position.y = 0.07;
    root.add(pedestal);

    const trimRing = new THREE.Mesh(
      new THREE.TorusGeometry(baseRadius * 0.93, 0.025, 8, 24),
      pal.trim
    );
    trimRing.rotation.x = Math.PI / 2;
    trimRing.position.y = 0.135;
    root.add(trimRing);

    body.position.y = 0.14;
    root.add(body);

    switch (type) {
      case 'p': {
        // Armored Foot Soldier with Heater Shield + Broadsword
        const legs = this.addHumanoidLegs(body, pal, 0.24, 0.065);
        leftLeg = legs.left;
        rightLeg = legs.right;

        // Torso cuirass
        const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.34, 8), pal.armor);
        torso.position.y = 0.41;
        body.add(torso);

        // Surcoat tabard
        const tabard = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.28, 0.24), pal.cloth);
        tabard.position.set(0, 0.35, 0.02);
        body.add(tabard);

        // Pauldrons
        for (const side of [-1, 1]) {
          const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), pal.armor);
          shoulder.position.set(side * 0.19, 0.54, 0);
          body.add(shoulder);
        }

        // Knight Sallet Helmet + Visor
        const helmet = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.12, 0.2, 10), pal.armor);
        helmet.position.y = 0.69;
        body.add(helmet);
        const dome = new THREE.Mesh(new THREE.SphereGeometry(0.105, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), pal.armor);
        dome.position.y = 0.79;
        body.add(dome);
        const visor = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.09), pal.darkAccent);
        visor.position.set(0, 0.7, 0.09);
        body.add(visor);
        const crest = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.1, 0.18), pal.cloth);
        crest.position.set(0, 0.87, -0.02);
        body.add(crest);

        // Right hand: Broadsword
        weaponPivot.position.set(0.22, 0.48, 0.04);
        const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.14, 6), pal.trim);
        hilt.position.y = 0.04;
        weaponPivot.add(hilt);
        const guard = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.035), pal.trim);
        guard.position.y = 0.11;
        weaponPivot.add(guard);
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.52, 0.02), pal.steel);
        blade.position.y = 0.38;
        weaponPivot.add(blade);
        weaponPivot.rotation.x = 0.25;
        body.add(weaponPivot);

        // Left hand: Heater Shield
        shieldPivot.position.set(-0.22, 0.44, 0.12);
        const shield = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.32, 0.04), pal.cloth);
        shieldPivot.add(shield);
        const shieldRim = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.35, 0.025), pal.trim);
        shieldRim.position.z = -0.01;
        shieldPivot.add(shieldRim);
        body.add(shieldPivot);
        break;
      }

      case 'r': {
        // War Siege Fortress / Armored Stone Rook Tower with Battlements & Cannon
        const towerBase = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.33, 0.82, 8), pal.armor);
        towerBase.position.y = 0.41;
        body.add(towerBase);

        // Vertical bronze ribs
        for (let i = 0; i < 4; i++) {
          const angle = (i * Math.PI) / 2 + Math.PI / 4;
          const rib = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.82, 0.08), pal.trim);
          rib.position.set(Math.cos(angle) * 0.29, 0.41, Math.sin(angle) * 0.29);
          rib.rotation.y = -angle;
          body.add(rib);
        }

        // Banner draped on front
        const banner = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.42, 0.03), pal.cloth);
        banner.position.set(0, 0.44, 0.31);
        body.add(banner);

        // Crown parapet + 6 merlons
        const parapet = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.3, 0.16, 8), pal.armor);
        parapet.position.y = 0.88;
        body.add(parapet);

        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI * 2) / 6;
          const merlon = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.16, 0.11), pal.armor);
          merlon.position.set(Math.cos(a) * 0.26, 1.03, Math.sin(a) * 0.26);
          merlon.rotation.y = -a;
          body.add(merlon);
        }

        // Siege Cannon / Brazier Core on top (weaponPivot)
        weaponPivot.position.set(0, 0.96, 0.05);
        const cannon = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.095, 0.46, 10), pal.darkAccent);
        cannon.rotation.x = Math.PI / 2 - 0.12;
        cannon.position.z = 0.16;
        weaponPivot.add(cannon);
        const muzzleRing = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.02, 8, 12), pal.trim);
        muzzleRing.position.set(0, 0.04, 0.38);
        weaponPivot.add(muzzleRing);
        const coreGlow = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), pal.glow);
        coreGlow.position.set(0, 0.04, 0.36);
        weaponPivot.add(coreGlow);
        magicTip = coreGlow;
        body.add(weaponPivot);
        break;
      }

      case 'n': {
        // Armored Cavalry Knight on Warhorse with Lance!
        horseGroup = new THREE.Group();
        body.add(horseGroup);

        // Horse legs
        const legPositions: [number, number][] = [
          [-0.12, 0.22],
          [0.12, 0.22],
          [-0.12, -0.22],
          [0.12, -0.22],
        ];
        legPositions.forEach(([lx, lz], idx) => {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.34, 0.08), pal.horseBody);
          leg.position.set(lx, 0.17, lz);
          horseGroup!.add(leg);
          if (idx === 0) leftLeg = leg;
          if (idx === 1) rightLeg = leg;
        });

        // Horse torso & barding caparison
        const horseTorso = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.62), pal.horseBody);
        horseTorso.position.set(0, 0.44, 0);
        horseGroup.add(horseTorso);

        const caparison = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.24, 0.42), pal.cloth);
        caparison.position.set(0, 0.4, 0);
        horseGroup.add(caparison);

        // Horse neck + armored head
        const neck = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.34, 0.18), pal.horseBody);
        neck.position.set(0, 0.66, 0.24);
        neck.rotation.x = 0.32;
        horseGroup.add(neck);

        const head = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.16, 0.32), pal.armor);
        head.position.set(0, 0.82, 0.36);
        head.rotation.x = 0.28;
        horseGroup.add(head);

        const chamfron = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.18, 6), pal.trim);
        chamfron.position.set(0, 0.91, 0.42);
        chamfron.rotation.x = 0.3;
        horseGroup.add(chamfron);

        // Rider Knight seated on saddle
        const riderTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.34, 8), pal.armor);
        riderTorso.position.set(0, 0.74, -0.04);
        horseGroup.add(riderTorso);

        const riderHelm = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.11, 0.2, 8), pal.armor);
        riderHelm.position.set(0, 1.0, -0.04);
        horseGroup.add(riderHelm);

        const plume = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.24, 6), pal.cloth);
        plume.position.set(0, 1.15, -0.1);
        plume.rotation.x = -0.5;
        horseGroup.add(plume);

        // Jousting Lance (weaponPivot)
        weaponPivot.position.set(0.2, 0.76, 0.04);
        const lance = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.96, 8), pal.trim);
        lance.rotation.x = Math.PI / 2 - 0.18;
        lance.position.set(0, 0.08, 0.36);
        weaponPivot.add(lance);
        const vamplate = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.16, 8), pal.armor);
        vamplate.rotation.x = Math.PI / 2 - 0.18;
        vamplate.position.set(0, 0.02, 0.04);
        weaponPivot.add(vamplate);
        horseGroup.add(weaponPivot);

        // Kite shield on left
        shieldPivot.position.set(-0.2, 0.74, 0.04);
        const shield = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.3, 0.04), pal.cloth);
        shieldPivot.add(shield);
        horseGroup.add(shieldPivot);
        break;
      }

      case 'b': {
        // War Battle-Mage / Bishop with Tall Mitre & Glowing Arcane Staff
        const robe = new THREE.Mesh(new THREE.ConeGeometry(0.27, 0.84, 10), pal.cloth);
        robe.position.y = 0.42;
        body.add(robe);

        const mantle = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.24, 0.26, 10), pal.armor);
        mantle.position.y = 0.66;
        body.add(mantle);

        const stole = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.64, 0.04), pal.trim);
        stole.position.set(0, 0.45, 0.19);
        body.add(stole);

        const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), pal.armor);
        head.position.y = 0.88;
        body.add(head);

        // Tall Bishop Mitre
        const mitre = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.32, 8), pal.trim);
        mitre.position.y = 1.09;
        body.add(mitre);

        // Arcane Staff (weaponPivot)
        weaponPivot.position.set(0.24, 0.56, 0.08);
        const staffShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 1.05, 8), pal.darkAccent);
        staffShaft.position.y = 0.08;
        weaponPivot.add(staffShaft);
        const staffRing = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.022, 8, 16), pal.trim);
        staffRing.position.y = 0.66;
        weaponPivot.add(staffRing);
        const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 1), pal.glow);
        orb.position.y = 0.66;
        weaponPivot.add(orb);
        magicTip = orb;
        body.add(weaponPivot);
        break;
      }

      case 'q': {
        // War Queen — Tall Armored Sovereign with Flowing Cloak, Crown & Radiant Scepter-Blade
        const gown = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.92, 12), pal.cloth);
        gown.position.y = 0.46;
        body.add(gown);

        const corset = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.21, 0.42, 10), pal.armor);
        corset.position.y = 0.72;
        body.add(corset);

        // Royal Cape
        const cape = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.84, 0.05), pal.cloth);
        cape.position.set(0, 0.54, -0.2);
        cape.rotation.x = 0.14;
        body.add(cape);

        // High collar
        const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.14, 0.18, 10, 1, true), pal.trim);
        collar.position.y = 0.95;
        body.add(collar);

        const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 10), pal.armor);
        head.position.y = 1.03;
        body.add(head);

        // 5-Pointed Royal Crown
        const crownBand = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.11, 0.08, 10), pal.trim);
        crownBand.position.y = 1.13;
        body.add(crownBand);
        for (let i = 0; i < 5; i++) {
          const a = (i * Math.PI * 2) / 5;
          const spire = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.15, 6), pal.trim);
          spire.position.set(Math.cos(a) * 0.1, 1.23, Math.sin(a) * 0.1);
          body.add(spire);
        }
        const crownGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.06, 0), pal.glow);
        crownGem.position.y = 1.26;
        body.add(crownGem);

        // Radiant Scepter-Halberd (weaponPivot)
        weaponPivot.position.set(0.28, 0.68, 0.08);
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 1.12, 8), pal.trim);
        shaft.position.y = 0.12;
        weaponPivot.add(shaft);
        const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), pal.glow);
        crystal.position.y = 0.72;
        weaponPivot.add(crystal);
        magicTip = crystal;
        body.add(weaponPivot);
        break;
      }

      case 'k': {
        // War King — Heavy Plate Monarch with Greatsword, Royal Cloak & Cross Crown
        const legs = this.addHumanoidLegs(body, pal, 0.32, 0.085);
        leftLeg = legs.left;
        rightLeg = legs.right;

        const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.2, 0.48, 10), pal.armor);
        chest.position.y = 0.56;
        body.add(chest);

        const cape = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.88, 0.06), pal.cloth);
        cape.position.set(0, 0.52, -0.22);
        cape.rotation.x = 0.12;
        body.add(cape);

        // Heavy gilded pauldrons
        for (const side of [-1, 1]) {
          const p = new THREE.Mesh(new THREE.SphereGeometry(0.125, 10, 8), pal.trim);
          p.position.set(side * 0.26, 0.74, 0);
          body.add(p);
        }

        // Greathelm + Crown + Cross
        const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.14, 0.24, 10), pal.armor);
        helm.position.y = 0.94;
        body.add(helm);

        const visor = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.045, 0.11), pal.darkAccent);
        visor.position.set(0, 0.95, 0.11);
        body.add(visor);

        const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.135, 0.1, 10), pal.trim);
        crown.position.y = 1.1;
        body.add(crown);

        // Iconic King Cross Finial
        const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.26, 0.055), pal.trim);
        crossV.position.y = 1.27;
        body.add(crossV);
        const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.055, 0.055), pal.trim);
        crossH.position.y = 1.3;
        body.add(crossH);

        // Royal Greatsword (weaponPivot)
        weaponPivot.position.set(0.3, 0.64, 0.08);
        const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.22, 6), pal.darkAccent);
        grip.position.y = 0.02;
        weaponPivot.add(grip);
        const crossguard = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.045, 0.05), pal.trim);
        crossguard.position.y = 0.14;
        weaponPivot.add(crossguard);
        const greatsword = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.78, 0.028), pal.steel);
        greatsword.position.y = 0.54;
        weaponPivot.add(greatsword);
        weaponPivot.rotation.x = 0.18;
        body.add(weaponPivot);
        break;
      }
    }

    // Orient White facing -Z (toward rank 8), Black facing +Z (toward rank 1)
    root.rotation.y = color === 'w' ? Math.PI : 0;
    this.enableShadows(root);

    return {
      root,
      body,
      weaponPivot,
      shieldPivot,
      leftLeg,
      rightLeg,
      horseGroup,
      magicTip,
      baseY: 0.14,
      type,
      color,
      phaseOffset: Math.random() * Math.PI * 2,
    };
  }

  private addHumanoidLegs(
    parent: THREE.Group,
    pal: FactionPalette,
    height: number,
    radius: number
  ): { left: THREE.Object3D; right: THREE.Object3D } {
    const left = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.1, height, 8), pal.darkAccent);
    left.position.set(-0.085, height / 2, 0);
    parent.add(left);

    const right = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.1, height, 8), pal.darkAccent);
    right.position.set(0.085, height / 2, 0);
    parent.add(right);

    return { left, right };
  }

  dispose(): void {
    for (const pal of Object.values(this.palettes)) {
      Object.values(pal).forEach((m) => m.dispose());
    }
    this.lightTileMat.map?.dispose();
    this.lightTileMat.dispose();
    this.darkTileMat.map?.dispose();
    this.darkTileMat.dispose();
    this.stoneFrameMat.map?.dispose();
    this.stoneFrameMat.dispose();
    this.bronzeFrameMat.dispose();
  }
}
