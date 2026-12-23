// Right-angle routing of the connections, a translation of desktop/routing.py (keep the two in step).
// Points are [x, y], boxes [left, top, right, bottom].
"use strict";

const Routing = (() => {
  const STUB = 20, CLEAR = 20, NEAR = 4, EPS = 1e-6;
  const BEND = 30, BLOCKED = 1500, BACKWARD = 4000, SHARED = 250, CROSSING = 15;
  const STEPS = [[1, 0], [0, 1], [-1, 0], [0, -1]];

  const sign = v => (v > EPS ? 1 : 0) - (v < -EPS ? 1 : 0);
  const direction = (p, q) => [sign(q[0] - p[0]), sign(q[1] - p[1])];
  const same = (d, e) => d[0] === e[0] && d[1] === e[1];
  const opposite = (d, e) => d[0] === -e[0] && d[1] === -e[1];
  const ascending = values => [...values].sort((a, b) => a - b);
  const pairs = points => points.slice(1).map((q, n) => [points[n], q]);

  /** Drop repeated points and points in the middle of a straight run. */
  function simplify(points) {
    const out = [];
    for (const p of points) {
      const last = out[out.length - 1];
      if (last && Math.abs(last[0] - p[0]) < EPS && Math.abs(last[1] - p[1]) < EPS) continue;
      if (out.length >= 2 && same(direction(out[out.length - 2], last), direction(last, p))) out[out.length - 1] = p;
      else out.push(p);
    }
    return out;
  }

  const hits = (p, q, box) => Math.min(p[0], q[0]) < box[2] && Math.max(p[0], q[0]) > box[0]
    && Math.min(p[1], q[1]) < box[3] && Math.max(p[1], q[1]) > box[1];

  /** Length that segments pq and rs run on top of each other. */
  function overlap(p, q, r, s) {
    for (const i of [0, 1]) {
      if (Math.abs(p[i] - q[i]) < EPS && Math.abs(r[i] - s[i]) < EPS && Math.abs(p[i] - r[i]) < NEAR) {
        const j = 1 - i;
        return Math.max(0, Math.min(Math.max(p[j], q[j]), Math.max(r[j], s[j]))
          - Math.max(Math.min(p[j], q[j]), Math.min(r[j], s[j])));
      }
    }
    return 0;
  }

  /** Length, corners and doubling back: what a path costs before looking at anything around it. */
  function ownCost(points) {
    let cost = 0, last = null;
    for (const [p, q] of pairs(points)) {
      cost += Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + BEND;
      const now = direction(p, q);
      if (last && opposite(now, last)) cost += BACKWARD;
      last = now;
    }
    return cost;
  }

  /** Blocks are checked without the two stubs (those touch their own block), wires along the whole path. */
  function conflictCost(middle, path, avoid, lanes) {
    let cost = 0;
    for (const [p, q] of pairs(middle)) for (const box of avoid) if (hits(p, q, box)) cost += BLOCKED;
    for (const [p, q] of pairs(path)) {
      for (const [r, s] of lanes) {
        if (overlap(p, q, r, s) > NEAR) cost += SHARED;
        else if (hits(p, q, [Math.min(r[0], s[0]), Math.min(r[1], s[1]),
          Math.max(r[0], s[0]) + .1, Math.max(r[1], s[1]) + .1])) cost += CROSSING;
      }
    }
    return cost;
  }

  /** Nearest multiple of 10; halves go to the even one, as Python's round() does. */
  function grid(v) {
    const t = v / 10, low = Math.floor(t);
    return 10 * (t - low === .5 ? (low % 2 ? low + 1 : low) : Math.round(t));
  }

  /** Length of the straight piece that leaves port a: STUB, or less where something is close in front of it. */
  function stub(a, da, b, db, boxes) {
    let length = STUB;
    const ahead = (b[0] - a[0]) * da[0] + (b[1] - a[1]) * da[1];
    if (ahead > 0 && !same(db, da)) length = Math.min(length, opposite(db, da) ? ahead / 2 : ahead);
    for (const [l, u, r, d] of boxes) {
      let beside, gap;
      if (da[0]) {
        beside = u - NEAR < a[1] && a[1] < d + NEAR;
        gap = da[0] > 0 ? l - a[0] : a[0] - r;
      } else {
        beside = l - NEAR < a[0] && a[0] < r + NEAR;
        gap = da[1] > 0 ? u - a[1] : a[1] - d;
      }
      if (beside && gap > 0) length = Math.min(length, gap / 2);
    }
    return length;
  }

  function bisect(values, v, right) {
    let low = 0, high = values.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (right ? values[mid] <= v : values[mid] < v) low = mid + 1; else high = mid;
    }
    return low;
  }

  function range(from, to) {
    const out = [];
    for (let n = from; n < to; n++) out.push(n);
    return out;
  }

  /** Smallest entry first; entries are arrays of numbers, compared from left to right. */
  class Heap {
    constructor() { this.items = []; }
    static less(a, b) {
      for (let n = 0; n < a.length; n++) if (a[n] !== b[n]) return a[n] < b[n];
      return false;
    }
    push(entry) {
      const a = this.items;
      let n = a.push(entry) - 1;
      while (n > 0) {
        const up = (n - 1) >> 1;
        if (!Heap.less(a[n], a[up])) break;
        [a[n], a[up]] = [a[up], a[n]];
        n = up;
      }
    }
    pop() {
      const a = this.items, top = a[0], last = a.pop();
      if (a.length) {
        a[0] = last;
        for (let n = 0; ;) {
          let least = n;
          for (const m of [2 * n + 1, 2 * n + 2]) if (m < a.length && Heap.less(a[m], a[least])) least = m;
          if (least === n) break;
          [a[n], a[least]] = [a[least], a[n]];
          n = least;
        }
      }
      return top;
    }
  }

  /** Cheapest way from s to t that touches no block, or null. ds and dt: the directions the two ports point in. */
  function search(s, ds, t, dt, boxes, avoid, lanes, clear) {
    const xSet = new Set([s[0], t[0]]), ySet = new Set([s[1], t[1]]);
    for (const [l, u, r, d] of boxes) {
      for (const c of clear) {
        xSet.add(l - c).add(r + c);
        ySet.add(u - c).add(d + c);
      }
    }
    for (const [p, q] of lanes) {                              // next to a line that is taken, offer a second one
      if (p[0] === q[0] && xSet.has(p[0])) xSet.add(p[0] - 10).add(p[0] + 10);
      else if (p[1] === q[1] && ySet.has(p[1])) ySet.add(p[1] - 10).add(p[1] + 10);
    }
    const xs = ascending(xSet), ys = ascending(ySet);
    const between = (values, low, high) => range(bisect(values, low, true), bisect(values, high, false));
    const pieces = (values, low, high) => range(Math.max(0, bisect(values, low, true) - 1),
      Math.min(values.length - 1, bisect(values, high, false)));
    const key = (horizontal, line, n) => (horizontal ? "h" : "v") + line + "," + n;

    const shared = new Set(), blocked = new Set();
    for (const [p, q] of lanes) {
      const [x0, x1] = ascending([p[0], q[0]]), [y0, y1] = ascending([p[1], q[1]]);
      if (y0 === y1) {
        for (const j of between(ys, y0 - NEAR, y0 + NEAR)) for (const i of pieces(xs, x0, x1)) shared.add(key(true, j, i));
      } else {
        for (const i of between(xs, x0 - NEAR, x0 + NEAR)) for (const j of pieces(ys, y0, y1)) shared.add(key(false, i, j));
      }
    }
    for (const [l, u, r, d] of avoid) {
      for (const j of between(ys, u, d)) for (const i of pieces(xs, l, r)) blocked.add(key(true, j, i));
      for (const i of between(xs, l, r)) for (const j of pieces(ys, u, d)) blocked.add(key(false, i, j));
    }

    const goalX = xs.indexOf(t[0]), goalY = ys.indexOf(t[1]);
    const step = d => STEPS.findIndex(e => same(e, d));
    const arrive = STEPS.findIndex(e => opposite(e, dt));
    const id = (i, j, k) => (i * ys.length + j) * 4 + k;
    const first = [xs.indexOf(s[0]), ys.indexOf(s[1]), step(ds)];
    const cost = new Map([[id(...first), 0]]), previous = new Map(), done = new Set();
    const heap = new Heap();
    heap.push([0, 0, ...first]);
    while (heap.items.length) {
      const [, soFar, i, j, k] = heap.pop();
      const state = id(i, j, k), atGoal = i === goalX && j === goalY;
      if (done.has(state)) continue;
      done.add(state);
      if (atGoal && k === arrive) {
        const path = [[xs[i], ys[j]]];
        for (let at = previous.get(state); at; at = previous.get(id(...at))) path.push([xs[at[0]], ys[at[1]]]);
        return path.reverse();
      }
      for (const turn of [0, 1, 3]) {                          // straight on, right, left: never backwards
        const m = (k + turn) % 4;
        let i2 = i, j2 = j, total;
        if (atGoal && m === arrive) {
          total = soFar + BEND;                                // turn into the port on the spot
        } else {
          i2 += STEPS[m][0];
          j2 += STEPS[m][1];
          if (i2 < 0 || i2 >= xs.length || j2 < 0 || j2 >= ys.length) continue;
          const piece = m % 2 ? key(false, i, Math.min(j, j2)) : key(true, j, Math.min(i, i2));
          if (blocked.has(piece)) continue;
          total = soFar + Math.abs(xs[i2] - xs[i]) + Math.abs(ys[j2] - ys[j]) + (turn ? BEND : 0)
            + (shared.has(piece) ? SHARED : 0);
        }
        const next = id(i2, j2, m);
        if (total < (cost.get(next) ?? Infinity)) {
          cost.set(next, total);
          previous.set(next, [i, j, k]);
          heap.push([total + Math.abs(xs[i2] - t[0]) + Math.abs(ys[j2] - t[1]), total, i2, j2, m]);
        }
      }
    }
    return null;
  }

  /** Path from port a (pointing out along da) to port b (pointing out along db).
   *  boxA, boxB: the two blocks being connected, others: all other blocks, lanes: segments of other wires.
   *  thorough = false skips the slower search for a way around (used while the mouse is moving). */
  function route(a, da, b, db, boxA, boxB, others = [], lanes = [], thorough = true) {
    const n = stub(a, da, b, db, [boxB, ...others]), m = stub(b, db, a, da, [boxA, ...others]);
    const s = [a[0] + da[0] * n, a[1] + da[1] * n], t = [b[0] + db[0] * m, b[1] + db[1] * m];
    const boxes = [boxA, boxB, ...others];
    const avoid = boxes.map(([l, u, r, d]) => [l - NEAR, u - NEAR, r + NEAR, d + NEAR]);

    const judge = middle => {
      const path = simplify([a, ...middle, b]);
      return [ownCost(path), path, simplify(middle)];
    };
    const best = around => {                                   // [cost, cost of its conflicts, path]
      const mx = grid((s[0] + t[0]) / 2), my = grid((s[1] + t[1]) / 2);
      const xs = new Set([s[0], t[0], mx, mx - 10, mx + 10]), ys = new Set([s[1], t[1], my, my - 10, my + 10]);
      for (const [l, u, r, d] of around) {
        for (const c of [CLEAR, CLEAR + 10]) {
          xs.add(l - c).add(r + c);
          ys.add(u - c).add(d + c);
        }
      }
      const options = [...ascending(xs).map(x => judge([s, [x, s[1]], [x, t[1]], t])),
        ...ascending(ys).map(y => judge([s, [s[0], y], [t[0], y], t]))].sort((e, f) => e[0] - f[0]);
      let found = [Infinity, 0, null];
      for (const [cost, path, middle] of options) {
        if (cost >= found[0]) break;                           // sorted: nothing cheaper can follow
        const conflicts = conflictCost(middle, path, avoid, lanes);
        if (cost + conflicts < found[0]) found = [cost + conflicts, conflicts, path];
      }
      return found;
    };
    const cheaper = (e, f) => (f[0] < e[0] ? f : e);

    let result = best([boxA, boxB]);
    if (result[0] >= BLOCKED && others.length) result = cheaper(result, best(boxes));  // runs through something
    if (thorough && result[1] >= SHARED) {
      for (const clear of [[CLEAR], [CLEAR, CLEAR / 2]]) {     // second try: squeeze through narrow gaps
        const way = search(s, da, t, db, boxes, avoid, lanes, clear);
        if (way) {
          const [cost, path, middle] = judge(way);
          const conflicts = conflictCost(middle, path, avoid, lanes);
          result = cheaper(result, [cost + conflicts, conflicts, path]);
          break;
        }
      }
    }
    return result[2];
  }

  /** Path through the user's own bend points. Returns one list of points per leg (via.length + 1 legs). */
  function routeVia(a, da, b, db, via) {
    const s = [a[0] + da[0] * STUB, a[1] + da[1] * STUB], t = [b[0] + db[0] * STUB, b[1] + db[1] * STUB];
    let best = new Map([[da.join(), [0, [], da]]]);            // last direction -> [cost, legs so far, direction]
    let here = s;
    const stops = [...via, t];
    stops.forEach((stop, n) => {
      const next = new Map();
      for (const [cost, legs, last] of best.values()) {
        for (const corner of [[stop[0], here[1]], [here[0], stop[1]]]) {
          const leg = simplify([here, corner, stop]);
          let c = cost, d = last;
          for (const [p, q] of pairs(leg)) {
            const e = direction(p, q);
            if (!same(e, d)) c += opposite(e, d) ? 1000 : BEND;
            d = e;
          }
          if (n === stops.length - 1 && !opposite(d, db)) c += same(d, db) ? 1000 : BEND;
          const k = d.map(v => v + 0).join();                  // + 0 turns -0 into 0
          if (!next.has(k) || c < next.get(k)[0]) next.set(k, [c, [...legs, leg], d]);
        }
      }
      best = next;
      here = stop;
    });
    const legs = [...best.values()].reduce((e, f) => (f[0] < e[0] ? f : e))[1];
    legs[0] = [a, ...legs[0]];
    legs[legs.length - 1] = [...legs[legs.length - 1], b];
    return legs;
  }

  return { route, routeVia, simplify, direction };
})();
