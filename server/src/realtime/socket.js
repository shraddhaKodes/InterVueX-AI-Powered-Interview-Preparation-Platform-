import { Server as IOServer } from "socket.io";
import jwt from "jsonwebtoken";

const parseCookies = (cookieHeader = "") => {
  const cookies = {};

  cookieHeader.split(";").forEach((cookie) => {
    const [name, ...rest] = cookie.trim().split("=");
    if (!name) return;
    cookies[name] = decodeURIComponent(rest.join("="));
  });

  return cookies;
};

// Attach Socket.IO to an existing HTTP/S Express server.
// Usage: initSocket(server) in server bootstrap.
export const initSocket = (httpServer, expressApp) => {
  const io = new IOServer(httpServer, {
    cors: {
      origin: process.env.CLIENT_URL,
      credentials: true,
      methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    },
  });

  // Expose globally so controllers/services can emit without plumbing through imports.
  globalThis.__io = io;

  // Optional: also attach to app for cleaner access
  if (expressApp) {
    expressApp.set("io", io);
  }

  // room mapping: userId -> socket room
  io.use((socket, next) => {
    try {
      const cookies = parseCookies(socket?.handshake?.headers?.cookie || "");
      const token = cookies.token;

      if (!token) return next();

      const decoded = jwt.verify(token, process.env.JWT_SECRET_KEY);

      socket.data.user = decoded;

      next();
    } catch (e) {
      next();
    }
  });

  io.on("connection", (socket) => {
    const userId = socket?.data?.user?.id || socket?.data?.user?._id;
    if (userId) socket.join(String(userId));

    socket.on("disconnect", () => {
      // no-op
    });
  });

  // Helper for server-side emissions
  io.safeToUser = (userId, event, payload) => {
    if (!userId) return;
    io.to(String(userId)).emit(event, payload);
  };

  return io;
};
