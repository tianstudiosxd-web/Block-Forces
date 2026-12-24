import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Dices, User, X } from 'lucide-react';
import { createMinecraftEnvironment } from '../lib/environment';
import {
  applyStudioEnvironment,
  createBlockForceArena,
  createStudioRenderer,
  detectSoftwareWebGL,
  scheduleNextFrame,
} from '../lib/blockForceScene';
import { randomGuestName, sanitizePlayerName } from '../lib/blockForceStore';
import { soundEngine } from '../lib/soundEngine';

interface BlockForceLoginProps {
  onCreateGuest: (name: string) => void;
  onGoogleLogin: () => Promise<void> | void;
}

export function BlockForceLogin({ onCreateGuest, onGoogleLogin }: BlockForceLoginProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [nameModalOpen, setNameModalOpen] = useState(false);
  const [playerName, setPlayerName] = useState(() => randomGuestName());
  const [errorMsg, setErrorMsg] = useState('');
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleError, setGoogleError] = useState('');

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const renderer = createStudioRenderer(container, isSoftwareGl, 'balanced');
    const scene = new THREE.Scene();
    const horizon = new THREE.Color('#9ec9f2');
    scene.fog = new THREE.Fog(horizon, 58, 185);
    const envTex = applyStudioEnvironment(renderer, scene);

    const camera = new THREE.PerspectiveCamera(
      52,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.2,
      450,
    );

    const sunDir = new THREE.Vector3(0.55, 0.42, -0.72).normalize();
    const hemi = new THREE.HemisphereLight('#b8dcff', '#4b5c3d', 0.92);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight('#fff2cf', 2.05);
    sun.position.copy(sunDir).multiplyScalar(42);
    sun.castShadow = !isSoftwareGl;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -28;
    sun.shadow.camera.right = 28;
    sun.shadow.camera.top = 28;
    sun.shadow.camera.bottom = -28;
    scene.add(sun);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const env = createMinecraftEnvironment(24, maxAniso, sunDir, {
      horizonColor: horizon,
      fogNear: 58,
      fogFar: 185,
      isMobile: window.innerWidth < 900,
    });
    scene.add(env.group);

    const arena = createBlockForceArena(maxAniso);
    scene.add(arena.group);

    const onResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    const clock = new THREE.Clock();
    let elapsed = 0;
    let disposed = false;
    let timerId = 0;
    let isTimeout = false;

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      elapsed += dt;

      const angle = elapsed * 0.14;
      camera.position.set(Math.cos(angle) * 26, 12.5 + Math.sin(elapsed * 0.3) * 1.1, Math.sin(angle) * 26);
      camera.lookAt(0, 2.2, 0);

      env.update(elapsed, camera, false);
      renderer.render(scene, camera);

      scheduleNextFrame(renderer, isSoftwareGl, tick, (id, t) => {
        timerId = id;
        isTimeout = t;
      });
    };

    scheduleNextFrame(renderer, isSoftwareGl, tick, (id, t) => {
      timerId = id;
      isTimeout = t;
    });

    return () => {
      disposed = true;
      if (isTimeout) clearTimeout(timerId);
      else cancelAnimationFrame(timerId);
      window.removeEventListener('resize', onResize);
      env.dispose();
      arena.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const handleOpenGuest = () => {
    soundEngine.unlock();
    soundEngine.playClick();
    setErrorMsg('');
    setNameModalOpen(true);
  };

  const handleGoogleSignIn = async () => {
    soundEngine.unlock();
    soundEngine.playClick();
    setGoogleError('');
    setGoogleBusy(true);
    try {
      await onGoogleLogin();
    } catch {
      setGoogleError('Google sign-in dibatalkan atau terblokir popup.');
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = sanitizePlayerName(playerName);
    if (cleaned.length < 2) {
      setErrorMsg('Name must be at least 2 characters');
      return;
    }
    soundEngine.playClaim();
    onCreateGuest(cleaned);
  };

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#1e1e1f] select-none">
      {/* Live 3D Minecraft island backdrop */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {/* Subtle Ore vignette scrim for crisp readability */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#0f141e]/60 via-[#0f141e]/25 to-[#0f141e]/78"
      />

      {/* Centered Ore UI login frame */}
      <div className="relative z-10 flex h-full w-full flex-col items-center justify-center p-4">
        <div className="mb-5 text-center sm:mb-7">
          <h1 className="font-mc-ten text-4xl leading-none tracking-[0.06em] text-white [text-shadow:0_4px_0_#1e1e1f,0_7px_0_rgba(0,0,0,0.45)] sm:text-6xl">
            BLOCK <span className="text-[#63c241]">FORCE</span>
          </h1>
        </div>

        <section className="ore-panel w-full max-w-[380px] p-4 sm:p-5">
          <div className="mb-4 text-center">
            <h2 className="font-mc-ten text-xl tracking-wide text-white [text-shadow:0_2px_0_#1e1e1f] sm:text-2xl">
              Sign In
            </h2>
            <p className="font-mc-ten mt-1 text-xs leading-snug text-[#c6cbd1]">
              Guest or Google Cloud Sync for Mabar &amp; Duel
            </p>
          </div>

          <div className="flex flex-col gap-3">
            <button
              type="button"
              onClick={handleOpenGuest}
              className="ore-btn-green flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2.5 px-5 py-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <User className="h-5 w-5 shrink-0" />
              <span className="font-mc-ten text-lg tracking-wider uppercase sm:text-xl">
                Guest Login
              </span>
            </button>

            <button
              type="button"
              disabled={googleBusy}
              onClick={() => void handleGoogleSignIn()}
              className="ore-btn-stone flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 px-4 py-2 disabled:opacity-60"
            >
              <span className="font-mc-ten text-sm tracking-wider uppercase">
                {googleBusy ? 'Connecting...' : 'Google Account Sync'}
              </span>
            </button>
          </div>

          {googleError && (
            <p className="font-mc-ten mt-2.5 text-center text-[11px] text-[#ffb4a2]">
              {googleError}
            </p>
          )}

          <div className="ore-inset mt-4 px-3 py-2 text-center">
            <p className="font-mc-ten text-[11px] leading-snug text-[#d0d5dc]">
              Creates your Player Name, ID Number &amp; Team Code for Mabar
            </p>
          </div>
        </section>
      </div>

      {/* Ore UI Pop-up Modal: Choose Player Name */}
      {nameModalOpen && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bf-guest-title"
        >
          <form
            onSubmit={handleConfirm}
            className="ore-panel w-full max-w-[420px] p-4 sm:p-5"
          >
            <div className="mb-3 flex items-center justify-between gap-2 border-b-[3px] border-[#1e1e1f] pb-2.5">
              <h3
                id="bf-guest-title"
                className="font-mc-ten text-xl tracking-wide text-white [text-shadow:0_2px_0_#1e1e1f]"
              >
                Create Player
              </h3>
              <button
                type="button"
                aria-label="Close"
                onClick={() => {
                  soundEngine.playClick();
                  setNameModalOpen(false);
                }}
                className="ore-btn-stone flex h-9 w-9 cursor-pointer items-center justify-center"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <label
              htmlFor="bf-player-name"
              className="font-mc-ten block text-sm tracking-wide text-[#e1e4e8]"
            >
              Player Name
            </label>

            <div className="mt-2 flex items-stretch gap-2">
              <input
                id="bf-player-name"
                type="text"
                autoFocus
                maxLength={18}
                value={playerName}
                onChange={(e) => {
                  setPlayerName(e.target.value);
                  setErrorMsg('');
                }}
                placeholder="Enter your name"
                className="ore-inset font-mc-ten min-w-0 flex-1 px-3 py-2.5 text-base tracking-wide text-white placeholder-[#7f848c] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#63c241]"
              />
              <button
                type="button"
                aria-label="Randomize name"
                onClick={() => {
                  soundEngine.playClick();
                  setPlayerName(randomGuestName());
                  setErrorMsg('');
                }}
                className="ore-btn-stone flex w-12 shrink-0 cursor-pointer items-center justify-center"
              >
                <Dices className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-2 flex items-center justify-between text-[11px]">
              <span className="font-mc-ten text-[#ffb4a2]">{errorMsg}</span>
              <span className="font-mc-ten text-[#9ea4ab] tabular-nums">
                {playerName.length}/18
              </span>
            </div>

            <p className="font-mc-ten mt-2 text-xs leading-snug text-[#c6cbd1]">
              An official ID Number will be assigned to your account automatically.
            </p>

            <div className="mt-4 flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setNameModalOpen(false);
                }}
                className="ore-btn-stone font-mc-ten min-h-[44px] flex-1 cursor-pointer px-4 py-2 text-base tracking-wider uppercase"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="ore-btn-green font-mc-ten min-h-[44px] flex-1 cursor-pointer px-4 py-2 text-base tracking-wider uppercase"
              >
                Confirm
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
