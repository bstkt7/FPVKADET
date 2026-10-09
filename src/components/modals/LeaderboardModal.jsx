import React, { useEffect, useState } from 'react';
import T from '../../styles/tokens.js';
import { Modal, ModalHeader } from '../ui/Modal.jsx';
import { MAP_LABELS, DRONE_CLASS_LABELS } from '../../config/labels.js';

function formatTime(ms) {
    const m = Math.floor(ms / 60000);
    const s = Math.floor((ms % 60000) / 1000);
    const cs = Math.floor((ms % 1000) / 10);
    return `${m > 0 ? m + ':' : ''}${String(s).padStart(m > 0 ? 2 : 1, '0')}.${String(cs).padStart(2, '0')}`;
}

export function LeaderboardModal({ mapName, onClose }) {
    const [records, setRecords] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    useEffect(() => {
        setLoading(true);
        fetch(`http://localhost:5000/api/leaderboard/${mapName}`)
            .then(res => {
                if (!res.ok) throw new Error('Ошибка связи с сервером');
                return res.json();
            })
            .then(data => {
                setRecords(data);
                setLoading(false);
            })
            .catch(err => {
                setError(err.message);
                setLoading(false);
            });
    }, [mapName]);

    return (
        <Modal onClose={onClose} maxWidth={760}>
            <ModalHeader title="Рекорды сервера" subtitle={`ТРАССА: ${MAP_LABELS[mapName]?.toUpperCase() || mapName}`} onClose={onClose} />
            <div style={{ padding: 'clamp(20px, 2.6vh, 30px) clamp(20px, 2vw, 34px)', minHeight: '340px' }}>
                {loading ? (
                    <div style={{ textAlign: 'center', padding: '70px 20px', color: T.muted, fontFamily: T.mono, fontSize: 15 }}>
                        <div style={{ marginBottom: 12 }}>Загрузка данных...</div>
                        <div style={{ fontSize: 12, opacity: 0.55 }}>Установка связи с сервером</div>
                    </div>
                ) : error ? (
                    <div style={{ textAlign: 'center', padding: '70px 20px', color: T.amber, fontFamily: T.mono, fontSize: 15 }}>
                        <div style={{ marginBottom: 12 }}>Нет подключения к серверу</div>
                        <div style={{ fontSize: 12.5, color: T.muted }}>Убедитесь, что backend запущен локально (порт 5000).</div>
                    </div>
                ) : records.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '70px 20px', color: T.muted, fontFamily: T.mono, fontSize: 15, lineHeight: 1.7 }}>
                        Здесь пока пусто.<br />Будьте первым, кто установит рекорд на этой трассе!
                    </div>
                ) : (
                    <div style={{ overflowX: 'auto' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: T.mono, fontSize: 'clamp(12.5px, 0.9vw, 14.5px)' }}>
                            <thead>
                                <tr style={{ color: T.muted, borderBottom: `1px solid ${T.border}` }}>
                                    <th style={{ textAlign: 'left', padding: '12px 8px', width: 44 }}>#</th>
                                    <th style={{ textAlign: 'left', padding: '12px 8px' }}>ПИЛОТ</th>
                                    <th style={{ textAlign: 'left', padding: '12px 8px' }}>КЛАСС</th>
                                    <th style={{ textAlign: 'right', padding: '12px 8px' }}>ВРЕМЯ</th>
                                </tr>
                            </thead>
                            <tbody>
                                {records.map((r, i) => (
                                    <tr key={r.id || i} style={{
                                        borderBottom: i === records.length - 1 ? 'none' : `1px solid rgba(255,255,255,0.05)`,
                                        color: i === 0 ? T.accent : i === 1 ? '#d6dee3' : i === 2 ? '#b87333' : T.text 
                                    }}>
                                        <td style={{ padding: '17px 8px', fontWeight: i < 3 ? 700 : 400 }}>{i + 1}</td>
                                        <td style={{ padding: '17px 8px', fontWeight: i === 0 ? 700 : 400 }}>{r.playerName}</td>
                                        <td style={{ padding: '17px 8px', color: T.muted, fontSize: 'clamp(11px, 0.78vw, 12.5px)' }}>
                                            {DRONE_CLASS_LABELS[r.droneClass]?.split('—')[0]?.trim() || r.droneClass}
                                        </td>
                                        <td style={{ padding: '17px 8px', textAlign: 'right', fontWeight: 700, fontSize: 'clamp(14px, 1vw, 17px)' }}>
                                            {formatTime(r.lapTimeMs)}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </Modal>
    );
}
