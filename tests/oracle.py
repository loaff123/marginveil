"""Exhaustive integer oracle for small tables, independent of network flows."""
import json
import subprocess
import sys
from copy import deepcopy
from pathlib import Path
from random import Random

SEED = 401873
ROOT = Path(__file__).resolve().parents[1]


def require(test, reason):
    if not test:
        raise AssertionError(reason)


def cases():
    # On the first table any one visible cell fixes the other three.
    small = [[2, 3], [3, 2]]
    yield dict(counts=small, targets=[[0, 0, 1, 3]])
    yield dict(counts=small, targets=[[0, 0, 1, 3]], locked=[[1, 1]])
    yield dict(counts=small, targets=[[0, 0, 2, 4]], bounds=[[1, 0, 2, 3]])
    yield dict(counts=small, targets=[[r, c, 0, 5] for r in range(2) for c in range(2)])
    yield dict(counts=[[0, 0], [3, 0]], targets=[[0, 1, 0, 1]])
    yield dict(counts=[[0, 2], [4, 0]], targets=[[0, 0, 0, 2]], bounds=[[0, 0, 0, 1]])

    rng = Random(SEED)
    for i in range(320):
        h, w = 2 + i % 2, 2 + (i // 2) % 2
        counts = [[rng.randrange(5) for _ in range(w)] for _ in range(h)]
        cells = [(r, c) for r in range(h) for c in range(w)]
        targets, bounds, locked = [], [], []
        primary = rng.sample(cells, rng.randint(1, 3))
        for r, c in primary:
            x = counts[r][c]
            low, high = max(0, x - rng.randrange(3)), x + rng.randrange(3)
            targets.append([r, c, low, high + int(low == high)])
        for r, c in cells:
            if (r, c) not in primary and rng.random() < .1:
                locked.append([r, c])
            if rng.random() < .22:
                x = counts[r][c]
                bounds.append([r, c, max(0, x - rng.randrange(4)), x + rng.randrange(4)])
        data = dict(counts=counts, targets=targets)
        if rng.random() < .75:
            data['costs'] = [[rng.randint(1, 8) for _ in range(w)] for _ in range(h)]
        if locked:
            data['locked'] = locked
        if bounds:
            data['bounds'] = bounds
        yield data


def tables(data):
    """Fill row by row. Last entries of each line are forced by the totals."""
    rows = list(map(sum, data['counts']))
    cols = list(map(sum, zip(*data['counts'])))
    h, w = len(rows), len(cols)
    bounds = {(r, c): (lo, hi) for r, c, lo, hi in data.get('bounds', [])}
    work = []

    def fill(i):
        if i == h * w:
            yield tuple(work)
            return
        r, c = divmod(i, w)
        lo, hi = bounds.get((r, c), (0, 1000000))
        if r == h - 1:
            lo = max(lo, cols[c])
        if c == w - 1:
            lo = max(lo, rows[r])
        for x in range(lo, min(rows[r], cols[c], hi) + 1):
            rows[r] -= x
            cols[c] -= x
            work.append(x)
            yield from fill(i + 1)
            work.pop()
            cols[c] += x
            rows[r] += x

    yield from fill(0)


def enumerate_masks(data):
    w = len(data['counts'][0])
    actual = tuple(x for line in data['counts'] for x in line)
    goals = {r*w+c: (lo, hi) for r, c, lo, hi in data['targets']}
    locked = {r*w+c for r, c in data.get('locked', [])}
    costs = [x for line in data.get('costs', []) for x in line] or [1] * len(actual)
    options = [i for i in range(len(actual)) if i not in goals and i not in locked]
    changes = {t: {i for i, x in enumerate(t) if x != actual[i]} for t in tables(data)}
    require(actual in changes, 'oracle missed original')
    valid = {}
    for bits in range(1 << len(options)):
        extra = {i for j, i in enumerate(options) if bits & (1 << j)}
        hidden = frozenset(goals) | extra
        feasible = {t for t, diff in changes.items() if diff <= hidden}
        ranges = {i: {t[i] for t in feasible} for i in goals}
        if all(lo in ranges[i] and hi in ranges[i] for i, (lo, hi) in goals.items()):
            valid[hidden] = sum(costs[i] for i in extra), ranges, feasible
    return valid, len(changes), 1 << len(options)


def check(data, valid, reply):
    if not valid:
        require(reply['status'] == 'infeasible' and reply['cost'] is None, 'infeasible')
        return
    require(reply['status'] == 'optimal', 'status')
    hidden = reply['hidden']
    require(all(type(i) is int for i in hidden) and len(set(hidden)) == len(hidden), 'ids')
    require(frozenset(hidden) in valid, 'mask')
    cost, ranges, feasible = valid[frozenset(hidden)]
    require(reply['cost'] == cost == min(v[0] for v in valid.values()), 'cost')
    require(sorted(p['id'] for p in reply['ranges']) == sorted(ranges), 'targets')
    for p in reply['ranges']:
        i = p['id']
        for field, key, extreme in [('low', 'min', min), ('high', 'max', max)]:
            require(p[key] == extreme(ranges[i]), 'range')
            t = p[field]
            require(list(map(len, t)) == list(map(len, data['counts'])), 'shape')
            flat = tuple(x for row in t for x in row)
            require(all(type(x) is int for x in flat) and flat in feasible, 'witness')
            require(flat[i] == p[key], 'endpoint')


def negative_controls():
    data = next(cases())
    valid, _, _ = enumerate_masks(data)
    report = dict(status='optimal', hidden=[0, 1, 2, 3], cost=3, ranges=[
        dict(id=0, min=0, max=5, low=[[0, 5], [5, 0]], high=[[5, 0], [0, 5]])])
    check(data, valid, report)
    edits = [('mask', lambda r: r['hidden'].pop()),
             ('cost', lambda r: r.update(cost=2)),
             ('range', lambda r: r['ranges'][0].update(max=4)),
             ('witness', lambda r: r['ranges'][0].update(low=[[0, 4], [5, 0]])),
             ('endpoint', lambda r: r['ranges'][0].update(high=data['counts']))]
    for reason, edit in edits:
        bad = deepcopy(report)
        edit(bad)
        try:
            check(data, valid, bad)
        except AssertionError as err:
            require(str(err) == reason, 'wrong rejected field')
        else:
            raise AssertionError('missed ' + reason)
    return len(edits)


def main():
    inputs = list(cases())
    self_test = sys.argv[1:] == ['--self-test']
    if not self_test:
        code = """
        import {solve} from './engine.mjs'
        import {readFileSync} from 'node:fs'
        const inputs = JSON.parse(readFileSync(0,'utf8'))
        console.log(JSON.stringify(inputs.map(t => solve(t,100000))))
        """
        outputs = json.loads(subprocess.check_output(
            ['node', '--input-type=module', '-e', code], cwd=ROOT,
            input=json.dumps(inputs), text=True, timeout=90))
        require(len(outputs) == len(inputs), 'missing output')
    summary = dict(seed=SEED, cases=len(inputs), tables=0, masks=0,
                   feasible=0, infeasible=0, rejected=negative_controls())
    for i, data in enumerate(inputs):
        valid, count, masks = enumerate_masks(data)
        summary['tables'] += count
        summary['masks'] += masks
        summary['feasible' if valid else 'infeasible'] += 1
        if not self_test:
            try:
                check(data, valid, outputs[i])
            except Exception:
                print(json.dumps(dict(index=i, data=data, actual=outputs[i])), file=sys.stderr)
                raise
    print(json.dumps(dict(summary, checkedSolver=not self_test)))


if __name__ == '__main__':
    main()
