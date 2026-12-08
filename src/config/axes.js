// ── Единый источник описания осей управления ─────────────────────────────────
// Используется и в боевом режиме (gamepad.js — схема стиков на экране),
// и в детской «Академии» (KidsAcademy.jsx), поэтому цвета и подписи совпадают.

export const AXIS_INFO = {
    throttle: {
        name: 'ГАЗ',
        en: 'THROTTLE',
        color: '#00e664',
        stick: 'L',
        dir: 'v',
        up: 'ВЫШЕ',
        down: 'НИЖЕ',
        hint: 'левый стик ↕ — высота полёта',
    },
    yaw: {
        name: 'РЫСКАНИЕ',
        en: 'YAW',
        color: '#b392f0',
        stick: 'L',
        dir: 'h',
        left: 'ВЛЕВО',
        right: 'ВПРАВО',
        hint: 'левый стик ↔ — поворот вокруг себя',
    },
    pitch: {
        name: 'ТАНГАЖ',
        en: 'PITCH',
        color: '#38b6ff',
        stick: 'R',
        dir: 'v',
        up: 'НОС ВНИЗ → ВПЕРЁД',
        down: 'НОС ВВЕРХ → НАЗАД',
        hint: 'правый стик ↕ — наклон носа',
    },
    roll: {
        name: 'КРЕН',
        en: 'ROLL',
        color: '#ff7cc8',
        stick: 'R',
        dir: 'h',
        left: 'ВЛЕВО',
        right: 'ВПРАВО',
        hint: 'правый стик ↔ — наклон в сторону',
    },
};

export default AXIS_INFO;
