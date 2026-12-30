import * as THREE from 'three';

export interface CitadelBoardAssets {
  group: THREE.Group;
  dispose: () => void;
}

const FILES = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const;
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;

function makeNoise2D(seed: number): (x: number, y: number) => number {
  const hash = (ix: number, iy: number) => {
    const s = Math.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };
  return (x: number, y: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const a = hash(xi, yi);
    const b = hash(xi + 1, yi);
    const c = hash(xi, yi + 1);
    const d = hash(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}

function createStoneTileMaps(
  baseHex: string,
  veinHex: string,
  highlightHex: string,
  seed: number
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  colorCanvas.width = bumpCanvas.width = roughCanvas.width = size;
  colorCanvas.height = bumpCanvas.height = roughCanvas.height = size;

  const cCtx = colorCanvas.getContext('2d')!;
  const bCtx = bumpCanvas.getContext('2d')!;
  const rCtx = roughCanvas.getContext('2d')!;

  cCtx.fillStyle = baseHex;
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#8a8a8a';
  rCtx.fillRect(0, 0, size, size);

  const noise = makeNoise2D(seed);

  // Organic mineral clouds
  for (let i = 0; i < 140; i++) {
    const nx = noise(i * 0.37, seed) * size;
    const ny = noise(seed, i * 0.53) * size;
    const rad = 18 + (i % 42);
    cCtx.globalAlpha = 0.065;
    cCtx.fillStyle = i % 2 === 0 ? highlightHex : veinHex;
    cCtx.beginPath();
    cCtx.arc(nx, ny, rad, 0, Math.PI * 2);
    cCtx.fill();

    rCtx.globalAlpha = 0.09;
    rCtx.fillStyle = i % 2 === 0 ? '#686868' : '#b2b2b2';
    rCtx.beginPath();
    rCtx.arc(nx, ny, rad, 0, Math.PI * 2);
    rCtx.fill();
  }

  // Flowing marble/slate veins
  cCtx.globalAlpha = 0.22;
  cCtx.strokeStyle = veinHex;
  bCtx.globalAlpha = 0.25;
  bCtx.strokeStyle = '#555555';
  for (let v = 0; v < 7; v++) {
    cCtx.lineWidth = 1.4 + (v % 3) * 0.9;
    bCtx.lineWidth = cCtx.lineWidth;
    cCtx.beginPath();
    bCtx.beginPath();
    let x = (v * 78 + seed * 19) % size;
    let y = 0;
    cCtx.moveTo(x, y);
    bCtx.moveTo(x, y);
    for (let s = 1; s <= 12; s++) {
      x += Math.sin(s * 0.9 + v * 1.3 + seed) * 24;
      y = (s / 12) * size;
      cCtx.lineTo(x, y);
      bCtx.lineTo(x, y);
    }
    cCtx.stroke();
    bCtx.stroke();
  }

  // Crisp beveled tile rim for tactile edge catchlight
  cCtx.globalAlpha = 0.28;
  cCtx.strokeStyle = highlightHex;
  cCtx.lineWidth = 6;
  cCtx.strokeRect(4, 4, size - 8, size - 8);

  bCtx.globalAlpha = 0.5;
  bCtx.strokeStyle = '#cccccc';
  bCtx.lineWidth = 8;
  bCtx.strokeRect(4, 4, size - 8, size - 8);

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  return { map, bumpMap, roughnessMap };
}

function createOakWoodMaps(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const w = 512;
  const h = 256;
  const cCanvas = document.createElement('canvas');
  const bCanvas = document.createElement('canvas');
  cCanvas.width = bCanvas.width = w;
  cCanvas.height = bCanvas.height = h;
  const cCtx = cCanvas.getContext('2d')!;
  const bCtx = bCanvas.getContext('2d')!;

  cCtx.fillStyle = '#4a3120';
  cCtx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);

  // Rich oak grain fibers
  for (let y = 0; y < h; y += 2) {
    const wave = Math.sin(y * 0.14) * 10 + Math.cos(y * 0.05) * 6;
    cCtx.strokeStyle = y % 6 === 0 ? '#2f1d12' : '#63432b';
    cCtx.globalAlpha = y % 6 === 0 ? 0.34 : 0.22;
    cCtx.lineWidth = 1.6;
    cCtx.beginPath();
    cCtx.moveTo(0, y);
    cCtx.bezierCurveTo(w * 0.33, y + wave, w * 0.66, y - wave, w, y);
    cCtx.stroke();

    bCtx.strokeStyle = y % 6 === 0 ? '#5c5c5c' : '#9c9c9c';
    bCtx.globalAlpha = 0.28;
    bCtx.lineWidth = 1.4;
    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.bezierCurveTo(w * 0.33, y + wave, w * 0.66, y - wave, w, y);
    bCtx.stroke();
  }

  const map = new THREE.CanvasTexture(cCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 1);

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 1);
  return { map, bumpMap };
}

function createCoordinateStripTexture(labels: readonly string[]): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#e7c677';
  ctx.font = '700 44px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.7)';
  ctx.shadowBlur = 4;

  const cellW = canvas.width / labels.length;
  labels.forEach((lbl, idx) => {
    ctx.fillText(lbl, cellW * (idx + 0.5), canvas.height / 2);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Builds the upgraded 3-tier PBR War Chess board:
 * - High-contrast ivory marble (#efe6d5) & blue-slate basalt (#2a3340) InstancedMesh tiles
 * - Bronze grout bed showing between slightly beveled tiles
 * - Rich oak wood frame with etched gold A-H / 1-8 coordinates
 * - Carved stone plinth + 4 corner bronze bosses
 */
export function buildCitadelPbrBoard(tileSize: number): CitadelBoardAssets {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const boardSpan = tileSize * 8;

  // 1. Stone & Wood & Bronze Materials
  const lightMaps = createStoneTileMaps('#f2eadb', '#cfc0a5', '#fffdf8', 11);
  const darkMaps = createStoneTileMaps('#28313f', '#1a212c', '#475569', 29);
  const woodMaps = createOakWoodMaps();
  const stoneMaps = createStoneTileMaps('#6e665c', '#4e4740', '#8b8277', 47);

  disposables.push(
    lightMaps.map,
    lightMaps.bumpMap,
    lightMaps.roughnessMap,
    darkMaps.map,
    darkMaps.bumpMap,
    darkMaps.roughnessMap,
    woodMaps.map,
    woodMaps.bumpMap,
    stoneMaps.map,
    stoneMaps.bumpMap,
    stoneMaps.roughnessMap
  );

  const lightMat = new THREE.MeshStandardMaterial({
    map: lightMaps.map,
    bumpMap: lightMaps.bumpMap,
    bumpScale: 0.015,
    roughnessMap: lightMaps.roughnessMap,
    roughness: 0.36,
    metalness: 0.06,
    envMapIntensity: 0.85,
  });

  const darkMat = new THREE.MeshStandardMaterial({
    map: darkMaps.map,
    bumpMap: darkMaps.bumpMap,
    bumpScale: 0.022,
    roughnessMap: darkMaps.roughnessMap,
    roughness: 0.56,
    metalness: 0.14,
    envMapIntensity: 0.75,
  });

  const woodMat = new THREE.MeshStandardMaterial({
    map: woodMaps.map,
    bumpMap: woodMaps.bumpMap,
    bumpScale: 0.028,
    roughness: 0.48,
    metalness: 0.08,
    envMapIntensity: 0.65,
  });

  const bronzeMat = new THREE.MeshStandardMaterial({
    color: '#c49652',
    roughness: 0.28,
    metalness: 0.86,
    envMapIntensity: 1.15,
  });

  const groutMat = new THREE.MeshStandardMaterial({
    color: '#3a2c1c',
    roughness: 0.65,
    metalness: 0.4,
  });

  const plinthStoneMat = new THREE.MeshStandardMaterial({
    map: stoneMaps.map,
    bumpMap: stoneMaps.bumpMap,
    bumpScale: 0.04,
    roughness: 0.82,
    metalness: 0.05,
  });

  disposables.push(lightMat, darkMat, woodMat, bronzeMat, groutMat, plinthStoneMat);

  // 2. Tier 3 (Bottom): Carved Stone Plinth
  const plinthGeo = new THREE.BoxGeometry(boardSpan + 1.85, 0.46, boardSpan + 1.85);
  disposables.push(plinthGeo);
  const plinth = new THREE.Mesh(plinthGeo, plinthStoneMat);
  plinth.position.y = -0.34;
  plinth.receiveShadow = true;
  plinth.castShadow = true;
  group.add(plinth);

  // 3. Tier 2 (Middle): Rich Oak Wood Frame (kept below tile top y = +0.02)
  const woodGeo = new THREE.BoxGeometry(boardSpan + 1.15, 0.24, boardSpan + 1.15);
  disposables.push(woodGeo);
  const woodFrame = new THREE.Mesh(woodGeo, woodMat);
  woodFrame.position.y = -0.14;
  woodFrame.receiveShadow = true;
  woodFrame.castShadow = true;
  group.add(woodFrame);

  // 4. Tier 1 (Inner): Raised Bronze Inlay Trim + Dark Bronze Grout Bed
  const bronzeBedGeo = new THREE.BoxGeometry(boardSpan + 0.24, 0.12, boardSpan + 0.24);
  disposables.push(bronzeBedGeo);
  const bronzeBed = new THREE.Mesh(bronzeBedGeo, bronzeMat);
  bronzeBed.position.y = -0.075;
  bronzeBed.receiveShadow = true;
  group.add(bronzeBed);

  const groutGeo = new THREE.BoxGeometry(boardSpan + 0.02, 0.11, boardSpan + 0.02);
  disposables.push(groutGeo);
  const groutBed = new THREE.Mesh(groutGeo, groutMat);
  groutBed.position.y = -0.05;
  groutBed.receiveShadow = true;
  group.add(groutBed);

  // 4 Ornate Corner Bronze Bosses
  const bossGeo = new THREE.CylinderGeometry(0.18, 0.22, 0.16, 8);
  const rivetGeo = new THREE.SphereGeometry(0.09, 10, 8);
  disposables.push(bossGeo, rivetGeo);
  const cornerOffset = boardSpan / 2 + 0.36;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const boss = new THREE.Mesh(bossGeo, bronzeMat);
      boss.position.set(sx * cornerOffset, -0.02, sz * cornerOffset);
      boss.castShadow = true;
      boss.receiveShadow = true;
      group.add(boss);

      const rivet = new THREE.Mesh(rivetGeo, bronzeMat);
      rivet.position.set(sx * cornerOffset, 0.07, sz * cornerOffset);
      group.add(rivet);
    }
  }

  // 5. Etched Gold Coordinates A-H and 1-8 on Oak Frame
  const fileTex = createCoordinateStripTexture(FILES);
  const fileRevTex = createCoordinateStripTexture([...FILES].reverse());
  const rankTex = createCoordinateStripTexture(RANKS);
  const rankRevTex = createCoordinateStripTexture([...RANKS].reverse());
  disposables.push(fileTex, fileRevTex, rankTex, rankRevTex);

  const stripGeo = new THREE.PlaneGeometry(boardSpan, 0.42);
  disposables.push(stripGeo);
  const labelDist = boardSpan / 2 + 0.34;
  const labelY = -0.015;

  const makeLabelStrip = (tex: THREE.CanvasTexture, x: number, z: number, rotZ: number) => {
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
    });
    disposables.push(mat);
    const mesh = new THREE.Mesh(stripGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = rotZ;
    mesh.position.set(x, labelY, z);
    group.add(mesh);
  };

  makeLabelStrip(fileTex, 0, labelDist, 0);
  makeLabelStrip(fileRevTex, 0, -labelDist, Math.PI);
  makeLabelStrip(rankRevTex, -labelDist, 0, Math.PI / 2);
  makeLabelStrip(rankTex, labelDist, 0, -Math.PI / 2);

  // 6. 64 High-Contrast Marble & Slate Tiles using 2 InstancedMeshes (2 draw calls total!)
  // Slightly smaller than tileSize (0.955) so bronze grout lines show crisply between tiles
  const tileGeo = new THREE.BoxGeometry(tileSize * 0.955, 0.12, tileSize * 0.955);
  disposables.push(tileGeo);

  const lightInst = new THREE.InstancedMesh(tileGeo, lightMat, 32);
  const darkInst = new THREE.InstancedMesh(tileGeo, darkMat, 32);
  lightInst.receiveShadow = true;
  darkInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  let lIdx = 0;
  let dIdx = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const x = (c - 3.5) * tileSize;
      const z = (r - 3.5) * tileSize;
      // Subtle ±0.002 height micro-variation for natural cut stone feel
      const jitterY = ((r * 7 + c * 13) % 5) * 0.0008;
      dummy.position.set(x, -0.04 + jitterY, z);
      dummy.updateMatrix();
      if ((r + c) % 2 === 0) {
        lightInst.setMatrixAt(lIdx++, dummy.matrix);
      } else {
        darkInst.setMatrixAt(dIdx++, dummy.matrix);
      }
    }
  }
  lightInst.instanceMatrix.needsUpdate = true;
  darkInst.instanceMatrix.needsUpdate = true;
  group.add(lightInst, darkInst);

  return {
    group,
    dispose: () => {
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
}
