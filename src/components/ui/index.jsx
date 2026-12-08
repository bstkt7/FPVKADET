import React from 'react';
import T from '../../styles/tokens.js';

export function Key({ children }) {
    return (
        <span style={{
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            minWidth: 38, height: 30, padding: '0 10px',
            background: 'linear-gradient(180deg, rgba(255,255,255,0.10), rgba(255,255,255,0.04))',
            border: '1px solid rgba(255,255,255,0.22)',
            borderBottom: '2px solid rgba(255,255,255,0.14)',
            borderRadius: 7,
            fontFamily: T.mono, fontSize: 13, color: '#f2f6f4',
            letterSpacing: 0.5, fontWeight: 600,
            boxShadow: '0 2px 10px rgba(0,0,0,0.35)',
        }}>{children}</span>
    );
}

export function Pill({ children, color = T.accent }) {
    const dimMap = {
        [T.accent]: T.accentDim,
        [T.blue]:   T.blueDim,
        [T.amber]:  T.amberDim,
    };
    return (
        <span style={{
            display: 'inline-flex', alignItems: 'center', gap: 7,
            padding: '4px 12px', borderRadius: 6,
            background: dimMap[color] || T.accentDim,
            border: `1px solid ${color}33`,
            fontFamily: T.mono, fontSize: 12.5, color,
        }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: color, flexShrink: 0 }} />
            {children}
        </span>
    );
}

export function SectionLabel({ children, color = T.accent }) {
    return (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 18 }}>
            <span style={{
                fontFamily: T.mono, fontSize: 11.5, color,
                letterSpacing: 3, textTransform: 'uppercase',
            }}>{children}</span>
            <div style={{ flex: 1, height: 1, background: `linear-gradient(to right, ${color}33, transparent)` }} />
        </div>
    );
}

export function Divider() {
    return <div style={{ height: 1, background: T.border, margin: '24px 0' }} />;
}

export function BindRow({ action, children }) {
    return (
        <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            marginBottom: 12, gap: 10,
        }}>
            <span style={{ fontFamily: T.sans, fontSize: 14, color: T.muted, flexShrink: 0 }}>{action}</span>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>{children}</div>
        </div>
    );
}
