// ══════════════════════════════════════════════════════════════════════════════
//  «Дуэль двух пилотов» — несколько трасс, сложности и общая логика ворот.
//
//  Трасса собирается из прямых участков (legs). У каждого участка своя
//  локальная система координат:
//      v — вдоль трассы вперёд, u — вправо по экрану (камера смотрит вперёд).
//  Повороты задаются после участка: turnAfter: 'right' | 'left'. Следующий
//  участок начинается в конце предыдущего и повёрнут на 90°.
//
//  Формат ворот:
//    ring   — кольцо, проход по кругу;
//    window — стена с одним или двумя прямоугольными окнами;
//    gates  — секция стены с проходом (змейка) либо с двумя высокими воротами;
//    finish — финишная плоскость на всю ширину коридора.
//
//  Все проёмы и точки возврата хранятся в локальных координатах участка и
//  компилируются в мировые координаты, направления и плоскости для движка.
// ══════════════════════════════════════════════════════════════════════════════

const RING_RADIUS = 2.3;
const TRACK_HALF = 9;
const WALL_TOP = 22;
const WALL_THICKNESS = 1.2;
const TURN_BLEND = 8.5;
const START_V = 9.5;
const START_LINE_V = 14;
const START_Y = 4.2;

/** yaw = π поворачивает локальный «нос» дрона (-Z) в сторону +Z. */
export const DUO_FORWARD_YAW = Math.PI;

export const DUO_DIFFICULTIES = Object.freeze({
    easy: Object.freeze({
        id: 'easy', label: 'ЛЁГКАЯ', shortLabel: 'ЛЁГКАЯ',
        hint: 'Спокойная скорость и большой допуск у ворот',
        speedScale: 0.82, gateTolerance: 1.25, finishGraceMs: 18000,
    }),
    normal: Object.freeze({
        id: 'normal', label: 'СРЕДНЯЯ', shortLabel: 'СРЕДНЯЯ',
        hint: 'Обычная скорость и точный зачёт ворот',
        speedScale: 1.0, gateTolerance: 1.0, finishGraceMs: 12000,
    }),
    hard: Object.freeze({
        id: 'hard', label: 'СЛОЖНАЯ', shortLabel: 'СЛОЖНАЯ',
        hint: 'Выше скорость и строгий зачёт ворот',
        speedScale: 1.18, gateTolerance: 0.82, finishGraceMs: 9000,
    }),
});

export const DUO_DIFFICULTY_ORDER = Object.freeze(['easy', 'normal', 'hard']);

export function getDuoDifficulty(id = 'normal') {
    return DUO_DIFFICULTIES[id] || DUO_DIFFICULTIES.normal;
}

// ── Цвета препятствий ─────────────────────────────────────────────────────────
const COL = {
    cyan: [0x2fe6ff, '#2fe6ff'],
    yellow: [0xffc44d, '#ffc44d'],
    purple: [0xb58cff, '#b58cff'],
    green: [0x66ff9c, '#66ff9c'],
    coral: [0xff7c5a, '#ff7c5a'],
    blue: [0x42d9ff, '#42d9ff'],
    pink: [0xff5fc8, '#ff5fc8'],
    gold: [0xffd54a, '#ffd54a'],
    orange: [0xffa64a, '#ffa64a'],
};

const door = (uMin, uMax, yMin, yMax) => Object.freeze({ uMin, uMax, yMin, yMax });

const ring = (v, u, y, [color, colorCss] = COL.cyan) => ({
    kind: 'ring', v, u, y, radius: RING_RADIUS, color, colorCss, label: 'КОЛЬЦО {n}',
});
const windowWall = (v, openings, [color, colorCss], label = 'ОКНО {n}') => ({
    kind: 'window', v, openings, color, colorCss, label,
});
const gatesWall = (v, openings, [color, colorCss], label) => ({
    kind: 'gates', v, openings, color, colorCss, label,
});
const finish = v => ({
    kind: 'finish', v, color: 0xffffff, colorCss: '#ffffff', label: 'ФИНИШ',
});
const H = TRACK_HALF;
const W = WALL_TOP;

// ── Трасса 1: длинная прямая «Приключение» ───────────────────────────────────
// Была 15 ворот / ~366 м, стала 22 ворот / ~555 м.
const STRAIGHT_DEF = {
    id: 'straight',
    name: 'ДЛИННАЯ ПРЯМАЯ «ПРИКЛЮЧЕНИЕ»',
    shortName: 'ДЛИННАЯ ПРЯМАЯ',
    description: 'Удлинённая версия знакомой полосы: 22 ворот, 555 метров. Только кольца, окна и стены — без поворотов.',
    origin: { x: 0, z: -16 },
    yaw: Math.PI,
    legs: [{
        length: 584,
        turnAfter: null,
        items: [
            ring(40, 0, 4.4, COL.cyan),
            windowWall(66, [door(-3.2, 3.2, 2.2, 6.4)], COL.yellow),
            ring(92, 2.6, 4.6, COL.purple),
            ring(106, -2.6, 4.6, COL.green),

            // Змейка: сначала проход справа, затем проход слева.
            gatesWall(134, [door(2.2, H, 0, W)], COL.coral, 'ПРОХОД СПРАВА · {n}'),
            gatesWall(156, [door(-H, -2.2, 0, W)], COL.blue, 'ПРОХОД СЛЕВА · {n}'),

            windowWall(186, [door(-8.8, -3.0, 2.2, 6.4), door(3.0, 8.8, 2.2, 6.4)],
                COL.pink, 'ДВА ОКНА · {n}'),

            ring(214, 0, 5.0, COL.gold),
            ring(228, 0, 6.8, COL.cyan),

            gatesWall(254, [door(-8.8, -2.8, 1.4, 7.4), door(2.8, 8.8, 1.4, 7.4)],
                COL.orange, 'ДВОЕ ВОРОТ · {n}'),

            ring(280, 3.2, 4.2, COL.purple),
            ring(298, -3.2, 5.2, COL.green),
            windowWall(322, [door(-3.0, 3.0, 2.4, 6.2)], COL.yellow),
            ring(350, 0, 5.0, COL.cyan),

            // Вторая, удлинённая половина: ещё 7 препятствий перед финишем.
            ring(378, 2.8, 5.2, COL.purple),
            windowWall(406, [door(-3.1, 3.1, 2.2, 6.4)], COL.orange),
            ring(434, -2.6, 5.0, COL.green),
            gatesWall(462, [door(-H, -2.2, 0, W)], COL.blue, 'ПРОХОД СЛЕВА · {n}'),
            gatesWall(486, [door(2.2, H, 0, W)], COL.coral, 'ПРОХОД СПРАВА · {n}'),
            windowWall(512, [door(-8.8, -3.0, 2.2, 6.4), door(3.0, 8.8, 2.2, 6.4)],
                COL.pink, 'ДВА ОКНА · {n}'),
            ring(536, 0, 5.2, COL.gold),
            finish(564),
        ],
    }],
};

// ── Трасса 2: «Серпантин» с четырьмя поворотами ──────────────────────────────
// Похожие препятствия, но коридор поворачивает: вправо → влево → влево → вправо.
// Курс камеры и оси управления плавно следуют за поворотом трассы.
const TURNS_DEF = {
    id: 'turns',
    name: 'ТРАССА С ПОВОРОТАМИ «СЕРПАНТИН»',
    shortName: 'С ПОВОРОТАМИ',
    description: 'Похожие кольца, окна и стены на длинной трассе с четырьмя поворотами: вправо → влево → влево → вправо. 27 ворот, 767 метров.',
    origin: { x: 0, z: -16 },
    yaw: Math.PI,
    legs: [
        {
            length: 150, turnAfter: 'right',
            items: [
                ring(38, 0, 4.4, COL.cyan),
                windowWall(62, [door(-3.2, 3.2, 2.2, 6.4)], COL.yellow),
                ring(86, 2.7, 4.6, COL.purple),
                gatesWall(112, [door(2.2, H, 0, W)], COL.coral, 'ПРОХОД СПРАВА · {n}'),
            ],
        },
        {
            length: 170, turnAfter: 'left',
            items: [
                ring(24, 0, 4.8, COL.gold),
                ring(42, 2.8, 4.4, COL.green),
                ring(58, -2.8, 5.6, COL.purple),
                windowWall(86, [door(-3.1, 3.1, 2.2, 6.4)], COL.orange),
                gatesWall(114, [door(-H, -2.2, 0, W)], COL.blue, 'ПРОХОД СЛЕВА · {n}'),
                windowWall(142, [door(-8.8, -3.0, 2.2, 6.4), door(3.0, 8.8, 2.2, 6.4)],
                    COL.pink, 'ДВА ОКНА · {n}'),
            ],
        },
        {
            length: 150, turnAfter: 'left',
            items: [
                ring(24, 0, 4.8, COL.cyan),
                ring(42, -2.8, 5.4, COL.purple),
                gatesWall(68, [door(2.2, H, 0, W)], COL.coral, 'ПРОХОД СПРАВА · {n}'),
                gatesWall(94, [door(-H, -2.2, 0, W)], COL.blue, 'ПРОХОД СЛЕВА · {n}'),
                ring(118, 0, 6.4, COL.green),
            ],
        },
        {
            length: 160, turnAfter: 'right',
            items: [
                ring(22, 0, 4.6, COL.gold),
                windowWall(46, [door(-3.2, 3.2, 2.2, 6.4)], COL.yellow),
                ring(72, 2.8, 4.6, COL.cyan),
                ring(88, -2.8, 5.6, COL.purple),
                gatesWall(114, [door(-8.8, -2.8, 1.4, 7.4), door(2.8, 8.8, 1.4, 7.4)],
                    COL.orange, 'ДВОЕ ВОРОТ · {n}'),
                windowWall(140, [door(-8.8, -3.0, 2.2, 6.4), door(3.0, 8.8, 2.2, 6.4)],
                    COL.pink, 'ДВА ОКНА · {n}'),
            ],
        },
        {
            length: 170, turnAfter: null,
            items: [
                ring(22, 0, 5.0, COL.cyan),
                gatesWall(44, [door(2.2, H, 0, W)], COL.coral, 'ПРОХОД СПРАВА · {n}'),
                ring(68, -2.6, 5.8, COL.purple),
                windowWall(92, [door(-3.0, 3.0, 2.4, 6.2)], COL.yellow),
                ring(116, 2.4, 4.8, COL.green),
                finish(146),
            ],
        },
    ],
};

// ── Компиляция локальных данных трассы в мировые ─────────────────────────────

function compileTrack(def) {
    const legs = [];
    let cursor = { x: def.origin.x, z: def.origin.z };
    let yaw = def.yaw;
    let sAcc = 0;

    def.legs.forEach((rawLeg, index) => {
        const forward = { x: -Math.sin(yaw), z: -Math.cos(yaw) };
        const right = { x: Math.cos(yaw), z: -Math.sin(yaw) };
        const end = {
            x: cursor.x + forward.x * rawLeg.length,
            z: cursor.z + forward.z * rawLeg.length,
        };
        const leg = {
            index, length: rawLeg.length, yaw,
            forward, right,
            start: { ...cursor }, end,
            sStart: sAcc, sEnd: sAcc + rawLeg.length,
            turnAfter: rawLeg.turnAfter || null,
            localToWorld(u, v, y = 0) {
                return {
                    x: this.start.x + this.forward.x * v + this.right.x * u,
                    y,
                    z: this.start.z + this.forward.z * v + this.right.z * u,
                };
            },
        };
        legs.push(leg);
        cursor = end;
        sAcc += rawLeg.length;
        if (rawLeg.turnAfter === 'right') yaw -= Math.PI / 2;
        else if (rawLeg.turnAfter === 'left') yaw += Math.PI / 2;
    });

    const totalLength = sAcc;
    const lastLeg = legs[legs.length - 1];
    const firstLeg = legs[0];

    // Защита от случайного перекрытия зон плавного поворота.
    for (let i = 0; i < legs.length - 1; i++) {
        const nextLeg = legs[i + 1];
        if (nextLeg.length <= TURN_BLEND * 2 + 2) {
            throw new Error(`Слишком короткий участок трассы ${def.id}: ${nextLeg.length} м`);
        }
    }

    const rawItems = [];
    def.legs.forEach((rawLeg, legIndex) => {
        for (const item of rawLeg.items || []) rawItems.push({ ...item, legIndex, s: legs[legIndex].sStart + item.v });
    });
    rawItems.sort((a, b) => a.s - b.s);

    const checkpoints = rawItems.map((item, index) => {
        const id = index + 1;
        const leg = legs[item.legIndex];
        const label = (item.label || 'ВОРОТА {n}').replace('{n}', String(id).padStart(2, '0'));
        const base = {
            id, legIndex: item.legIndex, v: item.v, s: item.s,
            yaw: leg.yaw,
            forward: { ...leg.forward }, right: { ...leg.right },
            origin: leg.localToWorld(0, item.v, 0),
            label, kind: item.kind,
            color: item.color, colorCss: item.colorCss,
        };

        if (item.kind === 'ring') {
            const radius = item.radius || RING_RADIUS;
            return {
                ...base,
                radius, u: item.u, y: item.y,
                center: leg.localToWorld(item.u, item.v, item.y),
                focus: leg.localToWorld(item.u, item.v, item.y),
                apertures: [{ shape: 'circle', u: item.u, y: item.y, r: radius }],
                openings: [],
                marker: leg.localToWorld(item.u, item.v, item.y + radius + 2.45),
                respawn: {
                    ...leg.localToWorld(item.u, item.v + 4.5, item.y),
                    yaw: leg.yaw,
                },
            };
        }

        if (item.kind === 'finish') {
            const openings = [{ uMin: -H, uMax: H, yMin: 0, yMax: W }];
            return {
                ...base,
                radius: 0, u: 0, y: 4.5,
                openings,
                apertures: openings.map(o => ({ shape: 'rect', ...o })),
                focus: leg.localToWorld(0, item.v, 4.5),
                marker: leg.localToWorld(0, item.v, 14.3),
                respawn: null,
            };
        }

        // window / gates
        const openings = (item.openings || []).map(o => ({ ...o }));
        const first = openings[0];
        const c = openingCenter(first);
        const signY = c.h > 12 ? 9.7 : Math.max(7.8, first.yMax + 1.9);
        const signU = openings.length === 1 ? c.u : 0;
        // Возврат — в правый проём стены (он всегда удобен для следующего участка).
        const respawnOpening = openings.reduce((a, b) => (b.u > a.u ? b : a), openings[0]);
        const rc = openingCenter(respawnOpening);
        return {
            ...base,
            radius: 0, u: c.u, y: c.y,
            openings,
            apertures: openings.map(o => ({ shape: 'rect', ...o })),
            focus: leg.localToWorld(c.u, item.v, c.y),
            marker: leg.localToWorld(signU, item.v, signY + 2.7),
            respawn: {
                ...leg.localToWorld(rc.u, item.v + 5.0, rc.h > 12 ? 4.4 : Math.min(6.2, Math.max(4.2, rc.y))),
                yaw: leg.yaw,
            },
        };
    });

    const finishCp = checkpoints.find(cp => cp.kind === 'finish');
    if (!finishCp) throw new Error(`В трассе ${def.id} нет финиша`);
    if (checkpoints.some(cp => cp.kind === 'finish' && cp !== finishCp)) {
        throw new Error(`В трассе ${def.id} больше одного финиша`);
    }

    function nearestOnCenterline(x, z) {
        let bestS = 0;
        let bestD2 = Infinity;
        for (const leg of legs) {
            const dx = x - leg.start.x;
            const dz = z - leg.start.z;
            const rawV = dx * leg.forward.x + dz * leg.forward.z;
            const v = Math.max(0, Math.min(leg.length, rawV));
            const px = leg.start.x + leg.forward.x * v;
            const pz = leg.start.z + leg.forward.z * v;
            const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
            if (d2 < bestD2) {
                bestD2 = d2;
                bestS = leg.sStart + v;
            }
        }
        return { s: bestS, d2: bestD2 };
    }

    function yawAtS(s) {
        let leg = lastLeg;
        for (const candidate of legs) {
            if (s <= candidate.sEnd) { leg = candidate; break; }
        }
        let result = leg.yaw;
        for (const candidate of legs) {
            if (!candidate.turnAfter) continue;
            const cornerS = candidate.sEnd;
            if (s > cornerS - TURN_BLEND && s < cornerS + TURN_BLEND) {
                const t = (s - (cornerS - TURN_BLEND)) / (2 * TURN_BLEND);
                const smooth = t * t * (3 - 2 * t);
                const delta = candidate.turnAfter === 'right' ? -Math.PI / 2 : Math.PI / 2;
                result = candidate.yaw + delta * smooth;
                break;
            }
        }
        return result;
    }

    function pointAtS(s, u = 0, y = 0) {
        const clamped = Math.max(0, Math.min(totalLength, s));
        let leg = lastLeg;
        for (const candidate of legs) {
            if (clamped <= candidate.sEnd + 1e-9) { leg = candidate; break; }
        }
        return leg.localToWorld(u, Math.max(0, clamped - leg.sStart), y);
    }

    function isOutOfBounds(pos) {
        if (!pos || pos.y < -2.5 || pos.y > 40) return true;
        return nearestOnCenterline(pos.x, pos.z).d2 > (H + 5) * (H + 5);
    }

    const startA = firstLeg.localToWorld(2.7, START_V, START_Y);
    const startB = firstLeg.localToWorld(-2.7, START_V, START_Y);
    const startGrid = [
        { ...startA, yaw: firstLeg.yaw },
        { ...startB, yaw: firstLeg.yaw },
    ];

    const makeCount = kind => checkpoints.filter(cp => cp.kind === kind).length;
    const lengthM = finishCp.s - START_V;
    const turnsCount = legs.filter(leg => leg.turnAfter).length;
    const summary = {
        checkpoints: checkpoints.length,
        rings: makeCount('ring'),
        windows: makeCount('window'),
        gates: makeCount('gates'),
        turns: turnsCount,
        lengthM,
        lengthRounded: Math.round(lengthM),
    };

    return Object.freeze({
        id: def.id,
        name: def.name,
        shortName: def.shortName,
        description: def.description,
        halfWidth: H,
        wallHeight: W,
        wallThickness: WALL_THICKNESS,
        turnBlend: TURN_BLEND,
        startV: START_V,
        startLineV: START_LINE_V,
        startY: START_Y,
        startYaw: firstLeg.yaw,
        startGrid,
        origin: { ...def.origin },
        legs,
        checkpoints,
        totalLength,
        finishS: finishCp.s,
        finishCp,
        lengthM,
        summary,
        nearestOnCenterline,
        yawAtS,
        headingAt: (x, z) => yawAtS(nearestOnCenterline(x, z).s),
        pointAtS,
        isOutOfBounds,
    });
}

export const DUO_TRACKS = Object.freeze({
    straight: compileTrack(STRAIGHT_DEF),
    turns: compileTrack(TURNS_DEF),
});
export const DUO_TRACK_ORDER = Object.freeze(['straight', 'turns']);
export const DUO_DEFAULT_TRACK = 'straight';

export function getDuoCourse(id = DUO_DEFAULT_TRACK) {
    return DUO_TRACKS[id] || DUO_TRACKS[DUO_DEFAULT_TRACK];
}

/** Центр локального прямоугольного проёма. */
export function openingCenter(o) {
    return {
        u: (o.uMin + o.uMax) / 2,
        y: (o.yMin + o.yMax) / 2,
        w: o.uMax - o.uMin,
        h: o.yMax - o.yMin,
    };
}

/**
 * Лежит ли точка (u, y) плоскости ворот в проёме. tolerance > 1 — мягче
 * (лёгкая сложность), tolerance < 1 — строже (сложная): проём масштабируется
 * вокруг своего центра.
 */
export function pointInCheckpoint(cp, u, y, tolerance = 1) {
    const tol = Math.max(0.35, Number(tolerance) || 1);
    for (const a of cp.apertures) {
        if (a.shape === 'circle') {
            const du = u - a.u;
            const dy = y - a.y;
            const r = a.r * tol;
            if (du * du + dy * dy <= r * r) return true;
        } else {
            const midU = (a.uMin + a.uMax) / 2;
            const midY = (a.yMin + a.yMax) / 2;
            const halfU = (a.uMax - a.uMin) / 2 * tol;
            const halfY = (a.yMax - a.yMin) / 2 * tol;
            if (u >= midU - halfU && u <= midU + halfU && y >= midY - halfY && y <= midY + halfY) return true;
        }
    }
    return false;
}

/**
 * Пересечение плоскости ворот в ЛЮБОМ направлении (передом или задом).
 * Работает для повёрнутых участков: плоскость задаётся точкой origin и
 * ортами forward/right. Возвращает мировую точку пересечения или null.
 */
export function checkpointCrossing(cp, prevPos, currPos, tolerance = 1) {
    const o = cp.origin;
    const f = cp.forward;
    const r = cp.right;
    const d0 = (prevPos.x - o.x) * f.x + (prevPos.z - o.z) * f.z;
    const d1 = (currPos.x - o.x) * f.x + (currPos.z - o.z) * f.z;
    const crossedForward = d0 < 0 && d1 >= 0;
    const crossedBackward = d0 > 0 && d1 <= 0;
    if (!crossedForward && !crossedBackward) return null;
    const denom = d0 - d1;
    const t = Math.abs(denom) > 1e-9 ? d0 / denom : 1;
    const x = prevPos.x + (currPos.x - prevPos.x) * t;
    const y = prevPos.y + (currPos.y - prevPos.y) * t;
    const z = prevPos.z + (currPos.z - prevPos.z) * t;
    const localU = (x - o.x) * r.x + (z - o.z) * r.z;
    return pointInCheckpoint(cp, localU, y, tolerance) ? { x, y, z, u: localU } : null;
}

/** Полный прямоугольник проёма в локальных координатах (для геометрии). */
export function apertureRect(a) {
    return a.shape === 'circle'
        ? { uMin: a.u - a.r, uMax: a.u + a.r, yMin: a.y - a.r, yMax: a.y + a.r }
        : a;
}

export { RING_RADIUS };
