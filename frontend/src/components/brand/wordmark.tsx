import { WeoMark, type WeoState } from "./weo-mark";

export function Wordmark({ state = "idle", size = 32 }: { state?: WeoState; size?: number }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <WeoMark state={state} size={size} label="" />
      <span className="font-bold tracking-[-0.03em]" style={{ fontSize: size * 0.62 }}>
        Weo<span className="text-accent">Snap</span>
      </span>
    </span>
  );
}
