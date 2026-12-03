// Runs before `npm run dev:https` and `npm run start:https`.
//
// When this PC moves to another network (shop Wi-Fi, phone hotspot, ...) it gets a
// new address, and the HTTPS certificate no longer matches it: phones then refuse
// to open the app. This script checks the certificate against the PC's current
// addresses and, if one is missing, renews the server certificate with the SAME
// private CA (.certs/ca.key). Phones that installed ca.crt keep trusting it, so
// nothing has to be done on the phones.
//
// Addresses the certificate already had are kept, so going back and forth between
// two networks doesn't renew it every time. It also prints the address to open.
//
// Needs .certs/ca.crt and ca.key (made once by `npm run cert -- <ip>`).
import { spawnSync } from "node:child_process";
import { X509Certificate } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".certs");
const file = (name) => path.join(dir, name);
const port = process.env.HTTPS_PORT ?? "3000";

/** IPv4 addresses other devices can reach this PC on (skips loopback and 169.254.x.x). */
function currentAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family === "IPv4" && !a.internal && !a.address.startsWith("169.254.")) out.push(a.address);
    }
  }
  return [...new Set(out)];
}

/** The IPs and names the current server certificate covers. */
function certificateNames() {
  if (!existsSync(file("server.crt"))) return { ips: [], dns: [] };
  const san = new X509Certificate(readFileSync(file("server.crt"))).subjectAltName ?? "";
  const ips = [], dns = [];
  for (const part of san.split(/,\s*/)) {
    if (part.startsWith("IP Address:")) ips.push(part.slice(11));
    else if (part.startsWith("DNS:")) dns.push(part.slice(4));
  }
  return { ips, dns };
}

/** openssl from PATH, or the copy that comes with Git for Windows. */
function findOpenssl() {
  const candidates = ["openssl"];
  if (process.platform === "win32") {
    for (const base of [process.env.ProgramFiles, process.env["ProgramFiles(x86)"], "C:\\Program Files"]) {
      if (base) candidates.push(path.join(base, "Git", "usr", "bin", "openssl.exe"), path.join(base, "Git", "mingw64", "bin", "openssl.exe"));
    }
  }
  for (const c of candidates) {
    if (spawnSync(c, ["version"], { stdio: "ignore" }).status === 0) return c;
  }
  return null;
}

function run(openssl, args) {
  const r = spawnSync(openssl, args, { cwd: dir, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`openssl ${args[0]} failed:\n${r.stderr}`);
}

function renew(ips, dns) {
  const openssl = findOpenssl();
  if (!openssl) {
    console.error("[cert] openssl not found (install Git for Windows). Using the old certificate.");
    return false;
  }
  const san = [...dns.map((d) => `DNS:${d}`), ...ips.map((ip) => `IP:${ip}`)].join(",");
  writeFileSync(
    file("server.ext"),
    `subjectAltName=${san}\nbasicConstraints=CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n`,
  );
  try {
    run(openssl, ["genrsa", "-out", "server.key.new", "2048"]);
    run(openssl, ["req", "-new", "-key", "server.key.new", "-out", "server.csr", "-subj", `/O=Wholesale system/CN=${ips.find((ip) => ip !== "127.0.0.1") ?? "localhost"}`]);
    // 825 days is the longest validity iPhones accept for a private CA.
    run(openssl, ["x509", "-req", "-in", "server.csr", "-CA", "ca.crt", "-CAkey", "ca.key", "-CAcreateserial", "-out", "server.crt.new", "-days", "825", "-sha256", "-extfile", "server.ext"]);
    // Only replace the working pair once both new files exist.
    writeFileSync(file("server.key"), readFileSync(file("server.key.new")));
    writeFileSync(file("server.crt"), readFileSync(file("server.crt.new")));
    return true;
  } finally {
    for (const f of ["server.key.new", "server.crt.new", "server.csr", "server.ext"]) rmSync(file(f), { force: true });
  }
}

if (!existsSync(file("ca.crt")) || !existsSync(file("ca.key"))) {
  console.error("[cert] No CA in .certs/. Run once: npm run cert -- <this PC's IP>");
  process.exit(1);
}

const now = currentAddresses();
const had = certificateNames();
const missing = now.filter((ip) => !had.ips.includes(ip));
const localName = `${os.hostname().toLowerCase()}.local`;

if (missing.length > 0 || !had.dns.includes(localName)) {
  const ips = [...new Set(["127.0.0.1", ...had.ips, ...now])];
  const dns = [...new Set(["localhost", ...had.dns, localName])];
  if (renew(ips, dns)) console.log(`[cert] New address ${missing.join(", ") || localName}: certificate renewed (same CA, phones need nothing).`);
}

console.log("[cert] Open on the phone:");
for (const ip of now) console.log(`         https://${ip}:${port}`);
console.log(`         https://${localName}:${port}   (works where the phone resolves .local names)`);
if (now.length === 0) console.log("         (no network address found: is Wi-Fi connected?)");
