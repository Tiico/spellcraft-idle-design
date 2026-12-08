// Menu concepts (#2932): three ways to show the Menu's pages, with the game's groups, icons and lock texts. Nothing here talks to a server.
(function () {
    'use strict';

    // The pages as the Menu names them (FeatureCatalog.MenuName), with a short line on what each is for and, for a locked page, the tile's
    // condition and the toast's whole requirement (FeatureAccess.ChainCondition / ChainRequirement / BossCondition / BossRequirement).
    var PAGES = {
        character: { name: 'Character', purpose: 'Stats and gear' },
        loadouts: { name: 'Loadouts', purpose: 'Spell builds' },
        spellforge: { name: 'Spellforge', purpose: 'Craft spells' },
        familiars: { name: 'Familiars', purpose: 'Your companion' },
        grimoire: { name: 'Grimoire', purpose: 'All your spells', lock: 'Wind guardian', requirement: 'Defeat the Wind guardian' },
        'realm-map': { name: 'Realm map', purpose: 'Where to fight' },
        'boss-arena': { name: 'Boss arena', purpose: 'Challenge a boss' },
        dungeons: { name: 'Dungeons', purpose: 'Daily loot runs', lock: 'Ice guardian', requirement: 'Defeat the Ice guardian' },
        'spell-clearing': { name: 'Clearing', full: 'Spell Clearing', purpose: 'Waves for drops' },
        prestige: { name: 'Prestige', purpose: 'Ascend for power' },
        mine: { name: 'Mine', purpose: 'Ore and veins' },
        spirits: { name: 'Spirits', purpose: 'Fuse spirits', lock: 'Build a vein', requirement: 'Build a new vein in the Mine' },
        fishing: { name: 'Fishing', purpose: 'Catch rare fish', lock: 'Earth guardian', requirement: 'Defeat the Earth guardian' },
        'research-lab': { name: 'Lab', full: 'Research lab', purpose: 'Research boosts', lock: 'Catch a fish', requirement: 'Catch a fish' },
        inventory: { name: 'Inventory', purpose: 'Items and loot' },
        relics: { name: 'Relics', purpose: 'Sealed relics', lock: 'Clear a dungeon', requirement: 'Clear a dungeon' },
        'trading-post': { name: 'Trading', full: 'Trading post', purpose: 'Swap materials', lock: 'Open a relic', requirement: 'Open a Sealed Relic' },
        shop: { name: 'Shop', purpose: 'Chests, offers' },
        settings: { name: 'Settings', purpose: 'Sound, account' },
        achievements: { name: 'Achievements', purpose: 'Goals, rewards' }
    };

    // The Menu's groups in today's order (FeatureHubs), each with the place it becomes on the Hollow map.
    var GROUPS = [
        { id: 'mage', name: 'Mage', place: "Mage's Tower", pages: ['character', 'loadouts', 'spellforge', 'familiars', 'grimoire'] },
        { id: 'realms', name: 'Realms', place: 'Realm Gate', pages: ['realm-map', 'boss-arena', 'dungeons', 'spell-clearing', 'prestige'] },
        { id: 'hollow', name: "Mage's Hollow", place: 'The Hollow', pages: ['mine', 'spirits', 'fishing', 'research-lab'] },
        { id: 'storage', name: 'Storage', place: 'Vault', pages: ['inventory', 'relics', 'trading-post'] },
        { id: 'shop', name: 'Shop & events', place: 'Market', pages: ['shop'] },
        { id: 'game', name: 'Game', place: 'Notice board', pages: ['settings', 'achievements'] }
    ];

    // Two players: just after the Fire guardian, as the tester's report and docs/verification/2776-menu-map show, and later in the game.
    // Open pages show; of the locked ones only the next one or two do (PRD 11.1, #2437); the rest stay out of sight.
    var STATES = {
        early: {
            label: 'Efter Fire guardian',
            open: ['character', 'loadouts', 'spellforge', 'familiars', 'realm-map', 'boss-arena', 'spell-clearing', 'mine', 'inventory', 'shop', 'settings', 'achievements'],
            next: ['spirits', 'dungeons'],
            waiting: { spellforge: 'New rune ready', mine: 'Ore cart is full', shop: 'Free chest ready' }
        },
        late: {
            label: 'Senare i spelet',
            open: ['character', 'loadouts', 'spellforge', 'familiars', 'grimoire', 'realm-map', 'boss-arena', 'dungeons', 'spell-clearing', 'prestige', 'mine', 'spirits', 'inventory', 'relics', 'trading-post', 'shop', 'settings', 'achievements'],
            next: ['fishing', 'research-lab'],
            waiting: { dungeons: 'Runs are ready', familiars: 'Level up ready', shop: 'Event is live' }
        }
    };

    var CONCEPTS = {
        hollow: {
            label: 'A · Kartan över Hollow',
            notes: [
                ['Idé', 'Menu blir en karta. Varje grupp är en plats i magikerns värld, Mage\'s Tower, Realm Gate, The Hollow, Vault, Market och Notice board, förbundna av en stig. Sidorna står som ikoner på platsen, så varje sida nås fortfarande med två tryck.'],
                ['Styrkor', 'Mest tematisk: Menu blir en plats, inte en lista, och utvidgar Mage\'s Hollow från #2850 till hela menyn. Allt får plats utan skroll vid 390 × 844. Nya sidor tänds på platsen där de hör hemma.'],
                ['Svagheter', 'Kräver en målad karta från ChatGPT för att bära; här används Familiar grove som mark. Platserna tar mer yta än rutor, så fler sidor kräver en större karta eller skroll. Lite långsammare att skanna än en lista.'],
                ['I spelet', 'En ny bakgrundsbild och en ny layout av samma rutor; MenuView, låsen, prickarna och guiden behåller sin logik.']
            ]
        },
        shelf: {
            label: 'B · Bokhyllan i studien',
            notes: [
                ['Idé', 'Menu är en bokhylla i magikerns studie. Varje grupp är en hylla med en mässingsskylt, sidorna står på hyllan med namnet på hyllkanten, och en låst sida står bakom ett hänglås.'],
                ['Styrkor', 'Tematiskt men lika lätt att skanna som dagens rutnät: samma ordning, en grupp per rad. Alla sex grupper får plats utan skroll vid 390 × 844, och Storage och Shop delar en hylla. Kan byggas helt med kod och dagens ikoner.'],
                ['Svagheter', 'Säger fortfarande inte vad en sida är till för. Hyllan tar höjd, så vid 360 × 640 skrollar den. Fem sidor per hylla är taket innan namnen blir för trånga.'],
                ['I spelet', 'Nya hyllkanter och skyltar i UI-kromen (en ChatGPT-prompt för trät), rutorna utan ram. Logiken är oförändrad.']
            ]
        },
        ledger: {
            label: 'C · Tydlig lista med syfte',
            notes: [
                ['Idé', 'Det mest intuitiva: varje sida är ett kort med ikon, namn och en rad om vad den är till för, eller vad som väntar där. Överst visar ett kort nästa upplåsning och vad som öppnar den.'],
                ['Styrkor', 'En ny spelare förstår direkt vad Spellforge, Loadouts eller Clearing gör. Raden om vad som väntar gör prickarna begripliga. Nästa mål står överst i stället för i en toast.'],
                ['Svagheter', 'Minst tematisk, och två kort per rad gör menyn längre: den skrollar vid 390 × 844 när allt är öppet. Raderna måste skrivas och hållas korta för 360 px.'],
                ['I spelet', 'Ny ruttyp med en andra rad och ett kort för nästa upplåsning. Raderna om vad som väntar finns redan (MenuAttention.LineFor).']
            ]
        }
    };

    var SIZES = { '390x844': [390, 844], '360x640': [360, 640], '430x932': [430, 932] };

    var params = new URLSearchParams(location.search);
    var view = {
        concept: CONCEPTS[params.get('concept')] ? params.get('concept') : 'hollow',
        state: STATES[params.get('state')] ? params.get('state') : 'early',
        size: SIZES[params.get('size')] ? params.get('size') : '390x844'
    };

    var phone = document.getElementById('phone');
    var device = document.getElementById('device');
    var toastTimer = 0;

    function el(tag, cls, text) {
        var node = document.createElement(tag);
        if (cls) {
            node.className = cls;
        }

        if (text != null) {
            node.textContent = text;
        }

        return node;
    }

    function icon(id, cls) {
        var img = el('img', cls || 'icon');
        img.src = 'assets/icon-' + id + '.png';
        img.alt = '';
        img.width = 48;
        img.height = 48;
        img.draggable = false;
        return img;
    }

    // What the player sees of a page: open, the next locked, or out of sight.
    function access(id) {
        var state = STATES[view.state];
        if (state.open.indexOf(id) >= 0) {
            return 'open';
        }

        return state.next.indexOf(id) >= 0 ? 'locked' : 'hidden';
    }

    function visiblePages(group) {
        return group.pages.filter(function (id) { return access(id) !== 'hidden'; });
    }

    function waiting(id) {
        return access(id) === 'open' ? STATES[view.state].waiting[id] || null : null;
    }

    function spoken(id) {
        var page = PAGES[id];
        var name = page.full || page.name;
        if (access(id) === 'locked') {
            return name + ', locked. ' + page.requirement + '.';
        }

        return waiting(id) ? name + ', ' + waiting(id) : name;
    }

    // The button every concept wraps around a page: a tap opens it, or says what opens it, as the game's toast does.
    function pageButton(id, cls) {
        var state = access(id);
        var button = el('button', cls + ' ' + state);
        button.type = 'button';
        button.dataset.page = id;
        button.setAttribute('aria-label', spoken(id));
        button.addEventListener('click', function () {
            var page = PAGES[id];
            var name = page.full || page.name;
            if (state === 'locked') {
                toast(page.requirement + ' to unlock ' + name + '.', true);
            } else {
                toast('Opens ' + name + '.', false);
            }
        });
        return button;
    }

    function badge(id) {
        return waiting(id) ? el('span', 'dot') : null;
    }

    function art(id, size) {
        var box = el('span', 'art');
        box.appendChild(icon(id));
        if (access(id) === 'locked') {
            var lock = el('img', 'lock');
            lock.src = 'assets/lock.png';
            lock.alt = '';
            box.appendChild(lock);
        }

        var dot = badge(id);
        if (dot) {
            box.appendChild(dot);
        }

        box.style.setProperty('--size', size + 'px');
        return box;
    }

    // ---- The game's frame: header, Menu area, bottom bar and toast.

    function header() {
        var hud = el('header', 'hud');
        var top = el('div', 'hud-top');
        var crest = el('img', 'hud-crest');
        crest.src = 'assets/hud-crest.png';
        crest.alt = '';
        var power = el('div', 'hud-power');
        power.appendChild(el('small', null, 'MAGE POWER'));
        power.appendChild(el('strong', null, view.state === 'early' ? '200' : '4,860'));
        var stats = el('div', 'hud-stats');
        [['ore', view.state === 'early' ? '100' : '12.4K'], ['spell-power', view.state === 'early' ? '+24%' : '+310%']].forEach(function (row) {
            var line = el('span', 'hud-stat');
            var img = el('img');
            img.src = 'assets/hud-' + row[0] + '.png';
            img.alt = '';
            line.appendChild(img);
            line.appendChild(document.createTextNode(row[1]));
            stats.appendChild(line);
        });
        var gems = el('span', 'hud-pill');
        var pearl = el('img');
        pearl.src = 'assets/hud-pearls.png';
        pearl.alt = '';
        gems.appendChild(pearl);
        gems.appendChild(document.createTextNode('0'));
        var gear = el('span', 'hud-gear');
        var cog = el('img');
        cog.src = 'assets/icon-settings.png';
        cog.alt = '';
        gear.appendChild(cog);
        top.append(crest, power, stats, gems, gear);
        var shards = el('div', 'hud-shards');
        ['shard-fire', 'shard-ice', 'ore'].forEach(function (name) {
            var chip = el('span', 'hud-chip');
            var img = el('img');
            img.src = 'assets/hud-' + name + '.png';
            img.alt = '';
            chip.appendChild(img);
            chip.appendChild(document.createTextNode('0'));
            shards.appendChild(chip);
        });
        hud.append(top, shards);
        return hud;
    }

    function bottomBar() {
        var bar = el('nav', 'bar');
        bar.setAttribute('aria-label', 'Bottom bar');
        [['home', 'Home', false], ['menu', 'Menu', true]].forEach(function (item) {
            var button = el('button', 'bar-button' + (item[2] ? ' on' : ''));
            button.type = 'button';
            button.appendChild(icon('bar-' + item[0], 'bar-icon'));
            button.appendChild(el('span', null, item[1]));
            button.addEventListener('click', function () {
                toast(item[2] ? 'Closes the Menu.' : 'Opens Home.', false);
            });
            bar.appendChild(button);
        });
        return bar;
    }

    function toast(text, locked) {
        var host = phone.querySelector('.toast');
        host.textContent = '';
        if (locked) {
            var lock = el('img');
            lock.src = 'assets/lock.png';
            lock.alt = '';
            host.appendChild(lock);
        }

        host.appendChild(el('span', null, text));
        host.hidden = false;
        host.setAttribute('role', 'status');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { host.hidden = true; }, 2600);
    }

    // ---- A · The Hollow map: each group a place on the grove, joined by a path.

    function hollow(area) {
        area.classList.add('map');
        var places = el('div', 'places');
        var path = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        path.setAttribute('class', 'trail');
        path.setAttribute('aria-hidden', 'true');
        area.appendChild(path);
        var rows = [['mage'], ['realms'], ['hollow'], ['storage', 'shop'], ['game']];
        rows.forEach(function (row, index) {
            var line = el('div', 'place-row ' + (index % 2 ? 'right' : 'left'));
            row.forEach(function (groupId) {
                var group = GROUPS.filter(function (g) { return g.id === groupId; })[0];
                var pages = visiblePages(group);
                if (!pages.length) {
                    return;
                }

                var place = el('section', 'place place-' + group.id);
                place.setAttribute('aria-label', group.place);
                var sign = el('h2', 'sign', group.place);
                place.appendChild(sign);
                var spots = el('div', 'spots');
                pages.forEach(function (id) {
                    var button = pageButton(id, 'spot');
                    button.appendChild(art(id, 48));
                    button.appendChild(el('span', 'name', PAGES[id].short || PAGES[id].name));
                    if (access(id) === 'locked') {
                        button.appendChild(el('span', 'cond', PAGES[id].lock));
                    }

                    spots.appendChild(button);
                });
                place.appendChild(spots);
                line.appendChild(place);
            });
            if (line.children.length) {
                places.appendChild(line);
            }
        });
        area.appendChild(places);
        requestAnimationFrame(function () {
            fitNames(area);
            drawTrail(area, path);
        });
    }

    // Names on the map stand on small plates; where two plates of a place would touch, every plate gets the smaller size, so all match.
    function fitNames(area) {
        area.classList.remove('tight');
        var crowded = Array.prototype.some.call(area.querySelectorAll('.spots'), function (spots) {
            var plates = Array.prototype.map.call(spots.querySelectorAll('.name, .cond'), function (n) { return n.getBoundingClientRect(); });
            return plates.some(function (a, i) {
                return plates.some(function (b, j) {
                    return i !== j && a.right + 2 > b.left && a.left < b.left && Math.abs(a.top - b.top) < 4;
                });
            });
        });
        if (crowded) {
            area.classList.add('tight');
        }
    }

    // The trail runs from sign to sign, under the places, in steps of whole pixels.
    function drawTrail(area, svg) {
        var box = area.getBoundingClientRect();
        var rows = Array.prototype.map.call(area.querySelectorAll('.place-row'), function (row) {
            return Array.prototype.map.call(row.querySelectorAll('.place'), function (place) {
                var r = place.getBoundingClientRect();
                var x = Math.round(r.left - box.left + r.width / 2);
                return { x: x, top: Math.round(r.top - box.top + area.scrollTop), bottom: Math.round(r.bottom - box.top + area.scrollTop) };
            });
        });
        var height = area.scrollHeight;
        svg.setAttribute('width', area.clientWidth);
        svg.setAttribute('height', height);
        svg.setAttribute('viewBox', '0 0 ' + area.clientWidth + ' ' + height);
        var d = '';
        for (var i = 1; i < rows.length; i++) {
            rows[i - 1].forEach(function (from) {
                rows[i].forEach(function (to) {
                    var a = from.bottom + 2;
                    var b = to.top + 4;
                    var mid = Math.round((a + b) / 2);
                    d += 'M' + from.x + ' ' + a + ' C' + from.x + ' ' + mid + ' ' + to.x + ' ' + mid + ' ' + to.x + ' ' + b + ' ';
                });
            });
        }
        svg.innerHTML = '<path d="' + d + '" class="trail-edge"/><path d="' + d + '" class="trail-dirt"/>';
    }

    // ---- B · The study's bookshelf: each group a shelf with a brass sign, the pages standing on it.

    function shelf(area) {
        area.classList.add('study');
        var bookcase = el('div', 'bookcase');
        var rows = [['mage'], ['realms'], ['hollow'], ['storage', 'shop'], ['game']];
        rows.forEach(function (row) {
            var line = el('div', 'shelf-row');
            row.forEach(function (groupId) {
                var group = GROUPS.filter(function (g) { return g.id === groupId; })[0];
                var pages = visiblePages(group);
                if (!pages.length) {
                    return;
                }

                var bay = el('section', 'bay');
                bay.style.flexGrow = String(Math.max(pages.length, 1.6));
                bay.setAttribute('aria-label', group.name);
                bay.appendChild(el('h2', 'brass', group.name));
                var items = el('div', 'books');
                pages.forEach(function (id) {
                    var button = pageButton(id, 'book');
                    button.appendChild(art(id, 48));
                    button.appendChild(el('span', 'name', PAGES[id].short || PAGES[id].name));
                    if (access(id) === 'locked') {
                        button.appendChild(el('span', 'cond', PAGES[id].lock));
                    }

                    items.appendChild(button);
                });
                bay.appendChild(items);
                if (pages.some(function (id) { return access(id) === 'locked'; })) {
                    bay.classList.add('has-locked');
                }

                line.appendChild(bay);
            });
            if (line.children.length) {
                bookcase.appendChild(line);
            }
        });
        area.appendChild(bookcase);
    }

    // ---- C · A tidy list: the next unlock on top, then a card per page with what it is for.

    function ledger(area) {
        area.classList.add('ledger');
        var next = STATES[view.state].next[0];
        if (next) {
            var page = PAGES[next];
            var card = pageButton(next, 'next-card');
            card.appendChild(art(next, 40));
            var text = el('span', 'next-text');
            text.appendChild(el('small', null, 'NEXT TO UNLOCK'));
            text.appendChild(el('strong', null, page.full || page.name));
            text.appendChild(el('span', null, page.requirement));
            card.appendChild(text);
            area.appendChild(card);
        }

        var pair = null;
        GROUPS.forEach(function (group) {
            var pages = visiblePages(group);
            if (!pages.length) {
                return;
            }

            var section = el('section', 'ledger-group');
            if (pages.length === 1) {
                if (pair && pair.children.length === 1) {
                    pair.appendChild(section);
                    pair = null;
                } else {
                    pair = el('div', 'ledger-pair');
                    pair.appendChild(section);
                    area.appendChild(pair);
                }
            } else {
                pair = null;
                area.appendChild(section);
            }

            section.appendChild(el('h2', 'ledger-heading', group.name.toUpperCase()));
            var cards = el('div', 'cards');
            pages.forEach(function (id) {
                var button = pageButton(id, 'card');
                button.appendChild(art(id, 40));
                var text = el('span', 'card-text');
                text.appendChild(el('strong', null, PAGES[id].full && PAGES[id].full.length <= 12 ? PAGES[id].full : PAGES[id].name));
                var line = access(id) === 'locked' ? PAGES[id].lock : waiting(id) || PAGES[id].purpose;
                text.appendChild(el('span', waiting(id) ? 'line waits' : 'line', line));
                button.appendChild(text);
                cards.appendChild(button);
            });
            section.appendChild(cards);
        });
    }

    function render() {
        var size = SIZES[view.size];
        device.style.setProperty('--w', size[0] + 'px');
        device.style.setProperty('--h', size[1] + 'px');
        document.getElementById('caption').textContent = 'PORTRAIT ' + size[0] + ' × ' + size[1] + ' / ' + CONCEPTS[view.concept].label.toUpperCase();
        phone.className = 'concept-' + view.concept;
        phone.textContent = '';
        var area = el('div', 'menu-area');
        area.setAttribute('aria-label', 'Menu');
        phone.appendChild(header());
        phone.appendChild(area);
        var host = el('div', 'toast');
        host.hidden = true;
        phone.appendChild(host);
        phone.appendChild(bottomBar());
        ({ hollow: hollow, shelf: shelf, ledger: ledger })[view.concept](area);
        notes();
        buttons();
        history.replaceState(null, '', '?concept=' + view.concept + '&state=' + view.state + '&size=' + view.size);
    }

    function notes() {
        var concept = CONCEPTS[view.concept];
        document.getElementById('notes-title').textContent = concept.label.toUpperCase();
        var list = el('dl');
        concept.notes.forEach(function (row) {
            list.appendChild(el('dt', null, row[0]));
            list.appendChild(el('dd', null, row[1]));
        });
        var host = document.getElementById('notes');
        host.textContent = '';
        host.appendChild(list);
    }

    function choiceButtons(hostId, options, key) {
        var host = document.getElementById(hostId);
        host.textContent = '';
        Object.keys(options).forEach(function (value) {
            var button = el('button', null, options[value]);
            button.type = 'button';
            button.setAttribute('aria-pressed', String(view[key] === value));
            button.addEventListener('click', function () {
                view[key] = value;
                render();
            });
            host.appendChild(button);
        });
    }

    function buttons() {
        var concepts = {};
        Object.keys(CONCEPTS).forEach(function (key) { concepts[key] = CONCEPTS[key].label; });
        var states = {};
        Object.keys(STATES).forEach(function (key) { states[key] = STATES[key].label; });
        var sizes = {};
        Object.keys(SIZES).forEach(function (key) { sizes[key] = SIZES[key].join(' × '); });
        choiceButtons('concepts', concepts, 'concept');
        choiceButtons('states', states, 'state');
        choiceButtons('sizes', sizes, 'size');
    }

    window.addEventListener('resize', function () {
        var area = phone.querySelector('.menu-area.map');
        if (area) {
            fitNames(area);
            drawTrail(area, area.querySelector('.trail'));
        }
    });

    render();
}());
