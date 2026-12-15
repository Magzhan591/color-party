const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const crypto = require("crypto");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;
const ADMIN_PIN = process.env.ADMIN_PIN || "1234";

const initial = [
 // { id: "red", name: "Красный", emoji: "🔴" },
 // { id: "blue", name: "Синий", emoji: "🔵" },
  { id: "green", name: "Зелёный", emoji: "🟢" },
  { id: "yellow", name: "Жёлтый", emoji: "🟡" },
 // { id: "purple", name: "Фиолетовый", emoji: "🟣" },
//  { id: "orange", name: "Оранжевый", emoji: "🟠" },
  //{ id: "pink", name: "Розовый", emoji: "🩷" }
];

let remaining = [...initial];
let results = []; // { id, playerName, color, number, at }
let registeredPlayers = new Set(); // нормализованные имена (lowercase)
let spinning = false;
let lastSpin = 0;

function normalizeName(name) {
  return String(name || "").trim().replace(/\s+/g, " ");
}

function getState() {
  return {
    remaining,
    results,
    spinning,
    total: initial.length,
    available: remaining.length
  };
}

app.use(express.static("public"));
app.get("/health", (_, r) => r.json({ ok: true, ...getState() }));

io.on("connection", (s) => {
  s.emit("state", getState());

  s.on("register", (rawName) => {
    const name = normalizeName(rawName);
    if (!name) {
      s.emit("registerError", { message: "Введи своё имя." });
      return;
    }
    if (name.length > 30) {
      s.emit("registerError", { message: "Имя слишком длинное (максимум 30 символов)." });
      return;
    }

    const key = name.toLowerCase();
    const existingResult = results.find((r) => r.playerName.toLowerCase() === key);

    if (existingResult) {
      // Участник уже зарегистрирован и уже крутил барабан — восстанавливаем его сессию
      s.data.playerName = existingResult.playerName;
      s.emit("registered", {
        playerName: existingResult.playerName,
        alreadySpun: true,
        result: existingResult
      });
      return;
    }

    if (registeredPlayers.has(key) && s.data.playerName?.toLowerCase() !== key) {
      s.emit("registerError", { message: "Это имя уже занято другим участником." });
      return;
    }

    registeredPlayers.add(key);
    s.data.playerName = name;
    s.emit("registered", {
      playerName: name,
      alreadySpun: false,
      result: null
    });
  });

  s.on("spin", (rawName) => {
    const now = Date.now();
    const playerName = normalizeName(s.data.playerName || rawName);

    if (!playerName) {
      s.emit("spinDenied", { message: "Сначала введи своё имя для регистрации." });
      return;
    }

    const key = playerName.toLowerCase();
    const alreadyGotColor = results.some((r) => r.playerName.toLowerCase() === key);
    if (alreadyGotColor) {
      s.emit("spinDenied", { message: `${playerName}, ты уже крутил барабан и получил свой цвет.` });
      return;
    }

    if (spinning || !remaining.length || now - lastSpin < 1200) {
      s.emit("spinDenied", {
        message: !remaining.length
          ? "Все цвета уже распределены."
          : "Подожди, сейчас выполняется вращение."
      });
      return;
    }

    registeredPlayers.add(key);
    s.data.playerName = playerName;
    spinning = true;
    lastSpin = now;
    io.emit("state", getState());

    const color = remaining[crypto.randomInt(remaining.length)];

    setTimeout(() => {
      remaining = remaining.filter((c) => c.id !== color.id);
      const entry = {
        id: crypto.randomUUID(),
        playerName,
        color,
        number: results.length + 1,
        at: new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })
      };
      results.push(entry);
      spinning = false;

      io.emit("spinResult", { color, playerName, entry });
      io.emit("state", getState());
    }, 3200);
  });

  s.on("admin:reset", (pin) => {
    if (String(pin || "") !== String(ADMIN_PIN)) {
      s.emit("admin:error", { message: "Неверный PIN-код администратора." });
      return;
    }
    remaining = [...initial];
    results = [];
    registeredPlayers = new Set();
    spinning = false;
    lastSpin = 0;
    io.emit("resetDone");
    io.emit("state", getState());
  });
});

app.get("/results", (req, res) => {
  if (String(req.query.pin || "") !== String(ADMIN_PIN)) {
    return res.status(403).json({ error: "Forbidden" });
  }
  res.json({
    total: initial.length,
    available: remaining.length,
    results
  });
});

server.listen(PORT, () => console.log(`Color Party wheel: http://localhost:${PORT}`));