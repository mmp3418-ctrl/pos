#!/usr/bin/env node
/**
 * جسر طباعة محلي لنقطة البيع.
 * يستمع على 127.0.0.1:17890 ويعيد توجيه حمولة ESC/POS إلى طابعة شبكة على المنفذ 9100.
 *
 * التشغيل:
 *   node scripts/print-bridge.mjs --printer-host 192.168.1.50 --printer-port 9100
 */
import http from "node:http";
import net from "node:net";

const args = process.argv.slice(2);
const readArg = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};

const listenPort = Number(readArg("--port", "17890"));
const printerHost = readArg("--printer-host", "");
const printerPort = Number(readArg("--printer-port", "9100"));

function sendRaw(bytes) {
  return new Promise((resolve, reject) => {
    if (!printerHost) {
      reject(new Error("printer-host missing"));
      return;
    }
    const socket = net.connect({ host: printerHost, port: printerPort }, () => {
      socket.write(bytes, () => socket.end());
    });
    socket.setTimeout(4000, () => {
      socket.destroy();
      reject(new Error("printer timeout"));
    });
    socket.on("error", reject);
    socket.on("close", resolve);
  });
}

const server = http.createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }
  if (req.method === "GET" && req.url === "/health") {
    res.writeHead(printerHost ? 200 : 503, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: Boolean(printerHost), printerHost, printerPort }));
    return;
  }
  if (req.method === "POST" && req.url === "/print") {
    const chunks = [];
    for await (const chunk of req) {
      chunks.push(chunk);
    }
    try {
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      const raw = Buffer.from(String(body.escpos_base64 ?? ""), "base64");
      if (!raw.length) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: "empty payload" }));
        return;
      }
      await sendRaw(raw);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
    } catch (error) {
      res.writeHead(503, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : "print failed" }));
    }
    return;
  }
  res.writeHead(404);
  res.end();
});

server.listen(listenPort, "127.0.0.1", () => {
  console.log(`print bridge http://127.0.0.1:${listenPort} -> ${printerHost || "(no printer)"}:${printerPort}`);
});
