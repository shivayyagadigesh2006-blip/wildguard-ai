import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, Compass, Eye, Radio } from 'lucide-react';
import { CORRIDOR_STATIONS } from '../data/wildlifeCatalog';
import type { CorridorStation } from '../types/wildlife';

// Pre-allocated scratch vectors for zero-GC render loop
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();

function groundHeightAt(x: number, z: number): number {
  const ridge = Math.sin(x * 0.14) * Math.cos(z * 0.14) * 1.45;
  const undulation = Math.sin(x * 0.32 + z * 0.22) * 0.45;
  const riverCut = -Math.exp(-Math.pow((x - z * 0.35) * 0.28, 2)) * 1.15;
  return ridge + undulation + riverCut;
}

function createTerrainTexture(): {
  colorMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  cCtx.fillStyle = '#143324';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 1800; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 2 + rand() * 8;
    const tone = rand();
    cCtx.fillStyle =
      tone > 0.65
        ? 'rgba(82, 107, 69, 0.28)'
        : tone > 0.3
        ? 'rgba(16, 42, 32, 0.35)'
        : 'rgba(129, 150, 106, 0.18)';
    cCtx.beginPath();
    cCtx.arc(x, y, r, 0, Math.PI * 2);
    cCtx.fill();

    const g = Math.floor(100 + tone * 110);
    bCtx.fillStyle = `rgba(${g},${g},${g},0.35)`;
    bCtx.beginPath();
    bCtx.arc(x, y, r * 0.8, 0, Math.PI * 2);
    bCtx.fill();
  }

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(6, 6);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(6, 6);

  return { colorMap, bumpMap };
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  grad.addColorStop(0, 'rgba(4, 10, 7, 0.72)');
  grad.addColorStop(0.55, 'rgba(4, 10, 7, 0.32)');
  grad.addColorStop(1, 'rgba(4, 10, 7, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

// Composite 3-12 part Sensor Tower (plinth, carbon mast, solar wing pair, dish, optical housing, beacon)
function buildSensorTower(
  station: CorridorStation,
  shadowTex: THREE.CanvasTexture
): { group: THREE.Group; beaconMat: THREE.MeshStandardMaterial } {
  const group = new THREE.Group();
  group.name = station.id;

  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0x35433b,
    roughness: 0.9,
    metalness: 0.05,
  });
  const mastMat = new THREE.MeshStandardMaterial({
    color: 0x1e2b24,
    roughness: 0.48,
    metalness: 0.65,
  });
  const solarMat = new THREE.MeshStandardMaterial({
    color: 0x19313d,
    roughness: 0.16,
    metalness: 0.78,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd6ac63,
    roughness: 0.28,
    metalness: 0.85,
  });
  const lensMat = new THREE.MeshStandardMaterial({
    color: 0x91c4a8,
    roughness: 0.08,
    metalness: 0.25,
    emissive: 0x294d3b,
    emissiveIntensity: 0.4,
  });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xd6ac63,
    roughness: 0.2,
    metalness: 0.3,
    emissive: 0xd6ac63,
    emissiveIntensity: 1.2,
  });

  // 1. Soft radial contact shadow plane at bottom center
  const contactShadow = new THREE.Mesh(
    new THREE.CircleGeometry(1.75, 24),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.6,
    })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.02;
  group.add(contactShadow);

  // 2. Stepped stone anchor plinth (bottom at y=0)
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.85, 0.42, 8), stoneMat);
  plinth.position.y = 0.21;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  // 3. Tapered carbon telemetry mast
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.17, 3.6, 12), mastMat);
  mast.position.y = 2.2;
  mast.castShadow = true;
  group.add(mast);

  // 4. Brass mounting collar
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.18, 12), brassMat);
  collar.position.y = 3.25;
  group.add(collar);

  // 5. Twin solar collector wings
  const solarFrame = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.05, 0.65), solarMat);
  solarFrame.position.set(0, 3.45, 0.15);
  solarFrame.rotation.x = 0.42;
  solarFrame.castShadow = true;
  group.add(solarFrame);

  // 6. Optical camera-trap housing
  const camBody = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 0.56), mastMat);
  camBody.position.set(0.24, 2.75, 0);
  camBody.castShadow = true;
  group.add(camBody);

  // 7. Optical lens barrel
  const camLens = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.16, 16), lensMat);
  camLens.rotation.x = Math.PI / 2;
  camLens.position.set(0.24, 2.75, 0.32);
  group.add(camLens);

  // 8. Parabolic acoustic dish (LatheGeometry)
  const dishPoints = [
    new THREE.Vector2(0.01, 0),
    new THREE.Vector2(0.18, 0.05),
    new THREE.Vector2(0.36, 0.16),
    new THREE.Vector2(0.44, 0.28),
  ];
  const dishGeo = new THREE.LatheGeometry(dishPoints, 20);
  const dish = new THREE.Mesh(dishGeo, brassMat);
  dish.position.set(-0.34, 2.95, 0.1);
  dish.rotation.x = Math.PI / 2.3;
  dish.rotation.z = 0.25;
  group.add(dish);

  // 9. Top beacon finial
  const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 1), beaconMat);
  beacon.position.y = 4.18;
  group.add(beacon);

  const [wx, , wz] = station.position;
  const wy = groundHeightAt(wx, wz);
  group.position.set(wx, wy, wz);
  return { group, beaconMat };
}

export function Habitat3DObservatory() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const [selectedStation, setSelectedStation] = useState<CorridorStation | null>(null);
  const [showCorridors, setShowCorridors] = useState(true);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  const cameraGoalRef = useRef<{
    pos: THREE.Vector3;
    target: THREE.Vector3;
    active: boolean;
  }>({
    pos: new THREE.Vector3(0, 13.5, 22),
    target: new THREE.Vector3(0, 1.2, 0),
    active: false,
  });
  const showCorridorsRef = useRef(showCorridors);
  const requestRenderRef = useRef<() => void>(() => {});

  useEffect(() => {
    showCorridorsRef.current = showCorridors;
    requestRenderRef.current();
  }, [showCorridors]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        (e.key === 'h' || e.key === 'H') &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
      ) {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    // Software WebGL check from renderer string
    const isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    const width = mount.clientWidth || 1280;
    const height = mount.clientHeight || 640;

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x091711);
    scene.fog = new THREE.FogExp2(0x091711, 0.022);

    if (!isSoftwareGl) {
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
      pmremGenerator.dispose();
    }

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.2, 160);
    camera.position.set(0, 13.5, 22);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI / 2.18;
    controls.minDistance = 7;
    controls.maxDistance = 36;
    controls.target.set(0, 1.2, 0);

    controls.addEventListener('start', () => {
      cameraGoalRef.current.active = false;
    });

    // Warm/cool contrast studio + forest lighting rig
    const hemiLight = new THREE.HemisphereLight(0x9bc4b5, 0x102a20, 0.85);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xffdfb0, 2.1);
    sunLight.position.set(18, 26, 14);
    sunLight.castShadow = !isSoftwareGl;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.left = -24;
    sunLight.shadow.camera.right = 24;
    sunLight.shadow.camera.top = 24;
    sunLight.shadow.camera.bottom = -24;
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 65;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.02;
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight(0x81966a, 0.65);
    rimLight.position.set(-16, 10, -18);
    scene.add(rimLight);

    // Procedural terrain with CanvasTexture color & bump maps
    const { colorMap, bumpMap } = createTerrainTexture();
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    colorMap.anisotropy = maxAniso;
    bumpMap.anisotropy = maxAniso;

    const terrainGeo = new THREE.PlaneGeometry(76, 76, 56, 56);
    terrainGeo.rotateX(-Math.PI / 2);
    const posAttr = terrainGeo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vz = posAttr.getZ(i);
      posAttr.setY(i, groundHeightAt(vx, vz));
    }
    terrainGeo.computeVertexNormals();

    const terrainMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: colorMap,
      bumpMap,
      bumpScale: 0.28,
      roughness: 0.92,
      metalness: 0.04,
    });
    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.receiveShadow = true;
    scene.add(terrainMesh);

    // Subtle river ribbon slightly offset above riverbed
    const riverPoints = [
      new THREE.Vector3(-12, groundHeightAt(-12, -18) + 0.08, -18),
      new THREE.Vector3(-3, groundHeightAt(-3, -6) + 0.08, -6),
      new THREE.Vector3(2, groundHeightAt(2, 6) + 0.08, 6),
      new THREE.Vector3(9, groundHeightAt(9, 22) + 0.08, 22),
    ];
    const riverCurve = new THREE.CatmullRomCurve3(riverPoints);
    const riverGeo = new THREE.TubeGeometry(riverCurve, 40, 1.35, 8, false);
    riverGeo.scale(1, 0.12, 1);
    const riverMat = new THREE.MeshPhysicalMaterial({
      color: 0x1e473a,
      roughness: 0.14,
      metalness: 0.15,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
    });
    const riverMesh = new THREE.Mesh(riverGeo, riverMat);
    riverMesh.position.y = -0.18;
    scene.add(riverMesh);

    // Instanced rainforest trees: multi-tier composite trunks + twin layered dark-emerald crowns
    const treeCount = 48;
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.36, 3.6, 7);
    trunkGeo.translate(0, 1.8, 0);
    const trunkMat = new THREE.MeshStandardMaterial({
      color: 0x2a2018,
      roughness: 0.95,
      metalness: 0.02,
      flatShading: true,
    });

    const lowerCrownGeo = new THREE.DodecahedronGeometry(1.65, 1);
    lowerCrownGeo.scale(1.25, 0.55, 1.25);
    lowerCrownGeo.translate(0, 3.85, 0);

    const upperCrownGeo = new THREE.DodecahedronGeometry(1.18, 1);
    upperCrownGeo.scale(1.15, 0.62, 1.15);
    upperCrownGeo.translate(0.2, 4.75, -0.15);

    const canopyMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.02,
      flatShading: true,
      envMapIntensity: 0.35,
    });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const lowerCrowns = new THREE.InstancedMesh(lowerCrownGeo, canopyMat, treeCount);
    const upperCrowns = new THREE.InstancedMesh(upperCrownGeo, canopyMat, treeCount);
    trunks.castShadow = !isSoftwareGl;
    lowerCrowns.castShadow = !isSoftwareGl;
    upperCrowns.castShadow = !isSoftwareGl;
    lowerCrowns.receiveShadow = true;
    upperCrowns.receiveShadow = true;

    let treeSeed = 9182;
    const treeRand = () => {
      treeSeed = (treeSeed * 16807) % 2147483647;
      return (treeSeed - 1) / 2147483646;
    };

    let placed = 0;
    let attempts = 0;
    while (placed < treeCount && attempts < 450) {
      attempts++;
      const angle = treeRand() * Math.PI * 2;
      const radius = 8 + treeRand() * 23;
      const tx = Math.cos(angle) * radius;
      const tz = Math.sin(angle) * radius;

      // Keep clearings around sensor stations and along their camera sightlines
      const nearStation = CORRIDOR_STATIONS.some(
        (s) =>
          Math.hypot(s.position[0] - tx, s.position[2] - tz) < 6.4 ||
          Math.hypot(s.cameraOffset[0] - tx, s.cameraOffset[2] - tz) < 5.5
      );
      if (nearStation || Math.abs(tx - tz * 0.35) < 3.0) continue;

      const ty = groundHeightAt(tx, tz);
      const s = 0.78 + treeRand() * 0.65;
      _vec3A.set(tx, ty - 0.15, tz);
      _quat.setFromAxisAngle(_vec3B.set(0, 1, 0), treeRand() * Math.PI * 2);
      _scale.set(s, s * (0.9 + treeRand() * 0.3), s);
      _mat4.compose(_vec3A, _quat, _scale);
      trunks.setMatrixAt(placed, _mat4);
      lowerCrowns.setMatrixAt(placed, _mat4);
      upperCrowns.setMatrixAt(placed, _mat4);

      const shade = 0.65 + treeRand() * 0.35;
      _color.setRGB(0.08 * shade, 0.22 * shade, 0.13 * shade);
      lowerCrowns.setColorAt(placed, _color);
      _color.setRGB(0.11 * shade, 0.28 * shade, 0.15 * shade);
      upperCrowns.setColorAt(placed, _color);
      placed++;
    }
    trunks.count = placed;
    lowerCrowns.count = placed;
    upperCrowns.count = placed;
    trunks.instanceMatrix.needsUpdate = true;
    lowerCrowns.instanceMatrix.needsUpdate = true;
    upperCrowns.instanceMatrix.needsUpdate = true;
    if (lowerCrowns.instanceColor) lowerCrowns.instanceColor.needsUpdate = true;
    if (upperCrowns.instanceColor) upperCrowns.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    lowerCrowns.computeBoundingSphere();
    upperCrowns.computeBoundingSphere();
    scene.add(trunks);
    scene.add(lowerCrowns);
    scene.add(upperCrowns);

    // Composite 3-12 part Sensor Towers
    const shadowTex = createContactShadowTexture();
    const beaconMats: THREE.MeshStandardMaterial[] = [];
    const towerMeshes: THREE.Object3D[] = [];
    for (const station of CORRIDOR_STATIONS) {
      const { group, beaconMat } = buildSensorTower(station, shadowTex);
      scene.add(group);
      beaconMats.push(beaconMat);
      towerMeshes.push(group);
    }

    // Wildlife corridor splines & animated bio-telemetry orbs
    const corridorGroup = new THREE.Group();
    const corridorCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-12, groundHeightAt(-12, -8) + 0.35, -8),
      new THREE.Vector3(-9, groundHeightAt(-9, -5) + 0.5, -5),
      new THREE.Vector3(-2, groundHeightAt(-2, 1) + 0.45, 1),
      new THREE.Vector3(2, groundHeightAt(2, 6) + 0.45, 6),
      new THREE.Vector3(10, groundHeightAt(10, -6) + 0.5, -6),
      new THREE.Vector3(14, groundHeightAt(14, -10) + 0.4, -10),
    ]);
    const corridorTubeGeo = new THREE.TubeGeometry(corridorCurve, 64, 0.08, 8, false);
    const corridorTubeMat = new THREE.MeshStandardMaterial({
      color: 0xd6ac63,
      emissive: 0xd6ac63,
      emissiveIntensity: 0.7,
      roughness: 0.3,
      metalness: 0.4,
    });
    const corridorMesh = new THREE.Mesh(corridorTubeGeo, corridorTubeMat);
    corridorGroup.add(corridorMesh);

    const trackerGroup = new THREE.Group();
    const trackerCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.28, 1),
      new THREE.MeshStandardMaterial({
        color: 0xfafaf5,
        emissive: 0xd6ac63,
        emissiveIntensity: 1.4,
        roughness: 0.15,
      })
    );
    const trackerRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.45, 0.04, 8, 24),
      new THREE.MeshStandardMaterial({
        color: 0xd6ac63,
        roughness: 0.25,
        metalness: 0.8,
      })
    );
    trackerRing.rotation.x = Math.PI / 2;
    trackerGroup.add(trackerCore, trackerRing);
    corridorGroup.add(trackerGroup);
    scene.add(corridorGroup);

    // Pre-warm shaders on GPU
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Raycasting on tower click
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const handlePointerDown = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(towerMeshes, true);
      if (hits.length > 0) {
        let obj: THREE.Object3D | null = hits[0].object;
        while (obj && !obj.name) obj = obj.parent;
        const found = CORRIDOR_STATIONS.find((s) => s.id === obj?.name);
        if (found) {
          setSelectedStation(found);
          cameraGoalRef.current.pos.set(...found.cameraOffset);
          cameraGoalRef.current.target.set(
            found.position[0],
            groundHeightAt(found.position[0], found.position[2]) + 1.8,
            found.position[2]
          );
          cameraGoalRef.current.active = true;
          requestRenderRef.current();
        }
      }
    };
    renderer.domElement.addEventListener('pointerdown', handlePointerDown);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglUnavailable(true);
    };
    const handleContextRestored = () => {
      setWebglUnavailable(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    let frameId = 0;
    let disposed = false;
    const startMs = performance.now();
    let prevMs = startMs;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 120);
        }
      };
      frameId = window.setTimeout(poll, 10);
    }

    const tick = () => {
      if (disposed) return;
      const nowMs = performance.now();
      const dt = Math.min((nowMs - prevMs) / 1000, 0.05);
      const elapsed = (nowMs - startMs) / 1000;
      prevMs = nowMs;

      corridorGroup.visible = showCorridorsRef.current;

      if (showCorridorsRef.current) {
        const u = (elapsed * 0.065) % 1;
        corridorCurve.getPointAt(u, _vec3A);
        trackerGroup.position.copy(_vec3A);
        trackerGroup.position.y += 0.35 + Math.sin(elapsed * 2.4) * 0.08;
        trackerCore.rotation.y += dt * 1.4;
      }

      for (let i = 0; i < beaconMats.length; i++) {
        beaconMats[i].emissiveIntensity = 0.85 + Math.sin(elapsed * 2.2 + i * 1.3) * 0.35;
      }

      if (cameraGoalRef.current.active) {
        const alpha = isSoftwareGl ? 0.38 : 1 - Math.exp(-4.5 * dt);
        camera.position.lerp(cameraGoalRef.current.pos, alpha);
        controls.target.lerp(cameraGoalRef.current.target, alpha);
        if (camera.position.distanceTo(cameraGoalRef.current.pos) < 0.08) {
          camera.position.copy(cameraGoalRef.current.pos);
          controls.target.copy(cameraGoalRef.current.target);
          cameraGoalRef.current.active = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    requestRenderRef.current = () => {
      if (!disposed && !isSoftwareGl) {
        renderer.render(scene, camera);
      }
    };

    if (isSoftwareGl) {
      // Defer initial software-GL frame slightly so route click events settle immediately
      frameId = window.setTimeout(tick, 40);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    const handleResize = () => {
      if (!mount || disposed) return;
      const w = mount.clientWidth || 1280;
      const h = mount.clientHeight || 640;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      controls.dispose();
      terrainGeo.dispose();
      terrainMat.dispose();
      colorMap.dispose();
      bumpMap.dispose();
      riverGeo.dispose();
      riverMat.dispose();
      trunkGeo.dispose();
      trunkMat.dispose();
      lowerCrownGeo.dispose();
      upperCrownGeo.dispose();
      canopyMat.dispose();
      corridorTubeGeo.dispose();
      corridorTubeMat.dispose();
      shadowTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, []);

  const focusPreset = (station: CorridorStation | null) => {
    setSelectedStation(station);
    if (!station) {
      cameraGoalRef.current.pos.set(0, 13.5, 22);
      cameraGoalRef.current.target.set(0, 1.2, 0);
    } else {
      cameraGoalRef.current.pos.set(...station.cameraOffset);
      cameraGoalRef.current.target.set(
        station.position[0],
        groundHeightAt(station.position[0], station.position[2]) + 1.8,
        station.position[2]
      );
    }
    cameraGoalRef.current.active = true;
  };

  return (
    <section
      aria-label="Interactive 3D Rainforest Habitat Observatory"
      className="relative w-full h-[78vh] min-h-[560px] max-h-[860px] bg-[#091711] overflow-hidden border-y border-[#D7CEB8]/12"
    >
      {/* Isolated WebGL mount container */}
      <div
        ref={canvasMountRef}
        data-testid="habitat-3d-canvas-container"
        className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing"
      />

      {webglUnavailable && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#091711] text-[#D7CEB8] p-8 text-center">
          <Compass className="w-10 h-10 text-[#D6AC63] mb-4" />
          <h3 className="font-serif text-3xl text-[#FAFAF5] mb-2">
            3D Rainforest Sensor Terrain
          </h3>
          <p className="text-sm max-w-md">
            WebGL hardware acceleration is currently unavailable in this browser context.
          </p>
        </div>
      )}

      {/* Minimal top-left title overlay (solid/rgba without backdrop-filter over WebGL) */}
      <div className="pointer-events-none absolute top-6 left-6 lg:left-10 z-10 max-w-md">
        <div className="bg-[#091711]/90 border border-[#D7CEB8]/20 px-5 py-4">
          <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#D6AC63] mb-1">
            Spatial Habitat Topology · Interactive Terrain
          </p>
          <h3 className="font-serif text-2xl sm:text-3xl text-[#FAFAF5] leading-tight">
            Rainforest Bio-Telemetry Corridor
          </h3>
          {selectedStation ? (
            <p className="mt-2 text-xs text-[#D7CEB8] leading-relaxed">
              <span className="font-mono text-[#D6AC63]">{selectedStation.sectorCode}</span>{' '}
              — {selectedStation.name} ({selectedStation.elevationMeters}m):{' '}
              {selectedStation.notes}
            </p>
          ) : (
            <p className="mt-2 text-xs text-[#D7CEB8]/85">
              Orbit terrain or click a solar sensor tower to inspect corridor elevation.
            </p>
          )}
        </div>
      </div>

      {/* Collapsible Bottom Control Dock (solid/rgba surface, no backdrop-filter over WebGL) */}
      <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center w-[min(860px,94vw)]">
        <button
          type="button"
          onClick={() => setDockCollapsed((prev) => !prev)}
          aria-expanded={!dockCollapsed}
          className="inline-flex items-center gap-2 px-4 py-1.5 text-[11px] font-medium text-[#D7CEB8] bg-[#091711]/92 border border-b-0 border-[#D7CEB8]/20 hover:text-[#FAFAF5] transition-colors cursor-pointer"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5 text-[#D6AC63]" />
              <span>Show 3D Controls (H)</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5 text-[#D6AC63]" />
              <span>Hide Controls (H)</span>
            </>
          )}
        </button>

        {!dockCollapsed && (
          <div className="w-full bg-[#091711]/92 border border-[#D7CEB8]/20 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => focusPreset(null)}
                className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedStation === null
                    ? 'bg-[#D6AC63] text-[#091711]'
                    : 'bg-[#102A20] text-[#D7CEB8] hover:text-[#FAFAF5]'
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5" />
                  Reserve Overview
                </span>
              </button>

              {CORRIDOR_STATIONS.map((station) => {
                const active = selectedStation?.id === station.id;
                return (
                  <button
                    key={station.id}
                    type="button"
                    onClick={() => focusPreset(station)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#D6AC63] text-[#091711]'
                        : 'bg-[#102A20] text-[#D7CEB8] hover:text-[#FAFAF5]'
                    }`}
                  >
                    {station.sectorCode} · {station.speciesFocus.split(' ')[0]}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setShowCorridors((prev) => !prev)}
              className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium border rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showCorridors
                  ? 'border-[#D6AC63] text-[#D6AC63] bg-[#102A20]'
                  : 'border-[#D7CEB8]/25 text-[#D7CEB8] bg-transparent'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              <span>{showCorridors ? 'Corridor Trails On' : 'Corridor Trails Off'}</span>
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
