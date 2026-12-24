// Extracted from ./GlobalSnowfall.tsx
export type SnowfallIntensity = "subtle" | "balanced" | "full";

type Flake = {
  x: number;
  y: number;
  size: number;
  fallSpeed: number;
  driftSpeed: number;
  swing: number;
  swingSpeed: number;
  opacity: number;
  crystal: boolean;
};

const MAX_DESKTOP_FLAKES = 64;
const MAX_MOBILE_FLAKES = 24;

export function snowfallParticleCount(width: number, height: number): number {
  const mobile = width < 640;
  const density = Math.round((Math.max(1, width) * Math.max(1, height)) / (mobile ? 21000 : 24000));
  return Math.min(mobile ? MAX_MOBILE_FLAKES : MAX_DESKTOP_FLAKES, Math.max(mobile ? 12 : 24, density));
}

function randomFlake(width: number, height: number, startAbove = false): Flake {
  const size = 0.85 + Math.random() * 2.25;
  return {
    x: Math.random() * width,
    y: startAbove ? -Math.random() * 12 : Math.random() * height,
    size,
    fallSpeed: 7 + Math.random() * 13,
    driftSpeed: -7 + Math.random() * 14,
    swing: Math.random() * Math.PI * 2,
    swingSpeed: 0.55 + Math.random() * 0.85,
    opacity: 0.32 + Math.random() * 0.46,
    crystal: Math.random() < 0.24,
  };
}

// Keep the backing store under ~3 million pixels even on 4K/HiDPI screens.
// A low-resolution transparent particle layer is fine; a 33MP canvas isn't.
function canvasPixelRatio(width: number, height: number): number {
  const deviceRatio = Math.min(window.devicePixelRatio || 1, width < 640 ? 1.5 : 1.75);
  const areaRatio = Math.sqrt(3_000_000 / (width * height));
  return Math.min(deviceRatio, areaRatio);
}

function desiredFlakeCount(width: number, height: number, intensity: SnowfallIntensity): number {
  const baseCount = snowfallParticleCount(width, height);
  const maxCount = width < 640 ? 24 : 64;
  return Math.min(maxCount, Math.round(baseCount * (intensity === "subtle" ? 0.5 : intensity === "full" ? 1.35 : 1)));
}

/** One canvas of falling flakes: frame-capped drawing, paused while hidden or printing. */
export class SnowfallAnimation {
  private width = 0;
  private height = 0;
  private readonly flakes: Flake[] = [];
  private frameId: number | null = null;
  private resizeFrameId: number | null = null;
  private lastDraw = 0;
  private destroyed = false;
  private printPaused = false;

  constructor(
    private readonly element: HTMLCanvasElement,
    private readonly ctx: CanvasRenderingContext2D,
    private readonly color: string,
    private readonly intensity: SnowfallIntensity
  ) {}

  private resizeCanvas() {
    const nextWidth = Math.max(1, this.element.parentElement?.clientWidth || window.innerWidth);
    const nextHeight = Math.max(1, this.element.parentElement?.clientHeight || window.innerHeight);
    const previousWidth = this.width;
    const previousHeight = this.height;
    this.width = nextWidth;
    this.height = nextHeight;
    const { width, height, element } = this;

    const pixelRatio = canvasPixelRatio(width, height);
    element.width = Math.max(1, Math.round(width * pixelRatio));
    element.height = Math.max(1, Math.round(height * pixelRatio));
    element.style.width = `${width}px`;
    element.style.height = `${height}px`;
    this.ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);

    if (previousWidth && previousHeight) {
      for (const flake of this.flakes) {
        flake.x = (flake.x / previousWidth) * width;
        flake.y = (flake.y / previousHeight) * height;
      }
    }

    const desiredCount = desiredFlakeCount(width, height, this.intensity);
    if (this.flakes.length > desiredCount) this.flakes.length = desiredCount;
    while (this.flakes.length < desiredCount) this.flakes.push(randomFlake(width, height));
  }

  private paintFlake(flake: Flake) {
    const { ctx, color } = this;
    ctx.globalAlpha = flake.opacity;
    if (flake.crystal) {
      // A few six-point snow crystals between the smaller soft flakes.
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(0.7, flake.size * 0.35);
      ctx.beginPath();
      for (let arm = 0; arm < 3; arm++) {
        const angle = (arm * Math.PI) / 3;
        const dx = Math.cos(angle) * flake.size * 1.65;
        const dy = Math.sin(angle) * flake.size * 1.65;
        ctx.moveTo(flake.x - dx, flake.y - dy);
        ctx.lineTo(flake.x + dx, flake.y + dy);
      }
      ctx.stroke();
    } else {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(flake.x, flake.y, flake.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawFrame(seconds: number) {
    const { width, height, flakes } = this;
    this.ctx.clearRect(0, 0, width, height);
    for (let i = 0; i < flakes.length; i++) {
      const flake = flakes[i];
      flake.swing += flake.swingSpeed * seconds;
      flake.x += (flake.driftSpeed + Math.sin(flake.swing) * 7) * seconds;
      flake.y += flake.fallSpeed * seconds;
      if (flake.y > height + 8 || flake.x < -18 || flake.x > width + 18) {
        flakes[i] = randomFlake(width, height, true);
      } else {
        this.paintFlake(flake);
      }
    }
    this.ctx.globalAlpha = 1;
  }

  private readonly render = (now: number) => {
    this.frameId = null;
    if (this.destroyed || document.hidden) return;

    const mobile = this.width < 640;
    const minFrameMs = mobile ? 1000 / 24 : 1000 / 30;
    const elapsed = this.lastDraw ? now - this.lastDraw : minFrameMs;
    if (elapsed >= minFrameMs) {
      const seconds = Math.min(elapsed / 1000, 0.08);
      this.lastDraw = now;
      this.drawFrame(seconds);
    }
    this.frameId = window.requestAnimationFrame(this.render);
  };

  private readonly stop = () => {
    if (this.frameId !== null) window.cancelAnimationFrame(this.frameId);
    this.frameId = null;
    this.lastDraw = 0;
  };

  private readonly resume = () => {
    if (this.destroyed || document.hidden || this.printPaused || this.frameId !== null) return;
    this.frameId = window.requestAnimationFrame(this.render);
  };

  private readonly onVisibilityChange = () => {
    if (document.hidden) this.stop();
    else this.resume();
  };

  private readonly scheduleResize = () => {
    // Mobile keyboards and fold/rotation changes can dispatch many resize
    // events in one frame. Recreate the canvas backing store only once.
    if (this.resizeFrameId !== null) return;
    this.resizeFrameId = window.requestAnimationFrame(() => {
      this.resizeFrameId = null;
      if (!this.destroyed) this.resizeCanvas();
    });
  };

  private readonly onBeforePrint = () => {
    this.printPaused = true;
    this.stop();
    this.ctx.clearRect(0, 0, this.width, this.height);
  };

  private readonly onAfterPrint = () => {
    this.printPaused = false;
    this.resume();
  };

  private observer?: ResizeObserver;

  start() {
    if (typeof ResizeObserver !== "undefined" && this.element.parentElement) {
      this.observer = new ResizeObserver(this.scheduleResize);
      this.observer.observe(this.element.parentElement);
    }
    this.resizeCanvas();
    window.addEventListener("resize", this.scheduleResize, { passive: true });
    window.addEventListener("beforeprint", this.onBeforePrint);
    window.addEventListener("afterprint", this.onAfterPrint);
    document.addEventListener("visibilitychange", this.onVisibilityChange);
    window.addEventListener("pagehide", this.stop);
    window.addEventListener("pageshow", this.resume);
    this.resume();
  }

  destroy() {
    this.observer?.disconnect();
    this.destroyed = true;
    this.stop();
    window.removeEventListener("resize", this.scheduleResize);
    if (this.resizeFrameId !== null) window.cancelAnimationFrame(this.resizeFrameId);
    this.resizeFrameId = null;
    window.removeEventListener("beforeprint", this.onBeforePrint);
    window.removeEventListener("afterprint", this.onAfterPrint);
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
    window.removeEventListener("pagehide", this.stop);
    window.removeEventListener("pageshow", this.resume);
    this.ctx.clearRect(0, 0, this.width, this.height);
  }
}
