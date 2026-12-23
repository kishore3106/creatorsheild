import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const _targetVec = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function HeroShieldCanvas() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pointerRef = useRef({ x: 0, y: 0 });
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isSoftwareGl = detectSoftwareWebGL();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: false,
        preserveDrawingBuffer: isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 540;

    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(0x141414, 1);

    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x141414);
    scene.fog = new THREE.FogExp2(0x141414, 0.045);

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    camera.position.set(0, 0.1, 7.5);
    camera.lookAt(0, 0, 0);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new RoomEnvironment();
    const envRT = pmrem.fromScene(envScene, 0.04);
    scene.environment = envRT.texture;
    envScene.dispose();
    pmrem.dispose();
    renderer.setRenderTarget(null);
    renderer.setViewport(0, 0, width, height);

    // Three-point studio lighting with warm butter-yellow rim contrast
    const hemiLight = new THREE.HemisphereLight(0xe2e8f0, 0x101010, 1.1);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff6da, 2.4);
    keyLight.position.set(4.5, 5.5, 6);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xf5d547, 2.8);
    rimLight.position.set(-5, -2.5, 3);
    scene.add(rimLight);

    const heroGroup = new THREE.Group();
    scene.add(heroGroup);

    // 1. Primary Sculpted Obsidian Shield Body
    const shieldShape = new THREE.Shape();
    shieldShape.moveTo(0, 1.95);
    shieldShape.bezierCurveTo(0.85, 1.85, 1.48, 1.48, 1.56, 1.38);
    shieldShape.lineTo(1.56, 0.18);
    shieldShape.bezierCurveTo(1.56, -1.02, 0.86, -1.78, 0, -2.22);
    shieldShape.bezierCurveTo(-0.86, -1.78, -1.56, -1.02, -1.56, 0.18);
    shieldShape.lineTo(-1.56, 1.38);
    shieldShape.bezierCurveTo(-1.48, 1.48, -0.85, 1.85, 0, 1.95);

    const shieldGeo = new THREE.ExtrudeGeometry(shieldShape, {
      depth: 0.28,
      bevelEnabled: true,
      bevelThickness: 0.1,
      bevelSize: 0.08,
      bevelSegments: 3,
      curveSegments: 24,
    });
    shieldGeo.center();

    const obsidianMat = new THREE.MeshStandardMaterial({
      color: 0x222228,
      metalness: 0.65,
      roughness: 0.28,
    });
    const shieldBody = new THREE.Mesh(shieldGeo, obsidianMat);
    shieldBody.castShadow = !isSoftwareGl;
    shieldBody.receiveShadow = !isSoftwareGl;
    heroGroup.add(shieldBody);

    // 2. Outer Butter-Yellow Tubular Frame Crest
    const framePts = [
      new THREE.Vector3(0, 2.08, 0.12),
      new THREE.Vector3(1.1, 1.84, 0.12),
      new THREE.Vector3(1.66, 1.44, 0.12),
      new THREE.Vector3(1.66, 0.18, 0.12),
      new THREE.Vector3(1.08, -1.35, 0.12),
      new THREE.Vector3(0, -2.35, 0.12),
      new THREE.Vector3(-1.08, -1.35, 0.12),
      new THREE.Vector3(-1.66, 0.18, 0.12),
      new THREE.Vector3(-1.66, 1.44, 0.12),
      new THREE.Vector3(-1.1, 1.84, 0.12),
    ];
    const frameCurve = new THREE.CatmullRomCurve3(framePts, true, 'catmullrom', 0.25);
    const frameGeo = new THREE.TubeGeometry(frameCurve, 96, 0.068, 12, true);

    const butterGoldMat = new THREE.MeshStandardMaterial({
      color: 0xf5d547,
      metalness: 0.78,
      roughness: 0.18,
      emissive: 0x6b540a,
      emissiveIntensity: 0.55,
    });
    const shieldFrame = new THREE.Mesh(frameGeo, butterGoldMat);
    heroGroup.add(shieldFrame);

    // 3. Inner Fingerprint & Acoustic Waveform Arcs
    const ridgeMat = new THREE.MeshStandardMaterial({
      color: 0xf5d547,
      metalness: 0.72,
      roughness: 0.22,
      emissive: 0x705808,
      emissiveIntensity: 0.7,
    });
    const whiteRidgeMat = new THREE.MeshStandardMaterial({
      color: 0xf4f4f5,
      metalness: 0.4,
      roughness: 0.28,
      emissive: 0x202024,
      emissiveIntensity: 0.3,
    });

    const arcRadii = [0.3, 0.5, 0.7, 0.9, 1.08];
    const ridgeGeos: THREE.BufferGeometry[] = [];
    arcRadii.forEach((r, idx) => {
      const arcSpan = Math.PI * (1.55 - idx * 0.12);
      const geo = new THREE.TorusGeometry(r, 0.028, 10, 44, arcSpan);
      ridgeGeos.push(geo);
      const mesh = new THREE.Mesh(geo, idx % 2 === 0 ? ridgeMat : whiteRidgeMat);
      mesh.position.set(0, -0.05, 0.26);
      mesh.rotation.z = -Math.PI * 0.28 + idx * 0.32;
      heroGroup.add(mesh);
    });

    // Central biometric waveform bars
    const barGeo = new THREE.CapsuleGeometry(0.032, 0.34, 6, 12);
    const barPositions = [-0.24, -0.12, 0, 0.12, 0.24];
    const barScales = [0.65, 1.0, 1.4, 0.9, 0.6];
    const waveformBars: THREE.Mesh[] = [];
    barPositions.forEach((x, idx) => {
      const bar = new THREE.Mesh(barGeo, butterGoldMat);
      bar.position.set(x, -0.05, 0.29);
      bar.scale.y = barScales[idx];
      heroGroup.add(bar);
      waveformBars.push(bar);
    });

    // 4. Fluid Liquid Butter-Yellow Orbital Ribbons
    const fluidGroup = new THREE.Group();
    scene.add(fluidGroup);

    const createFluidRibbon = (radiusX: number, radiusY: number, zWave: number, tiltX: number, tiltY: number) => {
      const pts: THREE.Vector3[] = [];
      const steps = 40;
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        pts.push(
          new THREE.Vector3(
            Math.cos(a) * radiusX + Math.sin(a * 2) * 0.2,
            Math.sin(a) * radiusY + Math.cos(a * 3) * 0.16,
            Math.sin(a * 2) * zWave
          )
        );
      }
      const curve = new THREE.CatmullRomCurve3(pts, true);
      const tubeGeo = new THREE.TubeGeometry(curve, 88, 0.075, 14, true);
      const mat = new THREE.MeshStandardMaterial({
        color: 0xf5d547,
        metalness: 0.68,
        roughness: 0.16,
        emissive: 0x5c4806,
        emissiveIntensity: 0.5,
      });
      const mesh = new THREE.Mesh(tubeGeo, mat);
      mesh.rotation.set(tiltX, tiltY, 0);
      fluidGroup.add(mesh);
      return { mesh, tubeGeo, mat };
    };

    const ribbon1 = createFluidRibbon(2.4, 1.5, 0.85, 0.35, -0.25);
    const ribbon2 = createFluidRibbon(2.1, 2.0, 0.95, -0.5, 0.45);

    // 5. Floating Blockchain Verification Nodes
    const nodeGeo = new THREE.OctahedronGeometry(0.13, 0);
    const nodeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.8,
      roughness: 0.2,
      emissive: 0x333338,
      emissiveIntensity: 0.35,
    });
    const nodes: Array<{ mesh: THREE.Mesh; baseAngle: number; radius: number; yOffset: number }> = [];
    for (let i = 0; i < 6; i++) {
      const mesh = new THREE.Mesh(nodeGeo, nodeMat);
      const baseAngle = (i / 6) * Math.PI * 2;
      const radius = 2.55 + (i % 2) * 0.32;
      const yOffset = ((i % 3) - 1) * 0.72;
      mesh.position.set(Math.cos(baseAngle) * radius, yOffset, Math.sin(baseAngle) * 1.1);
      fluidGroup.add(mesh);
      nodes.push({ mesh, baseAngle, radius, yOffset });
    }

    const handlePointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      const ny = -(((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1);
      pointerRef.current.x = THREE.MathUtils.clamp(nx, -1, 1);
      pointerRef.current.y = THREE.MathUtils.clamp(ny, -1, 1);
    };
    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 540;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglUnavailable(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    let frameId = 0;
    let disposed = false;
    const startMs = performance.now();
    let lastMs = startMs;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const nowMs = performance.now();
      const dt = Math.min((nowMs - lastMs) / 1000, 0.1);
      const elapsed = (nowMs - startMs) / 1000;
      lastMs = nowMs;

      if (!prefersReducedMotion) {
        const targetRotY = pointerRef.current.x * 0.34 + Math.sin(elapsed * 0.55) * 0.18;
        const targetRotX = -pointerRef.current.y * 0.2 + Math.cos(elapsed * 0.45) * 0.08;

        heroGroup.rotation.y = THREE.MathUtils.damp(heroGroup.rotation.y, targetRotY, 4.5, dt);
        heroGroup.rotation.x = THREE.MathUtils.damp(heroGroup.rotation.x, targetRotX, 4.5, dt);
        heroGroup.position.y = Math.sin(elapsed * 1.1) * 0.1;

        ribbon1.mesh.rotation.z += dt * 0.25;
        ribbon2.mesh.rotation.z -= dt * 0.18;
        fluidGroup.rotation.y = THREE.MathUtils.damp(
          fluidGroup.rotation.y,
          pointerRef.current.x * 0.18,
          3.0,
          dt
        );

        for (let i = 0; i < waveformBars.length; i++) {
          const base = barScales[i];
          waveformBars[i].scale.y = base * (0.85 + 0.25 * Math.sin(elapsed * 3.2 + i * 0.8));
        }

        for (let i = 0; i < nodes.length; i++) {
          const n = nodes[i];
          const angle = n.baseAngle + elapsed * 0.28;
          _targetVec.set(
            Math.cos(angle) * n.radius,
            n.yOffset + Math.sin(elapsed * 1.4 + i) * 0.18,
            Math.sin(angle) * 1.1
          );
          n.mesh.position.copy(_targetVec);
          n.mesh.rotation.y += dt * 1.2;
          n.mesh.rotation.x += dt * 0.7;
        }
      }

      renderer.render(scene, camera);

      if (prefersReducedMotion) return;
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);

      shieldGeo.dispose();
      frameGeo.dispose();
      barGeo.dispose();
      nodeGeo.dispose();
      ridgeGeos.forEach((g) => g.dispose());
      ribbon1.tubeGeo.dispose();
      ribbon2.tubeGeo.dispose();
      ribbon1.mat.dispose();
      ribbon2.mat.dispose();
      obsidianMat.dispose();
      butterGoldMat.dispose();
      ridgeMat.dispose();
      whiteRidgeMat.dispose();
      nodeMat.dispose();
      envRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglUnavailable) {
    return (
      <div
        data-testid="hero-shield-fallback"
        className="w-full h-full flex items-center justify-center rounded-xl border border-white/10 bg-[#141414]"
      >
        <div className="text-center space-y-3 p-8">
          <div className="mx-auto w-24 h-24 rounded-full border-2 border-[#F5D547] flex items-center justify-center bg-[#191919]">
            <span className="font-display text-2xl font-bold text-[#F5D547]">CS</span>
          </div>
          <p className="text-sm text-[#A3A3A3]">Cryptographic Fingerprint Shield</p>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      data-testid="hero-shield-canvas"
      className="w-full h-full min-h-[420px] lg:min-h-[540px] relative select-none"
      aria-label="Interactive 3D CreatorShield cryptographic shield sculpture"
    />
  );
}
