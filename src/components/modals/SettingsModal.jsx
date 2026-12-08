import React from 'react';
import T from '../../styles/tokens.js';
import { Modal, ModalHeader } from '../ui/Modal.jsx';
import { SectionLabel, Divider } from '../ui/index.jsx';
import { DRONE_CLASSES } from '../../physics.js';
import {
    MAP_LABELS, WEATHER_LABELS,
    DRONE_MODE_LABELS, FLIGHT_MODE_LABELS,
    CONTROLLER_TYPE_LABELS, QUALITY_LABELS, PAYLOAD_LABELS,
} from '../../config/labels.js';
import { AXIS_PRESETS, matchPreset } from '../../config/controlMap.js';

// ── Внутренние подкомпоненты ──────────────────────────────────────────────────

function SelectRow({ label, hint, value, name, options, onChange }) {
    return (
        <div style={{ marginBottom: 24 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, marginBottom: 10 }}>
                <span style={{ fontFamily: T.mono, fontSize: 'clamp(12px, 0.85vw, 14px)', color: T.text, letterSpacing: 0.8 }}>{label}</span>
                {hint && <span style={{ fontFamily: T.sans, fontSize: 'clamp(11px, 0.78vw, 13px)', color: T.muted }}>{hint}</span>}
            </div>
            <select
                value={value}
                onChange={e => onChange(name, e.target.value)}
                style={{
                    width: '100%', padding: '13px 44px 13px 16px', borderRadius: 10,
                    border: `1px solid ${T.border}`,
                    background: 'rgba(0,0,0,0.45)',
                    color: T.text, fontFamily: T.mono, fontSize: 'clamp(12.5px, 0.88vw, 14.5px)',
                    outline: 'none', cursor: 'pointer', transition: 'border-color 0.15s',
                }}
                onFocus={e  => e.target.style.borderColor = T.borderHi}
                onBlur={e   => e.target.style.borderColor = T.border}
            >
                {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
        </div>
    );
}

function SliderRow({ label, value, name, min, max, step = 1, fmt = v => v, onChange }) {
    return (
        <div style={{ marginBottom: 24 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 14 }}>
                <span style={{ fontFamily: T.mono, fontSize: 'clamp(12px, 0.85vw, 14px)', color: T.text, letterSpacing: 0.8 }}>{label}</span>
                <span style={{ fontFamily: T.mono, fontSize: 'clamp(12px, 0.85vw, 14px)', color: T.accent, fontWeight: 600 }}>{fmt(value)}</span>
            </div>
            <input type="range" min={min} max={max} step={step} value={value}
                onChange={e => onChange(name, Number(e.target.value))}
            />
        </div>
    );
}

function ToggleRow({ label, hint, value, name, onChange }) {
    return (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, marginBottom: 22 }}>
            <div>
                <div style={{ fontFamily: T.mono, fontSize: 'clamp(12px, 0.85vw, 14px)', color: T.text, letterSpacing: 0.8, marginBottom: 4 }}>{label}</div>
                {hint && <div style={{ fontFamily: T.sans, fontSize: 'clamp(11.5px, 0.8vw, 13.5px)', color: T.muted }}>{hint}</div>}
            </div>
            <div
                data-nav
                role="button"
                title="Переключить (A на геймпаде)"
                onClick={() => onChange(name, !value)}
                style={{
                    width: 48, height: 28, borderRadius: 14, cursor: 'pointer', position: 'relative', flexShrink: 0,
                    background: value ? T.accent : 'rgba(255,255,255,0.10)',
                    border: `1px solid ${value ? T.accent + 'aa' : T.border}`,
                    transition: 'background 0.2s',
                    boxShadow: value ? `0 0 18px ${T.accent}44` : 'none',
                }}
            >
                <div style={{
                    position: 'absolute', top: 3, left: value ? 23 : 3,
                    width: 20, height: 20, borderRadius: '50%',
                    background: value ? '#04140a' : 'rgba(255,255,255,0.6)',
                    transition: 'left 0.2s',
                }} />
            </div>
        </div>
    );
}

function TextRow({ label, hint, value, name, onChange, maxLength }) {
    return (
        <div style={{ marginBottom: 24 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, marginBottom: 10 }}>
                <span style={{ fontFamily: T.mono, fontSize: 'clamp(12px, 0.85vw, 14px)', color: T.text, letterSpacing: 0.8 }}>{label}</span>
                {hint && <span style={{ fontFamily: T.sans, fontSize: 'clamp(11px, 0.78vw, 13px)', color: T.muted }}>{hint}</span>}
            </div>
            <input
                type="text"
                value={value || ''}
                maxLength={maxLength || 20}
                onChange={e => onChange(name, e.target.value)}
                style={{
                    width: '100%', padding: '13px 16px', borderRadius: 10,
                    border: `1px solid ${T.border}`,
                    background: 'rgba(0,0,0,0.45)',
                    color: T.text, fontFamily: T.mono, fontSize: 'clamp(12.5px, 0.88vw, 14.5px)', outline: 'none',
                    transition: 'border-color 0.15s',
                }}
                onFocus={e  => e.target.style.borderColor = T.accent}
                onBlur={e   => e.target.style.borderColor = T.border}
            />
        </div>
    );
}

// ── PID секция — читает defaultPID напрямую из DRONE_CLASSES ─────────────────
function PidSection({ settings, onChange }) {
    const cls = DRONE_CLASSES[settings.droneClass] || DRONE_CLASSES['freestyle_5'];
    const defaults = cls.defaultPID;
    const current  = (settings.pid && settings.pid._fromClass === settings.droneClass)
        ? settings.pid
        : { ...defaults, _fromClass: settings.droneClass };

    const pidFields = [
        { key: 'pP', label: 'Pitch P', min: 0.01, max: 0.50, step: 0.01 },
        { key: 'pI', label: 'Pitch I', min: 0.001, max: 0.10, step: 0.001 },
        { key: 'pD', label: 'Pitch D', min: 0.01, max: 1.20, step: 0.01 },
        { key: 'rP', label: 'Roll P',  min: 0.01, max: 0.50, step: 0.01 },
        { key: 'rD', label: 'Roll D',  min: 0.01, max: 1.20, step: 0.01 },
        { key: 'yP', label: 'Yaw P',   min: 0.01, max: 0.40, step: 0.01 },
    ];

    return (
        <>
            {pidFields.map(({ key, label, min, max, step }) => (
                <div key={key} style={{ marginBottom: 20 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 12 }}>
                        <span style={{ fontFamily: T.mono, fontSize: 'clamp(11.5px, 0.82vw, 13.5px)', color: T.text, letterSpacing: 0.8 }}>{label}</span>
                        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                            <span style={{ fontFamily: T.mono, fontSize: 'clamp(10.5px, 0.72vw, 12px)', color: T.muted }}>
                                def: {defaults[key].toFixed(key === 'pI' ? 3 : 2)}
                            </span>
                            <span style={{ fontFamily: T.mono, fontSize: 'clamp(11.5px, 0.82vw, 13.5px)', color: T.blue, fontWeight: 600 }}>
                                {(current[key] || defaults[key]).toFixed(key === 'pI' ? 3 : 2)}
                            </span>
                        </div>
                    </div>
                    <input type="range" min={min} max={max} step={step}
                        value={current[key] || defaults[key]}
                        onChange={e => {
                            const newPid = { ...current, [key]: Number(e.target.value), _fromClass: settings.droneClass };
                            onChange('pid', newPid);
                        }}
                    />
                </div>
            ))}
            <button
                onClick={() => onChange('pid', null)}
                style={{
                    marginBottom: 4, padding: '11px 20px', borderRadius: 10,
                    border: `1px solid ${T.border}`, background: 'rgba(255,255,255,0.04)',
                    color: T.muted, fontFamily: T.mono, fontSize: 'clamp(11.5px, 0.82vw, 13.5px)', letterSpacing: 1,
                    cursor: 'pointer', transition: 'all 0.15s',
                }}
                onMouseEnter={e => { e.currentTarget.style.borderColor = T.amber + '66'; e.currentTarget.style.color = T.amber; }}
                onMouseLeave={e => { e.currentTarget.style.borderColor = T.border; e.currentTarget.style.color = T.muted; }}
            >СБРОСИТЬ К ДЕФОЛТУ</button>
        </>
    );
}

// ── Раскладка стиков: пресеты + мастер калибровки ────────────────────────────
function AxisLayoutSection({ settings, onChange, onOpenCalibration }) {
    const presetId = settings.axisMap ? matchPreset(settings.axisMap) : 'auto';

    const setPreset = (id) => {
        if (id === 'auto') onChange('axisMap', null);
        else if (id === 'custom') return;                 // своя — только из калибровки
        else onChange('axisMap', AXIS_PRESETS[id].map);
    };

    return (
        <>
            <SelectRow
                label="РАСКЛАДКА СТИКОВ"
                hint="если оси перепутаны (DJI и др.)"
                name="axisLayout"
                value={presetId}
                onChange={(_, v) => setPreset(v)}
                options={[
                    ['auto', 'Авто — стандартный геймпад'],
                    ['mode2', 'Стандарт (Mode 2)'],
                    ['dji', 'DJI RC 2 / RC 3'],
                    ['swapped', 'Стики наоборот (Mode 1)'],
                    ['custom', 'Своя (из калибровки)'],
                ]}
            />
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 24, flexWrap: 'wrap' }}>
                <button
                    onClick={onOpenCalibration}
                    style={{
                        padding: '13px 20px', borderRadius: 10, cursor: 'pointer',
                        border: `1px solid ${T.accent}55`,
                        background: 'rgba(0,230,100,0.10)',
                        color: T.accent, fontFamily: T.mono, fontSize: 'clamp(12px, 0.85vw, 14px)',
                        fontWeight: 700, letterSpacing: 1.2,
                    }}
                >🎯 КАЛИБРОВКА СТИКОВ</button>
                <span style={{ fontFamily: T.sans, fontSize: 'clamp(11.5px, 0.8vw, 13px)', color: T.muted }}>
                    {settings.axisMap
                        ? (presetId === 'custom' ? 'Применена своя раскладка' : 'Применён пресет')
                        : 'Раскладка по умолчанию (Mode 2)'}
                </span>
            </div>
        </>
    );
}

// ── SettingsModal ─────────────────────────────────────────────────────────────
export function SettingsModal({ settings, onChange, onClose, onOpenCalibration }) {
    const { invertPitch, flightMode, controllerType, fov, sensitivity, groundFriction } = settings;

    const droneClasses = Object.entries(DRONE_CLASSES).map(([id, cls]) => ({
        id,
        name:  cls.label,
        size:  cls.desc,
        color: id === 'tiny_whoop' ? T.blue : id === 'heavy_sync' ? T.amber : T.accent,
    }));

    return (
        <Modal onClose={onClose} maxWidth={760}>
            <ModalHeader title="Настройки" subtitle="Конфигурация" onClose={onClose} />
            <div style={{ padding: 'clamp(20px, 2.6vh, 32px) clamp(22px, 2.4vw, 40px)' }}>

                <SectionLabel>Профиль игрока</SectionLabel>
                <TextRow label="ИМЯ ПИЛОТА (НИКНЕЙМ)" name="playerName" value={settings.playerName} onChange={onChange} maxLength={16} hint="Будет видно в рекордах" />

                <Divider />
                <SectionLabel>Управление</SectionLabel>
                <SelectRow label="ТИП КОНТРОЛЛЕРА" name="controllerType" value={controllerType}
                    onChange={onChange}
                    options={Object.entries(CONTROLLER_TYPE_LABELS)}
                />
                <SelectRow label="РЕЖИМ ДРОНА" hint="[M] в игре" name="droneMode" value={settings.droneMode}
                    onChange={onChange}
                    options={Object.entries(DRONE_MODE_LABELS)}
                />
                <SelectRow label="РЕЖИМ ПОЛЁТА" hint="Чувствительность" name="flightMode" value={flightMode}
                    onChange={onChange}
                    options={Object.entries(FLIGHT_MODE_LABELS)}
                />
                <ToggleRow label="ИНВЕРТ ТАНГАЖА" hint="Инвертировать ось Pitch" name="invertPitch" value={invertPitch} onChange={onChange} />
                <SelectRow label="СНАРЯД" hint="[V] в игре, [N] — взвести/сбросить" name="payload" value={settings.payload || 'bomb'}
                    onChange={onChange}
                    options={Object.entries(PAYLOAD_LABELS)}
                />
                <AxisLayoutSection
                    settings={settings}
                    onChange={onChange}
                    onOpenCalibration={onOpenCalibration}
                />

                <Divider />
                <SectionLabel color={T.amber}>Класс дрона</SectionLabel>

                {droneClasses.map(dc => {
                    const active = settings.droneClass === dc.id;
                    return (
                        <div
                            key={dc.id}
                            data-nav
                            role="button"
                            title="Выбрать (A на геймпаде)"
                            onClick={() => { onChange('droneClass', dc.id); onChange('pid', null); }}
                            style={{
                                marginBottom: 10, padding: 'clamp(12px, 1.6vh, 18px) clamp(14px, 1.3vw, 22px)',
                                borderRadius: 12, cursor: 'pointer',
                                border: `1px solid ${active ? dc.color + '77' : T.border}`,
                                background: active ? dc.color + '12' : T.surface,
                                transition: 'all 0.15s',
                            }}
                        >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 5 }}>
                                <span style={{ fontFamily: T.mono, fontSize: 'clamp(13px, 0.9vw, 15px)', fontWeight: 600, color: active ? dc.color : T.text }}>{dc.name}</span>
                                <span style={{ fontFamily: T.mono, fontSize: 'clamp(11px, 0.75vw, 12.5px)', color: T.muted }}>{dc.size.split('—')[0].trim()}</span>
                            </div>
                            <div style={{ fontFamily: T.sans, fontSize: 'clamp(12px, 0.85vw, 14px)', color: T.muted }}>{dc.size.split('—').slice(1).join('—').trim()}</div>
                        </div>
                    );
                })}

                <Divider />
                <SectionLabel color={T.blue}>PID-регуляторы</SectionLabel>
                <div style={{ fontFamily: T.sans, fontSize: 'clamp(12px, 0.85vw, 14px)', color: T.muted, marginBottom: 18, lineHeight: 1.6 }}>
                    Настройка как в Betaflight. По умолчанию — значения выбранного класса.
                </div>
                <PidSection settings={settings} onChange={onChange} />

                <Divider />
                <SectionLabel>Камера</SectionLabel>
                <SliderRow label="ПОЛЕ ЗРЕНИЯ (FOV)" name="fov" value={fov} min={60} max={120} step={5} fmt={v => `${v}°`} onChange={onChange} />
                <SliderRow label="ЧУВСТВИТЕЛЬНОСТЬ" name="sensitivity" value={sensitivity} min={1} max={10} fmt={v => `${v}/10`} onChange={onChange} />

                <Divider />
                <SectionLabel>Физика</SectionLabel>
                <SliderRow label="ТРЕНИЕ ЗЕМЛИ" name="groundFriction" value={groundFriction} min={1} max={10} fmt={v => `${v}/10`} onChange={onChange} />
                <SelectRow label="КАЧЕСТВО ГРАФИКИ" name="quality" value={settings.quality}
                    onChange={onChange}
                    options={Object.entries(QUALITY_LABELS)}
                />

                <Divider />
                <SectionLabel>Карта и погода</SectionLabel>
                <SelectRow label="ТРАССА" name="map" value={settings.map}
                    onChange={onChange}
                    options={Object.entries(MAP_LABELS)}
                />
                <SelectRow label="ПОГОДА" name="weather" value={settings.weather}
                    onChange={onChange}
                    options={Object.entries(WEATHER_LABELS)}
                />

                <Divider />
                <SectionLabel>Визуальные эффекты</SectionLabel>
                <ToggleRow label="ВИНЬЕТКА"               hint="Затемнение краёв экрана"   name="vignette"  value={settings.vignette}  onChange={onChange} />
                <ToggleRow label="ХРОМАТИЧЕСКАЯ АБЕРРАЦИЯ" hint="RGB-сдвиг по краям"         name="chromatic" value={settings.chromatic} onChange={onChange} />
                <ToggleRow label="ПОМЕХИ / ГЛИТЧ"          hint="Случайные артефакты сигнала" name="glitch"    value={settings.glitch}    onChange={onChange} />

                <button
                    onClick={onClose}
                    style={{
                        width: '100%', marginTop: 8, padding: '17px 0', borderRadius: 12, border: 'none',
                        background: `linear-gradient(135deg, ${T.accent}, #00b356)`, color: '#04140a',
                        fontFamily: T.mono, fontSize: 'clamp(13px, 0.95vw, 16px)', fontWeight: 700,
                        cursor: 'pointer', letterSpacing: 3,
                        transition: 'opacity 0.15s, transform 0.15s',
                        boxShadow: '0 12px 34px rgba(0,230,100,0.28)',
                    }}
                    onMouseEnter={e => { e.target.style.opacity = '0.9'; e.target.style.transform = 'translateY(-1px)'; }}
                    onMouseLeave={e => { e.target.style.opacity = '1'; e.target.style.transform = 'none'; }}
                >ПРИМЕНИТЬ</button>
            </div>
        </Modal>
    );
}
