// ── Метки карт, погоды и классов дронов ──────────────────────────────────────
// Единственный источник истины — используется и в UI (SettingsModal, StartScreen)

export const MAP_LABELS = {
    hangar:     'Ангар «Кадет» — тренировочный комплекс',
    open_field: 'Лесная трасса — виражи между сосен',
    city_run:   'Ночной город — неоновый кросс',
};

export const MAP_SHORT_LABELS = {
    hangar:     'Ангар',
    open_field: 'Лес',
    city_run:   'Ночной город',
};

export const WEATHER_LABELS = {
    clear: 'Ясно',
    rain:  'Дождь',
    snow:  'Снег',
};

export const DRONE_CLASS_LABELS = {
    tiny_whoop:   'Tiny Whoop',
    freestyle_5:  '5" Freestyle',
    heavy_sync:   'Heavy Sync',
};

/** Тип снаряда под дроном */
export const PAYLOAD_LABELS = {
    bomb:    'Сброс снаряда (прицел в виде GOV)',
    contact: 'Контактный взрыватель (щупы спереди)',
    none:    'Без снаряда',
};

export const PAYLOAD_SHORT_LABELS = {
    bomb:    'Сброс',
    contact: 'Контакт',
    none:    'Нет',
};

export const DRONE_MODE_LABELS = {
    angle: 'Angle — стабилизация + Alt Hold',
    sport: 'Sport — большие крены, высокая скорость',
    acro:  'Acro — полный ручной контроль',
};

export const FLIGHT_MODE_LABELS = {
    light:  'Лёгкий — быстрые реакции',
    medium: 'Средний — сбалансированный',
    heavy:  'Тяжёлый — плавный, медленный',
};

export const CONTROLLER_TYPE_LABELS = {
    gamepad: 'Геймпад (Xbox / DualShock)',
    fpv:     'FPV-пульт (Betaflight / Radiomaster)',
};

export const QUALITY_LABELS = {
    low:    'Низкое — цель 40–60 FPS',
    medium: 'Среднее',
    high:   'Высокое',
};
