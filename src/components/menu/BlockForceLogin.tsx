import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Dices, Eye, EyeOff, Lock, User } from 'lucide-react';
import { createMinecraftEnvironment } from '../../lib/world/environment';
import {
  ARENA_HALF,
  applyStudioEnvironment,
  createBlockForceArena,
  createStudioRenderer,
  detectSoftwareWebGL,
  scheduleNextFrame,
} from '../../lib/world/blockForceScene';
import { randomGuestName } from '../../lib/core/blockForceStore';
import { soundEngine } from '../../lib/core/soundEngine';

interface BlockForceLoginProps {
  initialUsername?: string;
  initialMode?: 'register' | 'login';
  initialNotice?: string;
  onRegister: (username: string, password: string) => Promise<void>;
  onLogin: (username: string, password: string) => Promise<void>;
}

export function BlockForceLogin({
  initialUsername = '',
  initialMode = 'register',
  initialNotice = '',
  onRegister,
  onLogin,
}: BlockForceLoginProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [mode, setMode] = useState<'register' | 'login'>(initialMode);
  const [username, setUsername] = useState(() => initialUsername || randomGuestName());
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState(initialNotice);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const renderer = createStudioRenderer(container, isSoftwareGl, 'balanced');
    const scene = new THREE.Scene();
    const horizon = new THREE.Color('#a3cef4');
    scene.fog = new THREE.Fog(horizon, 88, 280);
    const envTex = applyStudioEnvironment(renderer, scene, isSoftwareGl);
    if (envTex) {
      scene.environmentIntensity = 0.38;
    }

    const camera = new THREE.PerspectiveCamera(
      52,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.2,
      620,
    );

    const sunDir = new THREE.Vector3(0.55, 0.42, -0.72).normalize();
    const hemi = new THREE.HemisphereLight('#6ca6f5', '#233022', 0.50);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight('#fff2d6', 3.0);
    sun.position.copy(sunDir).multiplyScalar(72);
    sun.castShadow = !isSoftwareGl;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -46;
    sun.shadow.camera.right = 46;
    sun.shadow.camera.top = 46;
    sun.shadow.camera.bottom = -46;
    sun.shadow.camera.near = 6;
    sun.shadow.camera.far = 150;
    sun.shadow.bias = -0.0003;
    sun.shadow.normalBias = 0.02;
    sun.shadow.radius = 1.9;
    scene.add(sun);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const env = createMinecraftEnvironment(ARENA_HALF, maxAniso, sunDir, {
      horizonColor: horizon,
      fogNear: 88,
      fogFar: 280,
      isMobile: window.innerWidth < 900,
      skipGroundIsland: true,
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

      const angle = elapsed * 0.11;
      camera.position.set(
        Math.cos(angle) * 54,
        22.0 + Math.sin(elapsed * 0.25) * 1.8,
        Math.sin(angle) * 54,
      );
      camera.lookAt(0, 3.0, 0);

      env.update(elapsed, camera, false);
      arena.update?.(elapsed);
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
      envTex?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const switchMode = (next: 'register' | 'login') => {
    soundEngine.unlock();
    soundEngine.playClick();
    setMode(next);
    setErrorMsg('');
    if (next === 'login' && initialUsername) {
      setUsername(initialUsername);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    soundEngine.unlock();
    setErrorMsg('');

    const cleanedUser = username.replace(/\s+/g, ' ').trim();
    if (cleanedUser.length < 3 || cleanedUser.length > 18) {
      setErrorMsg('Username must be 3 to 18 characters.');
      return;
    }
    if (!/^[a-zA-Z0-9 _.-]+$/.test(cleanedUser)) {
      setErrorMsg('Username can only contain letters, numbers, spaces, dots, hyphens, or underscores.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }
    if (mode === 'register' && password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'register') {
        await onRegister(cleanedUser, password);
      } else {
        await onLogin(cleanedUser, password);
      }
      soundEngine.playClaim();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to process account. Please try again.',
      );
    } finally {
      setBusy(false);
    }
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

      {/* Centered Ore UI Account Setup / Sign-In Card */}
      <div className="relative z-10 flex h-full w-full flex-col items-center justify-center p-4">
        <div className="mb-4 text-center sm:mb-6">
          <h1 className="font-mc-ten text-4xl leading-none tracking-[0.06em] text-white [text-shadow:0_4px_0_#1e1e1f,0_7px_0_rgba(0,0,0,0.45)] sm:text-6xl">
            BLOCK <span className="text-[#63c241]">FORCE</span>
          </h1>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="ore-panel w-full max-w-[400px] p-4 sm:p-5"
        >
          <div className="mb-3 text-center">
            <h2 className="font-mc-ten text-lg tracking-wide text-white [text-shadow:0_2px_0_#1e1e1f] sm:text-xl">
              {mode === 'register' ? 'Create Player Account' : 'Sign In'}
            </h2>
            <p className="font-mc-ten mt-1 text-[11px] leading-snug text-[#c6cbd1]">
              {mode === 'register'
                ? 'Choose a username & password to start playing'
                : 'Enter your account username & password'}
            </p>
          </div>

          <div className="mb-3.5 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => switchMode('register')}
              className={`font-mc-ten min-h-[38px] cursor-pointer text-xs tracking-wider uppercase ${
                mode === 'register' ? 'ore-btn-green' : 'ore-btn-stone'
              }`}
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`font-mc-ten min-h-[38px] cursor-pointer text-xs tracking-wider uppercase ${
                mode === 'login' ? 'ore-btn-green' : 'ore-btn-stone'
              }`}
            >
              Sign In
            </button>
          </div>

          <div className="space-y-3">
            <div>
              <label
                htmlFor="bf-username-input"
                className="font-mc-ten flex items-center gap-1.5 text-xs tracking-wide text-[#e1e4e8]"
              >
                <User className="h-3.5 w-3.5 text-[#8fe06a]" />
                <span>Name / Username</span>
              </label>
              <div className="mt-1 flex items-stretch gap-2">
                <input
                  id="bf-username-input"
                  type="text"
                  autoFocus
                  autoComplete="username"
                  maxLength={18}
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    setErrorMsg('');
                  }}
                  placeholder="Example: StevePro"
                  className="ore-inset font-mc-ten min-w-0 flex-1 px-3 py-2.5 text-sm text-white placeholder-[#7f848c] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#63c241]"
                />
                {mode === 'register' && (
                  <button
                    type="button"
                    aria-label="Randomize username"
                    onClick={() => {
                      soundEngine.playClick();
                      setUsername(randomGuestName());
                      setErrorMsg('');
                    }}
                    className="ore-btn-stone flex w-11 shrink-0 cursor-pointer items-center justify-center"
                  >
                    <Dices className="h-4 w-4" />
                  </button>
                )}
              </div>
              <div className="mt-1 flex justify-end">
                <span className="font-mc-ten text-[10px] text-[#9ea4ab] tabular-nums">
                  {username.length}/18
                </span>
              </div>
            </div>

            <div>
              <label
                htmlFor="bf-password-input"
                className="font-mc-ten flex items-center gap-1.5 text-xs tracking-wide text-[#e1e4e8]"
              >
                <Lock className="h-3.5 w-3.5 text-[#8fe06a]" />
                <span>Password</span>
              </label>
              <div className="mt-1 flex items-stretch gap-2">
                <input
                  id="bf-password-input"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  maxLength={72}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setErrorMsg('');
                  }}
                  placeholder="Minimum 6 characters"
                  className="ore-inset font-mc-ten min-w-0 flex-1 px-3 py-2.5 text-sm text-white placeholder-[#7f848c] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#63c241]"
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => {
                    soundEngine.playClick();
                    setShowPassword((prev) => !prev);
                  }}
                  className="ore-btn-stone flex w-11 shrink-0 cursor-pointer items-center justify-center"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {mode === 'register' && (
              <div>
                <label
                  htmlFor="bf-confirm-password-input"
                  className="font-mc-ten flex items-center gap-1.5 text-xs tracking-wide text-[#e1e4e8]"
                >
                  <Lock className="h-3.5 w-3.5 text-[#8fe06a]" />
                  <span>Confirm Password</span>
                </label>
                <input
                  id="bf-confirm-password-input"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  maxLength={72}
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    setErrorMsg('');
                  }}
                  placeholder="Re-enter password"
                  className="ore-inset font-mc-ten mt-1 w-full px-3 py-2.5 text-sm text-white placeholder-[#7f848c] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#63c241]"
                />
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="ore-warning mt-3 px-2.5 py-2 text-center">
              <p className="font-mc-ten text-[11px] leading-snug text-[#ffe39c]">
                {errorMsg}
              </p>
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="ore-btn-green font-mc-ten mt-4 flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 px-4 py-2.5 text-base tracking-wider uppercase disabled:opacity-60"
          >
            {busy
              ? 'Loading...'
              : mode === 'register'
                ? 'Create Account & Play'
                : 'Enter Game'}
          </button>

          <div className="ore-inset mt-3 px-3 py-2 text-center">
            <p className="font-mc-ten text-[10px] leading-snug text-[#cfd4dc]">
              Ready for Skirmish vs Bots &amp; Target Range training with no email required.
            </p>
          </div>
        </form>
      </div>
    </div>
  );
}
