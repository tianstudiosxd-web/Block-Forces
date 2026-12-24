import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  applyStudioEnvironment,
  createPixelBlockTexture,
  createStudioRenderer,
  detectSoftwareWebGL,
  scheduleNextFrame,
} from '../lib/blockForceScene';
import { soundEngine } from '../lib/soundEngine';

interface BlockForceIntroProps {
  onComplete: () => void;
}

// 5x5 crisp Minecraft-style voxel bitmap font for "BLOCK FORCE"
const GLYPHS: Record<string, string[]> = {
  B: ['11110', '10001', '11110', '10001', '11110'],
  L: ['10000', '10000', '10000', '10000', '11111'],
  O: ['01110', '10001', '10001', '10001', '01110'],
  C: ['01111', '10000', '10000', '10000', '01111'],
  K: ['10001', '10010', '11100', '10010', '10001'],
  F: ['11111', '10000', '11110', '10000', '10000'],
  R: ['11110', '10001', '11110', '10010', '10001'],
  E: ['11111', '10000', '11110', '10000', '11111'],
};

interface FallingLetter {
  group: THREE.Group;
  targetY: number;
  startY: number;
  velY: number;
  delay: number;
  started: boolean;
  landed: boolean;
  bounces: number;
  rotZStart: number;
  rotXStart: number;
}

interface Spark {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

export function BlockForceIntro({ onComplete }: BlockForceIntroProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const [fadingOut, setFadingOut] = useState(false);

  const finish = () => {
    setFadingOut(true);
    window.setTimeout(() => {
      onCompleteRef.current();
    }, 320);
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const renderer = createStudioRenderer(container, isSoftwareGl, 'balanced');
    renderer.setClearColor(0x000000, 1);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#000000');
    const envTex = applyStudioEnvironment(renderer, scene);

    const camera = new THREE.PerspectiveCamera(
      40,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      120,
    );
    const fitCamera = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      const aspect = w / Math.max(1, h);
      // Scale distance smoothly for mobile portrait, mobile horizontal, tablet, desktop
      const baseZ = aspect < 1 ? 21 / Math.max(0.55, aspect) : aspect < 1.5 ? 21 : 17.5;
      camera.aspect = aspect;
      camera.position.set(0, 0.35, baseZ);
      camera.lookAt(0, -0.15, 0);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    fitCamera();

    // Cinematic 3-point lighting for heavy beveled Minecraft steel/emerald lettering
    const hemi = new THREE.HemisphereLight('#b5d4ff', '#1b2618', 0.85);
    scene.add(hemi);

    const key = new THREE.DirectionalLight('#fff2d6', 2.4);
    key.position.set(7, 11, 12);
    key.castShadow = !isSoftwareGl;
    key.shadow.mapSize.set(1024, 1024);
    scene.add(key);

    const rim = new THREE.DirectionalLight('#63c241', 1.5);
    rim.position.set(-10, -4, -6);
    scene.add(rim);

    // Build pixel-art stone & emerald front textures
    const stoneTex = createPixelBlockTexture('stone_bricks', 4);
    const emeraldTex = createPixelBlockTexture('emerald_block', 4);
    const deepslateTex = createPixelBlockTexture('deepslate_tiles', 4);

    const voxelGeo = new THREE.BoxGeometry(0.36, 0.36, 0.72);
    const topCapMat = new THREE.MeshStandardMaterial({
      color: '#f2f5f8',
      roughness: 0.36,
      metalness: 0.35,
    });
    const blockFaceMat = new THREE.MeshStandardMaterial({
      map: stoneTex,
      color: '#e6eaef',
      roughness: 0.44,
      metalness: 0.25,
    });
    const forceFaceMat = new THREE.MeshStandardMaterial({
      map: emeraldTex,
      color: '#7bf590',
      emissive: '#1e5c24',
      emissiveIntensity: 0.42,
      roughness: 0.32,
      metalness: 0.38,
    });
    const backingMat = new THREE.MeshStandardMaterial({
      map: deepslateTex,
      color: '#34363b',
      roughness: 0.72,
      metalness: 0.3,
    });

    const letters: FallingLetter[] = [];
    const wordTop = 'BLOCK';
    const wordBottom = 'FORCE';
    const cell = 0.39;
    const letterGap = 0.44;
    const letterWidth = 5 * cell;

    const buildWord = (word: string, targetY: number, isEmerald: boolean, startIndex: number) => {
      const totalWidth = word.length * letterWidth + (word.length - 1) * letterGap;
      const startX = -totalWidth / 2 + letterWidth / 2;

      for (let i = 0; i < word.length; i++) {
        const ch = word[i];
        const bitmap = GLYPHS[ch];
        if (!bitmap) continue;

        const grp = new THREE.Group();
        const frontMat = isEmerald ? forceFaceMat : blockFaceMat;
        for (let row = 0; row < bitmap.length; row++) {
          for (let col = 0; col < bitmap[row].length; col++) {
            if (bitmap[row][col] !== '1') continue;
            const lx = (col - 2) * cell;
            const ly = (2 - row) * cell;

            // Main blocky voxel extrusion
            const cube = new THREE.Mesh(voxelGeo, [
              backingMat,
              backingMat,
              topCapMat,
              backingMat,
              frontMat,
              backingMat,
            ]);
            cube.position.set(lx, ly, 0);
            cube.castShadow = true;
            cube.receiveShadow = true;
            grp.add(cube);
          }
        }

        const x = startX + i * (letterWidth + letterGap);
        const startY = targetY + 11.5 + (i % 2) * 1.4;
        grp.position.set(x, startY, 0);
        grp.rotation.set(
          (Math.random() - 0.5) * 0.4,
          (Math.random() - 0.5) * 0.35,
          (Math.random() - 0.5) * 0.32,
        );
        grp.visible = false;
        scene.add(grp);

        letters.push({
          group: grp,
          targetY,
          startY,
          velY: 0,
          delay: 0.14 + (startIndex + i) * 0.17,
          started: false,
          landed: false,
          bounces: 0,
          rotZStart: grp.rotation.z,
          rotXStart: grp.rotation.x,
        });
      }
    };

    buildWord(wordTop, 1.55, false, 0);
    buildWord(wordBottom, -0.88, true, wordTop.length);

    // Impact sparks pool
    const sparkGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
    const sparkWhiteMat = new THREE.MeshBasicMaterial({ color: '#e6f5ff' });
    const sparkGreenMat = new THREE.MeshBasicMaterial({ color: '#70f285' });
    const sparks: Spark[] = [];

    const spawnSparks = (x: number, y: number, green: boolean) => {
      for (let k = 0; k < 6; k++) {
        const mesh = new THREE.Mesh(sparkGeo, green ? sparkGreenMat : sparkWhiteMat);
        mesh.position.set(x + (Math.random() - 0.5) * 1.2, y - 0.7, 0.35);
        scene.add(mesh);
        sparks.push({
          mesh,
          vel: new THREE.Vector3(
            (Math.random() - 0.5) * 5.2,
            1.4 + Math.random() * 3.8,
            0.8 + Math.random() * 2.5,
          ),
          life: 0,
          maxLife: 0.42 + Math.random() * 0.25,
        });
      }
    };

    const clock = new THREE.Clock();
    let elapsed = 0;
    let shake = 0;
    let subtitleTriggered = false;
    let doneTriggered = false;
    let disposed = false;
    let timerId = 0;
    let timerIsTimeout = false;

    const baseCamY = camera.position.y;

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      elapsed += dt;

      let allLanded = true;
      for (let i = 0; i < letters.length; i++) {
        const l = letters[i];
        if (elapsed < l.delay) {
          allLanded = false;
          continue;
        }
        if (!l.started) {
          l.started = true;
          l.group.visible = true;
        }
        if (!l.landed) {
          allLanded = false;
          l.velY -= 38 * dt;
          l.group.position.y += l.velY * dt;

          // Smoothly upright letter rotation as it drops
          l.group.rotation.x = THREE.MathUtils.damp(l.group.rotation.x, 0, 10, dt);
          l.group.rotation.y = THREE.MathUtils.damp(l.group.rotation.y, 0, 10, dt);
          l.group.rotation.z = THREE.MathUtils.damp(l.group.rotation.z, 0, 10, dt);

          if (l.group.position.y <= l.targetY) {
            l.group.position.y = l.targetY;
            if (l.bounces === 0) {
              l.bounces = 1;
              l.velY = Math.abs(l.velY) * 0.24;
              shake = Math.min(0.22, shake + 0.12);
              soundEngine.playBlockDrop(i);
              spawnSparks(l.group.position.x, l.targetY, i >= 5);
            } else {
              l.landed = true;
              l.velY = 0;
              l.group.rotation.set(0, 0, 0);
            }
          }
        } else {
          // Subtle metallic tilt hover settle once all landed
          if (elapsed > 2.2) {
            l.group.position.y = l.targetY + Math.sin(elapsed * 1.9 + i * 0.45) * 0.055;
            l.group.rotation.y = Math.sin(elapsed * 0.9 + i * 0.2) * 0.05;
          }
        }
      }

      // Update sparks
      for (let s = sparks.length - 1; s >= 0; s--) {
        const sp = sparks[s];
        sp.life += dt;
        if (sp.life >= sp.maxLife) {
          scene.remove(sp.mesh);
          sparks.splice(s, 1);
          continue;
        }
        sp.vel.y -= 14 * dt;
        sp.mesh.position.addScaledVector(sp.vel, dt);
        sp.mesh.rotation.x += 8 * dt;
        sp.mesh.rotation.y += 6 * dt;
        const sc = 1 - sp.life / sp.maxLife;
        sp.mesh.scale.setScalar(Math.max(0.01, sc));
      }

      // Camera shake & subtle dramatic push-in
      shake = Math.max(0, shake - dt * 1.15);
      camera.position.x = (Math.random() - 0.5) * shake;
      camera.position.y = baseCamY + (Math.random() - 0.5) * shake;
      camera.lookAt(0, -0.15, 0);

      if (allLanded && !subtitleTriggered) {
        subtitleTriggered = true;
        soundEngine.playShimmer();
      }

      if (subtitleTriggered && elapsed > 5.3 && !doneTriggered) {
        doneTriggered = true;
        setFadingOut(true);
        window.setTimeout(() => {
          if (!disposed) onCompleteRef.current();
        }, 380);
      }

      renderer.render(scene, camera);
      scheduleNextFrame(renderer, isSoftwareGl, tick, (id, isTimeout) => {
        timerId = id;
        timerIsTimeout = isTimeout;
      });
    };

    window.addEventListener('resize', fitCamera);
    scheduleNextFrame(renderer, isSoftwareGl, tick, (id, isTimeout) => {
      timerId = id;
      timerIsTimeout = isTimeout;
    });

    return () => {
      disposed = true;
      if (timerIsTimeout) clearTimeout(timerId);
      else cancelAnimationFrame(timerId);
      window.removeEventListener('resize', fitCamera);
      voxelGeo.dispose();
      sparkGeo.dispose();
      topCapMat.dispose();
      blockFaceMat.dispose();
      forceFaceMat.dispose();
      backingMat.dispose();
      sparkWhiteMat.dispose();
      sparkGreenMat.dispose();
      stoneTex.dispose();
      emeraldTex.dispose();
      deepslateTex.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      onClick={finish}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') finish();
      }}
      aria-label="Skip intro"
      className={`fixed inset-0 z-50 h-full w-full overflow-hidden bg-black transition-opacity duration-300 select-none ${
        fadingOut ? 'opacity-0' : 'opacity-100'
      }`}
    >
      {/* Pure 3D falling voxel-block title canvas */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {/* Subtle tap to skip hint */}
      <div className="pointer-events-none fixed right-0 bottom-4 left-0 z-10 flex justify-center">
        <span className="font-mc-ten text-[11px] tracking-[0.16em] text-white/45 uppercase sm:text-xs">
          Tap anywhere to skip
        </span>
      </div>
    </div>
  );
}
