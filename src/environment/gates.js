import * as THREE from 'three';
import { createUHangar } from './hangar.js';
import { SPAWN_POS } from '../config/constants.js';
import { makeTextSprite, mulberry32 } from './textSprite.js';

// ══════════════════════════════════════════════════════════════════════════════
//  КОЛЬЦА И ТРАССЫ
// ══════════════════════════════════════════════════════════════════════════════
//
//  Кольца выглядят так же, как в детской «Академии»: светящийся тор с номером
//  над ним, который пульсирует, а при пролёте «хлопает» и вспыхивает зелёным.
//  Всё это делает RaceManager (см. raceManager.update) — здесь только геометрия.
//
//  ВАЖНО (контракт для RaceManager и HUD):
//    gateObjects[i] = { group, position, innerR, frameMat, baseColor }
//    group.userData.ptLight отсутствует (точечные источники убраны: их было 12
//    штук и они сильно били по производительности).
//
//  Ориентация колец теперь ВЫЧИСЛЯЕТСЯ по направлению трассы, а не задаётся
//  руками: ringYaw = atan2(dx, dz), где (dx, dz) — направление полёта через
//  кольцо. Поэтому «лицом» кольцо всегда смотрит вдоль трассы.
//
//  Коллайдеры: {cx, cy, cz, hw, hh, hd, rotY} — ПОЛУразмеры (так их читает
//  physics.resolveCollisions; BombManager rotY игнорирует, поэтому все
//  препятствия здесь осевые, rotY = 0).
// ══════════════════════════════════════════════════════════════════════════════

export const RING_RADIUS = 2.4;      // радиус кольца (до центра трубки)
const RING_TUBE = 0.17;              // толщина трубки
const RING_INNER = RING_RADIUS - RING_TUBE;

let _ringGeo = null;
function ringGeometry() {
    if (!_ringGeo) _ringGeo = new THREE.TorusGeometry(RING_RADIUS, RING_TUBE, 10, 36);
    return _ringGeo;
}

/**
 * Сбросить общие (кэшированные) ресурсы. Обязательно вызывать после того, как
 * сцена освобождена (engine.dispose обходит сцену и удаляет геометрии/материалы):
 * иначе при следующем запуске кольца и деревья переиспользуют уже удалённые
 * объекты GPU и не отрисуются.
 */
export function resetEnvironmentCaches() {
    _ringGeo = null;
    for (const k of Object.keys(_cache)) _cache[k] = null;
}

// ── Кольцо ────────────────────────────────────────────────────────────────────
/**
 * @param {number} yaw   направление полёта (радианы) — кольцо смотрит вдоль него
 * @param {number} index номер кольца (для таблички)
 */
export function createGate(scene, gateObjects, x, y, z, color, yaw = 0, index = -1) {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.y = yaw;
    scene.add(group);

    const frameMat = new THREE.MeshLambertMaterial({
        color,
        emissive: color,
        emissiveIntensity: 1.0,
    });
    const frame = new THREE.Mesh(ringGeometry(), frameMat);
    frame.castShadow = true;
    group.add(frame);

    // Номер кольца над ним — как в «Академии»
    if (index >= 0) {
        const num = makeTextSprite(String(index + 1), '#eaffff', 'rgba(8,32,44,0.8)', 0.9);
        num.position.set(0, RING_RADIUS + 1.1, 0);
        group.add(num);
    }

    gateObjects.push({
        group,
        position: new THREE.Vector3(x, y, z),
        innerR: RING_INNER,
        frameMat,
        baseColor: color,
        pop: 0,
        flash: 0,
        inside: false,   // «залипание» зоны пролёта: без него одно кольцо давало лап-спам
    });
    return group;
}

/** Направление полёта через каждое кольцо (по соседним кольцам замкнутой петли) */
function computeYaws(gatesData) {
    const n = gatesData.length;
    if (n < 2) return gatesData.map(() => 0);
    return gatesData.map((g, i) => {
        const prev = gatesData[(i - 1 + n) % n];
        const next = gatesData[(i + 1) % n];
        const dx = next.x - prev.x;
        const dz = next.z - prev.z;
        if (Math.abs(dx) < 1e-4 && Math.abs(dz) < 1e-4) return 0;
        return Math.atan2(dx, dz);
    });
}

// ── Общие геометрии/материалы для декораций (создаются один раз) ──────────────
const _cache = {
    pineTrunkGeo: null, pineLeafGeo: null,
    pineTrunkMat: null, pineLeafMat: null,
    boxGeo: null,
    buildingMats: null,
};

function pineParts() {
    if (!_cache.pineTrunkGeo) {
        _cache.pineTrunkGeo = new THREE.CylinderGeometry(0.55, 0.8, 4, 6);
        _cache.pineLeafGeo = new THREE.ConeGeometry(2.7, 4.6, 7);
        _cache.pineTrunkMat = new THREE.MeshLambertMaterial({ color: 0x4a2e1d });
        _cache.pineLeafMat = new THREE.MeshLambertMaterial({ color: 0x1d4a24 });
    }
    return _cache;
}

function buildingMats() {
    if (!_cache.buildingMats) {
        const tex = makeWindowTexture();
        _cache.buildingMats = new THREE.MeshLambertMaterial({
            map: tex,
            emissiveMap: tex,
            emissive: 0xffffff,
            emissiveIntensity: 0.55,
            color: 0x9fb4c8,
        });
    }
    return _cache.buildingMats;
}

/** Текстура «окна» для ночного города (генерируется один раз) */
function makeWindowTexture() {
    const W = 64, H = 128;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = '#0d141c';
    g.fillRect(0, 0, W, H);
    const rng = mulberry32(1337);
    for (let y = 4; y < H - 4; y += 8) {
        for (let x = 4; x < W - 4; x += 8) {
            const r = rng();
            g.fillStyle = r > 0.86 ? '#ffe6a0' : r > 0.55 ? '#7fd0ff' : r > 0.4 ? '#2a3a4a' : '#16202b';
            g.fillRect(x, y, 4, 4);
        }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2.5, 5);
    return tex;
}

// ── Отдельные декорации (используют общие ресурсы) ────────────────────────────
export function createBox(scene, colliders, x, y, z, w, h, d) {
    if (!_cache.boxGeo) _cache.boxGeo = new THREE.BoxGeometry(1, 1, 1);
    if (!_cache.boxMat) _cache.boxMat = new THREE.MeshLambertMaterial({ color: 0x7a5230 });
    const mesh = new THREE.Mesh(_cache.boxGeo, _cache.boxMat);
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y + h / 2, z);
    scene.add(mesh);
    colliders.push({ cx: x, cy: y + h / 2, cz: z, hw: w / 2, hh: h / 2, hd: d / 2, rotY: 0 });
}

export function createBuilding(scene, colliders, x, z, h, w = 18, d = 18) {
    if (!_cache.boxGeo) _cache.boxGeo = new THREE.BoxGeometry(1, 1, 1);
    const mesh = new THREE.Mesh(_cache.boxGeo, buildingMats());
    mesh.scale.set(w, h, d);
    mesh.position.set(x, h / 2, z);
    scene.add(mesh);
    colliders.push({ cx: x, cy: h / 2, cz: z, hw: w / 2, hh: h / 2, hd: d / 2, rotY: 0 });
}

export function createPine(scene, colliders, x, z, scale = 1) {
    const P = pineParts();
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    group.scale.setScalar(scale);
    const trunk = new THREE.Mesh(P.pineTrunkGeo, P.pineTrunkMat);
    trunk.position.y = 2;
    group.add(trunk);
    for (let i = 0; i < 3; i++) {
        const leaves = new THREE.Mesh(P.pineLeafGeo, P.pineLeafMat);
        leaves.position.y = 4.6 + i * 2.4;
        const ls = 1 - i * 0.22;
        leaves.scale.set(ls, 1, ls);     // как в buildForest: конусы ниже, но не «плюснуты»
        group.add(leaves);
    }
    scene.add(group);
    // Коллайдер по фактическому габариту дерева (верх — по верхушке, 11.7*scale)
    colliders.push({ cx: x, cy: 5.2 * scale, cz: z, hw: 1.5, hh: 6.5 * scale, hd: 1.5, rotY: 0 });
    return group;
}

// ── Лес (инстансинг: 2 draw call вместо ~120 мешей) ───────────────────────────
function buildForest(scene, colliders, gatesData, count) {
    const P = pineParts();
    const rng = mulberry32(20240607);
    const trunks = new THREE.InstancedMesh(P.pineTrunkGeo, P.pineTrunkMat, count);
    const leaves = new THREE.InstancedMesh(P.pineLeafGeo, P.pineLeafMat, count * 3);
    trunks.frustumCulled = false;
    leaves.frustumCulled = false;

    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();
    let li = 0, placed = 0, attempts = 0;

    const clearOfTrack = (x, z) => {
        if (Math.hypot(x - SPAWN_POS.x, z - SPAWN_POS.z) < 24) return false;
        for (const g of gatesData) {
            if (Math.hypot(x - g.x, z - g.z) < 20) return false;
        }
        return true;
    };

    while (placed < count && attempts < count * 30) {
        attempts++;
        const x = (rng() - 0.5) * 320;
        const z = (rng() - 0.5) * 320;
        if (!clearOfTrack(x, z)) continue;

        const s = 0.85 + rng() * 0.6;
        pos.set(x, 2 * s, z); scl.set(s, s, s); q.identity();
        m.compose(pos, q, scl);
        trunks.setMatrixAt(placed, m);

        for (let k = 0; k < 3; k++) {
            const ls = s * (1 - k * 0.22);
            pos.set(x, (4.6 + k * 2.4) * s, z);
            scl.set(ls, s, ls);
            m.compose(pos, q, scl);
            leaves.setMatrixAt(li++, m);
        }
        colliders.push({ cx: x, cy: 5.2 * s, cz: z, hw: 1.5, hh: 6.5 * s, hd: 1.5, rotY: 0 });
        placed++;
    }

    trunks.count = placed;
    leaves.count = li;
    trunks.instanceMatrix.needsUpdate = true;
    leaves.instanceMatrix.needsUpdate = true;
    scene.add(trunks, leaves);
}

// ── Ночной город: сетка кварталов + улицы (инстансинг) ───────────────────────
function buildCity(scene, colliders, gatesData, count) {
    if (!_cache.boxGeo) _cache.boxGeo = new THREE.BoxGeometry(1, 1, 1);
    const mat = buildingMats();
    const rng = mulberry32(90210);

    // Кварталы стоят в центрах ячеек, а улицы идут по линиям сетки (шаг 30 м)
    const STEP = 30;
    const cells = [];
    for (let ix = -5; ix <= 4; ix++) {
        for (let iz = -5; iz <= 4; iz++) {
            cells.push({ x: ix * STEP + STEP / 2, z: iz * STEP + STEP / 2 });
        }
    }
    // Перемешиваем детерминированно
    for (let i = cells.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [cells[i], cells[j]] = [cells[j], cells[i]];
    }

    const clearOfTrack = (x, z) => {
        if (Math.hypot(x - SPAWN_POS.x, z - SPAWN_POS.z) < 26) return false;
        for (const g of gatesData) {
            if (Math.hypot(x - g.x, z - g.z) < 26) return false;
        }
        return true;
    };

    const mesh = new THREE.InstancedMesh(_cache.boxGeo, mat, count);
    mesh.frustumCulled = false;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();
    const col = new THREE.Color();

    let placed = 0;
    for (const cell of cells) {
        if (placed >= count) break;
        const x = cell.x + (rng() - 0.5) * 5;
        const z = cell.z + (rng() - 0.5) * 5;
        if (!clearOfTrack(x, z)) continue;

        const w = 14 + rng() * 5;     // габарит подобран так, чтобы улицы (шаг 30 м)
        const d = 14 + rng() * 5;     // оставались проходимыми для дрона
        const h = 24 + rng() * 66;
        pos.set(x, h / 2, z);
        scl.set(w, h, d);
        q.identity();
        m.compose(pos, q, scl);
        mesh.setMatrixAt(placed, m);

        col.setHSL(0.55 + rng() * 0.1, 0.25, 0.5 + rng() * 0.25);
        mesh.setColorAt(placed, col);

        colliders.push({ cx: x, cy: h / 2, cz: z, hw: w / 2, hh: h / 2, hd: d / 2, rotY: 0 });
        placed++;
    }
    mesh.count = placed;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    scene.add(mesh);
}

// ── Стартовая площадка (как в «Академии») ────────────────────────────────────
function buildStartPad(scene, x, z) {
    const pad = new THREE.Mesh(
        new THREE.CircleGeometry(6, 40),
        new THREE.MeshLambertMaterial({ color: 0x2c4a63 })
    );
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(x, 0.02, z);
    scene.add(pad);

    const ring = new THREE.Mesh(
        new THREE.RingGeometry(5.6, 6.0, 48),
        new THREE.MeshBasicMaterial({ color: 0x7fe3ff, transparent: true, opacity: 0.8 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.04, z);
    scene.add(ring);

    const label = makeTextSprite('СТАРТ', '#eaffff', 'rgba(8,32,44,0.85)', 1.1);
    label.position.set(x, 2.6, z);
    scene.add(label);
}

// ── Данные трасс ──────────────────────────────────────────────────────────────
// rotY больше не нужен: ориентация колец вычисляется по направлению трассы.
const TRACK_DATA = {
    // Ангар: 4 кольца внутри + круг по внешней площадке
    hangar: [
        { x: 0, y: 6, z: -45, color: 0x00e6ff },
        { x: 0, y: 6, z: -15, color: 0x00ccff },
        { x: 0, y: 6, z: 15, color: 0x00ccff },
        { x: 0, y: 6, z: 45, color: 0x00e6ff },
        { x: 60, y: 8, z: 80, color: 0x00ffcc },
        { x: 110, y: 12, z: 60, color: 0xff6600 },
        { x: 130, y: 16, z: 0, color: 0xff6600 },
        { x: 110, y: 12, z: -60, color: 0xff6600 },
        { x: 60, y: 8, z: -90, color: 0x00ffcc },
        { x: -10, y: 10, z: -95, color: 0xffcc00 },
        { x: -60, y: 8, z: -80, color: 0xff3344 },
        { x: -30, y: 6, z: -62, color: 0x00ffcc },
    ],
    // Лесная трасса: ближе к земле и компактнее — прощаем ошибки новичкам
    open_field: [
        { x: 0, y: 8, z: -40, color: 0x00e6ff },
        { x: 28, y: 10, z: -22, color: 0x00ff88 },
        { x: 38, y: 12, z: 8, color: 0x00ff88 },
        { x: 22, y: 9, z: 34, color: 0xffd166 },
        { x: -4, y: 11, z: 44, color: 0xffd166 },
        { x: -30, y: 8, z: 26, color: 0x00ff88 },
        { x: -38, y: 11, z: -2, color: 0xffd166 },
        { x: -22, y: 13, z: -28, color: 0x00ff88 },
    ],
    // Ночной город: широкий круг строго по линиям улиц (сетка кварталов — шаг 30 м,
    // поэтому кольца стоят на 0 и ±60 и не задевают здания)
    city_run: [
        { x: 0, y: 16, z: -60, color: 0x00e5ff },
        { x: 60, y: 20, z: -60, color: 0xff2fd0 },
        { x: 60, y: 16, z: 0, color: 0x8b5cff },
        { x: 60, y: 22, z: 60, color: 0xff2fd0 },
        { x: 0, y: 16, z: 60, color: 0x00ff9c },
        { x: -60, y: 20, z: 60, color: 0xffd166 },
        { x: -60, y: 16, z: 0, color: 0x8b5cff },
        { x: -60, y: 22, z: -60, color: 0x00ff9c },
    ],
};

const TRACK_LINE_COLORS = {
    hangar: 0x88ffee,
    open_field: 0xa8ffd0,
    city_run: 0xff7ce0,
};

const TRACK_OVERRIDE_KEY = 'fpv_track_overrides';

function getRuntimeTrackData(mapType) {
    const defaults = TRACK_DATA[mapType];
    if (!defaults || typeof window === 'undefined') return defaults;
    try {
        const raw = window.localStorage.getItem(TRACK_OVERRIDE_KEY);
        if (!raw) return defaults;
        const parsed = JSON.parse(raw);
        const gates = parsed?.[mapType]?.gates;
        if (!Array.isArray(gates) || gates.length === 0) return defaults;
        return gates.map(g => ({
            x: Number(g.x) || 0,
            y: Number(g.y) || 0,
            z: Number(g.z) || 0,
            color: Number(g.color) || 0x00ccff,
            rotY: Number(g.rotY) || 0,
        }));
    } catch (e) {
        return defaults;
    }
}

// ── Строитель трассы ──────────────────────────────────────────────────────────
//  Вызывается один раз на сцену при её создании (engine.initEngine). Повторный
//  вызов на «живой» сцене насыпал бы второй ангар/лес и дубли коллайдеров,
//  поэтому защищаемся флагом сцены.
export function buildTrack(scene, colliders, gateObjects) {
    if (scene.userData.trackBuilt) return;
    scene.userData.trackBuilt = true;

    gateObjects.length = 0;
    const mapType = scene.userData.map || 'hangar';
    const quality = scene.userData.quality || 'medium';

    // Землю строит engine.js (createGround) — здесь второй раз НЕ создаём,
    // иначе две совпадающие плоскости 4000×4000 дают z-fighting и двойной бейк.
    const gatesData = getRuntimeTrackData(mapType) || TRACK_DATA.hangar;

    if (mapType === 'open_field') {
        const count = quality === 'low' ? 16 : quality === 'medium' ? 26 : 36;
        buildForest(scene, colliders, gatesData, count);
    } else if (mapType === 'city_run') {
        const count = quality === 'low' ? 28 : quality === 'medium' ? 40 : 52;
        buildCity(scene, colliders, gatesData, count);
    } else {
        createUHangar(scene, colliders, 0, 0, 0);
    }

    buildStartPad(scene, SPAWN_POS.x, SPAWN_POS.z);

    const yaws = computeYaws(gatesData);
    gatesData.forEach((g, i) => createGate(scene, gateObjects, g.x, g.y, g.z, g.color, yaws[i], i));

    // ── Линия трассы: подсказывает направление полёта ────────────────────────
    if (gatesData.length > 1) {
        const pts = gatesData.map(g => new THREE.Vector3(g.x, g.y, g.z));
        const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5);
        const segs = quality === 'low' ? 40 : quality === 'medium' ? 64 : 96;
        const lineGeo = new THREE.TubeGeometry(curve, segs, 0.055, 4, true);
        const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4 });
        scene.add(new THREE.Mesh(lineGeo, lineMat));

        const glowGeo = new THREE.TubeGeometry(curve, Math.round(segs * 0.6), 0.16, 4, true);
        const glowMat = new THREE.MeshBasicMaterial({
            color: TRACK_LINE_COLORS[mapType] || 0x88ffee,
            transparent: true,
            opacity: 0.1,
        });
        scene.add(new THREE.Mesh(glowGeo, glowMat));
    }
}
