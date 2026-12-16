import React, { useState } from 'react';
import T from '../styles/tokens.js';
import { Key } from './ui/index.jsx';
import { StatusDot } from './GameOverlay.jsx';
import { DronePreview } from './DronePreview.jsx';
import {
    MAP_SHORT_LABELS,
    WEATHER_LABELS,
    DRONE_CLASS_LABELS,
    PAYLOAD_SHORT_LABELS
} from '../config/labels.js';
import menuBg from '../../background.png';

// ══════════════════════════════════════════════════════════════════════════════
//  FPV КАДЕТ — главное меню
//  Визуал: тёмный, строгий, один акцентный цвет.
//  Без тяжёлых фильтров, blur и постоянных анимаций.
// ══════════════════════════════════════════════════════════════════════════════

const ACCENT = T.accent || '#00e676';
const TEXT = '#f2f5f7';
const MUTED = 'rgba(242,245,247,0.52)';
const DIM = 'rgba(242,245,247,0.28)';
const LINE = 'rgba(255,255,255,0.10)';
const PANEL = 'rgba(5,8,12,0.78)';
const PANEL_SOFT = 'rgba(8,12,17,0.62)';

function Chip({ label, active, onClick, grow }) {
    return (
        <button
            onClick={onClick}
            style={{
                flex: grow ? 1 : '0 0 auto',
                minHeight: 38,
                minWidth: 0,
                padding: '0 13px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 3,
                cursor: 'pointer',
                border: `1px solid ${active ? 'rgba(0,230,118,0.72)' : LINE}`,
                borderLeft: `3px solid ${active ? ACCENT : 'transparent'}`,
                background: active ? 'rgba(0,230,118,0.085)' : 'rgba(255,255,255,0.035)',
                color: active ? TEXT : MUTED,
                fontFamily: T.sans,
                fontSize: 12.5,
                fontWeight: active ? 600 : 500,
                letterSpacing: 0.25,
                textAlign: 'center',
                transition: 'background 0.12s ease, border-color 0.12s ease, color 0.12s ease',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
            }}
            onMouseEnter={e => {
                if (!active) {
                    e.currentTarget.style.borderColor = 'rgba(255,255,255,0.22)';
                    e.currentTarget.style.color = TEXT;
                    e.currentTarget.style.background = 'rgba(255,255,255,0.06)';
                }
            }}
            onMouseLeave={e => {
                if (!active) {
                    e.currentTarget.style.borderColor = LINE;
                    e.currentTarget.style.color = MUTED;
                    e.currentTarget.style.background = 'rgba(255,255,255,0.035)';
                }
            }}
        >
            {label}
        </button>
    );
}

function Switch({ label, hint, value, onChange }) {
    return (
        <div
            data-nav
            role="button"
            title="Переключить (A на геймпаде)"
            onClick={onChange}
            style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 14,
                padding: '9px 0',
                cursor: 'pointer',
                borderBottom: `1px solid rgba(255,255,255,0.055)`,
            }}
        >
            <div style={{ minWidth: 0 }}>
                <div style={{
                    fontFamily: T.sans,
                    fontSize: 12.5,
                    color: value ? TEXT : MUTED,
                    fontWeight: 500,
                }}>
                    {label}
                </div>
                {hint && (
                    <div style={{
                        fontFamily: T.sans,
                        fontSize: 10.5,
                        color: DIM,
                        marginTop: 3,
                        lineHeight: 1.35,
                    }}>
                        {hint}
                    </div>
                )}
            </div>

            <div style={{
                width: 38,
                height: 20,
                borderRadius: 2,
                position: 'relative',
                flexShrink: 0,
                background: value ? 'rgba(0,230,118,0.16)' : 'rgba(255,255,255,0.055)',
                border: `1px solid ${value ? 'rgba(0,230,118,0.7)' : 'rgba(255,255,255,0.14)'}`,
            }}>
                <div style={{
                    position: 'absolute',
                    top: 3,
                    left: value ? 20 : 3,
                    width: 12,
                    height: 12,
                    borderRadius: 1,
                    background: value ? ACCENT : 'rgba(255,255,255,0.45)',
                }} />
            </div>
        </div>
    );
}

function Section({ title, children }) {
    return (
        <div style={{ marginBottom: 17 }}>
            <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: 9,
                marginBottom: 8,
                fontFamily: T.mono,
                fontSize: 9,
                color: 'rgba(255,255,255,0.46)',
                letterSpacing: 2.2,
            }}>
                <span>{title}</span>
                <span style={{
                    flex: 1,
                    height: 1,
                    background: 'linear-gradient(90deg, rgba(255,255,255,0.13), transparent)',
                }} />
            </div>
            {children}
        </div>
    );
}

function Panel({ children, style, className }) {
    return (
        <div
            className={className}
            style={{
                position: 'relative',
                background: PANEL,
                border: `1px solid ${LINE}`,
                borderRadius: 4,
                boxShadow: '0 18px 50px rgba(0,0,0,0.38), inset 0 1px 0 rgba(255,255,255,0.025)',
                ...style,
            }}
        >
            <div style={{
                position: 'absolute',
                top: -1,
                left: 14,
                width: 74,
                height: 2,
                background: ACCENT,
                opacity: 0.78,
            }} />
            {children}
        </div>
    );
}

function QuickConfigPanel({ settings, onChange }) {
    const droneEntries = Object.entries(DRONE_CLASS_LABELS);
    const mapEntries = Object.entries(MAP_SHORT_LABELS);
    const weatherEntries = Object.entries(WEATHER_LABELS);

    const weatherLabel = key => ({
        clear: '☀ ЯСНО',
        overcast: 'ОБЛАЧНО',
        rain: 'ДОЖДЬ',
        storm: 'ГРОЗА',
        snow: 'СНЕГ',
        fog: 'ТУМАН',
        night: 'НОЧЬ',
    })[key] || '';

    const mapLabel = key => ({
        hangar: 'АНГАР',
        open_field: 'ОТКРЫТОЕ ПОЛЕ',
        city_run: 'ГОРОД',
    })[key] || '';

    return (
        <Panel
            className="fpv-scroll"
            style={{
                padding: '20px 20px 16px',
                height: '100%',
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
                overflowY: 'auto',
            }}
        >
            <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: 9,
                marginBottom: 18,
                fontFamily: T.mono,
                fontSize: 10,
                color: ACCENT,
                letterSpacing: 2.4,
            }}>
                <span style={{
                    width: 6,
                    height: 6,
                    background: ACCENT,
                    boxShadow: `0 0 10px ${ACCENT}66`,
                }} />
                ПОЛЁТНАЯ КОНФИГУРАЦИЯ
            </div>

            <Section title="КЛАСС ДРОНА">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {droneEntries.map(([id, label]) => (
                        <Chip
                            key={id}
                            grow
                            label={label}
                            active={settings.droneClass === id}
                            onClick={() => {
                                onChange('droneClass', id);
                                onChange('pid', null);
                            }}
                        />
                    ))}
                </div>
            </Section>

            <Section title="РЕЖИМ ВИДА">
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                    <Chip
                        grow
                        label="FPV"
                        active={settings.cameraMode === 'fpv'}
                        onClick={() => onChange('cameraMode', 'fpv')}
                    />
                    <Chip
                        grow
                        label="GOV · ВНИЗ"
                        active={settings.cameraMode === 'gov'}
                        onClick={() => onChange('cameraMode', 'gov')}
                    />
                </div>
            </Section>

            <Section title="СНАРЯД">
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                    {Object.entries(PAYLOAD_SHORT_LABELS).map(([id, label]) => (
                        <Chip
                            key={id}
                            grow
                            label={label}
                            active={(settings.payload || 'bomb') === id}
                            onClick={() => onChange('payload', id)}
                        />
                    ))}
                </div>

                <div style={{
                    fontFamily: T.sans,
                    fontSize: 10.5,
                    color: DIM,
                    marginTop: 8,
                    lineHeight: 1.45,
                }}>
                    {settings.payload === 'contact'
                        ? 'Контактный вариант: касание препятствия замыкает цепь.'
                        : settings.payload === 'none'
                            ? 'Снаряд не установлен.'
                            : 'N — зарядить / сбросить. В GOV доступна точка падения.'}
                </div>
            </Section>

            <Section title="ТРАССА">
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {mapEntries.map(([id, label]) => (
                        <Chip
                            key={id}
                            label={`${mapLabel(id) || label}`}
                            active={settings.map === id}
                            onClick={() => onChange('map', id)}
                        />
                    ))}
                </div>
            </Section>

            <Section title="ПОГОДА">
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {weatherEntries.map(([id, label]) => (
                        <Chip
                            key={id}
                            label={weatherLabel(id) || label}
                            active={settings.weather === id}
                            onClick={() => onChange('weather', id)}
                        />
                    ))}
                </div>
            </Section>

            <Section title="ВИЗУАЛЬНЫЕ ЭФФЕКТЫ">
                <Switch
                    label="Виньетка"
                    hint="Затемнение краёв кадра"
                    value={settings.vignette}
                    onChange={() => onChange('vignette', !settings.vignette)}
                />
                <Switch
                    label="Хроматическая аберрация"
                    hint="RGB-сдвиг аналоговой камеры"
                    value={settings.chromatic}
                    onChange={() => onChange('chromatic', !settings.chromatic)}
                />
                <Switch
                    label="Помехи / глитч"
                    hint="Артефакты сигнала при повреждении"
                    value={settings.glitch}
                    onChange={() => onChange('glitch', !settings.glitch)}
                />
            </Section>

            <div style={{
                marginTop: 'auto',
                paddingTop: 5,
                fontFamily: T.mono,
                fontSize: 9,
                color: DIM,
                letterSpacing: 1.3,
            }}>
                {mapLabel(settings.map)}  /  {weatherLabel(settings.weather)}  /  {DRONE_CLASS_LABELS[settings.droneClass]}
            </div>
        </Panel>
    );
}

// ══════════════════════════════════════════════════════════════════════════════
//  START SCREEN
// ══════════════════════════════════════════════════════════════════════════════

export function StartScreen({
    settings,
    gpConnected,
    gpLabel,
    onStart,
    onStartDuo,
    onStartAcademy,
    onShowInstr,
    onShowSettings,
    onShowLeaderboard,
    onChange,
    isMobile = false
}) {
    const modeLabel =
        settings.droneMode === 'acro'
            ? 'ACRO'
            : settings.droneMode === 'sport'
                ? 'SPORT'
                : 'ANGLE';

    const [configOpen, setConfigOpen] = useState(false);

    const actionButton = (label, action) => (
        <button
            key={label}
            onClick={action}
            style={{
                minHeight: 46,
                padding: '0 16px',
                borderRadius: 3,
                border: `1px solid ${LINE}`,
                background: 'rgba(5,8,12,0.72)',
                color: MUTED,
                fontFamily: T.mono,
                fontSize: 11,
                fontWeight: 600,
                letterSpacing: 1.5,
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'background 0.12s ease, border-color 0.12s ease, color 0.12s ease',
            }}
            onMouseEnter={e => {
                e.currentTarget.style.color = TEXT;
                e.currentTarget.style.borderColor = 'rgba(255,255,255,0.26)';
                e.currentTarget.style.background = 'rgba(255,255,255,0.065)';
            }}
            onMouseLeave={e => {
                e.currentTarget.style.color = MUTED;
                e.currentTarget.style.borderColor = LINE;
                e.currentTarget.style.background = 'rgba(5,8,12,0.72)';
            }}
        >
            {label}
        </button>
    );

    return (
        <div style={{
            position: 'fixed',
            inset: 0,
            zIndex: 100,
            overflow: 'hidden',
            background: '#030508',
            fontFamily: T.sans,
        }}>
            {/* Скрытый скроллбар для панели конфигурации (прокрутка колесом/тачем работает) */}
            <style>{`
                .fpv-scroll {
                    scrollbar-width: none;
                    -ms-overflow-style: none;
                }
                .fpv-scroll::-webkit-scrollbar {
                    display: none;
                    width: 0;
                    height: 0;
                }
            `}</style>

            {/* Основное фото */}
            <img
                src={menuBg}
                alt=""
                onError={e => { e.currentTarget.style.display = 'none'; }}
                style={{
                    position: 'absolute',
                    inset: 0,
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    objectPosition: 'center',
                }}
            />

            {/* Строгая цветокоррекция фото */}
            <div style={{
                position: 'absolute',
                inset: 0,
                pointerEvents: 'none',
                background: isMobile
                    ? `linear-gradient(180deg,
                        rgba(2,5,9,0.93) 0%,
                        rgba(2,5,9,0.82) 42%,
                        rgba(2,5,9,0.92) 100%)`
                    : `
                    linear-gradient(90deg,
                        rgba(2,5,9,0.97) 0%,
                        rgba(2,5,9,0.90) 25%,
                        rgba(2,5,9,0.62) 46%,
                        rgba(2,5,9,0.18) 72%,
                        rgba(2,5,9,0.42) 100%),
                    linear-gradient(180deg,
                        rgba(2,5,9,0.30) 0%,
                        transparent 34%,
                        rgba(2,5,9,0.70) 100%)
                `,
            }} />

            {/* Почти монохромный слой */}
            <div style={{
                position: 'absolute',
                inset: 0,
                pointerEvents: 'none',
                background: 'rgba(0,0,0,0.15)',
                mixBlendMode: 'multiply',
            }} />

            {/* Тонкая техническая сетка */}
            <div style={{
                position: 'absolute',
                inset: 0,
                pointerEvents: 'none',
                opacity: 0.22,
                backgroundImage: `
                    linear-gradient(rgba(255,255,255,0.035) 1px, transparent 1px),
                    linear-gradient(90deg, rgba(255,255,255,0.035) 1px, transparent 1px)
                `,
                backgroundSize: '64px 64px',
                maskImage: 'linear-gradient(90deg, #000 0%, transparent 78%)',
                WebkitMaskImage: 'linear-gradient(90deg, #000 0%, transparent 78%)',
            }} />

            {/* Четыре тонких HUD-угла */}
            <div style={{
                position: 'absolute',
                inset: 18,
                pointerEvents: 'none',
                opacity: 0.48,
                background: `
                    linear-gradient(${ACCENT}, ${ACCENT}) left top / 42px 1px no-repeat,
                    linear-gradient(${ACCENT}, ${ACCENT}) left top / 1px 42px no-repeat,
                    linear-gradient(${ACCENT}, ${ACCENT}) right top / 42px 1px no-repeat,
                    linear-gradient(${ACCENT}, ${ACCENT}) right top / 1px 42px no-repeat,
                    linear-gradient(${ACCENT}, ${ACCENT}) left bottom / 42px 1px no-repeat,
                    linear-gradient(${ACCENT}, ${ACCENT}) left bottom / 1px 42px no-repeat,
                    linear-gradient(${ACCENT}, ${ACCENT}) right bottom / 42px 1px no-repeat,
                    linear-gradient(${ACCENT}, ${ACCENT}) right bottom / 1px 42px no-repeat
                `,
            }} />

            <div style={{
                position: 'relative',
                zIndex: 2,
                height: '100%',
                display: 'flex',
                flexDirection: isMobile ? 'column' : 'row',
                alignItems: isMobile ? 'stretch' : 'center',
                justifyContent: isMobile ? 'flex-start' : 'flex-start',
                gap: 'clamp(18px, 2.2vw, 34px)',
                padding: isMobile
                    ? '14px 14px 88px'
                    : 'clamp(22px, 4vh, 48px) clamp(24px, 4vw, 64px)',
                overflowY: isMobile ? 'auto' : 'visible',
                WebkitOverflowScrolling: 'touch',
                boxSizing: 'border-box',
            }}>
                {/* ЛЕВАЯ ПАНЕЛЬ */}
                <div style={{
                    width: isMobile ? '100%' : 'min(560px, 42vw)',
                    minWidth: isMobile ? 0 : 340,
                    maxHeight: '100%',
                    overflow: 'visible',
                    paddingRight: 3,
                    position: 'relative',
                }}>
                    <div style={{
                        fontFamily: T.mono,
                        fontSize: 9,
                        color: ACCENT,
                        letterSpacing: 3,
                        marginBottom: 13,
                    }}>
                        // FPV TRAINING SYSTEM
                    </div>

                    <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: isMobile ? 10 : 16,
                        marginBottom: 11,
                    }}>
                        {!isMobile && (
                            <img
                                src="/assets/images/logo2.png"
                                alt=""
                                style={{
                                    height: 'clamp(64px, 9vh, 112px)',
                                    filter: `drop-shadow(0 0 18px ${ACCENT}28)`,
                                }}
                                onError={e => { e.currentTarget.style.display = 'none'; }}
                            />
                        )}

                        <div>
                            <div style={{
                                fontFamily: T.mono,
                                fontWeight: 700,
                                fontSize: 'clamp(30px, 3.1vw, 50px)',
                                lineHeight: 0.95,
                                color: TEXT,
                                letterSpacing: 3,
                            }}>
                        <img
                            src="/assets/images/logo.png"
                            alt=""
                            style={{
                                height: isMobile ? 'clamp(56px, 14vw, 84px)' : 'clamp(64px, 9vh, 200px)',
                                filter: `drop-shadow(0 0 18px ${ACCENT}28)`,
                            }}
                            onError={e => { e.currentTarget.style.display = 'none'; }}
                        />
                            </div>

                            <div style={{
                                marginTop: 8,
                                fontFamily: T.mono,
                                fontSize: isMobile ? 9 : 10,
                                color: MUTED,
                                letterSpacing: isMobile ? 1.4 : 2,
                            }}>
                                СИМУЛЯТОР ПОЛЁТОВ · v0.5b
                            </div>
                        </div>
                    </div>

                    <div style={{
                        fontFamily: T.sans,
                        fontSize: 13.5,
                        color: MUTED,
                        lineHeight: 1.55,
                        maxWidth: 510,
                        marginBottom: 19,
                    }}>

                    </div>

                    {/* Статус */}
                    <div style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                        border: `1px solid ${LINE}`,
                        borderRadius: 3,
                        background: PANEL_SOFT,
                        marginBottom: 14,
                        overflow: 'hidden',
                    }}>
                        {[
                            { label: 'СИСТЕМА', value: 'ГОТОВО', color: ACCENT },
                            { label: 'КОНТРОЛЛЕР', value: gpLabel, color: gpConnected ? ACCENT : '#a0a7ae' },
                            { label: 'РЕЖИМ', value: modeLabel, color: ACCENT },
                        ].map(({ label, value, color }, i) => (
                            <div
                                key={label}
                                style={{
                                    minWidth: 0,
                                    padding: '10px 7px',
                                    borderLeft: i > 0 ? `1px solid ${LINE}` : 'none',
                                }}
                            >
                                <StatusDot label={label} value={value} color={color} />
                            </div>
                        ))}
                    </div>

                    {/* Основная кнопка */}
                    <button
                        onClick={onStart}
                        style={{
                            width: '100%',
                            minHeight: 'clamp(58px, 7.2vh, 72px)',
                            borderRadius: 3,
                            border: `1px solid ${ACCENT}`,
                            borderLeft: `5px solid ${ACCENT}`,
                            background: 'rgba(2,10,7,0.88)',
                            color: TEXT,
                            fontFamily: T.mono,
                            fontWeight: 700,
                            fontSize: 'clamp(16px, 1.35vw, 21px)',
                            letterSpacing: 3,
                            cursor: 'pointer',
                            textAlign: 'left',
                            padding: '0 22px',
                            boxShadow: `inset 0 0 30px rgba(0,230,118,0.035), 0 10px 35px rgba(0,0,0,0.28)`,
                            transition: 'background 0.12s ease, box-shadow 0.12s ease, color 0.12s ease',
                        }}
                        onMouseEnter={e => {
                            e.currentTarget.style.background = 'rgba(0,230,118,0.12)';
                            e.currentTarget.style.color = '#ffffff';
                            e.currentTarget.style.boxShadow = `inset 0 0 35px rgba(0,230,118,0.08), 0 12px 38px rgba(0,0,0,0.34)`;
                        }}
                        onMouseLeave={e => {
                            e.currentTarget.style.background = 'rgba(2,10,7,0.88)';
                            e.currentTarget.style.color = TEXT;
                            e.currentTarget.style.boxShadow = `inset 0 0 30px rgba(0,230,118,0.035), 0 10px 35px rgba(0,0,0,0.28)`;
                        }}
                    >
                        ▶&nbsp; ЗАПУСТИТЬ ПОЛЁТ
                    </button>

                    {/* Отдельный режим для двоих: вертикальный сплитскрин от
                        третьего лица, два DualShock и длинная трасса с
                        кольцами, окнами, стенами и боковыми ограничителями. */}
                    <button
                        onClick={onStartDuo}
                        title="Дуэль двух пилотов: сплитскрин от третьего лица и два DualShock"
                        style={{
                            width: '100%',
                            minHeight: 58,
                            marginTop: 8,
                            borderRadius: 3,
                            border: '1px solid rgba(255,180,74,0.65)',
                            borderLeft: '5px solid #ffb44a',
                            background: 'linear-gradient(90deg, rgba(8,30,46,0.92), rgba(38,27,14,0.90))',
                            color: TEXT,
                            fontFamily: T.mono,
                            fontWeight: 700,
                            cursor: 'pointer',
                            textAlign: 'left',
                            padding: '7px 16px 7px 16px',
                            boxShadow: 'inset 0 0 30px rgba(45,226,255,0.035), 0 10px 30px rgba(0,0,0,0.25)',
                            transition: 'background 0.12s ease, border-color 0.12s ease, box-shadow 0.12s ease',
                        }}
                        onMouseEnter={e => {
                            e.currentTarget.style.background = 'linear-gradient(90deg, rgba(20,62,86,0.98), rgba(68,46,20,0.95))';
                            e.currentTarget.style.borderColor = 'rgba(255,205,125,0.95)';
                            e.currentTarget.style.boxShadow = 'inset 0 0 36px rgba(45,226,255,0.08), 0 12px 34px rgba(0,0,0,0.32)';
                        }}
                        onMouseLeave={e => {
                            e.currentTarget.style.background = 'linear-gradient(90deg, rgba(8,30,46,0.92), rgba(38,27,14,0.90))';
                            e.currentTarget.style.borderColor = 'rgba(255,180,74,0.65)';
                            e.currentTarget.style.boxShadow = 'inset 0 0 30px rgba(45,226,255,0.035), 0 10px 30px rgba(0,0,0,0.25)';
                        }}
                    >
                        <span style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            minWidth: 0,
                        }}>
                            <span style={{ color: '#2de2ff', fontSize: 12 }}>02</span>
                            <span style={{ color: '#ffb44a', fontSize: 12, letterSpacing: 0 }}>★★</span>
                            <span style={{
                                fontSize: 'clamp(12px, 1vw, 15px)',
                                letterSpacing: 'clamp(0.8px, 0.12vw, 2px)',
                                whiteSpace: 'nowrap',
                            }}>
                                ДУЭЛЬ ДВУХ ПИЛОТОВ
                            </span>
                            {!isMobile && (
                                <span style={{
                                    marginLeft: 'auto',
                                    fontFamily: T.mono,
                                    fontSize: 8.5,
                                    fontWeight: 600,
                                    letterSpacing: 1.1,
                                    color: 'rgba(255,205,125,0.72)',
                                    whiteSpace: 'nowrap',
                                }}>
                                    2 DUALSHOCK
                                </span>
                            )}
                        </span>
                        <span style={{
                            display: 'block',
                            marginTop: 4,
                            paddingLeft: 20,
                            fontFamily: T.sans,
                            fontSize: 10.5,
                            fontWeight: 400,
                            letterSpacing: 0.15,
                            color: 'rgba(242,245,247,0.58)',
                        }}>
                            Сплитскрин от 3-го лица · длинная трасса с окнами, кольцами и стенами
                        </span>
                    </button>

                    {/* Академия — без жёлто-фиолетовой мешанины */}
                    <button
                        onClick={onStartAcademy}
                        style={{
                            width: '100%',
                            minHeight: 50,
                            marginTop: 8,
                            borderRadius: 3,
                            border: `1px solid ${LINE}`,
                            background: 'rgba(5,8,12,0.80)',
                            color: TEXT,
                            fontFamily: T.mono,
                            fontWeight: 600,
                            fontSize: 12,
                            letterSpacing: 1.5,
                            cursor: 'pointer',
                            textAlign: 'left',
                            padding: '0 18px',
                            transition: 'background 0.12s ease, border-color 0.12s ease',
                        }}
                        onMouseEnter={e => {
                            e.currentTarget.style.background = 'rgba(255,255,255,0.07)';
                            e.currentTarget.style.borderColor = 'rgba(255,255,255,0.25)';
                        }}
                        onMouseLeave={e => {
                            e.currentTarget.style.background = 'rgba(5,8,12,0.80)';
                            e.currentTarget.style.borderColor = LINE;
                        }}
                    >
                        <span style={{ color: ACCENT }}>03</span>
                        &nbsp;&nbsp; АКАДЕМИЯ — ОБУЧЕНИЕ ДЛЯ ДЕТЕЙ
                    </button>

                    {/* Вторичное меню — обычные прямоугольные пункты */}
                    <div style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                        gap: 6,
                        marginTop: 8,
                    }}>
                        {[
                            { label: 'ИНСТРУКЦИЯ', action: onShowInstr },
                            { label: 'НАСТРОЙКИ', action: onShowSettings },
                            { label: 'РЕКОРДЫ', action: onShowLeaderboard },
                            {
                                label: 'РЕДАКТОР',
                                action: () => window.open(
                                    `/map-editor.html?rings=1&map=${encodeURIComponent(settings.map)}`,
                                    '_blank'
                                ),
                            },
                        ].map(item => actionButton(item.label, item.action))}
                    </div>

                    {/* Полоска-переключатель конфигурации (на мобиле панель
                        выдвижная скрыта — там есть свой блок «НАСТРОЙКА ПОЛЁТА») */}
                    {!isMobile && (
                    <div
                        role="button"
                        onClick={() => setConfigOpen(v => !v)}
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            marginTop: 9,
                            marginBottom: 8,
                            padding: '7px 10px',
                            borderLeft: `2px solid ${ACCENT}`,
                            background: 'rgba(4,7,11,0.58)',
                            color: DIM,
                            fontFamily: T.mono,
                            fontSize: 8.5,
                            letterSpacing: 1.5,
                            cursor: 'pointer',
                        }}
                    >
                        <span>ПОЛЁТНАЯ КОНФИГУРАЦИЯ</span>
                        <span style={{ color: ACCENT }}>{configOpen ? '‹ СКРЫТЬ' : '› ОТКРЫТЬ'}</span>
                    </div>
                    )}

                    {/* Горячие клавиши */}
                    <Panel style={{
                        marginTop: 8,
                        padding: '12px 15px',
                        background: 'rgba(4,7,11,0.72)',
                    }}>
                        <div style={{
                            fontFamily: T.mono,
                            fontSize: 9,
                            color: DIM,
                            letterSpacing: 2,
                            marginBottom: 10,
                        }}>
                            УПРАВЛЕНИЕ В ПОЛЁТЕ
                        </div>

                        <div style={{
                            display: 'grid',
                            gridTemplateColumns: '1fr 1fr',
                            gap: '8px 14px',
                        }}>
                            {[
                                ['Tab', 'Вид: FPV / GOV'],
                                ['M', 'Режим: Angle / Sport / Acro'],
                                ['N', 'Бомба: зарядить / сбросить'],
                                ['R', 'Рестарт после краша'],
                            ].map(([key, value]) => (
                                <div key={key} style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 9,
                                    minWidth: 0,
                                }}>
                                    <Key>{key}</Key>
                                    <span style={{
                                        fontFamily: T.sans,
                                        fontSize: 11.5,
                                        color: MUTED,
                                        lineHeight: 1.3,
                                    }}>
                                        {value}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </Panel>
                </div>

                {/* Мобильная настройка полёта: обычный блок в колонке */}
                {isMobile && (
                    <div style={{ marginTop: 14 }}>
                        <button
                            onClick={() => setConfigOpen(v => !v)}
                            style={{
                                width: '100%', minHeight: 52, borderRadius: 10, cursor: 'pointer',
                                border: `1px solid ${configOpen ? ACCENT + '88' : LINE}`,
                                background: configOpen ? 'rgba(0,230,118,0.10)' : 'rgba(5,8,12,0.82)',
                                color: configOpen ? ACCENT : TEXT,
                                fontFamily: T.mono, fontSize: 12.5, fontWeight: 700, letterSpacing: 1.6,
                            }}
                        >{configOpen ? '▲ СКРЫТЬ НАСТРОЙКУ ПОЛЁТА' : '▼ НАСТРОЙКА ПОЛЁТА'}</button>
                        {configOpen && (
                            <div style={{ marginTop: 10 }}>
                                <QuickConfigPanel settings={settings} onChange={onChange} />
                            </div>
                        )}
                    </div>
                )}

                {/* Фото справа оставляем максимально открытым */}
                <div style={{
                    flex: 1,
                    minWidth: 0,
                    minHeight: 0,
                }} />

                {/* Выдвижная конфигурация: не участвует в раскладке страницы */}
                <div style={{
                    display: isMobile ? 'none' : 'block',
                    position: 'absolute',
                    left: 'clamp(24px, 4vw, 64px)',
                    top: '50%',
                    width: 'min(560px, 42vw)',
                    minWidth: 340,
                    height: 'min(78vh, 760px)',
                    maxHeight: 'calc(100vh - 80px)',
                    // Контейнер ВСЕГДА на месте (правее левой колонки), язычок не двигается.
                    transform: 'translate(calc(100% + 44px), -50%)',
                    zIndex: 5,
                    pointerEvents: 'none',
                }}>
                    {/* Язычок */}
                    <div style={{
                        position: 'absolute',
                        left: -34,
                        top: '50%',
                        transform: 'translateY(-50%)',
                        width: 34,
                        height: 96,
                        pointerEvents: 'auto',
                        zIndex: 2,
                    }}>
                        <button
                            type="button"
                            onClick={() => setConfigOpen(v => !v)}
                            aria-label={configOpen ? 'Скрыть полётную конфигурацию' : 'Открыть полётную конфигурацию'}
                            style={{
                                width: '100%',
                                height: '100%',
                                border: `1px solid ${LINE}`,
                                borderRight: 'none',
                                borderRadius: '3px 0 0 3px',
                                background: configOpen ? 'rgba(0,230,118,0.12)' : 'rgba(5,8,12,0.82)',
                                color: configOpen ? ACCENT : TEXT,
                                cursor: 'pointer',
                                fontFamily: T.mono,
                                fontSize: 24,
                                lineHeight: 1,
                                boxShadow: '0 12px 30px rgba(0,0,0,0.34)',
                            }}
                        >
                            {configOpen ? '‹' : '›'}
                        </button>
                    </div>

                    {/* Сама панель: показывается / прячется */}
                    <div style={{
                        height: '100%',
                        opacity: configOpen ? 1 : 0,
                        visibility: configOpen ? 'visible' : 'hidden',
                        transform: `translateX(${configOpen ? 0 : -24}px)`,
                        pointerEvents: configOpen ? 'auto' : 'none',
                        transition: `transform 0.2s ease, opacity 0.2s ease, visibility 0s linear ${configOpen ? '0s' : '0.2s'}`,
                    }}>
                        <QuickConfigPanel settings={settings} onChange={onChange} />
                    </div>
                </div>
            </div>

            {/* Лёгкий визуальный объект */}
            <div style={{
                display: isMobile ? 'none' : 'block',
                position: 'absolute',
                right: 'clamp(16px, 2vw, 34px)',
                bottom: 'clamp(18px, 2vh, 32px)',
                width: 'clamp(145px, 14vw, 225px)',
                height: 'clamp(145px, 14vw, 225px)',
                pointerEvents: 'none',
                zIndex: 2,
                opacity: 0.78,
            }}>
                <DronePreview />
            </div>

            {/* Нижняя строка */}
            <div style={{
                position: 'absolute',
                left: 'clamp(24px, 4vw, 64px)',
                right: 'clamp(24px, 4vw, 64px)',
                bottom: 12,
                zIndex: 3,
                display: 'flex',
                justifyContent: 'space-between',
                gap: 18,
                fontFamily: T.mono,
                fontSize: 8.5,
                color: DIM,
                letterSpacing: 1.2,
            }}>
                <span>ГБОУ ГККШИ ИМ. В. В. УСМАНОВА</span>
                <span>{isMobile ? 'СЕНСОРНЫЕ СТИКИ — В ПОЛЁТЕ' : 'КРЕСТОВИНА — МЕНЮ\u00a0\u00a0\u00a0 A — ВЫБОР'}</span>
            </div>
        </div>
    );
}
