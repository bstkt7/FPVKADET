// ── controlMap.js ─────────────────────────────────────────────────────────────
// Раскладка осей геймпада/пульта.
//
// Зачем: у разных пультов браузер отдаёт оси в разном порядке и с разным знаком.
// Особенно этим страдают DJI RC 2 / RC 3 в режиме джойстика — из-за этого
// «тангаж, крен и рысканье путаются местами». Вместо угадывания раскладки
// есть пресеты и мастер калибровки: он сам определяет, какая ось что делает.
//
// Соглашение по знакам (единое для всего проекта):
//   • газ:        стик ВВЕРХ  → тяга больше  (throttle → 1)
//   • тангаж:     стик ВВЕРХ  → нос вниз     (pitch → +1)
//   • крен:       стик ВПРАВО → крен вправо  (roll → +1)
//   • рысканье:   стик ВПРАВО → поворот вправо (yaw → +1)
// ─────────────────────────────────────────────────────────────────────────────

/** Раскладка: для каждой функции — номер оси и знак (+1 / -1) */
export const DEFAULT_AXIS_MAP = {
    throttle: { axis: 1, sign: -1, absolute: true },
    yaw:      { axis: 0, sign: 1 },
    roll:     { axis: 2, sign: 1 },
    pitch:    { axis: 3, sign: -1 },
};

export const AXIS_PRESETS = {
    mode2: {
        label: 'Стандарт (Mode 2)',
        hint: 'Левый стик — газ и рысканье, правый — тангаж и крен. Xbox, DualShock, большинство USB-пультов.',
        map: {
            throttle: { axis: 1, sign: -1, absolute: true },
            yaw:      { axis: 0, sign: 1 },
            roll:     { axis: 2, sign: 1 },
            pitch:    { axis: 3, sign: -1 },
        },
    },
    dji: {
        label: 'DJI RC 2 / RC 3',
        hint: 'Раскладка джойстика DJI: переставленные местами оси и инвертированный газ. Если не подходит — откалибруйте.',
        map: {
            throttle: { axis: 0, sign: -1, absolute: true },
            yaw:      { axis: 1, sign: 1 },
            pitch:    { axis: 3, sign: -1 },
            roll:     { axis: 2, sign: 1 },
        },
    },
    swapped: {
        label: 'Стики наоборот',
        hint: 'Правый стик — газ и рысканье, левый — тангаж и крен (Mode 1 / нестандартные пульты).',
        map: {
            throttle: { axis: 3, sign: -1, absolute: true },
            yaw:      { axis: 2, sign: 1 },
            roll:     { axis: 1, sign: 1 },
            pitch:    { axis: 0, sign: -1 },
        },
    },
    custom: {
        label: 'Своя (из калибровки)',
        hint: 'Раскладка, которую определил мастер калибровки.',
        map: null,
    },
};

export const AXIS_ROLE_LABELS = {
    throttle: 'ГАЗ',
    yaw: 'РЫСКАНЬЕ',
    roll: 'КРЕН',
    pitch: 'ТАНГАЖ',
};

/** Шаги мастера калибровки: что просим сделать и в какую функцию пишем */
export const CALIBRATION_STEPS = [
    {
        role: 'throttle',
        title: 'ГАЗ',
        text: 'Отклоните стик газа ВВЕРХ до упора и держите',
        hint: 'Обычно это левый стик по вертикали',
    },
    {
        role: 'yaw',
        title: 'РЫСКАНЬЕ',
        text: 'Тем же стиком (или стиком газа) отклоните ВПРАВО до упора',
        hint: 'Горизонтальная ось левого стика',
    },
    {
        role: 'pitch',
        title: 'ТАНГАЖ',
        text: 'Отклоните второй стик ВВЕРХ до упора (нос вниз)',
        hint: 'Вертикальная ось правого стика',
    },
    {
        role: 'roll',
        title: 'КРЕН',
        text: 'Второй стик отклоните ВПРАВО до упора',
        hint: 'Горизонтальная ось правого стика',
    },
];

/** Найти пресет по сохранённой раскладке (для подсветки в настройках) */
export function matchPreset(map) {
    if (!map) return 'custom';
    for (const [id, preset] of Object.entries(AXIS_PRESETS)) {
        if (!preset.map) continue;
        const same = Object.keys(preset.map).every(role =>
            map[role] && map[role].axis === preset.map[role].axis && map[role].sign === preset.map[role].sign);
        if (same) return id;
    }
    return 'custom';
}

/** Проверка, что раскладка валидна (все 4 функции, оси 0..3, знак ±1) */
export function isValidAxisMap(map) {
    if (!map || typeof map !== 'object') return false;
    return ['throttle', 'yaw', 'pitch', 'roll'].every(role => {
        const e = map[role];
        return e && Number.isInteger(e.axis) && e.axis >= 0 && e.axis <= 7
            && (e.sign === 1 || e.sign === -1);
    });
}

/**
 * Прочитать сырые оси геймпада в каналы управления по раскладке.
 * Возвращает { roll, pitch, yaw, throttle } без сглаживания.
 */
export function readChannels(gp, map) {
    const a = gp.axes || [];
    const m = isValidAxisMap(map) ? map : DEFAULT_AXIS_MAP;
    const val = (role) => {
        const e = m[role];
        return (a[e.axis] ?? 0) * e.sign;
    };
    // Газ — абсолютный канал: обязательна мёртвая зона, иначе в покое
    // (дрожание ±0.05) дрон постоянно набирает или теряет высоту.
    const thr = m.throttle;
    const rawAxis = a[thr.axis] ?? 0;
    const DZ = 0.06;
    const adj = Math.abs(rawAxis) < DZ
        ? 0
        : (rawAxis - Math.sign(rawAxis) * DZ) / (1 - DZ);
    const rawThr = adj * thr.sign;                     // +1 = стик вверх
    const throttle = Math.max(0, Math.min(1, (rawThr + 1) / 2));
    return {
        roll: val('roll'),
        pitch: val('pitch'),
        yaw: val('yaw'),
        throttle,
    };
}
