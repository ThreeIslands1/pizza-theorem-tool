import React, { useRef, useState, useEffect } from "react";

// Default-exported React component. Interactive verifier for the "ピザの定理" (Pizza Theorem).
// - Click & drag the point inside the circle to move it.
// - Use the "回転 (theta)" スライダーで4本の直線の回転を変えます。
// - サンプル数を増やすと面積推定の精度が上がります（モンテカルロ法）。
// - 「再計算」ボタンでサンプリングをやり直します。

export default function PizzaTheoremTool() {
  const width = 640;
  const height = 640;
  const R = 280; // circle radius in px
  const cx = width / 2;
  const cy = height / 2;

  const [px, setPx] = useState(cx + 60); // point position
  const [py, setPy] = useState(cy - 20);
  const [theta, setTheta] = useState(0); // rotation in radians
  const [samples, setSamples] = useState(20000);
  const [counts, setCounts] = useState(Array(8).fill(0));
  const [lastSeed, setLastSeed] = useState(0);
  const [running, setRunning] = useState(false);

  const svgRef = useRef(null);
  const dragging = useRef(false);

  useEffect(() => {
    // run sampling when px/py/theta/samples/lastSeed change
    runSampling();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [px, py, theta, samples, lastSeed]);

  function insideCircle(x, y) {
    const dx = x - cx;
    const dy = y - cy;
    return dx * dx + dy * dy <= R * R;
  }

  function toLocalCoords(clientX, clientY) {
    const rect = svgRef.current.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    return { x, y };
  }

  function onMouseDown(e) {
    const { x, y } = toLocalCoords(e.clientX, e.clientY);
    if (insideCircle(x, y)) {
      dragging.current = true;
      setPx(x);
      setPy(y);
    }
  }
  function onMouseMove(e) {
    if (!dragging.current) return;
    const { x, y } = toLocalCoords(e.clientX, e.clientY);
    // clamp inside circle
    const dx = x - cx;
    const dy = y - cy;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > R) {
      const nx = cx + (dx / dist) * R * 0.999;
      const ny = cy + (dy / dist) * R * 0.999;
      setPx(nx);
      setPy(ny);
    } else {
      setPx(x);
      setPy(y);
    }
  }
  function onMouseUp() {
    dragging.current = false;
  }

  // Monte Carlo sampling: estimate areas of the 8 slices defined by 4 lines through (px,py)
  async function runSampling() {
    setRunning(true);
    // We'll run in a synchronous loop but chunked to keep UI responsive
    const target = Math.max(100, Math.min(200000, Math.floor(samples)));
    const localCounts = Array(8).fill(0);

    // Precompute angles boundaries
    const base = theta % (Math.PI * 2);
    const binSize = (Math.PI * 2) / 8;

    const cxf = cx;
    const cyf = cy;
    const pxf = px;
    const pyf = py;

    // We'll generate random points inside circle using rejection sampling
    const chunk = 5000;
    let done = 0;
    while (done < target) {
      const thisBatch = Math.min(chunk, target - done);
      for (let i = 0; i < thisBatch; i++) {
        // sample uniformly in circle by sqrt(r) trick
        const u = Math.random();
        const r = Math.sqrt(u) * R;
        const a = Math.random() * Math.PI * 2;
        const x = cxf + r * Math.cos(a);
        const y = cyf + r * Math.sin(a);

        // angle around (px,py)
        const ang = Math.atan2(y - pyf, x - pxf);
        let rel = ang - base;
        // normalize to [0, 2pi)
        rel = ((rel % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        const idx = Math.floor(rel / binSize) % 8;
        localCounts[idx]++;
      }
      done += thisBatch;
      // let UI breathe
      await new Promise((r) => setTimeout(r, 0));
    }

    setCounts(localCounts);
    setRunning(false);
  }

  function recompute() {
    setLastSeed((s) => s + 1);
  }

  const areaTotal = Math.PI * R * R;
  const estimatedAreas = counts.map((c) => (counts.reduce((a, b) => a + b, 0) === 0 ? 0 : (c / counts.reduce((a, b) => a + b, 0)) * areaTotal));

  const sumEven = estimatedAreas.filter((_, i) => i % 2 === 0).reduce((a, b) => a + b, 0);
  const sumOdd = estimatedAreas.filter((_, i) => i % 2 === 1).reduce((a, b) => a + b, 0);

  const difference = Math.abs(sumEven - sumOdd);

  return (
    <div className="p-4 font-sans" style={{ fontFamily: 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial' }}>
      <h1 className="text-2xl font-bold mb-2">ピザの定理 — インタラクティブ検証ツール</h1>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <svg
            ref={svgRef}
            width={width}
            height={height}
            onMouseDown={onMouseDown}
            onMouseMove={onMouseMove}
            onMouseUp={onMouseUp}
            onMouseLeave={onMouseUp}
            style={{ borderRadius: 8, background: '#f8fafc' }}
          >
            {/* circle */}
            <circle cx={cx} cy={cy} r={R} fill="#fff" stroke="#334155" strokeWidth={2} />

            {/* lines (8 rays) */}
            {[...Array(8)].map((_, i) => {
              const ang = theta + (i * Math.PI) / 4;
              const x1 = px + Math.cos(ang) * 2000;
              const y1 = py + Math.sin(ang) * 2000;
              const x2 = px - Math.cos(ang) * 2000;
              const y2 = py - Math.sin(ang) * 2000;
              return (
                <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#ef4444" strokeWidth={1.2} strokeDasharray="6 4" />
              );
            })}

            {/* arcs showing region colors (approx by drawing many radial points) */}
            {[...Array(8)].map((_, i) => {
              // draw region wedge by sampling arc from angle to angle+bin
              const startAng = theta + i * (Math.PI / 4);
              const endAng = startAng + Math.PI / 4;
              const steps = 60;
              const pathPts = [];
              // start at center: use point (px,py) then arc along circle boundary
              for (let s = 0; s <= steps; s++) {
                const a = startAng + ((endAng - startAng) * s) / steps;
                // compute intersection of ray (from p at angle a) with circle
                // parametric: p + t*(cos(a), sin(a)), find t such that |p + t*v - c| = R
                const vx = Math.cos(a);
                const vy = Math.sin(a);
                const dx = px - cx;
                const dy = py - cy;
                // solve (dx + t*vx)^2 + (dy + t*vy)^2 = R^2
                const A = vx * vx + vy * vy;
                const B = 2 * (dx * vx + dy * vy);
                const C = dx * dx + dy * dy - R * R;
                const disc = B * B - 4 * A * C;
                let t = 0;
                if (disc >= 0) {
                  const t1 = (-B + Math.sqrt(disc)) / (2 * A);
                  const t2 = (-B - Math.sqrt(disc)) / (2 * A);
                  // pick the positive one with largest t magnitude
                  t = Math.max(t1, t2);
                } else {
                  // no intersection — shouldn't happen for rays from inside
                  t = R;
                }
                const ix = px + vx * t;
                const iy = py + vy * t;
                pathPts.push(`${ix},${iy}`);
              }

              // small fill with low alpha to show slices
              return (
                <polyline
                  key={`poly-${i}`}
                  points={`${px},${py} ${pathPts.join(' ')}`}
                  fillOpacity={0.06}
                  strokeOpacity={0}
                />
              );
            })}

            {/* center point */}
            <circle cx={px} cy={py} r={6} fill="#0ea5e9" stroke="#0369a1" strokeWidth={1} />

            {/* labels: estimated areas */}
            {[...Array(8)].map((_, i) => {
              // compute label position roughly midway along wedge
              const a = theta + (i + 0.5) * (Math.PI / 4);
              const vx = Math.cos(a);
              const vy = Math.sin(a);
              const dx = px - cx;
              const dy = py - cy;
              // compute intersection as above
              const A = vx * vx + vy * vy;
              const B = 2 * (dx * vx + dy * vy);
              const C = dx * dx + dy * dy - R * R;
              const disc = B * B - 4 * A * C;
              let t = 0;
              if (disc >= 0) {
                const t1 = (-B + Math.sqrt(disc)) / (2 * A);
                const t2 = (-B - Math.sqrt(disc)) / (2 * A);
                t = Math.max(t1, t2);
              } else {
                t = R * 0.5;
              }
              const mx = px + vx * t * 0.55;
              const my = py + vy * t * 0.55;
              const area = estimatedAreas[i] || 0;
              const areaRel = (area / areaTotal) * 100 || 0;
              return (
                <g key={`label-${i}`}>
                  <text x={mx} y={my} fontSize={12} textAnchor="middle" dominantBaseline="middle" fill="#0f172a">
                    {areaRel.toFixed(1)}%
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <div>
          <div className="mb-2">
            <label className="block text-sm font-medium">回転 (theta): {((theta * 180) / Math.PI).toFixed(1)}°</label>
            <input
              type="range"
              min={0}
              max={360}
              value={(theta * 180) / Math.PI}
              onChange={(e) => setTheta((Number(e.target.value) * Math.PI) / 180)}
              className="w-full"
            />
          </div>

          <div className="mb-2">
            <label className="block text-sm font-medium">サンプル数: {samples.toLocaleString()}</label>
            <input
              type="range"
              min={1000}
              max={200000}
              step={1000}
              value={samples}
              onChange={(e) => setSamples(Number(e.target.value))}
              className="w-full"
            />
          </div>

          <div className="flex gap-2 items-center mb-4">
            <button
              className="px-3 py-1 rounded bg-sky-600 text-white font-semibold"
              onClick={() => recompute()}
              disabled={running}
            >
              再計算
            </button>
            <div className="text-sm text-slate-600">ドラッグで点を移動できます。円の外では移動できません。</div>
          </div>

          <div className="bg-white p-3 rounded shadow-sm">
            <h2 className="font-semibold mb-2">推定結果</h2>
            <table className="w-full text-sm">
              <thead>
                <tr>
                  <th className="text-left">スライス</th>
                  <th className="text-right">面積 (px²)</th>
                  <th className="text-right">割合</th>
                </tr>
              </thead>
              <tbody>
                {estimatedAreas.map((a, i) => (
                  <tr key={`row-${i}`}>
                    <td>#{i + 1}</td>
                    <td className="text-right">{a.toFixed(1)}</td>
                    <td className="text-right">{((a / areaTotal) * 100).toFixed(2)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="mt-3 text-sm">
              <div>偶数スライス合計: {sumEven.toFixed(2)} px²</div>
              <div>奇数スライス合計: {sumOdd.toFixed(2)} px²</div>
              <div className="mt-1 font-medium">差の絶対値: {difference.toFixed(4)} px²</div>
              <div className="text-xs text-slate-500 mt-1">理論上は差は 0 に近づきます（モンテカルロの誤差あり）。</div>
            </div>

            <div className="mt-3">
              <details>
                <summary className="cursor-pointer">説明（簡単）</summary>
                <div className="mt-2 text-sm text-slate-700">
                  このツールは、円内の点 P を中心に 4 本の直線（それぞれ 45° 回転）を引き、合計 8 個の領域に分けて
                  各領域の面積をモンテカルロ法で推定します。ピザの定理は、これら 8 つの領域を交互に足し合わせた合計が等しい
                  （差が 0）というものです。
                </div>
              </details>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-4 text-sm text-slate-600">
        <div>使い方: 円の中で点をドラッグ、回転スライダーで直線の向きを変え、再計算でサンプリングをやり直します。</div>
        <div>注: これは数値実験ツールです。厳密な幾何学的証明は別に示されます。</div>
      </div>
    </div>
  );
}
