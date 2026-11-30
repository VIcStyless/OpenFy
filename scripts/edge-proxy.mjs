// SPDX-License-Identifier: AGPL-3.0-only
// Minimal single-port edge proxy for one-machine deployments (Fly.io shared IPv4 only serves
// 80/443): /socket.io/* (incl. WebSocket upgrades) → realtime, everything else → Next.js.
import http from "node:http";
import net from "node:net";

const PORT = Number(process.env.EDGE_PORT ?? 8080);
const WEB = Number(process.env.WEB_PORT ?? 3000);
const RT = Number(process.env.REALTIME_PORT ?? 4001);
const upstream = (url = "/") => (url === "/socket.io" || url.startsWith("/socket.io/") ? RT : WEB);

const server = http.createServer((req, res) => {
  const up = http.request({ host: "127.0.0.1", port: upstream(req.url), path: req.url, method: req.method, headers: req.headers }, (r) => {
    res.writeHead(r.statusCode ?? 502, r.rawHeaders);
    r.pipe(res);
  });
  up.on("error", () => {
    if (!res.headersSent) res.writeHead(502, { "Content-Type": "text/plain" });
    res.end("OpenFy is starting up — try again in a few seconds.");
  });
  req.pipe(up);
});

server.on("upgrade", (req, socket, head) => {
  const up = net.connect(upstream(req.url), "127.0.0.1", () => {
    let raw = `${req.method} ${req.url} HTTP/${req.httpVersion}\r\n`;
    for (let i = 0; i < req.rawHeaders.length; i += 2) raw += `${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}\r\n`;
    up.write(raw + "\r\n");
    if (head?.length) up.write(head);
    socket.pipe(up).pipe(socket);
  });
  up.on("error", () => socket.destroy());
  socket.on("error", () => up.destroy());
});

server.listen(PORT, "0.0.0.0", () => console.log(`[edge] listening on :${PORT} → web :${WEB}, realtime :${RT}`));
