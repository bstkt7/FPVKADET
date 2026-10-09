import * as THREE from 'three';

// ── Земля с запечённой текстурой ─────────────────────────────────────────────
//  Бейк стоит ~260k пикселей с fbm, поэтому холст кэшируется по (карта, погода):
//  перезапуск сцены и смена карты больше не пересчитывают его заново.
const _bakeCache = new Map();

function makeCanvas(size) {
    if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(size, size);
    const c = document.createElement('canvas');
    c.width = c.height = size;
    return c;
}

function bakeGroundTexture(weather, mapType) {
    const SIZE = 512;
    const canvas = makeCanvas(SIZE);
    const ctx = canvas.getContext('2d');

    function hash(x, y) {
        let h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
        return h - Math.floor(h);
    }
    function smoothNoise(px, py) {
        const ix = Math.floor(px), iy = Math.floor(py);
        const fx = px - ix, fy = py - iy;
        const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
        const a = hash(ix, iy), b = hash(ix + 1, iy);
        const c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
        // Билинейная интерполяция: углы a, b, c, d
        return a
            + (b - a) * ux
            + (c - a) * uy
            + (a - b - c + d) * ux * uy;
    }
    function fbm(px, py) {
        return smoothNoise(px, py) * 0.5 + smoothNoise(px * 2, py * 2) * 0.25 + smoothNoise(px * 4, py * 4) * 0.125;
    }

    const isSnow = weather === 'snow', isRain = weather === 'rain';
    const isCity = mapType === 'city_run';
    const isHangar = mapType === 'hangar';

    // Базовые цвета поверхности: газон / снег / мокрый газон / асфальт / бетон
    let gA, gB, dA, dB, lineColor;
    if (isCity) {
        gA = [26, 28, 34]; gB = [17, 19, 24];          // ночной асфальт
        dA = [40, 42, 50]; dB = [31, 33, 40];
        lineColor = 150;                                // разметка улиц
    } else if (isHangar) {
        gA = [96, 98, 102]; gB = [80, 82, 86];          // бетонная плита
        dA = [72, 74, 78]; dB = [62, 64, 68];
        lineColor = 190;
    } else if (isSnow) {
        gA = [224, 235, 245]; gB = [199, 214, 230];
        dA = [184, 199, 210]; dB = [166, 179, 191];
        lineColor = 210;
    } else if (isRain) {
        gA = [31, 46, 36]; gB = [23, 36, 26];
        dA = [51, 56, 46]; dB = [41, 46, 36];
        lineColor = 128;
    } else {
        gA = [46, 71, 31]; gB = [33, 56, 20];
        dA = [82, 66, 41]; dB = [66, 51, 31];
        lineColor = 204;
    }

    const img = ctx.createImageData(SIZE, SIZE);
    const d = img.data;

    for (let py = 0; py < SIZE; py++) {
        for (let px = 0; px < SIZE; px++) {
            const wx = px / SIZE * 200, wy = py / SIZE * 200;
            const n1 = fbm(wx * 0.08, wy * 0.08);
            const n2 = fbm(wx * 0.32 + 3.7, wy * 0.32 + 3.7);
            const n3 = smoothNoise(wx * 1.5 + 1.1, wy * 1.5 + 1.1);

            let r = gA[0] + (gB[0] - gA[0]) * n2;
            let g = gA[1] + (gB[1] - gA[1]) * n2;
            let b = gA[2] + (gB[2] - gA[2]) * n2;
            const t1 = Math.max(0, Math.min(1, (n1 - 0.45) / 0.15));
            r += (dA[0] - r) * t1; g += (dA[1] - g) * t1; b += (dA[2] - b) * t1;
            const t2 = Math.max(0, Math.min(1, (n1 - 0.55) / 0.15)) * 0.5;
            r += (dB[0] - r) * t2; g += (dB[1] - g) * t2; b += (dB[2] - b) * t2;
            const noiseOff = (n3 - 0.5) * (isCity || isHangar ? 5 : 8);
            r += noiseOff; g += noiseOff; b += noiseOff;

            if (!isSnow) {
                const lx = Math.abs(((wx * 0.02) % 1 + 1) % 1 - 0.5);
                const ly = Math.abs(((wy * 0.02) % 1 + 1) % 1 - 0.5);
                const line = Math.max(0, (Math.max(lx, ly) - 0.48) / 0.02) * (isCity ? 0.2 : 0.12);
                r += (lineColor - r) * line; g += (lineColor - g) * line; b += (lineColor - b) * line;
            }
            if (isSnow && smoothNoise(wx * 8, wy * 8) > 0.82) {
                r += (255 - r) * 0.3; g += (255 - g) * 0.3; b += (255 - b) * 0.3;
            }

            const idx = (py * SIZE + px) * 4;
            d[idx]     = Math.max(0, Math.min(255, r));
            d[idx + 1] = Math.max(0, Math.min(255, g));
            d[idx + 2] = Math.max(0, Math.min(255, b));
            d[idx + 3] = 255;
        }
    }
    ctx.putImageData(img, 0, 0);
    return canvas;
}

function getBakedCanvas(weather, mapType) {
    const key = `${mapType || 'hangar'}|${weather || 'clear'}`;
    let canvas = _bakeCache.get(key);
    if (!canvas) {
        if (_bakeCache.size > 5) _bakeCache.clear();   // холст 512² ≈ 1 МБ — держим предел
        canvas = bakeGroundTexture(weather, mapType);
        _bakeCache.set(key, canvas);
    }
    return canvas;
}

export function createGround(scene, config) {
    const weather = config?.weather || 'clear';
    const mapType = config?.map || 'hangar';

    const tex = new THREE.CanvasTexture(getBakedCanvas(weather, mapType));
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(20, 20); // тайлируем 20×20 по полю 4000×4000

    const groundMat = new THREE.MeshLambertMaterial({ map: tex });

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000, 1, 1), groundMat);
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);
    return ground;
}

