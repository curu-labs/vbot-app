/**
 * 空会话背景：4 只 ASCII 水母（irunthesh0w/ascii-jellyfish 原引擎，CC BY-NC 4.0，见 public/jellyfish/LICENSE）。
 * 引擎是整页 WebGL 场景（一只大水母贯穿四屏），每只水母一个同源 iframe（透明背景，?mode= 传入初始亮/暗）。
 * 主题切换不重载 iframe（重载会让场景重新初始化、水母消失再闪现），而是 postMessage 通知场景页原地切 day/night——引擎自带 0.6s 过渡。
 * 用桌面布局（宽 ≥700）并通过 ?y= 把页面滚到伞盖贴近顶部，这样伞盖 + 长触须都在画面内；4 只统一缩放，一样大。
 * 水母在整个空态区域里自由游动（可横穿左右、上下），游到中间内容列后面时自动变淡，不影响文字阅读。
 * 游动算法见 jellyfishSwim.ts。
 * 排查用开关：localStorage['vbot.jellyfish'] = 'off' 可整体关闭。
 */
import { useEffect, useRef, useState } from 'react';
import { slot, startle, stepSwimmers, type Swimmer } from './jellyfishSwim';

// 场景页 700×900、滚动 SCROLL_Y 后：伞盖顶在 y≈55，其下是裙边和触须，直到画面底部；左侧 <60 的空白裁掉。
const FRAME_W = 700;
const FRAME_H = 900;
const SCROLL_Y = 420;
const CROP_X = 60;
const CROP_Y = 40;
const VIS_W = FRAME_W - CROP_X;
const VIS_H = FRAME_H - CROP_Y;
// 内容列（TeammateStart 最宽 398px）的半宽，加呼吸空间；水母游到它后面时淡到 BEHIND
const CENTER_HALF = 224;
const BEHIND_LIGHT = 0.42; // 浅色下水母与浅背景对比弱，路过内容列后少淡一些，保持存在感
const BEHIND = 0.25;
const MIN_SCALE = 0.12; // 随水母缩小同步放宽，保持原来“多矮的窗口还放水母”的门槛
const MIN_WIDTH = 640; // 更窄（手机）时整个内容列都占满，不放水母
const ALPHA = 0.85;
// pulse：收缩一次的秒数；seed：决定相位；rise：水母群从底部缓慢上浮，游出顶部的一只回到底部接上队尾，循环不断
// gx（单位：水母宽，相对群中心）/gy（单位：水母高，越大越靠后）：紧凑不对称的一团，约 4 个水母宽 × 3 个水母高；sz：大小倍率（最大 1 = 原大小，小的像在远处，更淡）
const FORM: [number, number, number][] = [
  [-1.5, 0.9, 0.8],
  [-0.4, 0.2, 1],
  [0.9, 0, 0.85],
  [0, 1.2, 0.9],
  [1.3, 1.1, 0.7],
  [-1.3, 2.0, 0.65],
  [0.4, 2.3, 0.75],
  [1.5, 2.3, 0.6],
];
const FISH = FORM.map(([gx, gy, sz], i) => ({
  pulse: 5.8 + ((i * 7) % 3) * 0.18, // 5.8/5.98/6.16s：收缩节奏共享基准、微差漂移，似同步又不机械
  seed: i + 1,
  gx,
  gy,
  sz,
  turn: 0.55 + ((i * 7) % 3) * 0.08, // 0.55~0.71：转向快慢小幅差异
  sway: 0.18 + ((i * 5) % 3) * 0.07, // 0.18~0.32：摆头都轻，群体不散
  orbit: 0.12 + ((i * 11) % 3) * 0.1, // 0.12~0.32：轻微盘旋，方向感一致
  lazy: 0.9 + ((i * 3) % 3) * 0.07, // 0.9~1.04：推力接近，速度齐
  dash: [0, 0.12, 0.22, 0, 0.15, 0.3, 0, 0.18][i], // 少数几只会偶发小加速
  rise: true,
}));

// 右侧和底部渐隐：右边是引擎画面的硬裁切，底部让触须自然淡出
const FADE = 'linear-gradient(to right,#000 90%,transparent),linear-gradient(to bottom,#000 74%,transparent)';

type Geom = { w: number; h: number; width: number; height: number; ready: boolean };

const isDark = () => document.body.classList.contains('dark');
const disabled = () => {
  try {
    return localStorage.getItem('vbot.jellyfish') === 'off';
  } catch {
    return false;
  }
};

export function AsciiJellyfish() {
  const rootRef = useRef<HTMLDivElement>(null);
  const boxes = useRef<(HTMLDivElement | null)[]>([]);
  const bodies = useRef<(HTMLDivElement | null)[]>([]);
  const geom = useRef<Geom>({ w: 0, h: 0, width: 0, height: 0, ready: false });
  const [dark, setDark] = useState(isDark);
  const darkRef = useRef(dark);
  darkRef.current = dark;
  // 初始加载用的模式：之后主题切换走 postMessage 原地切（引擎自带 0.6s 渐变），不重载 iframe
  const initialMode = useRef(dark ? 'night' : 'day');
  const iframes = useRef<(HTMLIFrameElement | null)[]>([]);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [started, setStarted] = useState(0); // 已放出的水母数
  const [ready, setReady] = useState<Record<number, boolean>>({});
  const readyRef = useRef(ready);
  readyRef.current = ready;
  const off = disabled();

  // 主题切换：通知每个已加载的场景页原地切 day/night（引擎 .mode 按钮自带 0.6s 平滑过渡），不重载 iframe
  useEffect(() => {
    if (off) return;
    const msg = { type: 'jelly-mode', mode: dark ? 'night' : 'day' };
    iframes.current.forEach((f) => f?.contentWindow?.postMessage(msg, '*'));
  }, [dark, off]);

  useEffect(() => {
    const observer = new MutationObserver(() => setDark(isDark()));
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || off || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [off]);

  // 4 只统一大小：约占容器高度的 22%，宽度不超过容器的 18%
  const scale = Math.min((0.22 * size.h) / VIS_H, (0.18 * size.w) / VIS_W);
  const show = size.w >= MIN_WIDTH && scale >= MIN_SCALE;
  // 引擎按 q 倍分辨率渲染：iframe 被 CSS 缩小到 ~0.2 时，GPU 无 mipmap 的缩小采样会让伞内亮点随游动逐帧闪烁。
  // shortcut: q 只在首次显示时取值（改 src 会重载 iframe），窗口之后放大很多会偏糊，需要时再按档位重载。
  const q = useRef(0);
  if (show && !q.current) q.current = Math.round(Math.max(0.2, Math.min(1, scale)) * 100) / 100;
  const w = VIS_W * scale;
  const h = VIS_H * scale;
  Object.assign(geom.current, { w, h, width: size.w, height: size.h, ready: show });

  // 每 0.1s 挂载下一只，错开 iframe 加载，避免同时解码多段视频卡顿
  useEffect(() => {
    if (off || !show || started >= FISH.length) return;
    const t = setTimeout(() => setStarted(started + 1), 100);
    return () => clearTimeout(t);
  }, [off, show, started]);

  // 预热重资源：8 个 iframe 各自 fetch 同一批资源，先在宿主页拉一遍命中 HTTP 缓存，iframe 首帧更快（协议不缓存时也无害）
  useEffect(() => {
    if (off || !show) return;
    ['jellyfish/assets/curves.bin', 'jellyfish/assets/edge.bin', 'jellyfish/assets/still.jpg', 'jellyfish/assets/body.mp4'].forEach((p) => {
      fetch(p).catch(() => {});
    });
  }, [off, show]);

  useEffect(() => {
    if (off) return;
    const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const swimmers: (Swimmer | undefined)[] = [];
    let last = performance.now();
    let firstReady = 0;
    let launched = false;
    let raf = 0;
    let prevW = 0;
    let prevH = 0;

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const G = geom.current;
      const dt = calm ? 0 : Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!G.ready) return;
      const A = { w: G.w, h: G.h, width: G.width, height: G.height };
      // 窗口跨屏/缩放：容器尺寸变化时把已有位置按比例映射进新区域，队形相对布局不变
      if (prevW && prevH && (prevW !== G.width || prevH !== G.height) && swimmers.some(Boolean)) {
        const xmaxOld = Math.max(1, prevW - G.w);
        const xmaxNew = Math.max(1, G.width - G.w);
        const lim = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
        swimmers.forEach((s) => {
          if (!s) return;
          s.x = lim((s.x / xmaxOld) * xmaxNew, 0, xmaxNew);
          s.y = (s.y / prevH) * G.height;
        });
      }
      prevW = G.width;
      prevH = G.height;
      // 等 8 只都加载完再一起放出，聚成一团排在画面底部外，从底部整群浮现；个别 iframe 迟迟不来，首只就绪 2.5 秒后先放已就绪的，
      // 迟到的按队形对齐到已放出的水母上（避免哪只先加载完就先单独露面）。减少动态效果时直接停在画面里
      const nReady = FISH.filter((_, i) => boxes.current[i] && readyRef.current[i]).length;
      if (nReady && !firstReady) firstReady = now;
      if (!launched && (nReady === FISH.length || (nReady > 0 && now - firstReady > 2500))) launched = true;
      const ref = swimmers.findIndex(Boolean);
      if (launched)
        FISH.forEach((f, i) => {
          if (swimmers[i] || !boxes.current[i] || !readyRef.current[i]) return;
          const p = slot(f, A, now / 1000);
          let y = p.y;
          if (ref >= 0) {
            // 平移到环上 [-1.2h, 环长-1.2h) 内，和 stepSwimmers 的循环一致；gy 间距按 0.42 压缩，与 slot() 的出生深度一致
            const L = G.height + 2.4 * G.h;
            y = swimmers[ref]!.y + (f.gy - FISH[ref].gy) * G.h * 0.42;
            y = -1.2 * G.h + ((((y + 1.2 * G.h) % L) + L) % L);
          }
          swimmers[i] = {
            x: p.x,
            y: calm ? G.h * (0.3 + f.gy) : y,
            vx: 0,
            vy: calm ? 0 : -(0.18 + 0.07 * f.gy) * G.h, // 起跑推力：略快于常态上浮（~0.06h/s），阻尼正常衰减，几秒后回归自然节奏；不用 en 冲刺（那会 0.7h/s 蹿进画面）
            rot: 0,
            thr: 0,
            hd: 0,
            tx: p.x,
            ty: -1e4, // 路标在画面上方很远处：弹簧饱和，恒定缓慢上浮
            tt: 1e9,
            fl: 0,
            et: 0,
            fx: 0,
            fy: 0,
            en: false,
          };
        });
      stepSwimmers(swimmers, FISH, A, now / 1000, dt);
      const colL = G.width / 2 - CENTER_HALF - 24;
      const colR = G.width / 2 + CENTER_HALF + 24;
      swimmers.forEach((s, i) => {
        const box = boxes.current[i];
        const body = bodies.current[i];
        if (!s || !box || !body) return;
        const z = FISH[i].sz;
        // 按大小倍率绕自身中心缩放，小的与大的中心对齐（模拟里每只占同样大的格子）
        box.style.transform = `translate3d(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px,0) scale(${z})`;
        // 收缩时身体略收窄、拉长
        body.style.transform = `rotate(${s.rot.toFixed(2)}deg) scale(${(1 - 0.035 * s.thr).toFixed(3)},${(1 + 0.05 * s.thr).toFixed(3)})`;
        // 游到内容列后面时变淡：按与内容列重叠的宽度比例（浅色主题少淡一些，保持存在感）
        const overlap = Math.max(0, Math.min(s.x + G.w, colR) - Math.max(s.x, colL)) / G.w;
        const behind = darkRef.current ? BEHIND : BEHIND_LIGHT;
        body.style.opacity = (1 - (1 - behind) * Math.min(1, overlap * 1.4)).toFixed(3);
      });
    };
    raf = requestAnimationFrame(tick);
    // 根节点不接收指针事件，监听 window；点击处附近的水母受惊加速逃开
    const onDown = (e: PointerEvent) => {
      const G = geom.current;
      const r = rootRef.current?.getBoundingClientRect();
      if (calm || !G.ready || !r) return;
      startle(swimmers, { w: G.w, h: G.h, width: G.width, height: G.height }, e.clientX - r.left, e.clientY - r.top, e.timeStamp / 1000);
    };
    window.addEventListener('pointerdown', onDown, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointerdown', onDown);
    };
  }, [off]);

  if (off) return null;

  return (
    <div
      ref={rootRef}
      data-slot="ascii-jellyfish"
      aria-hidden="true"
      inert
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden [contain:paint]"
    >
      {show &&
        FISH.slice(0, started).map((f, i) => (
          <div
            key={i}
            ref={(el) => {
              boxes.current[i] = el;
            }}
            className="absolute left-0 top-0 will-change-transform"
            style={{
              width: w,
              height: h,
              opacity: ready[i] ? (dark ? ALPHA : ALPHA + 0.15) * (0.55 + 0.45 * f.sz) : 0, // 小的更淡，像在远处；浅色主题整体再实一点（对比弱）
              transition: 'opacity 1.4s ease-out',
              transform: 'translate3d(0,-9999px,0)', // 放出前先停在画面外（否则全叠在左上角）；之后由 tick 接管 transform
            }}
          >
            <div
              ref={(el) => {
                bodies.current[i] = el;
              }}
              className="will-change-transform"
              style={{ width: w, height: h, transformOrigin: '50% 15%' }} // 绕伞盖摆动，触须自然拖在后面
            >
              <div
                className="overflow-hidden"
                style={{
                  width: w,
                  height: h,
                  maskImage: FADE,
                  WebkitMaskImage: FADE,
                  maskComposite: 'intersect',
                  WebkitMaskComposite: 'source-in',
                }}
              >
                <iframe
                  ref={(el) => {
                    iframes.current[i] = el;
                  }}
                  src={`jellyfish/scene.html?mode=${initialMode.current}&y=${SCROLL_Y}&q=${q.current}`}
                  title=""
                  scrolling="no"
                  onLoad={() => {
                    setReady((r) => ({ ...r, [i]: true }));
                    // 加载期间主题可能已切换：补发一次当前模式
                    iframes.current[i]?.contentWindow?.postMessage({ type: 'jelly-mode', mode: darkRef.current ? 'night' : 'day' }, '*');
                  }}
                  className="block border-0 bg-transparent"
                  style={{
                    width: FRAME_W,
                    height: FRAME_H,
                    transformOrigin: '0 0',
                    transform: `translate(${-CROP_X * scale}px, ${-CROP_Y * scale}px) scale(${scale})`,
                  }}
                />
              </div>
            </div>
          </div>
        ))}
    </div>
  );
}
