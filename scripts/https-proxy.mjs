// HTTPS in front of the production server (`next start` only speaks plain http).
// Uses the shop certificate from `npm run cert` (.certs/), which the phones already trust.
//
//   npm run build            (once, after code changes)
//   npm run start:https      runs `next start` on 127.0.0.1:3001 (not reachable from the network)
//                            and this proxy on https://0.0.0.0:3000 for the PCs and phones
//
// Env: HTTPS_PORT (default 3000), APP_PORT (default 3001).
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";

const HTTPS_PORT = Number(process.env.HTTPS_PORT ?? 3000);
const APP_PORT = Number(process.env.APP_PORT ?? 3001);

// The app itself, only on this machine; everything from outside comes through HTTPS.
const app = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(APP_PORT)],
  { stdio: "inherit" },
);
app.on("exit", (code) => process.exit(code ?? 1));
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => app.kill(sig));

const tls = {
  key: readFileSync(".certs/server.key"),
  cert: readFileSync(".certs/server.crt"),
};

const server = https.createServer(tls, (req, res) => {
  const upstream = http.request(
    {
      host: "127.0.0.1",
      port: APP_PORT,
      method: req.method,
      path: req.url,
      // Keep the Host header so Next's server-action origin check matches the phone's address.
      headers: {
        ...req.headers,
        "x-forwarded-proto": "https",
        "x-forwarded-for": req.socket.remoteAddress ?? "",
      },
    },
    (up) => {
      res.writeHead(up.statusCode ?? 502, up.headers);
      up.pipe(res);
    },
  );
  upstream.on("error", () => {
    if (!res.headersSent) res.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
    res.end("The app is starting or stopped. Try again in a moment.");
  });
  req.pipe(upstream);
});

server.listen(HTTPS_PORT, "0.0.0.0", () => {
  console.log(`HTTPS proxy: https://0.0.0.0:${HTTPS_PORT} -> http://127.0.0.1:${APP_PORT}`);
});
