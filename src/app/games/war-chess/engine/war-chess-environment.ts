import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { WarChessFxSystem } from './war-chess-fx';

export interface CitadelEnvironmentHandle {
  group: THREE.Group;
  update: (totalTime: number, dt: number) => void;
  dispose: () => void;
}

function createDeformedRockGeometry(radius: number, seed: number): THREE.BufferGeometry {
  const geo = new THREE.DodecahedronGeometry(radius, 1);
  const pos = geo.attributes['position'] as THREE.BufferAttribute;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n =
      Math.sin(v.x * 2.1 + seed) * 0.16 +
      Math.cos(v.y * 2.7 + seed * 1.3) * 0.14 +
      Math.sin(v.z * 1.9 - seed * 0.7) * 0.15;
    v.multiplyScalar(1 + n);
    // Slightly flatten bottom so rocks sit grounded
    if (v.y < 0) v.y *= 0.65;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();

  // Vertex colors: mossy highland olive on top, warm grey stone on sides, dark slate underneath
  const norm = geo.attributes['normal'] as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const topMoss = new THREE.Color('#667349');
  const midStone = new THREE.Color('#756c62');
  const darkCrevice = new THREE.Color('#3f3b38');
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const ny = norm.getY(i);
    if (ny > 0.45) {
      c.copy(midStone).lerp(topMoss, THREE.MathUtils.smoothstep(ny, 0.45, 0.9));
    } else {
      c.copy(darkCrevice).lerp(midStone, THREE.MathUtils.smoothstep(ny, -0.4, 0.45));
    }
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/**
 * Builds the upgraded world-taste Golden Hour Highland Citadel:
 * - Physical Sky shader + one-shot PMREM environment reflections
 * - Tight directional sun shadows + sky-tinted HemisphereLight + FogExp2
 * - Natural weathered battlements, corner pillars & deformed vertex-colored rock clusters
 * - Multi-layer hazy mountains, drifting soft clouds, circling hawks & sunlit dust motes
 */
export function buildCitadelPbrEnvironment(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  fx: WarChessFxSystem,
  isMobile: boolean
): CitadelEnvironmentHandle {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];

  // 1. Physical Sky + Sun Direction (Golden Hour: elevation 16°, azimuth 220°)
  const elevation = 16;
  const azimuth = 220;
  const sunDir = new THREE.Vector3().setFromSphericalCoords(
    1,
    THREE.MathUtils.degToRad(90 - elevation),
    THREE.MathUtils.degToRad(azimuth)
  );

  const sky = new Sky();
  sky.scale.setScalar(450);
  const skyUniforms = sky.material.uniforms;
  skyUniforms['rayleigh'].value = 1.85;
  skyUniforms['mieCoefficient'].value = 0.016;
  skyUniforms['mieDirectionalG'].value = 0.82;
  skyUniforms['sunPosition'].value.copy(sunDir);
  group.add(sky);

  // One-shot PMREM IBL Environment Reflection (zero per-frame cost!)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envSky = new Sky();
  envSky.scale.setScalar(100);
  const eu = envSky.material.uniforms;
  eu['rayleigh'].value = 1.85;
  eu['mieCoefficient'].value = 0.016;
  eu['mieDirectionalG'].value = 0.82;
  eu['sunPosition'].value.copy(sunDir);
  envScene.add(envSky);
  const envRT = pmrem.fromScene(envScene);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.52;
  pmrem.dispose();
  envSky.geometry.dispose();
  (envSky.material as THREE.Material).dispose();
  disposables.push(envRT, sky.geometry, sky.material as THREE.Material);

  // Atmospheric Golden Fog
  scene.fog = new THREE.FogExp2('#d7b795', 0.0105);

  // 2. PBR Lighting Rig (Sun + Sky/Ground Hemisphere + Subtle Cool Rim)
  const sun = new THREE.DirectionalLight('#ffd49a', 2.85);
  sun.position.copy(sunDir).multiplyScalar(28);
  sun.castShadow = true;
  const shadowSize = isMobile ? 1024 : 2048;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.camera.near = 6;
  sun.shadow.camera.far = 54;
  const s = 9.8;
  sun.shadow.camera.left = -s;
  sun.shadow.camera.right = s;
  sun.shadow.camera.top = s;
  sun.shadow.camera.bottom = -s;
  sun.shadow.bias = -0.00045;
  sun.shadow.normalBias = 0.024;
  group.add(sun);

  const hemi = new THREE.HemisphereLight('#a8ccf0', '#6e573e', 0.78);
  group.add(hemi);

  const rim = new THREE.DirectionalLight('#9bc4f2', 0.48);
  rim.position.set(16, 11, 14);
  group.add(rim);

  // 3. Citadel Courtyard Terrace & Highland Cliff Base
  const stoneMat = new THREE.MeshStandardMaterial({
    color: '#6e675e',
    roughness: 0.88,
    metalness: 0.05,
  });
  const trimStoneMat = new THREE.MeshStandardMaterial({
    color: '#81786d',
    roughness: 0.82,
    metalness: 0.06,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: '#282c34',
    roughness: 0.52,
    metalness: 0.78,
  });
  const bronzeMat = new THREE.MeshStandardMaterial({
    color: '#c49652',
    roughness: 0.3,
    metalness: 0.85,
  });
  const rockMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.04,
  });
  disposables.push(stoneMat, trimStoneMat, ironMat, bronzeMat, rockMat);

  const courtyardGeo = new THREE.CylinderGeometry(12.3, 13.6, 1.8, 12);
  const innerStepGeo = new THREE.CylinderGeometry(8.6, 9.2, 0.24, 12);
  const cliffGeo = new THREE.CylinderGeometry(14.2, 26, 14, 14);
  disposables.push(courtyardGeo, innerStepGeo, cliffGeo);

  const courtyard = new THREE.Mesh(courtyardGeo, stoneMat);
  courtyard.position.y = -1.18;
  courtyard.receiveShadow = true;
  group.add(courtyard);

  const innerStep = new THREE.Mesh(innerStepGeo, trimStoneMat);
  innerStep.position.y = -0.32;
  innerStep.receiveShadow = true;
  group.add(innerStep);

  const cliff = new THREE.Mesh(cliffGeo, new THREE.MeshStandardMaterial({ color: '#534c44', roughness: 0.95 }));
  cliff.position.y = -8.6;
  group.add(cliff);

  // 4. Natural Weathered Battlements (varied heights, broken gaps, 4 sturdy watch pillars)
  const wallBaseGeo = new THREE.BoxGeometry(1.75, 0.65, 0.62);
  const merlonGeo = new THREE.BoxGeometry(0.88, 0.68, 0.58);
  const pillarGeo = new THREE.CylinderGeometry(0.72, 0.86, 2.35, 8);
  const pillarCapGeo = new THREE.CylinderGeometry(0.92, 0.78, 0.28, 8);
  disposables.push(wallBaseGeo, merlonGeo, pillarGeo, pillarCapGeo);

  const wallRingR = 11.1;
  for (let i = 0; i < 16; i++) {
    // Leave 4 openings for watch pillars
    if (i % 4 === 2) continue;
    const angle = (i * Math.PI * 2) / 16;
    const wx = Math.cos(angle) * wallRingR;
    const wz = Math.sin(angle) * wallRingR;
    const rotY = -angle + Math.PI / 2;

    const baseWall = new THREE.Mesh(wallBaseGeo, stoneMat);
    baseWall.position.set(wx, -0.02, wz);
    baseWall.rotation.y = rotY;
    baseWall.castShadow = true;
    baseWall.receiveShadow = true;
    group.add(baseWall);

    // Asymmetric weathered merlons (some slightly chipped/lower)
    const merlonH = 0.75 + ((i * 3) % 4) * 0.14;
    const merlon = new THREE.Mesh(merlonGeo, trimStoneMat);
    merlon.scale.set(1, merlonH, 1);
    merlon.position.set(wx, 0.34 + (merlonH * 0.34) * 0.5, wz);
    merlon.rotation.y = rotY + ((i % 3) - 1) * 0.03;
    merlon.castShadow = true;
    merlon.receiveShadow = true;
    group.add(merlon);
  }

  // 4 Corner Watch Pillars
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2 + Math.PI / 4;
    const px = Math.cos(angle) * 11.2;
    const pz = Math.sin(angle) * 11.2;
    const pillar = new THREE.Mesh(pillarGeo, trimStoneMat);
    pillar.position.set(px, 0.75, pz);
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    group.add(pillar);

    const cap = new THREE.Mesh(pillarCapGeo, stoneMat);
    cap.position.set(px, 2.02, pz);
    cap.castShadow = true;
    group.add(cap);
  }

  // 5. Natural Low-Poly Rock Clusters (Vertex-colored moss & highland stone)
  const rockGeoA = createDeformedRockGeometry(1.15, 3.1);
  const rockGeoB = createDeformedRockGeometry(0.75, 7.4);
  disposables.push(rockGeoA, rockGeoB);

  const rockPlacements: [number, number, number, number, boolean][] = [
    [-9.2, -0.15, -7.8, 1.15, true],
    [-8.1, -0.22, -8.8, 0.78, false],
    [9.4, -0.12, -7.4, 1.25, true],
    [10.2, -0.25, -6.2, 0.72, false],
    [-9.6, -0.18, 7.6, 1.05, true],
    [9.1, -0.18, 8.2, 1.1, true],
    [8.2, -0.26, 9.1, 0.68, false],
    [-10.4, -0.2, 1.5, 0.85, false],
    [10.5, -0.2, -1.2, 0.9, false],
  ];
  rockPlacements.forEach(([rx, ry, rz, sc, isBig], idx) => {
    const rock = new THREE.Mesh(isBig ? rockGeoA : rockGeoB, rockMat);
    rock.position.set(rx, ry, rz);
    rock.scale.set(sc * 1.15, sc * 0.82, sc);
    rock.rotation.set(0, idx * 1.3, 0);
    rock.castShadow = true;
    rock.receiveShadow = true;
    group.add(rock);
  });

  // 6. 4 Iron Brazier Stands + Dynamic Animated Fire (via WarChessFxSystem)
  const brazierStandGeo = new THREE.CylinderGeometry(0.24, 0.4, 1.32, 8);
  const brazierBowlGeo = new THREE.CylinderGeometry(0.56, 0.24, 0.36, 10);
  const brazierRingGeo = new THREE.TorusGeometry(0.52, 0.04, 6, 16);
  disposables.push(brazierStandGeo, brazierBowlGeo, brazierRingGeo);

  const brazierCoords: [number, number][] = [
    [-6.4, -6.4],
    [6.4, -6.4],
    [-6.4, 6.4],
    [6.4, 6.4],
  ];
  brazierCoords.forEach(([bx, bz], idx) => {
    const stand = new THREE.Mesh(brazierStandGeo, ironMat);
    stand.position.set(bx, 0.38, bz);
    stand.castShadow = true;
    group.add(stand);

    const bowl = new THREE.Mesh(brazierBowlGeo, ironMat);
    bowl.position.set(bx, 1.14, bz);
    bowl.castShadow = true;
    group.add(bowl);

    const ring = new THREE.Mesh(brazierRingGeo, bronzeMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(bx, 1.28, bz);
    group.add(ring);

    // On mobile, enable 2 diagonal point lights instead of 4 to save fragment shader cost
    const enablePointLight = !isMobile || idx % 2 === 0;
    fx.addTorchFire(bx, 1.34, bz, enablePointLight);
  });

  // 7. 4 War Banners with Gentle Wind Wave
  const banners: { mesh: THREE.Mesh; phase: number }[] = [];
  const poleGeo = new THREE.CylinderGeometry(0.055, 0.075, 4.7, 8);
  const finialGeo = new THREE.OctahedronGeometry(0.15, 0);
  const bannerGeo = new THREE.PlaneGeometry(0.92, 2.05, 4, 8);
  disposables.push(poleGeo, finialGeo, bannerGeo);

  const bannerDefs = [
    { x: -6.8, z: 3.4, color: '#214e9c' },
    { x: 6.8, z: 3.4, color: '#214e9c' },
    { x: -6.8, z: -3.4, color: '#9c1b22' },
    { x: 6.8, z: -3.4, color: '#9c1b22' },
  ];
  bannerDefs.forEach((b, idx) => {
    const pole = new THREE.Mesh(poleGeo, ironMat);
    pole.position.set(b.x, 2.0, b.z);
    pole.castShadow = true;
    group.add(pole);

    const finial = new THREE.Mesh(finialGeo, bronzeMat);
    finial.position.set(b.x, 4.45, b.z);
    group.add(finial);

    const clothMat = new THREE.MeshStandardMaterial({
      color: b.color,
      roughness: 0.78,
      metalness: 0.06,
      side: THREE.DoubleSide,
    });
    disposables.push(clothMat);
    const cloth = new THREE.Mesh(bannerGeo, clothMat);
    cloth.position.set(b.x + (b.x > 0 ? -0.5 : 0.5), 3.1, b.z);
    cloth.castShadow = true;
    group.add(cloth);
    banners.push({ mesh: cloth, phase: idx * 1.5 });
  });

  // 8. Multi-layered Distant Highland Mountains (fading progressively into golden mist)
  const nearRidgeMat = new THREE.MeshStandardMaterial({ color: '#586270', roughness: 0.96 });
  const farRidgeMat = new THREE.MeshStandardMaterial({ color: '#7b8796', roughness: 0.98 });
  disposables.push(nearRidgeMat, farRidgeMat);

  const ridgeGeo = new THREE.ConeGeometry(1, 1, 7);
  disposables.push(ridgeGeo);
  for (let i = 0; i < 22; i++) {
    const isFar = i >= 12;
    const angle = (i * Math.PI * 2) / (isFar ? 10 : 12) + (isFar ? 0.35 : 0.1);
    const dist = isFar ? 72 + (i % 3) * 14 : 42 + (i % 3) * 9;
    const height = isFar ? 24 + ((i * 7) % 18) : 14 + ((i * 5) % 12);
    const radius = isFar ? 20 + ((i * 3) % 10) : 13 + ((i * 4) % 7);

    const peak = new THREE.Mesh(ridgeGeo, isFar ? farRidgeMat : nearRidgeMat);
    peak.scale.set(radius, height, radius);
    peak.position.set(Math.cos(angle) * dist, height * 0.32 - 10, Math.sin(angle) * dist);
    peak.rotation.y = i * 1.1;
    group.add(peak);
  }

  // 9. Soft Drifting Highland Clouds
  const clouds: { group: THREE.Group; speed: number; angle: number; radius: number }[] = [];
  const cloudMat = new THREE.MeshStandardMaterial({
    color: '#ffe9d1',
    roughness: 1.0,
    metalness: 0,
    transparent: true,
    opacity: 0.55,
  });
  const puffGeo = new THREE.DodecahedronGeometry(1, 1);
  disposables.push(cloudMat, puffGeo);

  for (let i = 0; i < 5; i++) {
    const cg = new THREE.Group();
    const puffs = [
      [0, 0, 0, 3.8, 1.3, 2.2],
      [2.8, -0.2, 0.4, 2.6, 1.0, 1.8],
      [-2.5, -0.3, -0.3, 2.8, 1.1, 1.9],
    ];
    for (const [px, py, pz, sx, sy, sz] of puffs) {
      const m = new THREE.Mesh(puffGeo, cloudMat);
      m.position.set(px, py, pz);
      m.scale.set(sx, sy, sz);
      cg.add(m);
    }
    const angle = (i * Math.PI * 2) / 5 + 0.4;
    const radius = 56 + (i % 2) * 18;
    cg.position.set(Math.cos(angle) * radius, 17 + (i % 3) * 4, Math.sin(angle) * radius);
    group.add(cg);
    clouds.push({ group: cg, speed: 0.012 + (i % 3) * 0.004, angle, radius });
  }

  // 10. Circling Distant Hawks (3 tiny gliding V-wing silhouettes for LIFE!)
  const hawks: { group: THREE.Group; leftW: THREE.Mesh; rightW: THREE.Mesh; angle: number; radius: number; y: number; speed: number }[] = [];
  const wingGeo = new THREE.BoxGeometry(0.42, 0.03, 0.16);
  const birdMat = new THREE.MeshBasicMaterial({ color: '#2b2422' });
  disposables.push(wingGeo, birdMat);

  for (let i = 0; i < 3; i++) {
    const bg = new THREE.Group();
    const leftW = new THREE.Mesh(wingGeo, birdMat);
    leftW.position.x = -0.2;
    const rightW = new THREE.Mesh(wingGeo, birdMat);
    rightW.position.x = 0.2;
    bg.add(leftW, rightW);
    group.add(bg);
    hawks.push({
      group: bg,
      leftW,
      rightW,
      angle: i * 2.1,
      radius: 17 + i * 4.5,
      y: 8.5 + i * 2.2,
      speed: 0.18 + i * 0.03,
    });
  }

  // 11. Golden Afternoon Sunlit Dust Motes
  const moteCount = isMobile ? 48 : 85;
  const motePositions = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    motePositions[i * 3] = (Math.random() - 0.5) * 18;
    motePositions[i * 3 + 1] = 0.5 + Math.random() * 6.5;
    motePositions[i * 3 + 2] = (Math.random() - 0.5) * 18;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  const moteMat = new THREE.PointsMaterial({
    color: '#ffe6b0',
    size: 0.085,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  group.add(motes);
  disposables.push(moteGeo, moteMat);

  scene.add(group);

  return {
    group,
    update: (totalTime: number, dt: number) => {
      // Banners waving
      for (const b of banners) {
        b.mesh.rotation.y = Math.sin(totalTime * 2.3 + b.phase) * 0.16;
        b.mesh.rotation.z = Math.cos(totalTime * 1.7 + b.phase) * 0.045;
      }

      // Drifting clouds
      for (const c of clouds) {
        c.angle += dt * c.speed;
        c.group.position.x = Math.cos(c.angle) * c.radius;
        c.group.position.z = Math.sin(c.angle) * c.radius;
        c.group.lookAt(0, c.group.position.y, 0);
      }

      // Circling hawks
      for (const h of hawks) {
        h.angle += dt * h.speed;
        const nx = Math.cos(h.angle) * h.radius;
        const nz = Math.sin(h.angle) * h.radius;
        h.group.position.set(nx, h.y + Math.sin(totalTime * 0.9 + h.angle) * 0.4, nz);
        h.group.rotation.y = -h.angle;
        const flap = Math.sin(totalTime * 5.2 + h.angle * 2) * 0.28;
        h.leftW.rotation.z = flap;
        h.rightW.rotation.z = -flap;
      }

      // Drifting golden dust motes
      const attr = moteGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i++) {
        let y = attr.getY(i) + dt * 0.15;
        let x = attr.getX(i) + Math.sin(totalTime * 0.45 + i) * dt * 0.07;
        if (y > 7.2) y = 0.5;
        if (x > 9) x = -9;
        attr.setXYZ(i, x, y, attr.getZ(i));
      }
      attr.needsUpdate = true;
    },
    dispose: () => {
      scene.remove(group);
      scene.environment = null;
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
}
