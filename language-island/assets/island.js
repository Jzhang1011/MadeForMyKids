/* Language Island — game engine.
   Board, dice, resources, building, trading, tokens, challenges, quests,
   save/resume. All challenge content comes from data/cards.json, never
   hard-coded here. Pure board math is exposed for testing. */
(function () {
  "use strict";

  var SIZE = 54;
  var TERRAINS = {
    forest:   { resource: "wood",  label: "Forest",    icon: "🌲", color: "#2f9e44" },
    mountain: { resource: "stone", label: "Mountain",  icon: "⛰️", color: "#868e96" },
    clay:     { resource: "brick", label: "Clay Hills", icon: "🧱", color: "#e8590c" },
    fields:   { resource: "grain", label: "Fields",    icon: "🌾", color: "#fab005" },
    meadow:   { resource: "wool",  label: "Meadow",    icon: "🐑", color: "#66a80f" },
    desert:   { resource: null,    label: "Desert",    icon: "🏜️", color: "#e9d8a6" }
  };
  var RESOURCES = ["wood", "brick", "wool", "grain", "stone"];
  var RES_ICON = { wood: "🪵", brick: "🧱", wool: "🐑", grain: "🌾", stone: "🪨" };
  var COSTS = {
    road: { wood: 1, brick: 1 },
    settlement: { wood: 1, brick: 1, wool: 1, grain: 1 },
    village: { grain: 2, stone: 3 }
  };
  var SAVE_KEY = "language-island-save-v1";

  /* ---------- Development Cards (Catan-style) ----------
     The deck is defined data-first in data/cards.json under "devCards".
     DEV_FALLBACK mirrors it for games started before the data loads, or
     if the fetch fails. Deck: 8 Guardian, 4 Island Legend (VP),
     3 Trail Blazer (2 free roads), 3 Harvest Festival (2 resources),
     2 Market Day (monopoly). Cost: 1 grain + 1 wool + 1 stone. */
  var DEV_FALLBACK = {
    cost: { grain: 1, wool: 1, stone: 1 },
    types: {
      guardian: { name: "Guardian", icon: "🛡️", count: 8, text: "Take 1 resource of your choice from one opponent. Play 3 Guardians to become the Island Protector (+2 VP)." },
      victory: { name: "Island Legend", icon: "⭐", count: 4, text: "Worth 1 victory point as soon as you buy it." },
      roads: { name: "Trail Blazer", icon: "🛤️", count: 3, text: "Place 2 free roads." },
      plenty: { name: "Harvest Festival", icon: "🌾", count: 3, text: "Take any 2 resources from the bank." },
      monopoly: { name: "Market Day", icon: "🏪", count: 2, text: "Name a resource and take all of it from every other player." }
    }
  };
  function devData() { return (cards && cards.devCards) || DEV_FALLBACK; }
  function devType(t) { return devData().types[t]; }
  function devDeckList() {
    var d = devData(), list = [];
    Object.keys(d.types).forEach(function (t) {
      var i;
      for (i = 0; i < d.types[t].count; i++) list.push(t);
    });
    return shuffle(list);
  }

  /* ---------- board math (pure) ---------- */
  function axialCoords() {
    var out = [];
    for (var q = -2; q <= 2; q++) {
      for (var r = Math.max(-2, -q - 2); r <= Math.min(2, -q + 2); r++) out.push({ q: q, r: r });
    }
    return out; // 19 hexes
  }
  function hexCenter(q, r) {
    return { x: SIZE * Math.sqrt(3) * (q + r / 2), y: SIZE * 1.5 * r };
  }
  function corner(cx, cy, i) {
    var a = (Math.PI / 180) * (60 * i - 30);
    return { x: cx + SIZE * Math.cos(a), y: cy + SIZE * Math.sin(a) };
  }
  function shuffle(a) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function buildBoard() {
    for (var attempt = 0; attempt < 300; attempt++) {
      var terrains = shuffle(["forest","forest","forest","forest","mountain","mountain","mountain","clay","clay","clay","fields","fields","fields","fields","meadow","meadow","meadow","meadow","desert"]);
      var numbers = shuffle([2,3,3,4,4,5,5,6,6,8,8,9,9,10,10,11,11,12]);
      var coords = axialCoords();
      var hexes = coords.map(function (c, i) {
        var ctr = hexCenter(c.q, c.r);
        return { q: c.q, r: c.r, terrain: terrains[i], number: terrains[i] === "desert" ? null : numbers.shift(), cx: ctr.x, cy: ctr.y };
      });
      // Avoid 6/8 touching another 6/8 (fairness).
      var bad = false;
      hexes.forEach(function (h) {
        if (h.number !== 6 && h.number !== 8) return;
        [[1,0],[1,-1],[0,-1],[-1,0],[-1,1],[0,1]].forEach(function (d) {
          var n = hexes.find(function (x) { return x.q === h.q + d[0] && x.r === h.r + d[1]; });
          if (n && (n.number === 6 || n.number === 8)) bad = true;
        });
      });
      if (bad) continue;
      var vmap = {}, vertices = [], edges = {}, edgeList = [];
      hexes.forEach(function (h) {
        var ids = [];
        for (var i = 0; i < 6; i++) {
          var c = corner(h.cx, h.cy, i);
          var key = Math.round(c.x) + "," + Math.round(c.y);
          if (!(key in vmap)) { vmap[key] = vertices.length; vertices.push({ id: vertices.length, x: c.x, y: c.y, hexes: [], settlement: null }); }
          var vid = vmap[key];
          ids.push(vid);
          if (vertices[vid].hexes.indexOf(hexes.indexOf(h)) < 0) vertices[vid].hexes.push(hexes.indexOf(h));
        }
        for (var j = 0; j < 6; j++) {
          var a = ids[j], b = ids[(j + 1) % 6];
          var ek = Math.min(a, b) + "-" + Math.max(a, b);
          if (!(ek in edges)) { edges[ek] = edgeList.length; edgeList.push({ id: edgeList.length, v1: a, v2: b, road: null }); }
        }
      });
      return { hexes: hexes, vertices: vertices, edges: edgeList };
    }
    return buildBoardFallback();
  }
  function buildBoardFallback() {
    // Should never happen (300 tries); deterministic layout as a safety net.
    var terrains = ["forest","fields","meadow","mountain","clay","fields","forest","meadow","desert","clay","mountain","fields","meadow","forest","clay","fields","meadow","mountain","forest"];
    var numbers = [5,2,6,3,9,11,4,8,0,10,12,6,3,10,4,8,5,9,11];
    var coords = axialCoords();
    var hexes = coords.map(function (c, i) {
      var ctr = hexCenter(c.q, c.r);
      return { q: c.q, r: c.r, terrain: terrains[i], number: terrains[i] === "desert" ? null : numbers[i], cx: ctr.x, cy: ctr.y };
    });
    var vmap = {}, vertices = [], edges = {}, edgeList = [];
    hexes.forEach(function (h, hi) {
      var ids = [];
      for (var i = 0; i < 6; i++) {
        var c = corner(h.cx, h.cy, i);
        var key = Math.round(c.x) + "," + Math.round(c.y);
        if (!(key in vmap)) { vmap[key] = vertices.length; vertices.push({ id: vertices.length, x: c.x, y: c.y, hexes: [], settlement: null }); }
        var vid = vmap[key]; ids.push(vid);
        if (vertices[vid].hexes.indexOf(hi) < 0) vertices[vid].hexes.push(hi);
      }
      for (var j = 0; j < 6; j++) {
        var a = ids[j], b = ids[(j + 1) % 6];
        var ek = Math.min(a, b) + "-" + Math.max(a, b);
        if (!(ek in edges)) { edges[ek] = edgeList.length; edgeList.push({ id: edgeList.length, v1: a, v2: b, road: null }); }
      }
    });
    return { hexes: hexes, vertices: vertices, edges: edgeList };
  }
  function vertexNeighbors(board, vid) {
    var out = [];
    board.edges.forEach(function (e) {
      if (e.v1 === vid) out.push(e.v2);
      if (e.v2 === vid) out.push(e.v1);
    });
    return out;
  }

  /* ---------- state ---------- */
  var state = null, cards = null;
  function emptyResources() { return { wood: 0, brick: 0, wool: 0, grain: 0, stone: 0 }; }
  function newGame(config) {
    var board = buildBoard();
    var players = config.players.map(function (p, i) {
      return {
        name: p.name, avatar: p.avatar, color: p.color, levels: p.levels, isAI: !!p.isAI,
        resources: { wood: 1, brick: 1, wool: 1, grain: 1, stone: 0 },
        tokens: 0, vp: 0, tokenVP: 0, devHand: [], guardiansPlayed: 0,
        stats: { attempted: 0, completed: 0, vocab: 0, reading: 0, writing: 0, speaking: 0, quests: 0, trades: 0, tokensEarned: 0, fr: 0, en: 0 }
      };
    });
    return {
      config: config, board: board, players: players,
      turn: 0, phase: "setup", setupPlacements: 0, rolled: false, dice: [null, null],
      mode: null, log: ["Welcome, explorers! Place your first settlements."],
      usedCards: [], winner: null, createdAt: Date.now(),
      devDeck: devDeckList(), protector: null, freeRoads: 0, turnCount: 0, devPlayedTurn: -1, challengeDone: false
    };
  }
  function cur() { return state.players[state.turn]; }
  function log(msg) { state.log.unshift(msg); if (state.log.length > 40) state.log.length = 40; }
  function save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch (e) { /* storage full/blocked: game still plays */ } }
  function load() { try { var raw = localStorage.getItem(SAVE_KEY); return raw ? JSON.parse(raw) : null; } catch (e) { return null; } }
  function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) {} }

  function canAfford(p, cost) { return Object.keys(cost).every(function (k) { return p.resources[k] >= cost[k]; }); }
  function pay(p, cost) { Object.keys(cost).forEach(function (k) { p.resources[k] -= cost[k]; }); }
  function give(p, res, n) { p.resources[res] = (p.resources[res] || 0) + n; }

  /* ---------- dice & production ---------- */
  function rollDice() {
    if (state.phase !== "play" || state.rolled || state.winner) return null;
    var d1 = 1 + Math.floor(Math.random() * 6), d2 = 1 + Math.floor(Math.random() * 6);
    state.dice = [d1, d2]; state.rolled = true;
    var total = d1 + d2;
    if (total === 7) {
      log("🎲 " + cur().name + " rolled 7 — a storm! No resources. Try a Word Quest for a catch-up token.");
    } else {
      var gained = [];
      state.board.hexes.forEach(function (h, hi) {
        if (h.number !== total) return;
        var res = TERRAINS[h.terrain].resource;
        state.board.vertices.forEach(function (v) {
          if (v.hexes.indexOf(hi) < 0 || !v.settlement) return;
          var owner = state.players[v.settlement.player];
          var n = v.settlement.village ? 2 : 1;
          give(owner, res, n);
          gained.push(owner.name + " +" + n + " " + res);
        });
      });
      log("🎲 " + cur().name + " rolled " + d1 + " + " + d2 + " = " + total + (gained.length ? " — " + gained.join(", ") : " — nobody collects."));
    }
    save(); render();
    return total;
  }

  /* ---------- building ---------- */
  function vertexFree(vid) { return !state.board.vertices[vid].settlement; }
  function vertexHasNeighborSettlement(vid) {
    return vertexNeighbors(state.board, vid).some(function (n) { return state.board.vertices[n].settlement; });
  }
  function vertexConnected(vid, pi) {
    // Adjacent (via an edge) to one of the player's settlements or roads.
    return state.board.edges.some(function (e) {
      var touches = (e.v1 === vid || e.v2 === vid);
      if (!touches) return false;
      var other = e.v1 === vid ? e.v2 : e.v1;
      if (state.board.vertices[other].settlement && state.board.vertices[other].settlement.player === pi) return true;
      if (e.road === pi) return true;
      return false;
    });
  }
  function canPlaceSettlement(vid, pi) {
    if (!vertexFree(vid) || vertexHasNeighborSettlement(vid)) return false;
    if (state.phase === "setup") return true;
    return vertexConnected(vid, pi);
  }
  function placeSettlement(vid, pi, free) {
    var p = state.players[pi];
    if (!free) {
      if (!canAfford(p, COSTS.settlement)) return "You need 1 wood, 1 brick, 1 wool and 1 grain.";
      pay(p, COSTS.settlement);
    }
    state.board.vertices[vid].settlement = { player: pi, village: false };
    p.vp += 1;
    log("🏠 " + p.name + " built a settlement (+1 VP).");
    if (state.phase === "setup") {
      state.setupPlacements++;
      var total = state.players.length * 2;
      if (state.setupPlacements >= total) {
        state.phase = "play";
        state.turn = 0;
        log("All settlements placed — " + state.players[0].name + ", roll the dice to start!");
      } else {
        state.turn = (state.turn + 1) % state.players.length;
        log("Now placing: " + cur().name + " — tap a glowing dot to place your settlement.");
        scheduleAI();
      }
    }
    checkWin(); save(); render();
    return null;
  }
  function canPlaceRoad(eid, pi) {
    var e = state.board.edges[eid];
    if (e.road !== null) return false;
    // Must touch the player's settlement or road.
    return state.board.edges.some(function (x) {
      if (x.road !== pi && !(state.board.vertices[x.v1].settlement && state.board.vertices[x.v1].settlement.player === pi) && !(state.board.vertices[x.v2].settlement && state.board.vertices[x.v2].settlement.player === pi)) return false;
      return x.v1 === e.v1 || x.v1 === e.v2 || x.v2 === e.v1 || x.v2 === e.v2;
    }) || [e.v1, e.v2].some(function (v) { return state.board.vertices[v].settlement && state.board.vertices[v].settlement.player === pi; });
  }
  function placeRoad(eid, pi, free) {
    var p = state.players[pi];
    if (!free) {
      if (!canAfford(p, COSTS.road)) return "You need 1 wood and 1 brick.";
      pay(p, COSTS.road);
    } else if (state.freeRoads > 0) {
      state.freeRoads -= 1;
    }
    state.board.edges[eid].road = pi;
    log("🛤️ " + p.name + " built a road" + (free ? " (free — Trail Blazer)." : "."));
    save(); render();
    return null;
  }
  function upgradeSettlement(vid, pi) {
    var v = state.board.vertices[vid];
    if (!v.settlement || v.settlement.player !== pi || v.settlement.village) return "Pick one of your own settlements.";
    var p = state.players[pi];
    if (!canAfford(p, COSTS.village)) return "You need 2 grain and 3 stone.";
    pay(p, COSTS.village);
    v.settlement.village = true;
    p.vp += 1;
    log("🏰 " + p.name + " upgraded to a Village Center (+1 VP, double resources).");
    checkWin(); save(); render();
    return null;
  }

  /* ---------- trading & tokens ---------- */
  function bankTrade(giveRes, getRes) {
    var p = cur();
    if (p.resources[giveRes] < 4) return "You need 4 " + giveRes + " for a bank trade.";
    p.resources[giveRes] -= 4; give(p, getRes, 1);
    log("🏦 " + p.name + " traded 4 " + giveRes + " for 1 " + getRes + " at the bank.");
    save(); render();
    return null;
  }
  function playerTrade(toPi, giveRes, giveN, getRes, getN) {
    var p = cur(), other = state.players[toPi];
    if (p.resources[giveRes] < giveN) return "You do not have that much " + giveRes + ".";
    if (other.resources[getRes] < getN) return other.name + " does not have that much " + getRes + ".";
    p.resources[giveRes] -= giveN; give(other, giveRes, giveN);
    other.resources[getRes] -= getN; give(p, getRes, getN);
    p.stats.trades++; other.stats.trades++;
    log("🤝 " + p.name + " traded " + giveN + " " + giveRes + " to " + other.name + " for " + getN + " " + getRes + ".");
    save(); render();
    return null;
  }
  function spendToken(kind, res) {
    var p = cur();
    if (kind === "resource") {
      if (p.tokens < 1) return "You need 1 Language Token.";
      p.tokens -= 1; give(p, res, 1);
      log("🪙 " + p.name + " spent 1 token for 1 " + res + ".");
    } else if (kind === "vp") {
      if (p.tokens < 4) return "You need 4 Language Tokens.";
      if (p.tokenVP >= 2) return "You already earned the maximum 2 bonus victory points from tokens.";
      p.tokens -= 4; p.tokenVP += 1; p.vp += 1;
      log("⭐ " + p.name + " spent 4 tokens for a bonus victory point!");
      checkWin();
    }
    save(); render();
    return null;
  }

  /* ---------- Development Cards ---------- */
  function buyDevCard(pi) {
    if (pi === undefined) pi = state.turn;
    var p = state.players[pi];
    if (state.phase !== "play" || state.winner) return "You can only buy Development Cards during your turn.";
    if (pi !== state.turn) return "It is not your turn.";
    if (!state.devDeck || !state.devDeck.length) return "The Development Card deck is empty.";
    var cost = devData().cost;
    if (!canAfford(p, cost)) return "You need 1 grain, 1 wool and 1 stone.";
    pay(p, cost);
    var type = state.devDeck.pop();
    p.devHand.push({ type: type, turnBought: state.turnCount });
    if (type === "victory") {
      p.vp += 1;
      log("🎴 " + p.name + " bought an Island Legend — a Development Card worth 1 victory point!");
      checkWin();
    } else {
      log("🎴 " + p.name + " bought a Development Card (" + devType(type).name + ").");
    }
    save(); render();
    return null;
  }
  function updateProtector() {
    // Island Protector (Largest Army): +2 VP for the player with the most
    // Guardians played, once someone reaches 3. The title moves when
    // another player passes the holder's Guardian count (ties stay put).
    var best = null, bestN = 2;
    state.players.forEach(function (p, i) {
      if (p.guardiansPlayed > bestN) { bestN = p.guardiansPlayed; best = i; }
    });
    if (best === state.protector) return;
    var old = state.protector;
    if (old !== null && old !== undefined) {
      state.players[old].vp -= 2;
      log("🛡️ " + state.players[old].name + " lost the Island Protector title.");
    }
    state.protector = best;
    if (best !== null) {
      state.players[best].vp += 2;
      log("🛡️ " + state.players[best].name + " is the Island Protector with " + bestN + " Guardians (+2 VP)!");
      checkWin();
    }
  }
  function playDevCard(pi, handIndex, opts) {
    if (pi === undefined) pi = state.turn;
    var p = state.players[pi];
    if (state.phase !== "play" || state.winner) return "You can only play Development Cards during your turn.";
    if (pi !== state.turn) return "It is not your turn.";
    var card = p.devHand[handIndex];
    if (!card) return "You do not have that card.";
    if (card.type === "victory") return "Island Legend cards already gave you their point when you bought them.";
    if (card.turnBought >= state.turnCount) return "You cannot play a card on the turn you bought it — wait until your next turn.";
    if (state.devPlayedTurn === state.turnCount) return "You can only play one Development Card per turn.";
    opts = opts || {};
    if (card.type === "guardian") {
      var opp = state.players[opts.opponent];
      if (!opp || opts.opponent === pi) return "Pick another player to take a resource from.";
      if (!opts.resource || !opp.resources[opts.resource]) return opp.name + " has no " + (opts.resource || "of that resource") + ".";
      opp.resources[opts.resource] -= 1;
      give(p, opts.resource, 1);
      p.guardiansPlayed += 1;
      log("🛡️ " + p.name + " played a Guardian and took 1 " + opts.resource + " from " + opp.name + ".");
      updateProtector();
    } else if (card.type === "roads") {
      state.freeRoads += 2;
      state.mode = "build-road";
      log("🛤️ " + p.name + " played Trail Blazer — place 2 free roads!");
    } else if (card.type === "plenty") {
      var r1 = opts.resources && opts.resources[0], r2 = opts.resources && opts.resources[1];
      if (!r1 || !r2) return "Pick two resources.";
      give(p, r1, 1); give(p, r2, 1);
      log("🌾 " + p.name + " played Harvest Festival and took 1 " + r1 + " and 1 " + r2 + " from the bank.");
    } else if (card.type === "monopoly") {
      if (!opts.resource) return "Pick a resource.";
      var total = 0;
      state.players.forEach(function (q, qi) {
        if (qi === pi) return;
        total += q.resources[opts.resource] || 0;
        q.resources[opts.resource] = 0;
      });
      give(p, opts.resource, total);
      log("🏪 " + p.name + " played Market Day and took all " + total + " " + opts.resource + " from everyone!");
    } else {
      return "Unknown Development Card.";
    }
    p.devHand.splice(handIndex, 1);
    state.devPlayedTurn = state.turnCount;
    save(); render();
    return null;
  }

  /* ---------- challenges ---------- */
  function langForPlayer(p, category) {
    var mode = state.config.langMode;
    if (mode === "fr") return "fr";
    if (mode === "en") return "en";
    return Math.random() < 0.5 ? "fr" : "en"; // mixed
  }
  function levelForPlayer(p, lang, category) {
    var key = (lang === "fr" ? "fr" : "en") + (category === "vocabulary" ? "Vocab" : category === "reading" ? "Reading" : category === "writing" ? "Writing" : category === "conjugation" ? "Conj" : "Vocab");
    // Older saves have no conjugation level — fall back to the vocabulary level.
    var v = (p.levels && p.levels[key]) || (p.levels && p.levels[(lang === "fr" ? "fr" : "en") + "Vocab"]);
    return v || 2;
  }
  function drawCard(category, topic) {
    var p = cur();
    var lang = category === "quests" ? null : langForPlayer(p, category);
    // The data file keys vocabulary cards under "vocab", not "vocabulary"
    // — using cards["vocabulary"] returned undefined and Word Quest died.
    var key = category === "vocabulary" ? "vocab" : category;
    var pool = (cards && cards[key]) || [];
    if (category === "vocabulary" && topic) pool = pool.filter(function (c) { return c.topic === topic; });
    var level = lang ? levelForPlayer(p, lang, category) : 2;
    var unused = pool.filter(function (c) { return state.usedCards.indexOf(c.id) < 0; });
    var pick = function (list) { return list.length ? list[Math.floor(Math.random() * list.length)] : null; };
    var card = pick(unused.filter(function (c) { return (!lang || c.lang === lang) && c.level === level; }))
      || pick(unused.filter(function (c) { return !lang || c.lang === lang; }))
      || pick(unused)
      || pick(pool.filter(function (c) { return (!lang || c.lang === lang) && c.level === level; }))
      || pick(pool);
    if (card) state.usedCards.push(card.id);
    return card;
  }
  function awardTokens(n, category, lang) {
    // Grants tokens only — question stats are counted separately in
    // recordQuestion, once per resolved question in a run.
    var p = cur();
    var bonus = state.config.gameMode === "adventure" ? 1 : 0;
    var total = n + bonus;
    p.tokens += total;
    p.stats.tokensEarned += total;
    log("🪙 " + p.name + " earned " + total + " Language Token" + (total > 1 ? "s" : "") + "!");
    save(); render();
  }
  function recordAttempt() { cur().stats.attempted++; save(); }

  function checkWin() {
    var target = state.config.vpTarget || 10;
    var w = state.players.find(function (p) { return p.vp >= target; });
    if (w) { state.winner = w.name; log("🏆 " + w.name + " reached " + target + " victory points and wins the game!"); }
  }
  function endTurn() {
    if (state.phase !== "play" || state.winner) return;
    state.turn = (state.turn + 1) % state.players.length;
    state.turnCount = (state.turnCount || 0) + 1;
    state.freeRoads = 0; // unplaced Trail Blazer roads expire at end of turn
    state.challengeDone = false; // a new turn brings a fresh challenge
    state.rolled = false; state.dice = [null, null]; state.mode = null;
    log("➡️ " + cur().name + ", it is your turn — roll the dice!");
    save(); render();
    scheduleAI();
  }

  /* ---------- computer players (Solo mode) ----------
     The computer plays the board game — it rolls, collects, builds and
     trades with the bank — but it never does language challenges, so it
     never earns Language Tokens. Tokens are the human player's edge:
     that is the point of the game. */
  var aiTimer = null;
  function hexProb(n) { return n ? (6 - Math.abs(7 - n)) / 36 : 0; }
  function vertexScore(vid) {
    var total = 0;
    state.board.vertices[vid].hexes.forEach(function (hi) { total += hexProb(state.board.hexes[hi].number); });
    return total;
  }
  function aiBestVertex(pi) {
    var best = null, bestScore = -1;
    state.board.vertices.forEach(function (v) {
      if (!canPlaceSettlement(v.id, pi)) return;
      var s = vertexScore(v.id) + Math.random() * 0.01;
      if (s > bestScore) { bestScore = s; best = v.id; }
    });
    return best;
  }
  function aiBestEdge(pi) {
    var best = null, bestScore = -1;
    state.board.edges.forEach(function (e) {
      if (!canPlaceRoad(e.id, pi)) return;
      var s = vertexScore(e.v1) + vertexScore(e.v2) + Math.random() * 0.01;
      if (s > bestScore) { bestScore = s; best = e.id; }
    });
    return best;
  }
  function aiTryBuild(pi) {
    var p = state.players[pi];
    // New settlements need a road connection two edges out (a vertex next
    // to your settlement is blocked by the distance rule), so if no
    // settlement spot is reachable yet, build a road first — upgrading
    // instead would leave the computer stuck with nowhere to expand.
    if (canAfford(p, COSTS.settlement)) {
      var vid = aiBestVertex(pi);
      if (vid !== null) { placeSettlement(vid, pi, false); return true; }
    }
    if (canAfford(p, COSTS.road)) {
      var eid = aiBestEdge(pi);
      if (eid !== null) { placeRoad(eid, pi); return true; }
    }
    if (canAfford(p, COSTS.village)) {
      var mine = state.board.vertices.filter(function (v) { return v.settlement && v.settlement.player === pi && !v.settlement.village; });
      if (mine.length) {
        mine.sort(function (a, b) { return vertexScore(b.id) - vertexScore(a.id); });
        upgradeSettlement(mine[0].id, pi);
        return true;
      }
    }
    return false;
  }
  function aiBankTrade(pi) {
    var p = state.players[pi];
    var targets = [COSTS.settlement, COSTS.village];
    for (var t = 0; t < targets.length; t++) {
      var cost = targets[t];
      var missing = Object.keys(cost).filter(function (k) { return p.resources[k] < cost[k]; });
      if (missing.length !== 1) continue;
      var need = cost[missing[0]] - p.resources[missing[0]];
      if (need > 2) continue;
      var giveRes = null;
      RESOURCES.forEach(function (r) {
        if (r !== missing[0] && p.resources[r] >= 4) giveRes = r;
      });
      if (!giveRes) continue;
      var err = bankTrade(giveRes, missing[0]);
      if (!err) return true;
    }
    return false;
  }
  function scheduleAI() {
    if (aiTimer) clearTimeout(aiTimer);
    aiTimer = null;
    if (!state || state.winner) return;
    var p = cur();
    if (p && p.isAI) aiTimer = setTimeout(aiTurn, 900);
  }
  function aiTurn() {
    aiTimer = null;
    if (!state || state.winner) return;
    var pi = state.turn, p = state.players[pi];
    if (!p.isAI) return;
    if (state.phase === "setup") {
      var vid = aiBestVertex(pi);
      if (vid !== null) placeSettlement(vid, pi, true);
      scheduleAI();
      return;
    }
    if (!state.rolled) {
      rollDice();
      setTimeout(aiAfterRoll, 900);
    } else {
      aiAfterRoll();
    }
  }
  function aiNeed(pi) {
    // Resources the computer is short on for its next build goal.
    var p = state.players[pi];
    var goals = [COSTS.settlement, COSTS.village, COSTS.road];
    for (var g = 0; g < goals.length; g++) {
      var missing = [];
      Object.keys(goals[g]).forEach(function (r) { if (p.resources[r] < goals[g][r]) missing.push(r); });
      if (missing.length) return missing;
    }
    return [];
  }
  function aiDevCards(pi) {
    // Normal difficulty only — Easy never buys Development Cards.
    var p = state.players[pi];
    if (state.config.aiDifficulty === "easy") return;
    if (state.devDeck && state.devDeck.length && canAfford(p, devData().cost)) buyDevCard(pi);
    for (var i = 0; i < p.devHand.length; i++) {
      var c = p.devHand[i];
      if (c.type === "victory") continue; // already paid out when bought
      if (c.turnBought >= state.turnCount) continue; // not on the turn it was bought
      if (state.devPlayedTurn === state.turnCount) return; // one per turn
      if (c.type === "plenty") {
        var need = aiNeed(pi);
        playDevCard(pi, i, { resources: [need[0] || "wood", need[1] || need[0] || "grain"] });
        return;
      }
      if (c.type === "roads") {
        playDevCard(pi, i, {});
        for (var n = 0; n < 2; n++) {
          var eid = aiBestEdge(pi);
          if (eid === null) break;
          placeRoad(eid, pi, true);
        }
        state.mode = null; state.freeRoads = 0;
        render();
        return;
      }
      if (c.type === "guardian") {
        var want = aiNeed(pi)[0], bestOpp = -1, bestAmt = 0;
        state.players.forEach(function (q, qi) {
          if (qi === pi) return;
          if (want && q.resources[want] > bestAmt) { bestAmt = q.resources[want]; bestOpp = qi; }
        });
        if (bestOpp >= 0) { playDevCard(pi, i, { opponent: bestOpp, resource: want }); return; }
        var rich = -1, richTotal = 0;
        state.players.forEach(function (q, qi) {
          if (qi === pi) return;
          var tot = 0;
          RESOURCES.forEach(function (r) { tot += q.resources[r]; });
          if (tot > richTotal) { richTotal = tot; rich = qi; }
        });
        if (rich >= 0 && richTotal > 0) {
          var res = null;
          RESOURCES.forEach(function (r) { if (!res && state.players[rich].resources[r] > 0) res = r; });
          if (res) playDevCard(pi, i, { opponent: rich, resource: res });
        }
        return;
      }
      if (c.type === "monopoly") {
        var need3 = aiNeed(pi), monoRes = null, monoGain = 0;
        RESOURCES.forEach(function (r) {
          if (need3.indexOf(r) < 0) return;
          var tot = 0;
          state.players.forEach(function (q, qi) { if (qi !== pi) tot += q.resources[r]; });
          if (tot >= 2 && tot > monoGain) { monoGain = tot; monoRes = r; }
        });
        if (monoRes) playDevCard(pi, i, { resource: monoRes });
        return;
      }
    }
  }
  function aiAfterRoll() {
    if (!state || state.winner) return;
    var pi = state.turn, p = state.players[pi];
    if (!p.isAI) return;
    if (state.config.aiDifficulty !== "easy") aiBankTrade(pi);
    aiDevCards(pi);
    if (aiTryBuild(pi)) aiTryBuild(pi);
    log("🤖 " + p.name + " skips the language challenge and ends the turn.");
    setTimeout(function () { endTurn(); }, 900);
  }

  /* ---------- rendering ---------- */
  var SVG_W = 640, SVG_H = 560, OX = 320, OY = 280;
  function hexPoints(cx, cy) {
    var pts = [];
    for (var i = 0; i < 6; i++) { var c = corner(cx, cy, i); pts.push((OX + c.x) + "," + (OY + c.y)); }
    return pts.join(" ");
  }
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  function renderBoard() {
    var svg = document.getElementById("board-svg");
    if (!svg) return;
    var s = "";
    state.board.hexes.forEach(function (h, hi) {
      var t = TERRAINS[h.terrain];
      s += '<polygon points="' + hexPoints(h.cx, h.cy) + '" fill="' + t.color + '" stroke="#fff" stroke-width="3" data-hex="' + hi + '"/>';
      s += '<text x="' + (OX + h.cx) + '" y="' + (OY + h.cy - 6) + '" text-anchor="middle" font-size="26">' + t.icon + '</text>';
      if (h.number) {
        var hot = h.number === 6 || h.number === 8;
        s += '<circle cx="' + (OX + h.cx) + '" cy="' + (OY + h.cy + 22) + '" r="15" fill="#fff" stroke="#94a3b8"/>';
        s += '<text x="' + (OX + h.cx) + '" y="' + (OY + h.cy + 28) + '" text-anchor="middle" font-size="17" font-weight="700" fill="' + (hot ? "#e03131" : "#334155") + '">' + h.number + '</text>';
      }
    });
    // Roads under settlements.
    state.board.edges.forEach(function (e) {
      if (e.road === null) return;
      var a = state.board.vertices[e.v1], b = state.board.vertices[e.v2];
      var col = state.players[e.road].color;
      s += '<line x1="' + (OX + a.x) + '" y1="' + (OY + a.y) + '" x2="' + (OX + b.x) + '" y2="' + (OY + b.y) + '" stroke="' + col + '" stroke-width="8" stroke-linecap="round"/>';
    });
    // Clickable edges in road mode.
    if (state.mode === "build-road") {
      state.board.edges.forEach(function (e) {
        if (e.road !== null) return;
        var a = state.board.vertices[e.v1], b = state.board.vertices[e.v2];
        var ok = canPlaceRoad(e.id, state.turn);
        s += '<line class="edge-pick ' + (ok ? "ok" : "no") + '" data-edge="' + e.id + '" x1="' + (OX + a.x) + '" y1="' + (OY + a.y) + '" x2="' + (OX + b.x) + '" y2="' + (OY + b.y) + '"/>';
      });
    }
    // Settlements.
    state.board.vertices.forEach(function (v) {
      var x = OX + v.x, y = OY + v.y;
      if (v.settlement) {
        var col = state.players[v.settlement.player].color;
        var big = v.settlement.village;
        var r = big ? 15 : 12;
        s += '<g data-vertex="' + v.id + '"><circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + col + '" stroke="#fff" stroke-width="2.5"/>';
        s += '<text x="' + x + '" y="' + (y + 5) + '" text-anchor="middle" font-size="14">' + (big ? "🏰" : "🏠") + '</text></g>';
      } else if (state.mode === "place-settlement" || state.mode === "build-settlement") {
        var ok = canPlaceSettlement(v.id, state.turn);
        // Big invisible hit area around the visible dot: two playtests
        // found small dots made first clicks miss. The halo is invisible
        // but catches taps near the dot; the visible dot stays r=14.
        if (ok) s += '<circle class="vertex-hit" data-vertex="' + v.id + '" cx="' + x + '" cy="' + y + '" r="22" fill="rgba(0,0,0,0)"/>' +
          '<circle class="vertex-pick ok" data-vertex="' + v.id + '" cx="' + x + '" cy="' + y + '" r="14"/>';
      } else if (state.mode === "upgrade") {
        if (v.settlement && v.settlement.player === state.turn && !v.settlement.village) {
          s += '<circle class="vertex-hit" data-vertex="' + v.id + '" cx="' + x + '" cy="' + y + '" r="22" fill="rgba(0,0,0,0)"/>' +
            '<circle class="vertex-pick ok" data-vertex="' + v.id + '" cx="' + x + '" cy="' + y + '" r="15"/>';
        }
      }
    });
    svg.innerHTML = s;
    svg.querySelectorAll("[data-vertex]").forEach(function (el) {
      el.addEventListener("click", function () { onVertexClick(parseInt(el.getAttribute("data-vertex"), 10)); });
    });
    svg.querySelectorAll("[data-edge]").forEach(function (el) {
      el.addEventListener("click", function () { onEdgeClick(parseInt(el.getAttribute("data-edge"), 10)); });
    });
  }
  function onVertexClick(vid) {
    if (state.winner) return;
    if (state.mode === "place-settlement" || state.mode === "build-settlement") {
      if (!canPlaceSettlement(vid, state.turn)) { toast("That spot is not available — settlements need space and a road connection."); return; }
      var err = placeSettlement(vid, state.turn, state.phase === "setup");
      // During setup every player places two settlements, so keep placement
      // mode on until setup is over — clearing it here left player 2 with
      // no glowing dots to tap. After the last placement phase is "play",
      // so the mode clears then.
      if (err) toast(err); else if (state.phase !== "setup") state.mode = null;
    } else if (state.mode === "upgrade") {
      var err2 = upgradeSettlement(vid, state.turn);
      if (err2) toast(err2); else state.mode = null;
    }
  }
  function onEdgeClick(eid) {
    if (state.mode !== "build-road" || state.winner) return;
    if (!canPlaceRoad(eid, state.turn)) { toast("Roads must connect to your settlements or roads."); return; }
    var free = state.freeRoads > 0;
    var err = placeRoad(eid, state.turn, free);
    if (err) { toast(err); return; }
    // Trail Blazer: stay in road mode until both free roads are placed.
    if (state.freeRoads > 0) {
      render();
      toast("One free road left — tap another glowing edge.");
    } else {
      state.mode = null;
    }
  }
  function toast(msg) {
    var el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg; el.classList.add("show");
    setTimeout(function () { el.classList.remove("show"); }, 3200);
  }
  function render() {
    if (!state) return;
    // Setup must always offer placement dots, including for a saved game
    // whose stored mode was cleared by the old bug (player 2's turn).
    if (state.phase === "setup" && !state.winner) state.mode = "place-settlement";
    renderBoard();
    var p = cur();
    document.querySelectorAll(".player-card").forEach(function (el, i) {
      var pl = state.players[i];
      el.classList.toggle("active", i === state.turn && !state.winner);
      el.querySelector(".pc-name").textContent = pl.avatar + " " + pl.name;
      el.querySelector(".pc-vp").textContent = "⭐ " + pl.vp + " VP";
      el.querySelector(".pc-tokens").textContent = "🪙 " + pl.tokens + " tokens";
      el.querySelector(".pc-dev").textContent = "🎴 " + (pl.devHand ? pl.devHand.length : 0) + " card" + ((pl.devHand ? pl.devHand.length : 0) === 1 ? "" : "s") + (state.protector === i ? " · 🛡️ Island Protector" : "");
      el.querySelector(".pc-res").innerHTML = RESOURCES.map(function (r) { return RES_ICON[r] + " " + pl.resources[r]; }).join(" · ");
    });
    var turnEl = document.getElementById("turn-banner");
    if (turnEl) {
      turnEl.textContent = state.winner ? "🏆 " + state.winner + " wins the island!"
        : state.phase === "setup" ? "🏝️ Setup: " + p.name + ", place your settlement on a glowing dot."
        : "🎲 " + p.name + "'s turn" + (state.rolled ? " — rolled " + state.dice[0] + " + " + state.dice[1] + " = " + (state.dice[0] + state.dice[1]) : " — roll the dice!");
      turnEl.style.background = p.color;
    }
    var rollBtn = document.getElementById("btn-roll");
    if (rollBtn) rollBtn.disabled = state.phase !== "play" || state.rolled || !!state.winner;
    ["btn-challenge", "btn-trade", "btn-build", "btn-tokens", "btn-dev", "btn-end"].forEach(function (id) {
      var b = document.getElementById(id);
      if (b) b.disabled = state.phase !== "play" || !!state.winner || (id === "btn-challenge" && (!state.rolled || state.challengeDone)) || !!(cur() && cur().isAI);
    });
    if (rollBtn) rollBtn.disabled = rollBtn.disabled || !!(cur() && cur().isAI);
    // The note under the Challenge button must say what is true right now:
    // after a run it used to keep saying "roll the dice first", which was
    // stale once the turn's challenge was done.
    var noteEl = document.getElementById("challenge-note");
    if (noteEl) {
      noteEl.textContent = state.winner ? "" : state.phase !== "play" ? "One challenge per turn: 5 questions earns 1 token. Finish it before you end your turn."
        : !state.rolled ? "Roll the dice first — then this lights up. One challenge per turn: 5 questions earns 1 token."
        : state.challengeDone ? "✅ Challenge done for this turn — one per turn. Come back next turn!"
        : "One challenge per turn: 5 questions earns 1 token. Finish it before you end your turn.";
    }
    var logEl = document.getElementById("game-log");
    if (logEl) logEl.innerHTML = state.log.slice(0, 8).map(function (m) { return "<div>• " + esc(m) + "</div>"; }).join("");
    var diceEl = document.getElementById("dice-face");
    if (diceEl) diceEl.textContent = state.dice[0] ? "🎲 " + state.dice[0] + " + " + state.dice[1] + " = " + (state.dice[0] + state.dice[1]) : "🎲 —";
    if (state.winner) showEnd();
  }

  /* ---------- modals ---------- */
  function openModal(html) {
    var m = document.getElementById("modal");
    document.getElementById("modal-body").innerHTML = html;
    m.classList.add("show");
  }
  function closeModal() { document.getElementById("modal").classList.remove("show"); }

  function showChallengeMenu() {
    if (!state.rolled) { toast("Roll the dice first!"); return; }
    if (state.challengeDone) { toast("You already did your language challenge this turn — one per turn!"); return; }
    // High Stakes is an opt-in wager on the free run: stake 2 tokens,
    // all 5 right first try wins 5. It is offered only with 2+ tokens
    // and never applies to Mystery Quest (already bought with tokens).
    var wagerOn = false;
    var canWager = cur().tokens >= 2;
    openModal(
      '<h2>Choose your adventure!</h2><p>One challenge per turn — five questions earns one token. Hints are always free.</p>' +
      '<button class="btn" id="high-stakes-toggle">⚡ High Stakes: OFF</button>' +
      '<p class="hint-line" id="high-stakes-note">' + (canWager ? "Stake 2 tokens before you start: get all 5 right first try and win 5 tokens instead of 1. One wrong answer and the 2 staked tokens are gone." : "High Stakes: stake 2 tokens, get all 5 right first try, win 5! You need 2 tokens to stake — you have " + cur().tokens + " right now.") + '</p>' +
      '<div class="choice-grid">' +
      '<button class="choice" data-cat="vocabulary">🟢 Word Quest<br><small>Vocabulary by topic · 5 questions · 1 token</small></button>' +
      '<button class="choice" data-cat="conjugation">🟠 Conjugation Corner<br><small>Verb forms · 5 questions · 1 token</small></button>' +
      '<button class="choice" data-cat="reading">🔵 Reading Detective<br><small>Reading · 5 questions · 1 token</small></button>' +
      '<button class="choice" data-cat="writing">🟡 Writing Workshop<br><small>Writing · 5 questions · 1 token</small></button>' +
      '<button class="choice" data-cat="speaking">🟣 Speak &amp; Trade<br><small>Speaking · 5 questions · 1 token</small></button>' +
      '<button class="choice" data-cat="quests">⭐ Mystery Quest<br><small>A bigger mission · 5 questions · 1 token</small></button>' +
      '<button class="choice" data-cat="skip">⏭️ Skip this turn<br><small>No penalty — the island waits.</small></button></div>' +
      '<button class="btn ghost" id="modal-close">Back to the board</button>');
    var toggle = document.getElementById("high-stakes-toggle");
    if (toggle) toggle.disabled = !canWager;
    if (toggle) toggle.addEventListener("click", function () {
      wagerOn = !wagerOn;
      toggle.textContent = wagerOn ? "⚡ High Stakes: ON — win 5 tokens!" : "⚡ High Stakes: OFF";
      var note = document.getElementById("high-stakes-note");
      if (note) note.textContent = wagerOn ? "⚡ High Stakes is ON — pick a free challenge below. All 5 right first try wins 5 tokens; one wrong answer and your 2 staked tokens are gone. Mystery Quest cannot be wagered." : "Stake 2 tokens before you start: get all 5 right first try and win 5 tokens instead of 1. One wrong answer and the 2 staked tokens are gone.";
      var questBtn = document.querySelector('#modal-body .choice[data-cat="quests"]');
      if (questBtn) questBtn.disabled = wagerOn;
    });
    document.querySelectorAll("#modal-body .choice").forEach(function (b) {
      b.addEventListener("click", function () {
        if (b.getAttribute("data-cat") === "skip") { closeModal(); log(cur().name + " skipped the language challenge — no penalty."); render(); return; }
        if (b.getAttribute("data-cat") === "vocabulary") { showTopicPicker(wagerOn); return; }
        if (b.getAttribute("data-cat") === "quests") {
          if (wagerOn) { toast("High Stakes doesn't apply to Mystery Quest — pick a free challenge to wager on."); return; }
          showChallenge("quests");
          return;
        }
        var err = showChallenge(b.getAttribute("data-cat"), null, false, wagerOn);
        if (err) toast(err);
      });
    });
    document.getElementById("modal-close").addEventListener("click", closeModal);
  }
  var TOPIC_LABELS = { body: "🧍 Body", verbs: "🏃 Verbs", grocery: "🛒 Food & grocery", animals: "🐶 Animals", home: "🏠 Home", school: "🎒 School", nature: "🌳 Nature", clothes: "👕 Clothes", "word-study": "🔤 Word Study" };
  function showTopicPicker(wagered) {
    var counts = {};
    (cards.vocab || []).forEach(function (c) { if (c.topic) counts[c.topic] = (counts[c.topic] || 0) + 1; });
    var topics = Object.keys(TOPIC_LABELS).filter(function (t) { return counts[t]; });
    var btns = '<button class="choice" data-topic="">🎲 Any topic<br><small>Mix of everything</small></button>' +
      topics.map(function (t) { return '<button class="choice" data-topic="' + t + '">' + TOPIC_LABELS[t] + '<br><small>' + counts[t] + ' words</small></button>'; }).join("");
    openModal('<h2>Word Quest — pick a topic</h2><p>Which words do you want to practise?</p><div class="choice-grid">' + btns + '</div><button class="btn ghost" id="modal-close">Back</button>');
    document.getElementById("modal-close").addEventListener("click", closeModal);
    document.querySelectorAll("#modal-body .choice").forEach(function (b) {
      b.addEventListener("click", function () {
        var err = showChallenge("vocabulary", b.getAttribute("data-topic") || null, false, wagered);
        if (err) toast(err);
      });
    });
  }
  /* ---------- language challenges: one run per turn ----------
     A challenge is a run of 5 questions of one category; finishing the
     run earns exactly 1 Language Token (+1 in Language Adventure mode).
     The once-per-turn opportunity (state.challengeDone) is only used up
     when a run finishes — stopping early or skipping the menu leaves it
     open. A Mystery Quest bought with 2 tokens is a separate, paid run
     and does not use up the turn's challenge.
     High Stakes: before a free run the player may stake 2 tokens —
     all 5 right first try wins 5 tokens (+1 in Adventure mode), any
     first-try wrong loses the stake (the run still finishes, for 0).
     Stopping a wagered run early refunds the stake. */
  var CHALLENGE_RUN_LENGTH = 5;
  var challengeRun = null; // { category, topic, bought, wagered, perfect, firstBreak, q, answered, card, lang }
  function challengeTitle(category) {
    return category === "vocabulary" ? "Word Quest" : category === "conjugation" ? "Conjugation Corner" : category === "reading" ? "Reading Detective" : category === "writing" ? "Writing Workshop" : category === "speaking" ? "Speak & Trade" : "Mystery Quest";
  }
  function recordQuestion(category, lang) {
    // One question resolved (answered, or shown after two wrong tries).
    // Stats count questions; tokens are awarded once, when the run ends.
    var p = cur();
    p.stats.completed++;
    if (category === "vocabulary") p.stats.vocab++;
    if (category === "conjugation") p.stats.conjugation = (p.stats.conjugation || 0) + 1;
    if (category === "reading") p.stats.reading++;
    if (category === "writing") p.stats.writing++;
    if (category === "speaking") p.stats.speaking++;
    if (category === "quests") p.stats.quests++;
    if (lang === "fr") p.stats.fr++;
    if (lang === "en") p.stats.en++;
  }
  function showChallenge(category, topic, bought, wagered) {
    // High Stakes: the 2-token stake is taken when a wagered run starts
    // (free challenges only — never on a token-bought Mystery Quest).
    var p = cur();
    wagered = !!wagered && !bought && category !== "quests";
    if (wagered && p.tokens < 2) return "You need 2 Language Tokens to stake on High Stakes.";
    challengeRun = { category: category, topic: topic || null, bought: !!bought, wagered: wagered, perfect: true, firstBreak: null, q: 0, answered: 0, card: null, lang: null };
    if (wagered) {
      p.tokens -= 2;
      log("⚡ " + p.name + " staked 2 Language Tokens on High Stakes — all 5 right first try wins 5!");
      save(); render();
    }
    showChallengeQuestion();
    return null;
  }
  function abandonChallengeRun() {
    // Stopping early costs nothing and does not use up the turn's
    // challenge — the player can start a fresh run instead. A wagered
    // run refunds its 2 staked tokens.
    var run = challengeRun;
    challengeRun = null;
    if (run && run.wagered) {
      cur().tokens += 2;
      log("⚡ " + cur().name + " stopped the High Stakes run — the 2 staked tokens are refunded.");
      save();
    }
    closeModal();
    render();
  }
  function showChallengeQuestion() {
    var run = challengeRun;
    if (!run) return;
    if (run.q >= CHALLENGE_RUN_LENGTH) { finishChallengeRun(); return; }
    var card = drawCard(run.category, run.topic);
    if (!card) { finishChallengeRun(); return; } // question deck ran dry
    run.card = card;
    run.lang = card.lang;
    recordAttempt();
    renderChallengeQuestion();
  }
  function renderChallengeQuestion() {
    var run = challengeRun;
    if (!run || !run.card) return;
    var card = run.card;
    // Mystery Quest cards are mixed: some are multiple-choice, others are
    // open-ended writing/speaking tasks (card.skill, no choices). Route
    // those to the writing/speaking screens instead of the MCQ screen,
    // which would crash on card.choices. Stats still count under quests.
    var kind = run.category;
    if (run.category === "quests" && (card.skill === "writing" || card.skill === "speaking")) kind = card.skill;
    var langName = card.lang === "fr" ? "French 🇫🇷" : "English 🇬🇧";
    var head = '<h2>' + esc(card.title || challengeTitle(run.category)) + '</h2>' +
      '<p class="tag">Question ' + (run.q + 1) + ' of ' + CHALLENGE_RUN_LENGTH + ' · ' + langName + ' · Level ' + card.level + (run.topic ? ' · ' + (TOPIC_LABELS[run.topic] || run.topic) : '') + '</p>';
    if (card.story) head += '<p class="story">' + esc(card.story) + '</p>';
    if (kind === "writing") {
      openModal(head + '<p class="prompt">' + esc(card.prompt) + '</p>' +
        (card.starter ? '<p class="hint-line">Starter: <em>' + esc(card.starter) + '</em></p>' : '') +
        '<textarea id="write-box" rows="4" placeholder="Write here — spelling does not need to be perfect."></textarea>' +
        '<p class="hint-line">Hint: ' + esc(card.hint || "") + '</p>' +
        '<button class="btn" id="write-submit">I wrote it!</button> <button class="btn ghost" id="modal-close">Stop challenge</button>');
      document.getElementById("modal-close").addEventListener("click", abandonChallengeRun);
      document.getElementById("write-submit").addEventListener("click", function () {
        var txt = document.getElementById("write-box").value.trim();
        if (txt.length < 3) { toast("Write at least a few words first — any try counts!"); return; }
        openModal(head + '<p>Great writing! ' + (card.example ? 'Here is an example answer to compare with:</p><p class="story">' + esc(card.example) + '</p>' : 'A parent or another player can confirm it below.</p>') +
          '<p>Did you write something? A parent or another player can confirm.</p>' +
          '<button class="btn" id="write-done">✅ Yes, I did it — next question</button> <button class="btn ghost" id="modal-close">Not yet</button>');
        document.getElementById("modal-close").addEventListener("click", function () { renderChallengeQuestion(); });
        document.getElementById("write-done").addEventListener("click", function () {
          if (run.category === "quests" && card.rewardText) applyQuestReward(card);
          resolveChallengeQuestion();
        });
      });
      return;
    }
    if (kind === "speaking") {
      openModal(head + '<p class="prompt">' + esc(card.prompt) + '</p><p class="hint-line">Hint: ' + esc(card.hint || "") + '</p>' +
        '<p>Say it out loud to the other players — no microphone needed.</p>' +
        '<button class="btn" id="speak-done">✅ I said it — next question</button> <button class="btn ghost" id="modal-close">Stop challenge</button>');
      document.getElementById("modal-close").addEventListener("click", abandonChallengeRun);
      document.getElementById("speak-done").addEventListener("click", function () {
        if (run.category === "quests" && card.rewardText) applyQuestReward(card);
        resolveChallengeQuestion();
      });
      return;
    }
    // MCQ: vocabulary, conjugation, reading, quests.
    var q = card.question || card.prompt;
    var opts = card.choices.map(function (c, i) { return '<button class="opt" data-i="' + i + '">' + esc(c) + '</button>'; }).join("");
    openModal(head + (card.passage ? '<p class="story">' + esc(card.passage) + '</p>' : "") +
      '<p class="prompt">' + esc(q) + '</p><div class="opts">' + opts + '</div>' +
      '<p class="hint-line" id="challenge-hint" style="display:none">💡 Hint: ' + esc(card.hint || "") + '</p>' +
      '<button class="btn ghost" id="modal-close">Stop challenge</button>');
    document.getElementById("modal-close").addEventListener("click", abandonChallengeRun);
    var tries = 0;
    var thisRun = run;
    document.querySelectorAll("#modal-body .opt").forEach(function (b) {
      b.addEventListener("click", function () {
        var i = parseInt(b.getAttribute("data-i"), 10);
        if (i === card.answer) {
          if (run.category === "quests" && card.rewardText) applyQuestReward(card);
          resolveChallengeQuestion();
          toast("Correct! Next question…");
        } else {
          tries++;
          // A first-try wrong breaks a High Stakes perfect run, even if
          // the hint retry then gets it right. Writing/speaking have no
          // wrong path (parent/peer confirm counts as correct).
          if (tries === 1) { run.perfect = false; if (run.firstBreak === null) run.firstBreak = run.q + 1; }
          b.classList.add("wrong"); b.disabled = true;
          document.getElementById("challenge-hint").style.display = "block";
          if (tries >= 2) {
            document.querySelectorAll("#modal-body .opt").forEach(function (x) { x.disabled = true; });
            document.querySelector('#modal-body .opt[data-i="' + card.answer + '"]').classList.add("correct");
            setTimeout(function () { if (challengeRun === thisRun) { resolveChallengeQuestion(); toast("The answer was: " + card.choices[card.answer] + ". On to the next question!"); } }, 1800);
          } else {
            toast("Try a hint — almost there!");
          }
        }
      });
    });
  }
  function resolveChallengeQuestion() {
    var run = challengeRun;
    if (!run) return;
    recordQuestion(run.category, run.lang);
    run.q++; run.answered++;
    save();
    showChallengeQuestion();
  }
  function finishChallengeRun() {
    var run = challengeRun;
    challengeRun = null;
    if (!run) return;
    if (!run.bought) state.challengeDone = true;
    var bonus = state.config.gameMode === "adventure" ? 1 : 0;
    var total = 0;
    var body = "";
    if (run.wagered) {
      if (run.perfect) {
        // The wager replaces the normal award: 5 tokens (+1 adventure).
        total = 5 + bonus;
        awardTokens(5, run.category, run.lang);
        log("⚡ " + cur().name + " won the High Stakes wager — PERFECT! " + total + " tokens!");
        body = '<h2>⚡ PERFECT! High Stakes win!</h2><p>You staked 2 tokens and got all ' + run.answered + ' right first try — you win <strong>' + total + ' Language Tokens</strong>!</p>';
      } else {
        // No consolation token, and no adventure bonus on a loss.
        log("⚡ " + cur().name + " lost the High Stakes wager — the streak broke on question " + (run.firstBreak || "?") + ". The 2 staked tokens are gone.");
        save(); render();
        body = '<h2>⚡ So close!</h2><p>The streak broke on question ' + (run.firstBreak || "?") + ' — your 2 staked tokens are gone. You still finished the run, and the practice counts!</p>';
      }
    } else {
      total = 1 + bonus;
      awardTokens(1, run.category, run.lang);
      body = '<h2>🎉 Challenge complete!</h2><p>You answered ' + run.answered + ' question' + (run.answered === 1 ? "" : "s") + ' and earned <strong>' + total + ' Language Token' + (total > 1 ? "s" : "") + '</strong>!</p>';
    }
    if (run.answered < CHALLENGE_RUN_LENGTH) body += '<p class="hint-line">The question deck ran out, so the run ended early — ' + (run.wagered ? (run.perfect ? "you still win the wager." : "the wager was judged on the questions asked.") : "you still earn the token.") + '</p>';
    body += '<button class="btn" id="modal-close">Back to the board</button>';
    openModal(body);
    document.getElementById("modal-close").addEventListener("click", closeModal);
  }
  function applyQuestReward(card) {
    var p = cur();
    ["wood", "brick", "wool", "grain", "stone"].forEach(function (r) {
      if (card.rewardText && card.rewardText.toLowerCase().indexOf(r) >= 0) give(p, r, 1);
    });
    save(); render();
  }

  function showTrade() {
    var p = cur();
    var opts = RESOURCES.map(function (r) { return '<option value="' + r + '">' + RES_ICON[r] + " " + r + " (" + p.resources[r] + ")</option>"; }).join("");
    var others = state.players.map(function (pl, i) { return i === state.turn ? "" : '<option value="' + i + '">' + esc(pl.name) + "</option>"; }).join("");
    openModal('<h2>Trade</h2><h3>🏦 Bank — 4 of one resource for 1 of another</h3>' +
      '<div class="trade-row"><select id="bank-give">' + opts + '</select> → <select id="bank-get">' + opts + '</select> <button class="btn" id="bank-do">Trade 4:1</button></div>' +
      '<h3>🤝 Trade with another player</h3>' +
      '<div class="trade-row"><select id="trade-who">' + others + '</select></div>' +
      '<div class="trade-row">I give <select id="trade-give">' + opts + '</select> × <input id="trade-give-n" type="number" value="1" min="1" max="4" /> for <select id="trade-get">' + opts + '</select> × <input id="trade-get-n" type="number" value="1" min="1" max="4" /></div>' +
      '<button class="btn" id="trade-offer">Offer trade</button> <button class="btn ghost" id="modal-close">Done</button>' +
      '<p class="hint-line">Tip: use a Speak &amp; Trade challenge to convince them — it can earn you a token too.</p>');
    document.getElementById("modal-close").addEventListener("click", closeModal);
    document.getElementById("bank-do").addEventListener("click", function () {
      var g = document.getElementById("bank-give").value, t = document.getElementById("bank-get").value;
      if (g === t) { toast("Pick two different resources."); return; }
      var err = bankTrade(g, t);
      if (err) toast(err); else { closeModal(); toast("Clever trade!"); }
    });
    document.getElementById("trade-offer").addEventListener("click", function () {
      var who = parseInt(document.getElementById("trade-who").value, 10);
      var gr = document.getElementById("trade-give").value, gn = parseInt(document.getElementById("trade-give-n").value, 10) || 1;
      var tr = document.getElementById("trade-get").value, tn = parseInt(document.getElementById("trade-get-n").value, 10) || 1;
      var other = state.players[who];
      openModal('<h2>' + esc(other.name) + ', do you accept?</h2><p>' + esc(p.name) + ' offers ' + gn + ' ' + gr + ' for ' + tn + ' ' + tr + '.</p>' +
        '<button class="btn" id="trade-yes">✅ Accept</button> <button class="btn ghost" id="trade-no">Decline</button>');
      document.getElementById("trade-no").addEventListener("click", function () { closeModal(); toast("Trade declined — no hard feelings!"); });
      document.getElementById("trade-yes").addEventListener("click", function () {
        var err = playerTrade(who, gr, gn, tr, tn);
        closeModal();
        if (err) toast(err); else toast("Clever trade!");
      });
    });
  }
  function showBuild() {
    var p = cur();
    var afford = function (c) { return canAfford(p, c) ? "✅" : "❌"; };
    openModal('<h2>Build</h2>' +
      '<div class="build-list">' +
      '<button class="choice" data-b="road">🛤️ Road — 1 wood + 1 brick ' + afford(COSTS.road) + '<br><small>Extends your network. Tap a glowing edge.</small></button>' +
      '<button class="choice" data-b="settlement">🏠 Settlement — 1 wood + 1 brick + 1 wool + 1 grain ' + afford(COSTS.settlement) + '<br><small>+1 VP. Tap a glowing dot (not next to another settlement).</small></button>' +
      '<button class="choice" data-b="village">🏰 Upgrade to Village Center — 2 grain + 3 stone ' + afford(COSTS.village) + '<br><small>+1 VP and double resources. Tap one of your settlements.</small></button></div>' +
      '<button class="btn ghost" id="modal-close">Back to the board</button>');
    document.getElementById("modal-close").addEventListener("click", closeModal);
    document.querySelectorAll("#modal-body .choice").forEach(function (b) {
      b.addEventListener("click", function () {
        var kind = b.getAttribute("data-b");
        if (kind === "road" && !canAfford(p, COSTS.road)) { toast("You need 1 wood and 1 brick."); return; }
        if (kind === "settlement" && !canAfford(p, COSTS.settlement)) { toast("You need 1 wood, 1 brick, 1 wool and 1 grain."); return; }
        if (kind === "village" && !canAfford(p, COSTS.village)) { toast("You need 2 grain and 3 stone."); return; }
        state.mode = kind === "road" ? "build-road" : kind === "settlement" ? "build-settlement" : "upgrade";
        closeModal(); render();
        toast(kind === "road" ? "Tap a glowing edge to build your road." : kind === "settlement" ? "Tap a glowing dot to build your settlement." : "Tap one of your settlements to upgrade it.");
      });
    });
  }
  function devCardBlockReason(card) {
    // Why a card cannot be played right now ("" = playable). Shared by
    // the hand display and the Play tap, so the reason shown is always
    // the reason that applies when tapped.
    if (card.type === "victory") return "Already gave you its point when you bought it.";
    if (card.turnBought >= state.turnCount) return "Bought this turn — you can play it from your next turn.";
    if (state.devPlayedTurn === state.turnCount) return "You already played a Development Card this turn.";
    return "";
  }
  function showDevCards() {
    var p = cur();
    var d = devData();
    var costText = Object.keys(d.cost).map(function (r) { return d.cost[r] + " " + r; }).join(" + ");
    var deckLeft = state.devDeck ? state.devDeck.length : 0;
    var buyReason = "";
    if (state.phase !== "play" || state.winner) buyReason = "Buy Development Cards on your turn, once the game has started.";
    else if (deckLeft <= 0) buyReason = "The deck is empty — every card has been bought.";
    else if (!canAfford(p, d.cost)) buyReason = "You need " + costText + " to buy a card.";
    var handHtml;
    if (!p.devHand.length) {
      handHtml = '<p>No Development Cards yet — buy one below!</p>';
    } else {
      handHtml = '<div class="build-list">' + p.devHand.map(function (c, i) {
        var t = devType(c.type);
        var reason = devCardBlockReason(c);
        // Every card gets a Play button, even a blocked one: tapping it
        // shows the reason as a toast, so a dead tap never feels broken.
        return '<div class="choice">' + t.icon + " <strong>" + t.name + "</strong><br><small>" + t.text + "</small>" +
          (reason ? '<br><small>⏳ ' + reason + "</small>" : "") + '<br><button class="btn" data-play="' + i + '">Play</button>' + "</div>";
      }).join("") + "</div>";
    }
    openModal('<h2>🎴 Development Cards</h2><p>' + deckLeft + ' card(s) left in the deck · Cost to buy: <strong>' + costText + '</strong></p>' +
      '<p class="hint-line">You can play at most one Development Card per turn, and never on the turn you buy it. Island Legend cards give their point the moment you buy them.</p>' +
      '<h3>Your hand</h3>' + handHtml +
      '<button class="btn" id="dev-buy"' + (buyReason ? " disabled" : "") + '>Buy a Development Card (' + costText + ')</button>' +
      (buyReason ? '<p class="hint-line">' + buyReason + '</p>' : '') +
      '<button class="btn ghost" id="modal-close">Back to the board</button>');
    document.getElementById("modal-close").addEventListener("click", closeModal);
    document.getElementById("dev-buy").addEventListener("click", function () {
      var err = buyDevCard(state.turn);
      if (err) { toast(err); return; }
      showDevCards(); // refresh the modal with the new hand and deck count
    });
    document.querySelectorAll("#modal-body [data-play]").forEach(function (b) {
      b.addEventListener("click", function () {
        var idx = parseInt(b.getAttribute("data-play"), 10);
        var card = p.devHand[idx];
        if (!card) return;
        var reason = devCardBlockReason(card);
        if (reason) { toast(reason); return; }
        if (card.type === "guardian") { pickGuardianTarget(idx); return; }
        if (card.type === "monopoly") { pickResource("🏪 Market Day — take all of which resource?", null, function (r) { finishPlay(idx, { resource: r }); }); return; }
        if (card.type === "plenty") { pickTwoResources(idx); return; }
        finishPlay(idx, {});
      });
    });
  }
  function finishPlay(idx, opts) {
    var err = playDevCard(state.turn, idx, opts);
    closeModal();
    if (err) toast(err);
    else if (state.mode === "build-road") toast("Tap a glowing edge to place your free road — 2 free roads!");
  }
  function pickResource(title, filter, cb) {
    var opts = RESOURCES.map(function (r) {
      var ok = !filter || filter(r);
      return '<button class="opt" data-r="' + r + '"' + (ok ? "" : " disabled") + ">" + RES_ICON[r] + " " + r + "</button>";
    }).join("");
    openModal("<h2>" + title + '</h2><div class="opts">' + opts + '</div><button class="btn ghost" id="modal-close">Cancel</button>');
    document.getElementById("modal-close").addEventListener("click", function () { showDevCards(); });
    document.querySelectorAll("#modal-body .opt").forEach(function (b) {
      b.addEventListener("click", function () { cb(b.getAttribute("data-r")); });
    });
  }
  function pickGuardianTarget(idx) {
    var opps = state.players.map(function (pl, i) { return { pl: pl, i: i }; }).filter(function (o) { return o.i !== state.turn; });
    var btns = opps.map(function (o) {
      var total = 0;
      RESOURCES.forEach(function (r) { total += o.pl.resources[r]; });
      return '<button class="opt" data-opp="' + o.i + '">' + o.pl.avatar + " " + esc(o.pl.name) + " (" + total + " resources)</button>";
    }).join("");
    openModal("<h2>🛡️ Guardian — take from whom?</h2><p>Take 1 resource of your choice from one opponent.</p>" +
      '<div class="opts">' + btns + '</div><button class="btn ghost" id="modal-close">Cancel</button>');
    document.getElementById("modal-close").addEventListener("click", function () { showDevCards(); });
    document.querySelectorAll("#modal-body .opt").forEach(function (b) {
      b.addEventListener("click", function () {
        var oi = parseInt(b.getAttribute("data-opp"), 10);
        var opp = state.players[oi];
        pickResource("🛡️ Take 1 resource from " + esc(opp.name) + ":", function (r) { return opp.resources[r] > 0; }, function (r) {
          finishPlay(idx, { opponent: oi, resource: r });
        });
      });
    });
  }
  function pickTwoResources(idx) {
    var picks = [];
    var renderPicker = function () {
      var opts = RESOURCES.map(function (r) {
        return '<button class="opt" data-r="' + r + '">' + RES_ICON[r] + " " + r + "</button>";
      }).join("");
      openModal("<h2>🌾 Harvest Festival — take 2 resources</h2><p>" + (picks.length ? "Picked: <strong>" + picks.join(", ") + "</strong> — pick one more." : "Pick any two resources from the bank (you can pick the same one twice).") + '</p><div class="opts">' + opts + '</div><button class="btn ghost" id="modal-close">Cancel</button>');
      document.getElementById("modal-close").addEventListener("click", function () { showDevCards(); });
      document.querySelectorAll("#modal-body .opt").forEach(function (b) {
        b.addEventListener("click", function () {
          picks.push(b.getAttribute("data-r"));
          if (picks.length >= 2) finishPlay(idx, { resources: picks });
          else renderPicker();
        });
      });
    };
    renderPicker();
  }
  function showTokens() {
    var p = cur();
    openModal('<h2>🪙 Spend Language Tokens</h2><p>You have <strong>' + p.tokens + '</strong> token(s).</p>' +
      '<div class="build-list">' +
      '<button class="choice" data-t="resource">1 token → 1 resource of your choice<br><small>Pick the resource on the board after.</small></button>' +
      '<button class="choice" data-t="quest">2 tokens → draw a Mystery Quest<br><small>5 questions · 1 token + quest rewards</small></button>' +
      '<button class="choice" data-t="vp">4 tokens → 1 bonus victory point<br><small>Maximum 2 per player. You have earned ' + p.tokenVP + '.</small></button></div>' +
      '<button class="btn ghost" id="modal-close">Back to the board</button>');
    document.getElementById("modal-close").addEventListener("click", closeModal);
    document.querySelectorAll("#modal-body .choice").forEach(function (b) {
      b.addEventListener("click", function () {
        var kind = b.getAttribute("data-t");
        if (kind === "resource") {
          var opts = RESOURCES.map(function (r) { return '<button class="opt" data-r="' + r + '">' + RES_ICON[r] + " " + r + "</button>"; }).join("");
          openModal('<h2>Pick a resource</h2><div class="opts">' + opts + '</div><button class="btn ghost" id="modal-close">Cancel</button>');
          document.getElementById("modal-close").addEventListener("click", closeModal);
          document.querySelectorAll("#modal-body .opt").forEach(function (x) {
            x.addEventListener("click", function () { var err = spendToken("resource", x.getAttribute("data-r")); closeModal(); if (err) toast(err); });
          });
        } else if (kind === "quest") {
          if (p.tokens < 2) { toast("You need 2 tokens."); return; }
          p.tokens -= 2; closeModal(); showChallenge("quests", null, true); // paid run: does not use up the turn's challenge
        } else if (kind === "vp") {
          var err = spendToken("vp");
          closeModal(); if (err) toast(err);
        }
      });
    });
  }
  function showEnd() {
    var target = state.config.vpTarget || 10;
    var rows = state.players.map(function (p) {
      return '<tr><td>' + p.avatar + " " + esc(p.name) + '</td><td>' + p.vp + '</td><td>' + p.stats.completed + '</td><td>' + p.stats.vocab + ' words</td><td>' + p.stats.reading + '</td><td>' + p.stats.writing + '</td><td>' + p.stats.quests + '</td><td>' + p.stats.tokensEarned + '</td><td>' + p.stats.trades + '</td></tr>';
    }).join("");
    var body = document.getElementById("end-body");
    if (!body) return;
    body.innerHTML = '<h2>🏆 Your Island Adventure!</h2><p><strong>' + esc(state.winner) + '</strong> became the Island Master with ' + target + ' victory points!</p>' +
      '<table class="end-table"><thead><tr><th>Player</th><th>VP</th><th>Challenges</th><th>Words</th><th>Reading</th><th>Writing</th><th>Quests</th><th>Tokens</th><th>Trades</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<p>Your next adventure: try a harder level, or a new island!</p>' +
      '<button class="btn" id="end-again">🔄 Play again (new island)</button> <a class="btn ghost" href="index.html" style="text-decoration:none;display:inline-block;padding:0.6rem 1.2rem">Change players</a>';
    document.getElementById("end-screen").classList.add("show");
    document.getElementById("end-again").addEventListener("click", function () {
      var cfg = state.config;
      state = newGame(cfg);
      document.getElementById("end-screen").classList.remove("show");
      state.mode = "place-settlement";
      save(); render();
    });
  }

  function migrateState() {
    // Old saves (before Development Cards) lack the dev fields — fill
    // them in so saved games keep working. The deck is freshly shuffled.
    if (!state.devDeck) state.devDeck = devDeckList();
    if (state.protector === undefined) state.protector = null;
    if (!state.freeRoads) state.freeRoads = 0;
    if (state.turnCount === undefined) state.turnCount = 0;
    if (state.devPlayedTurn === undefined) state.devPlayedTurn = -1;
    if (state.challengeDone === undefined) state.challengeDone = false;
    state.players.forEach(function (p) {
      if (!p.devHand) p.devHand = [];
      if (p.guardiansPlayed === undefined) p.guardiansPlayed = 0;
    });
  }
  function initGame() {
    var saved = load();
    var cfgRaw = sessionStorage.getItem("language-island-config");
    if (cfgRaw) {
      state = newGame(JSON.parse(cfgRaw));
      sessionStorage.removeItem("language-island-config");
      state.mode = "place-settlement";
    } else if (saved) {
      state = saved;
      migrateState();
      if (state.phase === "setup") state.mode = "place-settlement";
    } else {
      window.location.href = "index.html";
      return;
    }
    fetch("data/cards.json").then(function (r) { return r.json(); }).then(function (d) { cards = d; render(); }).catch(function () { cards = { vocab: [], reading: [], writing: [], speaking: [], quests: [], conjugation: [] }; render(); });
    document.getElementById("btn-roll").addEventListener("click", rollDice);
    document.getElementById("btn-challenge").addEventListener("click", showChallengeMenu);
    document.getElementById("btn-trade").addEventListener("click", showTrade);
    document.getElementById("btn-build").addEventListener("click", showBuild);
    document.getElementById("btn-tokens").addEventListener("click", showTokens);
    document.getElementById("btn-dev").addEventListener("click", showDevCards);
    document.getElementById("btn-end").addEventListener("click", endTurn);
    document.getElementById("btn-new").addEventListener("click", function () {
      // In-game modal, not the browser's confirm() — the browser dialog
      // never appeared for some players, so the button looked dead.
      openModal('<h2>Start a brand-new game?</h2><p>The saved game will be replaced.</p>' +
        '<button class="btn danger" id="new-yes">Yes, start over</button> <button class="btn ghost" id="modal-close">Keep playing</button>');
      document.getElementById("modal-close").addEventListener("click", closeModal);
      document.getElementById("new-yes").addEventListener("click", function () { clearSave(); window.location.href = "index.html"; });
    });
    document.getElementById("modal").addEventListener("click", function (e) { if (e.target.id === "modal") closeModal(); });
    render();
    scheduleAI();
  }

  window.Island = {
    initGame: initGame, buildBoard: buildBoard, axialCoords: axialCoords,
    TERRAINS: TERRAINS, COSTS: COSTS, newGame: newGame,
    getState: function () { return state; }, setState: function (s) { state = s; },
    rollDice: rollDice, placeSettlement: placeSettlement, placeRoad: placeRoad,
    upgradeSettlement: upgradeSettlement, bankTrade: bankTrade, playerTrade: playerTrade,
    spendToken: spendToken, endTurn: endTurn, canPlaceSettlement: canPlaceSettlement,
    canPlaceRoad: canPlaceRoad, save: save, load: load, clearSave: clearSave,
    aiBestVertex: aiBestVertex, aiTryBuild: aiTryBuild, aiTurn: aiTurn, scheduleAI: scheduleAI,
    aiDevCards: aiDevCards, aiAfterRoll: aiAfterRoll,
    drawCard: drawCard, loadCards: function (d) { cards = d; },
    buyDevCard: buyDevCard, playDevCard: playDevCard, devDeckList: devDeckList,
    onEdgeClick: onEdgeClick, onVertexClick: onVertexClick, migrateState: migrateState
  };
})();
