import * as THREE from 'three';
import type { ArenaCollider, RagdollVisualRig } from '../world/blockForceScene';
import { getArenaTerrainY } from '../world/arenaTerrain';

// Matches MinecraftHumanoidRig's vanilla scale ((1 / 16) * 0.9375)
const BASE_PIXEL_SCALE = (1 / 16) * 0.9375;

const NODE_PELVIS = 0;
const NODE_CHEST = 1;
const NODE_HEAD = 2;
const NODE_R_SHOULDER = 3;
const NODE_L_SHOULDER = 4;
const NODE_R_HAND = 5;
const NODE_L_HAND = 6;
const NODE_R_FOOT = 7;
const NODE_L_FOOT = 8;
const NODE_COUNT = 9;

interface RagdollNode {
  pos: THREE.Vector3;
  prevPos: THREE.Vector3;
  radius: number;
  invMass: number;
  grounded: boolean;
}

export interface HumanoidRagdoll {
  visual: RagdollVisualRig;
  nodes: RagdollNode[];
  pixelScale: number;
  scaleMultiplier: number;
  life: number;
  maxLife: number;
  fadeSec: number;
  sleepTimer: number;
  settled: boolean;
  lastPushSoundAt: number;
  fadeMats?: THREE.Material[];
  fadeShadowMeshes?: THREE.Mesh[];
  dispose: () => void;
}

// Reusable scratch math objects (zero per-frame allocations)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _torsoUp = new THREE.Vector3();
const _torsoRight = new THREE.Vector3();
const _torsoFwd = new THREE.Vector3();
const _torsoBack = new THREE.Vector3();
const _torsoDown = new THREE.Vector3();
const _hipR = new THREE.Vector3();
const _hipL = new THREE.Vector3();
const _midSh = new THREE.Vector3();
const _segDir = new THREE.Vector3();
const _closestPt = new THREE.Vector3();
const _rotMat = new THREE.Matrix4();
const _torsoQuat = new THREE.Quaternion();
const _invTorsoQuat = new THREE.Quaternion();
const _deltaQ = new THREE.Quaternion();
const _worldQ = new THREE.Quaternion();

function setSafeUnitVectors(
  out: THREE.Quaternion,
  from: THREE.Vector3,
  to: THREE.Vector3,
  fallbackAxis: THREE.Vector3,
) {
  const dot = from.dot(to);
  if (dot < -0.999) {
    out.setFromAxisAngle(fallbackAxis, Math.PI);
  } else {
    out.setFromUnitVectors(from, to);
  }
}

function readLocalPointInWorld(
  obj: THREE.Object3D,
  lx: number,
  ly: number,
  lz: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  return out.set(lx, ly, lz).applyMatrix4(obj.matrixWorld);
}

function solveDistConstraint(
  a: RagdollNode,
  b: RagdollNode,
  restLen: number,
  stiffness = 1.0,
) {
  _v1.subVectors(b.pos, a.pos);
  const dist = _v1.length();
  if (dist < 1e-6) return;
  const invSum = a.invMass + b.invMass;
  if (invSum <= 0) return;
  const diff = ((dist - restLen) / dist) * stiffness;
  const corrA = (a.invMass / invSum) * diff;
  const corrB = (b.invMass / invSum) * diff;
  a.pos.addScaledVector(_v1, corrA);
  b.pos.addScaledVector(_v1, -corrB);
}

function solveMinDistConstraint(
  a: RagdollNode,
  b: RagdollNode,
  minLen: number,
  stiffness = 0.85,
) {
  _v1.subVectors(b.pos, a.pos);
  const dist = _v1.length();
  if (dist >= minLen || dist < 1e-6) return;
  const invSum = a.invMass + b.invMass;
  if (invSum <= 0) return;
  const diff = ((dist - minLen) / dist) * stiffness;
  a.pos.addScaledVector(_v1, (a.invMass / invSum) * diff);
  b.pos.addScaledVector(_v1, -(b.invMass / invSum) * diff);
}

export function createHumanoidRagdoll(
  visual: RagdollVisualRig,
  options: {
    hitOrigin?: THREE.Vector3;
    hitDir?: THREE.Vector3;
    hitPower?: number;
    isExplosion?: boolean;
    initialVel?: THREE.Vector3;
    maxLife?: number;
  } = {},
): HumanoidRagdoll {
  const s = visual.scaleMultiplier || 1;
  const P = BASE_PIXEL_SCALE * s;
  const { humanoid } = visual;

  visual.group.updateMatrixWorld(true);

  const pPelvis = readLocalPointInWorld(humanoid.waist, 0, 0, 0, new THREE.Vector3());
  const pChest = readLocalPointInWorld(humanoid.body, 0, 0, 0, new THREE.Vector3());
  const pHead = readLocalPointInWorld(humanoid.head, 0, 4.5, 0, new THREE.Vector3());
  const pRShoulder = readLocalPointInWorld(humanoid.rightArm, 0, 0, 0, new THREE.Vector3());
  const pLShoulder = readLocalPointInWorld(humanoid.leftArm, 0, 0, 0, new THREE.Vector3());
  const pRHand = readLocalPointInWorld(humanoid.rightArm, 0, -10.5, 0, new THREE.Vector3());
  const pLHand = readLocalPointInWorld(humanoid.leftArm, 0, -10.5, 0, new THREE.Vector3());
  const pRFoot = humanoid.rightKnee
    ? readLocalPointInWorld(humanoid.rightKnee, 0, -6.0, 0, new THREE.Vector3())
    : readLocalPointInWorld(humanoid.rightLeg, 0, -11.5, 0, new THREE.Vector3());
  const pLFoot = humanoid.leftKnee
    ? readLocalPointInWorld(humanoid.leftKnee, 0, -6.0, 0, new THREE.Vector3())
    : readLocalPointInWorld(humanoid.leftLeg, 0, -11.5, 0, new THREE.Vector3());

  // Re-anchor humanoid root directly to world pelvis so bone positions update cleanly without gimbal/pivot offset
  visual.group.position.set(0, 0, 0);
  visual.group.rotation.set(0, 0, 0);
  humanoid.root.rotation.set(0, 0, 0);
  humanoid.root.position.copy(pPelvis);
  humanoid.waist.position.set(0, 0, 0);
  humanoid.waist.rotation.set(0, 0, 0);
  humanoid.body.position.set(0, 12, 0);
  humanoid.body.rotation.set(0, 0, 0);
  humanoid.head.position.set(0, 0, 0);
  humanoid.rightArm.position.set(5, -2, 0);
  humanoid.leftArm.position.set(-5, -2, 0);
  humanoid.rightLeg.position.set(1.9, 0, 0);
  humanoid.leftLeg.position.set(-1.9, 0, 0);
  // Keep current articulated knee angle at frame 0 (no snap) — relaxes smoothly as body falls
  if (humanoid.rightKnee) {
    humanoid.rightKnee.rotation.x = THREE.MathUtils.clamp(humanoid.rightKnee.rotation.x, -0.65, 0);
  }
  if (humanoid.leftKnee) {
    humanoid.leftKnee.rotation.x = THREE.MathUtils.clamp(humanoid.leftKnee.rotation.x, -0.65, 0);
  }

  const initialPositions = [
    pPelvis,
    pChest,
    pHead,
    pRShoulder,
    pLShoulder,
    pRHand,
    pLHand,
    pRFoot,
    pLFoot,
  ];
  const radii = [
    0.17 * s, // pelvis
    0.21 * s, // chest
    0.22 * s, // head
    0.13 * s, // rShoulder
    0.13 * s, // lShoulder
    0.11 * s, // rHand
    0.11 * s, // lHand
    0.12 * s, // rFoot
    0.12 * s, // lFoot
  ];
  const invMasses = [
    1 / 2.2, // pelvis
    1 / 2.4, // chest
    1 / 1.15, // head
    1 / 1.1, // rShoulder
    1 / 1.1, // lShoulder
    1 / 0.65, // rHand
    1 / 0.65, // lHand
    1 / 0.9, // rFoot
    1 / 0.9, // lFoot
  ];

  // Initial Verlet velocity impulse (converted to prevPos = pos - vel * refDt)
  const refDt = 1 / 60;
  const hitDir = options.hitDir ? options.hitDir.clone().normalize() : new THREE.Vector3(0, 0, 1);
  const hitPower = options.hitPower ?? 1.0;
  const isBlast = Boolean(options.isExplosion);
  const hitY = options.hitOrigin ? options.hitOrigin.y - pPelvis.y + 0.7 * s : 1.1 * s;
  const lateralBias = (Math.random() > 0.5 ? 1 : -1) * (0.65 + Math.random() * 0.85);
  const twistBias = (Math.random() - 0.5) * 2.2;

  const nodes: RagdollNode[] = initialPositions.map((pos, idx) => {
    const v = new THREE.Vector3();
    if (options.initialVel) {
      v.addScaledVector(options.initialVel, 0.55);
    }

    if (isBlast) {
      const blastMult = idx === NODE_CHEST || idx === NODE_HEAD ? 1.15 : 0.95;
      v.x += hitDir.x * (5.4 * hitPower * blastMult) + (Math.random() - 0.5) * 2.4;
      v.y += 3.2 * hitPower + Math.random() * 2.6;
      v.z += hitDir.z * (5.4 * hitPower * blastMult) + (Math.random() - 0.5) * 2.4;
    } else {
      // Bullet kill impulse focused at the struck region so upper-chest/headshots snap upper body back realistically
      const hitHead = hitY >= 1.32 * s;
      const hitMid = hitY >= 0.72 * s && !hitHead;
      let weight = 0.55;
      if (idx === NODE_HEAD) weight = hitHead ? 1.55 : 0.85;
      else if (idx === NODE_CHEST) weight = hitHead ? 1.1 : hitMid ? 1.25 : 0.75;
      else if (idx === NODE_R_SHOULDER || idx === NODE_L_SHOULDER) weight = hitMid || hitHead ? 0.95 : 0.65;
      else if (idx === NODE_PELVIS) weight = hitMid ? 0.75 : 0.95;
      else if (idx === NODE_R_HAND || idx === NODE_L_HAND) weight = 0.8;
      else weight = hitHead || hitMid ? 0.18 : 0.9; // feet drag slightly behind to trigger realistic topple

      const spd = (2.6 + Math.random() * 0.9) * hitPower * weight;
      v.x += hitDir.x * spd;
      v.z += hitDir.z * spd;
      v.y += idx === NODE_HEAD || idx === NODE_CHEST ? 0.55 * hitPower : 0.15;

      // Subtle lateral twist & knee buckle asymmetry so no two deaths collapse identically
      if (idx === NODE_R_SHOULDER) {
        v.x += -hitDir.z * twistBias;
        v.z += hitDir.x * twistBias;
      } else if (idx === NODE_L_SHOULDER) {
        v.x -= -hitDir.z * twistBias;
        v.z -= hitDir.x * twistBias;
      } else if (idx === NODE_R_FOOT || idx === NODE_L_FOOT) {
        const legSign = idx === NODE_R_FOOT ? 1 : -1;
        v.x += (-hitDir.z * lateralBias * 0.45 + hitDir.x * legSign * 0.35);
        v.z += (hitDir.x * lateralBias * 0.45 + hitDir.z * legSign * 0.35);
      }
    }

    return {
      pos: pos.clone(),
      prevPos: pos.clone().addScaledVector(v, -refDt),
      radius: radii[idx],
      invMass: invMasses[idx],
      grounded: false,
    };
  });

  const ragdoll: HumanoidRagdoll = {
    visual,
    nodes,
    pixelScale: P,
    scaleMultiplier: s,
    life: 0,
    maxLife: options.maxLife ?? 22,
    fadeSec: 2.4,
    sleepTimer: 0,
    settled: false,
    lastPushSoundAt: -10,
    dispose: () => {
      if (ragdoll.fadeMats) {
        for (let i = 0; i < ragdoll.fadeMats.length; i++) {
          ragdoll.fadeMats[i].dispose();
        }
        ragdoll.fadeMats.length = 0;
      }
      if (ragdoll.fadeShadowMeshes) {
        ragdoll.fadeShadowMeshes.length = 0;
      }
      visual.dispose();
    },
  };

  syncRagdollVisuals(ragdoll);
  return ragdoll;
}

function solveRagdollConstraints(ragdoll: HumanoidRagdoll) {
  const { nodes, pixelScale: P } = ragdoll;
  const pelvis = nodes[NODE_PELVIS];
  const chest = nodes[NODE_CHEST];
  const head = nodes[NODE_HEAD];
  const rSh = nodes[NODE_R_SHOULDER];
  const lSh = nodes[NODE_L_SHOULDER];
  const rHand = nodes[NODE_R_HAND];
  const lHand = nodes[NODE_L_HAND];
  const rFoot = nodes[NODE_R_FOOT];
  const lFoot = nodes[NODE_L_FOOT];

  const torsoLen = 12 * P;
  const shHalf = 5 * P;
  const shHeight = 10 * P;
  const neckLen = 4.5 * P;
  const armLen = 10.5 * P;
  const legLen = 11.5 * P;
  const hipHalf = 1.9 * P;
  const shDiagPelvis = Math.hypot(5, 10) * P;
  const shDiagChest = Math.hypot(5, 2) * P;

  for (let iter = 0; iter < 4; iter++) {
    // 1. Spine + shoulder rigid frame distances
    solveDistConstraint(pelvis, chest, torsoLen, 1.0);
    solveDistConstraint(rSh, lSh, shHalf * 2, 1.0);
    solveDistConstraint(chest, rSh, shDiagChest, 0.9);
    solveDistConstraint(chest, lSh, shDiagChest, 0.9);
    solveDistConstraint(pelvis, rSh, shDiagPelvis, 0.9);
    solveDistConstraint(pelvis, lSh, shDiagPelvis, 0.9);

    // Project shoulders onto orthonormal frame around pelvis->chest so torso voxel never folds flat
    _torsoUp.subVectors(chest.pos, pelvis.pos);
    const upLen = _torsoUp.length();
    if (upLen > 1e-5) {
      _torsoUp.multiplyScalar(1 / upLen);
      _torsoRight.subVectors(rSh.pos, lSh.pos);
      _torsoRight.addScaledVector(_torsoUp, -_torsoRight.dot(_torsoUp));
      const rLen = _torsoRight.length();
      if (rLen > 1e-5) {
        _torsoRight.multiplyScalar(1 / rLen);
        _midSh.copy(pelvis.pos).addScaledVector(_torsoUp, shHeight);
        rSh.pos.lerp(_v2.copy(_midSh).addScaledVector(_torsoRight, shHalf), 0.75);
        lSh.pos.lerp(_v2.copy(_midSh).addScaledVector(_torsoRight, -shHalf), 0.75);
      }
    } else {
      _torsoUp.set(0, 1, 0);
      _torsoRight.set(1, 0, 0);
    }

    // 2. Head & neck cone limit (prevents neck snapping completely upside-down inside chest)
    solveDistConstraint(chest, head, neckLen, 1.0);
    solveMinDistConstraint(pelvis, head, 13.6 * P, 0.8);
    _v1.subVectors(head.pos, chest.pos);
    const hLen = _v1.length();
    if (hLen > 1e-5) {
      _v1.multiplyScalar(1 / hLen);
      const dotUp = _v1.dot(_torsoUp);
      if (dotUp < 0.42) {
        // Blend head direction back into valid ~65deg neck cone
        _v2.copy(_v1).addScaledVector(_torsoUp, 0.42 - dotUp).normalize();
        head.pos.copy(chest.pos).addScaledVector(_v2, neckLen);
      }
    }

    // 3. Arms + self-collision against chest/pelvis
    solveDistConstraint(rSh, rHand, armLen, 1.0);
    solveDistConstraint(lSh, lHand, armLen, 1.0);
    solveMinDistConstraint(chest, rHand, 5.4 * P, 0.7);
    solveMinDistConstraint(pelvis, rHand, 5.4 * P, 0.7);
    solveMinDistConstraint(chest, lHand, 5.4 * P, 0.7);
    solveMinDistConstraint(pelvis, lHand, 5.4 * P, 0.7);

    // 4. Legs tethered to exact left/right hip sockets on pelvis + hip cone & foot separation
    _hipR.copy(pelvis.pos).addScaledVector(_torsoRight, hipHalf);
    _v1.subVectors(rFoot.pos, _hipR);
    const rLegDist = _v1.length();
    if (rLegDist > 1e-5) {
      const diff = (rLegDist - legLen) / rLegDist;
      rFoot.pos.addScaledVector(_v1, -0.78 * diff);
      pelvis.pos.addScaledVector(_v1, 0.22 * diff);
    }

    _hipL.copy(pelvis.pos).addScaledVector(_torsoRight, -hipHalf);
    _v1.subVectors(lFoot.pos, _hipL);
    const lLegDist = _v1.length();
    if (lLegDist > 1e-5) {
      const diff = (lLegDist - legLen) / lLegDist;
      lFoot.pos.addScaledVector(_v1, -0.78 * diff);
      pelvis.pos.addScaledVector(_v1, 0.22 * diff);
    }

    // Prevent legs from hyperextending backward behind the torso
    _torsoDown.copy(_torsoUp).negate();
    _torsoFwd.crossVectors(_torsoUp, _torsoRight).normalize(); // faces +Z back in Three.js or -Z front; wait: check hip bend
    // Simple universal hip cone limit around -torsoUp (allows sitting / forward fold / side splay up to ~115 deg)
    _v1.subVectors(rFoot.pos, _hipR);
    const rlLen = _v1.length();
    if (rlLen > 1e-5) {
      _v1.multiplyScalar(1 / rlLen);
      const d = _v1.dot(_torsoDown);
      if (d < -0.35) {
        _v2.copy(_v1).addScaledVector(_torsoDown, -0.35 - d).normalize();
        rFoot.pos.copy(_hipR).addScaledVector(_v2, legLen);
      }
    }
    _v1.subVectors(lFoot.pos, _hipL);
    const llLen = _v1.length();
    if (llLen > 1e-5) {
      _v1.multiplyScalar(1 / llLen);
      const d = _v1.dot(_torsoDown);
      if (d < -0.35) {
        _v2.copy(_v1).addScaledVector(_torsoDown, -0.35 - d).normalize();
        lFoot.pos.copy(_hipL).addScaledVector(_v2, legLen);
      }
    }

    solveMinDistConstraint(rFoot, lFoot, 3.3 * P, 0.65);
    solveMinDistConstraint(chest, rFoot, 10.5 * P, 0.6);
    solveMinDistConstraint(chest, lFoot, 10.5 * P, 0.6);
  }
}

function resolveRagdollEnvironment(
  ragdoll: HumanoidRagdoll,
  colliders: readonly ArenaCollider[],
  subDt: number,
  arenaBound = 55.3,
) {
  const { nodes } = ragdoll;
  for (let ni = 0; ni < NODE_COUNT; ni++) {
    const n = nodes[ni];
    const r = n.radius;
    n.grounded = false;

    // 1. Arena bounds
    const maxB = arenaBound - r;
    if (n.pos.x < -maxB) {
      n.pos.x = -maxB;
      const vx = n.pos.x - n.prevPos.x;
      if (vx < 0) n.prevPos.x = n.pos.x + vx * 0.2;
    } else if (n.pos.x > maxB) {
      n.pos.x = maxB;
      const vx = n.pos.x - n.prevPos.x;
      if (vx > 0) n.prevPos.x = n.pos.x + vx * 0.2;
    }
    if (n.pos.z < -maxB) {
      n.pos.z = -maxB;
      const vz = n.pos.z - n.prevPos.z;
      if (vz < 0) n.prevPos.z = n.pos.z + vz * 0.2;
    } else if (n.pos.z > maxB) {
      n.pos.z = maxB;
      const vz = n.pos.z - n.prevPos.z;
      if (vz > 0) n.prevPos.z = n.pos.z + vz * 0.2;
    }

    // 2. Arena AABB obstacles (crates, walls, pillars)
    for (let ci = 0; ci < colliders.length; ci++) {
      const c = colliders[ci];
      if (c.walkSolid === false) continue;
      if (
        n.pos.x + r <= c.minX ||
        n.pos.x - r >= c.maxX ||
        n.pos.y + r <= c.minY ||
        n.pos.y - r >= c.maxY ||
        n.pos.z + r <= c.minZ ||
        n.pos.z - r >= c.maxZ
      ) {
        continue;
      }

      const cx = Math.max(c.minX, Math.min(n.pos.x, c.maxX));
      const cy = Math.max(c.minY, Math.min(n.pos.y, c.maxY));
      const cz = Math.max(c.minZ, Math.min(n.pos.z, c.maxZ));

      const dx = n.pos.x - cx;
      const dy = n.pos.y - cy;
      const dz = n.pos.z - cz;
      const dSq = dx * dx + dy * dy + dz * dz;

      if (dSq > 1e-8) {
        if (dSq < r * r) {
          const dist = Math.sqrt(dSq);
          const nx = dx / dist;
          const ny = dy / dist;
          const nz = dz / dist;
          const pen = r - dist;
          n.pos.x += nx * pen;
          n.pos.y += ny * pen;
          n.pos.z += nz * pen;

          if (ny > 0.65) {
            n.grounded = true;
          }

          // Slide friction & bounce cancellation along contact normal
          const vx = n.pos.x - n.prevPos.x;
          const vy = n.pos.y - n.prevPos.y;
          const vz = n.pos.z - n.prevPos.z;
          const vn = vx * nx + vy * ny + vz * nz;
          if (vn < 0) {
            const bounce = vn / Math.max(1e-4, subDt) < -1.5 ? 0.14 : 0;
            const tx = vx - nx * vn;
            const ty = vy - ny * vn;
            const tz = vz - nz * vn;
            const fric = ny > 0.65 ? 0.78 : 0.88;
            n.prevPos.x = n.pos.x - (tx * fric - nx * vn * bounce);
            n.prevPos.y = n.pos.y - (ty * fric - ny * vn * bounce);
            n.prevPos.z = n.pos.z - (tz * fric - nz * vn * bounce);
          }
        }
      } else {
        // Center is deeply inside collider: push out along nearest face
        const px0 = n.pos.x - c.minX;
        const px1 = c.maxX - n.pos.x;
        const py0 = n.pos.y - c.minY;
        const py1 = c.maxY - n.pos.y;
        const pz0 = n.pos.z - c.minZ;
        const pz1 = c.maxZ - n.pos.z;
        const minPen = Math.min(px0, px1, py0, py1, pz0, pz1);
        if (minPen === py1) {
          n.pos.y = c.maxY + r;
          n.grounded = true;
        } else if (minPen === px0) {
          n.pos.x = c.minX - r;
        } else if (minPen === px1) {
          n.pos.x = c.maxX + r;
        } else if (minPen === pz0) {
          n.pos.z = c.minZ - r;
        } else if (minPen === pz1) {
          n.pos.z = c.maxZ + r;
        } else {
          n.pos.y = c.minY - r;
        }
      }
    }

    // 3. Sculpted island terrain floor (y = terrainY + r)
    const floorY = Math.max(-0.35, getArenaTerrainY(n.pos.x, n.pos.z));
    if (n.pos.y < floorY + r) {
      const vx = n.pos.x - n.prevPos.x;
      const vy = n.pos.y - n.prevPos.y;
      const vz = n.pos.z - n.prevPos.z;
      n.pos.y = floorY + r;
      n.grounded = true;

      const fric = 0.78;
      const vertSpeed = vy / Math.max(1e-4, subDt);
      const bounceVy = vertSpeed < -1.8 ? -vy * 0.14 : 0;
      n.prevPos.x = n.pos.x - vx * fric;
      n.prevPos.z = n.pos.z - vz * fric;
      n.prevPos.y = n.pos.y - bounceVy;
    }
  }
}

export function syncRagdollVisuals(ragdoll: HumanoidRagdoll) {
  const { nodes, visual, pixelScale: P } = ragdoll;
  const { humanoid } = visual;

  const pelvis = nodes[NODE_PELVIS].pos;
  const chest = nodes[NODE_CHEST].pos;
  const head = nodes[NODE_HEAD].pos;
  const rSh = nodes[NODE_R_SHOULDER].pos;
  const lSh = nodes[NODE_L_SHOULDER].pos;
  const rHand = nodes[NODE_R_HAND].pos;
  const lHand = nodes[NODE_L_HAND].pos;
  const rFoot = nodes[NODE_R_FOOT].pos;
  const lFoot = nodes[NODE_L_FOOT].pos;

  _torsoUp.subVectors(chest, pelvis);
  if (_torsoUp.lengthSq() < 1e-8) _torsoUp.set(0, 1, 0);
  else _torsoUp.normalize();

  _torsoRight.subVectors(rSh, lSh);
  _torsoRight.addScaledVector(_torsoUp, -_torsoRight.dot(_torsoUp));
  if (_torsoRight.lengthSq() < 1e-8) {
    _torsoRight.set(1, 0, 0).cross(_torsoUp);
    if (_torsoRight.lengthSq() < 1e-8) _torsoRight.set(1, 0, 0);
  }
  _torsoRight.normalize();

  // In mirrored Three.js humanoid coords: +X = right, +Y = up, +Z = back (-Z = face front)
  _torsoBack.crossVectors(_torsoRight, _torsoUp).normalize();
  _rotMat.makeBasis(_torsoRight, _torsoUp, _torsoBack);
  _torsoQuat.setFromRotationMatrix(_rotMat);
  _invTorsoQuat.copy(_torsoQuat).conjugate();

  humanoid.root.position.copy(pelvis);
  humanoid.waist.quaternion.copy(_torsoQuat);

  // Head
  _v1.subVectors(head, chest);
  if (_v1.lengthSq() > 1e-8) {
    _v1.normalize();
    setSafeUnitVectors(_deltaQ, _torsoUp, _v1, _torsoRight);
    _worldQ.multiplyQuaternions(_deltaQ, _torsoQuat);
    humanoid.head.quaternion.multiplyQuaternions(_invTorsoQuat, _worldQ);
  }

  // Arms (-Y downward bone direction in torso space)
  _torsoDown.copy(_torsoUp).negate();

  _v1.subVectors(rHand, rSh);
  if (_v1.lengthSq() > 1e-8) {
    _v1.normalize();
    setSafeUnitVectors(_deltaQ, _torsoDown, _v1, _torsoRight);
    _worldQ.multiplyQuaternions(_deltaQ, _torsoQuat);
    humanoid.rightArm.quaternion.multiplyQuaternions(_invTorsoQuat, _worldQ);
  }

  _v1.subVectors(lHand, lSh);
  if (_v1.lengthSq() > 1e-8) {
    _v1.normalize();
    setSafeUnitVectors(_deltaQ, _torsoDown, _v1, _torsoRight);
    _worldQ.multiplyQuaternions(_deltaQ, _torsoQuat);
    humanoid.leftArm.quaternion.multiplyQuaternions(_invTorsoQuat, _worldQ);
  }

  // Legs (direct children of root whose rotation is identity; hip positions rotated by torsoQuat)
  const hipHalfPx = 1.9;
  const hipHalfMeters = hipHalfPx * P;

  humanoid.rightLeg.position.set(hipHalfPx, 0, 0).applyQuaternion(_torsoQuat);
  humanoid.leftLeg.position.set(-hipHalfPx, 0, 0).applyQuaternion(_torsoQuat);

  _hipR.copy(pelvis).addScaledVector(_torsoRight, hipHalfMeters);
  _v1.subVectors(rFoot, _hipR);
  if (_v1.lengthSq() > 1e-8) {
    _v1.normalize();
    setSafeUnitVectors(_deltaQ, _torsoDown, _v1, _torsoRight);
    humanoid.rightLeg.quaternion.multiplyQuaternions(_deltaQ, _torsoQuat);
  }

  _hipL.copy(pelvis).addScaledVector(_torsoRight, -hipHalfMeters);
  _v1.subVectors(lFoot, _hipL);
  if (_v1.lengthSq() > 1e-8) {
    _v1.normalize();
    setSafeUnitVectors(_deltaQ, _torsoDown, _v1, _torsoRight);
    humanoid.leftLeg.quaternion.multiplyQuaternions(_deltaQ, _torsoQuat);
  }
}

export function stepRagdollPhysics(
  ragdoll: HumanoidRagdoll,
  dt: number,
  colliders: readonly ArenaCollider[],
  arenaBound = 55.3,
): boolean {
  ragdoll.life += dt;
  if (ragdoll.life >= ragdoll.maxLife) {
    return false;
  }

  // Smoothly fade opacity to zero at end of life without shrinking the ragdoll body
  const remain = ragdoll.maxLife - ragdoll.life;
  if (remain < ragdoll.fadeSec) {
    if (!ragdoll.fadeMats) {
      const matMap = new Map<THREE.Material, THREE.Material>();
      const clonedList: THREE.Material[] = [];
      const shadowMeshes: THREE.Mesh[] = [];
      const cloneFadeMat = (m: THREE.Material): THREE.Material => {
        const existing = matMap.get(m);
        if (existing) return existing;
        const cm = m.clone();
        cm.transparent = true;
        cm.depthWrite = false;
        if (cm.alphaTest > 0.01) cm.alphaTest = 0.01;
        cm.needsUpdate = true;
        matMap.set(m, cm);
        clonedList.push(cm);
        return cm;
      };
      ragdoll.visual.group.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh) || !obj.material) return;
        if (obj.castShadow) shadowMeshes.push(obj);
        if (Array.isArray(obj.material)) {
          obj.material = obj.material.map(cloneFadeMat);
        } else {
          obj.material = cloneFadeMat(obj.material);
        }
      });
      ragdoll.fadeMats = clonedList;
      ragdoll.fadeShadowMeshes = shadowMeshes;
    }
    const alpha = Math.max(0, Math.min(1, remain / ragdoll.fadeSec));
    for (let i = 0; i < ragdoll.fadeMats.length; i++) {
      ragdoll.fadeMats[i].opacity = alpha;
    }
    if (alpha < 0.45 && ragdoll.fadeShadowMeshes && ragdoll.fadeShadowMeshes.length > 0) {
      for (let i = 0; i < ragdoll.fadeShadowMeshes.length; i++) {
        ragdoll.fadeShadowMeshes[i].castShadow = false;
      }
      ragdoll.fadeShadowMeshes.length = 0;
    }
  }

  if (ragdoll.settled) {
    ragdoll.visual.humanoid.eyes?.update({ dt, dead: true });
    return true;
  }

  const subSteps = dt > 0.016 ? 2 : 1;
  const subDt = dt / subSteps;
  const gravity = 21.5;
  const airDamp = Math.exp(-1.15 * subDt);
  const dtSq = subDt * subDt;

  let maxMotionSq = 0;
  let groundedCount = 0;

  for (let step = 0; step < subSteps; step++) {
    for (let i = 0; i < NODE_COUNT; i++) {
      const n = ragdoll.nodes[i];
      const vx = (n.pos.x - n.prevPos.x) * airDamp;
      const vy = (n.pos.y - n.prevPos.y) * airDamp;
      const vz = (n.pos.z - n.prevPos.z) * airDamp;
      n.prevPos.copy(n.pos);
      n.pos.x += vx;
      n.pos.y += vy - gravity * dtSq;
      n.pos.z += vz;
    }

    solveRagdollConstraints(ragdoll);
    resolveRagdollEnvironment(ragdoll, colliders, subDt, arenaBound);
  }

  // Smoothly relax articulated knees toward a natural limp dead rest angle
  const { humanoid } = ragdoll.visual;
  humanoid.eyes?.update({ dt, dead: true });
  if (humanoid.rightKnee) {
    humanoid.rightKnee.rotation.x = THREE.MathUtils.damp(humanoid.rightKnee.rotation.x, -0.14, 5.5, dt);
  }
  if (humanoid.leftKnee) {
    humanoid.leftKnee.rotation.x = THREE.MathUtils.damp(humanoid.leftKnee.rotation.x, -0.18, 5.5, dt);
  }

  const invDt = 1 / Math.max(1e-4, dt);
  for (let i = 0; i < NODE_COUNT; i++) {
    const n = ragdoll.nodes[i];
    if (n.grounded) groundedCount++;
    const vx = (n.pos.x - n.prevPos.x) * invDt;
    const vy = (n.pos.y - n.prevPos.y) * invDt;
    const vz = (n.pos.z - n.prevPos.z) * invDt;
    const spdSq = vx * vx + vy * vy + vz * vz;
    if (spdSq > maxMotionSq) maxMotionSq = spdSq;
  }

  if (groundedCount >= 4 && maxMotionSq < 0.025) {
    ragdoll.sleepTimer += dt;
    // Gentle micro-drift damping as body settles on floor
    for (let i = 0; i < NODE_COUNT; i++) {
      const n = ragdoll.nodes[i];
      n.prevPos.lerp(n.pos, 0.25);
    }
    if (ragdoll.sleepTimer >= 0.45) {
      ragdoll.settled = true;
      for (let i = 0; i < NODE_COUNT; i++) {
        ragdoll.nodes[i].prevPos.copy(ragdoll.nodes[i].pos);
      }
    }
  } else {
    ragdoll.sleepTimer = 0;
  }

  syncRagdollVisuals(ragdoll);
  return true;
}

/**
 * Applies realistic push/kick physics when the moving player collides with any part of a ragdoll.
 * Returns normalized push intensity (0..1) if contact occurred.
 */
export function applyPlayerPushToRagdoll(
  ragdoll: HumanoidRagdoll,
  playerPos: THREE.Vector3,
  playerFootY: number,
  playerHorizVel: THREE.Vector3,
  playerRadius: number,
  dt: number,
): number {
  if (ragdoll.settled) return 0;

  const { nodes } = ragdoll;
  const headTopY = playerPos.y + 0.18;
  const playerSpeed = Math.hypot(playerHorizVel.x, playerHorizVel.z);
  const subDt = Math.max(1 / 120, Math.min(dt, 0.033));
  let maxContactStrength = 0;
  let pushedAny = false;

  for (let i = 0; i < NODE_COUNT; i++) {
    const n = nodes[i];
    if (n.pos.y + n.radius < playerFootY - 0.06 || n.pos.y - n.radius > headTopY) {
      continue;
    }

    const dx = n.pos.x - playerPos.x;
    const dz = n.pos.z - playerPos.z;
    const minDist = playerRadius + n.radius * 0.92;
    const dSq = dx * dx + dz * dz;
    if (dSq >= minDist * minDist) continue;

    pushedAny = true;
    ragdoll.settled = false;
    ragdoll.sleepTimer = 0;

    let nx: number;
    let nz: number;
    const dist = Math.sqrt(dSq);
    if (dist > 1e-4) {
      nx = dx / dist;
      nz = dz / dist;
    } else if (playerSpeed > 0.1) {
      nx = playerHorizVel.x / playerSpeed;
      nz = playerHorizVel.z / playerSpeed;
    } else {
      nx = 1;
      nz = 0;
    }

    const overlap = minDist - dist;
    // Positional separation (limbs flex easily; torso yields firmly)
    n.pos.x += nx * overlap;
    n.pos.z += nz * overlap;

    // Velocity transfer scaled by player speed + mass response (limbs kick further than torso)
    const mobility = i >= NODE_R_HAND ? 1.25 : i === NODE_HEAD ? 1.15 : 0.85;
    const radialKick = (1.1 + playerSpeed * 0.58) * mobility;
    const followX = playerHorizVel.x * 0.62 * mobility + nx * radialKick;
    const followZ = playerHorizVel.z * 0.62 * mobility + nz * radialKick;

    // Light upward kick when walking/running into a grounded limb/body so it rolls/lifts naturally
    const kickLift =
      playerSpeed > 0.55
        ? Math.min(1.85, (0.38 + playerSpeed * 0.22) * mobility)
        : 0.18;

    const curVx = (n.pos.x - n.prevPos.x) / subDt;
    const curVy = (n.pos.y - n.prevPos.y) / subDt;
    const curVz = (n.pos.z - n.prevPos.z) / subDt;

    const targetVx = curVx * 0.35 + followX * 0.65;
    const targetVz = curVz * 0.35 + followZ * 0.65;
    const targetVy = Math.max(curVy, kickLift);

    n.prevPos.x = n.pos.x - targetVx * subDt;
    n.prevPos.y = n.pos.y - targetVy * subDt;
    n.prevPos.z = n.pos.z - targetVz * subDt;

    const strength = Math.min(1, overlap / 0.15 + playerSpeed / 7.5);
    if (strength > maxContactStrength) maxContactStrength = strength;
  }

  if (pushedAny) {
    // Re-enforce constraints immediately so adjacent connected bones pull smoothly without visual stretch
    solveRagdollConstraints(ragdoll);
    syncRagdollVisuals(ragdoll);
  }

  return maxContactStrength;
}

/**
 * Checks swept bullet segment against ragdoll nodes and imparts crisp limb/torso impact impulse.
 */
export function hitRagdollWithSegment(
  ragdoll: HumanoidRagdoll,
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  powerScale = 1.0,
): { nodeIdx: number; point: THREE.Vector3 } | null {
  _segDir.subVectors(p1, p0);
  const segLenSq = _segDir.lengthSq();
  if (segLenSq < 1e-8) return null;

  let bestIdx = -1;
  let bestT = Infinity;

  for (let i = 0; i < NODE_COUNT; i++) {
    const n = ragdoll.nodes[i];
    const hitR = n.radius * 1.18;
    _v3.subVectors(n.pos, p0);
    const t = Math.max(0, Math.min(1, _v3.dot(_segDir) / segLenSq));
    _closestPt.copy(p0).addScaledVector(_segDir, t);
    if (_closestPt.distanceToSquared(n.pos) <= hitR * hitR && t < bestT) {
      bestT = t;
      bestIdx = i;
    }
  }

  if (bestIdx === -1) return null;

  const hitPt = p0.clone().addScaledVector(_segDir, bestT);
  const n = ragdoll.nodes[bestIdx];
  _v4.copy(_segDir).normalize();
  const impulseSpeed = (3.4 * powerScale) * (bestIdx >= NODE_R_HAND || bestIdx === NODE_HEAD ? 1.35 : 0.9);
  const refDt = 1 / 60;

  ragdoll.settled = false;
  ragdoll.sleepTimer = 0;
  n.prevPos.x -= _v4.x * impulseSpeed * refDt;
  n.prevPos.y -= (_v4.y * impulseSpeed + 0.85 * powerScale) * refDt;
  n.prevPos.z -= _v4.z * impulseSpeed * refDt;

  solveRagdollConstraints(ragdoll);
  syncRagdollVisuals(ragdoll);

  return { nodeIdx: bestIdx, point: hitPt };
}

/**
 * Applies TNT / explosion blast force across all ragdoll nodes within blast radius.
 */
export function applyBlastToRagdoll(
  ragdoll: HumanoidRagdoll,
  blastOrigin: THREE.Vector3,
  maxRadius = 7.5,
  strength = 1.0,
) {
  let affected = false;
  const refDt = 1 / 60;
  for (let i = 0; i < NODE_COUNT; i++) {
    const n = ragdoll.nodes[i];
    _v1.subVectors(n.pos, blastOrigin);
    const dist = _v1.length();
    if (dist >= maxRadius) continue;
    affected = true;
    const falloff = Math.pow(1 - dist / maxRadius, 0.85) * strength;
    if (dist > 1e-4) _v1.multiplyScalar(1 / dist);
    else _v1.set(0, 1, 0);

    const hSpeed = (5.8 + Math.random() * 2.4) * falloff;
    const vSpeed = (4.2 + Math.random() * 2.5) * falloff;
    n.prevPos.x -= _v1.x * hSpeed * refDt;
    n.prevPos.y -= vSpeed * refDt;
    n.prevPos.z -= _v1.z * hSpeed * refDt;
  }

  if (affected) {
    ragdoll.settled = false;
    ragdoll.sleepTimer = 0;
    solveRagdollConstraints(ragdoll);
    syncRagdollVisuals(ragdoll);
  }
}
