// REVIEW PROTOTYPE aoe-forms v1 (#2898): the Home idle fight drawn from AoeModel, with a form, formation and element picker.
(function () {
    'use strict';
    const M = window.AoeModel;
    const W = 390, H = 548;
    const BEAT_MS = 1500; // One cast per beat in the view, whatever the form's cooldown; the readout gives the real times.
    const FIELD_TICK_VIEW_MS = 250;
    const BG_OFFSET_Y = -19; // Puts the plaza of bg-idle-fire under the fight's middle line (y 262).
    const MODELS = {
        lanes: { key: 'A', name: 'Lanes', sv: 'A · Banor' },
        arena: { key: 'B', name: 'Arena', sv: 'B · Arena' },
        clumps: { key: 'C', name: 'Clumps', sv: 'C · Klungor' }
    };
    const NOTES = {
        lanes: [
            ['Regel', 'Tre banor och fyra led framför magikern, ett monster per ruta. Formen täcker rutor: Bolt den främsta, Pierce en hel bana, Cone en kil som vidgas, Burst 3 × 3, Spread ett plus som sprider sig, Chain grannrutor och Field 2 × 2 som ligger kvar.'],
            ['Styrka', 'Lättast att läsa på en liten skärm och lättast att balansera: varje form är en mall av rutor, och nivåer kan ge en rad eller en kolumn till.'],
            ['Svaghet', 'Ser ordnat ut, nästan som ett brädspel, och har en egen geometri vid sidan av Spell Clearings; nivåer blir grova steg.']
        ],
        arena: [
            ['Regel', 'Monstren står på fria punkter och formerna är riktiga figurer med katalogens mått, samma geometri som Spell Clearing (WaveShapes): kon med vinkel och räckvidd, cirkel, stråle med bredd, kedja med hopplängd.'],
            ['Styrka', 'En geometri för idle, Spell Clearing, dungeons och event; formnivåer (vinkel, radie, räckvidd, hopp) märks i idle direkt. Uppfyller PRD §7.5 ordagrant.'],
            ['Svaghet', 'Formationerna blir en stor balansspak: några pixlars avstånd avgör om Burst träffar 1 eller 6. Kräver att formationerna designas och testas som innehåll.']
        ],
        clumps: [
            ['Regel', 'Vågen är en kö av klungor som stegar fram till den främre platsen. Bolt tar den främsta, Cone den främre klungan och en till, Burst en hel klunga, Pierce den främste i varje klunga, Chain hoppar genom kön och Field ligger på klungan den kastades på.'],
            ['Styrka', 'Ingen geometri: billig och helt förutsägbar avräkning, lätt att förklara med en mening per form och lätt för balansvakten.'],
            ['Svaghet', 'Abstrakt; formnivåer som vinkel och radie saknar betydelse, och nära PRD:s förbjudna "fast målantal" för Burst och Cone.']
        ]
    };
    const params = new URLSearchParams(location.search);
    const pick = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);
    const state = {
        model: pick(params.get('model'), Object.keys(MODELS), 'arena'),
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
        <nav class="models" aria-label="Rule model">${Object.entries(MODELS).map(([id, m]) => `<button data-model="${id}" aria-pressed="false">${m.key}<small>${m.name}</small></button>`).join('')}</nav>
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

    document.getElementById('studio-models').innerHTML = Object.entries(MODELS).map(([id, m]) => `<button data-model="${id}" aria-pressed="false">${m.sv}</button>`).join('');
    document.addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.model) { state.model = b.dataset.model; resetWave(); }
        else if (b.dataset.form) { state.form = b.dataset.form; resetWave(); }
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
    const waveMs = (model, formation, form, split) => {
        const key = [model, formation, form, split].join('/');
        if (!waveCache.has(key)) waveCache.set(key, M.clearMs(model, formation, form, split));
        return waveCache.get(key);
    };

    function table(model, split, compact) {
        const forms = M.FORM_ORDER.filter(f => f !== 'shield');
        let html = `<table class="wave-table"><tr><th>${compact ? '' : 'Form'}</th>${M.FORMATION_ORDER.map(f => `<th>${M.FORMATIONS[f].name}${M.FORMATIONS[f].proposed ? '*' : ''}</th>`).join('')}</tr>`;
        for (const form of forms) {
            html += `<tr class="${form === state.form ? 'current' : ''}"><td>${M.FORMS[form].name}</td>`;
            for (const formation of M.FORMATION_ORDER) {
                const t = waveMs(model, formation, form, split), bolt = waveMs(model, formation, 'bolt', split);
                const ratio = bolt / t;
                const cls = form === 'bolt' ? '' : ratio >= 2.5 ? 'faster' : ratio > 1.05 ? 'fast' : ratio < .95 ? 'slow' : '';
                html += `<td class="${cls}">${fmt(t)}<span class="today">${fmt(M.todayClearMs(formation, form))}</span></td>`;
            }
            html += '</tr>';
        }
        return html + '</table>';
    }

    function syncUi() {
        const params = new URLSearchParams({ model: state.model, form: state.form, formation: state.formation, element: state.element });
        if (state.split) params.set('split', '1');
        history.replaceState(null, '', '?' + params);
        document.querySelectorAll('[data-model]').forEach(b => b.setAttribute('aria-pressed', b.dataset.model === state.model));
        document.querySelectorAll('[data-form]').forEach(b => b.setAttribute('aria-pressed', b.dataset.form === state.form));
        document.querySelectorAll('[data-formation]').forEach(b => b.setAttribute('aria-pressed', b.dataset.formation === state.formation));
        document.querySelectorAll('[data-element]').forEach(b => b.setAttribute('aria-pressed', b.dataset.element === state.element));
        document.getElementById('split').setAttribute('aria-pressed', state.split);
        const play = document.getElementById('play');
        play.textContent = state.playing ? '❚❚' : '▶';
        play.setAttribute('aria-label', state.playing ? 'Pause' : 'Play');
        const f = M.FORMATIONS[state.formation];
        document.getElementById('place-formation').textContent = `${mobName(f.mob)} · ${f.name}`;
        const t = waveMs(state.model, state.formation, state.form, state.split);
        const bolt = waveMs(state.model, state.formation, 'bolt', state.split);
        const today = M.todayClearMs(state.formation, state.form);
        const cls = state.form === 'bolt' ? '' : t < bolt ? 'good' : t > bolt ? 'bad' : '';
        document.getElementById('wave').innerHTML = state.form === 'shield'
            ? '<span>Shield protects the mage and deals no idle damage.</span>'
            : `<span>Wave <b class="${cls}">${fmt(t)} s</b></span><span>Bolt ${fmt(bolt)} s</span><span>Today's rule ${fmt(today)} s</span>`;
        document.getElementById('sheet').hidden = !state.sheet;
        document.getElementById('scrim').hidden = !state.sheet;
        document.getElementById('sheet-title').textContent = `${MODELS[state.model].key} · ${MODELS[state.model].name}${state.split ? ' · split damage' : ''}`;
        document.getElementById('sheet-table').innerHTML = table(state.model, state.split, true);
        document.getElementById('studio-table').innerHTML = table(state.model, state.split, false);
        document.getElementById('notes').innerHTML = `<dl>${NOTES[state.model].map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
        if (!lastCast) setCastText(null);
    }
    const mobName = id => id.split('-').map(w => w[0].toUpperCase() + w.slice(1)).join(' ');

    // ---------- The fight ----------
    let wave, fx = [], numbers = [], pending = [], fields = [], nextCastAt = 0, waveDoneAt = 0, lastCast = null;

    function resetWave() {
        wave = M.layout(state.model, state.formation);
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
        if (state.model === 'clumps') M.placeClumps(wave);
        const staff = { x: M.MAGE.staffX, y: M.MAGE.staffY };
        if (state.form === 'shield') {
            fx.push({ kind: 'shield', t0: now, dur: 900 });
            lastCast = { hits: 0, damage: 0, kills: 0 };
            setCastText(null);
            return;
        }
        const c = M.choose(state.model, wave, state.form, state.split);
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
                c.damage.forEach((d, i) => {
                    const m = wave.monsters[d.id];
                    m.flash = performance.now();
                    addNumber(m, d.damage, performance.now() + (shape.kind === 'chain' && !state.reduced ? i * 90 : 0), i > 0 && shape.kind === 'chain');
                    if (shape.kind !== 'cells' && shape.kind !== 'clumps' || state.form === 'cone') fx.push({ kind: 'impact', t0: performance.now(), dur: 260, x: m.vx, y: m.vy });
                });
                info.kills += killed.length;
                markDead(killed);
                if (state.form === 'spread') {
                    const steps = M.spreadSteps(state.model, wave, killed, M.hitOf('spread'), state.split);
                    steps.forEach((step, depth) => step.forEach(blast => {
                        const t = performance.now() + (state.reduced ? 0 : (depth + 1) * 220);
                        fx.push({ kind: 'blast', t0: t, dur: 420, x: blast.at.x, y: blast.at.y, radius: Math.max(16, blast.radius) });
                        blast.damage.forEach(d => addNumber(wave.monsters[d.id], d.damage, t, true));
                        blast.damage.forEach(d => { wave.monsters[d.id].flash = t; });
                    }));
                    const dead = wave.monsters.filter(m => !m.alive && !m.deadAt).map(m => m.id);
                    info.kills += dead.length;
                    markDead(dead);
                }
                if (state.form === 'field') {
                    const area = M.fieldArea(state.model, wave, c, 0, M.hitOf('field'), state.split);
                    area.viewNext = performance.now() + FIELD_TICK_VIEW_MS;
                    area.viewEnd = performance.now() + FIELD_TICK_VIEW_MS * (M.FORMS.field.durationMs / M.FORMS.field.tickMs);
                    fields.push(area);
                }
                setCastText(info);
            }
        });
    }

    // A number over a monster that already shows a young one stacks above it instead of covering it.
    function addNumber(m, damage, t0, small) {
        const stacked = numbers.filter(n => n.id === m.id && Math.abs(n.t0 - t0) < 450).length;
        numbers.push({ id: m.id, x: m.vx, y: m.vy - size(m) * .55 - stacked * 14, text: String(damage), t0, small });
    }

    function markDead(ids) {
        const now = performance.now();
        ids.forEach(id => { wave.monsters[id].deadAt = now; });
    }

    function tickFields(now) {
        for (const f of fields) {
            while (f.viewNext <= now && f.viewNext < f.viewEnd) {
                const covered = M.fieldCovers(state.model, wave, f);
                const each = f.each(covered.length);
                const list = covered.map(id => ({ id, damage: each }));
                const killed = M.strike(wave, list);
                list.forEach(d => {
                    const m = wave.monsters[d.id];
                    m.flash = now;
                    addNumber(m, d.damage, now, true);
                });
                if (lastCast) { lastCast.kills += killed.length; setCastText(lastCast); }
                markDead(killed);
                f.viewNext += FIELD_TICK_VIEW_MS;
            }
        }
        fields = fields.filter(f => f.viewNext < f.viewEnd);
    }

    const size = m => (m.leader ? 70 : state.formation === 'swarm' ? 42 : 48);

    // ---------- Drawing ----------
    function drawBackground() {
        const bg = images['bg-idle-fire'];
        if (bg.complete && bg.naturalWidth) ctx.drawImage(bg, 0, BG_OFFSET_Y, W, W * bg.naturalHeight / bg.naturalWidth);
        else { ctx.fillStyle = '#3a2a22'; ctx.fillRect(0, 0, W, H); }
        ctx.fillStyle = 'rgba(10,8,14,.18)';
        ctx.fillRect(0, 0, W, H);
    }

    function roundRect(x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
    }

    function drawModelGround() {
        ctx.save();
        if (state.model === 'lanes') {
            for (const y of M.LANES) for (const x of M.RANKS) {
                roundRect(x - 27, y - 33, 54, 66, 6);
                ctx.fillStyle = 'rgba(20,12,10,.22)';
                ctx.fill();
                ctx.strokeStyle = 'rgba(255,214,150,.22)';
                ctx.lineWidth = 1;
                ctx.stroke();
            }
        } else if (state.model === 'clumps') {
            M.CLUMP_SPOTS.forEach((x, i) => {
                ctx.beginPath();
                ctx.ellipse(x, 262, 30, 62, 0, 0, Math.PI * 2);
                ctx.fillStyle = i === 0 ? 'rgba(255,200,120,.12)' : 'rgba(20,12,10,.2)';
                ctx.fill();
                ctx.setLineDash([4, 4]);
                ctx.strokeStyle = i === 0 ? 'rgba(255,214,150,.45)' : 'rgba(255,214,150,.18)';
                ctx.stroke();
                ctx.setLineDash([]);
            });
            const waiting = wave.clumps.length - M.CLUMP_SPOTS.length;
            if (waiting > 0) {
                ctx.font = '700 11px "Liberation Sans",Arial,sans-serif';
                ctx.textAlign = 'right';
                ctx.fillStyle = '#f2e3bd';
                ctx.fillText(`+${waiting} waiting`, W - 8, 190);
            }
        }
        ctx.restore();
    }

    function drawMage(now) {
        const img = images['mage-meditating'];
        if (!img.complete || !img.naturalWidth) return;
        const h = 96, w = h * img.naturalWidth / img.naturalHeight;
        const bob = state.reduced ? 0 : Math.sin(now / 700) * 1.5;
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,.28)';
        ctx.beginPath();
        ctx.ellipse(M.MAGE.x, M.MAGE.y + 40, 30, 7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.drawImage(img, M.MAGE.x - w / 2, M.MAGE.y - h / 2 - 4 + bob, w, h);
        ctx.restore();
    }

    function drawMonsters(now) {
        const list = wave.monsters.slice().sort((a, b) => a.vy - b.vy);
        for (const m of list) {
            const dead = m.deadAt && now - m.deadAt;
            if (dead > 420) continue;
            const s = size(m);
            const img = images['mob-' + M.FORMATIONS[state.formation].mob];
            const alpha = dead ? Math.max(0, 1 - dead / 420) : 1;
            const scale = dead ? 1 - .25 * dead / 420 : 1;
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.fillStyle = 'rgba(0,0,0,.3)';
            ctx.beginPath();
            ctx.ellipse(m.vx, m.vy + s * .42, s * .34, s * .1, 0, 0, Math.PI * 2);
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
            if (!dead) {
                const bw = m.leader ? 40 : 28, by = m.vy - s / 2 - 5;
                ctx.fillStyle = 'rgba(12,8,10,.85)';
                ctx.fillRect(Math.round(m.vx - bw / 2) - 1, Math.round(by) - 1, bw + 2, 6);
                ctx.fillStyle = '#e8473b';
                ctx.fillRect(Math.round(m.vx - bw / 2), Math.round(by), Math.round(bw * m.hp / m.maxHp), 4);
            }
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
        if (s.kind === 'cells') {
            for (const [l, r] of s.cells) {
                if (l < 0 || l > 2 || r < 0 || r > 3) continue;
                roundRect(M.RANKS[r] - 27, M.LANES[l] - 33, 54, 66, 6);
                ctx.fillStyle = col + '55';
                ctx.fill();
                ctx.strokeStyle = col;
                ctx.lineWidth = 2;
                ctx.stroke();
            }
            if (f.form === 'pierce') beam(staff, { x: W + 20, y: M.LANES[s.cells[0][0]] }, 30, a);
            if (f.form === 'cone') wash(staff, Math.atan2(M.LANES[s.cells[0][0]] - staff.y, M.RANKS[0] - staff.x) * .35, 230, 120, a);
            if (f.form === 'burst' || f.form === 'spread') sprite('effect-' + f.form, s.center.x, s.center.y, 120 * (0.7 + .3 * p), a);
            if (f.form === 'field') {
                const ls = s.cells.map(c => c[0]), rs = s.cells.map(c => c[1]);
                const cx = (M.RANKS[Math.min(...rs)] + M.RANKS[Math.max(...rs)]) / 2, cy = (M.LANES[Math.min(...ls)] + M.LANES[Math.max(...ls)]) / 2;
                sprite('effect-field', cx, cy + 16, 130, a * .9);
            }
        } else if (s.kind === 'circle') {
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
        } else if (s.kind === 'clumps') {
            for (const spot of s.spots) {
                ctx.beginPath();
                ctx.ellipse(M.CLUMP_SPOTS[spot], 262, 34, 66, 0, 0, Math.PI * 2);
                ctx.fillStyle = col + '45';
                ctx.fill();
                ctx.strokeStyle = col;
                ctx.lineWidth = 2;
                ctx.stroke();
            }
            const cx = M.CLUMP_SPOTS[s.spots[0]];
            if (f.form === 'cone') wash(staff, Math.atan2(262 - staff.y, cx - staff.x), cx - staff.x + 70, 150, a);
            else if (f.form === 'field') sprite('effect-field', cx, 276, 110, a * .9);
            else sprite('effect-' + f.form, cx, 262, 120 * (0.75 + .25 * p), a);
        } else if (s.kind === 'pierceLine') {
            const pts = [staff].concat(s.ids.map(id => ({ x: wave.monsters[id].vx, y: wave.monsters[id].vy })));
            ctx.beginPath();
            pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
            ctx.lineTo(W + 20, pts[pts.length - 1].y);
            ctx.strokeStyle = col;
            ctx.lineWidth = 6;
            ctx.lineJoin = 'round';
            ctx.shadowColor = col;
            ctx.shadowBlur = 12;
            ctx.stroke();
            ctx.strokeStyle = glow();
            ctx.lineWidth = 2;
            ctx.stroke();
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
        ctx.lineJoin = 'round';
        for (const n of numbers) {
            const p = (now - n.t0) / 900;
            if (p < 0 || p > 1) continue;
            const rise = state.reduced ? 0 : 26 * Math.min(1, p * 1.6);
            ctx.globalAlpha = p < .7 ? 1 : 1 - (p - .7) / .3;
            ctx.font = `700 ${n.small ? 12 : 15}px "Liberation Sans",Arial,sans-serif`;
            ctx.lineWidth = 3.5;
            ctx.strokeStyle = '#1a0f0c';
            ctx.strokeText(n.text, n.x, n.y - rise);
            ctx.fillStyle = n.small ? '#ffe2b0' : '#ffffff';
            ctx.fillText(n.text, n.x, n.y - rise);
        }
        ctx.restore();
        numbers = numbers.filter(n => now - n.t0 < 950);
    }

    let lastFrame = 0;
    function frame(now) {
        // Positions glide toward the rules' places in real time: a wave walks in, clumps step forward.
        const dt = Math.min(500, lastFrame ? now - lastFrame : 16);
        lastFrame = now;
        if (state.model === 'clumps') M.placeClumps(wave);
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
        drawModelGround();
        for (const f of fx) if (f.kind === 'shape' && f.form === 'field') drawShape(f, now);
        drawMage(now);
        fx.filter(f => f.kind === 'shape' && f.form !== 'field').forEach(f => drawShape(f, now));
        drawMonsters(now);
        drawFx(now);
        drawNumbers(now);
        requestAnimationFrame(frame);
    }

    // Review hook: casts at once, so a paused page (?play=0) can be stepped for screenshots.
    window.aoeCastNow = () => cast(performance.now());
    window.aoeWave = () => wave;

    resetWave();
    syncUi();
    requestAnimationFrame(frame);
})();
