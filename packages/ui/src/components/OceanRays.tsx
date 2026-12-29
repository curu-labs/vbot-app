/**
 * 空会话氛围背景：深海光柱 + 浮游颗粒 + 海面微光（视觉移植自 jellyfish-3d 的深海环境层，2D canvas 重实现，不引 three.js）。
 * 只做氛围：水母（AsciiJellyfish）仍是主角。暗色 = 深海荧光（青蓝加法混合）；浅色 = 暖沙水洗（水母同色系低彩度 + 白亮光柱 + 暖灰颗粒）。
 * 不拦截鼠标；prefers-reduced-motion 时画静帧；滚出视口时暂停。
 */
import { useEffect, useRef, useState } from 'react';

const isDark = () => document.body.classList.contains('dark');

/** 浮游颗粒：x/y 位置、基准半径、下沉速度、摆动相位、深度（近大亮、远小暗）。 */
interface Mote {
  x: number;
  y: number;
  s: number;
  v: number;
  ph: number;
  d: number;
}

const RAYS = 5; // jellyfish-3d 的 5 片光板

export function OceanRays() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // 浮游颗粒跨主题切换保留（[dark] 重建 effect 时不重新随机，避免切换时粒子“跳一下”）
  const motesRef = useRef<Mote[]>([]);
  const dimRef = useRef({ w: 0, h: 0 });
  const [dark, setDark] = useState(isDark);

  useEffect(() => {
    const ob = new MutationObserver(() => setDark(isDark()));
    ob.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    return () => ob.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === 'undefined' || typeof IntersectionObserver === 'undefined') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    // 配色：暗色 = 深海荧光：光柱 #a3d5e8（H≈224）加法混合，浮游尘 #6b9ab8（H≈244）偏水母蓝一侧。
    // 浅色 = 暖沙：淡水洗取暖沙色（与水母身体同色系、低彩度，见下方 ocean-vignette 层），光柱用白亮光带，
    // 浮游用暖沙灰；和暗色一样形成"水/光/尘"三层关系。
    const ray = dark ? [163, 213, 232] : [255, 255, 255];
    // 浅色浮游尘取暖沙灰（跟浅色水母同色系，不抢眼）；暗色保持青蓝
    const mote = dark ? [107, 154, 184] : [140, 126, 110];
    const mix = dark ? 'lighter' : 'source-over';
    const rayA = dark ? 0.11 : 0.5;
    const moteA = dark ? 0.42 : 0.34;
    const surfA = dark ? 0.11 : 0.32;

    let W = 0;
    let H = 0;
    let dpr = 1;
    let sprite: HTMLCanvasElement | null = null;
    let rayW = 0;
    let rayH = 0;
    const rayX: number[] = [];
    const rayRot: number[] = [];
    const raySeed: number[] = [];
    let motes: Mote[] = motesRef.current;

    // 光柱贴图：竖向按 pow(y,1.7) 自顶衰减（对应 shader alpha ∝ pow(vUv.y, 2.2)，稍放缓让光柱贯穿画面），
    // 横向用两个 smoothstep 式边缘衰减（shader 的 edge 项），destination-in 抠出软边。
    const buildRay = (w: number, h: number) => {
      const c = document.createElement('canvas');
      c.width = Math.max(2, Math.round(w));
      c.height = Math.max(2, Math.round(h));
      const g = c.getContext('2d');
      if (!g) return c;
      const [r, gc, b] = ray;
      const grad = g.createLinearGradient(0, 0, 0, c.height);
      grad.addColorStop(0, `rgba(${r},${gc},${b},${rayA})`);
      grad.addColorStop(0.25, `rgba(${r},${gc},${b},${(rayA * 0.61).toFixed(3)})`);
      grad.addColorStop(0.5, `rgba(${r},${gc},${b},${(rayA * 0.31).toFixed(3)})`);
      grad.addColorStop(0.75, `rgba(${r},${gc},${b},${(rayA * 0.1).toFixed(3)})`);
      grad.addColorStop(0.9, `rgba(${r},${gc},${b},${(rayA * 0.02).toFixed(3)})`);
      // canvas 渐变非预乘插值：透明端必须用同色 0 alpha，写 rgba(0,0,0,0) 会经过灰色（浅色主题顶部出现深灰阴影）
      grad.addColorStop(1, `rgba(${r},${gc},${b},0)`);
      g.fillStyle = grad;
      g.fillRect(0, 0, c.width, c.height);
      const edge = g.createLinearGradient(0, 0, c.width, 0);
      edge.addColorStop(0, 'rgba(0,0,0,0)');
      edge.addColorStop(0.38, 'rgba(0,0,0,1)');
      edge.addColorStop(0.62, 'rgba(0,0,0,1)');
      edge.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalCompositeOperation = 'destination-in';
      g.fillStyle = edge;
      g.fillRect(0, 0, c.width, c.height);
      return c;
    };

    const rebuild = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;
      W = rect.width;
      H = rect.height;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      // 光柱：宽 ~13% 屏宽、高 1.6 屏高（顶端出海面），左起分布带随机抖动与交替倾角
      rayW = Math.min(W * 0.14, H * 0.3);
      rayH = H * 1.6;
      sprite = buildRay(rayW, rayH);
      for (let i = 0; i < RAYS; i++) {
        rayX[i] = W * (0.06 + i * 0.17) + (i % 2 ? 1 : -1) * W * 0.03 * (0.3 + ((i * 7) % 10) / 10);
        rayRot[i] = (0.05 + ((i * 3) % 5) * 0.02) * (i % 2 ? 1 : -1);
        raySeed[i] = i * 1.7;
      }
      // 浮游颗粒：面积定密度，约 jellyfish-3d 的 420 粒观感；已有一批就沿用（主题切换/重建不动它们），
      // 尺寸变化时按比例映射位置与速度，只在首次或数量变化时重新随机
      const n = Math.max(120, Math.min(440, Math.round((W * H) / 8000)));
      const prev = dimRef.current;
      if (motes.length !== n) {
        motes = Array.from({ length: n }, () => ({
          x: Math.random() * W,
          y: Math.random() * H,
          s: 2.6,
          v: H * (0.006 + Math.random() * 0.015),
          ph: Math.random() * Math.PI * 2,
          d: 0.45 + Math.random() * 0.75,
        }));
      } else if (prev.w > 0 && prev.h > 0 && (prev.w !== W || prev.h !== H)) {
        const sx = W / prev.w;
        const sy = H / prev.h;
        for (const m of motes) {
          m.x *= sx;
          m.y *= sy;
          m.v *= sy;
        }
      }
      dimRef.current = { w: W, h: H };
      motesRef.current = motes;
      if (reduced.matches) draw(8);
    };

    const draw = (t: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.globalCompositeOperation = mix;
      if (sprite) {
        for (let i = 0; i < RAYS; i++) {
          const sway = 0.85 + 0.15 * Math.sin(t * 0.4 + raySeed[i]); // shader 的 sway 项
          ctx.save();
          ctx.globalAlpha = sway;
          ctx.translate(rayX[i], -H * 0.25);
          ctx.rotate(rayRot[i]);
          ctx.drawImage(sprite, -rayW / 2, 0, rayW, rayH);
          ctx.restore();
        }
      }
      // 海面微光：顶部一条呼吸的横向光带（光柱的光源暗示）；透明端同色 0 alpha，避免渐变插值发灰
      const surf = ctx.createLinearGradient(0, 0, 0, H * 0.16);
      surf.addColorStop(0, `rgba(${ray[0]},${ray[1]},${ray[2]},${surfA})`);
      surf.addColorStop(1, `rgba(${ray[0]},${ray[1]},${ray[2]},0)`);
      ctx.globalAlpha = 0.85 + 0.15 * Math.sin(t * 0.5);
      ctx.fillStyle = surf;
      ctx.fillRect(0, 0, W, H * 0.16);
      // 浮游颗粒：小方点（three.js Points 的默认观感），下沉 + 微摆，沉出底部回顶循环
      const [mr, mg, mb] = mote;
      ctx.fillStyle = `rgba(${mr},${mg},${mb},1)`;
      for (const m of motes) {
        ctx.globalAlpha = moteA * m.d;
        const size = Math.max(1, m.s * m.d);
        ctx.fillRect(Math.round(m.x), Math.round(m.y), size, size);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    };

    let raf = 0;
    let last = 0;
    let t = 0;
    let visible = true;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      t += dt;
      for (const m of motes) {
        m.y += m.v * dt;
        m.x += Math.sin(t * 0.6 + m.ph) * dt * H * 0.008;
        if (m.y > H + 6) {
          m.y = -6;
          m.x = Math.random() * W;
        }
      }
      draw(t);
    };

    const schedule = () => {
      cancelAnimationFrame(raf);
      if (reduced.matches) {
        draw(8);
        return;
      }
      if (!visible) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };

    const ro = new ResizeObserver(rebuild);
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      schedule();
    });
    io.observe(canvas);
    const onMotion = () => schedule();
    reduced.addEventListener('change', onMotion);

    rebuild();
    draw(t); // 重建 canvas 后立即画一帧（主题切换重建 effect 时避免空画布闪一下）
    schedule();
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      reduced.removeEventListener('change', onMotion);
    };
  }, [dark]);

  return (
    <>
      {/* 暗色：深海暗角，四周沉入中性黑。浅色：暖沙水洗在 components.css 的 stage-body 上铺满整块区域（含底部输入区），这里不再画 */}
      {dark && (
        <div
          data-slot="ocean-vignette"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{ background: 'radial-gradient(ellipse at 50% 44%, transparent 52%, rgba(0,0,0,0.32) 100%)' }}
        />
      )}
      <canvas ref={canvasRef} data-slot="ocean-rays" aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" />
    </>
  );
}
