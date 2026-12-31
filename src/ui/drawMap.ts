import { forceCollide, forceSimulation, forceX, forceY, type Simulation } from 'd3-force'
import { circlesOf, closenessOf, getSettings, typesOf, findBridges, isDormant, nameKey, relationshipTypes, type MapData, type Person, type RelationshipType, firstName } from '../data'
import { initials, inkOn } from './face'
import { t } from './strings'
import { device } from './theme'

export type Selected = { person: number } | { circle: string } | { people: number[]; label: string; half?: number[]; wide?: boolean /* the shape matters more than the names: may zoom out further */; whatIf?: { lines: string[]; open?: { id: number; name: string } } } | null // people: a project's members, or who can help with a task (half: a weaker match)
export type View = 'circles' | 'people'
/** The map grouped by project: circles are projects (in the people's `circle` and `otherCircles`), `count` is projects together, `named` always show their first name, `bridges` come from the circles view. */
export interface ByProject { count: Map<number, number>; named: Set<number>; bridges: ReturnType<typeof findBridges> }
export interface Covered { bottom: number; right: number; top?: number } // part of the screen behind a card or buttons

/** home: the circle's middle on the map; r: its size; inner: how far out its people sit. */
export interface Circle { key: string; name: string; people: Person[]; type: RelationshipType; home: [number, number]; r: number; inner: number }
interface Dot { id: string; person?: Person; group?: Circle; me?: boolean; type: RelationshipType | 'me'; r: number; bridge: boolean; name: string; short: string
  x: number; y: number; vx?: number; vy?: number; fx?: number | null; fy?: number | null // where the forces put it
  px: number; py: number; sx: number; sy: number; sr: number; on: boolean // where it is shown now
  el: SVGGElement; glow: SVGCircleElement; hit: SVGCircleElement; ball: SVGCircleElement; slices: SVGPathElement[]; ring?: SVGCircleElement; hole?: SVGCircleElement; more?: SVGTextElement; photo?: SVGImageElement; face?: Circle /* the circle they sit facing */; ghosts: { c: Circle; el: SVGCircleElement }[]; always?: boolean /* the name always shows */; ink?: string; text: SVGTextElement; label: SVGTextElement; shows?: string; side?: number /* where its name sits: see SIDES */ }
interface Line { source: Dot; target: Dot; kind: 'strong' | 'weak' | 'know' | 'bridge'; el: SVGPathElement }
/** One faint line between two circles that share people: `ids` are the people in both. */
interface Shared { a: Circle; b: Circle; ids: number[]; label: string; el: SVGPathElement; hit: SVGPathElement }

/**
 * Circles by size, each with the relationship type most of its people have. People without a circle are not in one.
 * `projects`: a project everyone in it has a later one with you is still a circle, empty, its people only in `otherCircles`.
 */
export function groupCircles(people: Person[], projects = false) {
  const circles = new Map<string, Circle>()
  for (const p of people) {
    const key = nameKey(p.circle)
    if (!key) continue
    if (!circles.has(key)) circles.set(key, { key, name: p.circle, people: [], type: 'other', home: [0, 0], r: 0, inner: 0 })
    circles.get(key)!.people.push(p)
  }
  if (projects) for (const p of people) for (const name of p.otherCircles ?? []) { const key = nameKey(name); if (key && !circles.has(key)) circles.set(key, { key, name, people: [], type: 'other', home: [0, 0], r: 0, inner: 0 }) }
  for (const c of circles.values()) {
    const all = c.people.length ? c.people : people.filter((p) => circlesOf(p).includes(c.key)) // empty: the type of those who were in it
    const count = (type: RelationshipType) => all.filter((p) => p.relationshipType === type).length
    c.type = [...relationshipTypes].sort((a, b) => count(b) - count(a))[0]
  }
  return circles
}

let opened = false // people float out from you only the first time
let mode: View = 'circles' // stays when the map is drawn again
export const currentView = () => mode
const SPACE = 13.5 // how far apart people sit inside a circle
let MIN_K = .5 // set for each layout: smaller on the narrowest phones
/** Where a name can sit: below, right, left or above its dot. */
const SIDES = [{ dx: 0, dy: 1, anchor: 'middle' }, { dx: 1, dy: 0, anchor: 'start' }, { dx: -1, dy: 0, anchor: 'end' }, { dx: 0, dy: -1, anchor: 'middle' }] as const
const spotsFor = (mine: { bridge: boolean; r: number }[]) => mine.length + 6 * mine.filter((d) => d.bridge).length + mine.filter((d) => !d.bridge && d.r >= 11).length // dots in two or three colours are bigger // smaller than this and the map pans instead of shrinking further

export function drawMap(svg: SVGSVGElement, data: MapData, onSelect: (s: Selected) => void, first: Selected, covered: Covered, onView: (v: View) => void, onDrop: (person: Person, circle: Circle) => void, byProject?: ByProject) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  svg.classList.toggle('simple', getSettings().simpleMap) // no glow or pulses
  svg.classList.toggle('people', mode === 'people')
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

  const circles = groupCircles(data.people, !!byProject), bridges = byProject?.bridges ?? findBridges(data)
  const real = [...circles.values()].filter((c) => byProject || c.people.length > 1) // one person alone is not drawn as a circle, except a project
  const membersOf = (c: Circle) => data.people.filter((p) => circlesOf(p).includes(c.key)).length // also those whose home is elsewhere
  const circleOf = (p: Person) => real.find((c) => c.key === nameKey(p.circle))

  let W = 0, H = 0, view = { k: 1, x: 0, y: 0 }, goal = view, fitK = 1
  let dots: Dot[] = [], lines: Line[] = [], shared: Shared[] = [], hulls: { circle: Circle; el: SVGCircleElement; label: SVGTextElement; at: [number, number, number] }[] = []
  let hover: Dot | null = null
  let sim: Simulation<Dot, undefined> | undefined, sel = first, room = covered, held: Dot | null = null, labelsAt = -1e9, frame = 0, drawn = false, lastAt = 0

  // --- what is on the map ---
  function build() {
    const old = new Map(dots.map((d) => [d.id, d])), focused = (document.activeElement as SVGElement | null)?.dataset?.id
    svg.innerHTML = gradients()
    const under = make('g', '', svg), hullsG = make('g', '', svg), wires = make('g', '', svg), shades = make('g', '', svg), over = make('g', '', svg), names = make('g', '', svg)
    const dotOf = new Map<number, Dot>()
    dots = []; lines = []; shared = []; hulls = []
    for (const c of real) {
      const el = make('circle', 'hull', hullsG), label = make('text', 'circlename', names)
      el.style.fill = `url(#hull-${c.type})`; el.style.stroke = `var(--${c.type})`; el.dataset.circle = label.dataset.circle = c.key
      make('tspan', '', label).textContent = c.name
      make('tspan', 'count', label).textContent = ` ${membersOf(c)}`
      set(label, { tabindex: 0, role: 'button', 'aria-label': (byProject ? t.map.project : t.map.circle)(c.name, membersOf(c)) })
      label.dataset.id = 'c' + c.key
      pressable(label, () => onSelect({ circle: c.key }))
      hulls.push({ circle: c, el, label, at: [0, 0, 0] })
    }
    real.forEach((a, i) => real.slice(i + 1).forEach((b) => {
      const ids = data.people.filter((p) => circlesOf(p).includes(a.key) && circlesOf(p).includes(b.key)).map((p) => p.id)
      if (!ids.length) return
      const label = t.map.shared(a.name, b.name, ids.length), el = make('path', 'wire shared', under), hit = make('path', 'sharedhit', under)
      set(hit, { tabindex: 0, role: 'button', 'aria-label': label }); hit.dataset.shared = String(shared.length)
      pressable(hit, () => onSelect({ people: ids, label }))
      shared.push({ a, b, ids, label, el, hit })
    }))
    /** The colours a dot shows: every circle the person is in (home first), then any other kind of relationship; at most three. `more`: circles the colours cannot show. */
    const look = (p: Person) => {
      const colours: RelationshipType[] = circlesOf(p).length ? [] : [p.relationshipType]
      let more = 0
      for (const k of circlesOf(p)) { const c = circles.get(k)?.type; if (c && !colours.includes(c) && colours.length < 3) colours.push(c); else more++ }
      for (const k of typesOf(p).slice(1)) if (!colours.includes(k) && colours.length < 3) colours.push(k)
      return { colours, more }
    }
    const dot = (d: Pick<Dot, 'id' | 'type' | 'r' | 'name' | 'short'> & Partial<Dot>, says: string, kinds: RelationshipType[], inside: string) => {
      const from = old.get(d.id)
      const el = make('g', 'dot3d', over)
      el.dataset.id = d.id
      set(el, { tabindex: 0, role: 'button', 'aria-label': d.me ? t.map.you : says })
      const glow = make('circle', 'glow', el), hit = make('circle', 'hit', el), ball = make('circle', 'ball', el)
      const slices = kinds.length > 1 ? kinds.map((k) => { const s = make('path', 'slice', el); s.style.fill = `var(--${k})`; return s }) : [] // two kinds: two halves
      const ring = d.bridge ? make('circle', 'halo', el) : undefined
      let photo: SVGImageElement | undefined
      if (d.person?.photo) { photo = make('image', 'photo', el); set(photo, { href: d.person.photo, preserveAspectRatio: 'xMidYMid slice' }) }
      const text = make('text', 'initial', el), label = make('text', 'name', names)
      text.textContent = photo ? '' : inside
      label.setAttribute('text-anchor', 'middle')
      const full: Dot = { bridge: false, ghosts: [], x: from?.x ?? NaN, y: from?.y ?? NaN, px: from?.px ?? 0, py: from?.py ?? 0, sx: 0, sy: 0, sr: 0, on: true, el, glow, hit, ball, slices, ring, photo, text, label, ...d }
      pressable(el, () => d.me ? flash() : pick(full))
      if (!d.me) for (const [on, off] of [['pointerenter', 'pointerleave'], ['focus', 'blur']] as const) { // a name shows while pointed at
        el.addEventListener(on, () => { hover = full; again() })
        el.addEventListener(off, () => { if (hover === full) hover = null; again() })
      }
      el.classList.toggle('bridge', full.bridge)
      dots.push(full)
      return full
    }
    const me = dot({ id: 'me', me: true, type: 'me', r: 22, name: t.you, short: t.you, fx: 0, fy: 0, x: 0, y: 0 }, '', [], t.you)
    // Bridges show their initials; people with the same initials and no photo get a small number: AL1, AL2.
    const same = new Map<number, number>(), byInitials = new Map<string, number[]>()
    data.people.filter((p) => !p.photo && bridges.has(p.id)).sort((a, b) => a.id - b.id).forEach((p) => byInitials.set(initials(p.name), [...byInitials.get(initials(p.name)) ?? [], p.id]))
    byInitials.forEach((ids) => { if (ids.length > 1) ids.forEach((id, i) => same.set(id, i + 1)) })
    const first = (p: Person) => firstName(p.name)
    for (const p of data.people) {
      const kinds = typesOf(p), also = circlesOf(p).slice(1).map((k) => circles.get(k)?.name ?? p.otherCircles?.find((c) => nameKey(c) === k) ?? k), bridge = bridges.has(p.id), sleep = isDormant(p), group = circleOf(p)
      const n = byProject?.count.get(p.id) ?? 0, { colours, more } = byProject ? { colours: [p.relationshipType], more: 0 } : look(p), others = circlesOf(p).slice(1).map((k) => real.find((c) => c.key === k)).filter((c) => !!c)
      const twin = data.people.some((o) => o !== p && nameKey(o.circle) === nameKey(p.circle) && first(o).toLocaleLowerCase() === first(p).toLocaleLowerCase())
      const words = p.name.trim().split(/\s+/), short = twin && words.length > 1 ? `${firstName(p.name)} ${[...words[words.length - 1]][0]}.` : firstName(p.name)
      // By project: repeat partners stand out by size and a number only; bridges keep their look, with the number after the name.
      const times = !!byProject && n >= 2, tag = (s: string) => bridge && times ? `${s} · ${n}` : s
      const d = dot({ id: `p${p.id}`, person: p, group, type: colours[0], r: bridge ? 18 : times ? (n >= 3 ? 14 : 11) : colours.length > 2 ? 13 : colours.length > 1 ? 11 : sleep ? 6.5 : closenessOf(p) >= 3.5 ? 10 : 7.5, bridge, name: tag(p.name), short: tag(short),
        face: bridge ? real.find((c) => c.key === bridges.get(p.id)![0]) : others[0], always: byProject?.named.has(p.id), ink: times && sleep ? `var(--${p.relationshipType})` : undefined },
        byProject ? t.map.together(p.name, n) : t.map.person(p.name, kinds.map((k) => t.relationship[k]), also), colours, bridge ? initials(p.name) : times ? String(n) : '')
      if (sleep && d.slices.length) d.hole = d.el.insertBefore(make('circle', 'hole', d.el), d.ring ?? d.photo ?? d.text) // not in touch: the same colours as a ring
      if (more) { d.more = make('text', 'plus', d.el); d.more.textContent = `+${more}` }
      d.ghosts = others.map((c) => ({ c, el: make('circle', 'ghost', shades) })) // a faint outline of them in their other circles, while chosen
      if (same.get(p.id)) { const n = make('tspan', 'nth', d.text); n.textContent = String(same.get(p.id)) }
      d.el.classList.toggle('sleep', sleep); d.label.classList.toggle('sleep', sleep) // not in touch for a year: an outline, never faded
      dotOf.set(p.id, d)
    }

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
    paint()
    if (focused) (svg.querySelector(`[data-id="${CSS.escape(focused)}"]`) as SVGElement | null)?.focus()
    layout()
  }

  // --- where everything goes: circles around you, then each circle's people inside it ---
  function layout() {
    W = svg.clientWidth; H = svg.clientHeight
    MIN_K = W < 360 ? .32 : .5
    const big = new Map<Circle, number>()
    for (const c of real) {
      const mine = dots.filter((d) => d.group === c)
      c.inner = mine.length ? SPACE * Math.sqrt(spotsFor(mine) - .5) : 0
      big.set(c, mine.length ? Math.max(...mine.map((d) => d.r)) : 10) // empty: about one dot's room
      c.r = c.inner + big.get(c)! + 12
    }
    type Node = { c?: Circle; d?: Dot; r: number; half: number; x: number; y: number; hx: number; hy: number; vx?: number; vy?: number; fx?: number; fy?: number }
    const nodes: Node[] = [...real.map((c) => ({ c, r: c.r, half: (c.name.length + 4) * 3.9 })), ...dots.filter((d) => d.person && !d.group).map((d) => ({ d, r: d.r + 10, half: 0 }))].map((n) => ({ ...n, x: 0, y: 0, hx: 0, hy: 0 }))
    const narrow = W < H * .9
    // Room for the circle's name above it, in map units: names stay the same size on screen, so a smaller map needs more.
    // Each circle with its name is one round shape: centred a little above the circle, as the name sits above it.
    let lift = 0
    const place = (gap: number) => {
      lift = gap / 2
      const size = (n: Node) => Math.max(n.r + (n.c ? lift : 0), n.half / Math.max(fitK, MIN_K)) + 6
      if (narrow) { // a phone: two loose columns, you in the middle
        let left = 0, right = 0
        for (const n of nodes) {
          const s = size(n), toLeft = left <= right
          n.hx = (toLeft ? -1 : 1) * (s + 8); n.hy = (toLeft ? left : right) + s
          if (toLeft) left += 2 * s; else right += 2 * s
        }
        const mid = Math.max(left, right) / 2
        nodes.forEach((n) => { n.hy -= mid })
      } else { // a laptop: an oval around you, shaped like the screen, each circle getting as much of it as its size needs
        const sizes = nodes.map(size), around = sizes.reduce((s, r) => s + 2 * r, 0), biggest = Math.max(0, ...sizes), stretch = Math.min(1.6, Math.max(1, Math.sqrt(W / H || 1)))
        const mean = Math.max(around / (2 * Math.PI) * 1.05, biggest + 50), rx = mean * stretch, ry = mean / stretch
        const steps = 720, at = (i: number) => { const a = i / steps * 2 * Math.PI - Math.PI / 2; return [rx * Math.cos(a), ry * Math.sin(a)] as [number, number] }
        const far = [0]
        for (let i = 1; i <= steps; i++) far.push(far[i - 1] + Math.hypot(at(i)[0] - at(i - 1)[0], at(i)[1] - at(i - 1)[1]))
        let used = 0
        nodes.forEach((n, i) => {
          [n.hx, n.hy] = at(far.findIndex((f) => f >= (used + sizes[i]) / around * far[steps] - 1e-6))
          used += 2 * sizes[i]
        })
      }
      // Push apart until no two circles (with their names) touch, and none touches you.
      nodes.forEach((n) => { n.x = n.hx; n.y = n.hy })
      const meNode: Node = { r: 44, half: 0, x: 0, y: 0, hx: 0, hy: 0, fx: 0, fy: 0 }
      // A laptop: pulled in towards you, wider than tall like the screen, so many circles also fill the middle. A phone: kept in its columns.
      const pull = (axis: 'x' | 'y') => narrow ? (n: Node) => (axis === 'x' ? n.hx : n.hy) : () => 0, strong = narrow ? [.06, .06] : [.03, .03 * Math.min(2.5, W / H)]
      forceSimulation([...nodes, meNode]).force('x', forceX<Node>(pull('x')).strength(strong[0])).force('y', forceY<Node>(pull('y')).strength(strong[1]))
        .force('touch', forceCollide<Node>((n) => n === meNode ? n.r : size(n)).strength(1).iterations(4)).stop().tick(narrow ? 160 : 300)
    }
    place(26); fitK = aimAt(nodes.map((n) => [n.x - n.r, n.y - n.r - 22, n.x + n.r, n.y + n.r]))
    if (fitK < 1) place(26 / Math.max(fitK, MIN_K)) // a smaller map: names take more room in map units
    for (const n of nodes) if (n.c) n.c.home = [n.x, n.y + lift]

    // Inside a circle: closer ties on the side nearest you, people not in touch for a year on the far side, bridges and people in several circles facing the other circle.
    const home = new Map<Dot, [number, number]>()
    for (const n of nodes) if (n.d) home.set(n.d, [n.x, n.y])
    for (const c of real) {
      const mine = dots.filter((d) => d.group === c)
      let spots = Array.from({ length: spotsFor(mine) }, (_, i) => [SPACE * Math.sqrt(i + .5) * Math.cos(i * 2.39996), SPACE * Math.sqrt(i + .5) * Math.sin(i * 2.39996)] as [number, number])
      const toward = (x: number, y: number) => { const l = Math.hypot(x, y) || 1; return (s: [number, number]) => (s[0] * x + s[1] * y) / l }
      const take = (d: Dot, score: (s: [number, number]) => number) => {
        const best = spots.reduce((a, b) => (score(b) > score(a) ? b : a))
        spots = spots.filter((s) => s !== best && (!d.bridge || Math.hypot(s[0] - best[0], s[1] - best[1]) > SPACE * 2))
        if (!spots.length) spots = [[0, 0]] // shortcut: cannot happen with 6 spare spots per bridge; keeps the map drawing if it ever does
        home.set(d, [c.home[0] + best[0], c.home[1] + best[1]])
      }
      const facing = (d: Dot) => !!d.face && d.face !== c
      for (const d of [...mine.filter((d) => d.bridge), ...mine.filter((d) => !d.bridge && facing(d))]) {
        const other = facing(d) ? d.face! : c
        take(d, other === c ? toward(-c.home[0], -c.home[1]) : toward(other.home[0] - c.home[0], other.home[1] - c.home[1]))
      }
      const near = toward(-c.home[0], -c.home[1]), closeness = (d: Dot) => (isDormant(d.person!) ? -1 : closenessOf(d.person!))
      for (const d of mine.filter((d) => !d.bridge && !facing(d)).sort((a, b) => closeness(b) - closeness(a))) take(d, near)
    }
    dots.forEach((d, i) => {
      const at = home.get(d) ?? [0, 0]
      if (Number.isNaN(d.x) || !sim) { d.x = at[0] + 2 * Math.cos(i); d.y = at[1] + 2 * Math.sin(i) }
    })
    const toHome = (axis: 0 | 1) => (d: Dot) => home.get(d)?.[axis] ?? 0
    sim?.stop()
    sim = forceSimulation(dots)
      .force('x', forceX<Dot>(toHome(0)).strength(.3)).force('y', forceY<Dot>(toHome(1)).strength(.3))
      .force('touch', forceCollide<Dot>((d) => d.r + (d.me ? 12 : 3)).strength(.7))
      .stop()
    sim.tick(120)
    aim(); wake()
    if (!drawn) {
      view = goal
      if (opened || calm) dots.forEach((d) => { d.px = d.x; d.py = d.y })
    }
  }
  /** Fits these boxes into the free part of the screen. */
  function aimAt(boxes: number[][], most = 2.2, focus?: { x: number; y: number }, least = MIN_K) {
    const x0 = Math.min(...boxes.map((b) => b[0])) - 16, y0 = Math.min(...boxes.map((b) => b[1])) - 8, x1 = Math.max(...boxes.map((b) => b[2])) + 16, y1 = Math.max(...boxes.map((b) => b[3])) + 16
    const top = room.top ?? 64, tall = Math.max(80, H - top - room.bottom), wide = Math.max(80, W - room.right)
    const k = Math.min(wide / (x1 - x0), tall / (y1 - y0), most)
    const shown = Math.max(k, least) // past this the map pans: you stay in the middle
    goal = shown > k && focus ? { k: shown, x: wide / 2 - shown * focus.x, y: top + tall / 2 - shown * focus.y } /* too much to fit: the chosen person in the middle */
      : shown > k ? { k: shown, x: wide / 2 - shown * (x0 + x1) / 2, y: top - shown * y0 } /* starts at the top */ : { k, x: wide / 2 - k * (x0 + x1) / 2, y: top + tall / 2 - k * (y0 + y1) / 2 }
    return k
  }
  function aim() {
    const key = sel && 'circle' in sel ? sel.circle : undefined
    const lit = sel ? dots.filter((d) => d.on && !(key && d.me)) : dots // a chosen circle fills the screen, without you
    const many = !!sel && 'people' in sel, list = many && !lit.some((d) => d.person) ? dots : lit // a task skill nobody has: the whole map, not only you
    const k = aimAt([...list.map((d) => [d.x - d.r, d.y - d.r, d.x + d.r, d.y + d.r + 16]), ...real.filter((c) => !sel || c.key === key || ('people' in sel && list.some((d) => d.group === c))).map((c) => [c.home[0] - c.r, c.home[1] - c.r - 22 / Math.max(fitK, MIN_K), c.home[0] + c.r, c.home[1] + c.r])], key ? 3 : 2.2, sel && 'person' in sel ? dots.find((d) => d.person?.id === (sel as { person: number }).person) : undefined, many ? MIN_K * ('wide' in sel! && sel.wide ? .5 : list.filter((d) => d.person).length <= 2 ? .6 : .8) : MIN_K) // helpers all over the map: a little smaller, so more of them fit; two people asked about: smaller still
    if (!sel) fitK = k
  }

  // --- colours ---
  function gradients() {
    const stops = (list: [number, string, (number | string)?][]) => list.map(([at, col, op = 1]) => `<stop offset="${at}" style="stop-color:${col};stop-opacity:${op}"/>`).join('')
    return '<defs>' + [...relationshipTypes, 'me'].map((type) => {
      const c = type === 'me' ? 'var(--me)' : `var(--${type})`
      return `<radialGradient id="glow-${type}">${stops([[.3, c, 'var(--halo)'], [.62, c, 'calc(var(--halo)*.3)'], [1, c, 0]])}</radialGradient>`
        + `<radialGradient id="hull-${type}">${stops([[0, c, 'var(--fill-in)'], [.72, c, 'var(--fill-mid)'], [1, c, 'var(--fill-out)']])}</radialGradient>`
        + `<radialGradient id="line-${type}" class="fromyou" gradientUnits="userSpaceOnUse">${stops([[0, c, .12], [.45, c, .5], [1, c, .95]])}</radialGradient>`
    }).join('') + '</defs>'
  }
  function paint() {
    dots.forEach((d) => {
      const c = d.type === 'me' ? 'var(--me)' : `var(--${d.type})`
      d.ball.style.fill = d.el.classList.contains('sleep') ? 'var(--sky)' : c; d.ball.style.stroke = c
      d.glow.style.fill = `url(#glow-${d.bridge ? 'me' : d.type})`
      d.text.style.fill = d.type === 'me' ? '#14203a' : d.ink ?? inkOn(d.type) // not in touch: the number in the relationship colour
    })
    lines.forEach((l) => { if (l.source.me) l.el.style.stroke = `url(#line-${l.target.type})` })
    marks()
  }
  /** Dims everything that has nothing to do with the chosen person or circle. */
  function marks() {
    const one = sel && 'person' in sel ? dots.find((d) => d.person?.id === (sel as { person: number }).person) : undefined
    const near = one && new Set(lines.filter((l) => l.source === one || l.target === one).flatMap((l) => [l.source, l.target]))
    const theirs = one?.person ? [...circlesOf(one.person), ...[...near!].flatMap((d) => d.group && one.bridge ? [d.group.key] : [])] : [] // a chosen person lights up all their circles; a bridge also the circle they link to
    const key = sel && 'circle' in sel ? sel.circle : one?.group?.key
    const group = sel && 'people' in sel ? new Set(sel.people) : undefined
    dots.forEach((d) => { d.on = !sel || (group ? !!d.me || !!d.person && group.has(d.person.id) : one ? d === one || near!.has(d) : !!d.me || d.group?.key === key || !!d.person && circlesOf(d.person).includes(key!)); d.el.classList.toggle('faded', !d.on); d.label.classList.toggle('faded', !d.on); d.el.classList.toggle('chosen', d === one) })
    lines.forEach((l) => {
      const mine = !!one && (l.source === one || l.target === one), other = l.source === one ? l.target : l.source
      l.el.classList.toggle('faded', !!sel && (one ? !mine : !(l.source.on && l.target.on)))
      l.el.classList.toggle('lit', mine) // the chosen person's lines stand out, a quiet one to someone you have lost touch with
      l.el.classList.toggle('sleep', mine && (other.me ? isDormant(one!.person!) : !!other.person && isDormant(other.person)))
    })
    shared.forEach((s) => { const off = !!sel && (group ? !(s.ids.length === group.size && s.ids.every((id) => group.has(id))) : one ? !s.ids.includes(one.person!.id) : s.a.key !== key && s.b.key !== key); s.el.classList.toggle('faded', off); s.el.classList.toggle('shown', !!sel && !off) })
    const half = new Set(group && sel && 'half' in sel ? sel.half : [])
    dots.forEach((d) => { const h = !!d.person && half.has(d.person.id); d.el.classList.toggle('half', h); d.label.classList.toggle('half', h) })
    dots.forEach((d) => d.ghosts.forEach((g) => g.el.classList.toggle('on', d === one)))
    // near: shown with full names; in a project, all its people
    dots.forEach((d) => { const on = group ? d.on && !d.me : !!near && d !== one && near.has(d); d.el.classList.toggle('near', on); d.label.classList.toggle('near', on) })
    hulls.forEach((h) => { const off = !!sel && (group ? !dots.some((d) => d.on && d.group === h.circle) : h.circle.key !== key && !theirs.includes(h.circle.key)); h.el.classList.toggle('faded', off); h.label.classList.toggle('faded', off) })
    again()
  }

  // --- every frame ---
  function draw(now: number) {
    if (sim && (held || sim.alpha() > .02)) sim.tick()
    // Gliding by time, not by frame, so a slow phone settles as quickly as a fast one.
    const frames = Math.min(60, (now - (lastAt || now - 16.7)) / 16.7); lastAt = now
    const ease = calm ? 1 : 1 - .87 ** frames, glide = calm ? 1 : 1 - .9 ** frames, near = (a: number, b: number) => a + (b - a) * ease
    if (!pts.size) view = { k: near(view.k, goal.k), x: near(view.x, goal.x), y: near(view.y, goal.y) }
    const k = view.k, grow = k < 1 ? k ** .75 : Math.min(1.5, Math.sqrt(k)) /* zoomed out, dots shrink about as fast as the gaps between them */, photos = k >= fitK * 2.4 // zoomed in far: photos where there are any
    dots.forEach((d) => {
      const step = d === held ? 1 : glide
      d.px += (d.x - d.px) * step; d.py += (d.y - d.py) * step
      d.sx = d.px * k + view.x; d.sy = d.py * k + view.y; d.sr = d.r * grow
      set(d.el, { transform: `translate(${d.sx},${d.sy})` })
      set(d.ball, { r: d.sr }); set(d.hit, { r: Math.max(d.sr, 22) }); set(d.glow, { r: d.sr * (d.me ? 2.6 : 2.2) })
      if (d.ring) set(d.ring, { r: d.sr + 1.5 })
      if (d.hole) set(d.hole, { r: Math.max(0, d.sr - 3) })
      if (d.more) set(d.more, { x: d.sr * .72 + 1, y: -d.sr * .72 - 1 })
      const n = d.slices.length
      d.slices.forEach((s, i) => {
        const a = -Math.PI / 2 - i * 2 * Math.PI / n, b = a - 2 * Math.PI / n, r = d.sr // from the top, the first (home) colour on the left
        s.setAttribute('d', `M0,0L${r * Math.cos(a)},${r * Math.sin(a)}A${r},${r} 0 0 0 ${r * Math.cos(b)},${r * Math.sin(b)}Z`)
      })
      if (d.photo) {
        const r = d.sr * (d.ring ? .9 : 1), on = d.bridge || photos
        set(d.photo, { x: -r, y: -r, width: 2 * r, height: 2 * r, visibility: on ? 'visible' : 'hidden' })
      }
      d.text.style.fontSize = `${(d.me ? .58 : .7) * d.sr}px`
      const side = SIDES[d.side ?? 0]
      set(d.label, { x: onScreen(d, d.sx + side.dx * (d.sr + 4), side.anchor), y: side.dy > 0 ? d.sy + d.sr + 13 : side.dy < 0 ? d.sy - d.sr - 5 : d.sy + 4 })
    })
    const bend = (a: { sx: number; sy: number }, b: { sx: number; sy: number }, f: number) => `M${a.sx},${a.sy}Q${(a.sx + b.sx) / 2 + (b.sy - a.sy) * f},${(a.sy + b.sy) / 2 - (b.sx - a.sx) * f} ${b.sx},${b.sy}`
    lines.forEach(({ source: a, target: b, kind, el }) => set(el, { d: bend(a, b, kind === 'know' ? .14 : .1) })) // every line arcs a little
    svg.querySelectorAll('.fromyou').forEach((g) => set(g, { cx: dots[0].sx, cy: dots[0].sy, r: 230 * k }))
    const taken: [number, number, number][] = [] // circle names placed so far: x, y, half width
    hulls.forEach((h) => {
      const c = h.circle, cx = c.home[0] * k + view.x, cy = c.home[1] * k + view.y
      const r = Math.max(c.r * k, c.inner * k + Math.max(...dots.filter((d) => d.group === c).map((d) => d.sr)) + 8) // zoomed out, dots shrink slower than the map
      set(h.el, { cx, cy, r }); h.at = [cx, cy, r]
      const half = (h.label.getComputedTextLength?.() || (c.name.length + 4) * 7.8) / 2 + 3, x = Math.min(W - half - 8, Math.max(half + 8, cx))
      // zoomed far out, names would cover each other: one that has no room above its circle hides until you zoom in (below it, it would read as the next circle's)
      const free = (y: number) => !taken.some(([tx, ty, th]) => Math.abs(tx - x) < th + half && Math.abs(ty - y) < 17)
      const y = [cy - r - 8].find(free)
      h.label.classList.toggle('crowded', y === undefined)
      if (y !== undefined) taken.push([x, y, half])
      set(h.label, { x, y: y ?? cy - r - 8 })
    })
    const at = (c: Circle) => hulls.find((h) => h.circle === c)!.at
    shared.forEach(({ a, b, el, hit }) => { // from edge to edge, never through the two circles
      const [ax, ay, ar] = at(a), [bx, by, br] = at(b), l = Math.hypot(bx - ax, by - ay) || 1, ux = (bx - ax) / l, uy = (by - ay) / l
      const from = { sx: ax + ux * ar, sy: ay + uy * ar }, to = { sx: bx - ux * br, sy: by - uy * br }
      // curve away from you, so it never reads as a line from you
      const away = (f: number) => Math.hypot((from.sx + to.sx) / 2 + (to.sy - from.sy) * f - dots[0].sx, (from.sy + to.sy) / 2 - (to.sx - from.sx) * f - dots[0].sy)
      const d = bend(from, to, away(.2) > away(-.2) ? .2 : -.2)
      set(el, { d }); set(hit, { d })
    })
    dots.forEach((d) => d.ghosts.forEach(({ c, el }) => { // inside the other circle, at the edge facing them
      if (!el.classList.contains('on')) return
      const [cx, cy, r] = at(c), l = Math.hypot(d.sx - cx, d.sy - cy) || 1, out = Math.max(0, r - d.sr - 6)
      set(el, { cx: cx + (d.sx - cx) / l * out, cy: cy + (d.sy - cy) / l * out, r: d.sr }); el.style.stroke = `var(--${d.type})`
    }))
    // Keep drawing only while something moves: a drag, a pinch, the view gliding, people settling.
    const off = (a: number, b: number, e: number) => Math.abs(a - b) > e
    const moving = !!held || pts.size > 0 || (!!sim && sim.alpha() > .02) || off(view.k, goal.k, 1e-3) || off(view.x, goal.x, .3) || off(view.y, goal.y, .3) || dots.some((d) => off(d.x, d.px, .2) || off(d.y, d.py, .2))
    if (now - labelsAt > 400 || !moving) { labelsAt = now; placeNames() }
    opened = drawn = true
    frame = moving && !document.hidden ? requestAnimationFrame(draw) : 0
    if (!frame) lastAt = 0 // the next wake starts fresh, without a jump
  }
  // Circles view: names of bridges, the chosen person and who they know, and the chosen circle. People view: everyone's first name.
  // A name shows only where it does not cover another name or person. Zooming in shows the rest.
  type Box = [number, number, number, number]
  // A name that would still run past the edge is pushed back in, as circle names are; only when its person is on screen.
  const onScreen = (d: Dot, x: number, anchor: string) => { if (d.sx < 0 || d.sx > W) return x; const tw = (d.shows?.length ?? 0) * 6.8 + 2, a = anchor === 'end' ? tw : anchor === 'middle' ? tw / 2 : 0; return Math.min(W - 4 - tw + a, Math.max(4 + a, x)) }
  function placeNames() {
    const taken: Box[] = hulls.map(({ circle: c, at }) => { const half = (c.name.length + 4) * 3.9, x = Math.min(W - half - 8, Math.max(half + 8, at[0])); return [x - half, at[1] - at[2] - 22, x + half, at[1] - at[2] - 4] })
    const hit = (a: Box, b: Box) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]
    const one = sel && 'person' in sel ? sel.person : undefined, key = sel && 'circle' in sel ? sel.circle : undefined
    const chosen = (d: Dot) => one !== undefined && d.person?.id === one, near = (d: Dot) => d.el.classList.contains('near')
    const order = (d: Dot) => +chosen(d) * 8 + +(d === hover) * 4 + +d.bridge * 2 + +near(d)
    dots.filter((d) => !d.me).sort((a, b) => order(b) - order(a) || +b.on - +a.on || b.r - a.r).forEach((d) => {
      const { sx: x, sy: y, sr: r } = d
      const boxesFor = (s: string): Box[] => { const w = s.length * 3.4 + 1; return [[x - w, y + r + 2, x + w, y + r + 16], [x + r + 3, y - 7, x + r + 3 + 2 * w, y + 7], [x - r - 3 - 2 * w, y - 7, x - r - 3, y + 7], [x - w, y - r - 16, x + w, y - r - 2]] }
      const inside = (box: Box) => box[0] >= 2 && box[2] <= W - 2 // a side where the name stays on screen comes first
      const free = (box: Box) => !taken.some((b) => hit(box, b)) && !dots.some((o) => o !== d && hit(box, [o.sx - o.sr, o.sy - o.sr, o.sx + o.sr, o.sy + o.sr]))
      const fits = (s: string) => boxesFor(s).some((b) => free(b) && inside(b))
      const full = d.bridge || chosen(d) || near(d) || d === hover ? d.name : d.short
      const text = full !== d.short && !chosen(d) && d !== hover && !fits(full) && fits(d.short) ? d.short : full // a long name with no room on screen: the first name
      if (d.shows !== text) d.label.textContent = d.shows = text
      const boxes = boxesFor(text)
      const wanted = d.bridge || d.always || near(d) || mode === 'people' || (!!key && d.group?.key === key) || dots.length <= 13 // a dozen people or fewer: every name fits
      const at = [boxes.findIndex((b) => free(b) && inside(b)), boxes.findIndex(free)].find((i) => i >= 0) ?? -1, must = chosen(d) || d === hover || d.bridge || !!d.always, ok = must || wanted && d.on && at >= 0
      d.label.classList.toggle('gone', !ok)
      if (!ok) return
      const side = at >= 0 ? at : Math.max(0, boxes.findIndex(inside))
      if (d.side !== side) { d.side = side; d.label.setAttribute('text-anchor', SIDES[side].anchor); set(d.label, { x: onScreen(d, x + SIDES[side].dx * (r + 4), SIDES[side].anchor), y: side === 0 ? y + r + 13 : side === 3 ? y - r - 5 : y + 4 }) }
      taken.push(boxes[side])
    })
  }

  // --- touch, mouse and keyboard: drag a person or the background, pinch or scroll to zoom, tap to open ---
  const pick = (d: Dot) => onSelect({ person: d.person!.id })
  const pts = new Map<number, [number, number]>()
  let start: { x: number; y: number; circle?: string; shared?: string; moved: boolean } | null = null
  const setMode = (next: View, tell: boolean) => {
    if (next === mode) return
    mode = next; svg.classList.toggle('people', mode === 'people'); again()
    if (tell) onView(mode)
  }
  const zoom = (f: number, x: number, y: number) => {
    const k = Math.min(4, Math.max(.2, view.k * f)), by = k / view.k
    goal = view = { k, x: x - (x - view.x) * by, y: y - (y - view.y) * by }
    if (!sel) { if (k >= fitK * 1.6) setMode('people', true); else if (k <= fitK * 1.15) setMode('circles', true) } // the switch follows the zoom
    wake()
  }
  /** The person under a finger: the nearest one whose dot, or 44 px around it, is touched. */
  const under = (x: number, y: number) => dots.filter((n) => !n.me).map((n) => [Math.hypot(n.sx - x, n.sy - y), n] as const).filter(([g, n]) => g < Math.max(n.sr + 4, 22)).sort((a, b) => a[0] - b[0])[0]?.[1] ?? null
  const down = (e: PointerEvent) => {
    svg.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); goal = view; wake()
    if (pts.size > 1) { release(); start = null; return }
    const onMe = Math.hypot(e.clientX - dots[0].sx, e.clientY - dots[0].sy) < dots[0].sr + 6
    held = onMe ? null : under(e.clientX, e.clientY)
    start = { x: e.clientX, y: e.clientY, circle: (e.target as SVGElement).closest<SVGElement>('[data-circle]')?.dataset.circle, shared: (e.target as SVGElement).closest<SVGElement>('[data-shared]')?.dataset.shared, moved: false }
  }
  const release = () => { if (held) { held.fx = held.fy = null } held = null; target(null) }
  /** The other circle a dragged person is over. */
  const over = (d: Dot, x: number, y: number) => {
    const own = nameKey(d.person!.circle)
    return hulls.find((h) => h.circle.key !== own && Math.hypot(x - h.at[0], y - h.at[1]) < h.at[2])?.circle
  }
  let lit: Circle | undefined
  const target = (c: Circle | null | undefined) => {
    if (c === lit) return
    lit = c ?? undefined
    hulls.forEach((h) => h.el.classList.toggle('drop', h.circle === lit))
  }
  const move = (e: PointerEvent) => {
    const p = pts.get(e.pointerId)
    if (!p) return
    wake()
    if (pts.size > 1) {
      const o = [...pts].find(([id]) => id !== e.pointerId)![1]
      zoom(Math.hypot(e.clientX - o[0], e.clientY - o[1]) / (Math.hypot(p[0] - o[0], p[1] - o[1]) || 1), (e.clientX + o[0]) / 2, (e.clientY + o[1]) / 2)
    } else if (start && (start.moved ||= Math.hypot(e.clientX - start.x, e.clientY - start.y) > 6)) {
      if (held) { held.fx = (e.clientX - view.x) / view.k; held.fy = (e.clientY - view.y) / view.k; sim!.alpha(.3); if (held.person && !byProject) target(over(held, e.clientX, e.clientY)) }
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
    if (into && !byProject) onDrop(d!.person!, into) // dropped inside another circle: move them there
    if (!tapped) return
    if (d) pick(d)
    else if (Math.hypot(tapped.x - dots[0].sx, tapped.y - dots[0].sy) < dots[0].sr + 6) flash()
    else if (tapped.shared) { const s = shared[+tapped.shared]; onSelect({ people: s.ids, label: s.label }) }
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

  build()
  return {
    /** Shows a person or circle. `covered` is the part of the screen behind a card. */
    show(next: Selected, covered: Covered) { sel = next; room = covered; marks(); aim(); wake() },
    /** Circles: circle names, bridges and their gold lines. People: everyone's name. The map stays where it is. */
    setView(next: View) {
      setMode(next, false)
      if (sel) return
      if (next === 'circles') { aim(); wake() } // back to the whole map
      else if (W < H * .9 && view.k < fitK * 1.6) { // a phone: names need room, so zoom in around the middle
        const k = fitK * 1.8, by = k / view.k, cx = W / 2, cy = ((room.top ?? 64) + H - room.bottom) / 2
        goal = { k, x: cx - (cx - view.x) * by, y: cy - (cy - view.y) * by }; wake()
      }
    },
    stop() { clearTimeout(flashing); cancelAnimationFrame(frame); frame = -1 /* never wakes again */; resized.disconnect(); device.removeEventListener('change', paint)
      // The same svg gets a new map after every change: an old map left listening would drop people with old positions.
      svg.removeEventListener('pointerdown', down); svg.removeEventListener('pointermove', move); svg.removeEventListener('pointerup', up); svg.removeEventListener('pointercancel', up); svg.removeEventListener('wheel', wheel); document.removeEventListener('visibilitychange', shown); sim?.stop() },
  }
}
