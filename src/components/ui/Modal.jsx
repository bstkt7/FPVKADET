import React from 'react';
import T from '../../styles/tokens.js';

export function Modal({ onClose, children, maxWidth = 700 }) {
    return (
        <div
            style={{
                position: 'fixed', inset: 0, zIndex: 200,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: 'rgba(0,0,0,0.8)',
                backdropFilter: 'blur(8px)',
                animation: 'fadeIn 0.2s ease',
            }}
            onClick={onClose}
        >
            <div
                style={{
                    width: '100%', maxWidth,
                    maxHeight: '88vh', overflowY: 'auto',
                    margin: '0 20px',
                    background: '#0a0a0e',
                    border: `1px solid ${T.border}`,
                    borderTop: `1px solid ${T.borderHi}`,
                    borderRadius: 8,
                    boxShadow: '0 40px 120px rgba(0,0,0,0.9)',
                }}
                onClick={e => e.stopPropagation()}
            >
                {children}
            </div>
        </div>
    );
}

export function ModalHeader({ title, subtitle, onClose }) {
    return (
        <div style={{
            display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16,
            padding: 'clamp(22px, 3vh, 34px) clamp(22px, 2.4vw, 40px) clamp(18px, 2.4vh, 26px)',
            borderBottom: `1px solid ${T.border}`,
        }}>
            <div>
                <div style={{ fontFamily: T.mono, fontSize: 'clamp(10px, 0.75vw, 12.5px)', color: T.accent, letterSpacing: 3, marginBottom: 8, textTransform: 'uppercase' }}>
                    {subtitle}
                </div>
                <div style={{
                    fontFamily: T.mono, fontWeight: 700,
                    fontSize: 'clamp(22px, 1.9vw, 30px)', color: T.text, letterSpacing: 1.5,
                }}>
                    {title}
                </div>
            </div>
            <button
                onClick={onClose}
                data-nav-back
                title="Закрыть (Esc / B на геймпаде)"
                style={{
                    background: 'rgba(255,255,255,0.05)', border: `1px solid ${T.border}`, borderRadius: 10,
                    color: T.muted, fontFamily: T.mono, fontSize: 'clamp(12px, 0.85vw, 14px)', cursor: 'pointer',
                    padding: '11px 20px', flexShrink: 0, marginTop: 2, letterSpacing: 1.5,
                    transition: 'border-color 0.15s, color 0.15s, background 0.15s',
                }}
                onMouseEnter={e => { e.currentTarget.style.borderColor = T.faint; e.currentTarget.style.color = T.text; e.currentTarget.style.background = 'rgba(255,255,255,0.09)'; }}
                onMouseLeave={e => { e.currentTarget.style.borderColor = T.border; e.currentTarget.style.color = T.muted; e.currentTarget.style.background = 'rgba(255,255,255,0.05)'; }}
            >ESC</button>
        </div>
    );
}
