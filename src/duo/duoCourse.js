// ══════════════════════════════════════════════════════════════════════════════
//  «Дуэль двух пилотов» — данные длинной полосы препятствий.
//
//  Трасса линейная (без кругов): старт → 14 ворот → финиш. Оба ребёнка летят
//  по одной трассе, но каждый считает свои ворота самостоятельно. По бокам —
//  высокие стены-ограничители, спереди и сзади коридор тоже закрыт.
//
//  Формат ворот:
//    ring   — кольцо, проход по кругу;
//    window — стена с одним или двумя прямоугольными окнами;
//    gates  — секция стены с проходом (змейка) либо с двумя высокими воротами;
//    finish — финишная плоскость на всю ширину коридора.
//
//  Все координаты в метрах. Игроки летят в сторону +Z.
// ══════════════════════════════════════════════════════════════════════════════

export const DUO_TRACK = Object.freeze({
    name: 'ДЛИННАЯ ТРАССА «ПРИКЛЮЧЕНИЕ»',
    halfWidth: 9,
    wallHeight: 22,
    wallThickness: 1.2,
    backZ: -16,
    startZ: -2,
    finishZ: 360,
    endZ: 390,
});

// Стартовая решётка: дети стоят рядом, носы смотрят вперёд (в сторону +Z).
export const DUO_START_GRID = Object.freeze([
    Object.freeze({ x: -2.7, y: 4.2, z: -6.5 }),
    Object.freeze({ x: 2.7, y: 4.2, z: -6.5 }),
]);

/** yaw = π поворачивает локальный «нос» дрона (-Z) в сторону +Z. */
export const DUO_FORWARD_YAW = Math.PI;

const rect = (xMin, xMax, yMin, yMax) => Object.freeze({ shape: 'rect', xMin, xMax, yMin, yMax });
const circle = (x, y, r) => Object.freeze({ shape: 'circle', x, y, r });

function ring(id, z, x, y, radius, color, colorCss, label) {
    return Object.freeze({
        id, kind: 'ring', label: label || `КОЛЬЦО ${String(id).padStart(2, '0')}`,
        x, y, z, radius, color, colorCss,
        apertures: Object.freeze([circle(x, y, radius)]),
    });
}

function wall(id, kind, z, openings, color, colorCss, label) {
    return Object.freeze({
        id, kind, label, z, color, colorCss,
        openings: Object.freeze(openings.map(o => Object.freeze(o))),
        apertures: Object.freeze(openings.map(o => rect(o.xMin, o.xMax, o.yMin, o.yMax))),
    });
}

const RING_RADIUS = 2.3;
const TRACK_HALF = 9;
const WALL_TOP = 22;

const RAW_CHECKPOINTS = [
    ring(1, 24, 0, 4.4, RING_RADIUS, 0x2fe6ff, '#2fe6ff'),

    wall(2, 'window', 50, [{ xMin: -3.2, xMax: 3.2, yMin: 2.2, yMax: 6.4 }],
        0xffc44d, '#ffc44d', 'ОКНО 02'),

    ring(3, 76, -2.6, 4.6, RING_RADIUS, 0xb58cff, '#b58cff'),
    ring(4, 90, 2.6, 4.6, RING_RADIUS, 0x66ff9c, '#66ff9c'),

    // Змейка: сначала проход справа, затем проход слева.
    // ВАЖНО: камера смотрит вдоль +Z, поэтому «справа по курсу» — это
    // отрицательная сторона X (мировые +X слева на экране при взгляде вперёд).
    wall(5, 'gates', 118, [{ xMin: -TRACK_HALF, xMax: -2.2, yMin: 0, yMax: WALL_TOP }],
        0xff7c5a, '#ff7c5a', 'ПРОХОД СПРАВА · 05'),
    wall(6, 'gates', 140, [{ xMin: 2.2, xMax: TRACK_HALF, yMin: 0, yMax: WALL_TOP }],
        0x42d9ff, '#42d9ff', 'ПРОХОД СЛЕВА · 06'),

    // Два окна в одной стене — можно пролететь в любое.
    wall(7, 'window', 170, [
        { xMin: -8.8, xMax: -3.0, yMin: 2.2, yMax: 6.4 },
        { xMin: 3.0, xMax: 8.8, yMin: 2.2, yMax: 6.4 },
    ], 0xff5fc8, '#ff5fc8', 'ДВА ОКНА · 07'),

    ring(8, 198, 0, 5.0, RING_RADIUS, 0xffd54a, '#ffd54a'),
    ring(9, 212, 0, 6.8, RING_RADIUS, 0x2fe6ff, '#2fe6ff'),

    // Две высокие арки в стене: нижняя и верхняя перемычки.
    wall(10, 'gates', 238, [
        { xMin: -8.8, xMax: -2.8, yMin: 1.4, yMax: 7.4 },
        { xMin: 2.8, xMax: 8.8, yMin: 1.4, yMax: 7.4 },
    ], 0xffa64a, '#ffa64a', 'ДВОЕ ВОРОТ · 10'),

    ring(11, 264, -3.2, 4.2, RING_RADIUS, 0xb58cff, '#b58cff'),
    ring(12, 282, 3.2, 5.2, RING_RADIUS, 0x66ff9c, '#66ff9c'),

    wall(13, 'window', 306, [{ xMin: -3.0, xMax: 3.0, yMin: 2.4, yMax: 6.2 }],
        0xffc44d, '#ffc44d', 'ОКНО 13'),

    ring(14, 334, 0, 5.0, RING_RADIUS, 0x2fe6ff, '#2fe6ff'),

    wall(15, 'finish', DUO_TRACK.finishZ, [
        { xMin: -TRACK_HALF, xMax: TRACK_HALF, yMin: 0, yMax: WALL_TOP },
    ], 0xffffff, '#ffffff', 'ФИНИШ'),
];

function openingCenter(o) {
    return {
        x: (o.xMin + o.xMax) / 2,
        y: (o.yMin + o.yMax) / 2,
        w: o.xMax - o.xMin,
        h: o.yMax - o.yMin,
    };
}

function markerPosition(cp) {
    if (cp.kind === 'ring') return { x: cp.x, y: cp.y + cp.radius + 2.45, z: cp.z };
    if (cp.kind === 'finish') return { x: 0, y: 14.3, z: cp.z };
    const c = openingCenter(cp.openings[0]);
    // Маркер активных ворот висит заметно выше таблички с названием, чтобы
    // цветная метка P1/P2 не перекрывала надпись «ОКНО 02».
    const signY = c.h > 12 ? 9.7 : Math.max(7.8, c.y + 1.9);
    return { x: c.x, y: signY + 2.7, z: cp.z };
}

function respawnPoint(cp) {
    if (cp.kind === 'finish') return null;
    if (cp.kind === 'ring') {
        return { x: cp.x, y: cp.y, z: cp.z + 4.5, yaw: DUO_FORWARD_YAW };
    }
    // Для стены с двумя проёмами возвращаем в правый: он всегда даёт удобный
    // заход на следующий участок (и не зависит от того, каким окном летел игрок).
    const o = cp.openings[cp.openings.length - 1];
    const c = openingCenter(o);
    return {
        x: c.x,
        y: c.h > 12 ? 4.4 : Math.min(6.2, Math.max(4.2, c.y)),
        z: cp.z + 5.0,
        yaw: DUO_FORWARD_YAW,
    };
}

export const DUO_CHECKPOINTS = Object.freeze(RAW_CHECKPOINTS.map(cp => Object.freeze({
    ...cp,
    marker: Object.freeze(markerPosition(cp)),
    respawn: cp.kind === 'finish' ? null : Object.freeze(respawnPoint(cp)),
})));

/** Лежит ли точка (x, y) в пределах проёма ворот. */
export function pointInCheckpoint(cp, x, y) {
    for (const a of cp.apertures) {
        if (a.shape === 'circle') {
            const dx = x - a.x;
            const dy = y - a.y;
            if (dx * dx + dy * dy <= a.r * a.r) return true;
        } else if (x >= a.xMin && x <= a.xMax && y >= a.yMin && y <= a.yMax) {
            return true;
        }
    }
    return false;
}

/**
 * Пересечение плоскости ворот по ходу (+Z) с интерполяцией точки пересечения.
 * Возвращает { x, y } или null. Проверка по отрезку (prevZ..currZ] ловит
 * пересечение даже на большой скорости, когда кадр «перепрыгивает» стену.
 */
export function checkpointCrossing(cp, prevPos, currPos) {
    const pz = prevPos.z;
    const cz = currPos.z;
    if (!(pz < cp.z && cz >= cp.z)) return null;
    const dz = cz - pz;
    const t = dz > 1e-9 ? (cp.z - pz) / dz : 1;
    const x = prevPos.x + (currPos.x - prevPos.x) * t;
    const y = prevPos.y + (currPos.y - prevPos.y) * t;
    return pointInCheckpoint(cp, x, y) ? { x, y } : null;
}

/** Полный прямоугольник проёма (нужен строителю стены). */
export function apertureRect(a) {
    return a.shape === 'circle'
        ? { xMin: a.x - a.r, xMax: a.x + a.r, yMin: a.y - a.r, yMax: a.y + a.r }
        : a;
}

export { openingCenter, RING_RADIUS };
