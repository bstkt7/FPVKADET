import React from 'react';
import T from '../../styles/tokens.js';
import { Modal, ModalHeader } from '../ui/Modal.jsx';
import { Key, Pill, SectionLabel, Divider, BindRow } from '../ui/index.jsx';

// ── Карточка-раздел ───────────────────────────────────────────────────────────
function Card({ children, accent }) {
    return (
        <div style={{
            background: 'linear-gradient(180deg, rgba(255,255,255,0.05), rgba(255,255,255,0.02))',
            border: `1px solid ${T.border}`, borderRadius: 16,
            padding: 'clamp(16px, 2vh, 24px) clamp(16px, 1.6vw, 26px)',
            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.04)',
            borderTop: accent ? `2px solid ${accent}` : undefined,
        }}>{children}</div>
    );
}

export function InstructionModal({ onClose }) {
    return (
        <Modal onClose={onClose} maxWidth={940}>
            <ModalHeader title="Управление" subtitle="Flight Manual v1.1" onClose={onClose} />
            <div style={{
                padding: 'clamp(18px, 2.4vh, 28px) clamp(18px, 2vw, 36px)',
                display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16,
            }}>

                {/* Клавиатура */}
                <Card accent={T.accent}>
                    <SectionLabel color={T.accent}>Клавиатура</SectionLabel>
                    <BindRow action="Газ вверх / вниз"><Key>W</Key><Key>S</Key></BindRow>
                    <BindRow action="Рысканье (поворот)"><Key>A</Key><Key>D</Key></BindRow>
                    <BindRow action="Тангаж: нос вниз / вверх"><Key>↑</Key><Key>↓</Key></BindRow>
                    <BindRow action="Крен влево / вправо"><Key>←</Key><Key>→</Key></BindRow>
                    <Divider />
                    <BindRow action="Вид: FPV / GOV (камера вниз)"><Key>Tab</Key></BindRow>
                    <BindRow action="Режим: Angle / Sport / Acro"><Key>M</Key></BindRow>
                    <BindRow action="Бомба: зарядить / сбросить"><Key>N</Key></BindRow>
                    <BindRow action="Сменить тип снаряда"><Key>V</Key></BindRow>
                    <BindRow action="Рестарт после краша"><Key>R</Key></BindRow>
                </Card>

                {/* Геймпад */}
                <Card accent={T.blue}>
                    <SectionLabel color={T.blue}>Геймпад Xbox / DualShock — Mode 2</SectionLabel>
                    <BindRow action="Газ (высота)"><Pill color={T.blue}>Левый стик ↕</Pill></BindRow>
                    <BindRow action="Рысканье (поворот)"><Pill color={T.blue}>Левый стик ↔</Pill></BindRow>
                    <BindRow action="Тангаж (нос вниз/вверх)"><Pill color={T.blue}>Правый стик ↕</Pill></BindRow>
                    <BindRow action="Крен"><Pill color={T.blue}>Правый стик ↔</Pill></BindRow>
                    <Divider />
                    <BindRow action="Снаряд: взвести / сбросить"><Pill color={T.blue}>X / □</Pill></BindRow>
                    <BindRow action="Сменить тип снаряда"><Pill color={T.blue}>Y / △</Pill></BindRow>
                </Card>

                {/* Снаряд: два режима */}
                <Card accent="#ff7cc8">
                    <SectionLabel color="#ff7cc8">Снаряд: два режима ([V] — переключить)</SectionLabel>
                    <div style={{ fontFamily: T.sans, fontSize: 'clamp(12.5px, 0.88vw, 14.5px)', color: T.muted, lineHeight: 1.6, marginBottom: 14 }}>
                        <b style={{ color: '#ffd166' }}>Сброс.</b> N прицепляет снаряд под дрон, повторное N — сброс.
                        В виде «камера вниз» (<Key>Tab</Key>) включается прицел: считается точка падения,
                        на земле горит маркер, внизу — дистанция сброса.
                    </div>
                    <div style={{ fontFamily: T.sans, fontSize: 'clamp(12.5px, 0.88vw, 14.5px)', color: T.muted, lineHeight: 1.6 }}>
                        <b style={{ color: '#ff7cc8' }}>Контактный взрыватель.</b> Перед камерой выведены два
                        щупа-проволоки. Касание препятствия или земли замыкает цепь — снаряд подрывается
                        (так делают на настоящих FPV-дронах). N — взвести, повторное N — подрыв по команде.
                        После подрыва дрон выведен из строя.
                    </div>
                </Card>

                {/* FPV-пульт: раскладка как в коде (normalizeAxes, ветка fpv) */}
                <Card accent={T.amber}>
                    <SectionLabel color={T.amber}>FPV-пульт (режим «FPV-пульт»)</SectionLabel>
                    <BindRow action="Газ (Axis 2, инвертирован)"><Pill color={T.amber}>Левый стик ↕</Pill></BindRow>
                    <BindRow action="Рысканье (Axis 3)"><Pill color={T.amber}>Левый стик ↔</Pill></BindRow>
                    <BindRow action="Крен (Axis 0)"><Pill color={T.amber}>Правый стик ↔</Pill></BindRow>
                    <BindRow action="Тангаж (Axis 1, инвертирован)"><Pill color={T.amber}>Правый стик ↕</Pill></BindRow>
                    <Divider />
                    <BindRow action="Управление меню"><Pill color={T.amber}>Крестовина + A / B</Pill></BindRow>
                </Card>

                {/* Интерфейс с геймпада */}
                <Card accent="#b392f0">
                    <SectionLabel color="#b392f0">Интерфейс с геймпада</SectionLabel>
                    <BindRow action="Переход по меню и настройкам"><Pill color="#b392f0">Крестовина</Pill></BindRow>
                    <BindRow action="Нажать / выбрать"><Pill color="#b392f0">A</Pill></BindRow>
                    <BindRow action="Назад / закрыть окно"><Pill color="#b392f0">B</Pill></BindRow>
                    <Divider />
                    <SectionLabel color="#b392f0">В «Академии»</SectionLabel>
                    <BindRow action="Предыдущий / следующий урок"><Key>LB</Key><Key>RB</Key></BindRow>
                    <BindRow action="Попробовать самому / дальше"><Key>Y</Key></BindRow>
                </Card>

                {/* Мобильная версия и раскладка пульта */}
                <Card accent="#7ef9ff">
                    <SectionLabel color="#7ef9ff">Телефон, планшет и пульт</SectionLabel>
                    <div style={{ fontFamily: T.sans, fontSize: 'clamp(12.5px, 0.88vw, 14.5px)', color: T.muted, lineHeight: 1.6, marginBottom: 12 }}>
                        <b style={{ color: '#7ef9ff' }}>Мобильная версия.</b> На телефоне меню становится
                        одноколоночным, а в полёте появляются два сенсорных стика: левый — газ и рысканье,
                        правый — тангаж и крен. Газ держится там, где отпустили палец; кнопка «50 %» — висение.
                    </div>
                    <div style={{ fontFamily: T.sans, fontSize: 'clamp(12.5px, 0.88vw, 14.5px)', color: T.muted, lineHeight: 1.6 }}>
                        <b style={{ color: '#7ef9ff' }}>Если пульт путает оси</b> (часто у DJI RC 2/3):
                        Настройки → «Раскладка стиков» → пресет, а если не помогло — «Калибровка стиков»:
                        отклоняйте стики по подсказкам, программа сама определит оси и знаки.
                    </div>
                </Card>

                {/* Советы */}
                <Card>
                    <SectionLabel color={T.accent}>Как летать: коротко</SectionLabel>
                    {[
                        ['Висим',    'Газ ~50 % — дрон держит высоту'],
                        ['Вперёд',   'Правый стик вверх (нос вниз) + газ выше 50 %'],
                        ['Поворот',  'Рысканье + наклон = управляемый разворот'],
                        ['Посадка',  'Плавно снижай газ ниже 40 %'],
                        ['Angle',    'Авто-стабилизация и удержание высоты — для новичков'],
                        ['Sport',    'Крены до 80°, выше скорость, без удержания высоты'],
                        ['Acro',     'Полностью ручной режим — для трюков'],
                        ['M',        'Цикл режимов: Angle → Sport → Acro'],
                        ['N',        'Зарядить / сбросить бомбу'],
                    ].map(([k, v]) => (
                        <div key={k} style={{ marginBottom: 12, display: 'flex', gap: 12, alignItems: 'baseline' }}>
                            <span style={{ fontFamily: T.mono, fontSize: 'clamp(11.5px, 0.8vw, 13.5px)', color: T.accent, minWidth: 74, flexShrink: 0 }}>{k}</span>
                            <span style={{ fontFamily: T.sans, fontSize: 'clamp(12.5px, 0.88vw, 14.5px)', color: T.muted, lineHeight: 1.55 }}>{v}</span>
                        </div>
                    ))}
                </Card>
            </div>
            <div style={{
                padding: '14px clamp(18px, 2vw, 36px)', borderTop: `1px solid ${T.border}`,
                fontFamily: T.mono, fontSize: 'clamp(10px, 0.72vw, 12px)', color: 'rgba(255,255,255,0.34)', letterSpacing: 1,
            }}>
                ЗАКРЫТЬ: ESC ИЛИ КНОПКА B НА ГЕЙМПАДЕ
            </div>
        </Modal>
    );
}
