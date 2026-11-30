"use client";

import { useEffect, useRef } from "react";
import { LOGO_SCALES, LOOP_COUNT, STROKE, VIEWBOX, wavePath } from "./weo-wave";

export type WeoState = "idle" | "listening" | "thinking" | "speaking";

type Props = {
  state?: WeoState;
  /** Live audio level 0..1 (e.g. TTS output). Omit to simulate speech while speaking. */
  level?: number;
  size?: number | string;
  className?: string;
  label?: string;
};

const LOGO_D = wavePath();

/** Target loop heights for a state at time t (seconds). */
function targetScales(state: WeoState, t: number, level: number | undefined, out: number[]) {
  for (let i = 0; i < LOOP_COUNT; i++) {
    switch (state) {
      case "idle":
        out[i] = LOGO_SCALES[i];
        break;
      case "listening": // slow breath, the logo stays recognisable
        out[i] = 1 + 0.1 * Math.sin(t * 2.2 + i * 0.7);
        break;
      case "thinking": // a pulse travelling left to right
        out[i] = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * 5 - i * 0.9));
        break;
      case "speaking": {
        // Syllable-like envelope unless a real level is supplied.
        const energy = level ?? 0.55 + 0.45 * Math.abs(Math.sin(t * 6.3) * Math.sin(t * 2.1 + 1));
        const jitter = 0.5 + 0.5 * Math.sin(t * (9 + i * 1.7) + i * 2.3);
        out[i] = 0.25 + energy * (0.45 + 0.75 * jitter);
        break;
      }
    }
  }
}

export function WeoMark({ state = "idle", level, size = 96, className = "", label = "WeoSnap" }: Props) {
  const pathRef = useRef<SVGPathElement>(null);
  const stateRef = useRef(state);
  const levelRef = useRef(level);
  useEffect(() => {
    stateRef.current = state;
    levelRef.current = level;
  }, [state, level]);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reduce.matches) return; // static logo, CSS also disables the halo

    const current = [...LOGO_SCALES];
    const target = [...LOGO_SCALES];
    let raf = 0;
    const tick = (ms: number) => {
      targetScales(stateRef.current, ms / 1000, levelRef.current, target);
      // Ease toward the target so state changes morph instead of snapping.
      const k = stateRef.current === "speaking" ? 0.35 : 0.12;
      for (let i = 0; i < LOOP_COUNT; i++) current[i] += (target[i] - current[i]) * k;
      pathRef.current?.setAttribute("d", wavePath(current));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <span
      {...(label
        ? { role: "img", "aria-label": `${label}${state === "idle" ? "" : `, ${state}`}` }
        : { "aria-hidden": true })}
      data-state={state}
      className={`weo-mark relative inline-grid place-items-center ${className}`}
      style={{ width: size, height: size }}
    >
      <span aria-hidden className="weo-mark__halo absolute inset-[-12%] rounded-full" />
      <svg aria-hidden viewBox={VIEWBOX} className="weo-mark__svg relative h-[82%] w-[82%] overflow-visible">
        <path
          ref={pathRef}
          d={LOGO_D}
          fill="none"
          stroke="currentColor"
          strokeWidth={STROKE}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}
