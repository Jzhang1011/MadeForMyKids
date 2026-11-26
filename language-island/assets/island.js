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
        tokens: 0, vp: 0, tokenVP: 0,
        stats: { attempted: 0, completed: 0, vocab: 0, reading: 0, writing: 0, speaking: 0, quests: 0, trades: 0, tokensEarned: 0, fr: 0, en: 0 }
      };
    });
    return {
      config: config, board: board, players: players,
      turn: 0, phase: "setup", setupPlacements: 0, rolled: false, dice: [null, null],
      mode: null, log: ["Welcome, explorers! Place your first settlements."],
      usedCards: [], winner: null, createdAt: Date.now()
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
  function placeRoad(eid, pi) {
    var p = state.players[pi];
    if (!canAfford(p, COSTS.road)) return "You need 1 wood and 1 brick.";
    pay(p, COSTS.road);
    state.board.edges[eid].road = pi;
    log("🛤️ " + p.name + " built a road.");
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
    var p = cur();
    var bonus = state.config.gameMode === "adventure" ? 1 : 0;
    var total = n + bonus;
    p.tokens += total;
    p.stats.completed++; p.stats.tokensEarned += total;
    if (category === "vocabulary") p.stats.vocab++;
    if (category === "conjugation") p.stats.conjugation = (p.stats.conjugation || 0) + 1;
    if (category === "reading") p.stats.reading++;
    if (category === "writing") p.stats.writing++;
    if (category === "speaking") p.stats.speaking++;
    if (category === "quests") p.stats.quests++;
    if (lang === "fr") p.stats.fr++;
    if (lang === "en") p.stats.en++;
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
  function aiAfterRoll() {
    if (!state || state.winner) return;
    var pi = state.turn, p = state.players[pi];
    if (!p.isAI) return;
    if (state.config.aiDifficulty !== "easy") aiBankTrade(pi);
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
    var err = placeRoad(eid, state.turn);
    if (err) toast(err); else state.mode = null;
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
    ["btn-challenge", "btn-trade", "btn-build", "btn-tokens", "btn-end"].forEach(function (id) {
      var b = document.getElementById(id);
      if (b) b.disabled = state.phase !== "play" || !!state.winner || (id === "btn-challenge" && !state.rolled) || !!(cur() && cur().isAI);
    });
    if (rollBtn) rollBtn.disabled = rollBtn.disabled || !!(cur() && cur().isAI);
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
    openModal(
      '<h2>Choose your adventure!</h2><p>Pick a challenge — or skip. Every try earns something, and hints are always free.</p>' +
      '<div class="choice-grid">' +
      '<button class="choice" data-cat="vocabulary">🟢 Word Quest<br><small>Vocabulary by topic · 1–2 tokens</small></button>' +
      '<button class="choice" data-cat="conjugation">🟠 Conjugation Corner<br><small>Verb forms · 1–2 tokens</small></button>' +
      '<button class="choice" data-cat="reading">🔵 Reading Detective<br><small>Reading · 1–2 tokens</small></button>' +
      '<button class="choice" data-cat="writing">🟡 Writing Workshop<br><small>Writing · 1–2 tokens</small></button>' +
      '<button class="choice" data-cat="speaking">🟣 Speak &amp; Trade<br><small>Speaking · 1 token</small></button>' +
      '<button class="choice" data-cat="quests">⭐ Mystery Quest<br><small>A bigger mission · 2–3 tokens</small></button>' +
      '<button class="choice" data-cat="skip">⏭️ Skip this turn<br><small>No penalty — the island waits.</small></button></div>' +
      '<button class="btn ghost" id="modal-close">Back to the board</button>');
    document.querySelectorAll("#modal-body .choice").forEach(function (b) {
      b.addEventListener("click", function () {
        if (b.getAttribute("data-cat") === "skip") { closeModal(); log(cur().name + " skipped the language challenge — no penalty."); render(); return; }
        if (b.getAttribute("data-cat") === "vocabulary") { showTopicPicker(); return; }
        showChallenge(b.getAttribute("data-cat"));
      });
    });
    document.getElementById("modal-close").addEventListener("click", closeModal);
  }
  var TOPIC_LABELS = { body: "🧍 Body", verbs: "🏃 Verbs", grocery: "🛒 Food & grocery", animals: "🐶 Animals", home: "🏠 Home", school: "🎒 School", nature: "🌳 Nature", clothes: "👕 Clothes" };
  function showTopicPicker() {
    var counts = {};
    (cards.vocab || []).forEach(function (c) { if (c.topic) counts[c.topic] = (counts[c.topic] || 0) + 1; });
    var topics = Object.keys(TOPIC_LABELS).filter(function (t) { return counts[t]; });
    var btns = '<button class="choice" data-topic="">🎲 Any topic<br><small>Mix of everything</small></button>' +
      topics.map(function (t) { return '<button class="choice" data-topic="' + t + '">' + TOPIC_LABELS[t] + '<br><small>' + counts[t] + ' words</small></button>'; }).join("");
    openModal('<h2>Word Quest — pick a topic</h2><p>Which words do you want to practise?</p><div class="choice-grid">' + btns + '</div><button class="btn ghost" id="modal-close">Back</button>');
    document.getElementById("modal-close").addEventListener("click", closeModal);
    document.querySelectorAll("#modal-body .choice").forEach(function (b) {
      b.addEventListener("click", function () { showChallenge("vocabulary", b.getAttribute("data-topic") || null); });
    });
  }
  function showChallenge(category, topic) {
    var card = drawCard(category, topic);
    if (!card) { toast("No more cards of that kind — try another adventure!"); return; }
    recordAttempt();
    var langName = card.lang === "fr" ? "French 🇫🇷" : "English 🇬🇧";
    var head = '<h2>' + esc(card.title || (category === "vocabulary" ? "Word Quest" : category === "conjugation" ? "Conjugation Corner" : category === "reading" ? "Reading Detective" : category === "writing" ? "Writing Workshop" : category === "speaking" ? "Speak & Trade" : "Mystery Quest")) + '</h2>' +
      '<p class="tag">' + langName + ' · Level ' + card.level + (topic ? ' · ' + (TOPIC_LABELS[topic] || topic) : '') + ' · Reward up to ' + (card.rewardTokens || card.reward || 1) + ' token(s)</p>';
    if (card.story) head += '<p class="story">' + esc(card.story) + '</p>';
    if (category === "writing") {
      openModal(head + '<p class="prompt">' + esc(card.prompt) + '</p>' +
        '<p class="hint-line">Starter: <em>' + esc(card.starter || "") + '</em></p>' +
        '<textarea id="write-box" rows="4" placeholder="Write here — spelling does not need to be perfect."></textarea>' +
        '<p class="hint-line">Hint: ' + esc(card.hint || "") + '</p>' +
        '<button class="btn" id="write-submit">I wrote it!</button> <button class="btn ghost" id="modal-close">Skip</button>');
      document.getElementById("modal-close").addEventListener("click", closeModal);
      document.getElementById("write-submit").addEventListener("click", function () {
        var txt = document.getElementById("write-box").value.trim();
        if (txt.length < 3) { toast("Write at least a few words first — any try counts!"); return; }
        openModal(head + '<p>Great writing! Here is an example answer to compare with:</p><p class="story">' + esc(card.example || "") + '</p>' +
          '<p>Did you write something? A parent or another player can confirm.</p>' +
          '<button class="btn" id="write-done">✅ Yes, I did it — earn ' + (card.reward || 2) + ' tokens</button> <button class="btn ghost" id="modal-close">Not yet</button>');
        document.getElementById("modal-close").addEventListener("click", closeModal);
        document.getElementById("write-done").addEventListener("click", function () { closeModal(); awardTokens(card.reward || 2, "writing", card.lang); toast("Excellent sentence! +" + (card.reward || 2) + " tokens."); });
      });
      return;
    }
    if (category === "speaking") {
      openModal(head + '<p class="prompt">' + esc(card.prompt) + '</p><p class="hint-line">Hint: ' + esc(card.hint || "") + '</p>' +
        '<p>Say it out loud to the other players — no microphone needed.</p>' +
        '<button class="btn" id="speak-done">✅ I said it — earn 1 token</button> <button class="btn ghost" id="modal-close">Skip</button>');
      document.getElementById("modal-close").addEventListener("click", closeModal);
      document.getElementById("speak-done").addEventListener("click", function () { closeModal(); awardTokens(1, "speaking", card.lang); toast("Amazing storyteller! +1 token."); });
      return;
    }
    // MCQ: vocabulary, reading, quests.
    var q = card.question || card.prompt;
    var opts = card.choices.map(function (c, i) { return '<button class="opt" data-i="' + i + '">' + esc(c) + '</button>'; }).join("");
    openModal(head + (card.passage ? '<p class="story">' + esc(card.passage) + '</p>' : "") +
      '<p class="prompt">' + esc(q) + '</p><div class="opts">' + opts + '</div>' +
      '<p class="hint-line" id="challenge-hint" style="display:none">💡 Hint: ' + esc(card.hint || "") + '</p>' +
      '<button class="btn ghost" id="modal-close">Skip</button>');
    document.getElementById("modal-close").addEventListener("click", closeModal);
    var tries = 0;
    document.querySelectorAll("#modal-body .opt").forEach(function (b) {
      b.addEventListener("click", function () {
        var i = parseInt(b.getAttribute("data-i"), 10);
        if (i === card.answer) {
          var reward = card.rewardTokens || card.reward || 1;
          if (tries > 0) reward = 1;
          closeModal();
          awardTokens(reward, category === "quests" ? "quests" : category, card.lang);
          if (category === "quests" && card.rewardText) applyQuestReward(card);
          toast("Great discovery! +" + reward + " token" + (reward > 1 ? "s" : "") + ".");
        } else {
          tries++;
          b.classList.add("wrong"); b.disabled = true;
          document.getElementById("challenge-hint").style.display = "block";
          if (tries >= 2) {
            document.querySelectorAll("#modal-body .opt").forEach(function (x) { x.disabled = true; });
            document.querySelector('#modal-body .opt[data-i="' + card.answer + '"]').classList.add("correct");
            setTimeout(function () { closeModal(); toast("Almost there! The answer was: " + card.choices[card.answer] + ". You still get to keep playing!"); }, 1800);
          } else {
            toast("Try a hint — almost there!");
          }
        }
      });
    });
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
  function showTokens() {
    var p = cur();
    openModal('<h2>🪙 Spend Language Tokens</h2><p>You have <strong>' + p.tokens + '</strong> token(s).</p>' +
      '<div class="build-list">' +
      '<button class="choice" data-t="resource">1 token → 1 resource of your choice<br><small>Pick the resource on the board after.</small></button>' +
      '<button class="choice" data-t="quest">2 tokens → draw a Mystery Quest<br><small>A bigger mission with a bigger reward.</small></button>' +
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
          p.tokens -= 2; closeModal(); showChallenge("quests");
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

  function initGame() {
    var saved = load();
    var cfgRaw = sessionStorage.getItem("language-island-config");
    if (cfgRaw) {
      state = newGame(JSON.parse(cfgRaw));
      sessionStorage.removeItem("language-island-config");
      state.mode = "place-settlement";
    } else if (saved) {
      state = saved;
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
    drawCard: drawCard, loadCards: function (d) { cards = d; }
  };
})();
