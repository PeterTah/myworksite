'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { forceCenter, forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationLinkDatum, type SimulationNodeDatum } from 'd3-force';
import type { GraphData } from '@/lib/search/engine';

type RawNode = GraphData['nodes'][number];
interface Node extends RawNode, SimulationNodeDatum {
  degree: number;
}
interface Edge extends SimulationLinkDatum<Node> {
  kind: 'link' | 'tag';
}

// Categorical palette (fixed order, never cycled); groups past the 8th share "Other" gray
const LIGHT = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
const DARK = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
const OTHER = { light: '#9ca3af', dark: '#6b7280' };

function useDark() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const read = () => setDark(document.documentElement.classList.contains('dark'));
    read();
    const mo = new MutationObserver(read);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => mo.disconnect();
  }, []);
  return dark;
}

/** Notes as dots, [[links]] as lines. Drag to move, scroll to zoom, click a dot to open the note. */
export default function GraphClient() {
  const router = useRouter();
  const dark = useDark();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<GraphData | null>(null);
  const [files, setFiles] = useState(false);
  const [tagLinks, setTagLinks] = useState(false);
  const [orphans, setOrphans] = useState(true);
  const [find, setFind] = useState('');
  const [hover, setHover] = useState<{ node: Node; x: number; y: number; w: number } | null>(null);
  const [showTable, setShowTable] = useState(false);

  useEffect(() => {
    let live = true;
    fetch(`/api/graph${files ? '?files=1' : ''}`)
      .then((r) => r.json())
      .then((d) => live && setData(d));
    return () => {
      live = false;
    };
  }, [files]);

  // Groups ordered by size so the biggest get the first (most distinct) hues
  const groups = useMemo(() => {
    const count = new Map<string, number>();
    for (const n of data?.nodes ?? []) count.set(n.group, (count.get(n.group) ?? 0) + 1);
    return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([g]) => g);
  }, [data]);
  const colorOf = useCallback(
    (group: string) => {
      const i = groups.indexOf(group);
      const pal = dark ? DARK : LIGHT;
      return i >= 0 && i < pal.length ? pal[i] : dark ? OTHER.dark : OTHER.light;
    },
    [groups, dark],
  );

  const graph = useMemo(() => {
    if (!data) return null;
    const nodes: Node[] = data.nodes.map((n) => ({ ...n, degree: 0 }));
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const edges: Edge[] = data.links.filter((l) => byId.has(l.source) && byId.has(l.target)).map((l) => ({ source: l.source, target: l.target, kind: 'link' as const }));
    for (const e of edges) {
      byId.get(e.source as string)!.degree++;
      byId.get(e.target as string)!.degree++;
    }
    if (tagLinks) {
      // Light connections between notes sharing a tag (capped per tag so big tags don't hairball)
      const byTag = new Map<string, Node[]>();
      for (const n of nodes) for (const t of n.tags) byTag.set(t, [...(byTag.get(t) ?? []), n]);
      for (const list of byTag.values()) {
        const l = list.slice(0, 12);
        for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) edges.push({ source: l[i].id, target: l[j].id, kind: 'tag' });
      }
    }
    const linked = new Set(edges.flatMap((e) => [e.source as string, e.target as string]));
    const shown = orphans ? nodes : nodes.filter((n) => linked.has(n.id));
    const shownIds = new Set(shown.map((n) => n.id));
    return { nodes: shown, edges: edges.filter((e) => shownIds.has(e.source as string) && shownIds.has(e.target as string)) };
  }, [data, tagLinks, orphans]);

  // Simulation + canvas drawing
  const view = useRef({ k: 1, x: 0, y: 0 });
  const drawRef = useRef<() => void>(() => {});
  const highlight = useRef<string | null>(null);
  const matchRef = useRef('');
  // Highlighting by title redraws without restarting the layout
  useEffect(() => {
    matchRef.current = find.trim().toLowerCase();
    drawRef.current();
  }, [find]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap || !graph) return;
    const ctx = canvas.getContext('2d')!;
    const { nodes, edges } = graph;
    let w = 0;
    let h = 0;

    const radius = (n: Node) => 4 + Math.sqrt(n.degree) * 2.2;
    const neighbors = new Map<string, Set<string>>();
    for (const e of edges) {
      const a = (e.source as Node).id ?? (e.source as string);
      const b = (e.target as Node).id ?? (e.target as string);
      if (!neighbors.has(a)) neighbors.set(a, new Set());
      if (!neighbors.has(b)) neighbors.set(b, new Set());
      neighbors.get(a)!.add(b);
      neighbors.get(b)!.add(a);
    }

    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const { k, x, y } = view.current;
      ctx.translate(x, y);
      ctx.scale(k, k);
      const hl = highlight.current;
      const match = matchRef.current;
      const near = hl ? neighbors.get(hl) ?? new Set<string>() : null;
      const dim = (id: string) => !!hl && id !== hl && !near!.has(id);

      for (const e of edges) {
        const s = e.source as Node;
        const t = e.target as Node;
        const active = hl && (s.id === hl || t.id === hl);
        ctx.strokeStyle = active ? (dark ? '#e5e7eb' : '#374151') : dark ? 'rgba(156,163,175,0.28)' : 'rgba(107,114,128,0.3)';
        ctx.lineWidth = (active ? 2 : 1) / k;
        ctx.setLineDash(e.kind === 'tag' ? [3 / k, 3 / k] : []);
        ctx.globalAlpha = hl && !active ? 0.25 : e.kind === 'tag' ? 0.6 : 1;
        ctx.beginPath();
        ctx.moveTo(s.x!, s.y!);
        ctx.lineTo(t.x!, t.y!);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      for (const n of nodes) {
        const isMatch = match && n.title.toLowerCase().includes(match);
        ctx.globalAlpha = dim(n.id) || (match && !isMatch) ? 0.2 : 1;
        const r = radius(n);
        ctx.beginPath();
        if (n.kind === 'fs') ctx.rect(n.x! - r, n.y! - r, r * 2, r * 2);
        else ctx.arc(n.x!, n.y!, r, 0, Math.PI * 2);
        ctx.fillStyle = colorOf(n.group);
        ctx.fill();
        // 2px surface ring keeps overlapping dots separable
        ctx.lineWidth = 2 / k;
        ctx.strokeStyle = dark ? '#030712' : '#ffffff';
        ctx.stroke();
        if (isMatch || n.id === hl) {
          ctx.lineWidth = 2.5 / k;
          ctx.strokeStyle = dark ? '#f9fafb' : '#111827';
          ctx.beginPath();
          ctx.arc(n.x!, n.y!, r + 3 / k, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // Labels: hubs always, everything when zoomed in, plus the hovered neighbourhood
      ctx.globalAlpha = 1;
      ctx.font = `${12 / k}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      for (const n of nodes) {
        const show = n.id === hl || near?.has(n.id) || (match && n.title.toLowerCase().includes(match)) || k > 1.6 || n.degree >= (nodes.length < 60 ? 1 : 4);
        if (!show || (hl && dim(n.id))) continue;
        const label = n.title.length > 40 ? `${n.title.slice(0, 38)}…` : n.title;
        ctx.lineWidth = 3 / k;
        ctx.strokeStyle = dark ? '#030712' : '#ffffff';
        ctx.strokeText(label, n.x!, n.y! + radius(n) + 13 / k);
        ctx.fillStyle = dark ? '#e5e7eb' : '#1f2937';
        ctx.fillText(label, n.x!, n.y! + radius(n) + 13 / k);
      }
    };
    drawRef.current = draw;

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      w = rect.width;
      h = rect.height;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      if (view.current.x === 0 && view.current.y === 0) view.current = { k: 1, x: w / 2, y: h / 2 };
      draw();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    const sim = forceSimulation<Node>(nodes)
      .force('link', forceLink<Node, Edge>(edges).id((d) => d.id).distance((e) => (e.kind === 'tag' ? 90 : 60)).strength((e) => (e.kind === 'tag' ? 0.05 : 0.5)))
      .force('charge', forceManyBody().strength(-140))
      .force('center', forceCenter(0, 0))
      .force('x', forceX(0).strength(0.04))
      .force('y', forceY(0).strength(0.04))
      .force('collide', forceCollide<Node>().radius((n) => radius(n) + 4))
      .on('tick', draw);

    // Pointer: pan, zoom, drag nodes, hover, click
    const toWorld = (cx: number, cy: number) => ({ x: (cx - view.current.x) / view.current.k, y: (cy - view.current.y) / view.current.k });
    const pick = (cx: number, cy: number) => {
      const p = toWorld(cx, cy);
      let best: Node | null = null;
      let bestD = Infinity;
      for (const n of nodes) {
        const d = Math.hypot(n.x! - p.x, n.y! - p.y);
        // Hit area larger than the dot
        if (d < radius(n) + 6 / view.current.k && d < bestD) {
          best = n;
          bestD = d;
        }
      }
      return best;
    };
    let drag: { node: Node | null; sx: number; sy: number; vx: number; vy: number; moved: boolean } | null = null;
    const local = (e: PointerEvent | WheelEvent) => {
      const r = canvas.getBoundingClientRect();
      return { cx: e.clientX - r.left, cy: e.clientY - r.top };
    };
    const onDown = (e: PointerEvent) => {
      const { cx, cy } = local(e);
      const node = pick(cx, cy);
      drag = { node, sx: cx, sy: cy, vx: view.current.x, vy: view.current.y, moved: false };
      canvas.setPointerCapture(e.pointerId);
      if (node) {
        node.fx = node.x;
        node.fy = node.y;
        sim.alphaTarget(0.2).restart();
      }
    };
    const onMove = (e: PointerEvent) => {
      const { cx, cy } = local(e);
      if (drag) {
        if (Math.hypot(cx - drag.sx, cy - drag.sy) > 3) drag.moved = true;
        if (drag.node) {
          const p = toWorld(cx, cy);
          drag.node.fx = p.x;
          drag.node.fy = p.y;
        } else {
          view.current.x = drag.vx + cx - drag.sx;
          view.current.y = drag.vy + cy - drag.sy;
          draw();
        }
        return;
      }
      const node = pick(cx, cy);
      highlight.current = node?.id ?? null;
      canvas.style.cursor = node ? 'pointer' : 'grab';
      setHover(node ? { node, x: cx, y: cy, w } : null);
      draw();
    };
    const onUp = (e: PointerEvent) => {
      if (drag?.node) {
        drag.node.fx = null;
        drag.node.fy = null;
        sim.alphaTarget(0);
        if (!drag.moved) router.push(drag.node.href);
      }
      drag = null;
      canvas.releasePointerCapture(e.pointerId);
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const { cx, cy } = local(e);
      const k = Math.min(4, Math.max(0.2, view.current.k * Math.exp(-e.deltaY * 0.0015)));
      const p = toWorld(cx, cy);
      view.current = { k, x: cx - p.x * k, y: cy - p.y * k };
      draw();
    };
    const onLeave = () => {
      highlight.current = null;
      setHover(null);
      draw();
    };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointerleave', onLeave);
    canvas.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      sim.stop();
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('wheel', onWheel);
    };
  }, [graph, colorOf, dark, router]);

  const legend = groups.slice(0, 8);
  const otherCount = groups.length - legend.length;
  const linkCount = data?.links.length ?? 0;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <h1 className="text-2xl font-bold">Graph</h1>
        <input
          value={find}
          onChange={(e) => setFind(e.target.value)}
          placeholder="Find a note…"
          className="w-56 rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-sm dark:border-gray-700 dark:bg-gray-900"
          aria-label="Highlight notes by title"
        />
        <label className="inline-flex items-center gap-1.5 text-sm"><input type="checkbox" checked={orphans} onChange={(e) => setOrphans(e.target.checked)} /> Unlinked notes</label>
        <label className="inline-flex items-center gap-1.5 text-sm"><input type="checkbox" checked={tagLinks} onChange={(e) => setTagLinks(e.target.checked)} /> Shared tags (dashed)</label>
        <label className="inline-flex items-center gap-1.5 text-sm" title="Markdown files in mapped folders that link or are linked (this computer only)"><input type="checkbox" checked={files} onChange={(e) => setFiles(e.target.checked)} /> Local files (squares)</label>
        <button type="button" onClick={() => setShowTable((v) => !v)} className="rounded-md border px-2.5 py-1 text-sm dark:border-gray-700">{showTable ? 'Show graph' : 'Show as table'}</button>
        <span className="text-sm text-gray-500">{data ? `${data.nodes.length} notes · ${linkCount} links` : 'Loading…'}</span>
      </div>

      {/* Legend: always present, names carry identity, not color alone */}
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-700 dark:text-gray-300" aria-label="Legend">
        {legend.map((g) => (
          <li key={g} className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: colorOf(g) }} />
            {g}
          </li>
        ))}
        {otherCount > 0 && (
          <li className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: dark ? OTHER.dark : OTHER.light }} />
            Other ({otherCount})
          </li>
        )}
      </ul>

      {showTable ? (
        <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-gray-900 dark:text-gray-400">
              <tr><th className="px-3 py-2">Note</th><th className="px-3 py-2">Group</th><th className="px-3 py-2 text-right">Links</th></tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {graph?.nodes.slice().sort((a, b) => b.degree - a.degree).map((n) => (
                <tr key={n.id}>
                  <td className="px-3 py-1.5"><Link href={n.href} className="text-blue-700 hover:underline dark:text-blue-300">{n.title}</Link></td>
                  <td className="px-3 py-1.5 text-gray-500">{n.group}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{n.degree}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div ref={wrapRef} className="relative h-[calc(100vh-14rem)] min-h-[420px] overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-950">
          <canvas ref={canvasRef} className="block touch-none" role="img" aria-label={`Graph of ${data?.nodes.length ?? 0} notes and their links. Use “Show as table” for a list.`} />
          {hover && (
            <div
              className="pointer-events-none absolute z-10 max-w-xs rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm shadow-lg dark:border-gray-700 dark:bg-gray-900"
              style={{ left: Math.max(4, Math.min(hover.x + 14, hover.w - 260)), top: hover.y + 14 }}
            >
              <div className="font-medium">{hover.node.title}</div>
              <div className="mt-0.5 flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
                <span className="inline-block h-2 w-2 rounded-full" style={{ background: colorOf(hover.node.group) }} />
                {hover.node.group} · {hover.node.degree} link{hover.node.degree !== 1 ? 's' : ''}
              </div>
              <div className="mt-1 text-xs text-gray-400">Click to open</div>
            </div>
          )}
          {data && data.links.length === 0 && (
            <p className="pointer-events-none absolute inset-x-0 bottom-4 text-center text-sm text-gray-500">
              No links yet. Type <code>[[</code> in a note to link it to another; links appear here.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
