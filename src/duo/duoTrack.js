import * as THREE from 'three';
import { createSky } from '../environment/sky.js';
import { createGround } from '../environment/ground.js';
import { makeTextSprite } from '../environment/textSprite.js';
import {
    DUO_TRACK, DUO_CHECKPOINTS, apertureRect, openingCenter, RING_RADIUS,
} from './duoCourse.js';

// ══════════════════════════════════════════════════════════════════════════════
//  Арена для режима «Дуэль двух пилотов».
//
//  Здесь только геометрия и коллайдеры. Вся логика заезда — в duoEngine.js.
//  Коллайдеры — осевые коробки {cx, cy, cz, hw, hh, hd, rotY: 0}: именно такой
//  формат читает DronePhysics.resolveCollisions().
// ══════════════════════════════════════════════════════════════════════════════

const FLOOR_COLOR = 0x1d2b3b;
const WALL_COLOR = 0x153955;
const BAY_COLORS = [0x1a4b6b, 0x1b4167, 0x243c70, 0x18465f];
const NEON = 0x57e6ff;

function makeCheckerTexture() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 32;
    const g = c.getContext('2d');
    const cell = 32;
    for (let y = 0; y < 2; y++) {
        for (let x = 0; x < 8; x++) {
            g.fillStyle = (x + y) % 2 === 0 ? '#f7fbff' : '#101722';
            g.fillRect(x * cell, y * 16, cell, 16);
            g.fillStyle = (x + y) % 2 === 0 ? '#101722' : '#f7fbff';
            g.fillRect(x * cell, 16 + y * 16, cell, 16);
        }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.LinearFilter;
    return tex;
}

/** Прямоугольники твёрдой стены вокруг проёмов. */
function wallSolids(cp, halfWidth, wallHeight) {
    const xs = new Set([-halfWidth, halfWidth]);
    for (const o of cp.openings) {
        xs.add(Math.max(-halfWidth, Math.min(halfWidth, o.xMin)));
        xs.add(Math.max(-halfWidth, Math.min(halfWidth, o.xMax)));
    }
    const sortedX = [...xs].sort((a, b) => a - b);
    const solids = [];

    for (let i = 0; i < sortedX.length - 1; i++) {
        const xL = sortedX[i];
        const xR = sortedX[i + 1];
        if (xR - xL < 1e-5) continue;
        const midX = (xL + xR) / 2;
        const intervals = cp.openings
            .filter(o => midX > o.xMin && midX < o.xMax)
            .map(o => [Math.max(0, o.yMin), Math.min(wallHeight, o.yMax)])
            .sort((a, b) => a[0] - b[0]);
        let y = 0;
        for (const [aLow, aHigh] of intervals) {
            if (aLow > y + 1e-4) solids.push({ xMin: xL, xMax: xR, yMin: y, yMax: aLow });
            y = Math.max(y, aHigh);
        }
        if (y < wallHeight - 1e-4) solids.push({ xMin: xL, xMax: xR, yMin: y, yMax: wallHeight });
    }
    return solids;
}

export function buildDuoTrack(scene, colliders, { quality = 'medium' } = {}) {
    const { halfWidth, wallHeight, wallThickness, backZ, endZ, startZ, finishZ } = DUO_TRACK;
    const length = endZ - backZ;
    const centerZ = (endZ + backZ) / 2;

    const root = new THREE.Group();
    root.name = 'duoTrack';
    scene.add(root);

    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const materialCache = new Map();
    const lambert = (color, emissive = 0x000000, emissiveIntensity = 0) => {
        const key = `${color}|${emissive}|${emissiveIntensity}`;
        if (!materialCache.has(key)) {
            const m = new THREE.MeshLambertMaterial({ color, emissive, emissiveIntensity });
            materialCache.set(key, m);
        }
        return materialCache.get(key);
    };
    const basic = (color, opts = {}) => {
        const key = `basic|${color}|${JSON.stringify(opts)}`;
        if (!materialCache.has(key)) materialCache.set(key, new THREE.MeshBasicMaterial({ color, ...opts }));
        return materialCache.get(key);
    };
    // Таблички и номера на трассе должны скрываться за стенами: иначе
    // depthTest:false из makeTextSprite просвечивает подписи следующих ворот
    // сквозь стены и засоряет вид. Метки активных ворот P1/P2, наоборот,
    // остаются поверх геометрии — их создаёт duoEngine.js.
    const depthSign = sprite => {
        sprite.material.depthTest = true;
        sprite.material.depthWrite = false;
        sprite.material.needsUpdate = true;
        sprite.renderOrder = 6;
        return sprite;
    };

    /** Коробка по мировым границам. yMin/yMax — от земли. */
    const addBox = (xMin, xMax, yMin, yMax, zMin, zMax, material, { collide = true, parent = root } = {}) => {
        const w = xMax - xMin, h = yMax - yMin, d = zMax - zMin;
        if (w <= 0 || h <= 0 || d <= 0) return null;
        const mesh = new THREE.Mesh(unitBox, material);
        mesh.scale.set(w, h, d);
        mesh.position.set((xMin + xMax) / 2, (yMin + yMax) / 2, (zMin + zMax) / 2);
        parent.add(mesh);
        if (collide) {
            colliders.push({
                cx: mesh.position.x, cy: mesh.position.y, cz: mesh.position.z,
                hw: w / 2, hh: h / 2, hd: d / 2, rotY: 0,
            });
        }
        return mesh;
    };

    // ── Небо, земля и свет ───────────────────────────────────────────────────
    scene.add(createSky(scene, { weather: 'clear', map: 'duel', quality }));
    createGround(scene, { weather: 'clear', map: 'duel' });
    scene.add(new THREE.HemisphereLight(0xd4efff, 0x223244, 1.25));
    const sun = new THREE.DirectionalLight(0xfff3d8, 2.15);
    sun.position.set(34, 90, -48);
    scene.add(sun);
    scene.fog = new THREE.Fog(0xa8d8ec, 105, 540);
    scene.background = new THREE.Color(0xa8d8ec);

    // ── Пол: спортивное покрытие + разметка ──────────────────────────────────
    const floorMat = new THREE.MeshLambertMaterial({ color: FLOOR_COLOR });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(halfWidth * 2, length), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0.018, centerZ);
    root.add(floor);

    const laneMat = lambert(0x9db7c9, 0x203040, 0.15);
    for (let z = backZ + 2; z < endZ; z += 5) {
        addBox(-0.07, 0.07, 0.024, 0.036, z, z + 2.3, laneMat, { collide: false });
    }
    const edgeMat = basic(0x58e8ff);
    addBox(-8.55, -8.42, 0.024, 0.04, backZ, endZ, edgeMat, { collide: false });
    addBox(8.42, 8.55, 0.024, 0.04, backZ, endZ, edgeMat, { collide: false });

    // Разметка-«стрелки» на полу: короткие полосы по бокам от центра.
    const arrowMat = lambert(0xf4d35e, 0x7a651a, 0.35);
    for (let z = 8; z < finishZ - 8; z += 16) {
        addBox(-3.2, -2.9, 0.025, 0.038, z, z + 1.7, arrowMat, { collide: false });
        addBox(2.9, 3.2, 0.025, 0.038, z, z + 1.7, arrowMat, { collide: false });
    }

    // Стартовая и финишная «шахматка».
    const checkerTex = makeCheckerTexture();
    const checkerMat = new THREE.MeshBasicMaterial({ map: checkerTex });
    const checkerGeo = new THREE.PlaneGeometry(halfWidth * 2 - 0.5, 1.55);
    for (const z of [startZ, finishZ]) {
        const strip = new THREE.Mesh(checkerGeo, checkerMat);
        strip.rotation.x = -Math.PI / 2;
        strip.position.set(0, 0.05, z);
        root.add(strip);
    }

    // ── Боковые стены-ограничители, задняя и торцевая стены ─────────────────
    const wallMat = lambert(WALL_COLOR, 0x071522, 0.2);
    const fullX = halfWidth + wallThickness;
    addBox(-fullX, -halfWidth, 0, wallHeight, backZ - wallThickness, endZ + wallThickness, wallMat);
    addBox(halfWidth, fullX, 0, wallHeight, backZ - wallThickness, endZ + wallThickness, wallMat);
    addBox(-fullX, fullX, 0, wallHeight, backZ - wallThickness, backZ, wallMat);
    addBox(-fullX, fullX, 0, wallHeight, endZ, endZ + wallThickness, wallMat);

    // Цветные секции и неоновые линии на внутренних сторонах стен.
    const BAY_LEN = 26;
    let bay = 0;
    for (let z = backZ; z < endZ; z += BAY_LEN, bay++) {
        const zMax = Math.min(endZ, z + BAY_LEN);
        const bayMat = lambert(BAY_COLORS[bay % BAY_COLORS.length], 0x0a1b30, 0.35);
        addBox(-halfWidth, -halfWidth + 0.045, 0.2, wallHeight - 0.4, z + 0.12, zMax - 0.12, bayMat, { collide: false });
        addBox(halfWidth - 0.045, halfWidth, 0.2, wallHeight - 0.4, z + 0.12, zMax - 0.12, bayMat, { collide: false });
    }
    const neonMat = basic(NEON);
    const warmNeonMat = basic(0xffe27a);
    for (const x of [-halfWidth + 0.075, halfWidth - 0.075]) {
        const xL = x < 0 ? x - 0.045 : x - 0.045;
        addBox(xL, xL + 0.09, 8.1, 8.23, backZ + 0.1, endZ - 0.1, neonMat, { collide: false });
        addBox(xL, xL + 0.09, 16.1, 16.23, backZ + 0.1, endZ - 0.1, neonMat, { collide: false });
        addBox(xL, xL + 0.11, wallHeight - 0.32, wallHeight - 0.14, backZ, endZ, warmNeonMat, { collide: false });
    }
    for (let z = backZ + BAY_LEN; z < endZ; z += BAY_LEN) {
        addBox(-halfWidth + 0.03, -halfWidth + 0.11, 0, wallHeight, z - 0.08, z + 0.08, neonMat, { collide: false });
        addBox(halfWidth - 0.11, halfWidth - 0.03, 0, wallHeight, z - 0.08, z + 0.08, neonMat, { collide: false });
    }

    // ── Кольца и стены с проёмами ────────────────────────────────────────────
    const trimMat = lambert(0xf7fbff, 0xdceeff, 0.75);
    const darkTrimMat = lambert(0x102234, 0x06101c, 0.4);
    const ringGeoCache = new Map();
    const ringObjects = [];

    for (const cp of DUO_CHECKPOINTS) {
        if (cp.kind === 'ring') {
            const group = new THREE.Group();
            group.position.set(cp.x, cp.y, cp.z);
            root.add(group);
            if (!ringGeoCache.has(cp.radius)) {
                ringGeoCache.set(cp.radius, new THREE.TorusGeometry(cp.radius, 0.17, 12, 48));
            }
            const ringMat = new THREE.MeshLambertMaterial({
                color: cp.color, emissive: cp.color, emissiveIntensity: 1.15,
            });
            const ring = new THREE.Mesh(ringGeoCache.get(cp.radius), ringMat);
            group.add(ring);

            // Внешний полупрозрачный ореол, чтобы кольцо читалось издалека.
            const haloMat = new THREE.MeshBasicMaterial({
                color: cp.color, transparent: true, opacity: 0.22, depthWrite: false,
            });
            const halo = new THREE.Mesh(
                new THREE.TorusGeometry(cp.radius + 0.18, 0.06, 8, 48),
                haloMat,
            );
            group.add(halo);

            const num = depthSign(makeTextSprite(String(cp.id).padStart(2, '0'), '#ffffff', 'rgba(6,20,38,0.9)', 0.86));
            num.position.set(0, cp.radius + 0.95, 0);
            group.add(num);

            // Маленькие светящиеся метки по бокам кольца подсказывают плоскость прохода.
            for (const sx of [-1, 1]) {
                const tick = new THREE.Mesh(
                    new THREE.BoxGeometry(0.12, 0.8, 0.12),
                    new THREE.MeshBasicMaterial({ color: cp.color }),
                );
                tick.position.set(sx * (cp.radius + 0.42), 0, 0);
                group.add(tick);
            }
            ringObjects.push({ group, ring, ringMat, halo, baseScale: 1 });
            continue;
        }

        if (cp.kind === 'finish') {
            const label = depthSign(makeTextSprite('ФИНИШ', '#ffffff', 'rgba(215,38,96,0.95)', 1.95));
            label.position.set(0, 11.2, finishZ - 1.2);
            root.add(label);
            const postMat = new THREE.MeshLambertMaterial({
                color: 0xffe27a, emissive: 0xffc83d, emissiveIntensity: 1.3,
            });
            for (const sx of [-1, 1]) {
                const post = new THREE.Mesh(new THREE.BoxGeometry(0.34, 10.2, 0.34), postMat);
                post.position.set(sx * (halfWidth - 0.65), 5.1, finishZ);
                root.add(post);
                const cap = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), postMat);
                cap.position.set(sx * (halfWidth - 0.65), 10.4, finishZ);
                root.add(cap);
            }
            continue;
        }

        // Стена с проёмами (window / gates).
        const zMin = cp.z - 0.75;
        const zMax = cp.z + 0.75;
        const wallFaceMat = new THREE.MeshLambertMaterial({
            color: cp.color, emissive: cp.color, emissiveIntensity: 0.13,
        });
        const solids = wallSolids(cp, halfWidth, wallHeight);
        for (const s of solids) {
            addBox(s.xMin, s.xMax, s.yMin, s.yMax, zMin, zMax, wallFaceMat);
        }

        // Рамки проёмов: с обеих сторон стены, снаружи контура окна.
        const frameT = 0.26;
        for (const o of cp.openings) {
            const rectO = apertureRect(o);
            for (const faceZ of [zMin - 0.07, zMax]) {
                const zf = faceZ;
                const zb = faceZ + 0.07;
                addBox(rectO.xMin - frameT, rectO.xMax + frameT, rectO.yMax, rectO.yMax + frameT,
                    zf, zb, trimMat, { collide: false });
                if (rectO.yMin > 0.35) {
                    addBox(rectO.xMin - frameT, rectO.xMax + frameT, Math.max(0, rectO.yMin - frameT), rectO.yMin,
                        zf, zb, trimMat, { collide: false });
                }
                addBox(rectO.xMin - frameT, rectO.xMin, rectO.yMin, rectO.yMax,
                    zf, zb, trimMat, { collide: false });
                addBox(rectO.xMax, rectO.xMax + frameT, rectO.yMin, rectO.yMax,
                    zf, zb, trimMat, { collide: false });
            }
        }

        // Тёмные «щеки» по бокам стены для объёма.
        for (const sx of [-1, 1]) {
            addBox(sx < 0 ? -halfWidth : halfWidth - 0.28, sx < 0 ? -halfWidth + 0.28 : halfWidth,
                0, wallHeight, zMin - 0.18, zMax + 0.18, darkTrimMat, { collide: false });
        }

        // Табличка над проёмом / перед стеной.
        let signX = 0;
        if (cp.openings.length === 1) signX = openingCenter(cp.openings[0]).x;
        const first = cp.openings[0];
        const firstC = openingCenter(first);
        const fullHeightGap = cp.openings.length === 1 && firstC.h > 12;
        const signY = fullHeightGap ? 9.7 : Math.max(7.8, first.yMax + 1.9);
        const sign = depthSign(makeTextSprite(cp.label, cp.colorCss, 'rgba(4,12,24,0.92)', 1.04));
        sign.position.set(signX, signY, zMin - 0.95);
        root.add(sign);
    }

    // Пара контрольных вех на стенах: помогают чувствовать длину трассы.
    for (const dist of [100, 200, 300]) {
        const spr = depthSign(makeTextSprite(`${dist} м`, '#e8fbff', 'rgba(8,25,42,0.84)', 0.84));
        spr.position.set(-halfWidth + 0.45, 12.6, dist);
        root.add(spr);
        const sprR = depthSign(makeTextSprite(`${dist} м`, '#e8fbff', 'rgba(8,25,42,0.84)', 0.84));
        sprR.position.set(halfWidth - 0.45, 12.6, dist);
        root.add(sprR);
    }

    return {
        root,
        ringObjects,
        bounds: { halfWidth, wallHeight, backZ, endZ, startZ, finishZ },
    };
}

export { RING_RADIUS };
