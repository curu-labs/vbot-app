/**
 * AsciiJellyfish 的游动模拟（纯函数，无 DOM）。收缩波形取自 jellyfish-3d（fx-lab），推进方式按真实水母：
 * - 推进只来自收缩：快收慢放的波形 c = max(sin,0)^2.4 沿伞轴（伞顶所指方向）给一个加速度，舒张时没有推力，靠阻尼滑行、被重力拉着下沉；
 * - 水平移动 = 倾斜伞轴再收缩：倾角 hd 慢慢转向路标一侧（有转速上限，平时 ±34°），收缩时推力的水平分量才让它横着走，
 *   没有任何独立于收缩的“左右漂”；身体旋转就是这个倾角；
 * - 竖直方向另有一根弱弹簧拉向路标高度（相当于浮力调节）；靠近边缘时平滑内推；水母之间只有近距离斥力；点击会把附近的水母惊走。
 * 速度、加速度都以“水母高度 h”为单位，窗口缩放时手感不变。
 */

// hd 伞轴倾角（弧度，0=竖直向上，正=向右倾）；tx/ty 当前路标；tt 路标到期时间（0 = 立刻重选）；fl/fx/fy/et 受惊强度（1→0 衰减）、逃离方向、点击时刻；en 正在从画面外游入（期间不夹边界）
export type Swimmer = { x: number; y: number; vx: number; vy: number; rot: number; thr: number; hd: number; tx: number; ty: number; tt: number; fl: number; fx: number; fy: number; et: number; en: boolean };
export type Arena = { w: number; h: number; width: number; height: number }; // w/h = 水母尺寸；width/height = 可游区域尺寸
// 个性：turn 转向快慢（倾角转速倍率）；sway 倾角摆动幅度；orbit 盘旋（倾角再叠一个缓慢的左右摆）；lazy 收缩推力倍率；dash 偶发加速（约 30% 的收缩额外 +dash）
// rise：水母群模式——路标恒在画面上方（HOME_PULL 弹簧饱和 = 恒定缓慢上浮），游出顶部的一只平移一个环长回到底部（队形成环，循环不断），不夹上下边界
export type Spec = { pulse: number; seed: number; turn: number; sway: number; orbit: number; lazy: number; dash: number; rise?: boolean; gx?: number; gy?: number };

const PULSE_ACC = 0.5; // 收缩的推力加速度峰值（h/s²）
const MEAN_C = 0.23; // c 的平均值：重力 = MEAN_C × 推力，竖直着游时刚好不升不降
const DAMP = 1.7; // 阻尼 1/s：推完很快滑停，水平竖直一样
const HOME_PULL = 0.9; // 拉向路标高度的弹簧（1/s²），位移按 ±0.15h 截断，保证换高度时也是慢慢来
const TILT_MAX = 0.6; // 平时最大倾角（弧度，≈34°）
const GOLD = 2.399; // 黄金角：由 seed 生成互不相同的相位
const GAP = 1.35; // 两只水母中心距的最小值（椭圆距离：横向按宽、纵向按高），≥1 即不重叠，再留出一截空隙
const FLEE_R = 3; // 点击惊吓半径（单位：水母高度）
const FLEE_DECAY = 0.9; // 惊吓衰减 1/s：约 1.5 秒后恢复从容
const ESC_RATE = 0.9; // 逃逸时的收缩频率（次/秒），平时约 0.17 次/秒
const ESC_GAIN = 4; // 受惊最强时收缩推力额外 +400%

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const fract = (v: number) => v - Math.floor(v);
/** 点击 (px,py)（与水母同一坐标系）：伞盖中心在 FLEE_R 内的水母受惊，越近越强，朝远离点击处逃。 */
export function startle(all: (Swimmer | undefined)[], a: Arena, px: number, py: number, t: number) {
  const R = FLEE_R * a.h;
  for (const s of all) {
    if (!s) continue;
    const dx = s.x + a.w / 2 - px;
    const dy = s.y + a.h * 0.3 - py; // 伞盖在上部
    const d = Math.hypot(dx, dy);
    if (d >= R) continue;
    const k = Math.max(0.35, 1 - d / R); // 最远也有 0.35，点到边缘附近不至于没反应
    if (k > s.fl) {
      s.fl = k;
      s.et = t; // 逃逸收缩从点击这一刻开始数
      s.fx = d > 1e-3 ? dx / d : 0;
      s.fy = d > 1e-3 ? dy / d : -1;
    }
  }
}
// 靠近 [0,max] 两端 15% 内的内推力，平方渐强（0..1），中间为 0：沿墙顺滑拐弯而不是撞墙
const wall = (p: number, max: number) => {
  const m = 0.15 * max;
  return m < 1 ? 0 : clamp(1 - p / m, 0, 1) ** 2 - clamp(1 - (max - p) / m, 0, 1) ** 2;
};

/** 水母群的编队位置：整群围着一个几乎不动的中心（±0.013 个可游宽的微小摆动，横向速度 ≪ 上浮速度，保证水母竖直向上游而不斜），gx 是横向偏移（单位：水母宽）、gy 是纵向偏移（单位：水母高，越大越靠后）。y 只在发射时用：出生点都在画面底部外（前排 0.12h、后排最深 ~1.1h，形成纵深），配合缓速入场（初速 -(0.18+0.07gy)h 只作起跑推力，之后靠常态上浮节奏）整群 ~10s 内依次浮现。 */
export function slot(f: Spec, a: Arena, t: number) {
  const xmax = Math.max(0, a.width - a.w);
  const cx = xmax * (0.5 + 0.008 * Math.sin(t * 0.03 + 1.7) + 0.005 * Math.sin(t * 0.071 + 0.5));
  return { x: clamp(cx + (f.gx ?? 0) * a.w, 0, xmax), y: a.height + a.h * (0.12 + (f.gy ?? 0) * 0.42) };
}

/** 每只水母的小幅横向游移：幅度 0.008~0.02 个可游宽、周期 150~260s、相位由 seed 生成——横移速度 ≤~1px/s（远小于上浮速度，不会把身体带斜），只让队形里每只的位置缓缓交错，路径不完全重合。 */
function wander(f: Spec, a: Arena, t: number) {
  const r1 = fract(Math.sin(f.seed * 127.1 + 1.3) * 43758.5453);
  const r2 = fract(Math.sin(f.seed * 269.5 + 2.1) * 43758.5453);
  const r3 = fract(Math.sin(f.seed * 419.2 + 4.7) * 43758.5453);
  return a.width * (0.008 + 0.012 * r1) * Math.sin((6.283 * t) / (150 + 110 * r2) + 6.283 * r3);
}

export function stepSwimmers(all: (Swimmer | undefined)[], specs: readonly Spec[], a: Arena, t: number, dt: number) {
  const h = a.h;
  const xmax = Math.max(0, a.width - a.w);
  const ymax = Math.max(0, a.height - h * 0.85); // 底部允许露出一截触须（会被渐隐）

  specs.forEach((f, i) => {
    const s = all[i];
    if (!s) return;
    const ph = f.seed * GOLD;
    if (f.rise) {
      s.tx = slot(f, a, t).x + wander(f, a, t); // 路标 = 队形横向位置 + 自己的慢速游移：聚团上浮的同时每只走出不同的弯
      if (s.y < -h * 1.2) s.y += a.height + 2.4 * h; // 游出顶部：整体平移一个环长回到底部画面外，队形间距不变，头一只刚出顶就从底下接上
    }
    if (!f.rise && t >= s.tt) {
      s.tx = xmax * (0.05 + 0.9 * Math.random());
      s.ty = ymax * (0.1 + 0.8 * Math.random());
      s.tt = t + 12 + 14 * Math.random(); // 路标到期，或游到跟前（下面置 0）就换下一个
    }
    const gx = s.tx - s.x;
    const gy = s.ty - s.y;
    const gd = Math.hypot(gx, gy) || 1;
    if (gd < a.w * 0.5) s.tt = 0;

    // 呼吸：快收慢放。受惊时叠加一串更快的收缩（逃逸反应）：推进仍然只来自收缩，没有独立于收缩的横向力
    const c = Math.max(Math.sin(2 * Math.PI * (t / f.pulse + ph)), 0) ** 2.4;
    const cc = Math.max(c, Math.max(Math.sin(2 * Math.PI * (ESC_RATE * (t - s.et) - 0.15)), 0) ** 2.4 * Math.min(1, 2 * s.fl)); // -0.15：先留 0.17 秒给伞轴转向，再开始第一次收缩
    s.thr = cc;
    // 偶发加速：按收缩序号取伪随机数，约 30% 的收缩更猛
    const boost = fract(Math.sin(Math.floor(t / f.pulse + ph) * 12.9898 + f.seed * 78.233) * 43758.5453) > 0.7 ? 1 + f.dash : 1;

    // 倾角：轻微朝路标一侧（路标横移已收窄到 ≪ 上浮速度，这里只做微调），叠加轻摆、微盘旋；靠墙时往内倾。
    // 摆动频率比原来高一倍：偏一侧的时间短，头部不会长时间停在斜的方向上
    const k = f.turn;
    const lim = TILT_MAX + 0.8 * s.fl;
    let want = clamp(
      0.5 * clamp(gx / (a.w * 3), -1, 1) + 0.35 * f.sway * Math.sin(t * 0.24 * k + ph) + 0.4 * f.orbit * Math.sin(t * 0.7 * k + ph) + 1.2 * wall(s.x, xmax),
      -lim,
      lim,
    );
    // 受惊：伞轴转向背离点击处（朝正下方逃时只能尽量横着倾），转速也更快
    want += (clamp(Math.atan2(s.fx, -s.fy), -lim, lim) - want) * Math.min(1, 1.5 * s.fl);
    const m = (0.5 * k + 5 * s.fl) * dt; // 倾角转速上限（弧度/秒）
    s.hd += clamp(want - s.hd, -m, m);

    // 收缩沿伞轴推：水平分量来自倾角；重力常开，竖直着游时被平均推力抵消
    const thrust = cc * PULSE_ACC * f.lazy * boost * (1 + ESC_GAIN * s.fl) * h;
    let ax = thrust * Math.sin(s.hd);
    let ay = -thrust * Math.cos(s.hd) + MEAN_C * PULSE_ACC * f.lazy * h + h * HOME_PULL * clamp(gy / h, -0.15, 0.15);

    // 边缘：水平方向靠上面的倾角往内倾（不再有独立的横向推力），竖直方向平滑内推
    if (!f.rise) ay += wall(s.y, ymax) * h * 1.2;
    // 避让：只有近距离斥力，平方渐强——刚靠近时很轻，贴近了才明显推开
    all.forEach((o, j) => {
      if (j === i || !o) return;
      const dx = (s.x - o.x) / a.w;
      const dy = (s.y - o.y) / h;
      const d = Math.hypot(dx, dy) || 1e-3;
      if (d < GAP) {
        const push = h * 6 * ((GAP - d) / GAP) ** 2;
        ax += (dx / d) * push;
        ay += (dy / d) * push;
      }
    });
    // 受惊强度衰减（逃离的推力已经并入上面的收缩）
    s.fl *= Math.exp(-FLEE_DECAY * dt);
    if (s.fl < 0.01) s.fl = 0;

    const damp = s.en ? DAMP * 0.4 : DAMP; // 入场时阻力小，带着初速一路滑进画面
    s.vx += (ax - s.vx * damp) * dt;
    s.vy += (ay - s.vy * damp) * dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    // 兜底（缩放窗口时拉回）：只截断，不反向；入场期间不截断，整只进画面（伞盖+触须）才结束滑行
    if (s.en && s.x >= 0 && s.x <= xmax && s.y >= -h * 0.15 && s.y <= ymax - h * 0.85) s.en = false;
    if (!s.en) {
      if (s.x < 0 || s.x > xmax) {
        s.x = clamp(s.x, 0, xmax);
        s.vx = 0;
      }
      if (!f.rise && (s.y < 0 || s.y > ymax)) {
        s.y = clamp(s.y, 0, ymax);
        s.vy = 0;
      }
    }
    // 身体跟着伞轴倾斜（带一点滞后，像被水拖着摆过去）
    s.rot += ((s.hd * 180) / Math.PI - s.rot) * Math.min(1, dt * 2);
  });
}
