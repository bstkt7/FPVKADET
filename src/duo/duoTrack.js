import * as THREE from 'three';
import { createSky } from '../environment/sky.js';
import { createGround } from '../environment/ground.js';
import { makeTextSprite } from '../environment/textSprite.js';
import { getDuoCourse, openingCenter } from './duoCourse.js';
import { legWallRanges, wallSolidRects, legBoxCollider } from './duoGeometry.js';

// ══════════════════════════════════════════════════════════════════════════════
//  Арена для режима «Дуэль двух пилотов».
//
//  Строится по скомпилированной трассе (duoCourse.js): прямые участки и
//  повороты на 90°. Всё позиционируется в локальных координатах участка
//  (u — вправо, v — вперёд, y — вверх) и поворачивается вместе с ним.
//  Коллайдеры — OBB-коробки {cx, cy, cz, hw, hh, hd, rotY}.
// ══════════════════════════════════════════════════════════════════════════════

const FLOOR_COLOR = 0x1d2b3b;
const WALL_COLOR = 0x153955;
const BAY_COLORS = [0x1a4b6b, 0x1b4167, 0x243c70, 0x18465f];
const NEON = 0x57e6ff;
const BAY_LEN = 26;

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

export function buildDuoTrack(scene, colliders, { quality = 'medium', course } = {}) {
    const track = course || getDuoCourse('straight');
    const H = track.halfWidth;
    const WH = track.wallHeight;
    const T = track.wallThickness;
    const { legs, checkpoints } = track;
    const firstLeg = legs[0];
    const lastLeg = legs[legs.length - 1];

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
    // Подписи трассы скрываются за стенами, в отличие от меток активных ворот
    // P1/P2, которые создаёт duoEngine.js с depthTest:false.
    const depthSign = sprite => {
        sprite.material.depthTest = true;
        sprite.material.depthWrite = false;
        sprite.material.needsUpdate = true;
        sprite.renderOrder = 6;
        return sprite;
    };

    /** Коробка в локальных координатах участка (u — вправо, v — вперёд). */
    const addLegBox = (leg, uMin, uMax, yMin, yMax, vMin, vMax, material, { collide = true, parent = root } = {}) => {
        const w = uMax - uMin, h = yMax - yMin, d = vMax - vMin;
        if (w <= 0 || h <= 0 || d <= 0) return null;
        const mesh = new THREE.Mesh(unitBox, material);
        const p = leg.localToWorld((uMin + uMax) / 2, (vMin + vMax) / 2, (yMin + yMax) / 2);
        mesh.position.set(p.x, p.y, p.z);
        mesh.scale.set(w, h, d);
        mesh.rotation.y = leg.yaw;
        parent.add(mesh);
        if (collide) colliders.push(legBoxCollider(leg, uMin, uMax, yMin, yMax, vMin, vMax));
        return mesh;
    };

    /** Горизонтальная плоскость на полу, ориентированная по участку. */
    const addFloorPlane = (leg, width, length, uCenter, vCenter, yTop, material) => {
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, length), material);
        // Порядок YXZ: сначала наклоняем плоскость в горизонталь (X), затем
        // поворачиваем её по курсу участка (Y). При стандартном XYZ на
        // повороте трассы пол оказывался вертикальным.
        mesh.rotation.order = 'YXZ';
        mesh.rotation.x = -Math.PI / 2;
        mesh.rotation.y = leg.yaw;
        const p = leg.localToWorld(uCenter, vCenter, yTop);
        mesh.position.set(p.x, p.y, p.z);
        root.add(mesh);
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

    // ── Пол, разметка и шахматные линии старт/финиш ──────────────────────────
    const floorMat = new THREE.MeshLambertMaterial({ color: FLOOR_COLOR });
    const laneMat = lambert(0x9db7c9, 0x203040, 0.15);
    const edgeMat = basic(0x58e8ff);
    const arrowMat = lambert(0xf4d35e, 0x7a651a, 0.35);
    legs.forEach((leg, index) => {
        const yTop = 0.015 + index * 0.002;
        addFloorPlane(leg, H * 2, leg.length, 0, leg.length / 2, yTop, floorMat);
        const markY = yTop + 0.004;
        for (let v = 3; v < leg.length - 2; v += 5) {
            addLegBox(leg, -0.07, 0.07, markY, markY + 0.012, v, Math.min(v + 2.3, leg.length - 0.8), laneMat, { collide: false });
        }
        addLegBox(leg, -H + 0.42, -H + 0.55, markY, markY + 0.016, 0.2, leg.length - 0.2, edgeMat, { collide: false });
        addLegBox(leg, H - 0.55, H - 0.42, markY, markY + 0.016, 0.2, leg.length - 0.2, edgeMat, { collide: false });
        for (let v = 8; v < leg.length - 8; v += 16) {
            addLegBox(leg, -3.2, -2.9, markY, markY + 0.013, v, v + 1.7, arrowMat, { collide: false });
            addLegBox(leg, 2.9, 3.2, markY, markY + 0.013, v, v + 1.7, arrowMat, { collide: false });
        }
    });

    const checkerTex = makeCheckerTexture();
    const checkerMat = new THREE.MeshBasicMaterial({ map: checkerTex });
    addFloorPlane(firstLeg, H * 2 - 0.5, 1.55, 0, track.startLineV, 0.05, checkerMat);
    addFloorPlane(legs[track.finishCp.legIndex], H * 2 - 0.5, 1.55, 0, track.finishCp.v, 0.05, checkerMat);

    // ── Боковые стены и торцы ────────────────────────────────────────────────
    const wallMat = lambert(WALL_COLOR, 0x071522, 0.2);
    legs.forEach((leg, index) => {
        const ranges = legWallRanges(track, index);
        if (ranges.left.end > ranges.left.start) {
            addLegBox(leg, -H - T, -H, 0, WH, ranges.left.start, ranges.left.end, wallMat);
        }
        if (ranges.right.end > ranges.right.start) {
            addLegBox(leg, H, H + T, 0, WH, ranges.right.start, ranges.right.end, wallMat);
        }
    });
    addLegBox(firstLeg, -H - T, H + T, 0, WH, -T, 0, wallMat);
    addLegBox(lastLeg, -H - T, H + T, 0, WH, lastLeg.length, lastLeg.length + T, wallMat);

    // ── Цветные секции и неоновые линии на внутренних сторонах стен ──────────
    const neonMat = basic(NEON);
    const warmNeonMat = basic(0xffe27a);
    let bay = 0;
    legs.forEach((leg, index) => {
        const ranges = legWallRanges(track, index);
        for (const side of ['left', 'right']) {
            const range = ranges[side];
            if (range.end <= range.start) continue;
            const bayStart = Math.floor(range.start / BAY_LEN) * BAY_LEN;
            for (let v = bayStart; v < range.end; v += BAY_LEN) {
                const va = Math.max(v + 0.12, range.start + 0.06);
                const vb = Math.min(v + BAY_LEN - 0.12, range.end - 0.06);
                if (vb - va < 0.3) continue;
                const bayMat = lambert(BAY_COLORS[bay++ % BAY_COLORS.length], 0x0a1b30, 0.35);
                if (side === 'left') addLegBox(leg, -H, -H + 0.045, 0.2, WH - 0.4, va, vb, bayMat, { collide: false });
                else addLegBox(leg, H - 0.045, H, 0.2, WH - 0.4, va, vb, bayMat, { collide: false });
            }
            const uMin = side === 'left' ? -H + 0.03 : H - 0.12;
            const uMax = side === 'left' ? -H + 0.12 : H - 0.03;
            addLegBox(leg, uMin, uMax, 8.1, 8.23, range.start + 0.08, range.end - 0.08, neonMat, { collide: false });
            addLegBox(leg, uMin, uMax, 16.1, 16.23, range.start + 0.08, range.end - 0.08, neonMat, { collide: false });
            addLegBox(leg, side === 'left' ? -H + 0.03 : H - 0.14, side === 'left' ? -H + 0.14 : H - 0.03,
                WH - 0.32, WH - 0.14, range.start + 0.08, range.end - 0.08, warmNeonMat, { collide: false });
        }
        for (let v = BAY_LEN; v < leg.length - 2; v += BAY_LEN) {
            addLegBox(leg, -H + 0.03, -H + 0.11, 0, WH, v - 0.08, v + 0.08, neonMat, { collide: false });
            addLegBox(leg, H - 0.11, H - 0.03, 0, WH, v - 0.08, v + 0.08, neonMat, { collide: false });
        }
    });

    // ── Таблички с метражом на стенах ─────────────────────────────────────────
    for (let dist = 100; dist < track.lengthM - 20; dist += 100) {
        for (const side of [-1, 1]) {
            const sign = depthSign(makeTextSprite(`${dist} м`, '#e8fbff', 'rgba(8,25,42,0.84)', 0.84));
            const p = track.pointAtS(track.startV + dist, side * (H - 0.45), 12.6);
            sign.position.set(p.x, p.y, p.z);
            root.add(sign);
        }
    }

    // ── Кольца, стены с окнами/воротами, финиш ────────────────────────────────
    const trimMat = lambert(0xf7fbff, 0xdceeff, 0.75);
    const darkTrimMat = lambert(0x102234, 0x06101c, 0.4);
    const ringGeoCache = new Map();
    const ringObjects = [];

    for (const cp of checkpoints) {
        const leg = legs[cp.legIndex];
        if (cp.kind === 'ring') {
            const group = new THREE.Group();
            group.position.set(cp.center.x, cp.center.y, cp.center.z);
            group.rotation.y = leg.yaw;
            root.add(group);
            if (!ringGeoCache.has(cp.radius)) {
                ringGeoCache.set(cp.radius, new THREE.TorusGeometry(cp.radius, 0.17, 12, 48));
            }
            const ringMat = new THREE.MeshLambertMaterial({
                color: cp.color, emissive: cp.color, emissiveIntensity: 1.15,
            });
            group.add(new THREE.Mesh(ringGeoCache.get(cp.radius), ringMat));

            const haloMat = new THREE.MeshBasicMaterial({
                color: cp.color, transparent: true, opacity: 0.22, depthWrite: false,
            });
            const halo = new THREE.Mesh(new THREE.TorusGeometry(cp.radius + 0.18, 0.06, 8, 48), haloMat);
            group.add(halo);

            const num = depthSign(makeTextSprite(String(cp.id).padStart(2, '0'), '#ffffff', 'rgba(6,20,38,0.9)', 0.86));
            num.position.set(0, cp.radius + 0.95, 0);
            group.add(num);

            for (const su of [-1, 1]) {
                const tick = new THREE.Mesh(
                    new THREE.BoxGeometry(0.12, 0.8, 0.12),
                    new THREE.MeshBasicMaterial({ color: cp.color }),
                );
                tick.position.set(su * (cp.radius + 0.42), 0, 0);
                group.add(tick);
            }
            ringObjects.push({ group, ringMat, halo });
            continue;
        }

        if (cp.kind === 'finish') {
            const label = depthSign(makeTextSprite('ФИНИШ', '#ffffff', 'rgba(215,38,96,0.95)', 1.95));
            const lp = leg.localToWorld(0, cp.v, 11.2);
            label.position.set(lp.x, lp.y, lp.z);
            root.add(label);
            const postMat = new THREE.MeshLambertMaterial({
                color: 0xffe27a, emissive: 0xffc83d, emissiveIntensity: 1.3,
            });
            for (const side of [-1, 1]) {
                const uCenter = side * (H - 0.65);
                addLegBox(leg, uCenter - 0.17, uCenter + 0.17, 0, 10.2, cp.v - 0.17, cp.v + 0.17, postMat, { collide: false });
                const cap = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), postMat);
                const cpPos = leg.localToWorld(uCenter, cp.v, 10.4);
                cap.position.set(cpPos.x, cpPos.y, cpPos.z);
                root.add(cap);
            }
            continue;
        }

        // Стена с проёмами (window / gates) в локальных координатах участка.
        const vMin = cp.v - 0.75;
        const vMax = cp.v + 0.75;
        const wallFaceMat = new THREE.MeshLambertMaterial({
            color: cp.color, emissive: cp.color, emissiveIntensity: 0.13,
        });
        const solids = wallSolidRects(cp.openings, H, WH);
        for (const s of solids) {
            addLegBox(leg, s.uMin, s.uMax, s.yMin, s.yMax, vMin, vMax, wallFaceMat);
        }

        const frameT = 0.26;
        for (const o of cp.openings) {
            for (const faceV of [vMin - 0.07, vMax]) {
                const va = faceV, vb = faceV + 0.07;
                addLegBox(leg, o.uMin - frameT, o.uMax + frameT, o.yMax, o.yMax + frameT, va, vb, trimMat, { collide: false });
                if (o.yMin > 0.35) {
                    addLegBox(leg, o.uMin - frameT, o.uMax + frameT, Math.max(0, o.yMin - frameT), o.yMin, va, vb, trimMat, { collide: false });
                }
                addLegBox(leg, o.uMin - frameT, o.uMin, o.yMin, o.yMax, va, vb, trimMat, { collide: false });
                addLegBox(leg, o.uMax, o.uMax + frameT, o.yMin, o.yMax, va, vb, trimMat, { collide: false });
            }
        }

        // Тёмные торцевые «щеки» стены для объёма.
        addLegBox(leg, -H, -H + 0.28, 0, WH, vMin - 0.18, vMax + 0.18, darkTrimMat, { collide: false });
        addLegBox(leg, H - 0.28, H, 0, WH, vMin - 0.18, vMax + 0.18, darkTrimMat, { collide: false });

        const firstC = openingCenter(cp.openings[0]);
        const fullGap = cp.openings.length === 1 && firstC.h > 12;
        const signY = fullGap ? 9.7 : Math.max(7.8, cp.openings[0].yMax + 1.9);
        const signU = cp.openings.length === 1 ? firstC.u : 0;
        const sign = depthSign(makeTextSprite(cp.label, cp.colorCss, 'rgba(4,12,24,0.92)', 1.04));
        const sp = leg.localToWorld(signU, cp.v - 0.95, signY);
        sign.position.set(sp.x, sp.y, sp.z);
        root.add(sign);
    }

    return { root, ringObjects };
}
