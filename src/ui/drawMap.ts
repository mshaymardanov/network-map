import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type Simulation } from 'd3-force'
import { circlesOf, closenessOf, getSettings, typesOf, findBridges, isDormant, nameKey, relationshipTypes, type MapData, type Person, type RelationshipType } from '../data'
import { initials, inkOn } from './face'
import { t } from './strings'
import { device } from './theme'

export type Selected = { person: number } | { circle: string } | null
export interface Covered { bottom: number; right: number } // part of the screen behind a card or buttons
export const CROWDED = 50 // with more people than this, circles show as one ball each until tapped

export interface Circle { key: string; name: string; people: Person[]; type: RelationshipType; home: [number, number] }
interface Dot { id: string; person?: Person; circle?: Circle; group?: Circle; me?: boolean; type: RelationshipType | 'me'; r: number; bridge: boolean; shine?: number // shine: how far the glow reaches, more with more connections
  x: number; y: number; vx?: number; vy?: number; fx?: number | null; fy?: number | null // where the forces put it
  px: number; py: number; sx: number; sy: number; sr: number; on: boolean // where it is shown now
  el: SVGGElement; parts: Record<'glow' | 'shade' | 'halo' | 'ball', SVGElement> & { photo?: SVGImageElement; kinds?: SVGCircleElement[]; spots?: SVGCircleElement[] }; text: SVGTextElement; label: SVGTextElement; name: string }
interface Line { source: Dot; target: Dot; kind: 'strong' | 'weak' | 'know' | 'bridge'; el: SVGPathElement }

/** Circles by size, each with the relationship type most of its people have. People without a circle are not in one. */
export function groupCircles(people: Person[]) {
  const circles = new Map<string, Circle>()
  for (const p of people) {
    const key = nameKey(p.circle)
    if (!key) continue
    if (!circles.has(key)) circles.set(key, { key, name: p.circle, people: [], type: 'other', home: [0, 0] })
    circles.get(key)!.people.push(p)
  }
  for (const c of circles.values()) {
    const count = (type: RelationshipType) => c.people.filter((p) => p.relationshipType === type).length
    c.type = [...relationshipTypes].sort((a, b) => count(b) - count(a))[0]
  }
  return circles
}

let opened = false // people float out from you only the first time
const unfolded = new Set<string>() // circles the user opened; they stay open until closed, also when the map is drawn again

export function drawMap(svg: SVGSVGElement, data: MapData, onSelect: (s: Selected) => void, first: Selected, covered: Covered, onOpen: (open: number, all: number) => void, onDrop: (person: Person, circle: Circle) => void) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  svg.classList.toggle('simple', getSettings().simpleMap) // no glow or pulses
  const NS = 'http://www.w3.org/2000/svg'
  const make = <K extends keyof SVGElementTagNameMap>(tag: K, cls: string, parent: Element) => {
    const e = document.createElementNS(NS, tag)
    if (cls) e.setAttribute('class', cls)
    return parent.appendChild(e)
  }
  const set = (e: Element, values: Record<string, number | string>) => { for (const k in values) e.setAttribute(k, String(values[k])) }

  const wake = () => { if (!frame && !document.hidden) frame = requestAnimationFrame(draw) }
  const again = () => { labelsAt = -1e9; wake() } // names need placing again
  const pressable = (e: SVGElement, press: () => void) => {
    e.addEventListener('keydown', (k) => { if (k.key === 'Enter' || k.key === ' ') { k.preventDefault(); press() } })
    e.addEventListener('click', (c) => { if (!c.detail) press() }) // screen readers click without a finger or mouse
  }

  const circles = groupCircles(data.people), bridges = findBridges(data), crowded = data.people.length > CROWDED
  const real = [...circles.values()].filter((c) => c.people.length > 1) // one person alone is not drawn as a circle
  const membersOf = (c: Circle) => data.people.filter((p) => circlesOf(p).includes(c.key)).length // also those whose home is elsewhere
  const circleOf = (p: Person) => real.find((c) => c.key === nameKey(p.circle))
  const knows = new Map<number, number>()
  data.links.flat().forEach((id) => knows.set(id, (knows.get(id) ?? 0) + 1))

  let W = 0, H = 0, view = { k: 1, x: 0, y: 0 }, goal = view
  let dots: Dot[] = [], lines: Line[] = [], hulls: { circle: Circle; el: SVGCircleElement; label: SVGTextElement; box: [number, number]; at: [number, number, number] }[] = []
  let hover: Dot | null = null
  let sim: Simulation<Dot, undefined> | undefined, sel = first, room = covered, held: Dot | null = null, labelsAt = -1e9, frame = 0, drawn = false, lastAt = 0

  // --- what is on the map ---
  const openCircle = () => !sel ? undefined : 'circle' in sel ? sel.circle : nameKey(data.people.find((p) => 'person' in sel! && p.id === sel.person)?.circle ?? '')

  function build() {
    const old = new Map(dots.map((d) => [d.id, d])), focused = (document.activeElement as SVGElement | null)?.dataset?.id
    svg.innerHTML = gradients()
    const under = make('g', '', svg), wires = make('g', '', svg), over = make('g', '', svg), names = make('g', '', svg)
    const dotOf = new Map<number, Dot>()
    dots = []; lines = []; hulls = []
    const dot = (d: Pick<Dot, 'id' | 'type' | 'r' | 'name'> & Partial<Dot>, says: string, inside: string) => {
      const from = old.get(d.id) ?? (d.group && old.get('c' + d.group.key))
      const el = make('g', 'dot3d', over)
      el.dataset.id = d.id
      set(el, { tabindex: 0, role: 'button', 'aria-label': d.me ? t.map.you : says })
      const parts = { glow: make('circle', 'glow', el), shade: make('ellipse', '', el), halo: make('circle', 'halo', el), ball: make('circle', '', el) }
      parts.glow.style.animationDelay = `${-dots.length * .83}s`
      const text = make('text', 'initial', el), label = make('text', d.circle ? 'circlename' : 'name', names)
      text.textContent = inside; label.textContent = d.me ? '' : d.name
      if (!d.bridge) parts.halo.remove()
      if (d.person?.photo) { // the photo sits inside the ball, leaving a thin ring of the relationship colour
        const photo = make('image', 'photo', el)
        set(photo, { href: d.person.photo, preserveAspectRatio: 'xMidYMid slice' })
        Object.assign(parts, { photo }); text.textContent = ''
      }
      const full: Dot = { bridge: false, x: from?.x ?? NaN, y: from?.y ?? NaN, px: from?.px ?? 0, py: from?.py ?? 0, sx: 0, sy: 0, sr: 0, on: true, el, parts, text, label, ...d }
      pressable(el, () => d.me ? flash() : pick(full))
      if (!d.me) for (const [on, off] of [['pointerenter', 'pointerleave'], ['focus', 'blur']] as const) { // a name shows while pointed at
        el.addEventListener(on, () => { hover = full; again() })
        el.addEventListener(off, () => { if (hover === full) hover = null; again() })
      }
      dots.push(full)
      return full
    }
    const me = dot({ id: 'me', me: true, type: 'me', r: 24, shine: 1, name: t.you, fx: 0, fy: 0, x: 0, y: 0 }, '', t.you)
    const person = (p: Person, group?: Circle) => {
      const kinds = typesOf(p), also = circlesOf(p).slice(1).map((k) => circles.get(k)).filter((c) => !!c)
      const d = dot({ id: `p${p.id}`, person: p, group, type: p.relationshipType, r: Math.min(26, 11 + 2.3 * Math.sqrt(knows.get(p.id) ?? 0)) * ((p.influence ?? 0) >= 4 ? 1.12 : 1) /* a little bigger with a lot of reach */, shine: Math.min(1.2, .35 * Math.sqrt(knows.get(p.id) ?? 0)), name: p.name, bridge: bridges.has(p.id) },
        t.map.person(p.name, kinds.map((k) => t.relationship[k]), also.map((c) => c.name)), initials(p.name))
      if (same.get(p.id)) { const n = make('tspan', 'nth', d.text); n.textContent = String(same.get(p.id)) }
      if (kinds.length > 1) d.parts.kinds = kinds.map((k) => { const c = make('circle', 'kind', d.el); c.style.stroke = `var(--${k})`; return c })
      if (also.length) d.parts.spots = also.slice(0, 4).map((c) => { const s = make('circle', 'spot', d.el); s.style.fill = `var(--${c.type})`; return s })
      d.el.classList.toggle('dim', isDormant(p))
      d.label.classList.toggle('dim', isDormant(p))
      dotOf.set(p.id, d)
    }
    // People with the same initials and no photo get a small number: AL1, AL2.
    const same = new Map<number, number>(), byInitials = new Map<string, number[]>()
    data.people.filter((p) => !p.photo).sort((a, b) => a.id - b.id).forEach((p) => byInitials.set(initials(p.name), [...byInitials.get(initials(p.name)) ?? [], p.id]))
    byInitials.forEach((ids) => { if (ids.length > 1) ids.forEach((id, i) => same.set(id, i + 1)) })
    for (const c of real) {
      if (!crowded || unfolded.has(c.key)) { c.people.forEach((p) => person(p, c)); continue }
      // Closed: one ball for the circle, with whoever links it to another circle standing next to it.
      const shown = c.people.filter((p) => bridges.has(p.id)), rest = c.people.filter((p) => !bridges.has(p.id))
      shown.forEach((p) => person(p, c))
      if (rest.length) {
        const ball = dot({ id: 'c' + c.key, circle: c, group: c, type: c.type, r: Math.min(44, 18 + 4 * Math.sqrt(rest.length)), name: c.name }, t.map.circle(c.name, membersOf(c)), shown.length ? `+${rest.length}` : String(rest.length))
        rest.forEach((p) => dotOf.set(p.id, ball))
      }
    }
    data.people.filter((p) => !circleOf(p)).forEach((p) => person(p))

    const drawn = new Map<string, Omit<Line, 'el'>>()
    const rank = { know: 0, weak: 1, strong: 2, bridge: 3 }
    const line = (source: Dot, target: Dot, kind: Line['kind']) => {
      if (source === target) return
      const id = [source.id, target.id].sort().join('|'), was = drawn.get(id)
      if (!was || rank[kind] > rank[was.kind]) drawn.set(id, { source, target, kind })
    }
    data.people.forEach((p) => line(me, dotOf.get(p.id)!, p.tie))
    const byId = new Map(data.people.map((p) => [p.id, p]))
    for (const [a, b] of data.links) {
      const links = (x: number, y: number) => bridges.get(x)?.includes(nameKey(byId.get(y)!.circle))
      line(dotOf.get(a)!, dotOf.get(b)!, links(a, b) || links(b, a) ? 'bridge' : 'know')
    }
    lines = [...drawn.values()].sort((a, b) => rank[a.kind] - rank[b.kind]).map((l) => ({ ...l, el: make('path', `wire ${l.kind}${l.source.me ? ' mine' : ''}`, wires) }))
    for (const c of real) {
      const mine = dots.filter((d) => d.group === c)
      if (mine.length < 2) continue // the ball already carries the name
      const el = make('circle', 'hull', under), label = make('text', 'circlename', names)
      el.style.fill = `url(#hull-${c.type})`; el.dataset.circle = label.dataset.circle = c.key
      label.textContent = c.name
      mine.forEach((d) => { if (d.circle) d.label.textContent = '' })
      if (mine.every((d) => !d.circle)) {
        set(label, { tabindex: 0, role: 'button', 'aria-label': t.map.circle(c.name, membersOf(c)) })
        label.dataset.id = 'c' + c.key // the same id as the closed ball, so keyboard focus moves from one to the other
        pressable(label, () => onSelect({ circle: c.key }))
      }
      hulls.push({ circle: c, el, label, box: [0, 0], at: [0, 0, 0] })
    }
    paint()
    if (focused) (svg.querySelector(`[data-id="${CSS.escape(focused)}"]`) as SVGElement | null)?.focus()
    layout()
  }

  // --- where everyone goes: circles sit on an oval around you, shaped like the screen ---
  function layout() {
    W = svg.clientWidth; H = svg.clientHeight
    const groups = [...real.map((c) => ({ c, mine: dots.filter((d) => d.group === c) })), ...dots.filter((d) => d.person && !d.group).map((d) => ({ c: null, mine: [d] }))]
    const size = groups.map(({ mine }) => mine.length === 1 ? mine[0].r + (mine[0].circle ? 26 : 14) : 1.35 * Math.sqrt(mine.reduce((s, d) => s + (d.r + 12) ** 2, 0)) + 16)
    const around = size.reduce((s, r) => s + 2 * r, 0), biggest = Math.max(0, ...size), stretch = Math.min(1.35, Math.max(.74, Math.sqrt(W / H || 1)))
    const mean = Math.max(around / (2 * Math.PI) * 1.08, (biggest + 46) * Math.max(stretch, 1 / stretch)), rx = mean * stretch, ry = mean / stretch
    // Walk along the oval so that each group gets as much of it as its size needs.
    const steps = 720, at = (i: number) => { const a = i / steps * 2 * Math.PI - Math.PI / 2; return [rx * Math.cos(a), ry * Math.sin(a)] as [number, number] }
    const far = [0]
    for (let i = 1; i <= steps; i++) far.push(far[i - 1] + Math.hypot(at(i)[0] - at(i - 1)[0], at(i)[1] - at(i - 1)[1]))
    const home = new Map<Dot, [number, number]>()
    let used = 0
    groups.forEach(({ mine }, g) => {
      const spot = at(far.findIndex((f) => f >= (used + size[g]) / around * far[steps] - 1e-6))
      used += 2 * size[g]
      const out = Math.hypot(...spot) || 1, reach = Math.max(size[g], 40) * .5
      mine.forEach((d, i) => {
        // Closer ties sit on the side of the cloud nearest you, dormant ones on the far side.
        const p = d.person, step = !p ? 0 : isDormant(p) ? 1.1 : Math.max(-1.3, (2 - closenessOf(p)) / 1.5) // old strong (3.5) and weak (2) keep their places; 5 is nearest, 1 furthest
        const at: [number, number] = [spot[0] * (1 + step * reach / out), spot[1] * (1 + step * reach / out)]
        home.set(d, at)
        if (Number.isNaN(d.x) || !sim) { d.x = at[0] + 20 * Math.cos(i * 2.4); d.y = at[1] + 20 * Math.sin(i * 2.4) }
      })
    })
    const toHome = (axis: 0 | 1) => (d: Dot) => home.get(d)?.[axis] ?? 0
    sim?.stop()
    sim = forceSimulation(dots)
      .force('x', forceX<Dot>(toHome(0)).strength(.2)).force('y', forceY<Dot>(toHome(1)).strength(.2))
      .force('apart', forceManyBody<Dot>().strength(-26).distanceMax(110))
      .force('touch', forceCollide<Dot>((d) => d.r + (d.me ? 22 : d.circle ? 20 : 10)).strength(.9))
      .force('links', forceLink<Dot, { source: Dot; target: Dot }>(lines.filter((l) => !l.source.me).map(({ source, target }) => ({ source, target }))).distance(58).strength((l) => (l.source.group === l.target.group ? .05 : .004)))
      .stop()
    sim.tick(260)
    aim(); wake()
    if (!drawn) {
      view = goal
      if (opened || calm) dots.forEach((d) => { d.px = d.x; d.py = d.y })
    }
  }
  function aim() {
    const list = sel ? dots.filter((d) => d.on) : dots
    const x0 = Math.min(...list.map((d) => d.x - d.r)) - 22, x1 = Math.max(...list.map((d) => d.x + d.r)) + 22, y0 = Math.min(...list.map((d) => d.y - d.r)) - 30, y1 = Math.max(...list.map((d) => d.y + d.r)) + 24
    const top = H < 500 ? (crowded ? 92 : 64) : 132 /* room for the corner panels (hidden on short screens) and circle names */, tall = Math.max(80, H - top - room.bottom), wide = Math.max(80, W - room.right), k = Math.min(wide / (x1 - x0), tall / (y1 - y0), 2.2)
    goal = { k, x: wide / 2 - k * (x0 + x1) / 2, y: top + tall / 2 - k * (y0 + y1) / 2 }
  }

  // --- colours ---
  function gradients() {
    const stops = (list: [number, string, (number | string)?][]) => list.map(([at, col, op = 1]) => `<stop offset="${at}" style="stop-color:${col};stop-opacity:${op}"/>`).join('')
    return '<defs>' + [...relationshipTypes, 'me'].map((type) => {
      const c = type === 'me' ? 'var(--me)' : `var(--${type})`
      return `<radialGradient id="ball-${type}" cx=".5" cy=".5" r=".56" fx=".34" fy=".24">${stops([[0, `color-mix(in oklab,${c},#fff 42%)`], [.62, c], [1, `color-mix(in oklab,${c},#000 18%)`]])}</radialGradient>`
        + `<radialGradient id="glow-${type}">${stops([[.3, c, 'var(--halo)'], [.62, c, 'calc(var(--halo)*.3)'], [1, c, 0]])}</radialGradient>`
        + `<radialGradient id="hull-${type}" cy=".4">${stops([[0, c, .035], [.75, c, .075], [1, c, .15]])}</radialGradient>`
        + `<radialGradient id="line-${type}" class="fromyou" gradientUnits="userSpaceOnUse">${stops([[0, c, .12], [.45, c, .5], [1, c, .95]])}</radialGradient>`
    }).join('') + `<radialGradient id="shade">${stops([[.35, '#0b1030', 'var(--shade)'], [1, '#0b1030', 0]])}</radialGradient></defs>`
  }
  function paint() {
    dots.forEach((d) => {
      d.parts.ball.style.fill = `url(#ball-${d.type})`; d.parts.glow.style.fill = `url(#glow-${d.type})`; d.parts.shade.style.fill = 'url(#shade)'
      d.text.style.fill = d.type === 'me' ? 'var(--bg)' : inkOn(d.type)
    })
    lines.forEach((l) => { if (l.source.me) l.el.style.stroke = `url(#line-${l.target.type})` })
    marks()
  }
  /** Fades everything that has nothing to do with the chosen person or circle. */
  function marks() {
    const one = sel && 'person' in sel ? dots.find((d) => d.person?.id === (sel as { person: number }).person) : undefined
    const near = one && new Set(lines.filter((l) => l.source === one || l.target === one).flatMap((l) => [l.source, l.target]))
    const key = sel && 'circle' in sel ? sel.circle : one?.group?.key
    dots.forEach((d) => { d.on = !sel || (one ? d === one || near!.has(d) : !!d.me || d.group?.key === key || !!d.person && circlesOf(d.person).includes(key!)); d.el.classList.toggle('faded', !d.on); d.label.classList.toggle('faded', !d.on) })
    lines.forEach((l) => {
      const mine = !!one && (l.source === one || l.target === one), other = l.source === one ? l.target : l.source
      l.el.classList.toggle('faded', !!sel && (one ? !mine : !(l.source.on && l.target.on)))
      l.el.classList.toggle('lit', mine) // the chosen person's lines stand out, a quiet one to someone you have lost touch with
      l.el.classList.toggle('sleep', mine && (other.me ? isDormant(one!.person!) : !!other.person && isDormant(other.person)))
    })
    dots.forEach((d) => { const on = !!near && d !== one && near.has(d); d.el.classList.toggle('near', on); d.label.classList.toggle('near', on) })
    hulls.forEach((h) => { const off = !!sel && h.circle.key !== key; h.el.classList.toggle('faded', off); h.label.classList.toggle('faded', off) })
    again()
  }

  // --- every frame ---
  function draw(now: number) {
    if (sim && (held || sim.alpha() > .02)) sim.tick()
    // Gliding by time, not by frame, so a slow phone settles as quickly as a fast one.
    const frames = Math.min(60, (now - (lastAt || now - 16.7)) / 16.7); lastAt = now
    const ease = calm ? 1 : 1 - .87 ** frames, glide = calm ? 1 : 1 - .9 ** frames, near = (a: number, b: number) => a + (b - a) * ease
    if (!pts.size) view = { k: near(view.k, goal.k), x: near(view.x, goal.x), y: near(view.y, goal.y) }
    const k = view.k, grow = Math.min(1.5, Math.sqrt(k))
    dots.forEach((d) => {
      const step = d === held ? 1 : glide
      d.px += (d.x - d.px) * step; d.py += (d.y - d.py) * step
      d.sx = d.px * k + view.x; d.sy = d.py * k + view.y; d.sr = d.r * grow
      set(d.el, { transform: `translate(${d.sx},${d.sy})` })
      set(d.parts.ball, { r: d.sr }); set(d.parts.halo, { r: d.sr + (d.parts.kinds ? 7.5 : 4.5) })
      if (d.parts.kinds) { // a ring split into the colours of their kinds of relationship
        const r = d.sr + 2.6, all = 2 * Math.PI * r, part = all / d.parts.kinds.length
        d.parts.kinds.forEach((c, n) => set(c, { r, 'stroke-dasharray': `${part - 1.5} ${all - part + 1.5}`, 'stroke-dashoffset': -n * part + all / 4 }))
      }
      d.parts.spots?.forEach((s, n) => { const a = .55 + n * .48; set(s, { cx: Math.cos(a) * d.sr * .98, cy: Math.sin(a) * d.sr * .98, r: Math.max(3.2, d.sr * .2) }) })
 set(d.parts.glow, { r: d.sr * (2 + (d.shine ?? 0)) })
      set(d.parts.shade, { cy: d.sr * .5, rx: d.sr * 1.3, ry: d.sr * 1.05 })
      if (d.parts.photo) { const r = d.sr * .86; set(d.parts.photo, { x: -r, y: -r, width: 2 * r, height: 2 * r }) }
      d.text.style.fontSize = `${(d.me ? .62 : .78) * d.sr}px`
      set(d.label, { x: d.sx, y: d.sy + d.sr + (d.circle ? 17 : 14) })
    })
    lines.forEach(({ source: a, target: b, kind, el }) => {
      const bend = kind === 'know' ? .14 : .1 // every line arcs a little, like the night-sky mood picture
      set(el, { d: `M${a.sx},${a.sy}Q${(a.sx + b.sx) / 2 + (b.sy - a.sy) * bend},${(a.sy + b.sy) / 2 - (b.sx - a.sx) * bend} ${b.sx},${b.sy}` })
    })
    svg.querySelectorAll('.fromyou').forEach((g) => set(g, { cx: dots[0].sx, cy: dots[0].sy, r: 230 * k }))
    hulls.forEach((h) => {
      const mine = dots.filter((d) => d.group === h.circle), cx = mine.reduce((s, d) => s + d.sx, 0) / mine.length, cy = mine.reduce((s, d) => s + d.sy, 0) / mine.length
      const r = Math.max(...mine.map((d) => Math.hypot(d.sx - cx, d.sy - cy) + d.sr)) + 11, half = h.circle.name.length * 3.9
      set(h.el, { cx, cy, r }); h.at = [cx, cy, r]
      h.box = [Math.min(W - half - 8, Math.max(half + 8, cx)), cy - r - 7]
      set(h.label, { x: h.box[0], y: h.box[1] })
    })
    // Keep drawing only while something moves: a drag, a pinch, the view gliding, people settling.
    const off = (a: number, b: number, e: number) => Math.abs(a - b) > e
    const moving = !!held || pts.size > 0 || (!!sim && sim.alpha() > .02) || off(view.k, goal.k, 1e-3) || off(view.x, goal.x, .3) || off(view.y, goal.y, .3) || dots.some((d) => off(d.x, d.px, .2) || off(d.y, d.py, .2))
    if (now - labelsAt > 400 || !moving) { labelsAt = now; placeNames() }
    opened = drawn = true
    frame = moving && !document.hidden ? requestAnimationFrame(draw) : 0
    if (!frame) lastAt = 0 // the next wake starts fresh, without a jump
  }
  // A name shows only where it does not cover another name or person. Zooming in shows the rest.
  type Box = [number, number, number, number]
  function placeNames() {
    const taken: Box[] = hulls.map(({ circle: c, box }) => [box[0] - c.name.length * 4, box[1] - 14, box[0] + c.name.length * 4, box[1] + 3])
    const hit = (a: Box, b: Box) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]
    const chosen = (d: Dot) => !!sel && 'person' in sel && d.person?.id === sel.person
    dots.filter((d) => !d.me).sort((a, b) => +chosen(b) - +chosen(a) || +b.on - +a.on || +!!b.circle - +!!a.circle || b.r - a.r).forEach((d) => {
      const w = d.name.length * (d.circle ? 4 : 3.4) + 1, box: Box = [d.sx - w, d.sy + d.sr + 3, d.sx + w, d.sy + d.sr + (d.circle ? 20 : 16)]
      const wanted = !!d.circle || d === hover || d.bridge || d.el.classList.contains('near') || d.person?.tie === 'strong' && !isDormant(d.person)
      const ok = chosen(d) || d === hover || wanted && (d.on || !!d.circle) && !taken.some((b) => hit(box, b)) && !dots.some((o) => o !== d && hit(box, [o.sx - o.sr, o.sy - o.sr, o.sx + o.sr, o.sy + o.sr]))
      d.label.classList.toggle('gone', !ok)
      if (ok) taken.push(box)
    })
  }

  // --- touch, mouse and keyboard: drag a person or the background, pinch or scroll to zoom, tap to open ---
  const pick = (d: Dot) => onSelect(d.circle ? { circle: d.circle.key } : { person: d.person!.id })
  const pts = new Map<number, [number, number]>()
  let start: { x: number; y: number; circle?: string; moved: boolean } | null = null
  const zoom = (f: number, x: number, y: number) => {
    const k = Math.min(4, Math.max(.2, view.k * f)), by = k / view.k
    goal = view = { k, x: x - (x - view.x) * by, y: y - (y - view.y) * by }
    wake()
  }
  const down = (e: PointerEvent) => {
    svg.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); goal = view; wake()
    if (pts.size > 1) { release(); start = null; return }
    const [gap, d] = dots.filter((n) => !n.me).map((n) => [Math.hypot(n.sx - e.clientX, n.sy - e.clientY) - n.sr, n] as const).sort((a, b) => a[0] - b[0])[0] ?? [Infinity, null]
    held = gap < 14 ? d : null
    start = { x: e.clientX, y: e.clientY, circle: (e.target as SVGElement).dataset.circle, moved: false }
  }
  const release = () => { if (held) { held.fx = held.fy = null } held = null; target(null) }
  /** The other circle a dragged person is over: an open circle's cloud, or a closed circle's ball. */
  const over = (d: Dot, x: number, y: number) => {
    const own = nameKey(d.person!.circle)
    return hulls.find((h) => h.circle.key !== own && Math.hypot(x - h.at[0], y - h.at[1]) < h.at[2])?.circle
      ?? dots.find((o) => o.circle && o.circle.key !== own && Math.hypot(x - o.sx, y - o.sy) < o.sr + 6)?.circle
  }
  let lit: Circle | undefined
  const target = (c: Circle | null | undefined) => {
    if (c === lit) return
    lit = c ?? undefined
    hulls.forEach((h) => h.el.classList.toggle('drop', h.circle === lit))
    dots.forEach((o) => { if (o.circle) o.el.classList.toggle('drop', o.circle === lit) })
  }
  const move = (e: PointerEvent) => {
    const p = pts.get(e.pointerId)
    if (!p) return
    wake()
    if (pts.size > 1) {
      const o = [...pts].find(([id]) => id !== e.pointerId)![1]
      zoom(Math.hypot(e.clientX - o[0], e.clientY - o[1]) / (Math.hypot(p[0] - o[0], p[1] - o[1]) || 1), (e.clientX + o[0]) / 2, (e.clientY + o[1]) / 2)
    } else if (start && (start.moved ||= Math.hypot(e.clientX - start.x, e.clientY - start.y) > 6)) {
      if (held) { held.fx = (e.clientX - view.x) / view.k; held.fy = (e.clientY - view.y) / view.k; sim!.alpha(.3); if (held.person) target(over(held, e.clientX, e.clientY)) }
      else goal = view = { ...view, x: view.x + e.clientX - p[0], y: view.y + e.clientY - p[1] }
    }
    pts.set(e.pointerId, [e.clientX, e.clientY])
  }
  const up = (e: PointerEvent) => {
    pts.delete(e.pointerId)
    const tapped = e.type === 'pointerup' && start && !start.moved ? start : null, d = held
    // iPhone Safari can end a finger drag as pointercancel: then the circle that was lit up under the finger counts
    const into = start?.moved && d?.person ? (e.type === 'pointerup' ? over(d, e.clientX, e.clientY) : lit) : undefined
    release(); start = null; again()
    if (into) onDrop(d!.person!, into) // dropped inside another circle: move them there
    if (!tapped) return
    if (d) pick(d)
    else if (Math.hypot(tapped.x - dots[0].sx, tapped.y - dots[0].sy) < dots[0].sr + 6) flash()
    else onSelect(tapped.circle ? { circle: tapped.circle } : null)
  }
  /** Your lines fade in, stay a moment and fade out again. */
  let flashing = 0
  const flash = () => { svg.classList.add('lit'); clearTimeout(flashing); flashing = window.setTimeout(() => svg.classList.remove('lit'), 2600) }
  const wheel = (e: WheelEvent) => { e.preventDefault(); zoom(Math.exp(-e.deltaY * .003), e.clientX, e.clientY) }
  svg.addEventListener('pointerdown', down); svg.addEventListener('pointermove', move); svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up)
  svg.addEventListener('wheel', wheel, { passive: false })
  device.addEventListener('change', paint)
  const shown = () => { if (document.hidden) { cancelAnimationFrame(frame); frame = 0 } else wake() } // nothing runs in a hidden tab
  document.addEventListener('visibilitychange', shown)
  const resized = new ResizeObserver(() => { if (svg.clientWidth !== W || svg.clientHeight !== H) layout() })
  resized.observe(svg)

  const told = () => { if (crowded) onOpen(real.filter((c) => unfolded.has(c.key)).length, real.length) }
  const startKey = openCircle()
  if (crowded && startKey && real.some((c) => c.key === startKey)) unfolded.add(startKey)
  build(); told()
  return {
    /** Shows a person or circle. `covered` is the part of the screen behind a card. */
    show(next: Selected, covered: Covered) {
      sel = next; room = covered
      const key = openCircle()
      if (crowded && key && real.some((c) => c.key === key) && !unfolded.has(key)) { unfolded.add(key); build(); told() }
      else { marks(); aim(); wake() }
    },
    /** Opens every circle, or closes them all. */
    openAll(on: boolean) { unfolded.clear(); if (on) real.forEach((c) => unfolded.add(c.key)); build(); told() },
    close(key: string) { if (unfolded.delete(key)) { build(); told() } },
    stop() { clearTimeout(flashing); cancelAnimationFrame(frame); frame = -1 /* never wakes again */; resized.disconnect(); device.removeEventListener('change', paint)
      // The same svg gets a new map after every change: an old map left listening would drop people with old positions.
      svg.removeEventListener('pointerdown', down); svg.removeEventListener('pointermove', move); svg.removeEventListener('pointerup', up); svg.removeEventListener('pointercancel', up); svg.removeEventListener('wheel', wheel); document.removeEventListener('visibilitychange', shown); sim?.stop() },
  }
}
