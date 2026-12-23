"""Right-angle routing of the connections. Plain Python, no Qt: points are (x, y), boxes (left, top, right, bottom).

route() first tries simple paths with at most one channel between the two ports. If the best of them runs through a
block or on top of another wire, _search() looks for a way around on a grid of lines that pass the blocks at a distance.
"""
import bisect
import heapq

STUB = 20       # straight piece that leaves every port
CLEAR = 20      # distance kept when going around a block
NEAR = 4        # closer than this to a block counts as touching it
EPS = 1e-6

BEND = 30       # cost of one corner, in the same unit as the length
BLOCKED = 1500  # running through a block
BACKWARD = 4000 # doubling back on itself
SHARED = 250    # lying on top of another wire
CROSSING = 15

STEPS = ((1, 0), (0, 1), (-1, 0), (0, -1))


def _sign(v):
    return (v > EPS) - (v < -EPS)


def direction(p, q):
    return (_sign(q[0] - p[0]), _sign(q[1] - p[1]))


def simplify(points):
    """Drop repeated points and points in the middle of a straight run."""
    out = []
    for p in points:
        if out and abs(out[-1][0] - p[0]) < EPS and abs(out[-1][1] - p[1]) < EPS:
            continue
        if len(out) >= 2 and direction(out[-2], out[-1]) == direction(out[-1], p):
            out[-1] = p
        else:
            out.append(p)
    return out


def _hits(p, q, box):
    return (min(p[0], q[0]) < box[2] and max(p[0], q[0]) > box[0]
            and min(p[1], q[1]) < box[3] and max(p[1], q[1]) > box[1])


def _overlap(p, q, r, s):
    """Length that segments pq and rs run on top of each other."""
    for i in (0, 1):
        if abs(p[i] - q[i]) < EPS and abs(r[i] - s[i]) < EPS and abs(p[i] - r[i]) < NEAR:
            j = 1 - i
            return max(0, min(max(p[j], q[j]), max(r[j], s[j])) - max(min(p[j], q[j]), min(r[j], s[j])))
    return 0


def _own_cost(pts):
    """Length, corners and doubling back: what a path costs before looking at anything around it."""
    cost, last = 0, None
    for p, q in zip(pts, pts[1:]):
        cost += abs(p[0] - q[0]) + abs(p[1] - q[1]) + BEND
        now = direction(p, q)
        if last and now == (-last[0], -last[1]):
            cost += BACKWARD
        last = now
    return cost


def _conflict_cost(middle, path, avoid, lanes):
    """Blocks are checked without the two stubs (those have to touch their own block), wires along the whole path."""
    cost = 0
    for p, q in zip(middle, middle[1:]):
        cost += BLOCKED * sum(_hits(p, q, box) for box in avoid)
    for p, q in zip(path, path[1:]):
        for r, s in lanes:
            if _overlap(p, q, r, s) > NEAR:
                cost += SHARED
            elif _hits(p, q, (min(r[0], s[0]), min(r[1], s[1]), max(r[0], s[0]) + .1, max(r[1], s[1]) + .1)):
                cost += CROSSING
    return cost


def _grid(v):
    return round(v / 10.0) * 10


def _stub(a, da, b, db, boxes):
    """Length of the straight piece that leaves port a: STUB, or less where something is close in front of it."""
    length = STUB
    ahead = (b[0] - a[0]) * da[0] + (b[1] - a[1]) * da[1]
    if ahead > 0 and db != da:
        length = min(length, ahead / 2.0 if db == (-da[0], -da[1]) else ahead)
    for l, u, r, d in boxes:
        if da[0]:
            beside, gap = u - NEAR < a[1] < d + NEAR, l - a[0] if da[0] > 0 else a[0] - r
        else:
            beside, gap = l - NEAR < a[0] < r + NEAR, u - a[1] if da[1] > 0 else a[1] - d
        if beside and gap > 0:
            length = min(length, gap / 2.0)
    return length


def _search(s, ds, t, dt, boxes, avoid, lanes, clear):
    """Cheapest way from s to t that touches no block, or None. ds and dt: the directions the two ports point in."""
    xs = {s[0], t[0]} | {v for l, u, r, d in boxes for c in clear for v in (l - c, r + c)}
    ys = {s[1], t[1]} | {v for l, u, r, d in boxes for c in clear for v in (u - c, d + c)}
    for p, q in lanes:                                         # next to a line that is taken, offer a second one
        if p[0] == q[0] and p[0] in xs:
            xs |= {p[0] - 10, p[0] + 10}
        elif p[1] == q[1] and p[1] in ys:
            ys |= {p[1] - 10, p[1] + 10}
    xs, ys = sorted(xs), sorted(ys)

    def between(values, low, high):
        return range(bisect.bisect_right(values, low), bisect.bisect_left(values, high))

    def pieces(values, low, high):
        """Numbers of the pieces values[i] .. values[i + 1] that overlap low .. high."""
        return range(max(0, bisect.bisect_right(values, low) - 1), min(len(values) - 1, bisect.bisect_left(values, high)))

    # A piece of the grid is (horizontal, row or column, number).
    shared = {}
    for p, q in lanes:
        (x0, x1), (y0, y1) = sorted((p[0], q[0])), sorted((p[1], q[1]))
        if y0 == y1:
            for j in between(ys, y0 - NEAR, y0 + NEAR):
                for i in pieces(xs, x0, x1):
                    shared[(True, j, i)] = SHARED
        else:
            for i in between(xs, x0 - NEAR, x0 + NEAR):
                for j in pieces(ys, y0, y1):
                    shared[(False, i, j)] = SHARED
    blocked = set()
    for l, u, r, d in avoid:
        blocked |= {(True, j, i) for j in between(ys, u, d) for i in pieces(xs, l, r)}
        blocked |= {(False, i, j) for i in between(xs, l, r) for j in pieces(ys, u, d)}

    goal = (xs.index(t[0]), ys.index(t[1]))
    arrive = STEPS.index((-dt[0], -dt[1]))
    first = (xs.index(s[0]), ys.index(s[1]), STEPS.index(ds))
    cost, previous, done = {first: 0}, {}, set()
    heap = [(0, 0, first)]
    while heap:
        _, so_far, state = heapq.heappop(heap)
        if state in done:
            continue
        done.add(state)
        i, j, k = state
        if (i, j) == goal and k == arrive:
            path = [(xs[i], ys[j])]
            while state in previous:
                state = previous[state]
                path.append((xs[state[0]], ys[state[1]]))
            return path[::-1]
        for turn in (0, 1, 3):                                 # straight on, right, left: never backwards
            m = (k + turn) % 4
            if (i, j) == goal and m == arrive:
                new, total = (i, j, m), so_far + BEND          # turn into the port on the spot
            else:
                i2, j2 = i + STEPS[m][0], j + STEPS[m][1]
                if not (0 <= i2 < len(xs) and 0 <= j2 < len(ys)):
                    continue
                piece = (True, j, min(i, i2)) if m in (0, 2) else (False, i, min(j, j2))
                if piece in blocked:
                    continue
                length = abs(xs[i2] - xs[i]) + abs(ys[j2] - ys[j])
                new, total = (i2, j2, m), so_far + length + (BEND if turn else 0) + shared.get(piece, 0)
            if total < cost.get(new, float("inf")):
                cost[new], previous[new] = total, state
                ahead = abs(xs[new[0]] - t[0]) + abs(ys[new[1]] - t[1])
                heapq.heappush(heap, (total + ahead, total, new))
    return None


def route(a, da, b, db, box_a, box_b, others=(), lanes=(), thorough=True):
    """Path from port a (pointing out along da) to port b (pointing out along db).

    box_a, box_b: the two blocks being connected, others: all other blocks, lanes: segments of other wires.
    thorough=False skips the slower search for a way around (used while the mouse is moving).
    """
    da, db, others = tuple(da), tuple(db), list(others)
    n, m = _stub(a, da, b, db, [box_b] + others), _stub(b, db, a, da, [box_a] + others)
    s = (a[0] + da[0] * n, a[1] + da[1] * n)
    t = (b[0] + db[0] * m, b[1] + db[1] * m)
    boxes = [box_a, box_b] + others
    avoid = [(l - NEAR, u - NEAR, r + NEAR, d + NEAR) for l, u, r, d in boxes]

    def judge(middle):
        path = simplify([a] + middle + [b])
        return _own_cost(path), path, simplify(middle)

    def best(around):
        """Cheapest simple path, as (cost, cost of its conflicts, path)."""
        mx, my = _grid((s[0] + t[0]) / 2), _grid((s[1] + t[1]) / 2)
        xs, ys = {s[0], t[0], mx, mx - 10, mx + 10}, {s[1], t[1], my, my - 10, my + 10}
        for l, u, r, d in around:
            for c in (CLEAR, CLEAR + 10):
                xs |= {l - c, r + c}
                ys |= {u - c, d + c}
        options = [judge([s, (x, s[1]), (x, t[1]), t]) for x in sorted(xs)]
        options += [judge([s, (s[0], y), (t[0], y), t]) for y in sorted(ys)]
        found = (float("inf"), 0, None)
        for cost, path, middle in sorted(options, key=lambda e: e[0]):
            if cost >= found[0]:
                break                                          # sorted: nothing cheaper can follow
            conflicts = _conflict_cost(middle, path, avoid, lanes)
            if cost + conflicts < found[0]:
                found = (cost + conflicts, conflicts, path)
        return found

    result = best([box_a, box_b])
    if result[0] >= BLOCKED and others:                        # runs through something: look further afield
        result = min(result, best(boxes), key=lambda e: e[0])
    if thorough and result[1] >= SHARED:
        for clear in ((CLEAR,), (CLEAR, CLEAR / 2)):           # second try: squeeze through narrow gaps
            middle = _search(s, da, t, db, boxes, avoid, lanes, clear)
            if middle:
                cost, path, middle = judge(middle)
                conflicts = _conflict_cost(middle, path, avoid, lanes)
                result = min(result, (cost + conflicts, conflicts, path), key=lambda e: e[0])
                break
    return result[2]


def route_via(a, da, b, db, via):
    """Path through the user's own bend points. Returns one list of points per leg (len(via) + 1 legs)."""
    s = (a[0] + da[0] * STUB, a[1] + da[1] * STUB)
    t = (b[0] + db[0] * STUB, b[1] + db[1] * STUB)
    best = {tuple(da): (0, [])}                                # last direction -> (cost, legs so far)
    here = s
    stops = [tuple(v) for v in via] + [t]
    for n, stop in enumerate(stops):
        new = {}
        for last, (cost, legs) in best.items():
            for corner in ((stop[0], here[1]), (here[0], stop[1])):
                leg = simplify([here, corner, stop])
                c, d = cost, last
                for p, q in zip(leg, leg[1:]):
                    e = direction(p, q)
                    if e != d:
                        c += 1000 if e == (-d[0], -d[1]) else BEND
                    d = e
                if n == len(stops) - 1 and d != (-db[0], -db[1]):
                    c += 1000 if d == tuple(db) else BEND
                if d not in new or c < new[d][0]:
                    new[d] = (c, legs + [leg])
        best, here = new, stop
    legs = min(best.values(), key=lambda e: e[0])[1]
    legs[0] = [a] + legs[0]
    legs[-1] = legs[-1] + [b]
    return legs
