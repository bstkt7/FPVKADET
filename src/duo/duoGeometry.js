// Чистая геометрия коллайдеров трассы: без Three.js и DOM.
// Используется и строителем арены (duoTrack.js), и автотестами полёта.

/** Длина стен участка с учётом продолжений на внешней стороне поворотов. */
export function legWallRanges(course, index) {
    const leg = course.legs[index];
    const H = course.halfWidth;
    const prevTurn = index > 0 ? course.legs[index - 1].turnAfter : null;
    const nextTurn = leg.turnAfter;
    let leftStart = 0, rightStart = 0;
    let leftEnd = leg.length, rightEnd = leg.length;

    // Вход в участок после поворота:
    //   • наружная (дальняя) стена продолжается назад на H;
    //   • внутренняя стена начинается через H после угла — прямоугольник
    //     предыдущего коридора занимает первый квадрат H×H и не должен
    //     перекрываться стеной нового участка.
    if (prevTurn === 'right') {
        leftStart = -H;   // наружная (левая) стена
        rightStart = H;   // внутренняя (правая) стена
    } else if (prevTurn === 'left') {
        rightStart = -H;  // наружная (правая) стена
        leftStart = H;    // внутренняя (левая) стена
    }

    // Выход с участка: наружная стена идёт вперёд ещё на H, внутренняя
    // заканчивается раньше, чтобы не перекрывать новый коридор.
    if (nextTurn === 'right') {
        leftEnd = leg.length + H;
        rightEnd = leg.length - H;
    } else if (nextTurn === 'left') {
        rightEnd = leg.length + H;
        leftEnd = leg.length - H;
    }
    return {
        left: { start: leftStart, end: leftEnd },
        right: { start: rightStart, end: rightEnd },
    };
}

/** Разбиение стены на твёрдые прямоугольники (u/y) вокруг проёмов. */
export function wallSolidRects(openings, halfWidth, wallHeight) {
    const us = new Set([-halfWidth, halfWidth]);
    for (const o of openings) {
        us.add(Math.max(-halfWidth, Math.min(halfWidth, o.uMin)));
        us.add(Math.max(-halfWidth, Math.min(halfWidth, o.uMax)));
    }
    const sortedU = [...us].sort((a, b) => a - b);
    const solids = [];
    for (let i = 0; i < sortedU.length - 1; i++) {
        const uMin = sortedU[i];
        const uMax = sortedU[i + 1];
        if (uMax - uMin < 1e-5) continue;
        const midU = (uMin + uMax) / 2;
        const intervals = openings
            .filter(o => midU > o.uMin && midU < o.uMax)
            .map(o => [Math.max(0, o.yMin), Math.min(wallHeight, o.yMax)])
            .sort((a, b) => a[0] - b[0]);
        let y = 0;
        for (const [low, high] of intervals) {
            if (low > y + 1e-4) solids.push({ uMin, uMax, yMin: y, yMax: low });
            y = Math.max(y, high);
        }
        if (y < wallHeight - 1e-4) solids.push({ uMin, uMax, yMin: y, yMax: wallHeight });
    }
    return solids;
}

/** OBB-коллайдер для коробки в локальных координатах участка. */
export function legBoxCollider(leg, uMin, uMax, yMin, yMax, vMin, vMax) {
    const cu = (uMin + uMax) / 2;
    const cv = (vMin + vMax) / 2;
    const cy = (yMin + yMax) / 2;
    const p = leg.localToWorld(cu, cv, cy);
    return {
        cx: p.x, cy, cz: p.z,
        hw: (uMax - uMin) / 2,
        hh: (yMax - yMin) / 2,
        hd: (vMax - vMin) / 2,
        rotY: leg.yaw,
    };
}

/**
 * Полный набор коллайдеров трассы: боковые стены и торцы участков,
 * а также твёрдые части стен с окнами/воротами. Кольца и финиш не телесные.
 */
export function collectCourseColliders(course) {
    const H = course.halfWidth;
    const T = course.wallThickness;
    const WH = course.wallHeight;
    const colliders = [];
    const add = (leg, uMin, uMax, yMin, yMax, vMin, vMax) => {
        colliders.push(legBoxCollider(leg, uMin, uMax, yMin, yMax, vMin, vMax));
    };

    course.legs.forEach((leg, index) => {
        const ranges = legWallRanges(course, index);
        if (ranges.left.end > ranges.left.start) {
            add(leg, -H - T, -H, 0, WH, ranges.left.start, ranges.left.end);
        }
        if (ranges.right.end > ranges.right.start) {
            add(leg, H, H + T, 0, WH, ranges.right.start, ranges.right.end);
        }
        if (index === 0) add(leg, -H - T, H + T, 0, WH, -T, 0);
        if (index === course.legs.length - 1) add(leg, -H - T, H + T, 0, WH, leg.length, leg.length + T);
    });

    for (const cp of course.checkpoints) {
        if (cp.kind !== 'window' && cp.kind !== 'gates') continue;
        const leg = course.legs[cp.legIndex];
        const solids = wallSolidRects(cp.openings, H, WH);
        for (const s of solids) {
            add(leg, s.uMin, s.uMax, s.yMin, s.yMax, cp.v - 0.75, cp.v + 0.75);
        }
    }
    return colliders;
}
