import React, { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";

// The adding machine and its tape. The paper runs from the machine off the right edge of the screen.
// Pulling the paper to the right prints one column of marks at a time where it leaves the machine.
// Every mark is one start year in one country from the results file, the plan replayed on its real returns: nothing here is drawn for show.

const PAD = 6; // paper margin above and below the marks, px
const MIN_PITCH = 6;
const HEAD = 8; // the print head sits this far inside the tape window, px
const FRICTION_MS = 320; // how long a flick keeps the paper moving

const still = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

// The biggest mark that lets the whole tape fit on screen, with at least five rows.
function fit(n, width, height) {
  const usable = Math.max(30, height - 2 * PAD);
  for (let pitch = Math.floor(usable / 5); pitch >= MIN_PITCH; pitch--) {
    const rows = Math.floor(usable / pitch);
    const cols = Math.ceil(n / rows);
    if (cols * pitch <= width - 12 - HEAD || pitch === MIN_PITCH) return { pitch, rows, cols };
  }
  return { pitch: MIN_PITCH, rows: 5, cols: Math.ceil(n / 5) };
}

const Column = memo(function Column({ marks, first, on }) {
  return (
    <div className={on ? "col on" : "col"}>
      {marks.map((k, j) => (
        <span key={k.id} data-testid="square" data-ok={k.ok ? "1" : "0"} data-i={first + j} className={k.ok ? "sq ok" : "sq bad"} title={k.title} />
      ))}
    </div>
  );
});

// Reel, the adding machine. Its lever cranks with the paper, its eyes follow the tape out,
// it looks down at the print head when a blue mark comes out, and its mouth follows the verdict.
// The face changes only when the whole tape is out: round mouth for a clear miss, a wavy one when nobody can tell.
function Machine({ said, verdict, refs }) {
  const open = verdict === "too hopeful" || verdict === "too gloomy";
  const unsure = verdict === "cannot tell" || verdict === "too few to say";
  return (
    <div className="machine" ref={refs.machine}>
      <svg viewBox="0 0 200 240" aria-hidden="true">
        <g ref={refs.roll} className="roll">
          <circle cx="62" cy="42" r="31" fill="#FBF7EE" stroke="#2A2420" strokeWidth="4" />
          <circle cx="62" cy="42" r="21" fill="none" stroke="#6B625A" strokeWidth="1.5" strokeDasharray="30 8" />
          <circle cx="62" cy="42" r="9" fill="#2A2420" />
        </g>
        <rect x="28" y="222" width="36" height="14" rx="4" fill="#6B625A" />
        <rect x="126" y="222" width="36" height="14" rx="4" fill="#6B625A" />
        <rect className="shell" x="8" y="52" width="172" height="176" rx="20" fill="#2A2420" />
        <circle cx="68" cy="149" r="13" fill="#FBF7EE" /><circle cx="122" cy="149" r="13" fill="#FBF7EE" />
        <g ref={refs.pupils} className="pupils">
          <circle cx="71" cy="148" r="6" fill="#2A2420" /><circle cx="125" cy="148" r="6" fill="#2A2420" />
        </g>
        <g className="mouth">
          {open ? <ellipse cx="95" cy="177" rx="10" ry="7" fill="#F2EADB" />
            : unsure ? <path d="M73 178q5.5-9 11 0t11 0 11 0 11 0" fill="none" stroke="#F2EADB" strokeWidth="6" strokeLinecap="round" />
            : <rect x="75" y="172" width="40" height="9" rx="4.5" fill="#F2EADB" />}
        </g>
        <ellipse className="oh" cx="95" cy="177" rx="7" ry="7" fill="#F2EADB" />
        {[24, 60, 96, 132].map((x) => <rect key={x} x={x} y="196" width="30" height="8" rx="3" fill="#6B625A" />)}
        {[24, 60, 96, 132].map((x) => <rect key={x} x={x} y="209" width="30" height="8" rx="3" fill="#6B625A" />)}
      </svg>
      <div className="slot" />
      {/* The lever is drawn over the slot, so the arm shows at any tape height. */}
      <svg className="over" viewBox="0 0 200 240" aria-hidden="true">
        <g ref={refs.limb} className="limb">
          <line className="arm" x1="172" y1="92" x2="194" y2="52" strokeWidth="8" strokeLinecap="round" />
          <circle className="knob" cx="194" cy="48" r="10" />
        </g>
      </svg>
      <div className="display" aria-live="polite">
        <span className="whose">standard method</span>
        {said === null ? <span className="wait">…</span> : <b data-testid="said">{`${said}%`}</b>}
      </div>
    </div>
  );
}

const Scene = forwardRef(function Scene({ marks, said, verdict, happened, onDone }, ref) {
  const win = useRef(null);
  const strip = useRef(null);
  const feed = useRef(null);
  const refs = { machine: useRef(null), roll: useRef(null), limb: useRef(null), pupils: useRef(null) };
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [printed, setPrinted] = useState(0); // columns printed so far
  const [touched, setTouched] = useState(false);
  const [picked, setPicked] = useState(null);
  const s = useRef({ pos: 0, vel: 0, raf: 0, last: 0, auto: null, drag: null, printed: 0, fed: false, seen: false, marks: null, all: false, wince: 0, wt: 0 }).current;

  const n = marks.length;
  const geom = useMemo(() => (box.w && n ? fit(n, box.w, box.h) : { pitch: 12, rows: 1, cols: 0 }), [n, box.w, box.h]);
  const cols = useMemo(() => {
    const out = [];
    for (let c = 0; c < geom.cols; c++) out.push(marks.slice(c * geom.rows, (c + 1) * geom.rows));
    return out;
  }, [marks, geom.rows, geom.cols]);
  const full = geom.cols * geom.pitch;
  const g = useRef({ full, pitch: geom.pitch, cols });
  g.current = { full, pitch: geom.pitch, cols };

  // Put the paper at s.pos. Only transforms change here, so a pull never lays the page out again.
  const draw = useCallback((quiet) => {
    const { full: F, pitch, cols: C } = g.current;
    const pos = s.pos;
    if (strip.current) strip.current.style.transform = `translate3d(${pos - F + HEAD}px,0,0)`;
    if (feed.current) feed.current.style.backgroundPositionX = `${(pos % 24).toFixed(1)}px`;
    const period = Math.max(pitch * 2, 30);
    // The lever rests when the tape is all out. On a phone the tape is tall, so the swing is short and stays off the marks.
    const crank = F > 0 && pos >= F - 0.5 ? 0 : 0.5 - 0.5 * Math.cos((2 * Math.PI * pos) / period);
    const swing = typeof innerWidth === "number" && innerWidth < 760 ? 14 : 44;
    if (refs.limb.current) refs.limb.current.style.transform = `rotate(${(crank * swing).toFixed(2)}deg)`;
    if (refs.roll.current) refs.roll.current.style.transform = `rotate(${(pos * 1.4).toFixed(1)}deg)`;
    const now = performance.now();
    const down = now < s.wince;
    if (refs.pupils.current) refs.pupils.current.style.transform = down ? "translate(3px,6px)" : `translate(${(F ? (pos / F) * 5 : 0).toFixed(2)}px,0)`;
    const p = Math.max(0, Math.min(C.length, Math.floor((pos + 0.5) / pitch)));
    if (p !== s.printed) {
      let blue = false;
      for (let c = Math.max(0, s.printed); c < p && !quiet; c++) if (C[c].some((k) => !k.ok)) blue = true;
      if (blue) {
        s.wince = now + 420;
        refs.machine.current?.classList.add("wince");
        clearTimeout(s.wt);
        s.wt = setTimeout(() => { refs.machine.current?.classList.remove("wince"); draw(true); }, 430);
      }
      s.printed = p;
      setPrinted(p);
    }
    if (F > 0 && pos >= F - 0.5) s.all = true;
  }, []);

  const tick = useCallback((t) => {
    const F = g.current.full;
    const dt = Math.min(48, t - (s.last || t));
    s.last = t;
    let more = false;
    if (s.auto) {
      const a = s.auto;
      const u = Math.min(1, (t - a.t0) / a.dur);
      const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2; // ease in and out, like a hand on a crank
      s.pos = a.from + ((a.to ?? F) - a.from) * e;
      if (u >= 1) s.auto = null; else more = true;
    } else if (!s.drag && s.vel > 0.02) {
      s.pos = Math.min(F, s.pos + s.vel * dt);
      s.vel *= Math.exp(-dt / FRICTION_MS);
      if (s.pos >= F) s.vel = 0;
      more = s.vel > 0.02;
    }
    draw();
    s.raf = more ? requestAnimationFrame(tick) : 0;
    if (!more) s.last = 0;
  }, [draw]);

  const run = useCallback(() => { if (!s.raf) { s.last = 0; s.raf = requestAnimationFrame(tick); } }, [tick]);

  // The main button: feed the whole tape through. If it is already out, tear it off and print it again.
  const pull = useCallback(() => {
    setTouched(true);
    s.vel = 0;
    if (s.all) { s.all = false; s.pos = 0; draw(true); }
    if (still()) { s.auto = null; s.all = true; s.pos = g.current.full; draw(true); return; }
    const F = g.current.full;
    s.auto = { from: s.pos, to: null, t0: performance.now(), dur: Math.max(900, Math.min(2600, 700 + (F - s.pos) * 2)) };
    run();
  }, [draw, run]);
  useImperativeHandle(ref, () => ({ pull }), [pull]);

  useLayoutEffect(() => {
    const el = win.current;
    const measure = () => setBox((b) => (b.w === el.clientWidth && b.h === el.clientHeight ? b : { w: el.clientWidth, h: el.clientHeight }));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // A different plan or spending level is a different tape: the machine prints it straight away, from the start,
  // so moving the slider shows its effect without a second press. A resize keeps what was pulled.
  useLayoutEffect(() => {
    const fresh = s.marks !== marks;
    s.marks = marks;
    s.printed = -1;
    if (fresh && s.seen && full) {
      s.vel = 0; s.all = false; s.auto = null;
      if (still()) { s.pos = full; draw(true); }
      else {
        s.pos = 0;
        draw(true);
        s.auto = { from: 0, to: null, t0: performance.now(), dur: 900 };
        run();
      }
    } else {
      s.pos = s.all ? full : Math.min(s.pos, full);
      draw(true);
    }
    if (full) s.seen = true;
    setPicked(null);
  }, [full, marks, draw, run]);

  // Alive on arrival: the machine feeds the first third of the tape by itself. The rest is the visitor's to pull.
  useEffect(() => {
    if (!full || s.fed) return;
    s.fed = true;
    const to = Math.min(full, geom.pitch * Math.max(3, Math.ceil(geom.cols / 3)));
    if (s.auto || s.pos >= to) return;
    if (still()) { s.pos = to; draw(); return; }
    s.auto = { from: s.pos, to, t0: performance.now() + 350, dur: 900 };
    const id = setTimeout(run, 350);
    return () => clearTimeout(id);
  }, [full, geom.pitch, draw, run]);

  useEffect(() => () => { cancelAnimationFrame(s.raf); clearTimeout(s.wt); }, []);

  const onDown = (e) => {
    if (e.button) return;
    s.auto = null; s.vel = 0;
    s.drag = { x: e.clientX, t: e.timeStamp, moved: 0, target: e.target };
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setTouched(true);
  };
  const onMove = (e) => {
    const d = s.drag;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dt = Math.max(1, e.timeStamp - d.t);
    d.x = e.clientX; d.t = e.timeStamp; d.moved += Math.abs(dx);
    if (dx > 0) {
      s.pos = Math.min(g.current.full, s.pos + dx);
      s.vel = 0.6 * (dx / dt) + 0.4 * s.vel;
      draw();
    } else s.vel = 0; // paper does not go back in
  };
  const onUp = (e) => {
    const d = s.drag;
    if (!d) return;
    s.drag = null;
    if (d.moved < 6) {
      const i = d.target?.dataset?.i;
      setPicked(i === undefined ? null : Number(i));
      s.vel = 0;
      return;
    }
    if (e.timeStamp - d.t > 80) s.vel = 0;
    s.vel = Math.min(s.vel, 4);
    if (s.vel > 0.05 && !still()) run();
  };
  const onKey = (e) => {
    const F = g.current.full;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { s.auto = null; s.pos = Math.min(F, (Math.floor(s.pos / geom.pitch + 0.01) + 1) * geom.pitch); }
    else if (e.key === "End") { s.auto = null; s.pos = F; }
    else return;
    e.preventDefault();
    setTouched(true);
    draw();
  };

  const shown = Math.min(n, printed * geom.rows);
  let out = 0;
  for (let i = 0; i < shown; i++) if (!marks[i].ok) out++;
  const done = geom.cols > 0 && printed >= geom.cols;
  useEffect(() => { onDone?.(done); }, [done, onDone]);
  const pick = picked !== null && picked < shown ? marks[picked] : null;

  return (
    <div className={"scene" + (touched ? "" : " fresh")}>
      <Machine said={said} verdict={done ? verdict : null} refs={refs} />
      <div
        className="tape" ref={win} tabIndex={0} role="slider" aria-label="Paper tape. Right arrow prints the next column of past retirements."
        aria-valuemin={0} aria-valuemax={n} aria-valuenow={shown} aria-valuetext={`${shown} of ${n} printed, ${out} ran out`}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onKeyDown={onKey}
      >
        <div className="feed" ref={feed} />
        <div className="strip" ref={strip} style={{ width: full, "--pitch": `${geom.pitch}px`, "--gap": `${geom.pitch >= 24 ? 4 : geom.pitch >= 20 ? 3 : geom.pitch >= 17 ? 2 : 1}px` }}>
          {cols.map((c, i) => <Column key={i} marks={c} first={i * geom.rows} on={i < printed} />)}
          <svg className="grip" viewBox="0 0 44 24" aria-hidden="true"><path d="M4 4l8 8-8 8M18 4l8 8-8 8M32 4l8 8-8 8" fill="none" stroke="#2A2420" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </div>
      </div>
      {/* The legend counts with the tape. When the last column is out, the result is stamped beside it. */}
      <p className="tally">
        <span><i className="key ok" />lasted <b data-testid="lasted-so-far">{shown - out}</b></span>
        <span><i className="key bad" />ran out <b data-testid="out-so-far">{out}</b></span>
        {n > 0 && (done && happened !== null
          ? <span className="stamp" data-testid="stamp">{`${happened}% lasted`}</span>
          : <span className="sofar" data-testid="printed">{`${shown}/${n} printed`}</span>)}
      </p>
      <p className="readout" role="status">{pick ? pick.title : ""}</p>
    </div>
  );
});

export default Scene;
