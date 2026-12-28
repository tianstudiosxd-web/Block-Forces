import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  createStudioRenderer,
  detectSoftwareWebGL,
  scheduleNextFrame,
} from '../../lib/world/blockForceScene';
import { soundEngine } from '../../lib/core/soundEngine';

interface BlockForceIntroProps {
  onComplete: () => void;
}

interface Spark {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

export function BlockForceIntro({ onComplete }: BlockForceIntroProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const blockWordRef = useRef<HTMLSpanElement | null>(null);
  const forceWordRef = useRef<HTMLSpanElement | null>(null);
  const dividerRef = useRef<HTMLDivElement | null>(null);
  const titleWrapRef = useRef<HTMLDivElement | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const [fadingOut, setFadingOut] = useState(false);

  const finish = () => {
    setFadingOut(true);
    window.setTimeout(() => {
      onCompleteRef.current();
    }, 180);
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const renderer = createStudioRenderer(container, isSoftwareGl, 'balanced');
    renderer.setClearColor(0x000000, 1);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#050708');

    const camera = new THREE.PerspectiveCamera(
      40,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      100,
    );
    const fitCamera = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / Math.max(1, h);
      camera.position.set(0, 0, 16);
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    fitCamera();

    // Subtle atmospheric emerald/white spark bursts synchronized with the title slam
    const sparkGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
    const sparkWhiteMat = new THREE.MeshBasicMaterial({ color: '#e6f5ff' });
    const sparkGreenMat = new THREE.MeshBasicMaterial({ color: '#70f285' });
    const sparks: Spark[] = [];

    const spawnSparks = (centerX: number, green: boolean, count: number) => {
      for (let k = 0; k < count; k++) {
        const mesh = new THREE.Mesh(sparkGeo, green ? sparkGreenMat : sparkWhiteMat);
        mesh.position.set(centerX + (Math.random() - 0.5) * 3.8, (Math.random() - 0.5) * 0.9, 0.35);
        scene.add(mesh);
        sparks.push({
          mesh,
          vel: new THREE.Vector3(
            (Math.random() - 0.5) * 7.5,
            1.4 + Math.random() * 4.0,
            0.6 + Math.random() * 2.8,
          ),
          life: 0,
          maxLife: 0.5 + Math.random() * 0.35,
        });
      }
    };

    const smoothstep = (edge0: number, edge1: number, x: number): number => {
      const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
      return t * t * (3 - 2 * t);
    };

    // Smooth slam + soft damped settle (no harsh high-frequency ringing or frame jumps)
    const evalSlam = (t: number): { y: number; scale: number; opacity: number } => {
      if (t <= 0) return { y: -72, scale: 1.24, opacity: 0 };
      const dropDur = 0.28;
      if (t < dropDur) {
        const p = t / dropDur;
        const ease = p * p * (2.4 - 1.4 * p); // fluid gravity-like arrival
        return {
          y: THREE.MathUtils.lerp(-72, 0, ease),
          scale: THREE.MathUtils.lerp(1.24, 0.97, ease),
          opacity: smoothstep(0, 0.55, p),
        };
      }
      const after = t - dropDur;
      // Smoothly damped single settle bounce (~1.8 Hz, zero jitter)
      const settle = Math.sin(after * 11.5) * Math.exp(-after * 6.8);
      return {
        y: -settle * 7.5,
        scale: 1 + settle * 0.045,
        opacity: 1,
      };
    };

    const startTime = performance.now();
    let lastTitleNow = startTime;
    const clock = new THREE.Clock();
    let shake = 0;
    let blockHitPlayed = false;
    let forceHitPlayed = false;
    let shimmerPlayed = false;
    let doneTriggered = false;
    let disposed = false;
    let timerId = 0;
    let timerIsTimeout = false;
    let uiRafId = 0;

    // Dedicated rAF loop for title DOM transforms so motion stays silky 60/120fps even under software WebGL
    const animateTitle = (now: number) => {
      if (disposed) return;
      const dt = Math.min(Math.max((now - lastTitleNow) * 0.001, 0), 0.05);
      lastTitleNow = now;
      const t = (now - startTime) * 0.001;

      const blockT = t - 0.14;
      const forceT = t - 0.42;

      if (blockT >= 0.28 && !blockHitPlayed) {
        blockHitPlayed = true;
        shake = Math.min(1, shake + 0.55);
        soundEngine.playBlockDrop(1);
        spawnSparks(-2.9, false, 16);
      }

      if (forceT >= 0.28 && !forceHitPlayed) {
        forceHitPlayed = true;
        shake = Math.min(1, shake + 0.75);
        soundEngine.playBlockDrop(5);
        spawnSparks(2.9, true, 22);
      }

      if (t >= 1.05 && !shimmerPlayed) {
        shimmerPlayed = true;
        soundEngine.playShimmer();
      }

      // Fade in gentle, synchronized up-and-down float smoothly so there is never a hard snap
      const hoverFade = smoothstep(0.95, 1.85, t);
      const hoverY = Math.sin((t - 0.95) * 1.65) * 5.0 * hoverFade;

      const bState = evalSlam(blockT);
      const fState = evalSlam(forceT);

      if (blockWordRef.current) {
        blockWordRef.current.style.opacity = bState.opacity.toFixed(3);
        blockWordRef.current.style.transform = `translate3d(0, ${bState.y.toFixed(3)}px, 0) scale(${bState.scale.toFixed(4)})`;
      }
      if (forceWordRef.current) {
        forceWordRef.current.style.opacity = fState.opacity.toFixed(3);
        forceWordRef.current.style.transform = `translate3d(0, ${fState.y.toFixed(3)}px, 0) scale(${fState.scale.toFixed(4)})`;
      }
      if (dividerRef.current) {
        const divEase = smoothstep(0.76, 1.25, t);
        dividerRef.current.style.opacity = divEase.toFixed(3);
        dividerRef.current.style.transform = `scaleX(${divEase.toFixed(4)})`;
      }

      // Smooth damped impact pulse on the whole aligned logo + continuous floating hover
      shake *= Math.exp(-dt * 5.2);
      if (shake < 0.002) shake = 0;
      const sx = Math.sin(t * 42) * shake * 3.5;
      const sy = Math.cos(t * 36) * shake * 4.5;
      if (titleWrapRef.current) {
        titleWrapRef.current.style.transform = `translate3d(${sx.toFixed(3)}px, ${(hoverY + sy).toFixed(3)}px, 0)`;
      }

      if (t > 3.6 && !doneTriggered) {
        doneTriggered = true;
        setFadingOut(true);
        window.setTimeout(() => {
          if (!disposed) onCompleteRef.current();
        }, 380);
      }

      uiRafId = requestAnimationFrame(animateTitle);
    };

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);

      // Update spark bursts
      for (let s = sparks.length - 1; s >= 0; s--) {
        const sp = sparks[s];
        sp.life += dt;
        if (sp.life >= sp.maxLife) {
          scene.remove(sp.mesh);
          sparks.splice(s, 1);
          continue;
        }
        sp.vel.y -= 13 * dt;
        sp.mesh.position.addScaledVector(sp.vel, dt);
        sp.mesh.rotation.x += 8 * dt;
        sp.mesh.rotation.y += 6 * dt;
        const sc = 1 - sp.life / sp.maxLife;
        sp.mesh.scale.setScalar(Math.max(0.01, sc));
      }

      renderer.render(scene, camera);
      scheduleNextFrame(renderer, isSoftwareGl, tick, (id, isTimeout) => {
        timerId = id;
        timerIsTimeout = isTimeout;
      });
    };

    window.addEventListener('resize', fitCamera);
    uiRafId = requestAnimationFrame(animateTitle);
    scheduleNextFrame(renderer, isSoftwareGl, tick, (id, isTimeout) => {
      timerId = id;
      timerIsTimeout = isTimeout;
    });

    return () => {
      disposed = true;
      cancelAnimationFrame(uiRafId);
      if (timerIsTimeout) clearTimeout(timerId);
      else cancelAnimationFrame(timerId);
      window.removeEventListener('resize', fitCamera);
      sparkGeo.dispose();
      sparkWhiteMat.dispose();
      sparkGreenMat.dispose();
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
      className={`fixed inset-0 z-50 h-full w-full overflow-hidden bg-[#050708] transition-opacity duration-300 select-none ${
        fadingOut ? 'opacity-0' : 'opacity-100'
      }`}
    >
      {/* Subtle radial glow behind the Minecraft Ten emblem */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 50%, rgba(60, 133, 39, 0.24) 0%, rgba(16, 22, 20, 0.45) 42%, rgba(5, 7, 8, 1) 76%)',
        }}
      />

      {/* Three.js impact spark canvas */}
      <div ref={mountRef} className="pointer-events-none absolute inset-0 h-full w-full" />

      {/* Minecraft Ten Title Emblem — single aligned horizontal row */}
      <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center px-4">
        <div
          ref={titleWrapRef}
          className="flex flex-col items-center will-change-transform"
        >
          <div className="flex flex-row flex-nowrap items-baseline justify-center gap-[0.24em] whitespace-nowrap text-[clamp(2.25rem,8vw,5.8rem)] leading-none">
            <span
              ref={blockWordRef}
              className="font-mc-ten inline-block tracking-[0.04em] text-[#f2f5f8] uppercase will-change-[transform,opacity]"
              style={{
                opacity: 0,
                textShadow:
                  '0 4px 0 #8a929e, 0 8px 0 #4a5059, 0 12px 0 #1c1f24, 0 18px 34px rgba(0,0,0,0.75)',
              }}
            >
              Block
            </span>

            <span
              ref={forceWordRef}
              className="font-mc-ten inline-block tracking-[0.04em] text-[#7ef266] uppercase will-change-[transform,opacity]"
              style={{
                opacity: 0,
                textShadow:
                  '0 4px 0 #45962c, 0 8px 0 #265e18, 0 12px 0 #122c0c, 0 18px 40px rgba(60,180,45,0.45)',
              }}
            >
              Force
            </span>
          </div>

          <div
            ref={dividerRef}
            className="mt-3 h-[4px] w-[min(76vw,520px)] bg-gradient-to-r from-transparent via-[#7bf590] to-transparent will-change-[transform,opacity]"
            style={{ opacity: 0, transform: 'scaleX(0)' }}
          />
        </div>
      </div>

      {/* Subtle tap to skip hint */}
      <div className="pointer-events-none fixed right-0 bottom-4 left-0 z-10 flex justify-center">
        <span className="font-mc-ten text-[11px] tracking-[0.16em] text-white/45 uppercase sm:text-xs">
          Tap anywhere to skip
        </span>
      </div>
    </div>
  );
}
