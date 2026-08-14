const express = require("express");
const http = require("http");
const path = require("path");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;
const rooms = new Map();

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.use(express.static(path.join(__dirname, "public")));

app.get("/health", (req, res) => {
  res.json({ ok: true, service: "3D Futbol", time: new Date().toISOString() });
});

function makeCode() {
  let code;
  do {
    code = Math.random().toString(36).slice(2, 7).toUpperCase();
  } while (rooms.has(code));
  return code;
}

function getRoom(code) {
  if (!rooms.has(code)) {
    rooms.set(code, { players: new Map(), started: false });
  }
  return rooms.get(code);
}

function publicPlayers(room) {
  return [...room.players.values()];
}

io.on("connection", (socket) => {
  socket.on("createRoom", ({ name }) => {
    const code = makeCode();
    const room = getRoom(code);

    room.players.set(socket.id, {
      id: socket.id,
      name: String(name || "Oyuncu").trim().slice(0, 16),
      team: null,
      x: 0,
      z: 4,
      rot: 0
    });

    socket.join(code);
    socket.data.room = code;

    socket.emit("roomJoined", {
      code,
      host: true,
      players: publicPlayers(room)
    });
    io.to(code).emit("players", publicPlayers(room));
  });

  socket.on("joinRoom", ({ code, name }) => {
    code = String(code || "").trim().toUpperCase();

    if (!rooms.has(code)) {
      socket.emit("errorMsg", "Bu oda bulunamadı.");
      return;
    }

    const room = rooms.get(code);

    if (room.players.size >= 4) {
      socket.emit("errorMsg", "Bu oda dolu.");
      return;
    }

    if (room.started) {
      socket.emit("errorMsg", "Bu maç zaten başladı.");
      return;
    }

    room.players.set(socket.id, {
      id: socket.id,
      name: String(name || "Oyuncu").trim().slice(0, 16),
      team: null,
      x: 0,
      z: 4,
      rot: 0
    });

    socket.join(code);
    socket.data.room = code;

    socket.emit("roomJoined", {
      code,
      host: false,
      players: publicPlayers(room)
    });
    io.to(code).emit("players", publicPlayers(room));
  });

  socket.on("chooseTeam", (team) => {
    const code = socket.data.room;
    const room = rooms.get(code);
    if (!room) return;

    const player = room.players.get(socket.id);
    if (!player) return;

    if (team !== "red" && team !== "blue") return;

    const count = [...room.players.values()]
      .filter((p) => p.team === team).length;

    if (count >= 2) {
      socket.emit("errorMsg", "Bu takım dolu. Diğer takımı seç.");
      return;
    }

    player.team = team;
    io.to(code).emit("players", publicPlayers(room));
  });

  socket.on("startMatch", () => {
    const code = socket.data.room;
    const room = rooms.get(code);
    if (!room) return;

    const players = publicPlayers(room);
    const red = players.filter((p) => p.team === "red").length;
    const blue = players.filter((p) => p.team === "blue").length;

    if (players.length !== 4) {
      socket.emit("errorMsg", "Maç için 4 oyuncu gerekli.");
      return;
    }

    if (red !== 2 || blue !== 2) {
      socket.emit("errorMsg", "Takımlar tam olarak 2'ye 2 olmalı.");
      return;
    }

    room.started = true;
    io.to(code).emit("matchStart");
  });

  socket.on("move", (data) => {
    const code = socket.data.room;
    const room = rooms.get(code);
    if (!room) return;

    const player = room.players.get(socket.id);
    if (!player) return;

    player.x = Math.max(-13, Math.min(13, Number(data.x) || 0));
    player.z = Math.max(-8, Math.min(8, Number(data.z) || 0));
    player.rot = Number(data.rot) || 0;

    socket.to(code).emit("playerMove", {
      id: socket.id,
      x: player.x,
      z: player.z,
      rot: player.rot
    });
  });

  socket.on("disconnect", () => {
    const code = socket.data.room;
    if (!code || !rooms.has(code)) return;

    const room = rooms.get(code);
    room.players.delete(socket.id);

    io.to(code).emit("players", publicPlayers(room));

    if (room.players.size === 0) {
      rooms.delete(code);
    }
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`3D Futbol sunucusu ${PORT} portunda çalışıyor.`);
});
