// ══════════════════════════════════════════════════════════════════════════════
//  devChecks.js — быстрая самопроверка сцены в браузере (только в dev-режиме)
// ══════════════════════════════════════════════════════════════════════════════
//
//  Зачем: после больших правок карт, колец и рендера полезно за секунду увидеть
//  в консоли, что всё собралось и загрузилось, а не искать проблему глазами.
//  Модуль НЕ влияет на игру: печатает один отчёт и отключается.
//
//  Запускается один раз через ~1.5 с после старта полёта (когда уже есть первый
//  отрендеренный кадр и, как правило, загрузилась модель дрона).
// ══════════════════════════════════════════════════════════════════════════════

import { MAP_LABELS } from './config/labels.js';

let reported = false;

const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * @param {object} ctx
 * @param {THREE.Scene} ctx.scene
 * @param {Array} ctx.colliders
 * @param {Array} ctx.gateObjects
 * @param {object} ctx.raceManager
 * @param {THREE.WebGLRenderer} ctx.renderer
 * @param {boolean} ctx.droneReady  загрузилась ли модель дрона (есть меши)
 */
export function runDevChecks({ scene, colliders, gateObjects, raceManager, renderer, droneReady }) {
    if (reported) return;
    reported = true;

    const problems = [];
    const lines = [];

    // ── Карта и трасса ────────────────────────────────────────────────────────
    const map = scene?.userData?.map || '?';
    const mapLabel = MAP_LABELS[map];
    if (!mapLabel) problems.push(`карта "${map}" отсутствует в MAP_LABELS — в UI будет пустой список`);
    lines.push(`карта: ${map}${mapLabel ? ` (${mapLabel})` : ''}, качество: ${scene?.userData?.quality || '?'}`);

    if (!Array.isArray(gateObjects) || gateObjects.length < 2) {
        problems.push(`колец: ${gateObjects?.length ?? 0} — для гонки нужно минимум 2`);
    } else {
        let badGate = 0;
        gateObjects.forEach((g, i) => {
            const p = g?.position;
            if (!p || !isFiniteNum(p.x) || !isFiniteNum(p.y) || !isFiniteNum(p.z)) badGate++;
            if (!isFiniteNum(g?.innerR) || g.innerR <= 0) badGate++;
            if (!g?.frameMat) badGate++;
            if (!g?.group) badGate++;
        });
        if (badGate) problems.push(`колец с неверными полями: ${badGate} (position/innerR/frameMat/group)`);
        // Сама проверка не должна падать даже на битых данных
        const g0 = gateObjects[0] || {};
        const p0 = g0.position || {};
        lines.push(
            `колец: ${gateObjects.length}, первое: x=${(p0.x ?? 0).toFixed(1)}`
            + ` y=${(p0.y ?? 0).toFixed(1)} z=${(p0.z ?? 0).toFixed(1)}`
            + `, innerR=${(g0.innerR ?? 0).toFixed(2)}`
        );
        if (raceManager && raceManager.gateObjects !== gateObjects) {
            problems.push('RaceManager.gateObjects — не тот же массив, что у движка (гонка не увидит кольца)');
        }
    }

    // ── Коллайдеры ────────────────────────────────────────────────────────────
    let badCol = 0;
    for (const c of (colliders || [])) {
        if (!isFiniteNum(c.cx) || !isFiniteNum(c.cy) || !isFiniteNum(c.cz)
            || !isFiniteNum(c.hw) || !isFiniteNum(c.hh) || !isFiniteNum(c.hd)
            || !isFiniteNum(c.rotY)) badCol++;
    }
    if (badCol) problems.push(`коллайдеров с NaN/битыми полями: ${badCol}`);
    lines.push(`коллайдеров: ${colliders?.length ?? 0}`);

    // ── Рендер ────────────────────────────────────────────────────────────────
    const info = renderer?.info;
    const calls = info?.render?.calls ?? 0;
    const tris = info?.render?.triangles ?? 0;
    const textures = info?.memory?.textures ?? 0;
    const geometries = info?.memory?.geometries ?? 0;
    if (!calls) problems.push('за кадр не отрисовано ни одного объекта (renderer.info.render.calls = 0)');
    lines.push(`рендер: вызовов ${calls}, треугольников ${tris}, геометрий ${geometries}, текстур ${textures}`);
    if (info?.programs && info.programs.length === 0) {
        problems.push('ни одна шейдерная программа не скомпилирована — смотрите ошибки GLSL выше в консоли');
    }

    // ── Дрон ──────────────────────────────────────────────────────────────────
    if (!droneReady) problems.push('модель дрона не появилась в сцене (ни .glb, ни запасная)');
    else lines.push('модель дрона: ок');

    // ── Отчёт ─────────────────────────────────────────────────────────────────
    const head = '%c[FPV КАДЕТ] самопроверка сцены';
    if (problems.length) {
        console.warn(head, 'color:#ffcc00;font-weight:bold');
        lines.forEach(l => console.log('  •', l));
        console.warn(`  ⚠ проблем: ${problems.length}`);
        problems.forEach(p => console.warn('    -', p));
    } else {
        console.log(head, 'color:#00e664;font-weight:bold');
        lines.forEach(l => console.log('  •', l));
        console.log('%c  ✅ всё на месте', 'color:#00e664');
    }
}
