// REVIEW PROTOTYPE aoe-forms v2 (#2898): model B, arena, the PO's choice of 2026-12-07. A wave stands on its formation's fixed points
// and a form hits the monsters its real shape covers, with the catalog's measures (content-catalog.json, level 0).
// Pure functions without the DOM, so the page and node can both run them. The prototype uses floating point; the real rules use
// WaveGeometry's integers.
(function (root) {
    'use strict';

    // v2 draws the idle field at the scale where a monster's hit circle (480 bp) is the size of its sprite, as in Spell Clearing,
    // so monsters stand at Home's scale next to the mage: 1 bp = 0.058 px, and the 390 px phone shows about 6 700 bp.
    const BP = 0.058;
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

    // The six formations of ADR 0030 (PO decision 4), with the Fire tier 1 monster that wears them. Column and Scatter are new.
    const FORMATIONS = {
        pair: { name: 'Pair', mob: 'cinder-slime', members: [[10000, 2]] },
        pack: { name: 'Pack', mob: 'ashfang-imp', members: [[10000, 5]] },
        leader: { name: 'Leader', mob: 'emberwing-bat', members: [[30000, 1], [4000, 5]] },
        swarm: { name: 'Swarm', mob: 'obsidian-beetle', members: [[6000, 8]] },
        column: { name: 'Column', mob: 'ashfang-imp', members: [[6000, 6]], proposed: true },
        scatter: { name: 'Scatter', mob: 'emberwing-bat', members: [[8000, 5]], proposed: true }
    };
    const FORMATION_ORDER = ['pair', 'pack', 'leader', 'swarm', 'column', 'scatter'];

    const MAGE = { x: 70, y: 262, staffX: 98, staffY: 240 };

    // Points in px from the anchor, one per member in member order. Neighbours stand 44–64 px apart, so a 900 bp (52 px) Burst on a
    // Swarm or Pack monster reaches its neighbours, while Scatter keeps every monster beyond a Burst's and a Chain jump's reach of most others.
    const ANCHOR = { x: 270, y: 262 };
    const POINTS = {
        pair: [[0, -32], [0, 32]],
        pack: [[0, 0], [-48, 0], [48, 0], [0, -50], [0, 50]],
        leader: [[74, 0], [35, -81], [-2, -48], [-16, 0], [-2, 48], [35, 81]],
        swarm: [[-44, -23], [-44, 23], [0, -46], [0, 0], [0, 46], [44, -23], [44, 23], [88, 0]],
        column: [[-130, 0], [-86, 0], [-42, 0], [2, 0], [46, 0], [90, 0]],
        scatter: [[-98, -80], [-30, 28], [62, -86], [-82, 84], [86, 62]]
    };

    function hitOf(form) {
        return Math.floor(FORMS[form].damage * (10000 + SPELL_POWER_BP) / 10000);
    }

    function layout(formation) {
        const monsters = [];
        for (const [hpBp, count] of FORMATIONS[formation].members) {
            for (let i = 0; i < count; i++) {
                const hp = Math.max(1, Math.floor(NODE_HP * hpBp / 10000));
                monsters.push({ hp, maxHp: hp, leader: hpBp > 10000 });
            }
        }
        monsters.forEach((m, id) => Object.assign(m, { id, alive: true, x: ANCHOR.x + POINTS[formation][id][0], y: ANCHOR.y + POINTS[formation][id][1] }));
        return { monsters };
    }

    const living = state => state.monsters.filter(m => m.alive);
    const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
    const byFront = (a, b) => (a.x - b.x) || (Math.abs(a.y - MAGE.y) - Math.abs(b.y - MAGE.y)) || (a.id - b.id);

    // The casts a form could aim, each { hits: [{ id, weight }], shape } where shape is what the page draws.
    function candidates(state, form) {
        const alive = living(state).sort(byFront);
        if (!alive.length || form === 'shield') return [];
        const spec = FORMS[form];
        const front = alive[0];
        const staff = { x: MAGE.staffX, y: MAGE.staffY };
        const list = [];
        if (form === 'bolt') return [{ hits: [{ id: front.id, weight: 1 }], shape: { kind: 'bolt', to: front } }];
        if (form === 'cone') {
            const range = spec.rangeBp * BP, half = spec.angle / 2 * Math.PI / 180;
            for (const aim of alive) {
                const dir = Math.atan2(aim.y - staff.y, aim.x - staff.x);
                const hit = alive.filter(m => {
                    let a = Math.atan2(m.y - staff.y, m.x - staff.x) - dir;
                    a = Math.atan2(Math.sin(a), Math.cos(a));
                    return Math.hypot(m.x - staff.x, m.y - staff.y) <= range && Math.abs(a) <= half + 1e-9;
                });
                if (hit.length) list.push({ hits: hit.map(m => ({ id: m.id, weight: 1 })), shape: { kind: 'cone', dir, range, half } });
            }
        } else if (form === 'pierce') {
            const reach = (MONSTER_HIT_RADIUS_BP + spec.widthBp / 2) * BP;
            for (const aim of alive) {
                const dir = Math.atan2(aim.y - staff.y, aim.x - staff.x);
                const ux = Math.cos(dir), uy = Math.sin(dir);
                const hit = alive.filter(m => {
                    const px = m.x - staff.x, py = m.y - staff.y;
                    return px * ux + py * uy > 0 && Math.abs(px * uy - py * ux) <= reach;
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
            let weight = 1;
            list.push({
                hits: struck.map((m, i) => ({ id: m.id, weight: i ? (weight = weight * spec.falloffBp / 10000) : 1 })),
                shape: { kind: 'chain', ids: struck.map(m => m.id) }
            });
        }
        return list;
    }

    // Damage per hit: full per target (PO decision 2), or the cast's damage split over its targets for comparison.
    function damages(candidate, hit, split) {
        const total = candidate.hits.reduce((s, h) => s + h.weight, 0);
        return candidate.hits.map(h => ({ id: h.id, damage: Math.max(1, Math.floor(hit * h.weight / (split ? total : 1))) }));
    }

    // The aim rule of ADR 0030: the candidate with the most damage that lands (each hit capped by the monster's HP), the earliest on a tie.
    function choose(state, form, split) {
        const hit = hitOf(form);
        let best = null, bestScore = -1;
        for (const c of candidates(state, form)) {
            const dmg = damages(c, hit, split);
            const score = dmg.reduce((s, d) => s + Math.min(d.damage, state.monsters[d.id].hp), 0);
            if (score > bestScore) {
                best = { ...c, damage: dmg };
                bestScore = score;
            }
        }
        return best;
    }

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
    function spreadSteps(state, killed, hit, split) {
        const spec = FORMS.spread;
        const steps = [];
        let damage = hit, radius = spec.radiusBp * BP, from = killed;
        for (let depth = 0; depth < spec.depth && from.length; depth++) {
            damage = Math.floor(damage * spec.spreadBp / 10000);
            radius = radius * spec.spreadBp / 10000;
            const next = [], step = [];
            for (const id of from) {
                const c = state.monsters[id];
                const near = living(state).filter(m => dist2(m, c) <= radius * radius);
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

    function fieldArea(c, hit, split) {
        return { shape: c.shape, each: n => Math.max(1, Math.floor(hit / (split ? Math.max(1, n) : 1))) };
    }

    function fieldCovers(state, f) {
        return living(state).filter(m => (m.x - f.shape.x) ** 2 + (m.y - f.shape.y) ** 2 <= f.shape.radius ** 2).map(m => m.id);
    }

    // Wave time: casts needed to clear one wave times the cooldown, with one slot; a wave that a field's later strikes finish costs the
    // casts made until then. It is the number the settlement caches per build, HP and formation.
    function clearMs(formation, form, split) {
        if (form === 'shield') return Infinity;
        const state = layout(formation);
        const spec = FORMS[form];
        const hit = hitOf(form);
        const fields = [];
        for (let cast = 0; cast < 2000; cast++) {
            const t = cast * spec.cooldownMs;
            for (const f of fields) {
                while (f.next < f.end && f.next < t) {
                    const covered = fieldCovers(state, f);
                    strike(state, covered.map(id => ({ id, damage: f.each(covered.length) })));
                    if (!living(state).length) return cast * spec.cooldownMs;
                    f.next += spec.tickMs;
                }
            }
            const c = choose(state, form, split);
            if (!c) return cast * spec.cooldownMs;
            const killed = strike(state, c.damage);
            if (form === 'spread') spreadSteps(state, killed, hit, split);
            if (form === 'field') fields.push({ ...fieldArea(c, hit, split), next: t + spec.tickMs, end: t + spec.durationMs });
            if (!living(state).length) return (cast + 1) * spec.cooldownMs;
        }
        return Infinity;
    }

    // Today's rule (#2772, IdleWave.Play): the slot's rate goes to its first `targets` living monsters, weakest first, each in full.
    function todayClearMs(formation, form) {
        if (form === 'shield') return Infinity;
        const rate = hitOf(form) / FORMS[form].cooldownMs;
        const k = TODAY_TARGETS[form] || 1;
        const hps = layout(formation).monsters.map(m => m.hp).sort((a, b) => a - b);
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
        BP, FORMS, FORM_ORDER, TODAY_TARGETS, NODE_HP, SPELL_POWER_BP, ELEMENTS, FORMATIONS, FORMATION_ORDER, MAGE, MONSTER_HIT_RADIUS_BP,
        hitOf, layout, living, candidates, choose, strike, spreadSteps, fieldArea, fieldCovers, clearMs, todayClearMs
    };
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.AoeModel = api;
})(typeof window === 'undefined' ? globalThis : window);
