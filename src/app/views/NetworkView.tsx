import Graph from 'graphology';
import forceAtlas2 from 'graphology-layout-forceatlas2';
import { LocateFixed, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { conceptLabel } from '../../engine/graph/view';
import { useProjectView } from '../hooks';
import { useStore } from '../store';
import { IconButton } from '../components/ui';

interface P {
  id: string;
  x: number;
  y: number;
  r: number;
  color: number;
  label: string;
  score: number;
}

function cssVar(name: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export function NetworkView() {
  const view = useProjectView();
  const { selected, select, theme } = useStore();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const cam = useRef({ x: 0, y: 0, k: 1 });
  const [hover, setHover] = useState<P | null>(null);
  const [, force] = useState(0);
  const redraw = () => force((n) => n + 1);

  const layout = useMemo(() => {
    if (!view) return null;
    const g = new Graph({ type: 'undirected' });
    const n = view.concepts.length;
    view.concepts.forEach((c, i) => {
      // Seed positions around topic centres so the layout settles quickly and repeatably.
      const ti = Math.max(0, view.topics.findIndex((t) => t.id === c.topicId));
      const ta = (ti / Math.max(1, view.topics.length)) * Math.PI * 2;
      const a = i * 2.399963;
      const rr = 20 + Math.sqrt(i) * 6;
      g.addNode(c.id, { x: Math.cos(ta) * 200 + Math.cos(a) * rr, y: Math.sin(ta) * 200 + Math.sin(a) * rr, size: 1 + c.score * 6 });
    });
    for (const r of view.relations) {
      if (r.from === r.to || !g.hasNode(r.from) || !g.hasNode(r.to)) continue;
      const w = r.type === 'related' ? 0.5 : r.type === 'uses' ? 1 : 2;
      if (g.hasEdge(r.from, r.to)) g.updateEdgeAttribute(r.from, r.to, 'weight', (x) => (x ?? 0) + w);
      else g.addEdge(r.from, r.to, { weight: w });
    }
    if (n > 1) {
      const settings = forceAtlas2.inferSettings(g);
      forceAtlas2.assign(g, { iterations: n > 400 ? 220 : 320, settings: { ...settings, gravity: 1.2, scalingRatio: 6, barnesHutOptimize: n > 300 }, getEdgeWeight: 'weight' });
    }
    const pts: P[] = view.concepts.map((c) => {
      const a = g.getNodeAttributes(c.id);
      return { id: c.id, x: a.x, y: a.y, r: 3.5 + c.score * 9, color: view.topicById.get(c.topicId)?.color ?? 0, label: conceptLabel(c), score: c.score };
    });
    // Scale so neighbouring concepts sit about 48px apart at 100% zoom, then push apart any that overlap.
    if (pts.length > 1) {
      const nn = pts.map((p) => {
        let best = Infinity;
        for (const q of pts) if (q !== p) best = Math.min(best, Math.hypot(p.x - q.x, p.y - q.y));
        return best;
      }).sort((a, b) => a - b);
      const median = nn[Math.floor(nn.length / 2)] || 1;
      const f = 48 / median;
      for (const p of pts) {
        p.x *= f;
        p.y *= f;
      }
      for (let it = 0; it < 30; it++) {
        let moved = false;
        for (let i = 0; i < pts.length; i++) {
          for (let j = i + 1; j < pts.length; j++) {
            const a = pts[i], b = pts[j];
            const min = a.r + b.r + 22;
            let dx = b.x - a.x, dy = b.y - a.y;
            let d = Math.hypot(dx, dy);
            if (d >= min) continue;
            if (d < 0.01) {
              dx = Math.cos(i + j);
              dy = Math.sin(i + j);
              d = 1;
            }
            const push = (min - d) / 2;
            a.x -= (dx / d) * push;
            a.y -= (dy / d) * push;
            b.x += (dx / d) * push;
            b.y += (dy / d) * push;
            moved = true;
          }
        }
        if (!moved) break;
      }
    }
    const byId = new Map(pts.map((p) => [p.id, p]));
    return { pts, byId };
  }, [view]);

  // Fit to screen when the layout changes.
  const fit = () => {
    const el = wrapRef.current;
    if (!el || !layout || !layout.pts.length) return;
    const xs = layout.pts.map((p) => p.x);
    const ys = layout.pts.map((p) => p.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const w = el.clientWidth, h = el.clientHeight;
    const k = Math.min((w - 160) / Math.max(1, maxX - minX), (h - 120) / Math.max(1, maxY - minY), 1.6);
    cam.current = { k, x: w / 2 - ((minX + maxX) / 2) * k, y: h / 2 - ((minY + maxY) / 2) * k };
    redraw();
  };
  useEffect(fit, [layout]);

  const neighbors = useMemo(() => {
    if (!selected || !view) return null;
    const s = new Set([selected]);
    for (const r of view.byConcept.get(selected) ?? []) {
      s.add(r.from);
      s.add(r.to);
    }
    return s;
  }, [selected, view]);

  // Draw.
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap || !layout || !view) return;
    const dpr = window.devicePixelRatio || 1;
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const { x: cx, y: cy, k } = cam.current;
    const tx = (p: P) => [p.x * k + cx, p.y * k + cy] as const;

    const colors = new Map<string, string>();
    const col = (name: string) => {
      if (!colors.has(name)) colors.set(name, cssVar(name));
      return colors.get(name)!;
    };

    // Edges
    for (const r of view.relations) {
      const a = layout.byId.get(r.from);
      const b = layout.byId.get(r.to);
      if (!a || !b) continue;
      const on = !neighbors || (neighbors.has(r.from) && neighbors.has(r.to) && (r.from === selected || r.to === selected));
      const [ax, ay] = tx(a);
      const [bx, by] = tx(b);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.strokeStyle = col(`--rel-${r.type}`);
      ctx.globalAlpha = on ? (r.type === 'related' ? 0.22 : neighbors ? 0.9 : 0.45) : 0.04;
      ctx.lineWidth = on && neighbors ? 1.6 : r.type === 'related' ? 0.6 : 1;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Nodes
    const sheet = col('--sheet');
    for (const p of layout.pts) {
      const [x, y] = tx(p);
      if (x < -40 || y < -40 || x > w + 40 || y > h + 40) continue;
      const dim = neighbors && !neighbors.has(p.id);
      const r = p.r * Math.max(0.6, Math.min(1.6, Math.sqrt(k)));
      ctx.globalAlpha = dim ? 0.15 : 1;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = col(`--topic-${p.color % 12}`);
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = sheet;
      ctx.stroke();
      if (p.id === selected) {
        ctx.beginPath();
        ctx.arc(x, y, r + 5, 0, Math.PI * 2);
        ctx.strokeStyle = col('--marker');
        ctx.lineWidth = 4;
        ctx.stroke();
      }
    }
    // Labels: the most important first, skipping any that would collide with one already drawn,
    // so dense areas stay readable and more names appear as you zoom in.
    ctx.textBaseline = 'middle';
    const ink = col('--ink');
    const paper = col('--paper');
    const placedBoxes: [number, number, number, number][] = [];
    const order = [...layout.pts].sort((a, b) => {
      const pa = (a.id === selected || a.id === hover?.id ? 3 : 0) + (neighbors?.has(a.id) ? 2 : 0) + a.score;
      const pb = (b.id === selected || b.id === hover?.id ? 3 : 0) + (neighbors?.has(b.id) ? 2 : 0) + b.score;
      return pb - pa;
    });
    for (const p of order) {
      if (neighbors && !neighbors.has(p.id)) continue;
      const [x, y] = tx(p);
      if (x < -100 || y < -20 || x > w + 100 || y > h + 20) continue;
      const r = p.r * Math.max(0.6, Math.min(1.6, Math.sqrt(k)));
      const strong = p.id === selected || p.score >= 0.6;
      ctx.font = `${strong ? 700 : 600} ${strong ? 13 : 12}px 'Atkinson Hyperlegible Next', system-ui, sans-serif`;
      const tw = ctx.measureText(p.label).width;
      const box: [number, number, number, number] = [x + r + 2, y - 9, x + r + 8 + tw, y + 9];
      const forced = p.id === selected || p.id === hover?.id;
      if (!forced && placedBoxes.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
      placedBoxes.push(box);
      ctx.globalAlpha = 1;
      ctx.lineWidth = 4;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = paper;
      ctx.strokeText(p.label, x + r + 5, y);
      ctx.fillStyle = ink;
      ctx.fillText(p.label, x + r + 5, y);
    }
  });

  // Interaction: pan, zoom, hover, click.
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const pick = (clientX: number, clientY: number) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const mx = clientX - rect.left;
    const my = clientY - rect.top;
    const { x: cx, y: cy, k } = cam.current;
    let best: P | null = null;
    let bestD = Infinity;
    for (const p of layout?.pts ?? []) {
      const dx = p.x * k + cx - mx;
      const dy = p.y * k + cy - my;
      const d = Math.hypot(dx, dy);
      const r = p.r * Math.max(0.6, Math.min(1.6, Math.sqrt(k))) + 4;
      if (d < r && d < bestD) {
        best = p;
        bestD = d;
      }
    }
    return best;
  };
  const zoomBy = (f: number, ox?: number, oy?: number) => {
    const el = wrapRef.current!;
    const px = ox ?? el.clientWidth / 2;
    const py = oy ?? el.clientHeight / 2;
    const c = cam.current;
    const k = Math.max(0.05, Math.min(8, c.k * f));
    cam.current = { k, x: px - ((px - c.x) / c.k) * k, y: py - ((py - c.y) / c.k) * k };
    redraw();
  };

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      zoomBy(Math.exp(-e.deltaY * 0.0015), e.clientX - rect.left, e.clientY - rect.top);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    let sized = false;
    const ro = new ResizeObserver(() => {
      if (!sized && wrapRef.current && wrapRef.current.clientWidth > 0) {
        sized = true;
        fit();
      } else redraw();
    });
    ro.observe(wrapRef.current!);
    return () => {
      el.removeEventListener('wheel', onWheel);
      ro.disconnect();
    };
  }, []);

  if (!view || !layout) return null;
  return (
    <div ref={wrapRef} className="relative h-full w-full overflow-hidden bg-paper">
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={`Network of ${layout.pts.length} concepts. Use the glossary for a text version.`}
        className="block cursor-grab touch-none active:cursor-grabbing"
        onPointerDown={(e) => {
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY, moved: false };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (d) {
            const dx = e.clientX - d.x;
            const dy = e.clientY - d.y;
            if (Math.abs(dx) + Math.abs(dy) > 2) d.moved = true;
            cam.current = { ...cam.current, x: cam.current.x + dx, y: cam.current.y + dy };
            d.x = e.clientX;
            d.y = e.clientY;
            redraw();
          } else {
            const p = pick(e.clientX, e.clientY);
            if (p?.id !== hover?.id) setHover(p);
          }
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          if (d && !d.moved) {
            const p = pick(e.clientX, e.clientY);
            select(p ? (p.id === selected ? null : p.id) : null);
          }
        }}
        style={{ cursor: hover ? 'pointer' : undefined }}
        data-theme-key={theme}
      />
      <div className="absolute left-3 top-3 flex items-center gap-0.5 rounded-lg border border-rule bg-sheet p-1 shadow-lift">
        <IconButton label="Zoom in" onClick={() => zoomBy(1.3)}>
          <ZoomIn className="h-4 w-4" />
        </IconButton>
        <IconButton label="Zoom out" onClick={() => zoomBy(1 / 1.3)}>
          <ZoomOut className="h-4 w-4" />
        </IconButton>
        <IconButton label="Fit to screen" onClick={fit}>
          <LocateFixed className="h-4 w-4" />
        </IconButton>
      </div>
    </div>
  );
}
