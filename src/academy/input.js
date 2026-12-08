// ══════════════════════════════════════════════════════════════════════════════
//  АКАДЕМИЯ FPV — ввод для практики
// ══════════════════════════════════════════════════════════════════════════════
//
//  Важно: академия НЕ опрашивает геймпад сама. Она берёт уже нормализованные
//  значения из общего модуля src/gamepad.js — того же, что использует боевой
//  полёт. Благодаря этому один и тот же геймпад (или FPV-пульт, или клавиатура)
//  работает в обоих режимах одинаково: с теми же мёртвыми зонами, экспонентой,
//  сглаживанием и с учётом настройки «Тип контроллера» (Mode 1 / Mode 2).
//
//  Соглашение по осям (как в реальном FPV, Mode 2):
//    throttle : 0..1     (0 — дрон на земле, 1 — полный газ)
//    yaw      : -1..1    (+ вправо / по часовой)
//    pitch    : -1..1    (+ нос ВНИЗ → полёт вперёд)
//    roll     : -1..1    (+ наклон вправо)
//
//  Клавиатура (её тоже считает gamepad.js): W/S — газ, A/D — поворот,
//  ↑/↓ — тангаж, ←/→ — крен.
// ══════════════════════════════════════════════════════════════════════════════

import { gamepadState, setControllerType, resetKeyboardThrottle } from '../gamepad.js';

let _layout = 'gamepad';   // какой расклад используется: 'gamepad' (Mode 2) | 'fpv' (Mode 1)

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export class AcademyInput {
    constructor() {
        this.value = { throttle: 0, yaw: 0, pitch: 0, roll: 0 };
        this.invertPitch = false;
        this.gamepad = false;
        this.padName = 'КЛАВИАТУРА';
    }

    /** Настройка «инвертировать тангаж» из настроек игры */
    setInvertPitch(v) { this.invertPitch = !!v; }

    /** Пересчитать состояние ввода (dt не нужен — сглаживание делает gamepad.js) */
    update() {
        const v = this.value;
        this.gamepad = !!gamepadState.connected;
        this.padName = this.gamepad
            ? `${AcademyInput.padLabel(gamepadState.type, gamepadState.id)} · ${_layout === 'fpv' ? 'MODE 1' : 'MODE 2'}`
            : 'КЛАВИАТУРА · WASD + СТРЕЛКИ';

        v.throttle = clamp(gamepadState.throttle || 0, 0, 1);
        v.yaw = clamp(gamepadState.yaw || 0, -1, 1);
        v.roll = clamp(gamepadState.roll || 0, -1, 1);
        v.pitch = clamp(gamepadState.pitch || 0, -1, 1) * (this.invertPitch ? -1 : 1);
        return v;
    }

    /** Сброс стиков и клавиатурного газа (при смене урока/фазы) */
    reset() {
        this.value.yaw = 0;
        this.value.pitch = 0;
        this.value.roll = 0;
        this.value.throttle = 0;
        resetKeyboardThrottle();
    }

    dispose() { /* своих слушателей у академии больше нет */ }

    static padLabel(type, id) {
        if (type === 'xbox') return 'XBOX';
        if (type === 'dualshock') return 'DUALSHOCK';
        const s = (id || '').toLowerCase();
        if (s.includes('radiomaster') || s.includes('betafpv') || s.includes('frsky')
            || s.includes('taranis') || s.includes('opentx') || s.includes('jumper')) return 'ПУЛЬТ FPV';
        return 'ГЕЙМПАД';
    }
}

/**
 * Сообщить общий тип контроллера (настройка игры) — чтобы академия летала
 * ровно так же, как боевой режим.
 */
export function setAcademyControllerType(type) {
    _layout = type === 'fpv' ? 'fpv' : 'gamepad';
    setControllerType(_layout);
}
