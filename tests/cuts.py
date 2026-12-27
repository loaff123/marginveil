"""Large integer cross-check by complete cut and mask enumeration, without flows."""
import json
import random
import subprocess

SEED = 134923
M = 1000000
rng = random.Random(SEED)


def fixture(k):
    h, w = 3, 3 + k % 2
    ids = list(range(h*w))
    rng.shuffle(ids)
    def matrix(draw):
        return [[draw() for _ in range(w)] for _ in range(h)]
    table = matrix(lambda: rng.randrange(M+1))
    targets, bounds, locked = [], [], []
    for j, i in enumerate(ids):
        r, c = divmod(i, w)
        x = table[r][c]
        if j < 1+k%3:
            targets.append([r, c, max(0, x-rng.randint(1, 150000)), min(M, x+rng.randint(1, 150000))])
        elif rng.random() < .15:
            locked.append([r, c])
        if rng.random() < .4:
            bounds.append([r, c, rng.randint(0, x), rng.randint(x, M)])
    return dict(counts=table, targets=targets, locked=locked, bounds=bounds,
                costs=matrix(lambda: rng.randint(1, M)))


def check(data, report):
    h, w = len(data['counts']), len(data['counts'][0])
    x = sum(data['counts'], [])
    weights = sum(data['costs'], [])
    limits = {(i*w+j): (a,b) for i,j,a,b in data['bounds']}
    primary = {i*w+j for i,j,_,_ in data['targets']}
    options = sorted(set(range(h*w)) - primary - {i*w+j for i,j in data['locked']})
    # Enumerate all vertex bipartitions separating the endpoints of each target.
    tests = []
    for i,j,a,b in data['targets']:
        p = i*w+j
        lo, hi = limits.get(p,(0,M))
        tests.append((a-lo, {}))
        tests.append((hi-b, {}))
        for bits in range(1 << (h+w)):
            if not (bits >> i & 1) or bits >> (h+j) & 1:
                continue
            # Sum row changes minus column changes on this vertex subset.
            # Interior entries cancel. Remaining boundary intervals must
            # offset the target change on both sides.
            inc, dec = {}, {}
            for q, v in enumerate(x):
                if q == p:
                    continue
                r,c = divmod(q,w)
                sign = (bits >> r & 1) - (bits >> (h+c) & 1)
                if not sign:
                    continue
                lower, upper = limits.get(q,(0,M))
                inc[q], dec[q] = (upper-v, v-lower) if sign>0 else (v-lower,upper-v)
            tests.append((sum(inc.get(k,0) for k in primary) - (x[p]-a), inc))
            tests.append((sum(dec.get(k,0) for k in primary) - (b-x[p]), dec))
    need = [(v,t) for v,t in tests if v<0]
    best = None
    for number in range(1 << len(options)):
        extra = [q for j,q in enumerate(options) if number >> j & 1]
        cost = sum(weights[q] for q in extra)
        if best is not None and cost >= best:
            continue
        if all(v+sum(t.get(q,0) for q in extra)>=0 for v,t in need):
            best = cost
    if report['cost'] != best or report['status'] != ('infeasible' if best is None else 'optimal'):
        raise AssertionError((data, report['cost'], best))
    return 1 << len(options), len(tests), best is None


cases = [fixture(i) for i in range(120)]
js = """import {solve} from './engine.mjs'
import {readFileSync} from 'node:fs'
console.log(JSON.stringify(JSON.parse(readFileSync(0,'utf8')).map(d=>{
 const {status,cost}=solve(d,100000)
 return {status,cost}
})))"""
reports = json.loads(subprocess.check_output(['node','--input-type=module','-e',js],
                                              input=json.dumps(cases),text=True))
tallies = [check(d,r) for d,r in zip(cases,reports,strict=True)]
print(json.dumps(dict(seed=SEED,cases=len(cases),masks=sum(a for a,b,c in tallies),
                      inequalities=sum(b for a,b,c in tallies),infeasible=sum(c for a,b,c in tallies))))
