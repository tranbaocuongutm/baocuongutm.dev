// Tiện ích chung cho script quản trị (chạy bằng Node trên máy đã đăng nhập wrangler)
import { webcrypto as crypto } from "node:crypto";
import { execFileSync } from "node:child_process";
import { writeFileSync, rmSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const DB = "baocuongutm_cms";
export const BUCKET = "baocuongutm-media";
export const target = process.argv.includes("--remote") ? "--remote" : "--local";

const b64u = (buf) => Buffer.from(buf).toString("base64url");

/** Giống hệt hashPassword() trong app/lib/auth.server.ts */
export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const hash = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 100000 }, key, 256);
  return `pbkdf2$sha256$100000$${b64u(salt)}$${b64u(hash)}`;
}

export const q = (s) => (s == null ? "NULL" : `'${String(s).replace(/'/g, "''")}'`);

export function runSql(sql) {
  const dir = mkdtempSync(join(tmpdir(), "bc-sql-"));
  const file = join(dir, "q.sql");
  writeFileSync(file, sql);
  try {
    return execFileSync("npx", ["wrangler", "d1", "execute", DB, target, "--file", file, "--yes"], { stdio: ["ignore", "pipe", "inherit"] }).toString();
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

export function r2Put(key, file, contentType) {
  execFileSync("npx", ["wrangler", "r2", "object", "put", `${BUCKET}/${key}`, "--file", file, "--content-type", contentType,
    "--cache-control", "public, max-age=31536000, immutable", target], { stdio: ["ignore", "ignore", "inherit"] });
}
