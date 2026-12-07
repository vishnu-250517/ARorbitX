import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/* ============================================================================
 * Constants & Satellite Catalog
 * ========================================================================== */
const EARTH_RADIUS_KM = 6371.0;
const MU_EARTH_KM3_S2 = 398600.4418;
const EARTH_ROTATION_RAD_PER_SEC = (2 * Math.PI) / 86164.0905;
const BASE_SIM_SPEED_SEC_PER_SEC = 140; // Smooth real-time visual motion at 1.0x

const SATELLITE_CONFIGS = [
  {
    id: 'cubesat',
    name: 'Aether-3U CubeSat',
    shortName: 'CubeSat',
    orbitType: 'LEO',
    colorHex: '#38bdf8',
    colorInt: 0x38bdf8,
    semiMajorAxisKm: EARTH_RADIUS_KM + 700,
    eccentricity: 0.042,
    inclinationDeg: 51.6,
    raanDeg: 25,
    argPeriapsisDeg: 40,
    meanAnomaly0Deg: 15,
    modelUrl: null, // Optional './models/cubesat.glb'
    description:
      'A compact 3U nanosatellite on a slightly elliptical Low Earth Orbit. Its varying altitude visibly demonstrates Keplerian acceleration near perigee.'
  },
  {
    id: 'gps',
    name: 'GPS Block III (SV-08)',
    shortName: 'GPS Block III',
    orbitType: 'MEO',
    colorHex: '#f59e0b',
    colorInt: 0xf59e0b,
    semiMajorAxisKm: EARTH_RADIUS_KM + 20200,
    eccentricity: 0.012,
    inclinationDeg: 55.0,
    raanDeg: 145,
    argPeriapsisDeg: 85,
    meanAnomaly0Deg: 110,
    modelUrl: null, // Optional './models/gps.glb'
    description:
      'A next-generation Medium Earth Orbit navigation spacecraft broadcasting precision atomic-clock timing signals across a 12-hour orbital period.'
  },
  {
    id: 'hubble',
    name: 'AstroScope Space Telescope',
    shortName: 'Hubble',
    orbitType: 'LEO',
    colorHex: '#c084fc',
    colorInt: 0xc084fc,
    semiMajorAxisKm: EARTH_RADIUS_KM + 538,
    eccentricity: 0.008,
    inclinationDeg: 28.5,
    raanDeg: 220,
    argPeriapsisDeg: 15,
    meanAnomaly0Deg: 205,
    modelUrl: null, // Optional './models/hubble.glb'
    description:
      'A low-inclination orbital observatory positioned above Earth’s distorting atmosphere to capture deep-space ultraviolet and optical imagery.'
  },
  {
    id: 'starlink',
    name: 'OrbitalLink V2 Relay',
    shortName: 'Starlink',
    orbitType: 'LEO',
    colorHex: '#22d3ee',
    colorInt: 0x22d3ee,
    semiMajorAxisKm: EARTH_RADIUS_KM + 550,
    eccentricity: 0.002,
    inclinationDeg: 53.2,
    raanDeg: 300,
    argPeriapsisDeg: 120,
    meanAnomaly0Deg: 295,
    modelUrl: null, // Optional './models/starlink.glb'
    description:
      'A flat-panel broadband constellation relay utilizing phased-array Ka/Ku-band antennas and krypton Hall-effect ion propulsion.'
  },
  {
    id: 'iss',
    name: 'Horizon Orbital Station (ISS)',
    shortName: 'ISS',
    orbitType: 'LEO',
    colorHex: '#34d399',
    colorInt: 0x34d399,
    semiMajorAxisKm: EARTH_RADIUS_KM + 418,
    eccentricity: 0.003,
    inclinationDeg: 51.64,
    raanDeg: 85,
    argPeriapsisDeg: 200,
    meanAnomaly0Deg: 65,
    modelUrl: null, // Optional './models/iss.glb'
    description:
      'A modular crewed research laboratory in Low Earth Orbit completing ~15.5 orbits every day at roughly 7.66 km/s.'
  }
];

/* ============================================================================
 * Deterministic 3D Noise Utilities (Seamless Spherical Earth Generation)
 * ========================================================================== */
function hash3(ix, iy, iz) {
  let n = ix * 374761393 + iy * 668265263 + iz * 1274126177;
  n = (n ^ (n >> 13)) * 1274126177;
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function valueNoise3D(x, y, z) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);

  const fx = smoothstep(x - ix);
  const fy = smoothstep(y - iy);
  const fz = smoothstep(z - iz);

  const n000 = hash3(ix, iy, iz);
  const n100 = hash3(ix + 1, iy, iz);
  const n010 = hash3(ix, iy + 1, iz);
  const n110 = hash3(ix + 1, iy + 1, iz);
  const n001 = hash3(ix, iy, iz + 1);
  const n101 = hash3(ix + 1, iy, iz + 1);
  const n011 = hash3(ix, iy + 1, iz + 1);
  const n111 = hash3(ix + 1, iy + 1, iz + 1);

  const nx00 = lerp(n000, n100, fx);
  const nx10 = lerp(n010, n110, fx);
  const nx01 = lerp(n001, n101, fx);
  const nx11 = lerp(n011, n111, fx);

  const nxy0 = lerp(nx00, nx10, fy);
  const nxy1 = lerp(nx01, nx11, fy);

  return lerp(nxy0, nxy1, fz);
}

function fbm3D(x, y, z, octaves = 5) {
  let value = 0;
  let amplitude = 0.5;
  let frequency = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    value += amplitude * valueNoise3D(x * frequency, y * frequency, z * frequency);
    norm += amplitude;
    amplitude *= 0.5;
    frequency *= 2.07;
  }
  return value / norm;
}

function latLonToUnitVec(latDeg, lonDeg) {
  const lat = THREE.MathUtils.degToRad(latDeg);
  const lon = THREE.MathUtils.degToRad(lonDeg);
  const cosLat = Math.cos(lat);
  return new THREE.Vector3(
    cosLat * Math.sin(lon),
    Math.sin(lat),
    cosLat * Math.cos(lon)
  );
}

/* ============================================================================
 * Procedural Earth Texture Generator
 * ========================================================================== */
function generateEarthTextures(width = 1024, height = 512) {
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = width;
  albedoCanvas.height = height;
  const albedoCtx = albedoCanvas.getContext('2d');
  const albedoData = albedoCtx.createImageData(width, height);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = width;
  roughCanvas.height = height;
  const roughCtx = roughCanvas.getContext('2d');
  const roughData = roughCtx.createImageData(width, height);

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = width;
  bumpCanvas.height = height;
  const bumpCtx = bumpCanvas.getContext('2d');
  const bumpData = bumpCtx.createImageData(width, height);

  const cloudCanvas = document.createElement('canvas');
  cloudCanvas.width = width;
  cloudCanvas.height = height;
  const cloudCtx = cloudCanvas.getContext('2d');
  const cloudData = cloudCtx.createImageData(width, height);

  // Macro-continental seed lobes (broadly recognizable Earth landmasses)
  const continentLobes = [
    { v: latLonToUnitVec(45, -100), w: 0.42, r: 0.55 }, // North America
    { v: latLonToUnitVec(-15, -60), w: 0.42, r: 0.42 }, // South America
    { v: latLonToUnitVec(50, 20), w: 0.38, r: 0.48 },   // Europe
    { v: latLonToUnitVec(10, 22), w: 0.45, r: 0.50 },   // Africa
    { v: latLonToUnitVec(48, 88), w: 0.48, r: 0.68 },   // Asia
    { v: latLonToUnitVec(-24, 134), w: 0.36, r: 0.32 }, // Australia
    { v: latLonToUnitVec(-82, 0), w: 0.52, r: 0.44 }    // Antarctica
  ];

  const dir = new THREE.Vector3();

  for (let py = 0; py < height; py++) {
    const v = py / (height - 1);
    const phi = v * Math.PI; // 0 (North Pole) -> PI (South Pole)
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);
    const absLat = Math.abs(cosPhi);

    for (let px = 0; px < width; px++) {
      const u = px / (width - 1);
      // Match Three.js SphereGeometry UV convention
      const theta = u * Math.PI * 2;
      const sx = -Math.cos(theta) * sinPhi;
      const sy = cosPhi;
      const sz = Math.sin(theta) * sinPhi;
      dir.set(sx, sy, sz);

      // Compute continental mask
      let macro = 0;
      for (let i = 0; i < continentLobes.length; i++) {
        const lobe = continentLobes[i];
        const dot = Math.max(-1, Math.min(1, dir.dot(lobe.v)));
        const angle = Math.acos(dot);
        const contrib = Math.exp(-(angle * angle) / (lobe.r * lobe.r)) * lobe.w;
        if (contrib > macro) macro = contrib;
        else macro += contrib * 0.25;
      }

      const detail = fbm3D(sx * 2.8 + 11.3, sy * 2.8 - 4.1, sz * 2.8 + 7.7, 5);
      const ridge = 1.0 - Math.abs(fbm3D(sx * 6.5 - 2.1, sy * 6.5 + 9.4, sz * 6.5, 4) * 2.0 - 1.0);
      const elevation = macro + detail * 0.72 - 0.54;

      const idx = (py * width + px) * 4;

      let r = 0;
      let g = 0;
      let b = 0;
      let rough = 56; // Ocean roughness (~0.22)
      let bump = 0;

      // Polar ice cap factor with organic coastline noise
      const polarNoise = fbm3D(sx * 5.2 + 4.4, sy * 5.2 - 8.1, sz * 5.2 + 2.9, 4);
      const iceFactor = THREE.MathUtils.clamp((absLat - (0.87 - polarNoise * 0.12)) / 0.045, 0, 1);
      if (iceFactor > 0.5) {
        r = Math.round(lerp(205, 236, iceFactor));
        g = Math.round(lerp(220, 244, iceFactor));
        b = Math.round(lerp(235, 252, iceFactor));
        rough = 145;
        bump = 115;
      } else if (elevation < 0) {
        // Ocean bathymetry gradient
        const depth = Math.min(1, Math.abs(elevation) * 3.2);
        const shelf = Math.exp(-depth * 4.5);
        r = Math.round(lerp(8, 22, shelf));
        g = Math.round(lerp(30, 96, shelf));
        b = Math.round(lerp(72, 148, shelf));
        rough = Math.round(lerp(42, 68, shelf));
        bump = 24;
      } else {
        // Land biomes based on latitude, moisture noise, and elevation
        const moisture = fbm3D(sx * 4.1 + 31.2, sy * 4.1 + 15.6, sz * 4.1 - 12.0, 3);
        const hNorm = Math.min(1, elevation * 2.6 + ridge * 0.28);

        if (hNorm > 0.76) {
          // High mountain peaks / snowcaps
          const snow = Math.min(1, (hNorm - 0.76) * 4.0);
          r = Math.round(lerp(116, 225, snow));
          g = Math.round(lerp(112, 232, snow));
          b = Math.round(lerp(106, 240, snow));
        } else if (absLat < 0.48 && moisture < 0.45) {
          // Arid desert & savanna
          const arid = (0.45 - moisture) / 0.45;
          r = Math.round(lerp(122, 188, arid));
          g = Math.round(lerp(132, 156, arid));
          b = Math.round(lerp(74, 102, arid));
        } else if (absLat > 0.65) {
          // Boreal / tundra
          r = Math.round(lerp(66, 98, moisture));
          g = Math.round(lerp(92, 114, moisture));
          b = Math.round(lerp(70, 84, moisture));
        } else {
          // Temperate & tropical forests
          r = Math.round(lerp(34, 68, 1 - moisture));
          g = Math.round(lerp(86, 122, moisture));
          b = Math.round(lerp(44, 58, 1 - moisture));
        }

        rough = Math.round(lerp(195, 235, hNorm));
        bump = Math.round(lerp(75, 255, hNorm));
      }

      albedoData.data[idx] = r;
      albedoData.data[idx + 1] = g;
      albedoData.data[idx + 2] = b;
      albedoData.data[idx + 3] = 255;

      roughData.data[idx] = rough;
      roughData.data[idx + 1] = rough;
      roughData.data[idx + 2] = rough;
      roughData.data[idx + 3] = 255;

      bumpData.data[idx] = bump;
      bumpData.data[idx + 1] = bump;
      bumpData.data[idx + 2] = bump;
      bumpData.data[idx + 3] = 255;

      // Swirling cloud layer
      const swirl = fbm3D(sx * 3.4 - 9.2, sy * 4.6 + 3.1, sz * 3.4 + 18.4, 4);
      const wisp = fbm3D(sx * 7.8 + swirl * 1.4, sy * 7.8, sz * 7.8 - swirl * 1.1, 3);
      const cloudVal = Math.max(0, (swirl * 0.65 + wisp * 0.35 - 0.51) * 3.1);
      const cloudAlpha = Math.min(220, Math.round(cloudVal * 255));

      cloudData.data[idx] = 242;
      cloudData.data[idx + 1] = 248;
      cloudData.data[idx + 2] = 255;
      cloudData.data[idx + 3] = cloudAlpha;
    }
  }

  albedoCtx.putImageData(albedoData, 0, 0);
  roughCtx.putImageData(roughData, 0, 0);
  bumpCtx.putImageData(bumpData, 0, 0);
  cloudCtx.putImageData(cloudData, 0, 0);

  const albedoMap = new THREE.CanvasTexture(albedoCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  const cloudMap = new THREE.CanvasTexture(cloudCanvas);
  cloudMap.colorSpace = THREE.SRGBColorSpace;

  return { albedoMap, roughnessMap, bumpMap, cloudMap };
}

function createSolarPanelTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#0a1f44';
  ctx.fillRect(0, 0, 256, 128);

  // Subtle cell shimmer gradient
  const grad = ctx.createLinearGradient(0, 0, 256, 128);
  grad.addColorStop(0, 'rgba(56, 189, 248, 0.24)');
  grad.addColorStop(0.5, 'rgba(14, 116, 144, 0.08)');
  grad.addColorStop(1, 'rgba(37, 99, 235, 0.28)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);

  // Photovoltaic grid lines
  ctx.strokeStyle = 'rgba(148, 210, 255, 0.45)';
  ctx.lineWidth = 1.5;
  for (let x = 0; x <= 256; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 128);
    ctx.stroke();
  }
  for (let y = 0; y <= 128; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/* ============================================================================
 * Atmospheric Fresnel Rim Glow Shader
 * ========================================================================== */
function createAtmosphereMesh(sunDirection) {
  const geo = new THREE.SphereGeometry(1.065, 64, 64);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uSunDirection: { value: sunDirection.clone().normalize() },
      uGlowColor: { value: new THREE.Color(0x38bdf8) },
      uRimColor: { value: new THREE.Color(0x60a5fa) }
    },
    vertexShader: `
      varying vec3 vNormalWorld;
      varying vec3 vViewDirWorld;

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vNormalWorld = normalize(mat3(modelMatrix) * normal);
        vViewDirWorld = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDirection;
      uniform vec3 uGlowColor;
      uniform vec3 uRimColor;

      varying vec3 vNormalWorld;
      varying vec3 vViewDirWorld;

      void main() {
        vec3 n = normalize(vNormalWorld);
        vec3 v = normalize(vViewDirWorld);
        // BackSide sphere: dot(n, v) is negative near center, approaches 0 at grazing limb
        float rim = clamp(0.65 + dot(n, v), 0.0, 1.0);
        float fresnel = pow(rim, 3.0);
        float sunWrap = smoothstep(-0.35, 0.75, dot(n, normalize(uSunDirection)));
        vec3 color = mix(uRimColor, uGlowColor, sunWrap);
        float alpha = fresnel * mix(0.28, 0.92, sunWrap);
        gl_FragColor = vec4(color, alpha);
      }
    `,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false
  });

  return new THREE.Mesh(geo, mat);
}

/* ============================================================================
 * Starfield Skybox Generator
 * ========================================================================== */
function createStarfield() {
  const starCount = 3400;
  const positions = new Float32Array(starCount * 3);
  const colors = new Float32Array(starCount * 3);

  const palette = [
    new THREE.Color('#ffffff'),
    new THREE.Color('#bae6fd'),
    new THREE.Color('#e0e7ff'),
    new THREE.Color('#fef3c7')
  ];

  for (let i = 0; i < starCount; i++) {
    const u = Math.random();
    const v = Math.random();
    const theta = 2 * Math.PI * u;
    const phi = Math.acos(2 * v - 1);
    const radius = 50 + Math.random() * 45;

    positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = radius * Math.cos(phi);
    positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);

    const col = palette[Math.floor(Math.random() * palette.length)];
    const brightness = 0.55 + Math.random() * 0.45;
    colors[i * 3] = col.r * brightness;
    colors[i * 3 + 1] = col.g * brightness;
    colors[i * 3 + 2] = col.b * brightness;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const material = new THREE.PointsMaterial({
    size: 0.22,
    vertexColors: true,
    transparent: true,
    opacity: 0.92,
    sizeAttenuation: true,
    depthWrite: false
  });

  return new THREE.Points(geometry, material);
}

/* ============================================================================
 * Multi-Part Satellite Factory (Procedural + Optional GLTFLoader Override)
 * ========================================================================== */
class SatelliteModelBuilder {
  constructor() {
    this.gltfLoader = new GLTFLoader();
    this.solarTex = createSolarPanelTexture();

    this.mats = {
      goldFoil: new THREE.MeshStandardMaterial({
        color: 0xd99b26,
        metalness: 0.86,
        roughness: 0.34
      }),
      silverMetal: new THREE.MeshStandardMaterial({
        color: 0xdbe4ee,
        metalness: 0.82,
        roughness: 0.26
      }),
      titanium: new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        metalness: 0.75,
        roughness: 0.38
      }),
      darkComposite: new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        metalness: 0.45,
        roughness: 0.58
      }),
      solarBlue: new THREE.MeshStandardMaterial({
        map: this.solarTex,
        metalness: 0.55,
        roughness: 0.28,
        side: THREE.DoubleSide
      }),
      solarGold: new THREE.MeshStandardMaterial({
        color: 0xb47b2b,
        map: this.solarTex,
        metalness: 0.65,
        roughness: 0.32,
        side: THREE.DoubleSide
      }),
      whiteRadiator: new THREE.MeshStandardMaterial({
        color: 0xf1f5f9,
        metalness: 0.2,
        roughness: 0.55
      }),
      copperCoil: new THREE.MeshStandardMaterial({
        color: 0xd97706,
        metalness: 0.88,
        roughness: 0.28
      }),
      lensGlass: new THREE.MeshStandardMaterial({
        color: 0x0ea5e9,
        metalness: 0.9,
        roughness: 0.1,
        emissive: 0x0369a1,
        emissiveIntensity: 0.45
      })
    };
  }

  async buildModel(config) {
    const wrapper = new THREE.Group();
    wrapper.name = `sat-wrapper-${config.id}`;

    let craftGroup = null;
    if (config.modelUrl) {
      try {
        const gltf = await this.gltfLoader.loadAsync(config.modelUrl);
        craftGroup = gltf.scene;
        craftGroup.scale.setScalar(0.05);
      } catch {
        craftGroup = this.buildProceduralCraft(config.id, config.colorInt);
      }
    } else {
      craftGroup = this.buildProceduralCraft(config.id, config.colorInt);
    }

    wrapper.add(craftGroup);

    // Generous invisible raycast collider for effortless mouse/touch selection
    const hitSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.145, 12, 12),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitSphere.userData.satelliteId = config.id;
    wrapper.add(hitSphere);

    // Subtle colored beacon LED on top of the spacecraft
    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.011, 10, 10),
      new THREE.MeshBasicMaterial({ color: config.colorInt })
    );
    beacon.position.set(0, 0.055, 0);
    wrapper.add(beacon);

    return wrapper;
  }

  buildProceduralCraft(id, accentColorInt) {
    const group = new THREE.Group();

    switch (id) {
      case 'cubesat':
        this.assembleCubeSat(group, accentColorInt);
        group.scale.setScalar(0.78);
        break;
      case 'gps':
        this.assembleGPSBlockIII(group, accentColorInt);
        group.scale.setScalar(0.75);
        break;
      case 'hubble':
        this.assembleHubble(group, accentColorInt);
        group.scale.setScalar(0.76);
        break;
      case 'starlink':
        this.assembleStarlink(group, accentColorInt);
        group.scale.setScalar(0.78);
        break;
      case 'iss':
        this.assembleISS(group, accentColorInt);
        group.scale.setScalar(0.82);
        break;
      default:
        this.assembleCubeSat(group, accentColorInt);
    }

    return group;
  }

  assembleCubeSat(group) {
    // 3U gold-foil chassis + silver structural rails
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.042, 0.115), this.mats.goldFoil);
    group.add(chassis);

    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.046, 0.12), this.mats.silverMetal);
    frame.scale.set(0.95, 0.95, 0.25);
    frame.position.z = 0.045;
    group.add(frame);

    // Optical camera aperture
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.016, 16), this.mats.lensGlass);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(0, 0, 0.062);
    group.add(lens);

    // Twin deployable solar wings
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.004, 0.052), this.mats.solarBlue);
      wing.position.set(side * 0.09, 0, 0);
      group.add(wing);

      const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.054, 8), this.mats.titanium);
      hinge.rotation.x = Math.PI / 2;
      hinge.position.set(side * 0.025, 0, 0);
      group.add(hinge);
    }

    // Quad UHF whip antennas
    for (let i = 0; i < 4; i++) {
      const angle = (i * Math.PI) / 2 + Math.PI / 4;
      const whip = new THREE.Mesh(new THREE.CylinderGeometry(0.0014, 0.0014, 0.065, 6), this.mats.silverMetal);
      whip.position.set(Math.cos(angle) * 0.02, Math.sin(angle) * 0.02, -0.075);
      whip.rotation.x = -Math.PI / 2.6;
      whip.rotation.z = angle;
      group.add(whip);
    }
  }

  assembleGPSBlockIII(group) {
    // Octagonal spacecraft bus
    const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.042, 0.075, 8), this.mats.goldFoil);
    bus.rotation.x = Math.PI / 2;
    group.add(bus);

    // Nadir phased-array L-band antenna deck
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.01, 12), this.mats.darkComposite);
    deck.rotation.x = Math.PI / 2;
    deck.position.z = 0.042;
    group.add(deck);

    // 10 helical antenna elements
    for (let i = 0; i < 10; i++) {
      const ringRadius = i < 2 ? 0.008 : 0.023;
      const theta = i < 2 ? i * Math.PI : ((i - 2) / 8) * Math.PI * 2;
      const helix = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.0045, 0.018, 8), this.mats.copperCoil);
      helix.rotation.x = Math.PI / 2;
      helix.position.set(Math.cos(theta) * ringRadius, Math.sin(theta) * ringRadius, 0.054);
      group.add(helix);
    }

    // S-band parabolic dish
    const dish = new THREE.Mesh(new THREE.SphereGeometry(0.018, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.45), this.mats.whiteRadiator);
    dish.rotation.x = Math.PI * 0.85;
    dish.position.set(0.034, 0.032, 0.015);
    group.add(dish);

    // Dual large solar array wings on booms
    for (const side of [-1, 1]) {
      const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.06, 8), this.mats.titanium);
      boom.rotation.z = Math.PI / 2;
      boom.position.set(side * 0.052, 0, 0);
      group.add(boom);

      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.004, 0.058), this.mats.solarBlue);
      panel.position.set(side * 0.142, 0, 0);
      group.add(panel);
    }
  }

  assembleHubble(group) {
    // Silver optical telescope tube
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.145, 20), this.mats.silverMetal);
    tube.rotation.z = Math.PI / 2;
    group.add(tube);

    // Aft equipment bay with gold thermal blankets
    const aft = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.033, 0.055, 16), this.mats.goldFoil);
    aft.rotation.z = Math.PI / 2;
    aft.position.x = -0.065;
    group.add(aft);

    // Dark internal aperture & hinged sunshade door
    const baffle = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.01, 18), this.mats.darkComposite);
    baffle.rotation.z = Math.PI / 2;
    baffle.position.x = 0.072;
    group.add(baffle);

    const door = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.004, 0.042), this.mats.silverMetal);
    door.position.set(0.088, 0.026, 0);
    door.rotation.z = 0.65;
    group.add(door);

    // Articulated solar wings
    for (const side of [-1, 1]) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.04, 8), this.mats.titanium);
      strut.rotation.x = Math.PI / 2;
      strut.position.set(0.01, 0, side * 0.038);
      group.add(strut);

      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.004, 0.125), this.mats.solarBlue);
      wing.position.set(0.01, 0, side * 0.115);
      wing.rotation.y = 0.25;
      group.add(wing);
    }

    // High-gain communications dish mast
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.05, 8), this.mats.titanium);
    mast.position.set(-0.02, 0.045, 0);
    group.add(mast);

    const hga = new THREE.Mesh(new THREE.SphereGeometry(0.016, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.4), this.mats.whiteRadiator);
    hga.position.set(-0.02, 0.065, 0);
    hga.rotation.x = Math.PI;
    group.add(hga);
  }

  assembleStarlink(group) {
    // Low-profile flat trapezoidal bus
    const bus = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.012, 0.062), this.mats.titanium);
    group.add(bus);

    // Phased-array flat antennas on bottom face
    for (const offset of [-0.028, 0.028]) {
      const antenna = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.004, 0.046), this.mats.whiteRadiator);
      antenna.position.set(offset, -0.008, 0);
      group.add(antenna);
    }

    // Large single asymmetric solar array wing
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.008, 0.015), this.mats.darkComposite);
    arm.position.set(0, 0.015, -0.032);
    group.add(arm);

    const solarWing = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.003, 0.14), this.mats.solarBlue);
    solarWing.position.set(0, 0.035, -0.095);
    solarWing.rotation.x = -0.32;
    group.add(solarWing);

    // Hall-effect ion thruster with subtle cyan ion plume
    const thruster = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.011, 0.012, 12), this.mats.darkComposite);
    thruster.rotation.z = Math.PI / 2;
    thruster.position.set(-0.058, 0, 0);
    group.add(thruster);

    const ionGlow = new THREE.Mesh(new THREE.ConeGeometry(0.009, 0.028, 12), this.mats.lensGlass);
    ionGlow.rotation.z = Math.PI / 2;
    ionGlow.position.set(-0.075, 0, 0);
    group.add(ionGlow);
  }

  assembleISS(group) {
    // Integrated central truss backbone
    const truss = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.01, 0.012), this.mats.titanium);
    group.add(truss);

    // Pressurized main habitat spine (perpendicular to truss)
    const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.14, 16), this.mats.whiteRadiator);
    spine.rotation.x = Math.PI / 2;
    group.add(spine);

    // Cross lab modules (Columbus & Kibo style)
    const crossLab = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.075, 14), this.mats.silverMetal);
    crossLab.rotation.z = Math.PI / 2;
    crossLab.position.set(0, 0, 0.032);
    group.add(crossLab);

    // Aft service module with gold accents
    const serviceMod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.042, 14), this.mats.goldFoil);
    serviceMod.rotation.x = Math.PI / 2;
    serviceMod.position.set(0, 0, -0.068);
    group.add(serviceMod);

    // 4 pairs of iconic golden solar array wings
    const wingOffsets = [-0.105, -0.076, 0.076, 0.105];
    for (const xPos of wingOffsets) {
      for (const zDir of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.003, 0.095), this.mats.solarGold);
        wing.position.set(xPos, 0, zDir * 0.056);
        group.add(wing);
      }
    }

    // White thermal radiator panels near center truss
    for (const xPos of [-0.035, 0.035]) {
      const radiator = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.003, 0.055), this.mats.whiteRadiator);
      radiator.position.set(xPos, 0.005, -0.036);
      group.add(radiator);
    }
  }
}

/* ============================================================================
 * Keplerian Orbital Simulation Engine
 * ========================================================================== */
class OrbitalSimulationEngine {
  constructor(configs) {
    this.simTimeSec = 0;
    this.satellites = configs.map((cfg) => {
      const a = cfg.semiMajorAxisKm;
      const meanMotion = Math.sqrt(MU_EARTH_KM3_S2 / (a * a * a));
      const periodSec = (2 * Math.PI) / meanMotion;
      return {
        ...cfg,
        meanMotion,
        periodSec,
        positionScene: new THREE.Vector3(),
        altitudeKm: a - EARTH_RADIUS_KM,
        speedKms: Math.sqrt(MU_EARTH_KM3_S2 / a),
        latitudeDeg: 0,
        longitudeDeg: 0
      };
    });
  }

  /**
   * Maps physical radial distance (km) into visually legible scene units
   * outside Earth's surface (1.0) and atmosphere shell (1.065).
   */
  static kmToSceneRadius(radiusKm) {
    const altKm = Math.max(0, radiusKm - EARTH_RADIUS_KM);
    return 1.16 + 0.62 * Math.log10(1 + altKm / 260);
  }

  computeStateAtTime(sat, timeSec, earthRotationY) {
    const inc = THREE.MathUtils.degToRad(sat.inclinationDeg);
    const raan = THREE.MathUtils.degToRad(sat.raanDeg);
    const argP = THREE.MathUtils.degToRad(sat.argPeriapsisDeg);
    const m0 = THREE.MathUtils.degToRad(sat.meanAnomaly0Deg);

    const M = m0 + sat.meanMotion * timeSec;

    // Solve Kepler's Equation: M = E - e * sin(E)
    let E = M;
    const e = sat.eccentricity;
    for (let iter = 0; iter < 6; iter++) {
      const f = E - e * Math.sin(E) - M;
      const fPrime = 1 - e * Math.cos(E);
      E -= f / fPrime;
    }

    const sinHalfE = Math.sin(E / 2);
    const cosHalfE = Math.cos(E / 2);
    const trueAnomaly = 2 * Math.atan2(Math.sqrt(1 + e) * sinHalfE, Math.sqrt(1 - e) * cosHalfE);

    const a = sat.semiMajorAxisKm;
    const rKm = a * (1 - e * Math.cos(E));
    const altitudeKm = rKm - EARTH_RADIUS_KM;
    const speedKms = Math.sqrt(MU_EARTH_KM3_S2 * (2 / rKm - 1 / a));

    // Perifocal coordinates
    const u = argP + trueAnomaly;
    const cosO = Math.cos(raan);
    const sinO = Math.sin(raan);
    const cosU = Math.cos(u);
    const sinU = Math.sin(u);
    const cosI = Math.cos(inc);
    const sinI = Math.sin(inc);

    // ECI coordinates (Z = Celestial North)
    const xEci = cosO * cosU - sinO * sinU * cosI;
    const yEci = sinO * cosU + cosO * sinU * cosI;
    const zEci = sinU * sinI;

    // Convert to Three.js Y-up right-handed frame (Y = North)
    const sceneRadius = OrbitalSimulationEngine.kmToSceneRadius(rKm);
    const posScene = new THREE.Vector3(xEci * sceneRadius, zEci * sceneRadius, -yEci * sceneRadius);

    // Rotate into Earth-fixed coordinates to derive live sub-satellite Lat/Lon
    const cosRot = Math.cos(-earthRotationY);
    const sinRot = Math.sin(-earthRotationY);
    const ex = posScene.x * cosRot + posScene.z * sinRot;
    const ey = posScene.y;
    const ez = -posScene.x * sinRot + posScene.z * cosRot;

    const latitudeDeg = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(ey / sceneRadius, -1, 1)));
    const longitudeDeg = THREE.MathUtils.radToDeg(Math.atan2(ex, ez));

    return { posScene, altitudeKm, speedKms, latitudeDeg, longitudeDeg };
  }

  step(deltaRealSec, speedMultiplier) {
    this.simTimeSec += deltaRealSec * BASE_SIM_SPEED_SEC_PER_SEC * speedMultiplier;
    const earthRotationY = this.simTimeSec * EARTH_ROTATION_RAD_PER_SEC;

    for (const sat of this.satellites) {
      const state = this.computeStateAtTime(sat, this.simTimeSec, earthRotationY);
      sat.positionScene.copy(state.posScene);
      sat.altitudeKm = state.altitudeKm;
      sat.speedKms = state.speedKms;
      sat.latitudeDeg = state.latitudeDeg;
      sat.longitudeDeg = state.longitudeDeg;
    }

    return earthRotationY;
  }

  sampleOrbitPoints(sat, segments = 192) {
    const points = [];
    for (let i = 0; i <= segments; i++) {
      const t = (i / segments) * sat.periodSec;
      const { posScene } = this.computeStateAtTime(sat, t, 0);
      points.push(posScene);
    }
    return points;
  }
}

/* ============================================================================
 * Main AR OrbitX Application Controller
 * ========================================================================== */
class AROrbitXApp {
  constructor() {
    this.container = document.getElementById('scene-container');
    this.hudOverlay = document.getElementById('hud-overlay');

    // Simulation state
    this.isPlaying = true;
    this.speedMultiplier = 1.0;
    this.showOrbits = true;
    this.selectedSatId = 'overview';

    // Camera transition & tracking state
    this.isCameraAnimating = false;
    this.targetCamPos = new THREE.Vector3();
    this.targetControlsTarget = new THREE.Vector3();
    this.prevTrackedSatPos = new THREE.Vector3();
    this.hasTrackedPrevPos = false;

    // WebXR AR state
    this.xrSession = null;
    this.xrRefSpace = null;
    this.xrHitTestSource = null;
    this.arPlaced = false;
    this.arScale = 0.18;
    this.arSupported = false;
    this.pinchStartDist = 0;
    this.pinchStartScale = 0.18;

    // Scene registries
    this.satMeshes = new Map();
    this.orbitLines = new Map();
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.pointerDownPos = new THREE.Vector2();
    this._earthWorldCenter = new THREE.Vector3();
    this._satWorldPos = new THREE.Vector3();
    this._prevTelemetryUpdate = 0;

    this.clock = new THREE.Clock();
    this.engine = new OrbitalSimulationEngine(SATELLITE_CONFIGS);
    this.modelBuilder = new SatelliteModelBuilder();

    this.bindUIElements();
    this.initScene();
    this.buildEarthAndSpace();
    this.buildOrbitLines();
    this.buildSatellites();
    this.bindEvents();
    this.checkXRSupport();

    // Initial tick so satellites sit at valid coordinates immediately
    this.engine.step(0, 1);
    this.syncSceneTransforms(0);
    this.updateTelemetryUI();

    this.renderer.setAnimationLoop(this.animate.bind(this));
  }

  bindUIElements() {
    this.el = {
      statusDot: document.getElementById('sim-status-dot'),
      statusLabel: document.getElementById('sim-status-label'),
      btnResetView: document.getElementById('btn-reset-view'),
      btnEnterAR: document.getElementById('btn-enter-ar'),
      btnEnterARLabel: document.getElementById('btn-enter-ar-label'),
      arBanner: document.getElementById('ar-banner'),
      arBannerText: document.getElementById('ar-banner-text'),
      arLiveTools: document.getElementById('ar-live-tools'),
      arScaleSlider: document.getElementById('ar-scale-slider'),
      arScaleValue: document.getElementById('ar-scale-value'),
      btnArReposition: document.getElementById('btn-ar-reposition'),
      toast: document.getElementById('toast-notification'),
      satPills: Array.from(document.querySelectorAll('.sat-pill')),
      telemetryCard: document.getElementById('telemetry-card'),
      telemetryAccent: document.getElementById('telemetry-accent-bar'),
      telemetryName: document.getElementById('telemetry-name'),
      telemetryBadge: document.getElementById('telemetry-orbit-badge'),
      btnToggleTelemetry: document.getElementById('btn-toggle-telemetry'),
      metricAltitude: document.getElementById('metric-altitude'),
      metricSpeed: document.getElementById('metric-speed'),
      metricLat: document.getElementById('metric-lat'),
      metricLon: document.getElementById('metric-lon'),
      metricInclination: document.getElementById('metric-inclination'),
      metricPeriod: document.getElementById('metric-period'),
      telemetryDesc: document.getElementById('telemetry-description'),
      btnPlayPause: document.getElementById('btn-play-pause'),
      playPauseLabel: document.getElementById('play-pause-label'),
      iconPause: document.getElementById('icon-pause'),
      iconPlay: document.getElementById('icon-play'),
      btnToggleOrbits: document.getElementById('btn-toggle-orbits'),
      orbitsToggleLabel: document.getElementById('orbits-toggle-label'),
      speedSlider: document.getElementById('speed-slider'),
      speedValue: document.getElementById('speed-value'),
      selectedReticle: document.getElementById('selected-reticle'),
      reticleLabel: document.getElementById('reticle-label')
    };
  }

  initScene() {
    this.scene = new THREE.Scene();
    this.spaceBgColor = new THREE.Color('#030712');
    this.scene.background = this.spaceBgColor;

    this.camera = new THREE.PerspectiveCamera(
      48,
      window.innerWidth / window.innerHeight,
      0.01,
      200
    );
    this.defaultCamPos = new THREE.Vector3(0.4, 1.8, 5.45);
    this.defaultTarget = new THREE.Vector3(0, -0.32, 0);
    this.camera.position.copy(this.defaultCamPos);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.xr.enabled = true;
    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.enablePan = false;
    this.controls.minDistance = 1.45;
    this.controls.maxDistance = 14;
    this.controls.target.copy(this.defaultTarget);

    // Cancel automatic camera glide if the user manually grabs the camera
    this.controls.addEventListener('start', () => {
      this.isCameraAnimating = false;
    });

    // Root anchor group moved/scaled as a whole in WebXR AR mode
    this.arAnchorGroup = new THREE.Group();
    this.arAnchorGroup.name = 'ar-orbital-system';
    this.scene.add(this.arAnchorGroup);

    // Lighting
    this.sunDirection = new THREE.Vector3(5.5, 2.4, 4.2).normalize();
    this.sunLight = new THREE.DirectionalLight(0xfff7ed, 2.8);
    this.sunLight.position.copy(this.sunDirection).multiplyScalar(15);
    this.scene.add(this.sunLight);

    const hemiLight = new THREE.HemisphereLight(0x7dd3fc, 0x0f172a, 0.45);
    this.scene.add(hemiLight);

    const rimFillLight = new THREE.DirectionalLight(0x38bdf8, 0.25);
    rimFillLight.position.set(-7, 1, -6);
    this.scene.add(rimFillLight);

    // AR surface placement reticle (glowing cyan ring + inner dot)
    this.arReticle = this.createARReticle();
    this.arReticle.visible = false;
    this.scene.add(this.arReticle);
  }

  createARReticle() {
    const group = new THREE.Group();
    const ringGeo = new THREE.RingGeometry(0.085, 0.115, 48);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    group.add(ring);

    const outerGeo = new THREE.RingGeometry(0.135, 0.145, 48);
    outerGeo.rotateX(-Math.PI / 2);
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.48
    });
    group.add(new THREE.Mesh(outerGeo, outerMat));

    const dotGeo = new THREE.CircleGeometry(0.018, 24);
    dotGeo.rotateX(-Math.PI / 2);
    group.add(new THREE.Mesh(dotGeo, ringMat));

    group.matrixAutoUpdate = false;
    return group;
  }

  buildEarthAndSpace() {
    this.starfield = createStarfield();
    this.scene.add(this.starfield);

    const { albedoMap, roughnessMap, bumpMap, cloudMap } = generateEarthTextures(1024, 512);

    const earthGeo = new THREE.SphereGeometry(1.0, 64, 64);
    const earthMat = new THREE.MeshStandardMaterial({
      map: albedoMap,
      roughnessMap,
      roughness: 1.0,
      metalness: 0.08,
      bumpMap,
      bumpScale: 0.018
    });

    this.earthMesh = new THREE.Mesh(earthGeo, earthMat);
    this.earthMesh.name = 'earth-globe';
    this.arAnchorGroup.add(this.earthMesh);

    const cloudGeo = new THREE.SphereGeometry(1.018, 64, 64);
    const cloudMat = new THREE.MeshStandardMaterial({
      map: cloudMap,
      transparent: true,
      opacity: 0.72,
      roughness: 0.95,
      metalness: 0.0,
      depthWrite: false
    });
    this.cloudMesh = new THREE.Mesh(cloudGeo, cloudMat);
    this.arAnchorGroup.add(this.cloudMesh);

    this.atmosphereMesh = createAtmosphereMesh(this.sunDirection);
    this.arAnchorGroup.add(this.atmosphereMesh);
  }

  buildOrbitLines() {
    for (const sat of this.engine.satellites) {
      const points = this.engine.sampleOrbitPoints(sat, 192);
      const geometry = new THREE.BufferGeometry().setFromPoints(points);

      // Subtle gradient fade along the orbital path for a sci-fi telemetry look
      const count = points.length;
      const colors = new Float32Array(count * 3);
      const baseColor = new THREE.Color(sat.colorInt);
      for (let i = 0; i < count; i++) {
        const lum = 0.35 + 0.65 * Math.sin((i / count) * Math.PI);
        colors[i * 3] = baseColor.r * lum;
        colors[i * 3 + 1] = baseColor.g * lum;
        colors[i * 3 + 2] = baseColor.b * lum;
      }
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

      const material = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.75,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });

      const line = new THREE.Line(geometry, material);
      line.visible = this.showOrbits;
      this.arAnchorGroup.add(line);
      this.orbitLines.set(sat.id, line);
    }
  }

  async buildSatellites() {
    const buildPromises = this.engine.satellites.map(async (sat) => {
      const mesh = await this.modelBuilder.buildModel(sat);
      mesh.position.copy(sat.positionScene);
      this.arAnchorGroup.add(mesh);
      this.satMeshes.set(sat.id, mesh);
    });
    await Promise.all(buildPromises);
    this.syncSceneTransforms(this.engine.simTimeSec * EARTH_ROTATION_RAD_PER_SEC);
  }

  bindEvents() {
    window.addEventListener('resize', () => this.onWindowResize());

    // Prevent WebXR select firing when tapping interactive HUD controls
    this.hudOverlay.addEventListener('beforexrselect', (event) => {
      if (event.target !== this.hudOverlay) {
        event.preventDefault();
      }
    });

    // Satellite selector pills
    this.el.satPills.forEach((pill) => {
      pill.addEventListener('click', () => {
        const targetId = pill.dataset.target;
        this.selectTarget(targetId);
      });
    });

    // Header buttons
    this.el.btnResetView.addEventListener('click', () => this.resetView());
    this.el.btnEnterAR.addEventListener('click', () => this.toggleARSession());
    this.el.btnArReposition.addEventListener('click', () => this.repositionARSystem());

    // Simulation controls
    this.el.btnPlayPause.addEventListener('click', () => this.togglePlayPause());
    this.el.btnToggleOrbits.addEventListener('click', () => this.toggleOrbits());

    this.el.speedSlider.addEventListener('input', (e) => {
      this.speedMultiplier = parseFloat(e.target.value);
      this.el.speedValue.textContent = `${this.speedMultiplier.toFixed(1)}x`;
    });

    this.el.arScaleSlider.addEventListener('input', (e) => {
      this.arScale = parseFloat(e.target.value);
      this.el.arScaleValue.textContent = `${this.arScale.toFixed(2)}m`;
      if (this.xrSession && this.arPlaced) {
        this.arAnchorGroup.scale.setScalar(this.arScale);
      }
    });

    this.el.btnToggleTelemetry.addEventListener('click', () => {
      const collapsed = this.el.telemetryCard.classList.toggle('collapsed');
      this.el.btnToggleTelemetry.setAttribute('aria-expanded', String(!collapsed));
    });

    // Click/tap raycasting on 3D canvas to select satellites
    const domEl = this.renderer.domElement;
    domEl.addEventListener('pointerdown', (e) => {
      this.pointerDownPos.set(e.clientX, e.clientY);
    });

    domEl.addEventListener('pointerup', (e) => {
      if (this.xrSession) return;
      const moveDist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      if (moveDist > 8) return; // Ignore drag-orbit releases
      this.handleCanvasTap(e.clientX, e.clientY);
    });

    domEl.addEventListener('pointermove', (e) => {
      if (this.xrSession) return;
      const hitId = this.raycastSatellites(e.clientX, e.clientY);
      domEl.style.cursor = hitId ? 'pointer' : 'grab';
    });

    // Pinch-to-scale gesture support in AR mode
    this.hudOverlay.addEventListener('touchstart', (e) => {
      if (!this.xrSession || !this.arPlaced || e.touches.length !== 2) return;
      this.pinchStartDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      this.pinchStartScale = this.arScale;
    }, { passive: true });

    this.hudOverlay.addEventListener('touchmove', (e) => {
      if (!this.xrSession || !this.arPlaced || e.touches.length !== 2 || this.pinchStartDist <= 0) return;
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      const ratio = dist / this.pinchStartDist;
      this.arScale = THREE.MathUtils.clamp(this.pinchStartScale * ratio, 0.06, 0.65);
      this.arAnchorGroup.scale.setScalar(this.arScale);
      this.el.arScaleSlider.value = this.arScale.toFixed(2);
      this.el.arScaleValue.textContent = `${this.arScale.toFixed(2)}m`;
    }, { passive: true });
  }

  raycastSatellites(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointer, this.camera);
    const meshes = Array.from(this.satMeshes.values());
    const hits = this.raycaster.intersectObjects(meshes, true);

    for (const hit of hits) {
      let obj = hit.object;
      while (obj) {
        if (obj.userData && obj.userData.satelliteId) {
          return obj.userData.satelliteId;
        }
        obj = obj.parent;
      }
    }
    return null;
  }

  handleCanvasTap(clientX, clientY) {
    const hitId = this.raycastSatellites(clientX, clientY);
    if (hitId) {
      this.selectTarget(hitId);
    }
  }

  selectTarget(targetId) {
    this.selectedSatId = targetId;
    this.hasTrackedPrevPos = false;

    // Update selector pills UI
    this.el.satPills.forEach((pill) => {
      pill.classList.toggle('active', pill.dataset.target === targetId);
    });

    // Highlight active orbit line
    for (const [id, line] of this.orbitLines.entries()) {
      if (targetId === 'overview') {
        line.material.opacity = 0.72;
      } else {
        line.material.opacity = id === targetId ? 1.0 : 0.28;
      }
    }

    if (!this.xrSession) {
      if (targetId === 'overview') {
        this.targetControlsTarget.copy(this.defaultTarget);
        this.targetCamPos.copy(this.defaultCamPos);
        this.controls.minDistance = 1.45;
      } else {
        const satMesh = this.satMeshes.get(targetId);
        if (satMesh) {
          const satWorldPos = new THREE.Vector3();
          satMesh.getWorldPosition(satWorldPos);
          const radialOut = satWorldPos.clone().normalize();
          const tangent = new THREE.Vector3(-radialOut.z, 0.35, radialOut.x).normalize();
          this.targetControlsTarget.copy(satWorldPos);
          this.targetCamPos.copy(satWorldPos).addScaledVector(radialOut, 0.38).addScaledVector(tangent, 0.28);
          this.prevTrackedSatPos.copy(satWorldPos);
          this.hasTrackedPrevPos = true;
          this.controls.minDistance = 0.22;
        }
      }
      this.isCameraAnimating = true;
    }

    this.updateTelemetryUI();
  }

  resetView() {
    this.selectTarget('overview');
    if (this.xrSession && this.arPlaced) {
      this.arScale = 0.18;
      this.arAnchorGroup.scale.setScalar(this.arScale);
      this.el.arScaleSlider.value = '0.18';
      this.el.arScaleValue.textContent = '0.18m';
    }
  }

  togglePlayPause() {
    this.isPlaying = !this.isPlaying;
    this.el.btnPlayPause.setAttribute('aria-pressed', String(!this.isPlaying));
    this.el.playPauseLabel.textContent = this.isPlaying ? 'Pause' : 'Play';
    this.el.iconPause.classList.toggle('hidden', !this.isPlaying);
    this.el.iconPlay.classList.toggle('hidden', this.isPlaying);

    if (this.xrSession) {
      this.el.statusDot.className = 'status-dot ar';
      this.el.statusLabel.textContent = this.isPlaying ? 'AR SESSION LIVE' : 'AR SESSION PAUSED';
    } else {
      this.el.statusDot.className = this.isPlaying ? 'status-dot live' : 'status-dot paused';
      this.el.statusLabel.textContent = this.isPlaying ? 'ORBITAL TELEMETRY LIVE' : 'SIMULATION PAUSED';
    }
  }

  toggleOrbits() {
    this.showOrbits = !this.showOrbits;
    this.el.btnToggleOrbits.classList.toggle('active', this.showOrbits);
    this.el.btnToggleOrbits.setAttribute('aria-pressed', String(this.showOrbits));
    this.el.orbitsToggleLabel.textContent = this.showOrbits ? 'Orbits: ON' : 'Orbits: OFF';

    for (const line of this.orbitLines.values()) {
      line.visible = this.showOrbits;
    }
  }

  /* ==========================================================================
   * WebXR AR Session Lifecycle & Hit-Test Placement
   * ========================================================================== */
  async checkXRSupport() {
    if (!('xr' in navigator)) {
      this.arSupported = false;
      return;
    }
    try {
      this.arSupported = await navigator.xr.isSessionSupported('immersive-ar');
    } catch {
      this.arSupported = false;
    }
  }

  showToast(message, durationMs = 4200) {
    this.el.toast.textContent = message;
    this.el.toast.classList.remove('hidden');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.el.toast.classList.add('hidden');
    }, durationMs);
  }

  async toggleARSession() {
    if (this.xrSession) {
      await this.xrSession.end();
      return;
    }

    if (!('xr' in navigator) || !this.arSupported) {
      this.showToast(
        'WebXR AR requires an ARCore-capable mobile browser (such as Chrome on Android) served over HTTPS.'
      );
      return;
    }

    try {
      const sessionInit = {
        requiredFeatures: ['hit-test'],
        optionalFeatures: ['dom-overlay', 'local-floor'],
        domOverlay: { root: this.hudOverlay }
      };
      const session = await navigator.xr.requestSession('immersive-ar', sessionInit);
      await this.onARSessionStarted(session);
    } catch (err) {
      this.showToast(`Unable to start AR session: ${err.message || 'Permission or device check failed.'}`);
    }
  }

  async onARSessionStarted(session) {
    this.xrSession = session;
    this.arPlaced = false;
    this.controls.enabled = false;
    this.isCameraAnimating = false;

    document.body.classList.add('ar-active');
    this.scene.background = null;
    this.renderer.setClearAlpha(0);
    this.starfield.visible = false;
    this.el.selectedReticle.classList.add('hidden');

    // Hide system until user taps a scanned horizontal surface
    this.arAnchorGroup.visible = false;
    this.arAnchorGroup.scale.setScalar(this.arScale);

    this.el.btnEnterAR.classList.add('ar-exit');
    this.el.btnEnterARLabel.textContent = 'Exit AR';
    this.el.statusDot.className = 'status-dot ar';
    this.el.statusLabel.textContent = this.isPlaying ? 'AR SESSION LIVE' : 'AR SESSION PAUSED';

    this.el.arBanner.classList.remove('hidden');
    this.el.arLiveTools.classList.add('hidden');
    this.el.arBannerText.textContent = 'Move your device slowly to scan a flat floor or table, then tap to place.';

    session.addEventListener('end', () => this.onARSessionEnded());
    session.addEventListener('select', (event) => this.onARSelect(event));

    this.renderer.xr.setReferenceSpaceType('local');
    await this.renderer.xr.setSession(session);
    this.xrRefSpace = this.renderer.xr.getReferenceSpace();

    const viewerSpace = await session.requestReferenceSpace('viewer');
    this.xrHitTestSource = await session.requestHitTestSource({ space: viewerSpace });
  }

  onARSelect(event) {
    if (!this.xrSession) return;

    if (!this.arPlaced && this.arReticle.visible) {
      const reticlePos = new THREE.Vector3();
      const reticleQuat = new THREE.Quaternion();
      const reticleScale = new THREE.Vector3();
      this.arReticle.matrix.decompose(reticlePos, reticleQuat, reticleScale);

      // Lift Earth system slightly above the surface so lower LEO orbits stay above the table/floor
      this.arAnchorGroup.position.copy(reticlePos);
      this.arAnchorGroup.position.y += this.arScale * 1.48;
      this.arAnchorGroup.scale.setScalar(this.arScale);
      this.arAnchorGroup.visible = true;

      this.arPlaced = true;
      this.arReticle.visible = false;
      this.el.arBannerText.textContent = 'AR OrbitX anchored. Tap a satellite for telemetry, or pinch to scale.';
      this.el.arLiveTools.classList.remove('hidden');
      return;
    }

    // When already placed in AR, allow tapping satellites via XR target ray
    if (this.arPlaced && event && event.frame && event.inputSource && this.xrRefSpace) {
      const pose = event.frame.getPose(event.inputSource.targetRaySpace, this.xrRefSpace);
      if (pose) {
        const origin = new THREE.Vector3().fromArray([
          pose.transform.position.x,
          pose.transform.position.y,
          pose.transform.position.z
        ]);
        const quat = new THREE.Quaternion(
          pose.transform.orientation.x,
          pose.transform.orientation.y,
          pose.transform.orientation.z,
          pose.transform.orientation.w
        );
        const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(quat).normalize();
        this.raycaster.set(origin, dir);
        const hits = this.raycaster.intersectObjects(Array.from(this.satMeshes.values()), true);
        for (const hit of hits) {
          let obj = hit.object;
          while (obj) {
            if (obj.userData && obj.userData.satelliteId) {
              this.selectTarget(obj.userData.satelliteId);
              return;
            }
            obj = obj.parent;
          }
        }
      }
    }
  }

  repositionARSystem() {
    if (!this.xrSession) return;
    this.arPlaced = false;
    this.arAnchorGroup.visible = false;
    this.el.arLiveTools.classList.add('hidden');
    this.el.arBannerText.textContent = 'Scan a flat surface, then tap anywhere to place AR OrbitX.';
  }

  onARSessionEnded() {
    if (this.xrHitTestSource) {
      this.xrHitTestSource.cancel();
      this.xrHitTestSource = null;
    }
    this.xrSession = null;
    this.xrRefSpace = null;
    this.arPlaced = false;

    document.body.classList.remove('ar-active');
    this.scene.background = this.spaceBgColor;
    this.renderer.setClearAlpha(1);
    this.starfield.visible = true;
    this.arReticle.visible = false;

    // Restore orbital system to world origin at unit scale
    this.arAnchorGroup.visible = true;
    this.arAnchorGroup.position.set(0, 0, 0);
    this.arAnchorGroup.scale.setScalar(1);

    this.controls.enabled = true;
    this.el.btnEnterAR.classList.remove('ar-exit');
    this.el.btnEnterARLabel.textContent = 'Enter AR';
    this.el.arBanner.classList.add('hidden');
    this.el.arLiveTools.classList.add('hidden');

    this.el.statusDot.className = this.isPlaying ? 'status-dot live' : 'status-dot paused';
    this.el.statusLabel.textContent = this.isPlaying ? 'ORBITAL TELEMETRY LIVE' : 'SIMULATION PAUSED';

    this.resetView();
  }

  /* ==========================================================================
   * Frame Loop, Physics Sync & Telemetry HUD Updates
   * ========================================================================== */
  syncSceneTransforms(earthRotationY) {
    this.earthMesh.rotation.y = earthRotationY;
    this.cloudMesh.rotation.y = earthRotationY * 1.18;
    this.arAnchorGroup.getWorldPosition(this._earthWorldCenter);

    for (const sat of this.engine.satellites) {
      const mesh = this.satMeshes.get(sat.id);
      if (!mesh) continue;
      mesh.position.copy(sat.positionScene);
      mesh.lookAt(this._earthWorldCenter);
    }
  }

  updateCameraTracking() {
    if (this.xrSession) return;

    if (this.selectedSatId !== 'overview') {
      const satMesh = this.satMeshes.get(this.selectedSatId);
      if (satMesh) {
        const currentSatWorld = new THREE.Vector3();
        satMesh.getWorldPosition(currentSatWorld);

        if (this.hasTrackedPrevPos) {
          const delta = currentSatWorld.clone().sub(this.prevTrackedSatPos);
          this.controls.target.add(delta);
          this.camera.position.add(delta);
          if (this.isCameraAnimating) {
            this.targetControlsTarget.add(delta);
            this.targetCamPos.add(delta);
          }
        }
        this.prevTrackedSatPos.copy(currentSatWorld);
        this.hasTrackedPrevPos = true;
      }
    }

    if (this.isCameraAnimating) {
      this.controls.target.lerp(this.targetControlsTarget, 0.085);
      this.camera.position.lerp(this.targetCamPos, 0.085);
      if (
        this.controls.target.distanceTo(this.targetControlsTarget) < 0.008 &&
        this.camera.position.distanceTo(this.targetCamPos) < 0.015
      ) {
        this.isCameraAnimating = false;
      }
    }

    this.controls.update();
  }

  updateReticleOverlay() {
    if (this.xrSession || this.selectedSatId === 'overview') {
      this.el.selectedReticle.classList.add('hidden');
      return;
    }

    const satMesh = this.satMeshes.get(this.selectedSatId);
    const satData = this.engine.satellites.find((s) => s.id === this.selectedSatId);
    if (!satMesh || !satData) {
      this.el.selectedReticle.classList.add('hidden');
      return;
    }

    const worldPos = new THREE.Vector3();
    satMesh.getWorldPosition(worldPos);
    const projected = worldPos.project(this.camera);

    if (projected.z > 1) {
      this.el.selectedReticle.classList.add('hidden');
      return;
    }

    const x = (projected.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-projected.y * 0.5 + 0.5) * window.innerHeight;

    this.el.selectedReticle.style.left = `${x}px`;
    this.el.selectedReticle.style.top = `${y}px`;
    this.el.selectedReticle.style.setProperty('--accent-color', satData.colorHex);
    this.el.reticleLabel.textContent = satData.shortName.toUpperCase();
    this.el.selectedReticle.classList.remove('hidden');
  }

  updateTelemetryUI() {
    if (this.selectedSatId === 'overview') {
      document.documentElement.style.setProperty('--accent-color', '#38bdf8');
      this.el.telemetryName.textContent = 'Earth Orbital Overview';
      this.el.telemetryBadge.textContent = 'LEO / MEO';
      this.el.metricAltitude.textContent = '418 – 20,200 km';
      this.el.metricSpeed.textContent = '3.87 – 7.66 km/s';

      const iss = this.engine.satellites.find((s) => s.id === 'iss');
      if (iss) {
        this.el.metricLat.textContent = this.formatCoord(iss.latitudeDeg, 'N', 'S');
        this.el.metricLon.textContent = this.formatCoord(iss.longitudeDeg, 'E', 'W');
      }
      this.el.metricInclination.textContent = 'INC: 28.5° – 55.0°';
      this.el.metricPeriod.textContent = 'TRACKING: 5 CRAFT';
      this.el.telemetryDesc.textContent =
        'Tracking 5 active spacecraft across Low Earth Orbit (LEO) and Medium Earth Orbit (MEO). Click any satellite in 3D space or select a pill above to lock camera and inspect live orbital telemetry.';
      return;
    }

    const sat = this.engine.satellites.find((s) => s.id === this.selectedSatId);
    if (!sat) return;

    document.documentElement.style.setProperty('--accent-color', sat.colorHex);
    this.el.telemetryName.textContent = sat.name;
    this.el.telemetryBadge.textContent = sat.orbitType;
    this.el.metricAltitude.textContent = `${sat.altitudeKm.toFixed(1)} km`;
    this.el.metricSpeed.textContent = `${sat.speedKms.toFixed(2)} km/s`;
    this.el.metricLat.textContent = this.formatCoord(sat.latitudeDeg, 'N', 'S');
    this.el.metricLon.textContent = this.formatCoord(sat.longitudeDeg, 'E', 'W');
    this.el.metricInclination.textContent = `INC: ${sat.inclinationDeg.toFixed(1)}°`;
    this.el.metricPeriod.textContent = `PERIOD: ${(sat.periodSec / 60).toFixed(1)} MIN`;
    this.el.telemetryDesc.textContent = sat.description;
  }

  formatCoord(valDeg, posLabel, negLabel) {
    const dir = valDeg >= 0 ? posLabel : negLabel;
    return `${Math.abs(valDeg).toFixed(2)}° ${dir}`;
  }

  animate(timestamp, xrFrame) {
    const delta = Math.min(this.clock.getDelta(), 0.1);

    if (this.isPlaying) {
      const earthRotationY = this.engine.step(delta, this.speedMultiplier);
      this.syncSceneTransforms(earthRotationY);
    }

    // Handle WebXR Hit-Testing for flat surface placement
    if (this.xrSession && xrFrame && this.xrHitTestSource && !this.arPlaced) {
      const hitTestResults = xrFrame.getHitTestResults(this.xrHitTestSource);
      if (hitTestResults.length > 0 && this.xrRefSpace) {
        const pose = hitTestResults[0].getPose(this.xrRefSpace);
        if (pose) {
          this.arReticle.visible = true;
          this.arReticle.matrix.fromArray(pose.transform.matrix);
        }
      } else {
        this.arReticle.visible = false;
      }
    }

    this.updateCameraTracking();
    this.updateReticleOverlay();
    const now = timestamp ?? performance.now();
    if (now - this._prevTelemetryUpdate > 100) {
      this._prevTelemetryUpdate = now;
      this.updateTelemetryUI();
    }

    this.renderer.render(this.scene, this.camera);
  }

  onWindowResize() {
    if (this.xrSession) return;
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }
}

/* ============================================================================
 * Boot Application
 * ========================================================================== */
window.addEventListener('DOMContentLoaded', () => {
  new AROrbitXApp();
});
