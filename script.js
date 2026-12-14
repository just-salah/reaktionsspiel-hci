(() => {
  "use strict";

  const RANDOM_SIZES_PX = [30, 60, 120];
  const MIN_DELAY_MS = 650;
  const MAX_DELAY_MS = 2200;
  const MIN_TARGETS = 1;
  const MAX_TARGETS = 50;
  const THEME_STORAGE_KEY = "reaktionsspiel_theme";

  const state = {
    playerName: "",
    mode: "visuell",
    theme: "dark",
    totalTargets: 5,
    emoji: "🎯",
    currentSizePx: 60,
    sizeQueue: [],
    lastSizePx: null,
    phase: "idle",
    completedCount: 0,
    waitTimerId: null,
    stimulusStartTime: 0,
    lastPointerPos: null,
    currentDistancePx: 0,
    results: [],
    audioCtx: null,
    chartInstance: null
  };

  const screens = {
    name: document.getElementById("screenName"),
    mode: document.getElementById("screenMode"),
    game: document.getElementById("screenGame")
  };

  const el = {
    themeToggleBtn: document.getElementById("themeToggleBtn"),
    themeIcon: document.getElementById("themeIcon"),
    themeLabel: document.getElementById("themeLabel"),

    playerBadge: document.getElementById("playerBadge"),
    displayPlayerName: document.getElementById("displayPlayerName"),
    changePlayerBtn: document.getElementById("changePlayerBtn"),
    nameForm: document.getElementById("nameForm"),
    playerNameInput: document.getElementById("playerNameInput"),

    selectVisualBtn: document.getElementById("selectVisualBtn"),
    selectAcousticBtn: document.getElementById("selectAcousticBtn"),
    backToModeBtn: document.getElementById("backToModeBtn"),

    countPresets: document.getElementById("countPresets"),
    customCountInput: document.getElementById("customCountInput"),

    activeModeLabel: document.getElementById("activeModeLabel"),
    visualControls: document.getElementById("visualControls"),
    acousticControls: document.getElementById("acousticControls"),
    emojiPicker: document.getElementById("emojiPicker"),
    testSoundBtn: document.getElementById("testSoundBtn"),

    progressCounter: document.getElementById("progressCounter"),
    lastTimeLabel: document.getElementById("lastTimeLabel"),
    avgTimeLabel: document.getElementById("avgTimeLabel"),
    startSessionBtn: document.getElementById("startSessionBtn"),

    statusMessage: document.getElementById("statusMessage"),
    feedbackBadge: document.getElementById("feedbackBadge"),
    gameArena: document.getElementById("gameArena"),
    arenaOverlay: document.getElementById("arenaOverlay"),
    overlayIcon: document.getElementById("overlayIcon"),
    overlayTitle: document.getElementById("overlayTitle"),
    overlayText: document.getElementById("overlayText"),
    overlayStartBtn: document.getElementById("overlayStartBtn"),

    visualTarget: document.getElementById("visualTarget"),
    acousticTarget: document.getElementById("acousticTarget"),
    acousticBtnText: document.getElementById("acousticBtnText"),

    resultsDrawer: document.getElementById("resultsDrawer"),
    resPlayerName: document.getElementById("resPlayerName"),
    finalAvgMs: document.getElementById("finalAvgMs"),
    reactionChart: document.getElementById("reactionChart"),
    resultsTableBody: document.getElementById("resultsTableBody"),
    exportCsvBtn: document.getElementById("exportCsvBtn"),
    restartSessionBtn: document.getElementById("restartSessionBtn")
  };

  function applyTheme(theme) {
    state.theme = theme === "light" ? "light" : "dark";
    const isLight = state.theme === "light";
    document.body.classList.toggle("light-mode", isLight);
    el.themeIcon.textContent = isLight ? "🌙" : "☀️";
    el.themeLabel.textContent = isLight ? "Dark Mode" : "Light Mode";
    try {
      localStorage.setItem(THEME_STORAGE_KEY, state.theme);
    } catch (_) {
    }
    if (state.results.length > 0 && state.phase === "finished") {
      renderChart();
    }
  }

  function initTheme() {
    let saved = null;
    try {
      saved = localStorage.getItem(THEME_STORAGE_KEY);
    } catch (_) {
      saved = null;
    }
    if (saved === "light" || saved === "dark") {
      applyTheme(saved);
    } else if (window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches) {
      applyTheme("light");
    } else {
      applyTheme("dark");
    }
  }

  el.themeToggleBtn.addEventListener("click", () => {
    applyTheme(state.theme === "dark" ? "light" : "dark");
  });

  function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function buildSizeQueue(count) {
    const pool = [];
    while (pool.length < count) {
      pool.push(...shuffleArray(RANDOM_SIZES_PX));
    }
    const queue = pool.slice(0, count);

    for (let i = 1; i < queue.length; i++) {
      if (queue[i] === queue[i - 1]) {
        const swapIdx = queue.findIndex((val, idx) => idx > i && val !== queue[i - 1]);
        if (swapIdx !== -1) {
          [queue[i], queue[swapIdx]] = [queue[swapIdx], queue[i]];
        }
      }
    }
    return queue;
  }

  function pickNextRandomSize() {
    if (state.sizeQueue.length === 0) {
      state.sizeQueue = buildSizeQueue(Math.max(state.totalTargets, RANDOM_SIZES_PX.length));
    }
    let next = state.sizeQueue.shift();
    if (next === state.lastSizePx && RANDOM_SIZES_PX.length > 1) {
      const altIndex = state.sizeQueue.findIndex((s) => s !== state.lastSizePx);
      if (altIndex !== -1) {
        const alt = state.sizeQueue[altIndex];
        state.sizeQueue[altIndex] = next;
        next = alt;
      } else {
        const fallback = RANDOM_SIZES_PX.filter((s) => s !== state.lastSizePx);
        next = fallback[Math.floor(Math.random() * fallback.length)];
      }
    }
    state.lastSizePx = next;
    return next;
  }

  function ensureAudioContext() {
    try {
      if (!state.audioCtx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          state.audioCtx = new AudioCtx();
        }
      }
      if (state.audioCtx && state.audioCtx.state === "suspended") {
        state.audioCtx.resume();
      }
    } catch (_) {
    }
  }

  function playBeep(frequency = 920, durationSec = 0.28) {
    ensureAudioContext();
    if (!state.audioCtx) return;
    try {
      const ctx = state.audioCtx;
      const now = ctx.currentTime;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(frequency, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.75, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + durationSec + 0.02);
    } catch (_) {
    }
  }

  function clearPendingTimer() {
    if (state.waitTimerId !== null) {
      clearTimeout(state.waitTimerId);
      state.waitTimerId = null;
    }
  }

  function destroyChart() {
    if (state.chartInstance) {
      state.chartInstance.destroy();
      state.chartInstance = null;
    }
  }

  function showScreen(key) {
    clearPendingTimer();
    state.phase = "idle";
    Object.values(screens).forEach((s) => s.classList.remove("active"));
    screens[key].classList.add("active");
  }

  el.nameForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const name = el.playerNameInput.value.trim();
    if (!name) return;

    state.playerName = name;
    el.displayPlayerName.textContent = name;
    el.playerBadge.classList.remove("hidden");
    showScreen("mode");
  });

  el.changePlayerBtn.addEventListener("click", () => {
    el.playerNameInput.value = state.playerName;
    showScreen("name");
    el.playerNameInput.focus();
  });

  el.selectVisualBtn.addEventListener("click", () => setupMode("visuell"));
  el.selectAcousticBtn.addEventListener("click", () => {
    ensureAudioContext();
    setupMode("akustisch");
  });

  el.backToModeBtn.addEventListener("click", () => showScreen("mode"));

  function setupMode(mode) {
    state.mode = mode;
    if (mode === "visuell") {
      el.activeModeLabel.textContent = "Modus: Visuell 👁️";
      el.visualControls.classList.remove("hidden");
      el.acousticControls.classList.add("hidden");
    } else {
      el.activeModeLabel.textContent = "Modus: Akustisch 🔊";
      el.visualControls.classList.add("hidden");
      el.acousticControls.classList.remove("hidden");
    }
    showScreen("game");
    prepareFreshSession();
  }

  function syncTargetCount(newCount) {
    const parsed = parseInt(newCount, 10);
    const clamped = Math.max(MIN_TARGETS, Math.min(MAX_TARGETS, Number.isNaN(parsed) ? 5 : parsed));
    state.totalTargets = clamped;
    el.customCountInput.value = String(clamped);

    el.countPresets.querySelectorAll(".count-btn").forEach((btn) => {
      btn.classList.toggle("active", Number(btn.dataset.count) === clamped);
    });

    if (state.phase === "idle" || state.phase === "finished") {
      prepareFreshSession();
    }
  }

  el.countPresets.addEventListener("click", (e) => {
    const btn = e.target.closest(".count-btn");
    if (!btn) return;
    syncTargetCount(Number(btn.dataset.count));
  });

  el.customCountInput.addEventListener("change", () => {
    syncTargetCount(el.customCountInput.value);
  });

  el.emojiPicker.addEventListener("click", (e) => {
    const btn = e.target.closest(".emoji-btn");
    if (!btn) return;
    el.emojiPicker.querySelectorAll(".emoji-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    state.emoji = btn.dataset.emoji;
    el.visualTarget.textContent = state.emoji;
  });

  el.testSoundBtn.addEventListener("click", () => playBeep(920, 0.28));

  el.gameArena.addEventListener("pointermove", (e) => {
    const rect = el.gameArena.getBoundingClientRect();
    state.lastPointerPos = {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top
    };
  });

  function clearTooEarlyVisuals() {
    el.gameArena.classList.remove("too-early-state");
    el.arenaOverlay.classList.remove("too-early-overlay");
    el.overlayIcon.textContent = "⏱️";
  }

  function prepareFreshSession() {
    clearPendingTimer();
    clearTooEarlyVisuals();
    destroyChart();
    state.phase = "idle";
    state.completedCount = 0;
    state.results = [];
    state.sizeQueue = buildSizeQueue(state.totalTargets);
    state.lastSizePx = null;

    el.visualTarget.classList.add("hidden");
    el.acousticTarget.classList.add("hidden");
    el.acousticTarget.classList.remove("active-tone");
    el.resultsDrawer.classList.add("hidden");
    el.resultsTableBody.innerHTML = "";

    el.gameArena.classList.remove("waiting", "ready");
    el.arenaOverlay.classList.remove("hidden");
    el.overlayTitle.textContent = `${state.totalTargets} Ziele bereit`;
    el.overlayText.textContent =
      state.mode === "visuell"
        ? `Es erscheinen ${state.totalTargets} Ziele mit zufälliger Größe (30, 60 oder 120 px). Klicke jedes Ziel so schnell wie möglich an!`
        : `Es folgen ${state.totalTargets} akustische Signale. Reagiere jeweils sofort auf den Button in der Mitte!`;
    el.overlayStartBtn.textContent = "Jetzt starten";

    el.startSessionBtn.disabled = false;
    el.startSessionBtn.textContent = "Durchlauf starten";
    el.statusMessage.textContent = `Bereit für ${state.totalTargets} Ziele.`;
    setFeedback("", "");
    updateStatsUI();
  }

  function startSession() {
    syncTargetCount(el.customCountInput.value);
    clearPendingTimer();
    clearTooEarlyVisuals();
    destroyChart();
    state.completedCount = 0;
    state.results = [];
    state.sizeQueue = buildSizeQueue(state.totalTargets);
    state.lastSizePx = null;

    el.resultsDrawer.classList.add("hidden");
    el.resultsTableBody.innerHTML = "";
    el.arenaOverlay.classList.add("hidden");
    el.startSessionBtn.disabled = true;
    el.startSessionBtn.textContent = "Läuft...";
    setFeedback("", "");
    updateStatsUI();

    if (state.mode === "akustisch") {
      ensureAudioContext();
      el.acousticTarget.classList.remove("hidden");
    }

    scheduleNextTarget();
  }

  function scheduleNextTarget() {
    clearPendingTimer();

    if (state.completedCount >= state.totalTargets) {
      finishSession();
      return;
    }

    state.phase = "waiting";
    el.gameArena.classList.remove("ready");
    el.gameArena.classList.add("waiting");

    const nextNum = state.completedCount + 1;

    if (state.mode === "visuell") {
      el.visualTarget.classList.add("hidden");
      el.statusMessage.textContent = `Ziel ${nextNum} von ${state.totalTargets} — warte auf Erscheinen...`;
    } else {
      el.acousticTarget.classList.remove("hidden", "active-tone");
      el.acousticBtnText.textContent = "WARTE AUF TON...";
      el.statusMessage.textContent = `Signal ${nextNum} von ${state.totalTargets} — höre auf den Ton...`;
    }

    const delay = Math.floor(Math.random() * (MAX_DELAY_MS - MIN_DELAY_MS + 1)) + MIN_DELAY_MS;
    state.waitTimerId = setTimeout(showStimulus, delay);
  }

  function showStimulus() {
    state.waitTimerId = null;
    if (state.phase !== "waiting") return;

    state.phase = "stimulus";
    el.gameArena.classList.remove("waiting");
    el.gameArena.classList.add("ready");

    if (state.mode === "visuell") {
      state.currentSizePx = pickNextRandomSize();
      placeVisualTarget(state.currentSizePx);
      el.visualTarget.classList.remove("hidden");
      el.statusMessage.textContent = `JETZT! Klicke Ziel ${state.completedCount + 1}/${state.totalTargets} (${state.currentSizePx} px)!`;

      requestAnimationFrame(() => {
        if (state.phase === "stimulus") {
          state.stimulusStartTime = performance.now();
        }
      });
    } else {
      state.currentSizePx = 210;
      el.acousticTarget.classList.remove("hidden");
      el.acousticTarget.classList.add("active-tone");
      el.acousticBtnText.textContent = "JETZT KLICKEN!";
      el.statusMessage.textContent = `TON! Reagiere auf Signal ${state.completedCount + 1}/${state.totalTargets}!`;
      playBeep(920, 0.28);
      state.stimulusStartTime = performance.now();
    }
  }

  function placeVisualTarget(sizePx) {
    const width = el.gameArena.clientWidth || 680;
    const height = el.gameArena.clientHeight || 460;
    const pad = 16;

    const maxX = Math.max(pad, width - sizePx - pad);
    const maxY = Math.max(pad, height - sizePx - pad);

    const x = Math.floor(Math.random() * (maxX - pad + 1)) + pad;
    const y = Math.floor(Math.random() * (maxY - pad + 1)) + pad;

    el.visualTarget.style.width = `${sizePx}px`;
    el.visualTarget.style.height = `${sizePx}px`;
    el.visualTarget.style.left = `${x}px`;
    el.visualTarget.style.top = `${y}px`;
    el.visualTarget.style.fontSize = `${Math.max(14, Math.round(sizePx * 0.54))}px`;
    el.visualTarget.textContent = state.emoji;

    const startX = state.lastPointerPos ? state.lastPointerPos.x : width / 2;
    const startY = state.lastPointerPos ? state.lastPointerPos.y : height / 2;
    const centerX = x + sizePx / 2;
    const centerY = y + sizePx / 2;
    state.currentDistancePx = Math.round(Math.hypot(centerX - startX, centerY - startY));
  }

  function handleTooEarly() {
    if (state.phase !== "waiting") return;
    clearPendingTimer();
    state.phase = "idle";

    el.gameArena.classList.remove("waiting", "ready");
    el.gameArena.classList.add("too-early-state");
    el.visualTarget.classList.add("hidden");
    el.acousticTarget.classList.add("hidden");
    el.acousticTarget.classList.remove("active-tone");

    setFeedback("Zu früh!", "warn");
    el.statusMessage.textContent = "Zu früh geklickt! Ziel wird nicht gezählt — klicke auf „Weiter“.";

    el.arenaOverlay.classList.remove("hidden");
    el.arenaOverlay.classList.add("too-early-overlay");
    el.overlayIcon.textContent = "⚠️";
    el.overlayTitle.textContent = "Zu früh!";
    el.overlayText.textContent = "Warte erst, bis das Ziel erscheint bzw. der Ton ertönt.";
    el.overlayStartBtn.textContent = "Weiter";
    el.startSessionBtn.disabled = false;
    el.startSessionBtn.textContent = "Weiter";
  }

  function resumeAfterEarlyClick() {
    clearTooEarlyVisuals();
    el.arenaOverlay.classList.add("hidden");
    el.startSessionBtn.disabled = true;
    el.startSessionBtn.textContent = "Läuft...";
    setFeedback("", "");
    if (state.mode === "akustisch") {
      el.acousticTarget.classList.remove("hidden");
    }
    scheduleNextTarget();
  }

  function recordHit(reactionTimeMs) {
    if (state.phase !== "stimulus") return;
    const ms = Math.max(1, Math.round(reactionTimeMs));
    state.completedCount += 1;

    state.results.push({
      index: state.completedCount,
      player: state.playerName,
      mode: state.mode,
      emoji: state.mode === "visuell" ? state.emoji : "Ton",
      sizePx: state.currentSizePx,
      distancePx: state.mode === "visuell" ? state.currentDistancePx : 0,
      timeMs: ms
    });

    updateStatsUI();
    setFeedback(`${state.currentSizePx}px · ${ms} ms`, "good");

    if (state.mode === "visuell") {
      el.visualTarget.classList.add("hidden");
    } else {
      el.acousticTarget.classList.remove("active-tone");
      el.acousticBtnText.textContent = "WARTE AUF TON...";
    }

    scheduleNextTarget();
  }

  function finishSession() {
    clearPendingTimer();
    clearTooEarlyVisuals();
    state.phase = "finished";
    const avg = getAverageMs();

    el.gameArena.classList.remove("waiting", "ready");
    el.visualTarget.classList.add("hidden");
    el.acousticTarget.classList.add("hidden");
    el.acousticTarget.classList.remove("active-tone");

    el.statusMessage.textContent = `Fertig! ${state.completedCount} Ziele abgeschlossen · Durchschnitt: ${avg} ms.`;
    el.arenaOverlay.classList.remove("hidden");
    el.overlayTitle.textContent = `Durchschnitt: ${avg} ms`;
    el.overlayText.textContent = `Alle ${state.completedCount} Ziele erfasst. Unten siehst du Diagramm, Tabelle und Durchschnitt.`;
    el.overlayStartBtn.textContent = "Erneut starten";

    el.startSessionBtn.disabled = false;
    el.startSessionBtn.textContent = "Neuer Durchlauf";

    renderResultsTable(avg);
    renderChart();
  }

  function handleStartButtonPress() {
    if (state.phase === "idle" && state.completedCount > 0 && state.completedCount < state.totalTargets) {
      resumeAfterEarlyClick();
    } else if (state.phase === "idle" || state.phase === "finished") {
      startSession();
    }
  }

  el.startSessionBtn.addEventListener("click", handleStartButtonPress);

  el.overlayStartBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    handleStartButtonPress();
  });

  el.visualTarget.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    if (state.mode !== "visuell" || state.phase !== "stimulus") return;
    recordHit(performance.now() - state.stimulusStartTime);
  });

  el.acousticTarget.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    if (state.mode !== "akustisch") return;
    if (state.phase === "waiting") {
      handleTooEarly();
    } else if (state.phase === "stimulus") {
      recordHit(performance.now() - state.stimulusStartTime);
    }
  });

  el.gameArena.addEventListener("pointerdown", () => {
    if (state.phase === "waiting") {
      handleTooEarly();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.code !== "Space" || !screens.game.classList.contains("active")) return;
    if (state.mode !== "akustisch") return;

    if (state.phase === "waiting") {
      e.preventDefault();
      handleTooEarly();
    } else if (state.phase === "stimulus") {
      e.preventDefault();
      recordHit(performance.now() - state.stimulusStartTime);
    }
  });

  function getAverageMs() {
    if (state.results.length === 0) return 0;
    const total = state.results.reduce((acc, item) => acc + item.timeMs, 0);
    return Math.round(total / state.results.length);
  }

  function updateStatsUI() {
    el.progressCounter.textContent = `${state.completedCount} / ${state.totalTargets}`;
    if (state.results.length === 0) {
      el.lastTimeLabel.textContent = "— ms";
      el.avgTimeLabel.textContent = "— ms";
    } else {
      const last = state.results[state.results.length - 1].timeMs;
      el.lastTimeLabel.textContent = `${last} ms`;
      el.avgTimeLabel.textContent = `${getAverageMs()} ms`;
    }
  }

  function setFeedback(text, type) {
    el.feedbackBadge.textContent = text;
    el.feedbackBadge.className = "live-feedback";
    if (type) el.feedbackBadge.classList.add(type);
  }

  function renderChart() {
    if (typeof Chart === "undefined" || !el.reactionChart) return;
    destroyChart();

    const isLight = state.theme === "light";
    const textColor = isLight ? "#111827" : "#eef1f6";
    const gridColor = isLight ? "#e5e7eb" : "#2c313c";
    const barColor = isLight ? "#0284c7" : "#38bdf8";

    const labels = state.results.map((r) =>
      r.mode === "visuell" ? `#${r.index} (${r.sizePx}px)` : `#${r.index} (Ton)`
    );
    const values = state.results.map((r) => r.timeMs);

    state.chartInstance = new Chart(el.reactionChart, {
      type: "bar",
      data: {
        labels,
        datasets: [
          {
            label: "Reaktionszeit (ms)",
            data: values,
            backgroundColor: barColor,
            borderRadius: 4
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            labels: { color: textColor }
          }
        },
        scales: {
          x: {
            ticks: { color: textColor },
            grid: { color: gridColor }
          },
          y: {
            beginAtZero: true,
            ticks: { color: textColor },
            grid: { color: gridColor },
            title: {
              display: true,
              text: "ms",
              color: textColor
            }
          }
        }
      }
    });
  }

  function renderResultsTable(avgMs) {
    el.resPlayerName.textContent = state.playerName;
    el.finalAvgMs.textContent = `${avgMs} ms`;
    el.resultsTableBody.innerHTML = state.results
      .map(
        (r) => `
        <tr>
          <td>#${r.index}</td>
          <td>${r.mode === "visuell" ? `Visuell (${r.emoji})` : "Akustisch"}</td>
          <td><strong>${r.sizePx} px</strong></td>
          <td>${r.mode === "visuell" ? `${r.distancePx} px` : "—"}</td>
          <td><strong>${r.timeMs} ms</strong></td>
        </tr>
      `
      )
      .join("");
    el.resultsDrawer.classList.remove("hidden");
  }

  el.restartSessionBtn.addEventListener("click", prepareFreshSession);

  el.exportCsvBtn.addEventListener("click", () => {
    if (state.results.length === 0) return;
    const avg = getAverageMs();
    const header = "Spieler;Ziel_Nr;Modus;Reiz;Zielgroesse_px;Distanz_px;Reaktionszeit_ms;Durchschnitt_ms\n";
    const rows = state.results
      .map(
        (r) =>
          `${r.player};${r.index};${r.mode};${r.emoji};${r.sizePx};${r.distancePx};${r.timeMs};${avg}`
      )
      .join("\n");

    const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `reaktionsspiel_${state.playerName.toLowerCase().replace(/\s+/g, "_")}_${state.mode}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  });

  initTheme();
})();