/** 空会话背景：ASCII 鲨鱼与鱼群（引擎来自 stackedlol/ascii-sharks，MIT）。不拦截鼠标，鱼群会躲开指针，点击溅起水花。 */
import { useEffect, useRef } from 'react';
import { OceanEngine } from '../lib/ascii-ocean/engine';

export function AsciiOcean() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    // 无 2D canvas（测试环境 / 受限 webview）时不画背景
    if (!canvas?.getContext('2d') || typeof ResizeObserver === 'undefined' || typeof IntersectionObserver === 'undefined') return;
    // 水母是主角，背景只留鱼群，不放鲨鱼
    const engine = new OceanEngine(canvas, []);
    return () => engine.destroy();
  }, []);
  return (
    <>
      {/* 深色主题的深海底色：由应用背景色向海蓝过渡，中心最深，边缘渐隐回应用背景，和水母自带的蓝色光晕连成一片 */}
      <div
        data-slot="ascii-ocean-water"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 hidden dark:block"
        style={{
          background:
            'radial-gradient(ellipse 80% 70% at 50% 58%, color-mix(in oklab, var(--vc-background) 70%, #0b3d82) 0%, color-mix(in oklab, var(--vc-background) 85%, #0b3d82) 45%, transparent 100%)',
        }}
      />
      <canvas
        ref={canvasRef}
        data-slot="ascii-ocean"
        className="pointer-events-none absolute inset-0 h-full w-full font-mono opacity-55 invert hue-rotate-180 [mask-image:radial-gradient(ellipse_46%_40%_at_50%_50%,transparent_30%,#000_100%)] [-webkit-mask-image:radial-gradient(ellipse_46%_40%_at_50%_50%,transparent_30%,#000_100%)] dark:invert-0 dark:hue-rotate-0"
        aria-hidden="true"
      />
    </>
  );
}
