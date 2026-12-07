// REVIEW PROTOTYPE aoe-forms v2 (#2898): model B (arena), the Home idle fight drawn from AoeModel at Home's scale, with a form,
// formation and element picker. HP bars and damage numbers never cover a monster, a bar or another number.
(function () {
    'use strict';
    const M = window.AoeModel;
    const W = 390, H = 566; // The stage shows bg-idle-fire down to its lower edge.
    const BEAT_MS = 1500; // One cast per beat in the view, whatever the form's cooldown; the readout gives the real times.
    const FIELD_TICK_VIEW_MS = 250;
    const BG_OFFSET_Y = -19; // Puts the plaza of bg-idle-fire under the fight's middle line (y 262).
    // Each mob's visible body inside its 128 px frame (union of the four frames), so bars and numbers keep clear of the art itself.
    const BODY = {
        'ashfang-imp': [13, 10, 123, 119],
        'cinder-slime': [15, 15, 111, 116],
        'emberwing-bat': [4, 30, 123, 92],
        'obsidian-beetle': [6, 19, 127, 112]
    };
    // Frame sizes in px at Home's scale: the mage is 84 px tall, as on Home at 390 px width, and the wave's monsters are drawn as
    // Home draws its crowd. Swarm's beetles are smaller, the leader larger.
    const SIZES = { pair: 60, pack: 50, leader: 50, swarm: 48, column: 52, scatter: 58 };
    const LEADER_SIZE = 76;
    const MAGE_H = 84;
    const BAR_H = 4, BAR_GAP = 2;
    const NOTES = [
        ['Regel', 'Monstren står på formationens fasta punkter och formerna är riktiga figurer med katalogens mått, samma geometri som Spell Clearing (WaveShapes): kon med vinkel och räckvidd, cirkel, stråle med bredd, kedja med hopplängd. Siktet är kandidaten som gör mest skada som landar.'],
        ['Skala', 'En monsters träffradie (480 bp) är lika stor som dess sprite, 1 bp = 0,058 px, så vågen står i Home-skala bredvid magikern. Formationernas avstånd (44–64 px mellan grannar) avgör vad Burst, Chain och Cone når.'],
        ['Nytt i v2', 'Bara modell B. Monster och magiker i spelets skala. HP-staplar ritas över alla sprites i gapet ovanför varje kropp, och skadetal läggs där de inte täcker något monster, någon stapel eller något annat tal.'],
        ['Svaghet', 'Formationerna blir en stor balansspak: några pixlars avstånd avgör om Burst träffar 1 eller 6. Kräver att formationerna designas och testas som innehåll.']
    ];
    const params = new URLSearchParams(location.search);
    const pick = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);
    const state = {
        form: pick(params.get('form'), M.FORM_ORDER, 'burst'),
        formation: pick(params.get('formation'), M.FORMATION_ORDER, 'swarm'),
        element: pick(params.get('element'), Object.keys(M.ELEMENTS), 'fire'),
        split: params.get('split') === '1',
        playing: params.get('play') !== '0',
        sheet: params.get('sheet') === '1',
        reduced: matchMedia('(prefers-reduced-motion: reduce)').matches
    };

    // ---------- Images ----------
    const images = {};
    const load = name => {
        if (!images[name]) {
            const img = new Image();
            img.src = `assets/${name}.png`;
            img.onload = () => { tintCache.clear(); };
            images[name] = img;
        }
        return images[name];
    };
    ['bg-idle-fire', 'mage-meditating', 'fx-explosion-ring', 'fx-impact', 'fx-shield-ring'].forEach(load);
    ['cinder-slime', 'ashfang-imp', 'emberwing-bat', 'obsidian-beetle'].forEach(m => load('mob-' + m));
    M.FORM_ORDER.forEach(f => load('effect-' + f));
    const tintCache = new Map();
    function tinted(name, color) {
        const key = name + color;
        const img = load(name);
        if (!img.complete || !img.naturalWidth) return null;
        if (!tintCache.has(key)) {
            const c = document.createElement('canvas');
            c.width = img.naturalWidth;
            c.height = img.naturalHeight;
            const x = c.getContext('2d');
            x.drawImage(img, 0, 0);
            x.globalCompositeOperation = 'multiply';
            x.fillStyle = color;
            x.fillRect(0, 0, c.width, c.height);
            x.globalCompositeOperation = 'destination-in';
            x.drawImage(img, 0, 0);
            x.globalCompositeOperation = 'screen';
            x.globalAlpha = .45;
            x.drawImage(img, 0, 0);
            tintCache.set(key, c);
        }
        return tintCache.get(key);
    }

    // ---------- DOM ----------
    const phone = document.getElementById('phone');
    phone.innerHTML = `
        <header class="place"><img src="assets/shard-fire.png" alt=""><b>Fire · Tier 1 · Node 14/25</b><span id="place-formation"></span></header>
        <div class="stage"><canvas id="field" width="${W * 2}" height="${H * 2}" aria-label="Idle fight"></canvas></div>
        <section class="readout" aria-live="polite"><div class="cast" id="cast"></div><div class="wave" id="wave"></div></section>
        <section class="panel">
            <div class="forms" role="group" aria-label="Form">${M.FORM_ORDER.map(f => `<button class="form" data-form="${f}" aria-label="${M.FORMS[f].name}" aria-pressed="false"><img src="assets/form-${f}.png" alt=""></button>`).join('')}</div>
            <div class="formations" role="group" aria-label="Formation">${M.FORMATION_ORDER.map(f => `<button class="chip${M.FORMATIONS[f].proposed ? ' proposed' : ''}" data-formation="${f}" aria-pressed="false">${M.FORMATIONS[f].name}</button>`).join('')}</div>
            <div class="controls">
                ${Object.keys(M.ELEMENTS).map(e => `<button class="element" data-element="${e}" aria-label="${M.ELEMENTS[e].name}" aria-pressed="false"><img src="assets/shard-${e}.png" alt=""></button>`).join('')}
                <button class="toggle" id="split" aria-pressed="false" aria-label="Split damage">Split</button>
                <button class="toggle" id="compare">Wave times</button>
                <button class="toggle icon" id="play" aria-label="Pause"></button>
            </div>
            <p class="legend"><b>*</b> proposed formation · one cast per beat; wave time uses the real cooldown.</p>
        </section>
        <div class="scrim" id="scrim" hidden></div>
        <section class="sheet" id="sheet" hidden aria-label="Wave times">
            <h2 id="sheet-title"></h2>
            <p>Seconds to clear one wave with one slot. Green: faster than Bolt. Grey: today's rule (#2772).</p>
            <button class="sheet-close" id="sheet-close">Close</button>
            <div id="sheet-table"></div>
        </section>`;
    const canvas = document.getElementById('field');
    const ctx = canvas.getContext('2d');
    ctx.scale(2, 2);

    document.addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.form) { state.form = b.dataset.form; resetWave(); }
        else if (b.dataset.formation) { state.formation = b.dataset.formation; resetWave(); }
        else if (b.dataset.element) { state.element = b.dataset.element; }
        else if (b.id === 'split') { state.split = !state.split; resetWave(); }
        else if (b.id === 'play') { state.playing = !state.playing; nextCastAt = performance.now() + 300; }
        else if (b.id === 'compare') { state.sheet = true; }
        else if (b.id === 'sheet-close') { state.sheet = false; }
        else return;
        syncUi();
    });
    document.getElementById('scrim').addEventListener('click', () => { state.sheet = false; syncUi(); });

    const fmt = ms => (Number.isFinite(ms) ? (ms / 1000).toFixed(1) : '–');
    const waveCache = new Map();
    const waveMs = (formation, form, split) => {
        const key = [formation, form, split].join('/');
        if (!waveCache.has(key)) waveCache.set(key, M.clearMs(formation, form, split));
        return waveCache.get(key);
    };

    function table(split, compact) {
        const forms = M.FORM_ORDER.filter(f => f !== 'shield');
        let html = `<table class="wave-table"><tr><th>${compact ? '' : 'Form'}</th>${M.FORMATION_ORDER.map(f => `<th>${M.FORMATIONS[f].name}${M.FORMATIONS[f].proposed ? '*' : ''}</th>`).join('')}</tr>`;
        for (const form of forms) {
            html += `<tr class="${form === state.form ? 'current' : ''}"><td>${M.FORMS[form].name}</td>`;
            for (const formation of M.FORMATION_ORDER) {
                const t = waveMs(formation, form, split), bolt = waveMs(formation, 'bolt', split);
                const ratio = bolt / t;
                const cls = form === 'bolt' ? '' : ratio >= 2.5 ? 'faster' : ratio > 1.05 ? 'fast' : ratio < .95 ? 'slow' : '';
                html += `<td class="${cls}">${fmt(t)}<span class="today">${fmt(M.todayClearMs(formation, form))}</span></td>`;
            }
            html += '</tr>';
        }
        return html + '</table>';
    }

    function syncUi() {
        const params = new URLSearchParams({ form: state.form, formation: state.formation, element: state.element });
        if (state.split) params.set('split', '1');
        history.replaceState(null, '', '?' + params);
        document.querySelectorAll('[data-form]').forEach(b => b.setAttribute('aria-pressed', b.dataset.form === state.form));
        document.querySelectorAll('[data-formation]').forEach(b => b.setAttribute('aria-pressed', b.dataset.formation === state.formation));
        document.querySelectorAll('[data-element]').forEach(b => b.setAttribute('aria-pressed', b.dataset.element === state.element));
        document.getElementById('split').setAttribute('aria-pressed', state.split);
        const play = document.getElementById('play');
        play.textContent = state.playing ? '❚❚' : '▶';
        play.setAttribute('aria-label', state.playing ? 'Pause' : 'Play');
        const f = M.FORMATIONS[state.formation];
        document.getElementById('place-formation').textContent = `${mobName(f.mob)} · ${f.name}`;
        const t = waveMs(state.formation, state.form, state.split);
        const bolt = waveMs(state.formation, 'bolt', state.split);
        const today = M.todayClearMs(state.formation, state.form);
        const cls = state.form === 'bolt' ? '' : t < bolt ? 'good' : t > bolt ? 'bad' : '';
        document.getElementById('wave').innerHTML = state.form === 'shield'
            ? '<span>Shield protects the mage and deals no idle damage.</span>'
            : `<span>Wave <b class="${cls}">${fmt(t)} s</b></span><span>Bolt ${fmt(bolt)} s</span><span>Today's rule ${fmt(today)} s</span>`;
        document.getElementById('sheet').hidden = !state.sheet;
        document.getElementById('scrim').hidden = !state.sheet;
        document.getElementById('sheet-title').textContent = `Wave times${state.split ? ' · split damage' : ''}`;
        document.getElementById('sheet-table').innerHTML = table(state.split, true);
        document.getElementById('studio-table').innerHTML = table(state.split, false);
        document.getElementById('notes').innerHTML = `<dl>${NOTES.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
        if (!lastCast) setCastText(null);
    }
    const mobName = id => id.split('-').map(w => w[0].toUpperCase() + w.slice(1)).join(' ');

    // ---------- The fight ----------
    let wave, fx = [], numbers = [], pending = [], fields = [], nextCastAt = 0, waveDoneAt = 0, lastCast = null;

    function resetWave() {
        wave = M.layout(state.formation);
        const now = performance.now();
        for (const m of wave.monsters) {
            m.vx = state.reduced ? m.x : m.x + 170;
            m.vy = m.y;
            m.flash = 0;
            m.fade = 1;
        }
        fx = []; numbers = []; pending = []; fields = []; lastCast = null; waveDoneAt = 0;
        nextCastAt = now + (state.reduced ? 300 : 900);
        setCastText(null);
    }

    function setCastText(info) {
        const el = document.getElementById('cast');
        const spell = `${M.ELEMENTS[state.element].name} ${M.FORMS[state.form].name}`;
        if (!info) {
            el.innerHTML = `<b>${spell}</b><span class="muted">· ${M.FORMS[state.form].damage ? M.hitOf(state.form) + ' per hit · ' + (M.FORMS[state.form].cooldownMs / 1000) + ' s cooldown' : 'shield'}</span>`;
            return;
        }
        el.innerHTML = `<b>${spell}</b><span>· ${info.hits} hit${info.hits === 1 ? '' : 's'} · ${info.damage} damage</span>${info.kills ? `<span class="muted">· ${info.kills} down</span>` : ''}`;
    }

    const color = () => M.ELEMENTS[state.element].color;
    const glow = () => M.ELEMENTS[state.element].glow;

    function cast(now) {
        const staff = { x: M.MAGE.staffX, y: M.MAGE.staffY };
        if (state.form === 'shield') {
            fx.push({ kind: 'shield', t0: now, dur: 900 });
            lastCast = { hits: 0, damage: 0, kills: 0 };
            setCastText(null);
            return;
        }
        const c = M.choose(wave, state.form, state.split);
        if (!c) return;
        const info = { hits: c.damage.length, damage: c.damage.reduce((s, d) => s + Math.min(d.damage, wave.monsters[d.id].hp), 0), kills: 0 };
        lastCast = info;
        const travel = state.reduced ? 0 : 240;
        const shape = c.shape;
        if (shape.kind === 'bolt') {
            fx.push({ kind: 'projectile', t0: now, dur: travel, from: staff, to: { x: shape.to.x, y: shape.to.y }, art: 'effect-bolt' });
        } else if (shape.kind === 'chain') {
            fx.push({ kind: 'chain', t0: now, dur: 700, ids: shape.ids.slice() });
        } else {
            fx.push({ kind: 'shape', t0: now, dur: state.form === 'field' ? 1700 : 650, shape, form: state.form });
        }
        const at = now + (shape.kind === 'bolt' ? travel : state.reduced ? 0 : 120);
        pending.push({
            at, run: () => {
                const killed = M.strike(wave, c.damage);
                addNumbers(c.damage.map((d, i) => ({
                    m: wave.monsters[d.id], damage: d.damage,
                    t0: performance.now() + (shape.kind === 'chain' && !state.reduced ? i * 90 : 0), small: i > 0 && shape.kind === 'chain'
                })));
                c.damage.forEach(d => {
                    const m = wave.monsters[d.id];
                    m.flash = performance.now();
                    fx.push({ kind: 'impact', t0: performance.now(), dur: 260, x: m.vx, y: m.vy });
                });
                info.kills += killed.length;
                markDead(killed);
                if (state.form === 'spread') {
                    const steps = M.spreadSteps(wave, killed, M.hitOf('spread'), state.split);
                    steps.forEach((step, depth) => step.forEach(blast => {
                        const t = performance.now() + (state.reduced ? 0 : (depth + 1) * 220);
                        fx.push({ kind: 'blast', t0: t, dur: 420, x: blast.at.x, y: blast.at.y, radius: Math.max(16, blast.radius) });
                        addNumbers(blast.damage.map(d => ({ m: wave.monsters[d.id], damage: d.damage, t0: t, small: true })));
                        blast.damage.forEach(d => { wave.monsters[d.id].flash = t; });
                    }));
                    const dead = wave.monsters.filter(m => !m.alive && !m.deadAt).map(m => m.id);
                    info.kills += dead.length;
                    markDead(dead);
                }
                if (state.form === 'field') {
                    const area = M.fieldArea(c, M.hitOf('field'), state.split);
                    area.viewNext = performance.now() + FIELD_TICK_VIEW_MS;
                    area.viewEnd = performance.now() + FIELD_TICK_VIEW_MS * (M.FORMS.field.durationMs / M.FORMS.field.tickMs);
                    fields.push(area);
                }
                setCastText(info);
            }
        });
    }

    // ---------- Layout of bars and numbers ----------
    const size = m => (m.leader ? LEADER_SIZE : SIZES[state.formation]);
    const mob = () => M.FORMATIONS[state.formation].mob;
    const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

    // The visible body of a monster at its place in the formation (the rules' point, not the gliding view position).
    function body(m, at) {
        const s = size(m), [l, t, r, b] = BODY[mob()], k = s / 128;
        const x = (at ? at.x : m.x) - s / 2, y = (at ? at.y : m.y) - s / 2;
        return { x: x + l * k, y: y + t * k, w: (r - l) * k, h: (b - t) * k };
    }

    // The HP bar with its 1 px outline, in the gap just above the body.
    function bar(m, at) {
        const b = body(m, at), w = m.leader ? 40 : Math.min(30, Math.round(b.w * .7));
        return { x: Math.round((at ? at.x : m.x) - w / 2) - 1, y: Math.round(b.y - BAR_GAP - BAR_H) - 1, w: w + 2, h: BAR_H + 2 };
    }

    // A monster struck down this moment has no deadAt yet and still stands until its fade ends.
    const shown = m => !m.deadAt || performance.now() - m.deadAt < 420;

    // Places a number on the free spot nearest to the middle above its monster's bar: it may cover no monster body, no HP bar and no
    // other number that is shown at the same time, and it stays inside the stage. It does not drift, so its spot stays free.
    const NUMBER_LIFE_MS = 900;
    const OFFSETS = [];
    for (let dx = -72; dx <= 72; dx += 4) for (let dy = -84; dy <= 60; dy += 3) OFFSETS.push([dx, dy, Math.abs(dx) + Math.abs(dy) * (dy > 0 ? 1.6 : 1)]);
    OFFSETS.sort((a, b) => a[2] - b[2]);
    function numberBox(text, small) {
        ctx.save();
        ctx.font = numberFont(small);
        const w = Math.ceil(ctx.measureText(text).width) + 5;
        ctx.restore();
        return { w, h: small ? 13 : 16 };
    }
    const numberFont = small => `700 ${small ? 12 : 15}px "Liberation Sans",Arial,sans-serif`;
    function obstacles(t0, skip) {
        const list = [];
        for (const o of wave.monsters) {
            if (!shown(o)) continue;
            list.push(body(o));
            if (o.alive) list.push(bar(o));
        }
        // Numbers keep a gap to each other, so two of them never read as one longer number.
        for (const n of numbers) if (n !== skip && Math.abs(n.t0 - t0) < NUMBER_LIFE_MS) list.push({ x: n.box.x - 10, y: n.box.y - 2, w: n.box.w + 20, h: n.box.h + 4 });
        list.push(mageBox());
        return list;
    }
    // The free spot with the lowest cost for one number; a spot nearer to another monster than to its own reads as that monster's.
    function findBox(m, text, small, t0) {
        const { w, h } = numberBox(text, small);
        const cx = m.x, cy = bar(m).y - 1 - h / 2;
        const blocked = obstacles(t0), others = wave.monsters.filter(o => o !== m && o.alive);
        let best = null, bestCost = Infinity;
        for (const [dx, dy, score] of OFFSETS) {
            if (score >= bestCost) break;
            const box = { x: Math.round(cx + dx - w / 2), y: Math.round(cy + dy - h / 2), w, h };
            if (box.x < 2 || box.y < 2 || box.x + w > W - 2 || box.y + h > H - 2) continue;
            if (blocked.some(o => overlaps(o, box))) continue;
            const bx = box.x + w / 2, by = box.y + h / 2, own = Math.hypot(bx - m.x, by - m.y);
            const cost = score + (others.some(o => Math.hypot(bx - o.x, by - o.y) < own) ? 40 : 0);
            if (cost < bestCost) { best = box; bestCost = cost; }
        }
        return { box: best, cost: bestCost };
    }

    // Places one strike's numbers, the most crowded monster first, so it gets the spot next to it before a neighbour's number takes it.
    function addNumbers(list) {
        list.map(n => ({ ...n, text: String(n.damage) }))
            .map(n => ({ ...n, alone: findBox(n.m, n.text, n.small, n.t0).cost }))
            .sort((a, b) => b.alone - a.alone || a.t0 - b.t0)
            .forEach(n => {
                let { box } = findBox(n.m, n.text, n.small, n.t0);
                // A full field ends the same monster's oldest number early rather than covering anything.
                while (!box) {
                    const old = numbers.filter(o => o.id === n.m.id && Math.abs(o.t0 - n.t0) < NUMBER_LIFE_MS).sort((a, b) => a.t0 - b.t0)[0];
                    if (!old) break;
                    numbers.splice(numbers.indexOf(old), 1);
                    box = findBox(n.m, n.text, n.small, n.t0).box;
                }
                if (box) numbers.push({ id: n.m.id, box, text: n.text, t0: n.t0, small: n.small });
            });
    }

    function mageBox() {
        return { x: M.MAGE.x - MAGE_H * .4, y: M.MAGE.y - MAGE_H / 2 - 4, w: MAGE_H * .8, h: MAGE_H };
    }

    // Review hook: every pair of shown monster body, HP bar and live number that covers another, apart from bodies on bodies.
    window.aoeOverlaps = () => {
        const now = performance.now();
        const items = [];
        wave.monsters.filter(shown).forEach(m => {
            items.push({ what: 'body ' + m.id, r: body(m) });
            if (m.alive) items.push({ what: 'bar ' + m.id, r: bar(m) });
        });
        numbers.filter(n => n.t0 <= now && now - n.t0 < NUMBER_LIFE_MS).forEach(n => items.push({ what: 'number ' + n.id + ':' + n.text, r: n.box }));
        const found = [];
        for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
            if (items[i].what.startsWith('body') && items[j].what.startsWith('body')) continue;
            if (overlaps(items[i].r, items[j].r)) found.push(items[i].what + ' × ' + items[j].what);
        }
        return found;
    };

    function markDead(ids) {
        const now = performance.now();
        ids.forEach(id => { wave.monsters[id].deadAt = now; });
    }

    function tickFields(now) {
        for (const f of fields) {
            while (f.viewNext <= now && f.viewNext < f.viewEnd) {
                const covered = M.fieldCovers(wave, f);
                const each = f.each(covered.length);
                const list = covered.map(id => ({ id, damage: each }));
                const killed = M.strike(wave, list);
                list.forEach(d => { wave.monsters[d.id].flash = now; });
                addNumbers(list.map(d => ({ m: wave.monsters[d.id], damage: d.damage, t0: now, small: true })));
                if (lastCast) { lastCast.kills += killed.length; setCastText(lastCast); }
                markDead(killed);
                f.viewNext += FIELD_TICK_VIEW_MS;
            }
        }
        fields = fields.filter(f => f.viewNext < f.viewEnd);
    }

    // ---------- Drawing ----------
    function drawBackground() {
        const bg = images['bg-idle-fire'];
        if (bg.complete && bg.naturalWidth) ctx.drawImage(bg, 0, BG_OFFSET_Y, W, W * bg.naturalHeight / bg.naturalWidth);
        else { ctx.fillStyle = '#3a2a22'; ctx.fillRect(0, 0, W, H); }
        ctx.fillStyle = 'rgba(10,8,14,.18)';
        ctx.fillRect(0, 0, W, H);
    }

    function drawMage(now) {
        const img = images['mage-meditating'];
        if (!img.complete || !img.naturalWidth) return;
        const h = MAGE_H, w = h * img.naturalWidth / img.naturalHeight;
        const bob = state.reduced ? 0 : Math.sin(now / 700) * 1.5;
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,.28)';
        ctx.beginPath();
        ctx.ellipse(M.MAGE.x, M.MAGE.y + h * .4, h * .3, 6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.drawImage(img, M.MAGE.x - w / 2, M.MAGE.y - h / 2 - 4 + bob, w, h);
        ctx.restore();
    }

    function drawMonsters(now) {
        const list = wave.monsters.slice().sort((a, b) => a.vy - b.vy);
        const img = images['mob-' + mob()];
        for (const m of list) {
            const dead = m.deadAt && now - m.deadAt;
            if (dead > 420) continue;
            const s = size(m), b = body(m, { x: m.vx, y: m.vy });
            const alpha = dead ? Math.max(0, 1 - dead / 420) : 1;
            const scale = dead ? 1 - .25 * dead / 420 : 1;
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.fillStyle = 'rgba(0,0,0,.3)';
            ctx.beginPath();
            ctx.ellipse(m.vx, b.y + b.h - 1, b.w * .36, Math.max(3, s * .07), 0, 0, Math.PI * 2);
            ctx.fill();
            if (img.complete && img.naturalWidth) {
                const frame = state.reduced ? 0 : Math.floor(now / 170 + m.id * 1.7) % 4;
                const cell = img.naturalHeight;
                const d = s * scale;
                ctx.drawImage(img, frame * cell, 0, cell, cell, m.vx - d / 2, m.vy - d / 2, d, d);
                const flash = m.flash && now - m.flash;
                if (flash >= 0 && flash < 140) {
                    ctx.globalCompositeOperation = 'lighter';
                    ctx.globalAlpha = alpha * .55 * (1 - flash / 140);
                    ctx.drawImage(img, frame * cell, 0, cell, cell, m.vx - d / 2, m.vy - d / 2, d, d);
                }
            }
            ctx.restore();
        }
    }

    // HP bars go over every sprite and effect, so a neighbour's body never hides one.
    function drawBars() {
        for (const m of wave.monsters) {
            if (!m.alive) continue;
            const r = bar(m, { x: m.vx, y: m.vy });
            ctx.fillStyle = 'rgba(12,8,10,.88)';
            ctx.fillRect(r.x, r.y, r.w, r.h);
            ctx.fillStyle = '#e8473b';
            ctx.fillRect(r.x + 1, r.y + 1, Math.max(1, Math.round((r.w - 2) * m.hp / m.maxHp)), BAR_H);
        }
    }

    function drawShape(f, now) {
        const p = (now - f.t0) / f.dur;
        if (p < 0 || p > 1) return;
        const a = p < .15 ? p / .15 : 1 - (p - .15) / .85;
        const col = color();
        const s = f.shape;
        ctx.save();
        ctx.globalAlpha = Math.max(0, a);
        const staff = { x: M.MAGE.staffX, y: M.MAGE.staffY };
        if (s.kind === 'circle') {
            ctx.beginPath();
            ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
            ctx.fillStyle = col + '40';
            ctx.fill();
            ctx.setLineDash([5, 4]);
            ctx.strokeStyle = col;
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.setLineDash([]);
            if (f.form === 'field') sprite('effect-field', s.x, s.y + 6, s.radius * 2.6, a * .9);
            else {
                sprite('effect-' + f.form, s.x, s.y, s.radius * 2.6 * (0.75 + .25 * p), a);
                ring(s.x, s.y, s.radius * 2.3, a);
            }
        } else if (s.kind === 'cone') {
            ctx.beginPath();
            ctx.moveTo(staff.x, staff.y);
            ctx.arc(staff.x, staff.y, s.range, s.dir - s.half, s.dir + s.half);
            ctx.closePath();
            const g = ctx.createRadialGradient(staff.x, staff.y, 10, staff.x, staff.y, s.range);
            g.addColorStop(0, col + '10');
            g.addColorStop(1, col + '60');
            ctx.fillStyle = g;
            ctx.fill();
            ctx.setLineDash([5, 4]);
            ctx.strokeStyle = col;
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.setLineDash([]);
            wash(staff, s.dir, s.range, Math.tan(s.half) * s.range * 2, a);
        } else if (s.kind === 'beam') {
            const end = { x: staff.x + Math.cos(s.dir) * 600, y: staff.y + Math.sin(s.dir) * 600 };
            ctx.beginPath();
            ctx.moveTo(staff.x, staff.y);
            ctx.lineTo(end.x, end.y);
            ctx.strokeStyle = col + '38';
            ctx.lineWidth = s.reach * 2;
            ctx.lineCap = 'round';
            ctx.stroke();
            beam(staff, end, Math.max(20, s.width * 2.4), a);
        }
        ctx.restore();
    }

    function sprite(name, x, y, d, alpha) {
        const img = tinted(name, color());
        if (!img) return;
        ctx.save();
        ctx.globalAlpha *= alpha;
        ctx.globalCompositeOperation = 'screen';
        ctx.drawImage(img, x - d / 2, y - d / 2, d, d * img.height / img.width);
        ctx.restore();
    }

    function ring(x, y, d, alpha) {
        const img = tinted('fx-explosion-ring', color());
        if (!img) return;
        ctx.save();
        ctx.globalAlpha = alpha * .8;
        ctx.globalCompositeOperation = 'screen';
        ctx.drawImage(img, x - d / 2, y - d / 2, d, d);
        ctx.restore();
    }

    // The cone art's apex is its left edge; it is stretched along the cone.
    function wash(from, dir, length, width, alpha) {
        const img = tinted('effect-cone', color());
        if (!img) return;
        ctx.save();
        ctx.translate(from.x, from.y);
        ctx.rotate(dir);
        ctx.globalAlpha = alpha * .9;
        ctx.globalCompositeOperation = 'screen';
        ctx.drawImage(img, 0, -width / 2, length, width);
        ctx.restore();
    }

    function beam(from, to, thickness, alpha) {
        const img = tinted('effect-pierce', color());
        if (!img) return;
        const len = Math.hypot(to.x - from.x, to.y - from.y);
        ctx.save();
        ctx.translate(from.x, from.y);
        ctx.rotate(Math.atan2(to.y - from.y, to.x - from.x));
        ctx.globalAlpha = alpha;
        ctx.globalCompositeOperation = 'screen';
        ctx.drawImage(img, 0, -thickness / 2, len, thickness);
        ctx.restore();
    }

    function drawFx(now) {
        for (const f of fx) {
            const p = (now - f.t0) / Math.max(1, f.dur);
            if (p < 0 || p > 1) continue;
            if (f.kind === 'shape') continue; // Shapes are drawn under the monsters in frame().
            if (f.kind === 'projectile') {
                const x = f.from.x + (f.to.x - f.from.x) * p, y = f.from.y + (f.to.y - f.from.y) * p;
                const img = tinted(f.art, color());
                if (img) {
                    ctx.save();
                    ctx.translate(x, y);
                    ctx.rotate(Math.atan2(f.to.y - f.from.y, f.to.x - f.from.x));
                    ctx.drawImage(img, -30, -15, 44, 30);
                    ctx.restore();
                }
            } else if (f.kind === 'impact') {
                const img = tinted('fx-impact', glow());
                if (img) {
                    ctx.save();
                    ctx.globalAlpha = 1 - p;
                    const d = 26 + 14 * p;
                    ctx.drawImage(img, f.x - d / 2, f.y - d / 2, d, d);
                    ctx.restore();
                }
            } else if (f.kind === 'blast') {
                ctx.save();
                ctx.globalAlpha = 1 - p;
                ctx.beginPath();
                ctx.arc(f.x, f.y, f.radius * (0.6 + .4 * p), 0, Math.PI * 2);
                ctx.fillStyle = color() + '50';
                ctx.fill();
                ctx.restore();
                sprite('effect-spread', f.x, f.y, f.radius * 2.4, 1 - p);
            } else if (f.kind === 'chain') {
                const pts = [{ x: M.MAGE.staffX, y: M.MAGE.staffY }].concat(f.ids.map(id => ({ x: wave.monsters[id].vx, y: wave.monsters[id].vy })));
                const shown = state.reduced ? pts.length : Math.min(pts.length, 1 + Math.floor(p * 1.6 * pts.length));
                ctx.save();
                ctx.globalAlpha = p < .6 ? 1 : 1 - (p - .6) / .4;
                ctx.lineJoin = 'round';
                for (const [w, c] of [[6, color()], [2, glow()]]) {
                    ctx.beginPath();
                    for (let i = 1; i < shown; i++) {
                        const a = pts[i - 1], b = pts[i];
                        ctx.moveTo(a.x, a.y);
                        for (let k = 1; k < 5; k++) {
                            const t = k / 5, jitter = ((i * 7 + k * 13) % 9 - 4) * 2.2;
                            const nx = -(b.y - a.y), ny = b.x - a.x, nl = Math.hypot(nx, ny) || 1;
                            ctx.lineTo(a.x + (b.x - a.x) * t + nx / nl * jitter, a.y + (b.y - a.y) * t + ny / nl * jitter);
                        }
                        ctx.lineTo(b.x, b.y);
                    }
                    ctx.strokeStyle = c;
                    ctx.lineWidth = w;
                    ctx.shadowColor = color();
                    ctx.shadowBlur = w > 2 ? 10 : 0;
                    ctx.stroke();
                }
                ctx.restore();
            } else if (f.kind === 'shield') {
                const img = tinted('fx-shield-ring', color());
                if (img) {
                    ctx.save();
                    ctx.globalAlpha = p < .2 ? p / .2 : 1 - (p - .2) / .8;
                    const d = 110 + 10 * p;
                    ctx.drawImage(img, M.MAGE.x - d / 2, M.MAGE.y - d / 2 + 2, d, d);
                    ctx.restore();
                }
            }
        }
        fx = fx.filter(f => now - f.t0 < f.dur + 50);
    }

    function drawNumbers(now) {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        for (const n of numbers) {
            const p = (now - n.t0) / NUMBER_LIFE_MS;
            if (p < 0 || p > 1) continue;
            const pop = state.reduced ? 1 : 1 + .25 * Math.max(0, 1 - p * 8);
            const x = n.box.x + n.box.w / 2, y = n.box.y + n.box.h / 2 + 1;
            ctx.globalAlpha = p < .7 ? 1 : 1 - (p - .7) / .3;
            ctx.font = numberFont(n.small);
            ctx.save();
            ctx.translate(x, y);
            ctx.scale(pop, pop);
            ctx.lineWidth = 3.5;
            ctx.strokeStyle = '#1a0f0c';
            ctx.strokeText(n.text, 0, 0);
            ctx.fillStyle = n.small ? '#ffe2b0' : '#ffffff';
            ctx.fillText(n.text, 0, 0);
            ctx.restore();
        }
        ctx.restore();
        numbers = numbers.filter(n => now - n.t0 < NUMBER_LIFE_MS + 50);
    }

    let lastFrame = 0, held = false;
    function frame(now) {
        if (held) { requestAnimationFrame(frame); return; }
        // Positions glide toward the rules' places in real time, so a new wave walks in.
        const dt = Math.min(500, lastFrame ? now - lastFrame : 16);
        lastFrame = now;
        for (const m of wave.monsters) {
            const k = state.reduced ? 1 : 1 - Math.exp(-dt / 110);
            m.vx += (m.x - m.vx) * k;
            m.vy += (m.y - m.vy) * k;
        }
        while (pending.length && pending[0].at <= now) pending.shift().run();
        tickFields(now);
        const alive = M.living(wave).length;
        if (!alive && !waveDoneAt && !pending.length && !fields.length) waveDoneAt = now;
        if (waveDoneAt && now - waveDoneAt > 900) {
            resetWave();
            nextCastAt = now + (state.reduced ? 200 : 700);
        } else if (state.playing && alive && now >= nextCastAt) {
            cast(now);
            nextCastAt = now + BEAT_MS;
        }
        ctx.clearRect(0, 0, W, H);
        drawBackground();
        for (const f of fx) if (f.kind === 'shape' && f.form === 'field') drawShape(f, now);
        drawMage(now);
        fx.filter(f => f.kind === 'shape' && f.form !== 'field').forEach(f => drawShape(f, now));
        drawMonsters(now);
        drawFx(now);
        drawBars();
        drawNumbers(now);
        requestAnimationFrame(frame);
    }

    // Review hook: casts at once, so a paused page (?play=0) can be stepped for screenshots.
    window.aoeCastNow = () => cast(performance.now());
    window.aoeWave = () => wave;
    // Review hook: holds the picture as it is, for screenshots of short-lived numbers.
    window.aoeHold = on => { held = !!on; };

    resetWave();
    syncUi();
    requestAnimationFrame(frame);
})();
