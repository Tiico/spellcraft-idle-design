// REVIEW PROTOTYPE aoe-forms v1 (#2898): three rule models for how a spell's form decides which idle monsters it hits.
// Pure functions without the DOM, so the page and node can both run them. Values are the catalog's form values at level 0
// (content-catalog.json, catalogVersion 139); the prototype uses floating point, the real rules would use WaveGeometry's integers.
(function (root) {
    'use strict';

    const BP = 390 / 10000; // Spell Clearing's field: 10 000 bp is the field's width, here the 390 px phone.
    const FORMS = {
        bolt: { name: 'Bolt', damage: 24, cooldownMs: 3000 },
        cone: { name: 'Cone', damage: 22, cooldownMs: 3500, rangeBp: 5000, angle: 60 },
        burst: { name: 'Burst', damage: 42, cooldownMs: 6000, radiusBp: 900 },
        pierce: { name: 'Pierce', damage: 114, cooldownMs: 13500, widthBp: 300 },
        chain: { name: 'Chain', damage: 136, cooldownMs: 16000, jumps: 5, jumpRangeBp: 2200, falloffBp: 7000 },
        spread: { name: 'Spread', damage: 84, cooldownMs: 10000, radiusBp: 900, depth: 2, spreadBp: 6000 },
        field: { name: 'Field', damage: 119, cooldownMs: 13600, radiusBp: 1100, durationMs: 3000, tickMs: 500 },
        shield: { name: 'Shield', damage: 0, cooldownMs: 4000 }
    };
    const FORM_ORDER = ['bolt', 'cone', 'burst', 'pierce', 'chain', 'spread', 'field', 'shield'];
    const TODAY_TARGETS = { pierce: 2, cone: 3, chain: 3, spread: 3, burst: 4, field: 5 };
    const MONSTER_HIT_RADIUS_BP = 480;
    const NODE_HP = 240; // Fire tier 1 node 14.
    const SPELL_POWER_BP = 10000; // +100 %, so kills come within a few casts at the shown node.
    const ELEMENTS = {
        fire: { name: 'Fire', color: '#ff7a2e', glow: '#ffd27a' },
        ice: { name: 'Ice', color: '#6cc8ff', glow: '#d8f4ff' },
        earth: { name: 'Earth', color: '#d6a659', glow: '#f3dfac' },
        wind: { name: 'Wind', color: '#8ee6b0', glow: '#e4fff0' }
    };

    // Today's four formations (catalog idle.formations) and two proposed ones (*), with the Fire tier 1 monster that wears them.
    const FORMATIONS = {
        pair: { name: 'Pair', mob: 'cinder-slime', members: [[10000, 2]] },
        pack: { name: 'Pack', mob: 'ashfang-imp', members: [[10000, 5]] },
        leader: { name: 'Leader', mob: 'emberwing-bat', members: [[30000, 1], [4000, 5]] },
        swarm: { name: 'Swarm', mob: 'obsidian-beetle', members: [[6000, 8]] },
        column: { name: 'Column', mob: 'ashfang-imp', members: [[6000, 6]], proposed: true },
        scatter: { name: 'Scatter', mob: 'emberwing-bat', members: [[8000, 5]], proposed: true }
    };
    const FORMATION_ORDER = ['pair', 'pack', 'leader', 'swarm', 'column', 'scatter'];

    const MAGE = { x: 70, y: 262, staffX: 96, staffY: 236 };

    function hitOf(form) {
        return Math.floor(FORMS[form].damage * (10000 + SPELL_POWER_BP) / 10000);
    }

    // ---------- Layouts: where each formation stands in each model ----------

    // A · Lanes: three lanes and four ranks in front of the mage; one monster per cell.
    const LANES = [190, 262, 334];
    const RANKS = [172, 230, 288, 346];
    const GRID = {
        pair: [[1, 0], [1, 1]],
        pack: [[0, 0], [1, 0], [2, 0], [0, 1], [2, 1]],
        leader: [[1, 2], [0, 0], [1, 0], [2, 0], [0, 1], [2, 1]],
        swarm: [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1], [0, 2], [2, 2]],
        column: [[1, 0], [1, 1], [1, 2], [1, 3], [0, 3], [2, 3]],
        scatter: [[0, 0], [2, 1], [1, 2], [0, 3], [2, 3]]
    };

    // B · Arena: free points around an anchor; distances are what the catalog's radii and ranges meet.
    const ARENA_ANCHOR = { x: 262, y: 262 };
    const ARENA = {
        pair: [[-6, -28], [6, 28]],
        pack: [[0, 0], [-30, -6], [30, 6], [-4, -32], [4, 32]],
        leader: [[64, 0], [32, -58], [6, -30], [-2, 2], [8, 34], [34, 60]],
        swarm: [[-28, -30], [-28, 2], [-28, 34], [0, -14], [0, 18], [28, -30], [28, 2], [28, 34]],
        column: [[-84, 0], [-50, 4], [-16, 0], [18, -4], [52, 0], [86, 4]],
        scatter: [[-74, -86], [-22, 28], [56, -96], [-60, 92], [74, 70]]
    };

    // C · Clumps: a queue of clumps that steps forward to the front spot; each array is a clump's member indexes.
    const CLUMP_SPOTS = [174, 240, 306, 372];
    const CLUMPS = {
        pair: [[0], [1]],
        pack: [[0, 1, 2], [3, 4]],
        leader: [[1, 2, 3], [0, 4, 5]],
        swarm: [[0, 1, 2, 3], [4, 5, 6, 7]],
        column: [[0], [1], [2], [3], [4], [5]],
        scatter: [[0], [1, 2], [3], [4]]
    };
    const CLUMP_OFFSETS = {
        1: [[0, 0]],
        2: [[0, -26], [0, 26]],
        3: [[-10, -32], [12, 0], [-10, 32]],
        4: [[-14, -40], [14, -14], [-14, 14], [14, 40]]
    };

    function members(formation) {
        const out = [];
        for (const [hpBp, count] of FORMATIONS[formation].members) {
            for (let i = 0; i < count; i++) {
                const hp = Math.max(1, Math.floor(NODE_HP * hpBp / 10000));
                out.push({ hp, maxHp: hp, leader: hpBp > 10000 });
            }
        }
        return out;
    }

    function layout(model, formation) {
        const list = members(formation).map((m, id) => ({ id, ...m, alive: true }));
        if (model === 'lanes') {
            GRID[formation].forEach(([lane, rank], i) => Object.assign(list[i], { lane, rank, x: RANKS[rank], y: LANES[lane] }));
        } else if (model === 'arena') {
            ARENA[formation].forEach(([dx, dy], i) => Object.assign(list[i], { x: ARENA_ANCHOR.x + dx, y: ARENA_ANCHOR.y + dy }));
        } else {
            const clumps = CLUMPS[formation].map(c => c.slice());
            const state = { monsters: list, clumps };
            placeClumps(state);
            return state;
        }
        return { monsters: list };
    }

    // Puts each living clump on its spot; clumps beyond the last spot wait off the field's edge.
    function placeClumps(state) {
        state.clumps = state.clumps.map(c => c.filter(id => state.monsters[id].alive)).filter(c => c.length);
        state.clumps.forEach((clump, spot) => {
            const offsets = CLUMP_OFFSETS[Math.min(4, clump.length)];
            clump.forEach((id, i) => {
                const m = state.monsters[id];
                const [dx, dy] = offsets[i] || [0, 0];
                m.spot = spot;
                m.x = (CLUMP_SPOTS[spot] ?? CLUMP_SPOTS[3] + 66 * (spot - 3)) + dx;
                m.y = 262 + dy;
            });
        });
    }

    const living = state => state.monsters.filter(m => m.alive);
    const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
    const byFront = (a, b) => (a.x - b.x) || (Math.abs(a.y - MAGE.y) - Math.abs(b.y - MAGE.y)) || (a.id - b.id);

    // ---------- Candidates: each model lists the casts it could aim, with the monsters each would hit ----------
    // A candidate is { hits: [{ id, weight }], shape } where shape is what the page draws.

    function candidates(model, state, form) {
        const alive = living(state).sort(byFront);
        if (!alive.length || form === 'shield') {
            return [];
        }
        const spec = FORMS[form];
        const front = alive[0];
        const list = [];
        if (form === 'bolt') {
            return [{ hits: [{ id: front.id, weight: 1 }], shape: { kind: 'bolt', to: front } }];
        }
        if (model === 'lanes') {
            const at = (lane, rank) => alive.find(m => m.lane === lane && m.rank === rank);
            const cells = (pairs) => pairs.map(([l, r]) => at(l, r)).filter(Boolean);
            if (form === 'pierce') {
                for (const lane of [1, 0, 2]) {
                    const hit = alive.filter(m => m.lane === lane);
                    if (hit.length) list.push({ hits: hit.map(m => ({ id: m.id, weight: 1 })), shape: { kind: 'cells', form, cells: [0, 1, 2, 3].map(r => [lane, r]) } });
                }
            } else if (form === 'cone') {
                for (const lane of [1, 0, 2]) {
                    const pairs = [[lane, 0]];
                    for (let r = 1; r < 3; r++) for (let l = lane - 1; l <= lane + 1; l++) if (l >= 0 && l < 3) pairs.push([l, r]);
                    const hit = cells(pairs);
                    if (hit.length) list.push({ hits: hit.map(m => ({ id: m.id, weight: 1 })), shape: { kind: 'cells', form, cells: pairs } });
                }
            } else if (form === 'burst' || form === 'spread' || form === 'field') {
                for (const c of alive) {
                    let pairs = [];
                    if (form === 'burst') for (let l = c.lane - 1; l <= c.lane + 1; l++) for (let r = c.rank - 1; r <= c.rank + 1; r++) pairs.push([l, r]);
                    if (form === 'spread') pairs = [[c.lane, c.rank], [c.lane - 1, c.rank], [c.lane + 1, c.rank], [c.lane, c.rank - 1], [c.lane, c.rank + 1]];
                    if (form === 'field') {
                        const l0 = Math.min(c.lane, 1), r0 = Math.min(c.rank, 2);
                        pairs = [[l0, r0], [l0 + 1, r0], [l0, r0 + 1], [l0 + 1, r0 + 1]];
                    }
                    pairs = pairs.filter(([l, r]) => l >= 0 && l < 3 && r >= 0 && r < 4);
                    list.push({ hits: cells(pairs).map(m => ({ id: m.id, weight: 1 })), shape: { kind: 'cells', form, cells: pairs, center: c } });
                }
            } else if (form === 'chain') {
                const struck = [front];
                while (struck.length <= spec.jumps) {
                    const last = struck[struck.length - 1];
                    const next = alive.filter(m => !struck.includes(m) && Math.max(Math.abs(m.lane - last.lane), Math.abs(m.rank - last.rank)) === 1).sort(byFront)[0];
                    if (!next) break;
                    struck.push(next);
                }
                list.push(chainCandidate(struck, spec));
            }
            return list;
        }
        if (model === 'arena') {
            if (form === 'cone') {
                const range = spec.rangeBp * BP, half = spec.angle / 2 * Math.PI / 180;
                for (const aim of alive) {
                    const dir = Math.atan2(aim.y - MAGE.staffY, aim.x - MAGE.staffX);
                    const hit = alive.filter(m => {
                        const d = Math.hypot(m.x - MAGE.staffX, m.y - MAGE.staffY);
                        let a = Math.atan2(m.y - MAGE.staffY, m.x - MAGE.staffX) - dir;
                        a = Math.atan2(Math.sin(a), Math.cos(a));
                        return d <= range && Math.abs(a) <= half + 1e-9;
                    });
                    if (hit.length) list.push({ hits: hit.map(m => ({ id: m.id, weight: 1 })), shape: { kind: 'cone', dir, range, half } });
                }
            } else if (form === 'pierce') {
                const reach = MONSTER_HIT_RADIUS_BP * BP + spec.widthBp * BP / 2;
                for (const aim of alive) {
                    const dir = Math.atan2(aim.y - MAGE.staffY, aim.x - MAGE.staffX);
                    const ux = Math.cos(dir), uy = Math.sin(dir);
                    const hit = alive.filter(m => {
                        const px = m.x - MAGE.staffX, py = m.y - MAGE.staffY;
                        const along = px * ux + py * uy;
                        return along > 0 && Math.abs(px * uy - py * ux) <= reach;
                    });
                    list.push({ hits: hit.map(m => ({ id: m.id, weight: 1 })), shape: { kind: 'beam', dir, width: spec.widthBp * BP, reach } });
                }
            } else if (form === 'burst' || form === 'spread' || form === 'field') {
                const radius = spec.radiusBp * BP;
                for (const c of alive) {
                    const hit = alive.filter(m => dist2(m, c) <= radius * radius);
                    list.push({ hits: hit.map(m => ({ id: m.id, weight: 1 })), shape: { kind: 'circle', form, x: c.x, y: c.y, radius } });
                }
            } else if (form === 'chain') {
                const jump = spec.jumpRangeBp * BP;
                const struck = [front];
                while (struck.length <= spec.jumps) {
                    const last = struck[struck.length - 1];
                    const next = alive.filter(m => !struck.includes(m) && dist2(m, last) <= jump * jump).sort((a, b) => dist2(a, last) - dist2(b, last) || a.id - b.id)[0];
                    if (!next) break;
                    struck.push(next);
                }
                list.push(chainCandidate(struck, spec));
            }
            return list;
        }
        // C · Clumps.
        const clumps = state.clumps.map(c => c.map(id => state.monsters[id]).filter(m => m.alive)).filter(c => c.length);
        const first = clumps[0];
        if (form === 'cone') {
            const hit = first.concat(clumps[1] ? [clumps[1][0]] : []);
            list.push({ hits: hit.map(m => ({ id: m.id, weight: 1 })), shape: { kind: 'clumps', form, spots: [0], extra: clumps[1] ? [clumps[1][0].id] : [] } });
        } else if (form === 'burst' || form === 'spread') {
            clumps.forEach((clump, spot) => list.push({ hits: clump.map(m => ({ id: m.id, weight: 1 })), shape: { kind: 'clumps', form, spots: [spot] } }));
        } else if (form === 'field') {
            list.push({ hits: first.map(m => ({ id: m.id, weight: 1 })), shape: { kind: 'clumps', form, spots: [0], ids: first.map(m => m.id) } });
        } else if (form === 'pierce') {
            list.push({ hits: clumps.slice(0, 4).map(c => ({ id: c[0].id, weight: 1 })), shape: { kind: 'pierceLine', ids: clumps.slice(0, 4).map(c => c[0].id) } });
        } else if (form === 'chain') {
            const order = clumps.flat().slice(0, spec.jumps + 1);
            list.push(chainCandidate(order, spec));
        }
        return list;
    }

    function chainCandidate(struck, spec) {
        let weight = 1;
        return {
            hits: struck.map((m, i) => {
                if (i > 0) weight = weight * spec.falloffBp / 10000;
                return { id: m.id, weight };
            }),
            shape: { kind: 'chain', ids: struck.map(m => m.id) }
        };
    }

    // Damage per hit: full per target (as Spell Clearing) or the cast's damage split over its targets.
    function damages(candidate, hit, split) {
        const total = candidate.hits.reduce((s, h) => s + h.weight, 0);
        return candidate.hits.map(h => ({ id: h.id, damage: Math.max(1, Math.floor(hit * h.weight / (split ? total : 1))) }));
    }

    // The aim: the candidate with the most damage that lands (capped by each monster's HP), the earliest on a tie.
    function choose(model, state, form, split) {
        const hit = hitOf(form);
        let best = null, bestScore = -1;
        for (const c of candidates(model, state, form)) {
            const dmg = damages(c, hit, split);
            const score = dmg.reduce((s, d) => s + Math.min(d.damage, state.monsters[d.id].hp), 0);
            if (score > bestScore) {
                best = { ...c, damage: dmg };
                bestScore = score;
            }
        }
        return best;
    }

    // Applies a list of { id, damage } and returns the ids that died, in order.
    function strike(state, list) {
        const killed = [];
        for (const d of list) {
            const m = state.monsters[d.id];
            if (!m.alive) continue;
            m.hp = Math.max(0, m.hp - d.damage);
            if (m.hp === 0) {
                m.alive = false;
                killed.push(m.id);
            }
        }
        return killed;
    }

    // A spread's explosions around each kill, to its depth (ADR 0019 section 4). Returns the steps for drawing.
    function spreadSteps(model, state, killed, hit, split) {
        const spec = FORMS.spread;
        const steps = [];
        let damage = hit, radius = spec.radiusBp * BP, from = killed;
        for (let depth = 0; depth < spec.depth && from.length; depth++) {
            damage = Math.floor(damage * spec.spreadBp / 10000);
            radius = radius * spec.spreadBp / 10000;
            const next = [];
            const step = [];
            for (const id of from) {
                const c = state.monsters[id];
                let near;
                if (model === 'lanes') near = living(state).filter(m => Math.abs(m.lane - c.lane) + Math.abs(m.rank - c.rank) === 1);
                else if (model === 'arena') near = living(state).filter(m => dist2(m, c) <= radius * radius);
                else near = living(state).filter(m => m.spot === c.spot);
                const each = split && near.length ? Math.max(1, Math.floor(damage / near.length)) : damage;
                const list = near.map(m => ({ id: m.id, damage: each }));
                step.push({ at: { x: c.x, y: c.y }, radius, damage: list });
                next.push(...strike(state, list));
            }
            steps.push(step);
            from = next;
        }
        return steps;
    }

    // ---------- Wave time: casts needed to clear one wave times the cooldown, the number the settlement would cache per build, HP and
    // formation. A wave that a field's later strikes finish costs the casts made until then. ----------

    function clearMs(model, formation, form, split) {
        if (form === 'shield') return Infinity;
        const state = layout(model, formation);
        const spec = FORMS[form];
        const hit = hitOf(form);
        const fields = [];
        for (let cast = 0; cast < 2000; cast++) {
            const t = cast * spec.cooldownMs;
            // Field strikes due before this cast.
            for (const f of fields) {
                while (f.next < f.end && f.next < t) {
                    if (model === 'clumps') placeClumps(state);
                    const covered = fieldCovers(model, state, f);
                    strike(state, covered.map(id => ({ id, damage: f.each(covered.length) })));
                    if (!living(state).length) return cast * spec.cooldownMs;
                    f.next += spec.tickMs;
                }
            }
            if (model === 'clumps') placeClumps(state);
            const c = choose(model, state, form, split);
            if (!c) return cast * spec.cooldownMs;
            const killed = strike(state, c.damage);
            if (form === 'spread') spreadSteps(model, state, killed, hit, split);
            if (form === 'field') fields.push(fieldArea(model, state, c, t, hit, split));
            if (!living(state).length) return (cast + 1) * spec.cooldownMs;
        }
        return Infinity;
    }

    function fieldArea(model, state, c, t, hit, split) {
        const spec = FORMS.field;
        return {
            shape: c.shape, next: t + spec.tickMs, end: t + spec.durationMs,
            each: n => Math.max(1, Math.floor(hit / (split ? Math.max(1, n) : 1)))
        };
    }

    function fieldCovers(model, state, f) {
        const alive = living(state);
        if (model === 'lanes') return alive.filter(m => f.shape.cells.some(([l, r]) => m.lane === l && m.rank === r)).map(m => m.id);
        if (model === 'arena') return alive.filter(m => (m.x - f.shape.x) ** 2 + (m.y - f.shape.y) ** 2 <= f.shape.radius ** 2).map(m => m.id);
        return alive.filter(m => f.shape.ids.includes(m.id)).map(m => m.id); // The field stays on the clump it was cast on.
    }

    // Today's rule (#2772, IdleWave.Play): the slot's rate goes to its first `targets` living monsters, weakest first, each in full.
    function todayClearMs(formation, form) {
        if (form === 'shield') return Infinity;
        const rate = hitOf(form) / FORMS[form].cooldownMs;
        const k = TODAY_TARGETS[form] || 1;
        const hps = members(formation).map(m => m.hp).sort((a, b) => a - b);
        let t = 0;
        while (hps.length) {
            const n = Math.min(k, hps.length);
            const low = hps[0];
            t += low / rate;
            for (let i = 0; i < n; i++) hps[i] -= low;
            while (hps.length && hps[0] <= 1e-9) hps.shift();
        }
        return t;
    }

    const api = {
        BP, FORMS, FORM_ORDER, TODAY_TARGETS, NODE_HP, SPELL_POWER_BP, ELEMENTS, FORMATIONS, FORMATION_ORDER, MAGE,
        LANES, RANKS, CLUMP_SPOTS, MONSTER_HIT_RADIUS_BP,
        hitOf, layout, placeClumps, living, candidates, choose, strike, spreadSteps, fieldArea, fieldCovers, clearMs, todayClearMs
    };
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.AoeModel = api;
})(typeof window === 'undefined' ? globalThis : window);
