import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Progress } from "@/lib/fidelity";

/** Ferramentas de barbearia desenhadas em 24x24 (traço), usadas nos carimbos. */
const TOOLS = {
  tesoura: (
    <>
      <circle cx="6" cy="6" r="3" />
      <circle cx="6" cy="18" r="3" />
      <path d="M20 4 8.12 15.88M14.47 14.48 20 20M8.12 8.12 12 12" />
    </>
  ),
  navalha: (
    <>
      <path d="M2.8 12.6 12.2 3.2l3.3 3.3-5.6 5.6c-.9.9-2.3 1-3.3.3z" />
      <path d="M10.6 11.4 20.2 21" strokeWidth="3" />
      <circle cx="10.4" cy="11.6" r=".6" />
    </>
  ),
  pente: (
    <>
      <path d="M3 7.5h18v4H3z" />
      <path d="M5 11.5v6.5M8 11.5v6.5M11 11.5v6.5M14 11.5v6.5M17 11.5v6.5M20 11.5v4" />
    </>
  ),
  pincel: (
    <>
      <path d="M9.6 14.2h4.8l-.5 6.8h-3.8z" />
      <path d="M8.2 14.2c-2-2.8-1.6-8.3 3.8-10.4 5.4 2.1 5.8 7.6 3.8 10.4z" />
      <path d="M12 7v4.5" />
    </>
  ),
  bigode: (
    <path d="M12 11.6c-1.3-2.1-4.7-3.4-7.3-.8-.9.9-.6 2.3-2.2 2.5 2.4 2.2 5.8 2 9.5-.7 3.7 2.7 7.1 2.9 9.5.7-1.6-.2-1.3-1.6-2.2-2.5-2.6-2.6-6-1.3-7.3.8z" />
  ),
} as const;
const TOOL_ORDER = ["tesoura", "navalha", "pente", "pincel", "bigode"] as const;

const ROT = [-11, 7, -4, 12, -8, 5, -13, 9, -3, 6, -9, 4, -6, 10, -2, 8, -12, 3, -7, 11];

/** Filtro SVG de borda irregular de carimbo. Colocar uma vez na página. */
export function InkDefs() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true" focusable="false">
      <defs>
        <filter id="lc-ink" x="-15%" y="-15%" width="130%" height="130%">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="4" result="warp" />
          <feDisplacementMap in="SourceGraphic" in2="warp" scale="1.9" xChannelSelector="R" yChannelSelector="G" result="rough" />
          <feTurbulence type="fractalNoise" baseFrequency="1.9" numOctaves="1" seed="11" result="grain" />
          <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -1.7 0 0 0 1.55" result="mask" />
          <feComposite in="rough" in2="mask" operator="in" />
        </filter>
      </defs>
    </svg>
  );
}

function stampDate(iso: string) {
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function InkStamp({ index, date, prize }: { index: number; date?: string; prize: boolean }) {
  const tool = TOOL_ORDER[index % TOOL_ORDER.length];
  return (
    <svg viewBox="0 0 48 48" className="lc-ink" aria-hidden="true">
      <g filter="url(#lc-ink)">
        <circle cx="24" cy="24" r="21" fill="none" stroke="currentColor" strokeWidth="2.6" />
        <circle cx="24" cy="24" r="17.3" fill="none" stroke="currentColor" strokeWidth="1" />
        {prize ? (
          <>
            <path d="M24 9.5l2.3 4.8 5.2.7-3.8 3.6 1 5.2-4.7-2.5-4.7 2.5 1-5.2-3.8-3.6 5.2-.7z" fill="currentColor" />
            <text x="24" y="31.5" textAnchor="middle" fontSize="6.4" fontWeight="700" fill="currentColor" style={{ fontFamily: "var(--font-sans)", letterSpacing: "0.5px" }}>
              GRÁTIS
            </text>
          </>
        ) : (
          <g transform="translate(14.6 8.4) scale(0.78)" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            {TOOLS[tool]}
          </g>
        )}
        {date && (
          <text x="24" y={prize ? 38.5 : 37.6} textAnchor="middle" fontSize="6.2" fill="currentColor" style={{ fontFamily: "ui-monospace, monospace" }}>
            {stampDate(date)}
          </text>
        )}
      </g>
    </svg>
  );
}

/** Inclina o cartão acompanhando o dedo/mouse (e o giroscópio no Android), com reflexo de luz. */
function TiltCard({ className, children }: { className: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const set = (x: number, y: number) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        el.style.setProperty("--rx", `${(-y * 7).toFixed(2)}deg`);
        el.style.setProperty("--ry", `${(x * 9).toFixed(2)}deg`);
        el.style.setProperty("--gx", `${(50 + x * 45).toFixed(1)}%`);
        el.style.setProperty("--gy", `${(50 + y * 45).toFixed(1)}%`);
      });
    };
    const clamp = (n: number) => Math.max(-1, Math.min(1, n));
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      set(clamp(((e.clientX - r.left) / r.width) * 2 - 1), clamp(((e.clientY - r.top) / r.height) * 2 - 1));
    };
    const leave = () => set(0, 0);
    const orient = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return;
      set(clamp(e.gamma / 28), clamp((e.beta - 50) / 28));
    };
    const DOE = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: unknown } }).DeviceOrientationEvent;
    const useGyro = !!DOE && typeof DOE.requestPermission !== "function";

    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    if (useGyro) window.addEventListener("deviceorientation", orient);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
      if (useGyro) window.removeEventListener("deviceorientation", orient);
    };
  }, []);

  return (
    <div className="lc-tilt">
      <div ref={ref} className={className}>
        {children}
        <div className="lc-glare" aria-hidden="true" />
      </div>
    </div>
  );
}

export function PunchCard({
  shopName,
  reward,
  clientName,
  serial,
  p,
  dates,
  animate = false,
}: {
  shopName: string;
  reward: string;
  clientName: string;
  serial: number;
  p: Progress;
  /** datas (ISO) dos carimbos que estão no cartão, em ordem */
  dates: string[];
  animate?: boolean;
}) {
  const cols = p.needed <= 10 ? 5 : 6;
  const complete = p.filled === p.needed;
  return (
    <>
      <InkDefs />
      <TiltCard className={`lc-card${complete ? " is-complete" : ""}${animate ? " is-live" : ""}`}>
        <div className="lc-body">
          <div className="lc-card-head">
            <span className="lc-kicker">Cartão fidelidade</span>
            <span className="lc-serial">Nº {String(serial).padStart(4, "0")}</span>
          </div>
          <div className="lc-card-shop">{shopName}</div>
          <div className="lc-holder">
            <span>Titular</span>
            <b>{clientName}</b>
          </div>
          <div className="lc-slots" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }} role="img" aria-label={`${p.filled} de ${p.needed} carimbos`}>
            {Array.from({ length: p.needed }, (_, i) => {
              const filled = i < p.filled;
              const prize = i === p.needed - 1;
              const latest = i === p.filled - 1;
              return (
                <div
                  key={i}
                  className={`lc-slot${filled ? " on" : ""}${prize ? " prize" : ""}${animate && filled ? (latest ? " slam" : " fade") : ""}`}
                  style={{ ["--rot" as string]: `${ROT[i % ROT.length]}deg`, ["--i" as string]: i }}
                >
                  {filled ? <InkStamp index={i} date={dates[i]} prize={prize} /> : <span className="lc-slot-num">{prize ? "Grátis" : i + 1}</span>}
                </div>
              );
            })}
          </div>
          <div className="lc-card-foot">
            {p.needed} carimbos = {reward}
          </div>
        </div>
        <div className="lc-stub" aria-hidden="true">
          <span>Vale {reward}</span>
        </div>
        {p.available > 0 && (
          <div className="lc-liberado" aria-hidden="true">
            <span>Liberado</span>
          </div>
        )}
      </TiltCard>
    </>
  );
}

/** Placar de virar (split-flap). Conta de `from` até `to`. */
export function FlipCounter({ from, to }: { from: number; to: number }) {
  const [state, setState] = useState({ cur: from, prev: from });

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || from === to) {
      setState({ cur: to, prev: to });
      return;
    }
    let cur = from;
    let t: ReturnType<typeof setTimeout>;
    const step = () => {
      if (cur === to) return;
      const next = cur > to ? cur - 1 : cur + 1;
      setState({ cur: next, prev: cur });
      cur = next;
      t = setTimeout(step, 230);
    };
    t = setTimeout(step, 900);
    return () => clearTimeout(t);
  }, [from, to]);

  const a = String(state.cur).padStart(2, "0");
  const b = String(state.prev).padStart(2, "0");
  return (
    <span className="lc-flaps" role="img" aria-label={String(to)}>
      {[0, 1].map((i) => (
        <Flap key={i} cur={a[i]} prev={b[i]} />
      ))}
    </span>
  );
}

function Flap({ cur, prev }: { cur: string; prev: string }) {
  const changed = cur !== prev;
  return (
    <span className="lc-flap" aria-hidden="true">
      <span className="lc-half top"><span>{cur}</span></span>
      <span className="lc-half bottom"><span>{changed ? prev : cur}</span></span>
      {changed && (
        <>
          <span key={`f${prev}${cur}`} className="lc-half top fold"><span>{prev}</span></span>
          <span key={`u${prev}${cur}`} className="lc-half bottom unfold"><span>{cur}</span></span>
        </>
      )}
    </span>
  );
}

export function WhatsIcon({ size = 18, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M20.5 11.6a8.6 8.6 0 0 1-12.7 7.5L3.4 20.6l1.5-4.3a8.6 8.6 0 1 1 15.6-4.7z" />
      <path d="M9 8.3c0 3.4 3.3 6.7 6.7 6.7l1-1.7-2.1-1-1 .9c-1-.5-2.3-1.8-2.8-2.8l.9-1-1-2.1z" fill="currentColor" stroke="none" />
    </svg>
  );
}
