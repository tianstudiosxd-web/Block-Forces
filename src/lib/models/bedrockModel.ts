// @ts-nocheck
import * as THREE from "three";
import type { PrimaryWeaponId } from "../../types/blockForce";
import {
  type SkinPixelData,
  extractSkinPixelData,
  subscribeSkinTextureUpdates,
  buildExtrudedLayerFromFaces,
  type ExtrudedLayerFaceSpec,
} from "./minecraftHumanoid";

const {
  BufferGeometry,
  Float32BufferAttribute,
  Quaternion,
  Euler,
  Vector3,
  MeshStandardMaterial,
  Group,
  Object3D,
  Mesh,
  Box3,
  Matrix4,
  TextureLoader,
  CanvasTexture,
  Texture,
  NearestFilter,
  SRGBColorSpace,
  DoubleSide,
  ClampToEdgeWrapping,
} = THREE;

export type Vec3Tuple = [number, number, number];

export interface LoadWeaponOptions {
  showHands?: boolean;
  scaleMultiplier?: number;
  castShadow?: boolean;
  receiveShadow?: boolean;
  handTexture?: THREE.Texture | null;
  handBackTrim?: number;
  handWidthScale?: number;
  onSoundEffect?: (effectName: string) => void;
  onActionInterrupted?: (actionName: string) => void;
  onActionFinished?: (actionName: string) => void;
}

var AK47_GEO_URL = "/assets/aistudio/ak47_geo_b9552318.json";
var AK47_ANIM_URL = "/assets/aistudio/ak47.animation_65e1fec4.json";
var AK47_TEX_URL = "/assets/aistudio/ak47_914136e0.png";
var AWP_GEO_URL = "/assets/aistudio/ai_awp_geo_bd0666c6.json";
var AWP_ANIM_URL = "/assets/aistudio/ai_awp.animation_ef21a9e2.json";
var AWP_TEX_URL = "/assets/aistudio/ai_awp_f0c69db1.png";
var M870_GEO_URL = "/assets/aistudio/m870_57a33f32.json";
var M870_ANIM_URL = "/assets/aistudio/m870.animation_1b8ce083.json";
var M870_TEX_URL = "/assets/aistudio/m870_4c3a17af.png";
var BEDROCK_UNIT_SCALE = 1 / 16;
var DEG2RAD = Math.PI / 180;
var WEAPON_ASSET_CONFIGS = {
	ak47: {
		geoUrl: AK47_GEO_URL,
		animUrl: AK47_ANIM_URL,
		texUrl: AK47_TEX_URL,
		animPrefix: "ak47",
		hiddenBones: /* @__PURE__ */ new Set([
			"mag_extended",
			"mag_extended2",
			"oem_stock_heavy",
			"oem_stock_tactical",
			"ar_stock_adapter",
			"mount"
		]),
		additionalMagClips: /* @__PURE__ */ new Set(["animation.ak47.reload", "animation.ak47.reload_ads"]),
		adsBoneOffset: [
			0,
			0,
			0
		],
		shellBoneName: "762x2",
		shellStripBeforeZ: -4.5,
		shellScale: 1,
		shellPortOffset: [
			.42,
			.07,
			-.645
		],
		magCloneBoneName: "mag_standard"
	},
	awp: {
		geoUrl: AWP_GEO_URL,
		animUrl: AWP_ANIM_URL,
		texUrl: AWP_TEX_URL,
		animPrefix: "ai_awp",
		hiddenBones: /* @__PURE__ */ new Set(["mag_extended"]),
		additionalMagClips: /* @__PURE__ */ new Set(),
		adsBoneOffset: [
			-.2,
			.836,
			0
		],
		shellBoneName: "86x5",
		shellStripBeforeZ: null,
		shellScale: 1,
		shellPortOffset: [
			.55,
			-.1,
			.11
		],
		magCloneBoneName: "mag_standard"
	},
	m870: {
		geoUrl: M870_GEO_URL,
		animUrl: M870_ANIM_URL,
		texUrl: M870_TEX_URL,
		animPrefix: "m870",
		hiddenBones: /* @__PURE__ */ new Set(["m870tp"]),
		additionalMagClips: /* @__PURE__ */ new Set(),
		adsBoneOffset: [
			0,
			0,
			0
		],
		shellBoneName: "12_gauge2",
		shellStripBeforeZ: null,
		shellScale: 1.05,
		shellPortOffset: [
			0,
			0,
			0
		],
		magCloneBoneName: null
	}
};
var cachedAssetsPromises = /* @__PURE__ */ new Map();
function parseMolangScalar(val) {
	if (typeof val === "number") return Number.isFinite(val) ? val : 0;
	if (typeof val === "string") {
		const scopeZeroMatch = val.match(/v\.scope\s*==\s*0\s*\)\s*\?\s*([+-]?\d*\.?\d+)/);
		if (scopeZeroMatch) return Number(scopeZeroMatch[1]) || 0;
		const ternaryMatch = val.match(/\?[^:]+:\s*([+-]?\d*\.?\d+)\s*$/);
		if (ternaryMatch) return Number(ternaryMatch[1]) || 0;
		const addSubMatch = val.trim().match(/^([+-]?\d*\.?\d+)\s*([+-])\s*(\d*\.?\d+)$/);
		if (addSubMatch) {
			const a = Number(addSubMatch[1]);
			const b = Number(addSubMatch[3]);
			if (Number.isFinite(a) && Number.isFinite(b)) return addSubMatch[2] === "+" ? a + b : a - b;
		}
		const direct = Number(val);
		return Number.isFinite(direct) ? direct : 0;
	}
	return 0;
}
function toVec3(val, fallback) {
	if (typeof val === "number") return [
		val,
		val,
		val
	];
	if (typeof val === "string") {
		const s = parseMolangScalar(val);
		return [
			s,
			s,
			s
		];
	}
	if (Array.isArray(val) && val.length >= 3) return [
		parseMolangScalar(val[0]),
		parseMolangScalar(val[1]),
		parseMolangScalar(val[2])
	];
	return fallback;
}
function compileChannel(raw, fallback) {
	if (raw === void 0 || raw === null) return void 0;
	if (typeof raw === "number" || Array.isArray(raw)) return {
		isStatic: true,
		staticVal: toVec3(raw, fallback),
		keyframes: []
	};
	const entries = Object.entries(raw).map(([tStr, val]) => ({
		time: Number(tStr),
		val
	})).filter((e) => Number.isFinite(e.time)).sort((a, b) => a.time - b.time);
	if (entries.length === 0) return void 0;
	return {
		isStatic: false,
		staticVal: fallback,
		keyframes: entries.map(({ time, val }) => {
			if (typeof val === "number" || Array.isArray(val)) {
				const v = toVec3(val, fallback);
				return {
					time,
					pre: v,
					post: v,
					lerpMode: "linear"
				};
			}
			const post = toVec3(val.post ?? val.pre, fallback);
			return {
				time,
				pre: toVec3(val.pre ?? val.post, fallback),
				post,
				lerpMode: val.lerp_mode === "catmullrom" ? "catmullrom" : "linear"
			};
		})
	};
}
function compileAnimations(file) {
	const map = /* @__PURE__ */ new Map();
	for (const [name, def] of Object.entries(file.animations || {})) {
		const bones = /* @__PURE__ */ new Map();
		let maxTime = typeof def.animation_length === "number" ? def.animation_length : 0;
		for (const [boneName, ch] of Object.entries(def.bones || {})) {
			const compiled = {
				position: compileChannel(ch.position, [
					0,
					0,
					0
				]),
				rotation: compileChannel(ch.rotation, [
					0,
					0,
					0
				]),
				scale: compileChannel(ch.scale, [
					1,
					1,
					1
				])
			};
			for (const c of [
				compiled.position,
				compiled.rotation,
				compiled.scale
			]) if (c && !c.isStatic && c.keyframes.length > 0) {
				const last = c.keyframes[c.keyframes.length - 1].time;
				if (last > maxTime) maxTime = last;
			}
			if (compiled.position || compiled.rotation || compiled.scale) bones.set(boneName, compiled);
		}
		const soundEffects = [];
		for (const [tStr, cue] of Object.entries(def.sound_effects || {})) {
			const time = Number(tStr);
			if (Number.isFinite(time) && cue?.effect) soundEffects.push({
				time,
				effect: cue.effect
			});
		}
		soundEffects.sort((a, b) => a.time - b.time);
		map.set(name, {
			name,
			loop: def.loop ?? false,
			duration: maxTime,
			bones,
			soundEffects
		});
	}
	return map;
}
/**
* Monotone-safe cubic Hermite tangent on one axis for segment [p1 -> p2] with neighbors p0, p3
* and actual keyframe time spans dtPrev, dtCur, dtNext. Prevents overshoot/whiplash spikes
* when keyframe spacing is uneven (e.g., 0.05s next to 0.20s).
*/
function smoothHermiteComponent(p0, p1, p2, p3, dtPrev, dtCur, dtNext, t) {
	const secCur = (p2 - p1) / dtCur;
	let m1 = dtPrev > 1e-6 ? ((p1 - p0) / dtPrev * dtCur + secCur * dtPrev) / (dtPrev + dtCur) : secCur;
	let m2 = dtNext > 1e-6 ? (secCur * dtNext + (p3 - p2) / dtNext * dtCur) / (dtCur + dtNext) : secCur;
	if (Math.abs(secCur) < 1e-6) {
		m1 = 0;
		m2 = 0;
	} else {
		if (m1 * secCur < 0) m1 = 0;
		if (m2 * secCur < 0) m2 = 0;
		const r1 = m1 / secCur;
		const r2 = m2 / secCur;
		const rSq = r1 * r1 + r2 * r2;
		if (rSq > 9) {
			const s = 3 / Math.sqrt(rSq);
			m1 *= s;
			m2 *= s;
		}
	}
	const t2 = t * t;
	const t3 = t2 * t;
	const h00 = 2 * t3 - 3 * t2 + 1;
	const h10 = t3 - 2 * t2 + t;
	const h01 = -2 * t3 + 3 * t2;
	const h11 = t3 - t2;
	return h00 * p1 + h10 * (m1 * dtCur) + h01 * p2 + h11 * (m2 * dtCur);
}
function sampleChannel(ch, time, out) {
	if (ch.isStatic) {
		out[0] = ch.staticVal[0];
		out[1] = ch.staticVal[1];
		out[2] = ch.staticVal[2];
		return out;
	}
	const kfs = ch.keyframes;
	const n = kfs.length;
	if (n === 0) return out;
	if (n === 1 || time === kfs[0].time) {
		out[0] = kfs[0].post[0];
		out[1] = kfs[0].post[1];
		out[2] = kfs[0].post[2];
		return out;
	}
	if (time < kfs[0].time) {
		out[0] = kfs[0].pre[0];
		out[1] = kfs[0].pre[1];
		out[2] = kfs[0].pre[2];
		return out;
	}
	if (time > kfs[n - 1].time) {
		out[0] = kfs[n - 1].post[0];
		out[1] = kfs[n - 1].post[1];
		out[2] = kfs[n - 1].post[2];
		return out;
	}
	if (time === kfs[n - 1].time) {
		out[0] = kfs[n - 1].pre[0];
		out[1] = kfs[n - 1].pre[1];
		out[2] = kfs[n - 1].pre[2];
		return out;
	}
	let lo = 0;
	let hi = n - 2;
	while (lo <= hi) {
		const mid = lo + hi >> 1;
		if (time < kfs[mid].time) hi = mid - 1;
		else if (time >= kfs[mid + 1].time && mid + 1 < n - 1) lo = mid + 1;
		else {
			lo = mid;
			break;
		}
	}
	const i = Math.max(0, Math.min(n - 2, lo));
	const k1 = kfs[i];
	const k2 = kfs[i + 1];
	const span = k2.time - k1.time;
	const t = span > 1e-6 ? Math.max(0, Math.min(1, (time - k1.time) / span)) : 0;
	if ((k1.lerpMode === "catmullrom" || k2.lerpMode === "catmullrom") && span > 1e-6) {
		const hasPrev = i > 0;
		const hasNext = i + 2 < n;
		const p0 = hasPrev ? kfs[i - 1].post : k1.post;
		const p1 = k1.post;
		const p2 = k2.pre;
		const p3 = hasNext ? kfs[i + 2].pre : k2.pre;
		const dtPrev = hasPrev ? Math.max(0, k1.time - kfs[i - 1].time) : 0;
		const dtNext = hasNext ? Math.max(0, kfs[i + 2].time - k2.time) : 0;
		out[0] = smoothHermiteComponent(p0[0], p1[0], p2[0], p3[0], dtPrev, span, dtNext, t);
		out[1] = smoothHermiteComponent(p0[1], p1[1], p2[1], p3[1], dtPrev, span, dtNext, t);
		out[2] = smoothHermiteComponent(p0[2], p1[2], p2[2], p3[2], dtPrev, span, dtNext, t);
	} else {
		out[0] = k1.post[0] + (k2.pre[0] - k1.post[0]) * t;
		out[1] = k1.post[1] + (k2.pre[1] - k1.post[1]) * t;
		out[2] = k1.post[2] + (k2.pre[2] - k1.post[2]) * t;
	}
	return out;
}
function dilateTransparentGutters(ctx, w, h, passes = 4) {
	const imgData = ctx.getImageData(0, 0, w, h);
	let src = new Uint8ClampedArray(imgData.data);
	let dst = new Uint8ClampedArray(imgData.data);
	for (let pass = 0; pass < passes; pass++) {
		let changed = false;
		for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
			const idx = (y * w + x) * 4;
			if (src[idx + 3] >= 128) continue;
			let rSum = 0;
			let gSum = 0;
			let bSum = 0;
			let count = 0;
			const cardinals = [
				[x - 1, y],
				[x + 1, y],
				[x, y - 1],
				[x, y + 1]
			];
			for (let k = 0; k < 4; k++) {
				const nx = cardinals[k][0];
				const ny = cardinals[k][1];
				if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
				const nIdx = (ny * w + nx) * 4;
				if (src[nIdx + 3] >= 128) {
					rSum += src[nIdx];
					gSum += src[nIdx + 1];
					bSum += src[nIdx + 2];
					count++;
				}
			}
			if (count === 0) {
				const diagonals = [
					[x - 1, y - 1],
					[x + 1, y - 1],
					[x - 1, y + 1],
					[x + 1, y + 1]
				];
				for (let k = 0; k < 4; k++) {
					const nx = diagonals[k][0];
					const ny = diagonals[k][1];
					if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
					const nIdx = (ny * w + nx) * 4;
					if (src[nIdx + 3] >= 128) {
						rSum += src[nIdx];
						gSum += src[nIdx + 1];
						bSum += src[nIdx + 2];
						count++;
					}
				}
			}
			if (count > 0) {
				dst[idx] = Math.round(rSum / count);
				dst[idx + 1] = Math.round(gSum / count);
				dst[idx + 2] = Math.round(bSum / count);
				dst[idx + 3] = 255;
				changed = true;
			}
		}
		if (!changed) break;
		const swap = src;
		src = dst;
		dst = swap;
		dst.set(src);
	}
	imgData.data.set(src);
	ctx.putImageData(imgData, 0, 0);
}
function loadTexture(url) {
	return new Promise((resolve, reject) => {
		const img = new Image();
		img.crossOrigin = "anonymous";
		img.onload = () => {
			const w = img.naturalWidth || img.width;
			const h = img.naturalHeight || img.height;
			const canvas = document.createElement("canvas");
			canvas.width = w;
			canvas.height = h;
			const ctx = canvas.getContext("2d", { willReadFrequently: true });
			if (ctx) {
				ctx.drawImage(img, 0, 0);
				dilateTransparentGutters(ctx, w, h, 4);
				const tex = new CanvasTexture(canvas);
				tex.colorSpace = SRGBColorSpace;
				tex.flipY = true;
				tex.magFilter = NearestFilter;
				tex.minFilter = NearestFilter;
				tex.generateMipmaps = false;
				tex.wrapS = ClampToEdgeWrapping;
				tex.wrapT = ClampToEdgeWrapping;
				tex.needsUpdate = true;
				resolve(tex);
				return;
			}
			const tex = new Texture(img);
			tex.colorSpace = SRGBColorSpace;
			tex.flipY = true;
			tex.magFilter = NearestFilter;
			tex.minFilter = NearestFilter;
			tex.generateMipmaps = false;
			tex.wrapS = ClampToEdgeWrapping;
			tex.wrapT = ClampToEdgeWrapping;
			tex.needsUpdate = true;
			resolve(tex);
		};
		img.onerror = () => {
			new TextureLoader().load(url, (tex) => {
				tex.colorSpace = SRGBColorSpace;
				tex.flipY = true;
				tex.magFilter = NearestFilter;
				tex.minFilter = NearestFilter;
				tex.generateMipmaps = false;
				tex.wrapS = ClampToEdgeWrapping;
				tex.wrapT = ClampToEdgeWrapping;
				tex.needsUpdate = true;
				resolve(tex);
			}, void 0, reject);
		};
		img.src = url;
	});
}
function offsetCompiledChannel(ch, delta) {
	if (ch.isStatic) return {
		isStatic: true,
		staticVal: [
			ch.staticVal[0] + delta[0],
			ch.staticVal[1] + delta[1],
			ch.staticVal[2] + delta[2]
		],
		keyframes: []
	};
	return {
		isStatic: false,
		staticVal: [...ch.staticVal],
		keyframes: ch.keyframes.map((kf) => ({
			time: kf.time,
			lerpMode: kf.lerpMode,
			pre: [
				kf.pre[0] + delta[0],
				kf.pre[1] + delta[1],
				kf.pre[2] + delta[2]
			],
			post: [
				kf.post[0] + delta[0],
				kf.post[1] + delta[1],
				kf.post[2] + delta[2]
			]
		}))
	};
}
function postProcessM870Clips(clips) {
	const holdClip = clips.get("animation.m870.fp.hold");
	if (!holdClip) return;
	const tmp = [
		0,
		0,
		0
	];
	const drawClip = clips.get("animation.m870.fp.draw");
	const holdLarm = holdClip.bones.get("m870larm");
	const drawLarm = drawClip?.bones.get("m870larm");
	if (drawLarm && holdLarm) {
		if (drawLarm.position && holdLarm.position) {
			sampleChannel(holdLarm.position, 0, tmp);
			drawLarm.position = offsetCompiledChannel(drawLarm.position, [...tmp]);
		}
		if (drawLarm.rotation && holdLarm.rotation) {
			sampleChannel(holdLarm.rotation, 0, tmp);
			drawLarm.rotation = offsetCompiledChannel(drawLarm.rotation, [...tmp]);
		}
	}
	const shootClip = clips.get("animation.m870.shoot.nsight");
	const holdShell = holdClip.bones.get("12_gauge2");
	const shootShell = shootClip?.bones.get("12_gauge2");
	if (shootShell?.position && holdShell?.position) {
		sampleChannel(holdShell.position, 0, tmp);
		shootShell.position = offsetCompiledChannel(shootShell.position, [...tmp]);
	}
	if (shootClip && !shootClip.soundEffects.some((s) => s.effect === "m870.pump_eject")) {
		shootClip.soundEffects.push({
			time: .16,
			effect: "m870.pump_eject"
		});
		shootClip.soundEffects.sort((a, b) => a.time - b.time);
	}
	const inspectClip = clips.get("animation.m870.fp.inspect");
	if (inspectClip && !inspectClip.soundEffects.some((s) => s.effect === "m870.inspect")) {
		inspectClip.soundEffects.push({
			time: .04,
			effect: "m870.inspect"
		});
		inspectClip.soundEffects.sort((a, b) => a.time - b.time);
	}
	const sightClip = clips.get("animation.m870.fp.sight");
	const holdBone3 = holdClip.bones.get("bone3")?.position;
	const sightBone3 = sightClip?.bones.get("bone3")?.position;
	if (holdBone3 && sightBone3) {
		const hPos = [
			0,
			0,
			0
		];
		const sPos = [
			0,
			0,
			0
		];
		sampleChannel(holdBone3, 0, hPos);
		sampleChannel(sightBone3, 0, sPos);
		const delta = [
			sPos[0] - hPos[0] - .07,
			sPos[1] - hPos[1],
			sPos[2] - hPos[2]
		];
		clips.set("animation.m870.ads", {
			name: "animation.m870.ads",
			loop: "hold_on_last_frame",
			duration: 0,
			bones: /* @__PURE__ */ new Map([["bone3", { position: {
				isStatic: true,
				staticVal: delta,
				keyframes: []
			} }]]),
			soundEffects: []
		});
	}
	for (const reloadName of ["animation.m870.fp.reload", "animation.m870.fp.reload_empty_finish"]) {
		const rShell = clips.get(reloadName)?.bones.get("12_gauge2");
		if (rShell?.position) rShell.position = offsetCompiledChannel(rShell.position, [
			-.35,
			-.97,
			0
		]);
	}
	const reloadHandBedrockDelta = [
		[0, [
			-.03,
			.126,
			-.168
		]],
		[.04, [
			.003,
			.224,
			-.396
		]],
		[.06, [
			.029,
			.34,
			-.67
		]],
		[.08, [
			.058,
			.465,
			-.94
		]],
		[.11, [
			.081,
			.562,
			-1.171
		]],
		[.12, [
			.026,
			.587,
			-1.221
		]],
		[.16, [
			.061,
			.597,
			-1.29
		]],
		[.17, [
			.081,
			.595,
			-1.287
		]],
		[.21, [
			.076,
			.439,
			-.952
		]],
		[.26, [
			.12,
			.306,
			-.953
		]],
		[.31, [
			.145,
			.105,
			-1.044
		]],
		[.33, [
			.183,
			.021,
			-1.079
		]],
		[.36, [
			.231,
			-.045,
			-1.102
		]],
		[.41, [
			.395,
			-.124,
			-1.306
		]],
		[.42, [
			.267,
			-.072,
			-1.016
		]],
		[.46, [
			.115,
			-.043,
			-.505
		]],
		[.51, [
			.04,
			-.015,
			-.2
		]],
		[.61, [
			0,
			0,
			0
		]]
	];
	const reloadClip = clips.get("animation.m870.fp.reload");
	const reloadGauge = reloadClip?.bones.get("12_gauge");
	if (reloadGauge?.position && !reloadGauge.position.isStatic) {
		const posOverrides = [
			[0, [
				3.27,
				-9.28,
				-3.68
			]],
			[.04, [
				2,
				-5.93,
				-3.34
			]],
			[.06, [
				1.65,
				-4.81,
				-3.59
			]],
			[.08, [
				1.18,
				-3.17,
				-3.65
			]],
			[.11, [
				.68,
				-1.57,
				-3.62
			]],
			[.12, [
				.42,
				-1.13,
				-3.62
			]],
			[.16, [
				0,
				-.38,
				-3.55
			]],
			[.17, [
				0,
				-.19,
				-3.5
			]],
			[.21, [
				0,
				-.02,
				-3.27
			]],
			[.26, [
				0,
				0,
				-2.62
			]],
			[.31, [
				0,
				0,
				-1.62
			]],
			[.33, [
				0,
				0,
				-1.12
			]],
			[.36, [
				0,
				0,
				-.52
			]],
			[.41, [
				0,
				0,
				-.05
			]]
		];
		for (const kf of reloadGauge.position.keyframes) {
			const hit = posOverrides.find(([kt]) => Math.abs(kf.time - kt) < .005);
			if (hit) {
				kf.pre[0] = hit[1][0];
				kf.pre[1] = hit[1][1];
				kf.pre[2] = hit[1][2];
				kf.post[0] = hit[1][0];
				kf.post[1] = hit[1][1];
				kf.post[2] = hit[1][2];
			}
		}
	}
	if (reloadGauge?.rotation && !reloadGauge.rotation.isStatic) {
		const rotOverrides = [
			[.12, [
				2,
				-1,
				0
			]],
			[.16, [
				10,
				0,
				0
			]],
			[.17, [
				10,
				0,
				0
			]],
			[.21, [
				4,
				0,
				0
			]],
			[.26, [
				0,
				0,
				0
			]],
			[.31, [
				0,
				0,
				0
			]],
			[.33, [
				0,
				0,
				0
			]],
			[.36, [
				0,
				0,
				0
			]],
			[.41, [
				0,
				0,
				0
			]]
		];
		for (const kf of reloadGauge.rotation.keyframes) {
			const hit = rotOverrides.find(([kt]) => Math.abs(kf.time - kt) < .005);
			if (hit) {
				kf.pre[0] = hit[1][0];
				kf.pre[1] = hit[1][1];
				kf.pre[2] = hit[1][2];
				kf.post[0] = hit[1][0];
				kf.post[1] = hit[1][1];
				kf.post[2] = hit[1][2];
			}
		}
	}
	const reloadLarm2Pos = reloadClip?.bones.get("m870larm2")?.position;
	if (reloadLarm2Pos && !reloadLarm2Pos.isStatic) for (const kf of reloadLarm2Pos.keyframes) {
		const hit = reloadHandBedrockDelta.find(([kt]) => Math.abs(kf.time - kt) < .005);
		if (!hit) continue;
		kf.pre[0] += hit[1][0];
		kf.pre[1] += hit[1][1];
		kf.pre[2] += hit[1][2];
		kf.post[0] += hit[1][0];
		kf.post[1] += hit[1][1];
		kf.post[2] += hit[1][2];
	}
}
async function fetchWeaponAssets(weaponId) {
	const existing = cachedAssetsPromises.get(weaponId);
	if (existing) return existing;
	const cfg = WEAPON_ASSET_CONFIGS[weaponId];
	const promise = (async () => {
		const [geoRes, animRes, texture] = await Promise.all([
			fetch(cfg.geoUrl).then((r) => {
				if (!r.ok) throw new Error(`Failed to load ${cfg.geoUrl}`);
				return r.json();
			}),
			cfg.animUrl ? fetch(cfg.animUrl).then((r) => {
				if (!r.ok) throw new Error(`Failed to load ${cfg.animUrl}`);
				return r.json();
			}) : Promise.resolve(null),
			loadTexture(cfg.texUrl)
		]);
		const geo = geoRes["minecraft:geometry"]?.[0];
		if (!geo) throw new Error("Invalid Bedrock geometry file");
		const clips = animRes ? compileAnimations(animRes) : /* @__PURE__ */ new Map();
		if (weaponId === "m870") postProcessM870Clips(clips);
		return {
			geo,
			clips,
			texture
		};
	})();
	cachedAssetsPromises.set(weaponId, promise);
	return promise;
}
export function preloadWeaponAssets(weaponId: PrimaryWeaponId) {
	fetchWeaponAssets(weaponId).catch(() => {});
}
function buildPolyMeshGeometry(pm, pivot, texW, texH, actualTexW = 256, actualTexH = 256) {
	const positions = [];
	const normals = [];
	const uvs = [];
	const normUv = pm.normalized_uvs !== false;
	const invW = normUv ? 1 : 1 / texW;
	const invH = normUv ? 1 : 1 / texH;
	const [px, py, pz] = pivot;
	const insetU = .14 / Math.max(64, actualTexW);
	const insetV = .14 / Math.max(64, actualTexH);
	const getPos = (idx) => {
		const p = pm.positions[idx] ?? [
			0,
			0,
			0
		];
		return [
			-(p[0] - px),
			p[1] - py,
			p[2] - pz
		];
	};
	const getNorm = (idx) => {
		const n = pm.normals?.[idx];
		return n ? [
			-n[0],
			n[1],
			n[2]
		] : [
			0,
			1,
			0
		];
	};
	const pushTri = (a, b, c, uvMap, offsetX, offsetY, offsetZ) => {
		const tri = [
			a,
			b,
			c
		];
		for (let i = 0; i < 3; i++) {
			const t = tri[i];
			const pos = getPos(t[0]);
			const nrm = getNorm(t[1]);
			const uv = uvMap.get(t[2]) ?? [0, 0];
			positions.push(pos[0] + offsetX, pos[1] + offsetY, pos[2] + offsetZ);
			normals.push(nrm[0], nrm[1], nrm[2]);
			uvs.push(uv[0], uv[1]);
		}
	};
	const placedFaces = [];
	for (let i = 0; i < pm.polys.length; i++) {
		const poly = pm.polys[i];
		if (poly.length < 3) continue;
		let uMin = 1e400;
		let uMax = -1e400;
		let vMin = 1e400;
		let vMax = -1e400;
		for (let k = 0; k < poly.length; k++) {
			const rawUv = pm.uvs[poly[k][2]] ?? [0, 0];
			const u = rawUv[0] * invW;
			const v = rawUv[1] * invH;
			if (u < uMin) uMin = u;
			if (u > uMax) uMax = u;
			if (v < vMin) vMin = v;
			if (v > vMax) vMax = v;
		}
		const uMid = (uMin + uMax) * .5;
		const vMid = (vMin + vMax) * .5;
		const uHalf = (uMax - uMin) * .5;
		const vHalf = (vMax - vMin) * .5;
		const uShift = Math.min(insetU, uHalf * .28);
		const vShift = Math.min(insetV, vHalf * .28);
		const uvMap = /* @__PURE__ */ new Map();
		for (let k = 0; k < poly.length; k++) {
			const uvIdx = poly[k][2];
			const rawUv = pm.uvs[uvIdx] ?? [0, 0];
			let u = rawUv[0] * invW;
			let v = rawUv[1] * invH;
			if (uHalf > 1e-6) u = u > uMid ? u - uShift : u < uMid ? u + uShift : u;
			if (vHalf > 1e-6) v = v > vMid ? v - vShift : v < vMid ? v + vShift : v;
			uvMap.set(uvIdx, [u, v]);
		}
		const p0 = getPos(poly[0][0]);
		const p1 = getPos(poly[1][0]);
		const p2 = getPos(poly[2][0]);
		const e1x = p1[0] - p0[0];
		const e1y = p1[1] - p0[1];
		const e1z = p1[2] - p0[2];
		const e2x = p2[0] - p0[0];
		const e2y = p2[1] - p0[1];
		const e2z = p2[2] - p0[2];
		const gx = e1y * e2z - e1z * e2y;
		const gy = e1z * e2x - e1x * e2z;
		const gz = e1x * e2y - e1y * e2x;
		const n0 = getNorm(poly[0][1]);
		const aligned = gx * n0[0] + gy * n0[1] + gz * n0[2] >= 0;
		const gLen = Math.hypot(gx, gy, gz) || 1;
		let fnx = gx / gLen;
		let fny = gy / gLen;
		let fnz = gz / gLen;
		if (!aligned) {
			fnx = -fnx;
			fny = -fny;
			fnz = -fnz;
		}
		let minX = 1e400;
		let maxX = -1e400;
		let minY = 1e400;
		let maxY = -1e400;
		let minZ = 1e400;
		let maxZ = -1e400;
		let cx = 0;
		let cy = 0;
		let cz = 0;
		for (let k = 0; k < poly.length; k++) {
			const pt = getPos(poly[k][0]);
			if (pt[0] < minX) minX = pt[0];
			if (pt[0] > maxX) maxX = pt[0];
			if (pt[1] < minY) minY = pt[1];
			if (pt[1] > maxY) maxY = pt[1];
			if (pt[2] < minZ) minZ = pt[2];
			if (pt[2] > maxZ) maxZ = pt[2];
			cx += pt[0];
			cy += pt[1];
			cz += pt[2];
		}
		cx /= poly.length;
		cy /= poly.length;
		cz /= poly.length;
		const planeD = fnx * cx + fny * cy + fnz * cz;
		let overlapLayers = 0;
		for (let fi = 0; fi < placedFaces.length; fi++) {
			const pf = placedFaces[fi];
			if (Math.abs(fnx * pf.nx + fny * pf.ny + fnz * pf.nz) < .995) continue;
			if (Math.abs(planeD - pf.d) > .015) continue;
			const eps = .015;
			if (maxX < pf.minX - eps || pf.maxX < minX - eps) continue;
			if (maxY < pf.minY - eps || pf.maxY < minY - eps) continue;
			if (maxZ < pf.minZ - eps || pf.maxZ < minZ - eps) continue;
			const ox = Math.min(maxX, pf.maxX) - Math.max(minX, pf.minX);
			const oy = Math.min(maxY, pf.maxY) - Math.max(minY, pf.minY);
			const oz = Math.min(maxZ, pf.maxZ) - Math.max(minZ, pf.minZ);
			if ((ox > .005 ? 1 : 0) + (oy > .005 ? 1 : 0) + (oz > .005 ? 1 : 0) >= 2) overlapLayers++;
		}
		const nudge = overlapLayers > 0 ? Math.min(4, overlapLayers) * .007 : 0;
		const offX = fnx * nudge;
		const offY = fny * nudge;
		const offZ = fnz * nudge;
		placedFaces.push({
			nx: fnx,
			ny: fny,
			nz: fnz,
			d: planeD + nudge,
			minX: minX + offX,
			maxX: maxX + offX,
			minY: minY + offY,
			maxY: maxY + offY,
			minZ: minZ + offZ,
			maxZ: maxZ + offZ
		});
		if (poly.length === 4) {
			if (aligned) {
				pushTri(poly[0], poly[1], poly[2], uvMap, offX, offY, offZ);
				pushTri(poly[0], poly[2], poly[3], uvMap, offX, offY, offZ);
			} else {
				pushTri(poly[0], poly[2], poly[1], uvMap, offX, offY, offZ);
				pushTri(poly[0], poly[3], poly[2], uvMap, offX, offY, offZ);
			}
		} else if (poly.length === 3) {
			if (aligned) pushTri(poly[0], poly[1], poly[2], uvMap, offX, offY, offZ);
			else pushTri(poly[0], poly[2], poly[1], uvMap, offX, offY, offZ);
		}
	}
	const geometry = new BufferGeometry();
	geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
	geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
	geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
	geometry.computeBoundingSphere();
	return geometry;
}
var _cubeQuat = new Quaternion();
var _cubeEuler = new Euler();
var _cubeVert = new Vector3();
var _cubeNorm = new Vector3();
function buildCubeGeometry(cube, bonePivot, texW, texH, actualTexW = 256, actualTexH = 256, placedFaces, spaceOffset = [
	0,
	0,
	0
]) {
	const inf = cube.inflate ?? 0;
	const insetU = .14 / Math.max(64, actualTexW);
	const insetV = .14 / Math.max(64, actualTexH);
	const [ox, oy, oz] = cube.origin;
	const [sx, sy, sz] = cube.size;
	const x0 = -(ox + sx + inf - bonePivot[0]);
	const x1 = -(ox - inf - bonePivot[0]);
	const y0 = oy - inf - bonePivot[1];
	const y1 = oy + sy + inf - bonePivot[1];
	const z0 = oz - inf - bonePivot[2];
	const z1 = oz + sz + inf - bonePivot[2];
	const hasRot = Boolean(cube.rotation && (Math.abs(cube.rotation[0]) > 1e-4 || Math.abs(cube.rotation[1]) > 1e-4 || Math.abs(cube.rotation[2]) > 1e-4));
	let pivX = 0;
	let pivY = 0;
	let pivZ = 0;
	if (hasRot && cube.rotation) {
		const cp = cube.pivot ?? [
			0,
			0,
			0
		];
		pivX = -(cp[0] - bonePivot[0]);
		pivY = cp[1] - bonePivot[1];
		pivZ = cp[2] - bonePivot[2];
		_cubeEuler.set(-cube.rotation[0] * DEG2RAD, -cube.rotation[1] * DEG2RAD, cube.rotation[2] * DEG2RAD, "ZYX");
		_cubeQuat.setFromEuler(_cubeEuler);
	}
	const positions = [];
	const normals = [];
	const uvs = [];
	const uvDict = Array.isArray(cube.uv) ? null : cube.uv;
	const getFaceUv = (face) => {
		if (Array.isArray(cube.uv)) return {
			rect: [
				0,
				0,
				0,
				0
			],
			rotation: 0
		};
		const fd = uvDict?.[face];
		if (!fd) return null;
		const [u, v] = fd.uv;
		const [du, dv] = fd.uv_size ?? [0, 0];
		if (Math.abs(du) < 1e-6 && Math.abs(dv) < 1e-6) return null;
		let u0 = u / texW;
		let u1 = (u + du) / texW;
		let v0 = 1 - v / texH;
		let v1 = 1 - (v + dv) / texH;
		const uMid = (u0 + u1) * .5;
		const vMid = (v0 + v1) * .5;
		const uHalf = Math.abs(u1 - u0) * .5;
		const vHalf = Math.abs(v1 - v0) * .5;
		if (uHalf > 1e-6) {
			const su = Math.min(insetU, uHalf * .28);
			u0 += u0 < uMid ? su : -su;
			u1 += u1 < uMid ? su : -su;
		}
		if (vHalf > 1e-6) {
			const sv = Math.min(insetV, vHalf * .28);
			v0 += v0 < vMid ? sv : -sv;
			v1 += v1 < vMid ? sv : -sv;
		}
		return {
			rect: [
				u0,
				v0,
				u1,
				v1
			],
			rotation: fd.uv_rotation ?? 0
		};
	};
	const rotateUvs = (t0, t1, t2, t3, rotationDeg) => {
		const steps = (Math.round(rotationDeg / 90) % 4 + 4) % 4;
		if (steps === 1) return [
			t1,
			t2,
			t3,
			t0
		];
		if (steps === 2) return [
			t2,
			t3,
			t0,
			t1
		];
		if (steps === 3) return [
			t3,
			t0,
			t1,
			t2
		];
		return [
			t0,
			t1,
			t2,
			t3
		];
	};
	const addQuad = (p0, p1, p2, p3, n, t0, t1, t2, t3) => {
		let nx = n[0];
		let ny = n[1];
		let nz = n[2];
		if (hasRot) {
			_cubeNorm.set(nx, ny, nz).applyQuaternion(_cubeQuat);
			nx = _cubeNorm.x;
			ny = _cubeNorm.y;
			nz = _cubeNorm.z;
		}
		const corners = [
			p0,
			p1,
			p2,
			p3
		];
		const rCorners = new Array(4);
		let minX = 1e400;
		let maxX = -1e400;
		let minY = 1e400;
		let maxY = -1e400;
		let minZ = 1e400;
		let maxZ = -1e400;
		let cx = 0;
		let cy = 0;
		let cz = 0;
		for (let i = 0; i < 4; i++) {
			let vx = corners[i][0];
			let vy = corners[i][1];
			let vz = corners[i][2];
			if (hasRot) {
				_cubeVert.set(vx - pivX, vy - pivY, vz - pivZ).applyQuaternion(_cubeQuat);
				vx = _cubeVert.x + pivX;
				vy = _cubeVert.y + pivY;
				vz = _cubeVert.z + pivZ;
			}
			rCorners[i] = [
				vx,
				vy,
				vz
			];
			const wx = vx + spaceOffset[0];
			const wy = vy + spaceOffset[1];
			const wz = vz + spaceOffset[2];
			if (wx < minX) minX = wx;
			if (wx > maxX) maxX = wx;
			if (wy < minY) minY = wy;
			if (wy > maxY) maxY = wy;
			if (wz < minZ) minZ = wz;
			if (wz > maxZ) maxZ = wz;
			cx += wx;
			cy += wy;
			cz += wz;
		}
		cx *= .25;
		cy *= .25;
		cz *= .25;
		let nudge = 0;
		if (placedFaces) {
			const planeD = nx * cx + ny * cy + nz * cz;
			const step = .007;
			const minSep = .005;
			const matchingDs = [];
			for (let fi = 0; fi < placedFaces.length; fi++) {
				const pf = placedFaces[fi];
				const dot = nx * pf.nx + ny * pf.ny + nz * pf.nz;
				if (Math.abs(dot) < .995) continue;
				const refD = dot >= 0 ? pf.d : -pf.d;
				if (Math.abs(planeD - refD) > .14) continue;
				const eps = .015;
				if (maxX < pf.minX - eps || pf.maxX < minX - eps) continue;
				if (maxY < pf.minY - eps || pf.maxY < minY - eps) continue;
				if (maxZ < pf.minZ - eps || pf.maxZ < minZ - eps) continue;
				const ox = Math.min(maxX, pf.maxX) - Math.max(minX, pf.minX);
				const oy = Math.min(maxY, pf.maxY) - Math.max(minY, pf.minY);
				const oz = Math.min(maxZ, pf.maxZ) - Math.max(minZ, pf.minZ);
				if ((ox > .005 ? 1 : 0) + (oy > .005 ? 1 : 0) + (oz > .005 ? 1 : 0) >= 2) matchingDs.push(refD);
			}
			if (matchingDs.length > 0) {
				let bestK = 0;
				let bestDist = -1;
				for (let k = 0; k <= 16; k++) {
					const candD = planeD + k * step;
					let closest = 1e400;
					for (let mi = 0; mi < matchingDs.length; mi++) {
						const dist = Math.abs(candD - matchingDs[mi]);
						if (dist < closest) closest = dist;
					}
					if (closest >= minSep) {
						bestK = k;
						bestDist = closest;
						break;
					}
					if (closest > bestDist) {
						bestDist = closest;
						bestK = k;
					}
				}
				nudge = bestK * step;
			}
			placedFaces.push({
				nx,
				ny,
				nz,
				d: planeD + nudge,
				minX,
				maxX,
				minY,
				maxY,
				minZ,
				maxZ
			});
		}
		const offX = nx * nudge;
		const offY = ny * nudge;
		const offZ = nz * nudge;
		const qIndices = [
			0,
			1,
			2,
			0,
			2,
			3
		];
		const tcs = [
			t0,
			t1,
			t2,
			t0,
			t2,
			t3
		];
		for (let i = 0; i < 6; i++) {
			const rv = rCorners[qIndices[i]];
			positions.push(rv[0] + offX, rv[1] + offY, rv[2] + offZ);
			normals.push(nx, ny, nz);
			uvs.push(tcs[i][0], tcs[i][1]);
		}
	};
	{
		const f = getFaceUv("north");
		if (f) {
			const [u0, v0, u1, v1] = f.rect;
			const [t0, t1, t2, t3] = rotateUvs([u0, v1], [u1, v1], [u1, v0], [u0, v0], f.rotation);
			addQuad([
				x1,
				y0,
				z0
			], [
				x0,
				y0,
				z0
			], [
				x0,
				y1,
				z0
			], [
				x1,
				y1,
				z0
			], [
				0,
				0,
				-1
			], t0, t1, t2, t3);
		}
	}
	{
		const f = getFaceUv("south");
		if (f) {
			const [u0, v0, u1, v1] = f.rect;
			const [t0, t1, t2, t3] = rotateUvs([u0, v1], [u1, v1], [u1, v0], [u0, v0], f.rotation);
			addQuad([
				x0,
				y0,
				z1
			], [
				x1,
				y0,
				z1
			], [
				x1,
				y1,
				z1
			], [
				x0,
				y1,
				z1
			], [
				0,
				0,
				1
			], t0, t1, t2, t3);
		}
	}
	{
		const f = getFaceUv("east");
		if (f) {
			const [u0, v0, u1, v1] = f.rect;
			const [t0, t1, t2, t3] = rotateUvs([u1, v1], [u0, v1], [u0, v0], [u1, v0], f.rotation);
			addQuad([
				x1,
				y0,
				z1
			], [
				x1,
				y0,
				z0
			], [
				x1,
				y1,
				z0
			], [
				x1,
				y1,
				z1
			], [
				1,
				0,
				0
			], t0, t1, t2, t3);
		}
	}
	{
		const f = getFaceUv("west");
		if (f) {
			const [u0, v0, u1, v1] = f.rect;
			const [t0, t1, t2, t3] = rotateUvs([u1, v1], [u0, v1], [u0, v0], [u1, v0], f.rotation);
			addQuad([
				x0,
				y0,
				z0
			], [
				x0,
				y0,
				z1
			], [
				x0,
				y1,
				z1
			], [
				x0,
				y1,
				z0
			], [
				-1,
				0,
				0
			], t0, t1, t2, t3);
		}
	}
	{
		const f = getFaceUv("up");
		if (f) {
			const [u0, v0, u1, v1] = f.rect;
			const [t0, t1, t2, t3] = rotateUvs([u1, v1], [u0, v1], [u0, v0], [u1, v0], f.rotation);
			addQuad([
				x0,
				y1,
				z1
			], [
				x1,
				y1,
				z1
			], [
				x1,
				y1,
				z0
			], [
				x0,
				y1,
				z0
			], [
				0,
				1,
				0
			], t0, t1, t2, t3);
		}
	}
	{
		const f = getFaceUv("down");
		if (f) {
			const [u0, v0, u1, v1] = f.rect;
			const [t0, t1, t2, t3] = rotateUvs([u1, v0], [u0, v0], [u0, v1], [u1, v1], f.rotation);
			addQuad([
				x0,
				y0,
				z0
			], [
				x1,
				y0,
				z0
			], [
				x1,
				y0,
				z1
			], [
				x0,
				y0,
				z1
			], [
				0,
				-1,
				0
			], t0, t1, t2, t3);
		}
	}
	const geometry = new BufferGeometry();
	geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
	geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
	geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
	geometry.computeBoundingSphere();
	return geometry;
}
var DEFAULT_INVERT_V_BASIS = {
	axisFist: [
		0,
		-1,
		0
	],
	axisThumb: [
		0,
		0,
		-1
	],
	axisStrip0: [
		1,
		0,
		0
	]
};
var DEFAULT_AK_BASIS = {
	axisFist: [
		0,
		1,
		0
	],
	axisThumb: [
		0,
		0,
		-1
	],
	axisStrip0: [
		-1,
		0,
		0
	]
};
function negateVec3(v) {
	return [
		-v[0],
		-v[1],
		-v[2]
	];
}
function crossVec3(a, b) {
	return [
		a[1] * b[2] - a[2] * b[1],
		a[2] * b[0] - a[0] * b[2],
		a[0] * b[1] - a[1] * b[0]
	];
}
function dotAbs(axis, ext) {
	return Math.abs(axis[0]) * ext[0] + Math.abs(axis[1]) * ext[1] + Math.abs(axis[2]) * ext[2];
}
function classifySkinHandBoneName(boneName) {
	const lower = boneName.toLowerCase();
	if (lower.endsWith("2") && /arm2$/i.test(lower)) return null;
	if (/(?:^|[_-])and(?:$|[_-])/i.test(lower)) return null;
	if (/^(?:[a-z0-9]+[_-]?)?(?:right[_-]?hand(?:[_-]?pos)?|right[_-]?arm(?:[_-]?pos)?|r[_-]?hand(?:[_-]?pos)?|rarm)$/i.test(lower)) return "right";
	if (/^(?:[a-z0-9]+[_-]?)?(?:left[_-]?hand(?:[_-]?pos)?|left[_-]?arm(?:[_-]?pos)?|l[_-]?hand(?:[_-]?pos)?|larm)$/i.test(lower)) return "left";
	return null;
}
/**
* Solves the anatomical local basis of an FPS skin-hand bone from its idle camera-space orientation.
* Guarantees that regardless of how a weapon model authors or rolls its arm bones (AK47, AWP, M870,
* or any future weapon), the inner palm (bare/white hand inside fingerless gloves) always faces
* inward toward the weapon, outer glove details face outward, and fingers point along the arm.
*/
function solveSkinHandBasisFromMatrix(matrixWorld, cubeSize, isRight) {
	const colX = new Vector3();
	const colY = new Vector3();
	const colZ = new Vector3();
	matrixWorld.extractBasis(colX, colY, colZ);
	colX.normalize();
	colY.normalize();
	colZ.normalize();
	const camDir = (v) => [
		colX.x * v[0] + colY.x * v[1] + colZ.x * v[2],
		colX.y * v[0] + colY.y * v[1] + colZ.y * v[2],
		colX.z * v[0] + colY.z * v[1] + colZ.z * v[2]
	];
	const [sx, sy, sz] = cubeSize;
	let longPos;
	let sideAxes;
	if (sy >= sx && sy >= sz) {
		longPos = [
			0,
			1,
			0
		];
		sideAxes = [
			[
				0,
				0,
				-1
			],
			[
				0,
				0,
				1
			],
			[
				1,
				0,
				0
			],
			[
				-1,
				0,
				0
			]
		];
	} else if (sx >= sy && sx >= sz) {
		longPos = [
			1,
			0,
			0
		];
		sideAxes = [
			[
				0,
				0,
				-1
			],
			[
				0,
				0,
				1
			],
			[
				0,
				1,
				0
			],
			[
				0,
				-1,
				0
			]
		];
	} else {
		longPos = [
			0,
			0,
			1
		];
		sideAxes = [
			[
				0,
				1,
				0
			],
			[
				0,
				-1,
				0
			],
			[
				1,
				0,
				0
			],
			[
				-1,
				0,
				0
			]
		];
	}
	const longNeg = negateVec3(longPos);
	const axisFist = camDir(longPos)[2] <= camDir(longNeg)[2] ? longPos : longNeg;
	const thumbTarget = isRight ? [
		0,
		1,
		0
	] : [
		-.5,
		.866,
		0
	];
	const strip0Target = isRight ? [
		1,
		0,
		0
	] : [
		.707,
		.707,
		0
	];
	let bestThumb = sideAxes[0];
	let bestScore = -1e400;
	for (const t of sideAxes) {
		const s0 = crossVec3(axisFist, t);
		const ct = camDir(t);
		const cs0 = camDir(s0);
		const score = ct[0] * thumbTarget[0] + ct[1] * thumbTarget[1] + ct[2] * thumbTarget[2] + cs0[0] * strip0Target[0] + cs0[1] * strip0Target[1] + cs0[2] * strip0Target[2];
		if (score > bestScore) {
			bestScore = score;
			bestThumb = t;
		}
	}
	return {
		axisFist,
		axisThumb: bestThumb,
		axisStrip0: crossVec3(axisFist, bestThumb)
	};
}
function buildSkinHandFacePlans(basis, uvOrigin) {
	const [u, v] = uvOrigin;
	const F = basis.axisFist;
	const H = negateVec3(F);
	const T = basis.axisThumb;
	const P = negateVec3(T);
	const S0 = basis.axisStrip0;
	const S2 = negateVec3(S0);
	return [
		{
			normal: T,
			axisU: S2,
			axisV: F,
			uv: [
				u + 4,
				v + 4,
				4,
				12
			]
		},
		{
			normal: P,
			axisU: S0,
			axisV: F,
			uv: [
				u + 12,
				v + 4,
				4,
				12
			]
		},
		{
			normal: S0,
			axisU: T,
			axisV: F,
			uv: [
				u,
				v + 4,
				4,
				12
			]
		},
		{
			normal: S2,
			axisU: P,
			axisV: F,
			uv: [
				u + 8,
				v + 4,
				4,
				12
			]
		},
		{
			normal: H,
			axisU: S2,
			axisV: T,
			uv: [
				u + 4,
				v,
				4,
				4
			]
		},
		{
			normal: F,
			axisU: S2,
			axisV: P,
			uv: [
				u + 8,
				v,
				4,
				4
			]
		}
	];
}
/**
* Builds an FPS hand/arm cube mapped directly onto a standard 64x64 Minecraft player skin texture
* using the weapon bone's anatomical SkinHandBasis so palms face inward and fingers face forward.
*/
function buildSkinHandCubeGeometry(cube, bonePivot, uvOrigin, basisOrInvertV = DEFAULT_AK_BASIS) {
	const basis = typeof basisOrInvertV === "boolean" ? basisOrInvertV ? DEFAULT_INVERT_V_BASIS : DEFAULT_AK_BASIS : basisOrInvertV;
	const inf = cube.inflate ?? 0;
	const [ox, oy, oz] = cube.origin;
	const [sx, sy, sz] = cube.size;
	const texW = 64;
	const texH = 64;
	const cx = -(ox + sx * .5 - bonePivot[0]);
	const cy = oy + sy * .5 - bonePivot[1];
	const cz = oz + sz * .5 - bonePivot[2];
	const halfExt = [
		sx * .5 + inf,
		sy * .5 + inf,
		sz * .5 + inf
	];
	const positions = [];
	const normals = [];
	const uvs = [];
	const epsU = 3125e-7;
	const epsV = 3125e-7;
	const uRect = (px, pw) => [px / texW + epsU, (px + pw) / texW - epsU];
	const vRect = (py, ph) => [1 - py / texH - epsV, 1 - (py + ph) / texH + epsV];
	const addQuad = (p0, p1, p2, p3, n, t0, t1, t2, t3) => {
		const verts = [
			p0,
			p1,
			p2,
			p0,
			p2,
			p3
		];
		const tcs = [
			t0,
			t1,
			t2,
			t0,
			t2,
			t3
		];
		for (let i = 0; i < 6; i++) {
			positions.push(verts[i][0], verts[i][1], verts[i][2]);
			normals.push(n[0], n[1], n[2]);
			uvs.push(tcs[i][0], tcs[i][1]);
		}
	};
	for (const plan of buildSkinHandFacePlans(basis, uvOrigin)) {
		const hN = dotAbs(plan.normal, halfExt);
		const hU = dotAbs(plan.axisU, halfExt);
		const hV = dotAbs(plan.axisV, halfExt);
		const spanU = 2 * hU;
		const spanV = 2 * hV;
		const p0 = [
			cx + plan.normal[0] * hN - plan.axisU[0] * hU - plan.axisV[0] * hV,
			cy + plan.normal[1] * hN - plan.axisU[1] * hU - plan.axisV[1] * hV,
			cz + plan.normal[2] * hN - plan.axisU[2] * hU - plan.axisV[2] * hV
		];
		const p1 = [
			p0[0] + plan.axisV[0] * spanV,
			p0[1] + plan.axisV[1] * spanV,
			p0[2] + plan.axisV[2] * spanV
		];
		const p2 = [
			p1[0] + plan.axisU[0] * spanU,
			p1[1] + plan.axisU[1] * spanU,
			p1[2] + plan.axisU[2] * spanU
		];
		const p3 = [
			p0[0] + plan.axisU[0] * spanU,
			p0[1] + plan.axisU[1] * spanU,
			p0[2] + plan.axisU[2] * spanU
		];
		const [u0, u1] = uRect(plan.uv[0], plan.uv[2]);
		const [vTop, vBot] = vRect(plan.uv[1], plan.uv[3]);
		addQuad(p0, p1, p2, p3, plan.normal, [u0, vTop], [u0, vBot], [u1, vBot], [u1, vTop]);
	}
	const geometry = new BufferGeometry();
	geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
	geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
	geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
	geometry.computeBoundingSphere();
	return geometry;
}
function buildSkinHand3DCubeGeometry(cube, bonePivot, uvOrigin, pixels, boneName, basisOrInvertV = DEFAULT_AK_BASIS) {
	const basis = typeof basisOrInvertV === "boolean" ? basisOrInvertV ? DEFAULT_INVERT_V_BASIS : DEFAULT_AK_BASIS : basisOrInvertV;
	const inf = cube.inflate ?? .25;
	const [ox, oy, oz] = cube.origin;
	const [sx, sy, sz] = cube.size;
	const [u, v] = uvOrigin;
	const cx = -(ox + sx * .5 - bonePivot[0]);
	const cy = oy + sy * .5 - bonePivot[1];
	const cz = oz + sz * .5 - bonePivot[2];
	const halfExt = [
		sx * .5,
		sy * .5,
		sz * .5
	];
	const infZ = inf;
	const infX = Math.max(.05, inf - .002);
	const infY = Math.max(.05, inf - .004);
	return buildExtrudedLayerFromFaces(buildSkinHandFacePlans(basis, uvOrigin).map((plan) => {
		const hN = dotAbs(plan.normal, halfExt);
		const hU = dotAbs(plan.axisU, halfExt);
		const hV = dotAbs(plan.axisV, halfExt);
		const dOuter = Math.abs(plan.normal[2]) > .5 ? infZ : Math.abs(plan.normal[0]) > .5 ? infX : infY;
		const extU = hU + dOuter;
		const extV = hV + dOuter;
		return {
			origin: [
				cx + plan.normal[0] * hN - plan.axisU[0] * extU - plan.axisV[0] * extV,
				cy + plan.normal[1] * hN - plan.axisU[1] * extU - plan.axisV[1] * extV,
				cz + plan.normal[2] * hN - plan.axisU[2] * extU - plan.axisV[2] * extV
			],
			axisU: plan.axisU,
			axisV: plan.axisV,
			normal: plan.normal,
			spanU: 2 * extU,
			spanV: 2 * extV,
			uv: plan.uv,
			dOuter
		};
	}), pixels, 64, 64, pixels.cacheKey ? `fpshand|${pixels.cacheKey}|${boneName}|${u},${v}|${inf}|${sx},${sy},${sz}|${cx.toFixed(3)},${cy.toFixed(3)},${cz.toFixed(3)}|F${basis.axisFist.join(",")}|T${basis.axisThumb.join(",")}` : void 0);
}
export async function loadWeaponRig(weaponId: PrimaryWeaponId = "ak47", options: LoadWeaponOptions = {}) {
	const { showHands = true, scaleMultiplier = 1, castShadow = false, receiveShadow = false, handTexture, handBackTrim = 0, handWidthScale = 1, onSoundEffect, onActionInterrupted, onActionFinished } = options;
	const cfg = WEAPON_ASSET_CONFIGS[weaponId];
	const { animPrefix } = cfg;
	const { geo, clips, texture } = await fetchWeaponAssets(weaponId);
	const texW = geo.description.texture_width || 128;
	const texH = geo.description.texture_height || 128;
	const texImg = texture.image;
	const actualTexW = texImg?.width || texW;
	const actualTexH = texImg?.height || texH;
	const applySoftWeaponShading = (mat: THREE.MeshStandardMaterial, minShade = 0.64, maxShade = 0.98) => {
		mat.customProgramCacheKey = () => `bf-weapon-soft-shade-${minShade.toFixed(2)}-${maxShade.toFixed(2)}`;
		mat.onBeforeCompile = (shader) => {
			shader.vertexShader = shader.vertexShader
				.replace(
					"#include <common>",
					"#include <common>\nvarying float vWeaponWorldNormY;",
				)
				.replace(
					"#include <beginnormal_vertex>",
					"#include <beginnormal_vertex>\nvWeaponWorldNormY = normalize((modelMatrix * vec4(objectNormal, 0.0)).xyz).y;",
				);
			shader.fragmentShader = shader.fragmentShader
				.replace(
					"#include <common>",
					"#include <common>\nvarying float vWeaponWorldNormY;",
				)
				.replace(
					"#include <opaque_fragment>",
					`outgoingLight *= mix(${minShade.toFixed(3)}, ${maxShade.toFixed(3)}, clamp(vWeaponWorldNormY * 0.5 + 0.5, 0.0, 1.0));\n#include <opaque_fragment>`,
				);
		};
	};
	const material = new MeshStandardMaterial({
		map: texture,
		color: "#d4d6da",
		alphaTest: 0,
		transparent: false,
		side: 2,
		roughness: .68,
		metalness: .24,
		envMapIntensity: .34
	});
	applySoftWeaponShading(material, 0.62, 0.96);
	const attachmentMaterial = material.clone();
	attachmentMaterial.polygonOffset = true;
	attachmentMaterial.polygonOffsetFactor = -1;
	attachmentMaterial.polygonOffsetUnits = -1;
	const bulletMaterial = material.clone();
	bulletMaterial.polygonOffset = true;
	bulletMaterial.polygonOffsetFactor = -2;
	bulletMaterial.polygonOffsetUnits = -2;
	const sightMaterial = material.clone();
	sightMaterial.polygonOffset = true;
	sightMaterial.polygonOffsetFactor = -3;
	sightMaterial.polygonOffsetUnits = -3;
	const handMaterial = handTexture ? new MeshStandardMaterial({
		map: handTexture,
		color: "#ded8d2",
		alphaTest: .5,
		transparent: false,
		side: 2,
		roughness: .9,
		metalness: .02,
		envMapIntensity: .22
	}) : null;
	if (handMaterial) {
		applySoftWeaponShading(handMaterial, 0.66, 0.96);
	}
	const geometries = /* @__PURE__ */ new Set();
	const handOverlayUpgrades = [];
	const handMeshes: Mesh[] = [];
	const initialHandPixels = handTexture ? extractSkinPixelData(handTexture) : null;
	const root = new Group();
	root.name = `${weaponId}_root`;
	const wrapper = new Group();
	wrapper.name = `${weaponId}_bedrock_wrapper`;
	wrapper.rotation.y = Math.PI;
	wrapper.scale.setScalar(BEDROCK_UNIT_SCALE * scaleMultiplier);
	root.add(wrapper);
	const boneMap = /* @__PURE__ */ new Map();
	const locatorMap = /* @__PURE__ */ new Map();
	const rawPivots = /* @__PURE__ */ new Map();
	const weaponPlacedFaces = [];
	for (const bDef of geo.bones) rawPivots.set(bDef.name, bDef.pivot ?? [
		0,
		0,
		0
	]);
	const idleClip = clips.get(`animation.${animPrefix}.fp.hold`) ?? clips.get(`animation.${animPrefix}.hold`) ?? clips.get(`animation.${animPrefix}.fp.idle`) ?? clips.get(`animation.${animPrefix}.idle`) ?? Array.from(clips.values()).find((c) => /\.(?:fp\.)?(?:hold|idle)$/i.test(c.name)) ?? null;
	const pendingExistingHandBones = [];
	const hasNonHandDescendantGeometry = /* @__PURE__ */ new Set();
	if (!showHands) {
		const parentOf = /* @__PURE__ */ new Map();
		for (const b of geo.bones) if (b.parent) parentOf.set(b.name, b.parent);
		for (const b of geo.bones) if ((b.cubes?.length ?? 0) > 0 || b.poly_mesh) {
			if (!classifySkinHandBoneName(b.name)) {
				let p = b.parent;
				for (let d = 0; d < 16 && p; d++) {
					hasNonHandDescendantGeometry.add(p);
					p = parentOf.get(p);
				}
			}
		}
	}
	for (const bDef of geo.bones) {
		const group = new Group();
		group.name = bDef.name;
		group.rotation.order = "ZYX";
		const pivot = bDef.pivot ?? [
			0,
			0,
			0
		];
		const parentPivot = bDef.parent ? rawPivots.get(bDef.parent) ?? [
			0,
			0,
			0
		] : [
			0,
			0,
			0
		];
		const restLocalPos = [
			-(pivot[0] - parentPivot[0]),
			pivot[1] - parentPivot[1],
			pivot[2] - parentPivot[2]
		];
		const restRotDeg = bDef.rotation ? [...bDef.rotation] : [
			0,
			0,
			0
		];
		group.position.set(restLocalPos[0], restLocalPos[1], restLocalPos[2]);
		group.rotation.set(-restRotDeg[0] * DEG2RAD, -restRotDeg[1] * DEG2RAD, restRotDeg[2] * DEG2RAD, "ZYX");
		const handClass = classifySkinHandBoneName(bDef.name);
		if (cfg.hiddenBones.has(bDef.name)) group.visible = false;
		if (!showHands && handClass && !hasNonHandDescendantGeometry.has(bDef.name)) group.visible = false;
		if (bDef.locators) for (const [locName, locPos] of Object.entries(bDef.locators)) {
			const locObj = new Object3D();
			locObj.name = locName;
			locObj.position.set(-(locPos[0] - pivot[0]), locPos[1] - pivot[1], locPos[2] - pivot[2]);
			group.add(locObj);
			locatorMap.set(locName, locObj);
		}
		if (bDef.poly_mesh) {
			const meshGeo = buildPolyMeshGeometry(bDef.poly_mesh, pivot, texW, texH, actualTexW, actualTexH);
			geometries.add(meshGeo);
			const isBulletBone = bDef.name === "762x2" || bDef.name === "762x4";
			const isAttachmentBone = bDef.name !== "AK47" && !isBulletBone;
			const mesh = new Mesh(meshGeo, isBulletBone ? bulletMaterial : isAttachmentBone ? attachmentMaterial : material);
			mesh.castShadow = castShadow;
			mesh.receiveShadow = receiveShadow;
			group.add(mesh);
		}
		if (bDef.cubes) {
			if (Boolean(handMaterial && handClass) && handClass) pendingExistingHandBones.push({
				bDef,
				side: handClass
			});
			else {
				const isSightDot = bDef.name === "fore_sight_illuminated" || bDef.name === "rear_sight_illuminated";
				const isHidden = cfg.hiddenBones.has(bDef.name);
				const isMovingOrBulletBone = bDef.name === "mag_standard" || bDef.name === "mag" || bDef.name === "bullet_in_barrel" || bDef.name === "bullet_in_bolt" || bDef.name === "bullet_in_mag" || bDef.name === "12_gauge2" || bDef.name.startsWith("86x") || bDef.name.startsWith("762x");
				const bonePlacedFaces = isHidden ? void 0 : isMovingOrBulletBone ? [] : weaponPlacedFaces;
				const spaceOffset = isMovingOrBulletBone ? [
					0,
					0,
					0
				] : [
					-pivot[0],
					pivot[1],
					pivot[2]
				];
				const cubeMat = isSightDot ? sightMaterial : material;
				for (const rawCube of bDef.cubes) {
					const cube = weaponId === "m870" && bDef.name === "12_gauge2" ? {
						...rawCube,
						uv: (rawCube.size?.[2] ?? 0) > 1 ? {
							north: { uv: [5, 266], uv_size: [2, 2] },
							south: { uv: [5, 270], uv_size: [2, 2] },
							east: { uv: [9, 258], uv_size: [2, 5], uv_rotation: 90 },
							west: { uv: [1, 266], uv_size: [2, 5], uv_rotation: 270 },
							up: { uv: [5, 258], uv_size: [2, 5] },
							down: { uv: [1, 258], uv_size: [2, 5] }
						} : {
							north: { uv: [5, 270], uv_size: [2, 2] },
							south: { uv: [5, 270], uv_size: [2, 2] },
							east: { uv: [5, 270], uv_size: [2, 2] },
							west: { uv: [5, 270], uv_size: [2, 2] },
							up: { uv: [5, 270], uv_size: [2, 2] },
							down: { uv: [5, 270], uv_size: [2, 2] }
						}
					} : rawCube;
					const cubeGeo = buildCubeGeometry(cube, pivot, texW, texH, actualTexW, actualTexH, bonePlacedFaces, spaceOffset);
					geometries.add(cubeGeo);
					const mesh = new Mesh(cubeGeo, cubeMat);
					mesh.castShadow = castShadow;
					mesh.receiveShadow = receiveShadow;
					group.add(mesh);
				}
			}
		}
		boneMap.set(bDef.name, {
			name: bDef.name,
			group,
			restLocalPos,
			restRotDeg
		});
	}
	for (const bDef of geo.bones) {
		const node = boneMap.get(bDef.name);
		if (!node) continue;
		if (bDef.parent && boneMap.has(bDef.parent)) boneMap.get(bDef.parent).group.add(node.group);
		else wrapper.add(node.group);
	}
	const _solvePosBuf = [
		0,
		0,
		0
	];
	const _solveRotBuf = [
		0,
		0,
		0
	];
	boneMap.forEach((node) => {
		let px = node.restLocalPos[0];
		let py = node.restLocalPos[1];
		let pz = node.restLocalPos[2];
		let rx = node.restRotDeg[0];
		let ry = node.restRotDeg[1];
		let rz = node.restRotDeg[2];
		const idleBone = idleClip?.bones.get(node.name);
		if (idleBone) {
			if (idleBone.position) {
				sampleChannel(idleBone.position, 0, _solvePosBuf);
				px += -_solvePosBuf[0];
				py += _solvePosBuf[1];
				pz += _solvePosBuf[2];
			}
			if (idleBone.rotation) {
				sampleChannel(idleBone.rotation, 0, _solveRotBuf);
				rx += _solveRotBuf[0];
				ry += _solveRotBuf[1];
				rz += _solveRotBuf[2];
			}
		}
		node.group.position.set(px, py, pz);
		node.group.rotation.set(-rx * DEG2RAD, -ry * DEG2RAD, rz * DEG2RAD, "ZYX");
	});
	root.updateMatrixWorld(true);
	const solvedHandDefs = {};
	let resolvedRightHandBoneName = null;
	let resolvedLeftHandBoneName = null;
	if (handMaterial) {
		for (const { bDef, side } of pendingExistingHandBones) {
			const node = boneMap.get(bDef.name);
			if (!node || !bDef.cubes?.length) continue;
			const isRight = side === "right";
			if (isRight && !resolvedRightHandBoneName) resolvedRightHandBoneName = bDef.name;
			if (!isRight && !resolvedLeftHandBoneName) resolvedLeftHandBoneName = bDef.name;
			const pivot = bDef.pivot ?? [
				0,
				0,
				0
			];
			const rawRefCube = bDef.cubes.find((c) => !c.inflate) ?? bDef.cubes[0];
			const basis = solveSkinHandBasisFromMatrix(node.group.matrixWorld, rawRefCube.size, isRight);
			const wScale = Math.max(0.5, Math.min(2.2, handWidthScale));
			const trimFrac = Math.max(0, Math.min(0.6, handBackTrim));
			// Map bone-local +X/+Y/+Z into weapon-root space so widening grows ONLY outward/downward away from the gun
			const _boneToRootQ = new Quaternion();
			const _axisInRoot = new Vector3();
			node.group.getWorldQuaternion(_boneToRootQ);
			const _outwardTarget = new Vector3(isRight ? 0.85 : -0.85, -0.52, 0).normalize();
			const axisGrowSign = (lx, ly, lz) => {
				// Bedrock origin X is mirrored in Three.js bone-local space
				_axisInRoot.set(-lx, ly, lz).applyQuaternion(_boneToRootQ);
				return _axisInRoot.dot(_outwardTarget) >= 0 ? 1 : -1;
			};
			const adjustHandCube = (rawCube, handBasis) => {
				const fx = handBasis.axisFist[0];
				const fy = handBasis.axisFist[1];
				const fz = handBasis.axisFist[2];
				const ax = Math.abs(fx);
				const ay = Math.abs(fy);
				const az = Math.abs(fz);
				let nox = rawCube.origin[0];
				let noy = rawCube.origin[1];
				let noz = rawCube.origin[2];
				let nsx = rawCube.size[0];
				let nsy = rawCube.size[1];
				let nsz = rawCube.size[2];
				// 1. Optional back trim keeping the fist end 100% locked
				if (trimFrac > 1e-4) {
					if (ax >= ay && ax >= az) {
						const cut = nsx * trimFrac;
						nsx -= cut;
						if (fx < 0) nox += cut;
					} else if (ay >= az) {
						const cut = nsy * trimFrac;
						nsy -= cut;
						if (fy > 0) noy += cut;
					} else {
						const cut = nsz * trimFrac;
						nsz -= cut;
						if (fz > 0) noz += cut;
					}
				}
				// 2. Cross-section widening: widen the left hand symmetrically so magazines stay dead-center in the grip
				// with zero sideways offset/clipping; keep the right hand outward-only so receiver faces stay flush.
				if (Math.abs(wScale - 1) > 1e-4) {
					if (!(ax >= ay && ax >= az)) {
						const grow = nsx * (wScale - 1);
						if (!isRight) nox -= grow * 0.5;
						else if (axisGrowSign(1, 0, 0) < 0) nox -= grow;
						nsx += grow;
					}
					if (!(ay >= ax && ay >= az)) {
						const grow = nsy * (wScale - 1);
						if (!isRight) noy -= grow * 0.5;
						else if (axisGrowSign(0, 1, 0) < 0) noy -= grow;
						nsy += grow;
					}
					if (!(az >= ax && az >= ay)) {
						const grow = nsz * (wScale - 1);
						if (!isRight) noz -= grow * 0.5;
						else if (axisGrowSign(0, 0, 1) < 0) noz -= grow;
						nsz += grow;
					}
				}
				return { ...rawCube, origin: [nox, noy, noz], size: [nsx, nsy, nsz] };
			};
			const refCube = adjustHandCube(rawRefCube, basis);
			solvedHandDefs[bDef.name] = {
				cube: refCube,
				pivot,
				basis
			};
			for (const rawCube of bDef.cubes) {
				const cube = adjustHandCube(rawCube, basis);
				const isOuter = (cube.inflate ?? 0) > 0;
				const uvOrigin = isRight ? isOuter ? [40, 32] : [40, 16] : isOuter ? [48, 48] : [32, 48];
				const cubeGeo = isOuter && initialHandPixels ? buildSkinHand3DCubeGeometry(cube, pivot, uvOrigin, initialHandPixels, bDef.name, basis) : buildSkinHandCubeGeometry(cube, pivot, uvOrigin, basis);
				geometries.add(cubeGeo);
				const mesh = new Mesh(cubeGeo, handMaterial);
				mesh.castShadow = castShadow;
				mesh.receiveShadow = receiveShadow;
				handMeshes.push(mesh);
				node.group.add(mesh);
				if (isOuter && !initialHandPixels) handOverlayUpgrades.push({
					mesh,
					cube,
					pivot,
					uvOrigin,
					boneName: bDef.name,
					basis
				});
			}
		}
		if (showHands && (!resolvedRightHandBoneName || !resolvedLeftHandBoneName)) {
			const parentOf = /* @__PURE__ */ new Map();
			for (const b of geo.bones) if (b.parent) parentOf.set(b.name, b.parent);
			const hasDescendantWithCubes = /* @__PURE__ */ new Set();
			for (const b of geo.bones) if (b.cubes?.length) {
				let p = b.parent;
				for (let d = 0; d < 12 && p; d++) {
					hasDescendantWithCubes.add(p);
					p = parentOf.get(p);
				}
			}
			const isUnderTpBody = (boneName) => {
				let cur = boneName;
				for (let d = 0; d < 12 && cur; d++) {
					if (cur === "body" || cur === "waist") return true;
					cur = parentOf.get(cur);
				}
				return false;
			};
			const attachSyntheticSkinArm = (side) => {
				const isRight = side === "right";
				if (isRight && resolvedRightHandBoneName) return;
				if (!isRight && resolvedLeftHandBoneName) return;
				const candidates = geo.bones.filter((b) => classifySkinHandBoneName(b.name) === side && !b.cubes?.length && !hasDescendantWithCubes.has(b.name) && !isUnderTpBody(b.name));
				const candidate = candidates.find((b) => /arm$/i.test(b.name)) ?? candidates[0];
				if (!candidate) return;
				const armNode = boneMap.get(candidate.name);
				if (!armNode) return;
				if (isRight) resolvedRightHandBoneName = candidate.name;
				else resolvedLeftHandBoneName = candidate.name;
				const pivot = rawPivots.get(candidate.name) ?? (isRight ? [
					-5,
					22,
					0
				] : [
					5,
					22,
					0
				]);
				const baseCube = {
					origin: isRight ? [
						-8,
						12,
						-2
					] : [
						4,
						12,
						-2
					],
					size: [
						4,
						12,
						4
					],
					uv: [0, 0]
				};
				const basis = candidate.name === "m870larm"
					? {
							axisFist: [0, -1, 0],
							axisThumb: [0, 0, -1],
							axisStrip0: [1, 0, 0]
						}
					: solveSkinHandBasisFromMatrix(armNode.group.matrixWorld, baseCube.size, isRight);
				const wScale = Math.max(0.5, Math.min(2.2, handWidthScale));
				const trimFrac = Math.max(0, Math.min(0.6, handBackTrim));
				const _synBoneToRootQ = new Quaternion();
				const _synAxisInRoot = new Vector3();
				armNode.group.getWorldQuaternion(_synBoneToRootQ);
				const _synOutward = new Vector3(isRight ? 0.85 : -0.85, -0.52, 0).normalize();
				const synGrowSign = (lx, ly, lz) => {
					_synAxisInRoot.set(-lx, ly, lz).applyQuaternion(_synBoneToRootQ);
					return _synAxisInRoot.dot(_synOutward) >= 0 ? 1 : -1;
				};
				const adjustSynCube = (rawCube) => {
					const fx = basis.axisFist[0];
					const fy = basis.axisFist[1];
					const fz = basis.axisFist[2];
					const ax = Math.abs(fx);
					const ay = Math.abs(fy);
					const az = Math.abs(fz);
					let nox = rawCube.origin[0], noy = rawCube.origin[1], noz = rawCube.origin[2];
					let nsx = rawCube.size[0], nsy = rawCube.size[1], nsz = rawCube.size[2];
					if (trimFrac > 1e-4) {
						if (ax >= ay && ax >= az) {
							const cut = nsx * trimFrac;
							nsx -= cut;
							if (fx < 0) nox += cut;
						} else if (ay >= az) {
							const cut = nsy * trimFrac;
							nsy -= cut;
							if (fy > 0) noy += cut;
						} else {
							const cut = nsz * trimFrac;
							nsz -= cut;
							if (fz > 0) noz += cut;
						}
					}
					if (Math.abs(wScale - 1) > 1e-4) {
						if (!(ax >= ay && ax >= az)) {
							const grow = nsx * (wScale - 1);
							if (!isRight) nox -= grow * 0.5;
							else if (synGrowSign(1, 0, 0) < 0) nox -= grow;
							nsx += grow;
						}
						if (!(ay >= ax && ay >= az)) {
							const grow = nsy * (wScale - 1);
							if (!isRight) noy -= grow * 0.5;
							else if (synGrowSign(0, 1, 0) < 0) noy -= grow;
							nsy += grow;
						}
						if (!(az >= ax && az >= ay)) {
							const grow = nsz * (wScale - 1);
							if (!isRight) noz -= grow * 0.5;
							else if (synGrowSign(0, 0, 1) < 0) noz -= grow;
							nsz += grow;
						}
					}
					return { ...rawCube, origin: [nox, noy, noz], size: [nsx, nsy, nsz] };
				};
				const trimmedBaseCube = adjustSynCube(baseCube);
				solvedHandDefs[candidate.name] = {
					cube: trimmedBaseCube,
					pivot,
					basis
				};
				const baseGeo = buildSkinHandCubeGeometry(trimmedBaseCube, pivot, isRight ? [40, 16] : [32, 48], basis);
				geometries.add(baseGeo);
				const baseMesh = new Mesh(baseGeo, handMaterial);
				baseMesh.castShadow = castShadow;
				baseMesh.receiveShadow = receiveShadow;
				handMeshes.push(baseMesh);
				armNode.group.add(baseMesh);
				const outerCube = adjustSynCube({
					origin: isRight ? [
						-8,
						12,
						-2
					] : [
						4,
						12,
						-2
					],
					size: [
						4,
						12,
						4
					],
					inflate: .25,
					uv: [0, 0]
				});
				const outerUv = isRight ? [40, 32] : [48, 48];
				const outerGeo = initialHandPixels ? buildSkinHand3DCubeGeometry(outerCube, pivot, outerUv, initialHandPixels, candidate.name, basis) : buildSkinHandCubeGeometry(outerCube, pivot, outerUv, basis);
				geometries.add(outerGeo);
				const outerMesh = new Mesh(outerGeo, handMaterial);
				outerMesh.castShadow = castShadow;
				outerMesh.receiveShadow = receiveShadow;
				handMeshes.push(outerMesh);
				armNode.group.add(outerMesh);
				if (!initialHandPixels) handOverlayUpgrades.push({
					mesh: outerMesh,
					cube: outerCube,
					pivot,
					uvOrigin: outerUv,
					boneName: candidate.name,
					basis
				});
			};
			attachSyntheticSkinArm("right");
			attachSyntheticSkinArm("left");
		}
	} else {
		const parentOf = /* @__PURE__ */ new Map();
		for (const b of geo.bones) if (b.parent) parentOf.set(b.name, b.parent);
		const hasDescendantWithCubes = /* @__PURE__ */ new Set();
		for (const b of geo.bones) if (b.cubes?.length) {
			let p = b.parent;
			for (let d = 0; d < 12 && p; d++) {
				hasDescendantWithCubes.add(p);
				p = parentOf.get(p);
			}
		}
		const isUnderTpBody = (boneName) => {
			let cur = boneName;
			for (let d = 0; d < 12 && cur; d++) {
				if (cur === "body" || cur === "waist") return true;
				cur = parentOf.get(cur);
			}
			return false;
		};
		for (const bDef of geo.bones) {
			const side = classifySkinHandBoneName(bDef.name);
			if (!side || !bDef.cubes?.length || isUnderTpBody(bDef.name)) continue;
			const node = boneMap.get(bDef.name);
			if (!node) continue;
			const isRight = side === "right";
			if (isRight && resolvedRightHandBoneName) continue;
			if (!isRight && resolvedLeftHandBoneName) continue;
			if (isRight) resolvedRightHandBoneName = bDef.name;
			else resolvedLeftHandBoneName = bDef.name;
			const pivot = bDef.pivot ?? [0, 0, 0];
			const refCube = bDef.cubes.find((c) => !c.inflate) ?? bDef.cubes[0];
			const basis = solveSkinHandBasisFromMatrix(node.group.matrixWorld, refCube.size, isRight);
			solvedHandDefs[bDef.name] = { cube: refCube, pivot, basis };
		}
		const resolveSyntheticHandDef = (side) => {
			const isRight = side === "right";
			if (isRight && resolvedRightHandBoneName) return;
			if (!isRight && resolvedLeftHandBoneName) return;
			const candidates = geo.bones.filter((b) => classifySkinHandBoneName(b.name) === side && !b.cubes?.length && !hasDescendantWithCubes.has(b.name) && !isUnderTpBody(b.name));
			const candidate = candidates.find((b) => /arm$/i.test(b.name)) ?? candidates[0];
			if (!candidate) return;
			const armNode = boneMap.get(candidate.name);
			if (!armNode) return;
			if (isRight) resolvedRightHandBoneName = candidate.name;
			else resolvedLeftHandBoneName = candidate.name;
			const pivot = rawPivots.get(candidate.name) ?? (isRight ? [-5, 22, 0] : [5, 22, 0]);
			const baseCube = {
				origin: isRight ? [-8, 12, -2] : [4, 12, -2],
				size: [4, 12, 4],
				uv: [0, 0]
			};
			const basis = candidate.name === "m870larm"
				? {
						axisFist: [0, -1, 0],
						axisThumb: [0, 0, -1],
						axisStrip0: [1, 0, 0]
					}
				: solveSkinHandBasisFromMatrix(armNode.group.matrixWorld, baseCube.size, isRight);
			solvedHandDefs[candidate.name] = { cube: baseCube, pivot, basis };
		};
		resolveSyntheticHandDef("right");
		resolveSyntheticHandDef("left");
	}
	let unsubHandSkin = null;
	if (handTexture && handOverlayUpgrades.length > 0) unsubHandSkin = subscribeSkinTextureUpdates(() => {
		const pixels = extractSkinPixelData(handTexture);
		if (!pixels) return;
		for (const entry of handOverlayUpgrades) {
			const prevGeo = entry.mesh.geometry;
			const nextGeo = buildSkinHand3DCubeGeometry(entry.cube, entry.pivot, entry.uvOrigin, pixels, entry.boneName, entry.basis);
			entry.mesh.geometry = nextGeo;
			geometries.delete(prevGeo);
			geometries.add(nextGeo);
			prevGeo.dispose();
		}
		handOverlayUpgrades.length = 0;
		unsubHandSkin?.();
		unsubHandSkin = null;
	});
	let m870PanelHinge = null;
	if (weaponId === "m870") {
		const panelNode = boneMap.get("panel");
		if (panelNode && panelNode.group.children.length > 0) {
			const pPivot = rawPivots.get("panel") ?? [
				-29.1875,
				6.58817,
				14.85388
			];
			const hx = -(-8 - pPivot[0]);
			const hy = 7.42 - pPivot[1];
			const hz = 10.5 - pPivot[2];
			const hinge = new Group();
			hinge.name = "m870_panel_hinge";
			hinge.position.set(hx, hy, hz);
			const panelChildren = [...panelNode.group.children];
			for (const child of panelChildren) {
				child.position.set(child.position.x - hx, child.position.y - hy, child.position.z - hz);
				hinge.add(child);
			}
			panelNode.group.add(hinge);
			m870PanelHinge = hinge;
		}
	}
	let m870PortAnchor = null;
	if (weaponId === "m870") {
		const classicNode = boneMap.get("m870_classic");
		const classicDef = geo.bones.find((b) => b.name === "m870_classic");
		if (classicNode && classicDef) {
			const cp = classicDef.pivot ?? [
				0,
				0,
				0
			];
			const anchor = new Object3D();
			anchor.name = "m870_ejection_port";
			anchor.position.set(-(-7.15 - cp[0]), 8.45 - cp[1], 8.2 - cp[2]);
			classicNode.group.add(anchor);
			m870PortAnchor = anchor;
		}
	}
	const additionalMagBone = boneMap.get("additional_magazine")?.group ?? null;
	if (additionalMagBone) additionalMagBone.visible = false;
	const awpReloadMagBone = weaponId === "awp" ? boneMap.get("magzine_and_bullet")?.group ?? null : null;
	// In ai_awp.reload / reload_ads, magzine_and_bullet finishes returning off-screen at 1.35s
	// and locks 1:1 to lefthand (identical per-frame deltas) from 1.35s onward.
	const AWP_FRESH_MAG_PICKUP_TIME = 1.35;
	const muzzleBone = boneMap.get("muzzle_flash")?.group ?? boneMap.get("muzzle_pos")?.group ?? locatorMap.get("m870muzzle") ?? null;
	const shellBone = m870PortAnchor ?? boneMap.get("shell")?.group ?? null;
	const magBone = boneMap.get("mag_standard")?.group ?? boneMap.get("magazine")?.group ?? boneMap.get("magzine")?.group ?? null;
	const magLocalCenter = new Vector3();
	if (magBone) {
		const tmpBox = new Box3();
		const childBox = new Box3();
		let hasChild = false;
		for (const child of magBone.children) if (child instanceof Mesh) {
			if (!child.geometry.boundingBox) child.geometry.computeBoundingBox();
			if (child.geometry.boundingBox) {
				childBox.copy(child.geometry.boundingBox);
				child.updateMatrix();
				childBox.applyMatrix4(child.matrix);
				if (!hasChild) {
					tmpBox.copy(childBox);
					hasChild = true;
				} else tmpBox.union(childBox);
			}
		}
		if (hasChild) tmpBox.getCenter(magLocalCenter);
	}
	const gunBodyBone =
		weaponId === "ak47"
			? boneMap.get("AK47")?.group ?? null
			: weaponId === "awp"
				? boneMap.get("AWP_body")?.group ?? boneMap.get("AWP")?.group ?? null
				: null;
	const restMagInGunBody = new Vector3();
	let hasRestMagInGunBody = false;
	const _magWellInv = new Matrix4();
	const _magTmpPos = new Vector3();
	const _magTmpRestWorld = new Vector3();
	const droppedMagBoneName = boneMap.has("mag_standard2") ? "mag_standard2" : cfg.magCloneBoneName;
	const droppedMagBone = (droppedMagBoneName ? boneMap.get(droppedMagBoneName)?.group : null) ?? magBone;
	const droppedMagLocalCenter = new Vector3();
	if (droppedMagBone) {
		const tmpBox = new Box3();
		const childBox = new Box3();
		let hasChild = false;
		for (const child of droppedMagBone.children) if (child instanceof Mesh) {
			if (!child.geometry.boundingBox) child.geometry.computeBoundingBox();
			if (child.geometry.boundingBox) {
				childBox.copy(child.geometry.boundingBox);
				child.updateMatrix();
				childBox.applyMatrix4(child.matrix);
				if (!hasChild) {
					tmpBox.copy(childBox);
					hasChild = true;
				} else tmpBox.union(childBox);
			}
		}
		if (hasChild) tmpBox.getCenter(droppedMagLocalCenter);
	}
	const extractPalmAnchor = (boneName) => {
		if (!boneName) return null;
		const node = boneMap.get(boneName);
		if (!node) return null;
		const handDef = solvedHandDefs[boneName];
		if (handDef) {
			const { cube, pivot, basis } = handDef;
			const [ox, oy, oz] = cube.origin;
			const [sx, sy, sz] = cube.size;
			const cx = -(ox + sx * .5 - pivot[0]);
			const cy = oy + sy * .5 - pivot[1];
			const cz = oz + sz * .5 - pivot[2];
			const halfFist = Math.max(0, dotAbs(basis.axisFist, [
				sx * .5,
				sy * .5,
				sz * .5
			]) - 1);
			return {
				bone: node.group,
				local: new Vector3(cx + basis.axisFist[0] * halfFist, cy + basis.axisFist[1] * halfFist, cz + basis.axisFist[2] * halfFist)
			};
		}
		return null;
	};
	const extractArmBridgeAnchor = (boneName) => {
		if (!boneName) return null;
		const node = boneMap.get(boneName);
		if (!node) return null;
		const handDef = solvedHandDefs[boneName];
		if (handDef) {
			const { cube, pivot, basis } = handDef;
			const [ox, oy, oz] = cube.origin;
			const [sx, sy, sz] = cube.size;
			const cx = -(ox + sx * .5 - pivot[0]);
			const cy = oy + sy * .5 - pivot[1];
			const cz = oz + sz * .5 - pivot[2];
			const fullHalfArm = dotAbs(basis.axisFist, [
				sx * .5,
				sy * .5,
				sz * .5
			]);
			const backOffset = handBackTrim > 1e-4 ? Math.max(0, fullHalfArm - 1.0) : Math.max(0, fullHalfArm - 1) * 0.56;
			return {
				bone: node.group,
				local: new Vector3(
					cx - basis.axisFist[0] * backOffset,
					cy - basis.axisFist[1] * backOffset,
					cz - basis.axisFist[2] * backOffset
				)
			};
		}
		return null;
	};
	const rightPalmAnchor = extractPalmAnchor(resolvedRightHandBoneName ?? (weaponId === "m870" ? "m870rarm" : "righthand_pos"));
	const leftPalmAnchor = extractPalmAnchor(resolvedLeftHandBoneName ?? (weaponId === "m870" ? "m870larm" : "lefthand_pos"));
	const rightBridgeAnchor = extractArmBridgeAnchor(resolvedRightHandBoneName ?? (weaponId === "m870" ? "m870rarm" : "righthand_pos"));
	const leftBridgeAnchor = extractArmBridgeAnchor(resolvedLeftHandBoneName ?? (weaponId === "m870" ? "m870larm" : "lefthand_pos"));
	const leftHandBoneName = resolvedLeftHandBoneName ?? (weaponId === "m870" ? "m870larm" : "lefthand_pos");
	const leftHandDef = leftHandBoneName ? solvedHandDefs[leftHandBoneName] ?? null : null;
	const leftTopAnchorLocal = leftHandDef ? (() => {
		const { cube, pivot, basis } = leftHandDef;
		const [ox, oy, oz] = cube.origin;
		const [sx, sy, sz] = cube.size;
		const cx = -(ox + sx * .5 - pivot[0]);
		const cy = oy + sy * .5 - pivot[1];
		const cz = oz + sz * .5 - pivot[2];
		const fullHalfArm = dotAbs(basis.axisFist, [sx * .5, sy * .5, sz * .5]);
		const topOffset = Math.max(0, fullHalfArm - 1.5);
		return new Vector3(
			cx - basis.axisFist[0] * topOffset,
			cy - basis.axisFist[1] * topOffset,
			cz - basis.axisFist[2] * topOffset
		);
	})() : null;
	const _lobbyLocalBasisMat = new Matrix4();
	const _lobbyTargetBasisMat = new Matrix4();
	const _lobbyRotMat = new Matrix4();
	const _lobbyLocalFist = new Vector3();
	const _lobbyLocalThumb = new Vector3();
	const _lobbyLocalStrip = new Vector3();
	if (leftHandDef) {
		const b = leftHandDef.basis;
		_lobbyLocalFist.set(b.axisFist[0], b.axisFist[1], b.axisFist[2]).normalize();
		_lobbyLocalThumb.set(b.axisThumb[0], b.axisThumb[1], b.axisThumb[2]).normalize();
		_lobbyLocalStrip.set(b.axisStrip0[0], b.axisStrip0[1], b.axisStrip0[2]).normalize();
		_lobbyLocalBasisMat.makeBasis(_lobbyLocalFist, _lobbyLocalThumb, _lobbyLocalStrip).transpose();
	}
	const adsClip = clips.get(`animation.${animPrefix}.ads`) ?? null;
	let activeClip = null;
	let activeTime = 0;
	let activeSpeed = 1;
	let activeLoop = false;
	let nextCueIdx = 0;
	let idleTime = 0;
	let adsWeight = 0;
	let lastUpdateDt = .016;
	let smoothRoottRx = 0;
	let smoothRoottRy = 0;
	let smoothRoottRz = 0;
	let smoothCamRx = 0;
	let smoothCamRy = 0;
	let smoothCamRz = 0;
	const isAdsReloadClip = (name) => name === `animation.${animPrefix}.reload_ads` || name === `animation.${animPrefix}.tacreload_ads`;
	const _posBuf = [
		0,
		0,
		0
	];
	const _rotBuf = [
		0,
		0,
		0
	];
	const _scaleBuf = [
		1,
		1,
		1
	];
	const _clrInvC2 = new Matrix4();
	const _clrArmToC2 = new Matrix4();
	const _clrParentInv = new Matrix4();
	const _clrPt = new Vector3();
	const _clrOrigin = new Vector3();
	const _clrShift = new Vector3();
	const m870InspectC2Node = weaponId === "m870" ? boneMap.get("m870_classic2") : void 0;
	const m870InspectLarmNode = weaponId === "m870" ? boneMap.get("m870larm") : void 0;
	const m870InspectLarmParentNode = weaponId === "m870" ? boneMap.get("m870larm2") : void 0;
	const smoothstep01 = (e0, e1, x) => {
		const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
		return t * t * (3 - 2 * t);
	};
	let smoothM870InspectPush = 0;
	let additionalMagForceHidden = false;
	let lastActionName = null;
	const isM870ReloadStage = (name) => name === "animation.m870.fp.reload_start" || name === "animation.m870.fp.reload" || name === "animation.m870.fp.reload_finish" || name === "animation.m870.fp.reload_empty_finish";
	const isM870IntermediateReload = (name) => name === "animation.m870.fp.reload_start" || name === "animation.m870.fp.reload";
	const wrapAngleDeg = (d) => ((d + 180) % 360 + 360) % 360 - 180;
	const curPoseMap = /* @__PURE__ */ new Map();
	const prevPoseMap = /* @__PURE__ */ new Map();
	boneMap.forEach((node, name) => {
		curPoseMap.set(name, { px: node.restLocalPos[0], py: node.restLocalPos[1], pz: node.restLocalPos[2], rx: node.restRotDeg[0], ry: node.restRotDeg[1], rz: node.restRotDeg[2], sx: 1, sy: 1, sz: 1 });
		prevPoseMap.set(name, { px: node.restLocalPos[0], py: node.restLocalPos[1], pz: node.restLocalPos[2], rx: node.restRotDeg[0], ry: node.restRotDeg[1], rz: node.restRotDeg[2], sx: 1, sy: 1, sz: 1 });
	});
	let blendTimer = 0;
	let blendDuration = 0.16;
	const capturePoseSnapshot = (duration) => {
		curPoseMap.forEach((cur, name) => {
			const prev = prevPoseMap.get(name);
			if (prev) {
				prev.px = cur.px; prev.py = cur.py; prev.pz = cur.pz;
				prev.rx = cur.rx; prev.ry = cur.ry; prev.rz = cur.rz;
				prev.sx = cur.sx; prev.sy = cur.sy; prev.sz = cur.sz;
			}
		});
		blendDuration = duration;
		blendTimer = duration;
	};
	const applyPose = () => {
		const rawBlend = blendDuration > 1e-4 ? Math.max(0, Math.min(1, blendTimer / blendDuration)) : 0;
		const blendWeight = rawBlend * rawBlend;
		const showAdditionalMag = !additionalMagForceHidden && activeClip !== null && cfg.additionalMagClips.has(activeClip.name);
		if (additionalMagBone) additionalMagBone.visible = showAdditionalMag;
		const hideAwpDroppedMag = weaponId === "awp" && additionalMagForceHidden && activeClip !== null && (activeClip.name === "animation.ai_awp.reload" || activeClip.name === "animation.ai_awp.reload_ads") && activeTime < AWP_FRESH_MAG_PICKUP_TIME;
		if (awpReloadMagBone) awpReloadMagBone.visible = !hideAwpDroppedMag;
		boneMap.forEach((node) => {
			let px = node.restLocalPos[0];
			let py = node.restLocalPos[1];
			let pz = node.restLocalPos[2];
			let rx = node.restRotDeg[0];
			let ry = node.restRotDeg[1];
			let rz = node.restRotDeg[2];
			let sx = 1;
			let sy = 1;
			let sz = 1;
			const idleBone = idleClip?.bones.get(node.name);
			if (idleBone) {
				if (idleBone.position) {
					sampleChannel(idleBone.position, idleTime, _posBuf);
					px += -_posBuf[0];
					py += _posBuf[1];
					pz += _posBuf[2];
				}
				if (idleBone.rotation) {
					sampleChannel(idleBone.rotation, idleTime, _rotBuf);
					rx += _rotBuf[0];
					ry += _rotBuf[1];
					rz += _rotBuf[2];
				}
				if (idleBone.scale) {
					sampleChannel(idleBone.scale, idleTime, _scaleBuf);
					sx = _scaleBuf[0];
					sy = _scaleBuf[1];
					sz = _scaleBuf[2];
				}
			}
			const actBone = activeClip?.bones.get(node.name);
			if (actBone) {
				if (actBone.position) {
					sampleChannel(actBone.position, activeTime, _posBuf);
					px = node.restLocalPos[0] + -_posBuf[0];
					py = node.restLocalPos[1] + _posBuf[1];
					pz = node.restLocalPos[2] + _posBuf[2];
				}
				if (actBone.rotation) {
					sampleChannel(actBone.rotation, activeTime, _rotBuf);
					if (node.name === "roott" && isAdsReloadClip(activeClip?.name)) {
						const targetRx = _rotBuf[0] * .45;
						const targetRy = _rotBuf[1] * .45;
						const targetRz = _rotBuf[2] * .42;
						const alpha = 1 - Math.exp(-16 * lastUpdateDt);
						smoothRoottRx += (targetRx - smoothRoottRx) * alpha;
						smoothRoottRy += (targetRy - smoothRoottRy) * alpha;
						smoothRoottRz += (targetRz - smoothRoottRz) * alpha;
						rx = node.restRotDeg[0] + smoothRoottRx;
						ry = node.restRotDeg[1] + smoothRoottRy;
						rz = node.restRotDeg[2] + smoothRoottRz;
					} else if (weaponId === "awp" && node.name === "righthand" && activeClip?.name === "animation.ai_awp.bolt" && activeTime >= 0.5833 && activeTime < 0.9) {
						// animation.ai_awp.bolt twists righthand ~98-114 deg through Euler gimbal whip (0.5833-0.90s);
						// hold the clean bolt-grip pose from animation.ai_awp.reload through the forward push & lock,
						// then ease smoothly into the authored 0.90s return pose.
						if (activeTime <= 0.8167) {
							rx = node.restRotDeg[0] + 171.43;
							ry = node.restRotDeg[1] + 6.25;
							rz = node.restRotDeg[2] + -170.1;
						} else {
							const u = (activeTime - 0.8167) / (0.9 - 0.8167);
							const s = u * u * (3 - 2 * u);
							rx = node.restRotDeg[0] + 171.43 + (116.69 - 171.43) * s;
							ry = node.restRotDeg[1] + 6.25 + (-24.6 - 6.25) * s;
							rz = node.restRotDeg[2] + -170.1 + (-151.88 - -170.1) * s;
						}
					} else {
						rx = node.restRotDeg[0] + _rotBuf[0];
						ry = node.restRotDeg[1] + _rotBuf[1];
						rz = node.restRotDeg[2] + _rotBuf[2];
					}
				}
				if (actBone.scale) {
					sampleChannel(actBone.scale, activeTime, _scaleBuf);
					sx = _scaleBuf[0];
					sy = _scaleBuf[1];
					sz = _scaleBuf[2];
				}
			}
			if (node.name === "roott" && !isAdsReloadClip(activeClip?.name)) {
				const settle = 1 - Math.exp(-10 * lastUpdateDt);
				smoothRoottRx += (0 - smoothRoottRx) * settle;
				smoothRoottRy += (0 - smoothRoottRy) * settle;
				smoothRoottRz += (0 - smoothRoottRz) * settle;
				if (Math.abs(smoothRoottRx) > .001 || Math.abs(smoothRoottRy) > .001 || Math.abs(smoothRoottRz) > .001) {
					rx += smoothRoottRx;
					ry += smoothRoottRy;
					rz += smoothRoottRz;
				}
			}
			if (adsWeight > .001) {
				const adsBone = adsClip?.bones.get(node.name);
				if (adsBone?.position) {
					sampleChannel(adsBone.position, 0, _posBuf);
					px += -_posBuf[0] * adsWeight;
					py += _posBuf[1] * adsWeight;
					pz += _posBuf[2] * adsWeight;
				}
				if (adsBone?.rotation) {
					sampleChannel(adsBone.rotation, 0, _rotBuf);
					rx += _rotBuf[0] * adsWeight;
					ry += _rotBuf[1] * adsWeight;
					rz += _rotBuf[2] * adsWeight;
				}
				if (node.name === "bone") {
					px += -cfg.adsBoneOffset[0] * adsWeight;
					py += cfg.adsBoneOffset[1] * adsWeight;
					pz += cfg.adsBoneOffset[2] * adsWeight;
				}
			}
			const curSnap = curPoseMap.get(node.name);
			if (blendWeight > 1e-4) {
				const prevSnap = prevPoseMap.get(node.name);
				if (prevSnap) {
					px += (prevSnap.px - px) * blendWeight;
					py += (prevSnap.py - py) * blendWeight;
					pz += (prevSnap.pz - pz) * blendWeight;
					rx += wrapAngleDeg(prevSnap.rx - rx) * blendWeight;
					ry += wrapAngleDeg(prevSnap.ry - ry) * blendWeight;
					rz += wrapAngleDeg(prevSnap.rz - rz) * blendWeight;
					const prevZero = prevSnap.sx <= .001 && prevSnap.sy <= .001 && prevSnap.sz <= .001;
					const targetZero = sx <= .001 && sy <= .001 && sz <= .001;
					if (!prevZero && !targetZero) {
						sx += (prevSnap.sx - sx) * blendWeight;
						sy += (prevSnap.sy - sy) * blendWeight;
						sz += (prevSnap.sz - sz) * blendWeight;
					}
				}
			}
			if (curSnap) {
				curSnap.px = px;
				curSnap.py = py;
				curSnap.pz = pz;
				curSnap.rx = rx;
				curSnap.ry = ry;
				curSnap.rz = rz;
				curSnap.sx = sx;
				curSnap.sy = sy;
				curSnap.sz = sz;
			}
			node.group.position.set(px, py, pz);
			node.group.rotation.set(-rx * DEG2RAD, -ry * DEG2RAD, rz * DEG2RAD, "ZYX");
			const isScaleZero = sx <= .001 && sy <= .001 && sz <= .001;
			node.group.scale.set(Math.max(1e-4, sx), Math.max(1e-4, sy), Math.max(1e-4, sz));
			if (node.name === "additional_magazine") node.group.visible = showAdditionalMag && !isScaleZero;
			else if (node.name === "magzine_and_bullet" && weaponId === "awp") node.group.visible = !hideAwpDroppedMag && !isScaleZero;
			else if (node.name === "bullet_in_mag" || node.name === "bullet") node.group.visible = !isScaleZero;
			else if (node.name === "12_gauge") node.group.visible = !isScaleZero && !(weaponId === "m870" && activeClip?.name === "animation.m870.shoot.nsight");
			else if (node.name === "12_gauge2") node.group.visible = !isScaleZero && (weaponId !== "m870" || activeClip?.name === "animation.m870.fp.reload" || activeClip?.name === "animation.m870.fp.reload_empty_finish");
			else if (node.name === "bullet_in_barrel") node.group.visible = activeClip?.name !== `animation.${animPrefix}.emptyinspect` && !isScaleZero;
		});
		if (weaponId === "m870" && showHands && activeClip?.name === "animation.m870.fp.inspect" && m870InspectC2Node && m870InspectLarmNode && m870InspectLarmParentNode) {
			let targetPush = 0;
			if (activeTime > .5) {
				wrapper.updateMatrixWorld(true);
				const c2W = m870InspectC2Node.group.matrixWorld;
				_clrInvC2.copy(c2W).invert();
				_clrArmToC2.multiplyMatrices(_clrInvC2, m870InspectLarmNode.group.matrixWorld);
				const timeMask = smoothstep01(1.5, 2.1, activeTime) * (1 - smoothstep01(activeClip.duration - .51, activeClip.duration - .08, activeTime));
				const targetOuterX = 22.02;
				for (let ix = 0; ix < 2; ix++) {
					const ax = ix === 0 ? -3.25 : 1.25;
					for (let iy = 0; iy < 3; iy++) {
						const ay = iy === 0 ? -10.25 : iy === 1 ? -3.5 : 2.25;
						for (let iz = 0; iz < 2; iz++) {
							const az = iz === 0 ? -2.25 : 2.25;
							_clrPt.set(ax, ay, az).applyMatrix4(_clrArmToC2);
							if (_clrPt.x >= targetOuterX) continue;
							const zWeight = smoothstep01(-12.5, -9, _clrPt.z) * (1 - smoothstep01(4.5, 7, _clrPt.z));
							const yWeight = smoothstep01(-3.8, -1.6, _clrPt.y) * (1 - smoothstep01(4.5, 6.2, _clrPt.y));
							const cand = Math.min(3.5, targetOuterX - _clrPt.x) * zWeight * yWeight * timeMask;
							if (cand > targetPush) targetPush = cand;
						}
					}
				}
				const decayAlpha = 1 - Math.exp(-14 * lastUpdateDt);
				smoothM870InspectPush = targetPush > smoothM870InspectPush ? targetPush : smoothM870InspectPush + (targetPush - smoothM870InspectPush) * decayAlpha;
				if (smoothM870InspectPush > .001) {
					_clrOrigin.set(0, 0, 0).applyMatrix4(c2W);
					_clrShift.set(smoothM870InspectPush, 0, 0).applyMatrix4(c2W).sub(_clrOrigin);
					_clrParentInv.copy(m870InspectLarmParentNode.group.matrixWorld).invert();
					_clrOrigin.set(0, 0, 0).applyMatrix4(_clrParentInv);
					_clrShift.applyMatrix4(_clrParentInv).sub(_clrOrigin);
					m870InspectLarmNode.group.position.add(_clrShift);
				}
			} else smoothM870InspectPush = Math.abs(smoothM870InspectPush) < 1e-4 ? 0 : smoothM870InspectPush * Math.exp(-14 * lastUpdateDt);
		} else smoothM870InspectPush = Math.abs(smoothM870InspectPush) < 1e-4 ? 0 : smoothM870InspectPush * Math.exp(-14 * lastUpdateDt);
		if (m870PanelHinge) {
			if (activeClip?.name === "animation.m870.fp.reload") {
				const openW = smoothstep01(.13, .2, activeTime);
				const closeW = 1 - smoothstep01(.32, .4, activeTime);
				m870PanelHinge.rotation.x = 19 * DEG2RAD * openW * closeW;
			} else m870PanelHinge.rotation.x = 0;
		}
	};
	applyPose();
	root.updateMatrixWorld(true);
	const _inspectRootInv = new Matrix4();
	const _restPalmR_root = new Vector3();
	const _restPalmL_root = new Vector3();
	const hasRestPalmAnchors = Boolean(rightPalmAnchor && leftPalmAnchor);
	if (rightPalmAnchor && leftPalmAnchor) {
		_inspectRootInv.copy(root.matrixWorld).invert();
		_restPalmR_root.copy(rightPalmAnchor.local).applyMatrix4(rightPalmAnchor.bone.matrixWorld).applyMatrix4(_inspectRootInv);
		_restPalmL_root.copy(leftPalmAnchor.local).applyMatrix4(leftPalmAnchor.bone.matrixWorld).applyMatrix4(_inspectRootInv);
	}
	const emitCuesUpTo = (clip, timeSec) => {
		while (nextCueIdx < clip.soundEffects.length && clip.soundEffects[nextCueIdx].time <= timeSec + 1e-4) {
			const cue = clip.soundEffects[nextCueIdx];
			nextCueIdx += 1;
			onSoundEffect?.(cue.effect, clip.name, cue.time);
		}
	};
	const playAction = (clipName, opts = {}) => {
		const clip = clips.get(clipName);
		if (!clip) return;
		if (activeClip && !activeLoop && activeTime < activeClip.duration) onActionInterrupted?.(activeClip.name);
		const prevName = activeClip?.name ?? lastActionName;
		const crossfadeDur = isM870ReloadStage(prevName) && isM870ReloadStage(clipName) ? 0.12 : 0.07;
		capturePoseSnapshot(crossfadeDur);
		activeClip = clip;
		lastActionName = clipName;
		activeTime = 0;
		activeSpeed = opts.speed ?? 1;
		activeLoop = opts.loop ?? clip.loop === true;
		nextCueIdx = 0;
		additionalMagForceHidden = false;
		applyPose();
		emitCuesUpTo(clip, 0);
	};
	const stopAction = () => {
		if (activeClip) {
			capturePoseSnapshot(0.16);
			onActionInterrupted?.(activeClip.name);
		}
		activeClip = null;
		lastActionName = null;
		activeTime = 0;
		nextCueIdx = 0;
		applyPose();
	};
	const update = (dt) => {
		lastUpdateDt = Math.max(0, Math.min(dt, .05));
		if (blendTimer > 0) blendTimer = Math.max(0, blendTimer - lastUpdateDt);
		if (idleClip && idleClip.duration > 0) idleTime = (idleTime + dt) % idleClip.duration;
		if (activeClip) {
			activeTime += dt * activeSpeed;
			emitCuesUpTo(activeClip, activeTime);
			if (activeTime >= activeClip.duration) {
				if (activeLoop && activeClip.duration > 0) {
					activeTime %= activeClip.duration;
					nextCueIdx = 0;
					emitCuesUpTo(activeClip, activeTime);
				} else if (!onActionFinished && isM870IntermediateReload(activeClip.name)) {
					// Hold last frame on mirror/bot rigs so they never flash to idle or re-enable shoulder tether between shells
					activeTime = activeClip.duration;
				} else {
					const finishedName = activeClip.name;
					lastActionName = finishedName;
					capturePoseSnapshot(0.16);
					activeClip = null;
					activeTime = 0;
					nextCueIdx = 0;
					onActionFinished?.(finishedName);
				}
			}
		}
		applyPose();
		const activeName = activeClip?.name;
		let camAnim = activeClip?.bones.get("camera")?.rotation;
		let camScale = 1;
		let camLambda = 24;
		if (!camAnim && activeName === `animation.${animPrefix}.reload_ads`) {
			camAnim = clips.get(`animation.${animPrefix}.reload`)?.bones.get("camera")?.rotation;
			camScale = 1 - .35 * adsWeight;
			camLambda = 18;
		} else if (!camAnim && activeName === `animation.${animPrefix}.tacreload_ads`) {
			camAnim = clips.get(`animation.${animPrefix}.tacreload`)?.bones.get("camera")?.rotation;
			camScale = 1 - .35 * adsWeight;
			camLambda = 18;
		} else if (activeName === `animation.${animPrefix}.reload` || activeName === `animation.${animPrefix}.tacreload` || activeName === `animation.${animPrefix}.bolt`) camLambda = 18;
		else if (activeName === `animation.${animPrefix}.inspect` || activeName === `animation.${animPrefix}.emptyinspect`) camLambda = 18;
		let targetCamX = 0;
		let targetCamY = 0;
		let targetCamZ = 0;
		if (camAnim) {
			sampleChannel(camAnim, activeTime, _rotBuf);
			targetCamX = -_rotBuf[0] * DEG2RAD * camScale;
			targetCamY = -_rotBuf[1] * DEG2RAD * camScale;
			targetCamZ = _rotBuf[2] * DEG2RAD * camScale;
		}
		const camAlpha = 1 - Math.exp(-camLambda * lastUpdateDt);
		smoothCamRx += (targetCamX - smoothCamRx) * camAlpha;
		smoothCamRy += (targetCamY - smoothCamRy) * camAlpha;
		smoothCamRz += (targetCamZ - smoothCamRz) * camAlpha;
	};
	const getMuzzleWorldPosition = (target) => {
		if (muzzleBone) {
			muzzleBone.getWorldPosition(target);
			return target;
		}
		root.getWorldPosition(target);
		return target;
	};
	const getShellWorldPosition = (target) => {
		if (!shellBone) return false;
		target.set(cfg.shellPortOffset[0], cfg.shellPortOffset[1], cfg.shellPortOffset[2]);
		shellBone.localToWorld(target);
		return true;
	};
	const getShellWorldTransform = (posOut, quatOut) => {
		if (!shellBone) return false;
		posOut.set(cfg.shellPortOffset[0], cfg.shellPortOffset[1], cfg.shellPortOffset[2]);
		shellBone.localToWorld(posOut);
		shellBone.getWorldQuaternion(quatOut);
		return true;
	};
	const getMagWorldPosition = (target) => {
		if (!magBone) return false;
		magBone.getWorldPosition(target);
		return true;
	};
	const getMagPoseWorld = (posOut, quatOut) => {
		if (!magBone || !gunBodyBone) return null;
		posOut.copy(magLocalCenter).applyMatrix4(magBone.matrixWorld);
		magBone.getWorldQuaternion(quatOut);
		if (!hasRestMagInGunBody) {
			_magWellInv.copy(gunBodyBone.matrixWorld).invert();
			restMagInGunBody.copy(posOut).applyMatrix4(_magWellInv);
			hasRestMagInGunBody = true;
			return { movedDist: 0, wellWorldPos: _magTmpRestWorld.copy(posOut) };
		}
		_magWellInv.copy(gunBodyBone.matrixWorld).invert();
		_magTmpPos.copy(posOut).applyMatrix4(_magWellInv);
		const movedDist = _magTmpPos.distanceTo(restMagInGunBody) * (BEDROCK_UNIT_SCALE * scaleMultiplier);
		_magTmpRestWorld.copy(restMagInGunBody).applyMatrix4(gunBodyBone.matrixWorld);
		return { movedDist, wellWorldPos: _magTmpRestWorld };
	};
	const getDroppedMagWorldTransform = (posOut, quatOut) => {
		if (!droppedMagBone) return false;
		posOut.copy(droppedMagLocalCenter);
		droppedMagBone.localToWorld(posOut);
		droppedMagBone.getWorldQuaternion(quatOut);
		return true;
	};
	const setAdditionalMagHidden = (hidden) => {
		additionalMagForceHidden = hidden;
		if (additionalMagBone) additionalMagBone.visible = !hidden && activeClip !== null && cfg.additionalMagClips.has(activeClip.name);
		if (awpReloadMagBone) {
			const hideAwp = hidden && activeClip !== null && (activeClip.name === "animation.ai_awp.reload" || activeClip.name === "animation.ai_awp.reload_ads") && activeTime < AWP_FRESH_MAG_PICKUP_TIME;
			awpReloadMagBone.visible = !hideAwp;
		}
	};
	const stripFrontTriangles = (src, minZ) => {
		const posAttr = src.getAttribute("position");
		const normAttr = src.getAttribute("normal");
		const uvAttr = src.getAttribute("uv");
		const outPos = [];
		const outNorm = [];
		const outUv = [];
		for (let i = 0; i + 2 < posAttr.count; i += 3) {
			const z0 = posAttr.getZ(i);
			const z1 = posAttr.getZ(i + 1);
			const z2 = posAttr.getZ(i + 2);
			if (z0 < minZ || z1 < minZ || z2 < minZ) continue;
			for (let k = 0; k < 3; k++) {
				const idx = i + k;
				outPos.push(posAttr.getX(idx), posAttr.getY(idx), posAttr.getZ(idx));
				if (normAttr) outNorm.push(normAttr.getX(idx), normAttr.getY(idx), normAttr.getZ(idx));
				if (uvAttr) outUv.push(uvAttr.getX(idx), uvAttr.getY(idx));
			}
		}
		const stripped = new BufferGeometry();
		stripped.setAttribute("position", new Float32BufferAttribute(outPos, 3));
		if (outNorm.length > 0) stripped.setAttribute("normal", new Float32BufferAttribute(outNorm, 3));
		if (outUv.length > 0) stripped.setAttribute("uv", new Float32BufferAttribute(outUv, 2));
		stripped.computeBoundingSphere();
		geometries.add(stripped);
		return stripped;
	};
	const strippedShellGeos = /* @__PURE__ */ new Map();
	const buildClonedBoneProp = (boneName, layOnBroadSide, stripBeforeZ = null, preserveBoneFrame = false, extraScale = 1) => {
		if (!boneName) return null;
		const node = boneMap.get(boneName);
		if (!node) return null;
		const inner = new Group();
		if (!preserveBoneFrame) {
			inner.rotation.order = "ZYX";
			inner.rotation.set(-node.restRotDeg[0] * DEG2RAD, -node.restRotDeg[1] * DEG2RAD, node.restRotDeg[2] * DEG2RAD, "ZYX");
		}
		let meshCount = 0;
		for (const child of node.group.children) if (child instanceof Mesh) {
			let meshGeo = child.geometry;
			if (stripBeforeZ !== null) {
				let cached = strippedShellGeos.get(meshGeo);
				if (!cached) {
					cached = stripFrontTriangles(meshGeo, stripBeforeZ);
					strippedShellGeos.set(meshGeo, cached);
				}
				meshGeo = cached;
			}
			const cloned = new Mesh(meshGeo, child.material);
			cloned.position.copy(child.position);
			cloned.rotation.copy(child.rotation);
			cloned.scale.copy(child.scale);
			cloned.layers.set(0);
			cloned.castShadow = false;
			cloned.receiveShadow = true;
			inner.add(cloned);
			meshCount += 1;
		}
		if (meshCount === 0) return null;
		const worldScale = BEDROCK_UNIT_SCALE * scaleMultiplier * extraScale;
		const pivotWrap = new Group();
		pivotWrap.scale.setScalar(worldScale);
		pivotWrap.add(inner);
		pivotWrap.updateMatrixWorld(true);
		const box = new Box3().setFromObject(pivotWrap);
		const center = new Vector3();
		const size = new Vector3();
		box.getCenter(center);
		box.getSize(size);
		pivotWrap.position.sub(center);
		const out = new Group();
		out.rotation.order = "YXZ";
		out.layers.set(0);
		out.add(pivotWrap);
		const halfExtents = new Vector3(Math.max(.006, size.x * .5), Math.max(.006, size.y * .5), Math.max(.006, size.z * .5));
		if (layOnBroadSide) {
			const restRotZ = size.x <= size.z ? Math.PI * .5 : 0;
			const restRotX = size.x <= size.z ? 0 : Math.PI * .5;
			return {
				mesh: out,
				halfExtents,
				restY: Math.max(.006, Math.min(size.x, size.z) * .5),
				restRotX,
				restRotZ
			};
		}
		return {
			mesh: out,
			halfExtents,
			restY: Math.max(.005, Math.min(size.x, size.y) * .5),
			restRotX: 0,
			restRotZ: 0
		};
	};
	const cloneShellObject = () => buildClonedBoneProp(cfg.shellBoneName, false, cfg.shellStripBeforeZ, false, cfg.shellScale);
	const cloneMagObject = (extraScale = 1) => buildClonedBoneProp(droppedMagBoneName, true, null, true, extraScale);
	const getCameraRotationOffset = (target) => {
		target.set(smoothCamRx, smoothCamRy, smoothCamRz);
		return target;
	};
	const getHandGripWorldPositions = (rightOut, leftOut) => {
		if (!rightPalmAnchor || !leftPalmAnchor) return false;
		rightOut.copy(rightPalmAnchor.local).applyMatrix4(rightPalmAnchor.bone.matrixWorld);
		leftOut.copy(leftPalmAnchor.local).applyMatrix4(leftPalmAnchor.bone.matrixWorld);
		return true;
	};
	const getInspectHandMotion = (rightInRootOut, leftInRootOut, rightDeltaOut, leftDeltaOut) => {
		if (!hasRestPalmAnchors || !rightPalmAnchor || !leftPalmAnchor) return false;
		root.updateMatrixWorld(true);
		_inspectRootInv.copy(root.matrixWorld).invert();
		rightInRootOut.copy(rightPalmAnchor.local).applyMatrix4(rightPalmAnchor.bone.matrixWorld).applyMatrix4(_inspectRootInv);
		leftInRootOut.copy(leftPalmAnchor.local).applyMatrix4(leftPalmAnchor.bone.matrixWorld).applyMatrix4(_inspectRootInv);
		rightDeltaOut.subVectors(rightInRootOut, _restPalmR_root);
		leftDeltaOut.subVectors(leftInRootOut, _restPalmL_root);
		return true;
	};
	const getHandBridgeWorldPositions = (rightOut, leftOut) => {
		if (!rightBridgeAnchor || !leftBridgeAnchor) return false;
		rightOut.copy(rightBridgeAnchor.local).applyMatrix4(rightBridgeAnchor.bone.matrixWorld);
		leftOut.copy(leftBridgeAnchor.local).applyMatrix4(leftBridgeAnchor.bone.matrixWorld);
		return true;
	};
	const _tetherPt = new Vector3();
	const _tetherDelta = new Vector3();
	const _tetherTarget = new Vector3();
	const _tetherInvParent = new Matrix4();
	const _tetherLocalZero = new Vector3();
	const _tetherLocalShift = new Vector3();
	const _tetherPullRoot = new Vector3();
	const _tetherRootQuatInv = new Quaternion();
	const _tetherRootQuat = new Quaternion();
	const _smoothPullR = new Vector3();
	const _smoothPullL = new Vector3();
	const pullSingleHand = (anchor, shoulderWorld, smoothPull, softStartWorld, maxExtraWorld, alpha, isRight) => {
		if (!anchor || !anchor.bone.parent) return;
		_tetherPt.copy(anchor.local).applyMatrix4(anchor.bone.matrixWorld);
		_tetherDelta.subVectors(_tetherPt, shoulderWorld);
		const dist = _tetherDelta.length();
		if (dist > softStartWorld && dist > 1e-5) {
			const excess = dist - softStartWorld;
			const clamped = softStartWorld + (maxExtraWorld * excess) / (maxExtraWorld + excess);
			_tetherTarget.copy(_tetherDelta).multiplyScalar((clamped - dist) / dist);
			// Prevent tether from pulling hands laterally across the gun receiver (zero weapon penetration!)
			root.getWorldQuaternion(_tetherRootQuat);
			_tetherRootQuatInv.copy(_tetherRootQuat).invert();
			_tetherPullRoot.copy(_tetherTarget).applyQuaternion(_tetherRootQuatInv);
			if (isRight && _tetherPullRoot.x < 0) _tetherPullRoot.x *= 0.15;
			if (!isRight && _tetherPullRoot.x > 0) _tetherPullRoot.x *= 0.15;
			_tetherTarget.copy(_tetherPullRoot).applyQuaternion(_tetherRootQuat);
		} else {
			_tetherTarget.set(0, 0, 0);
		}
		smoothPull.lerp(_tetherTarget, alpha);
		if (smoothPull.lengthSq() > 1e-10) {
			_tetherInvParent.copy(anchor.bone.parent.matrixWorld).invert();
			_tetherLocalZero.set(0, 0, 0).applyMatrix4(_tetherInvParent);
			_tetherLocalShift.copy(smoothPull).applyMatrix4(_tetherInvParent).sub(_tetherLocalZero);
			anchor.bone.position.add(_tetherLocalShift);
			anchor.bone.updateMatrixWorld(true);
		}
	};
	const applyHandShoulderTether = (rightShoulderWorld, leftShoulderWorld, dt, softStartWorld, maxExtraWorld, skipLeft = false) => {
		const alpha = 1 - Math.exp(-16 * Math.max(0.001, Math.min(dt, 0.05)));
		// Never pull hands independently during reload or inspect clips so magazines/shells stay 100% locked
		// inside the authored hand grip with zero offset or clipping on both players and bots.
		const actName = activeClip?.name ?? "";
		const lockMagAndGrip = actName.includes("reload") || actName.includes("inspect");
		if (!lockMagAndGrip) {
			pullSingleHand(rightBridgeAnchor, rightShoulderWorld, _smoothPullR, softStartWorld, maxExtraWorld, alpha, true);
		} else {
			_smoothPullR.lerp(_tetherTarget.set(0, 0, 0), alpha);
		}
		if (!skipLeft && !lockMagAndGrip) {
			pullSingleHand(leftBridgeAnchor, leftShoulderWorld, _smoothPullL, softStartWorld, maxExtraWorld, alpha, false);
		} else {
			_smoothPullL.lerp(_tetherTarget.set(0, 0, 0), alpha);
		}
	};
	const _lbFist = new Vector3();
	const _lbThumb = new Vector3();
	const _lbStrip = new Vector3();
	const _lbCurPos = new Vector3();
	const _lbCurQuat = new Quaternion();
	const _lbDesiredQuat = new Quaternion();
	const _lbAnchorOff = new Vector3();
	const _lbCurAnchorOff = new Vector3();
	const _lbBlendAnchorOff = new Vector3();
	const _lbCurTopPos = new Vector3();
	const _lbBlendTopPos = new Vector3();
	const _lbSmoothTopPos = new Vector3();
	const _lbSmoothQuat = new Quaternion();
	const _lbParentQuat = new Quaternion();
	const _lbParentInv = new Matrix4();
	const _lbRollQuat = new Quaternion();
	const _lbRollAxis = new Vector3(0, -1, 0);
	const _lbWorldScale = new Vector3();
	const _lbArcOffset = new Vector3();
	let _lbHasSmooth = false;
	const blendLeftHandToLobbyPose = (shoulderWorld, handWorld, bodyWorldQuat, weight, arcOut = 0, dt = 1 / 60) => {
		if (weight <= 0.001 || !leftPalmAnchor || !leftTopAnchorLocal || !leftHandDef || !leftPalmAnchor.bone.parent) {
			_lbHasSmooth = false;
			return;
		}
		const bone = leftPalmAnchor.bone;
		const parent = bone.parent;
		const w = Math.max(0, Math.min(1, weight));

		// Build target orthonormal frame in world space: fist down from shoulder to lobby hand, thumb forward with lobby roll
		_lbFist.subVectors(handWorld, shoulderWorld);
		if (_lbFist.lengthSq() < 1e-8) return;
		_lbFist.normalize();
		_lbRollQuat.setFromAxisAngle(_lbRollAxis, -0.18);
		_lbThumb.set(0, 0, -1).applyQuaternion(_lbRollQuat).applyQuaternion(bodyWorldQuat);
		_lbStrip.crossVectors(_lbFist, _lbThumb);
		if (_lbStrip.lengthSq() < 1e-8) _lbStrip.set(1, 0, 0).applyQuaternion(bodyWorldQuat);
		_lbStrip.normalize();
		_lbThumb.crossVectors(_lbStrip, _lbFist).normalize();

		_lobbyTargetBasisMat.makeBasis(_lbFist, _lbThumb, _lbStrip);
		_lobbyRotMat.multiplyMatrices(_lobbyTargetBasisMat, _lobbyLocalBasisMat);
		_lbDesiredQuat.setFromRotationMatrix(_lobbyRotMat);

		// Immediately transfer parent's non-uniform scale (e.g. [1, 1.5, 1]) onto bone's own local axes
		// (and scale bone.position to keep the exact same world pivot) so the arm has ZERO shear,
		// ZERO mid-swing swelling, and exact right-hand dimensions across the entire blend.
		const psx = parent.scale.x;
		const psy = parent.scale.y;
		const psz = parent.scale.z;
		if (
			psx > 1e-4 &&
			psy > 1e-4 &&
			psz > 1e-4 &&
			(Math.abs(psx - 1) > 1e-4 || Math.abs(psy - 1) > 1e-4 || Math.abs(psz - 1) > 1e-4)
		) {
			parent.scale.set(1, 1, 1);
			bone.position.set(bone.position.x * psx, bone.position.y * psy, bone.position.z * psz);
			bone.scale.set(bone.scale.x * psx, bone.scale.y * psy, bone.scale.z * psz);
			parent.updateMatrixWorld(true);
		}

		bone.getWorldScale(_lbWorldScale);
		bone.getWorldPosition(_lbCurPos);
		bone.getWorldQuaternion(_lbCurQuat);

		// Shoulder-pivot interpolation: blend the top (shoulder) anchor cleanly toward shoulderWorld
		// and slerp orientation independently so the arm swings smoothly around the shoulder with zero drift.
		_lbAnchorOff.copy(leftTopAnchorLocal).multiply(_lbWorldScale);
		_lbCurAnchorOff.copy(_lbAnchorOff).applyQuaternion(_lbCurQuat);
		_lbCurTopPos.copy(_lbCurPos).add(_lbCurAnchorOff);

		_lbBlendTopPos.lerpVectors(_lbCurTopPos, shoulderWorld, w);
		if (arcOut > 1e-5 && w > 0.001 && w < 0.999) {
			const s = Math.sin(w * Math.PI);
			const arcW = s * s; // C1/C2 smooth bell: zero velocity & zero snap at both ends
			_lbArcOffset.set(-0.75 * arcOut * arcW, 0, -0.95 * arcOut * arcW).applyQuaternion(bodyWorldQuat);
			_lbBlendTopPos.add(_lbArcOffset);
		}
		_lbCurQuat.slerp(_lbDesiredQuat, w);

		// Smoothly absorb harsh keyframe jumps inside the raw clip during mid-swing without changing original keyframes
		const clampedDt = Math.max(0.001, Math.min(dt, 0.05));
		if (!_lbHasSmooth) {
			_lbSmoothTopPos.copy(_lbBlendTopPos);
			_lbSmoothQuat.copy(_lbCurQuat);
			_lbHasSmooth = true;
		} else {
			const midSwing = Math.max(0, Math.min(1, 4 * w * (1 - w)));
			const dampRate = 10 + 28 * (1 - midSwing);
			const alpha = 1 - Math.exp(-dampRate * clampedDt);
			_lbSmoothTopPos.lerp(_lbBlendTopPos, alpha);
			_lbSmoothQuat.slerp(_lbCurQuat, alpha);
		}

		_lbBlendAnchorOff.copy(_lbAnchorOff).applyQuaternion(_lbSmoothQuat);
		_lbCurPos.subVectors(_lbSmoothTopPos, _lbBlendAnchorOff);

		_lbParentInv.copy(parent.matrixWorld).invert();
		bone.position.copy(_lbCurPos).applyMatrix4(_lbParentInv);
		parent.getWorldQuaternion(_lbParentQuat);
		bone.quaternion.copy(_lbParentQuat).invert().multiply(_lbSmoothQuat);
		bone.updateMatrixWorld(true);
	};
	const _clrBodyPt = new Vector3();
	const _clrBodyPush = new Vector3();
	const _clrWorldOrigin = new Vector3();
	const _clrWorldPush = new Vector3();
	const _clrMidLocal = new Vector3();
	let _smoothBodyPushX = 0;
	let _smoothBodyPushZ = 0;
	const pushLeftArmOutOfBodyBox = (bodyMatrixWorld, bodyMatrixWorldInv, halfWidthPx = 1.75, dt = 1 / 60, pushWeight = 1) => {
		if (!leftPalmAnchor || !leftTopAnchorLocal || !leftPalmAnchor.bone.parent) return;
		const bone = leftPalmAnchor.bone;
		const parent = bone.parent;
		const xMin = -4.0 - halfWidthPx;
		const xMax = 4.0 + halfWidthPx;
		const yMin = -12.5;
		const yMax = 0.8;
		const zMin = -2.0 - halfWidthPx;
		const zMax = 2.0 + halfWidthPx;

		_clrMidLocal.copy(leftTopAnchorLocal).add(leftPalmAnchor.local).multiplyScalar(0.5);
		let targetPushX = 0;
		let targetPushZ = 0;
		if (pushWeight > 0.001) {
			for (let i = 0; i < 3; i++) {
				const sample = i === 0 ? leftTopAnchorLocal : i === 1 ? _clrMidLocal : leftPalmAnchor.local;
				_clrBodyPt.copy(sample).applyMatrix4(bone.matrixWorld).applyMatrix4(bodyMatrixWorldInv);
				if (
					_clrBodyPt.x > xMin &&
					_clrBodyPt.x < xMax &&
					_clrBodyPt.y > yMin &&
					_clrBodyPt.y < yMax &&
					_clrBodyPt.z > zMin &&
					_clrBodyPt.z < zMax
				) {
					const escLeft = _clrBodyPt.x - xMin;
					const escFront = _clrBodyPt.z - zMin;
					const yW = smoothstep01(yMin, yMin + 1.5, _clrBodyPt.y) * (1 - smoothstep01(yMax - 1.2, yMax, _clrBodyPt.y));
					// Continuous branch-free blend between pushing forward off the chest (-Z) and sideways (-X)
					const frontPref = smoothstep01(-1.0, 1.0, escLeft * 1.15 - escFront);
					const cx = escLeft * (1 - frontPref) * yW * pushWeight;
					const cz = escFront * frontPref * yW * pushWeight;
					if (cx > targetPushX) targetPushX = cx;
					if (cz > targetPushZ) targetPushZ = cz;
				}
			}
		}
		const alpha = 1 - Math.exp(-16 * Math.max(0.001, Math.min(dt, 0.05)));
		_smoothBodyPushX = targetPushX > _smoothBodyPushX
			? _smoothBodyPushX + (targetPushX - _smoothBodyPushX) * Math.min(1, alpha * 1.6)
			: _smoothBodyPushX + (targetPushX - _smoothBodyPushX) * alpha;
		_smoothBodyPushZ = targetPushZ > _smoothBodyPushZ
			? _smoothBodyPushZ + (targetPushZ - _smoothBodyPushZ) * Math.min(1, alpha * 1.6)
			: _smoothBodyPushZ + (targetPushZ - _smoothBodyPushZ) * alpha;
		if (_smoothBodyPushX <= 1e-3 && _smoothBodyPushZ <= 1e-3) {
			_smoothBodyPushX = 0;
			_smoothBodyPushZ = 0;
			return;
		}
		_clrWorldOrigin.set(0, 0, 0).applyMatrix4(bodyMatrixWorld);
		_clrBodyPush.set(-_smoothBodyPushX, 0, -_smoothBodyPushZ);
		_clrWorldPush.copy(_clrBodyPush).applyMatrix4(bodyMatrixWorld).sub(_clrWorldOrigin);
		_lbParentInv.copy(parent.matrixWorld).invert();
		_clrWorldOrigin.set(0, 0, 0).applyMatrix4(_lbParentInv);
		_clrWorldPush.applyMatrix4(_lbParentInv).sub(_clrWorldOrigin);
		bone.position.add(_clrWorldPush);
		bone.updateMatrixWorld(true);
	};
	const dispose = () => {
		unsubHandSkin?.();
		unsubHandSkin = null;
		geometries.forEach((g) => g.dispose());
		geometries.clear();
		material.dispose();
		attachmentMaterial.dispose();
		bulletMaterial.dispose();
		sightMaterial.dispose();
		handMaterial?.dispose();
	};
	return {
		weaponId,
		root,
		muzzleBone,
		clipNames: [...clips.keys()],
		playAction,
		stopAction,
		getActiveAction: () => activeClip?.name ?? null,
		getActiveActionTime: () => activeTime,
		getActiveActionDuration: () => activeClip?.duration ?? 0,
		setAds: (weight) => {
			adsWeight = Math.max(0, Math.min(1, weight));
		},
		update,
		getMuzzleWorldPosition,
		getShellWorldPosition,
		getShellWorldTransform,
		getMagWorldPosition,
		getMagPoseWorld,
		getDroppedMagWorldTransform,
		setAdditionalMagHidden,
		cloneShellObject,
		cloneMagObject,
		getHandGripWorldPositions,
		getInspectHandMotion,
		getHandBridgeWorldPositions,
		applyHandShoulderTether,
		blendLeftHandToLobbyPose,
		pushLeftArmOutOfBodyBox,
		hasActiveTether: () => _smoothPullR.lengthSq() > 1e-10 || _smoothPullL.lengthSq() > 1e-10,
		setHandsVisible: (visible: boolean) => {
			for (const m of handMeshes) m.visible = visible;
		},
		getCameraRotationOffset,
		dispose
	};
}


export type WeaponRig = Awaited<ReturnType<typeof loadWeaponRig>>;
export type Ak47Rig = WeaponRig;
