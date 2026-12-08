import { T } from './tokens.js';

// ── Глобальные CSS-стили (инжектируются через <style> в App) ─────────────────

export const globalStyles = `
  @import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@300;400;600;700&family=DM+Sans:wght@300;400;500&display=swap');

  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

  :root {
    --accent: ${T.accent};
    --blue:   ${T.blue};
    --amber:  ${T.amber};
    --red:    ${T.red};
  }

  html, body { overscroll-behavior: none; touch-action: manipulation; }

  body {
    background: ${T.bg}; color: ${T.text}; overflow: hidden;
    -webkit-font-smoothing: antialiased; text-rendering: optimizeLegibility;
    -webkit-tap-highlight-color: transparent;
  }

  canvas { display: block; touch-action: none; }

  /* ── Мобильные правки: меню и оверлеи не должны «ездить» при свайпе ── */
  @media (max-width: 860px) {
    html, body { -webkit-user-select: none; user-select: none; }
    ::-webkit-scrollbar { width: 6px; height: 6px; }
    button, select, input { font-size: 16px; }   /* iOS не зумит поля с 16px */
  }

  @media (display-mode: standalone) {
    body { padding-top: env(safe-area-inset-top); }
  }

  ::-webkit-scrollbar { width: 10px; height: 10px; }
  ::-webkit-scrollbar-track { background: transparent; }
  ::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.14); border-radius: 6px; border: 2px solid transparent; background-clip: content-box; }
  ::-webkit-scrollbar-thumb:hover { background: rgba(0,230,100,0.45); background-clip: content-box; }

  select {
    appearance: none;
    -webkit-appearance: none;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8'%3E%3Cpath d='M0 0l6 8 6-8z' fill='rgba(255,255,255,0.45)'/%3E%3C/svg%3E");
    background-repeat: no-repeat;
    background-position: right 16px center;
  }
  select option { background: #0e0e12; color: #e2e6ea; }

  input[type=range] {
    -webkit-appearance: none;
    width: 100%; height: 6px;
    background: rgba(255,255,255,0.12);
    border-radius: 3px; outline: none;
  }
  input[type=range]::-webkit-slider-thumb {
    -webkit-appearance: none;
    width: 22px; height: 22px; border-radius: 50%;
    background: var(--accent); cursor: pointer;
    border: 3px solid #0b0f14;
    box-shadow: 0 0 14px rgba(0,230,100,0.55);
    transition: transform 0.15s;
  }
  input[type=range]::-webkit-slider-thumb:hover { transform: scale(1.15); }

  @keyframes fadeIn {
    from { opacity: 0; transform: translateY(6px); }
    to   { opacity: 1; transform: translateY(0); }
  }
  @keyframes scanline {
    0%   { transform: translateY(-100%); }
    100% { transform: translateY(100vh); }
  }
  @keyframes pulse-dot {
    0%, 100% { opacity: 1; }
    50%       { opacity: 0.3; }
  }
  @keyframes boot {
    from { clip-path: inset(0 100% 0 0); }
    to   { clip-path: inset(0 0% 0 0); }
  }
  .fade-in { animation: fadeIn 0.35s ease forwards; }
`;
