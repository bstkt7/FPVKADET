/**
 * Раскладки целей. Координаты — смещение в метрах от точки старта дрона (SPAWN_POS).
 * При нулевом повороте дрон смотрит в -Z, значит «вперёд» = отрицательный z.
 *
 *  static : { kind:'static',  type, x, z, rot?, color? }      rot — поворот вокруг Y (рад)
 *  vehicle: { kind:'vehicle', type, path:[[x,z],...], speed?, loop?, turnRate?, color? }
 *           path из 2 точек + loop:true = ездит туда-сюда; из 4+ точек = по кругу
 *
 * type: 'car' | 'truck' | 'container' | 'crate'   (см. TARGET_TYPES в TargetManager.js)
 *
 * Ключ раскладки = engineConfig.map. Для карты без своей раскладки берётся default.
 */
export const TARGET_LAYOUTS = {
    default: [
        // ── стоят ──
        { kind: 'static', type: 'container', x: -25, z: -80, rot: 0.3 },
        { kind: 'static', type: 'car',       x: 12,  z: -60, rot: 0.4 },
        { kind: 'static', type: 'crate',     x: 30,  z: -100 },
        { kind: 'static', type: 'truck',     x: -40, z: -130, rot: Math.PI / 2 },

        // ── едут ──
        { kind: 'vehicle', type: 'car',   speed: 9,
          path: [[-60, -150], [60, -150], [60, -70], [-60, -70]] },       // по кругу
        { kind: 'vehicle', type: 'truck', speed: 5,
          path: [[-90, -40], [90, -40]] },                                // туда-сюда
        { kind: 'vehicle', type: 'car',   speed: 14,
          path: [[0, -200], [0, -20]] },
    ],

    // hangar: [ ... ],   // добавляй раскладки под свои карты
};

export function getTargetLayout(mapName) {
    return TARGET_LAYOUTS[mapName] ?? TARGET_LAYOUTS.default;
}
