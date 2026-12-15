const socket = io();

const wheelEl = document.getElementById("wheel");
const wheelwrap = document.getElementById("wheelwrap");
const spin = document.getElementById("spin");
const statusEl = document.getElementById("status");
const picked = document.getElementById("picked");
const labels = document.getElementById("labels");
const remainingEl = document.getElementById("remaining");

const regForm = document.getElementById("reg-form");
const playerInput = document.getElementById("player-name");
const regBadge = document.getElementById("reg-badge");
const regInfo = document.getElementById("reg-info");

const myResultBadge = document.getElementById("my-result-badge");
const myResultText = document.getElementById("my-result-text");

const adminPinInput = document.getElementById("admin-pin");
const adminUnlockBtn = document.getElementById("admin-unlock");
const adminContent = document.getElementById("admin-content");
const adminStatus = document.getElementById("admin-status");
const adminResultsEl = document.getElementById("admin-results");
const adminNResults = document.getElementById("admin-nresults");
const adminResetBtn = document.getElementById("admin-reset");
const adminCopyBtn = document.getElementById("admin-copy");
const adminMsg = document.getElementById("admin-msg");

const allColors = [
 // { id: "red", name: "Красный", emoji: "🔴", hex: "#ef4444" },
 // { id: "blue", name: "Синий", emoji: "🔵", hex: "#3b82f6" },
  { id: "green", name: "Зелёный", emoji: "🟢", hex: "#22c55e" },
  { id: "yellow", name: "Жёлтый", emoji: "🟡", hex: "#eab308" },
//  { id: "purple", name: "Фиолетовый", emoji: "🟣", hex: "#a855f7" },
 // { id: "orange", name: "Оранжевый", emoji: "🟠", hex: "#f97316" },
 // { id: "pink", name: "Розовый", emoji: "🩷", hex: "#ec4899" }
];

const STORAGE_KEY = "color_party_player_name";
let currentPlayer = localStorage.getItem(STORAGE_KEY) || "";
let myResult = null;
let latestPublicState = null;
let wheelColors = [...allColors];
let adminResults = [];
let adminUnlocked = false;
let rotation = 0;
let animating = false;
let spinFinishTimer = null;

function getWheelColorsFromState(s) {
  if (!s || !Array.isArray(s.remaining)) return [...allColors];
  return allColors.filter((c) => s.remaining.some((r) => r.name === c.name));
}

function drawWheel(activeColors) {
  wheelColors = activeColors.length ? activeColors : [];
  labels.innerHTML = "";

  if (!wheelColors.length) {
    wheelEl.style.background = "rgba(255,255,255,0.08)";
    return;
  }

  const count = wheelColors.length;
  const step = 360 / count;

  const stops = wheelColors.map((c, idx) => {
    const start = (idx * step).toFixed(2);
    const end = ((idx + 1) * step).toFixed(2);
    return `${c.hex} ${start}deg ${end}deg`;
  });
  wheelEl.style.background = `conic-gradient(${stops.join(", ")})`;

  const radius = wheelEl.clientWidth * 0.34;
  wheelColors.forEach((c, i) => {
    const angleDeg = i * step + step / 2 - 90;
    const a = angleDeg * (Math.PI / 180);
    const el = document.createElement("div");
    el.className = "label";
    el.textContent = c.emoji + " " + c.name;
    el.style.transform = `translate(-50%,-50%) translate(${Math.cos(a) * radius}px,${Math.sin(a) * radius}px)`;
    labels.appendChild(el);
  });
}

drawWheel(allColors);
window.addEventListener("resize", () => {
  if (!animating) drawWheel(wheelColors);
});

function renderMyResult() {
  if (!currentPlayer) {
    if (myResultBadge) myResultBadge.textContent = "Не вошёл";
    if (myResultText) myResultText.textContent = "Введи имя, чтобы крутить барабан и увидеть свой результат.";
    return;
  }

  if (myResult) {
    if (myResultBadge) myResultBadge.textContent = `№${myResult.number}`;
    if (myResultText) {
      myResultText.innerHTML = `<strong>${currentPlayer}</strong>, твой цвет: <strong>${myResult.color.emoji} ${myResult.color.name}</strong>${myResult.at ? ` (${myResult.at})` : ""}.`;
    }
  } else {
    if (myResultBadge) myResultBadge.textContent = "Ещё не крутил";
    if (myResultText) {
      myResultText.textContent = `${currentPlayer}, ты ещё не получил цвет. Нажми «КРУТИТЬ БАРАБАН».`;
    }
  }
}

function syncPlayerUI() {
  if (currentPlayer) {
    if (playerInput) playerInput.value = currentPlayer;
    if (regBadge) regBadge.textContent = "Участник: " + currentPlayer;
    if (regInfo) {
      regInfo.textContent = myResult
        ? "Твой цвет уже закреплён (смотри в блоке «Мой результат»). Повторное вращение недоступно."
        : `Ты вошёл как «${currentPlayer}». Можешь крутить барабан один раз.`;
    }
  } else {
    if (regBadge) regBadge.textContent = "Не вошёл";
    if (regInfo) regInfo.textContent = "Укажи имя, чтобы закрепить за собой выпавший цвет.";
  }
  renderMyResult();
}

function renderAdminResults() {
  if (!adminUnlocked || !adminResultsEl) return;
  if (adminNResults) adminNResults.textContent = adminResults.length + " участников";
  adminResultsEl.innerHTML = "";
  if (!adminResults.length) {
    adminResultsEl.innerHTML = "<li>Пока никто не крутил барабан</li>";
    return;
  }
  adminResults.forEach((r) => {
    const li = document.createElement("li");
    li.textContent = `${r.number}. ${r.playerName} — ${r.color.emoji} ${r.color.name}${r.at ? ` (${r.at})` : ""}`;
    adminResultsEl.appendChild(li);
  });
}

function render(s) {
  latestPublicState = s;
  syncPlayerUI();

  if (!animating) {
    drawWheel(getWheelColorsFromState(s));
  }

  if (remainingEl) remainingEl.innerHTML = "";
  const countEl = document.getElementById("count");
  const barEl = document.getElementById("bar");
  if (countEl) countEl.textContent = s.available + " / " + s.total;
  if (barEl) barEl.style.width = (s.available / s.total) * 100 + "%";

  spin.disabled =
    !currentPlayer ||
    Boolean(myResult) ||
    s.spinning ||
    s.available === 0 ||
    animating;

  if (animating) return;

  if (s.available === 0) {
    statusEl.textContent = "Все слоты распределены! 🎉";
  } else if (!currentPlayer) {
    statusEl.textContent = "Сначала введи имя в блоке регистрации выше.";
  } else if (myResult) {
    statusEl.textContent = `${currentPlayer}, твой результат сохранён в блоке «Мой результат».`;
  } else if (s.spinning) {
    statusEl.textContent = "Кто-то сейчас крутит барабан…";
  } else {
    statusEl.textContent = `${currentPlayer}, барабан готов. Можно крутить!`;
  }
}

if (regForm) {
  regForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const name = (playerInput ? playerInput.value : "").trim();
    if (!name) {
      if (regInfo) regInfo.textContent = "Пожалуйста, введи имя.";
      return;
    }
    socket.emit("register", name);
  });
}

socket.on("connect", () => {
  if (!animating) {
    statusEl.textContent = "Подключено к общему барабану";
  }
  if (currentPlayer) {
    socket.emit("register", currentPlayer);
  }
  if (adminUnlocked && adminPinInput && adminPinInput.value.trim()) {
    socket.emit("admin:auth", adminPinInput.value.trim());
  }
});

socket.on("disconnect", () => {
  clearTimeout(spinFinishTimer);
  animating = false;
  statusEl.textContent = "Связь потеряна, переподключаемся…";
  spin.disabled = true;
});

socket.on("registerError", (d) => {
  if (regInfo) regInfo.textContent = d.message;
});

socket.on("registered", (d) => {
  currentPlayer = d.playerName;
  localStorage.setItem(STORAGE_KEY, currentPlayer);
  myResult = d.myResult || null;
  if (myResult && !animating) {
    picked.textContent = `${myResult.color.emoji} ${myResult.color.name}`;
  }
  syncPlayerUI();
  if (latestPublicState) render(latestPublicState);
});

socket.on("myResult", (r) => {
  myResult = r;
  if (!animating) {
    picked.textContent = `${r.color.emoji} ${r.color.name}`;
  }
  syncPlayerUI();
  if (latestPublicState) render(latestPublicState);
});

socket.on("state", render);

socket.on("spinDenied", (d) => {
  clearTimeout(spinFinishTimer);
  animating = false;
  statusEl.textContent = d.message;
  if (latestPublicState) {
    drawWheel(getWheelColorsFromState(latestPublicState));
    render(latestPublicState);
  }
});

socket.on("spinResult", (d) => {
  const active = wheelColors.length ? wheelColors : getWheelColorsFromState(latestPublicState);
  const count = active.length || 1;
  const i = active.findIndex((c) => c.name === d.color.name);
  const segment = 360 / count;
  const idx = i >= 0 ? i : 0;
  const target = (360 - (idx * segment + segment / 2)) % 360;
  const delta = (target - (rotation % 360) + 360) % 360;
  rotation += 360 * 5 + delta;

  animating = true;
  spin.disabled = true;
  wheelwrap.style.transform = `rotate(${rotation}deg)`;

  clearTimeout(spinFinishTimer);
  spinFinishTimer = setTimeout(() => {
    animating = false;
    picked.textContent = `${d.color.emoji} ${d.color.name}`;
    statusEl.textContent = "Вращение завершено.";
    if (latestPublicState) {
      drawWheel(getWheelColorsFromState(latestPublicState));
      render(latestPublicState);
    }
  }, 3300);
});

socket.on("resetDone", () => {
  clearTimeout(spinFinishTimer);
  animating = false;
  myResult = null;
  picked.textContent = "";
  rotation = 0;
  wheelwrap.style.transform = "rotate(0deg)";
  drawWheel(allColors);
  syncPlayerUI();
  if (adminMsg) adminMsg.textContent = "Жеребьёвка сброшена, можно начинать заново.";
});

spin.addEventListener("click", () => {
  if (animating || spin.disabled || !currentPlayer) return;
  animating = true;
  spin.disabled = true;
  picked.textContent = "";
  statusEl.textContent = `${currentPlayer} крутит барабан…`;
  socket.emit("spin", currentPlayer);
  clearTimeout(spinFinishTimer);
  spinFinishTimer = setTimeout(() => {
    if (animating) {
      animating = false;
      if (latestPublicState) render(latestPublicState);
    }
  }, 4200);
});

if (adminUnlockBtn) {
  adminUnlockBtn.addEventListener("click", () => {
    const pin = (adminPinInput ? adminPinInput.value : "").trim();
    if (!pin) {
      if (adminMsg) adminMsg.textContent = "Введи PIN-код.";
      return;
    }
    socket.emit("admin:auth", pin);
  });
}

socket.on("admin:authenticated", (d) => {
  adminUnlocked = true;
  adminResults = d.results || [];
  if (adminStatus) adminStatus.textContent = "Открыто";
  if (adminContent) adminContent.style.display = "block";
  if (adminMsg) adminMsg.textContent = "Доступ к сводным результатам открыт.";
  renderAdminResults();
});

socket.on("admin:results", (d) => {
  if (!adminUnlocked) return;
  adminResults = d.results || [];
  renderAdminResults();
});

socket.on("admin:error", (d) => {
  adminUnlocked = false;
  if (adminStatus) adminStatus.textContent = "Ошибка входа";
  if (adminContent) adminContent.style.display = "none";
  if (adminMsg) adminMsg.textContent = d.message;
});

if (adminResetBtn) {
  adminResetBtn.addEventListener("click", () => {
    if (!adminUnlocked) return;
    socket.emit("admin:reset", adminPinInput ? adminPinInput.value.trim() : "");
  });
}

if (adminCopyBtn) {
  adminCopyBtn.addEventListener("click", async () => {
    if (!adminUnlocked || !adminResults.length) {
      if (adminMsg) adminMsg.textContent = "Пока нет результатов для копирования.";
      return;
    }
    const text = adminResults
      .map((r) => `${r.number}. ${r.playerName} — ${r.color.emoji} ${r.color.name}`)
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      if (adminMsg) adminMsg.textContent = "Список результатов скопирован в буфер обмена.";
    } catch {
      if (adminMsg) adminMsg.textContent = "Не удалось скопировать автоматически.";
    }
  });
}

syncPlayerUI();