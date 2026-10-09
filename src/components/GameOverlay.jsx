import React, { useState } from 'react';
import T from '../styles/tokens.js';

export function StatusDot({ label, value, color }) {
    return (
        <div style={{ flex: 1, textAlign: 'center' }}>
            <div style={{ fontFamily: T.mono, fontSize: 'clamp(9.5px, 0.68vw, 12px)', color: T.muted, letterSpacing: 1.8, marginBottom: 6 }}>{label}</div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                <span style={{
                    width: 7, height: 7, borderRadius: '50%', background: color,
                    boxShadow: `0 0 10px ${color}`,
                    animation: 'pulse-dot 2s ease-in-out infinite',
                }} />
                <span style={{ fontFamily: T.mono, fontSize: 'clamp(12px, 0.9vw, 15px)', color, fontWeight: 600 }}>{value}</span>
            </div>
        </div>
    );
}

export function InGameButtons({ onShowInstr, onShowSettings, onExit }) {
    const [hovered, setHovered] = useState(null);
    const buttons = [
        { id: 'instr',    label: 'ИНСТРУКЦИЯ', color: T.blue,   bg: T.blueDim },
        { id: 'settings', label: 'НАСТРОЙКИ',  color: T.amber,  bg: T.amberDim },
        { id: 'exit',     label: 'ВЫХОД',       color: T.red,    bg: 'rgba(255,60,60,0.08)' },
    ];
    const handlers = { instr: onShowInstr, settings: onShowSettings, exit: onExit };
    return (
        <div style={{
            position: 'fixed', top: 18, right: 26,
            zIndex: 150, display: 'flex', gap: 10, pointerEvents: 'auto',
        }}>
            {buttons.map(btn => (
                <button
                    key={btn.id}
                    onClick={handlers[btn.id]}
                    onMouseEnter={() => setHovered(btn.id)}
                    onMouseLeave={() => setHovered(null)}
                    style={{
                        padding: '11px 20px', borderRadius: 10,
                        border: `1px solid ${btn.color}${hovered === btn.id ? '77' : '33'}`,
                        background: hovered === btn.id ? btn.bg : 'rgba(6,10,16,0.72)',
                        backdropFilter: 'blur(14px)',
                        color: btn.color, fontFamily: T.mono, fontSize: 'clamp(11px, 0.8vw, 13.5px)',
                        letterSpacing: 1.5, fontWeight: 600, cursor: 'pointer',
                        transition: 'all 0.15s',
                        transform: hovered === btn.id ? 'translateY(-2px)' : 'none',
                        boxShadow: hovered === btn.id ? `0 10px 26px ${btn.color}22` : '0 6px 18px rgba(0,0,0,0.35)',
                    }}
                >{btn.label}</button>
            ))}
        </div>
    );
}
