// backend/server.js
const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const mongoose = require("mongoose");
const http = require("http");
const { Server } = require("socket.io");
const userRoutes = require("./routes/userRoute");
const notesRoutes = require("./routes/notesRoute");
const Note = require("./models/note");
const jwt = require("jsonwebtoken");
const User = require("./models/user");

dotenv.config();

const app = express();
const PORT = process.env.PORT || 8080;

app.use(cors());
app.use(express.json());

mongoose
  .connect("mongodb://127.0.0.1:27017/notes")
  .then(() => console.log("connected to db"))
  .catch(console.error);

// mongoose
//   .connect(process.env.MONGO_URL, {
//     useNewUrlParser: true,
//     useUnifiedTopology: true,
//   })
//   .then(() => console.log("MongoDB connected"))
//   .catch((err) => console.error(err));

app.use("/api/auth/", userRoutes);
app.use("/api/notes", notesRoutes);

const server = http.createServer(app);
const onlineUsers = new Map();

const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
  },
});
app.set("io", io);

// middleware.. gets called everytime , when user intercept socket connecction
io.use(async (socket, next) => {
  const token = socket.handshake.auth.token;
  if (!token) {
    return next(new Error("No token provided"));
  }
  try {
    console.log("socket middleware working");
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id).select("_id email username");
    if (!user) return next(new Error("User not found"));
    socket.user = user;
    next();
  } catch (err) {
    console.log("auth error", err.message);
    next(new Error("Unauthorized"));
  }
});

io.on("connection", (socket) => {
  console.log("User connected: " + socket.id);

  // Join room based on note ID
  socket.on("join-note", async (noteId) => {
    const note = await Note.findById(noteId);
    if (!note) return socket.emit("error", "note not found");

    console.log("io.on");
    console.log(note);
    console.log(note.owner);
    console.log(socket.user._id);

    const isOwner = note.owner.equals(socket.user._id);
    const isCollaborator = note.collaborators.includes(socket.user._id);
    if (!isOwner && !isCollaborator) {
      return socket.emit("unauthorized", "You don't have access to this note");
    }
    socket.join(noteId);
    socket.noteId = noteId;

    if (!onlineUsers.has(noteId)) {
      onlineUsers.set(noteId, new Set());
    }

    onlineUsers.get(noteId).add(socket.user._id.toString());
    console.log("onlineUsers : ", onlineUsers);
    io.to(noteId).emit(
      "update-online-users",
      Array.from(onlineUsers.get(noteId))
    );

    socket.emit("authorized", "good to go");
    console.log(`User ${socket.id} joined room for note ${noteId}`);
  });

  // Broadcast changes to others in the same room
  socket.on("send-changes", ({ noteId, content }) => {
    console.log("contenet : ", content);
    socket.to(noteId).emit("receive-changes", content);
  });

  socket.on("note-changed", async ({ noteId, content }) => {
    try {
      // Update in DB
      const note = await Note.findById(noteId).populate("owner collaborators");

      const userId = socket.user._id.toString();
      const isOwner = note.owner._id.toString() === userId;
      const isCollaborator = note.collaborators.some(
        (c) => c._id.toString() === userId
      );

      if (!isOwner && !isCollaborator) {
        console.log("🚫 Unauthorized note change attempt by", userId);
        return socket.emit(
          "unauthorized",
          "You don't have access to this note"
        );
        return; // Exit early
      }
      await Note.findByIdAndUpdate(noteId, { content });

      // Broadcast to other clients in the room
      socket.to(noteId).emit("note-updated", { content });
    } catch (err) {
      console.error("Error saving note:", err);
    }
  });

  socket.on("send-note-changes", (data) => {
    // console.log("noteId", note._id);
    console.log("content : ", data);
    socket.to(data._id).emit("receive-notes-changes", data);
  });

  socket.on("leave-note", (noteId) => {
    if (onlineUsers.has(noteId)) {
      onlineUsers.get(noteId).delete(socket.user._id.toString());
      io.to(noteId).emit(
        "update-online-users",
        Array.from(onlineUsers.get(noteId))
      );
    }
    socket.leave(noteId);
  });

  socket.on("disconnect", () => {
    console.log("User disconnected: " + socket.id);

    const noteId = socket.noteId;
    if (noteId && onlineUsers.has(noteId)) {
      onlineUsers.get(noteId).delete(socket.user._id.toString());

      io.to(noteId).emit(
        "update-online-users",
        Array.from(onlineUsers.get(noteId))
      );
    }
  });
});

// io.on("connection");

server.listen(PORT, () => console.log(`server running on port ${PORT}`));
