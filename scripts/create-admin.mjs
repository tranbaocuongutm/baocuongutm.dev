#!/usr/bin/env node
// Tạo tài khoản quản trị (owner) đầu tiên — hoặc đặt lại mật khẩu nếu email đã có.
//   npm run admin:create                 → DB cục bộ (wrangler dev)
//   npm run admin:create -- --remote     → DB thật trên Cloudflare
// Mật khẩu nhập ẩn trên terminal; không lưu ở đâu ngoài bản băm trong D1.
import { createInterface } from "node:readline";
import { randomUUID, randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { hashPassword, q, runSql, target } from "./_lib.mjs";

function ask(question, hidden = false) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) rl._writeToOutput = (s) => { if (s.includes(question)) rl.output.write(s); else rl.output.write("*"); };
    rl.question(question, (a) => { rl.close(); if (hidden) process.stdout.write("\n"); resolve(a.trim()); });
  });
}

const args = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith("--") && a.includes("=")).map((a) => a.slice(2).split("=")));
const email = (args.email ?? process.env.ADMIN_EMAIL ?? (await ask("Email quản trị: "))).toLowerCase();
const name = args.name ?? process.env.ADMIN_NAME ?? ((await ask("Tên hiển thị [Trần Bảo Cường]: ")) || "Trần Bảo Cường");
let password = process.env.ADMIN_PASSWORD;
let generated = false;
if (args.generate === "1" || process.argv.includes("--generate")) { password = randomBytes(12).toString("base64url") + "7a"; generated = true; }
if (!password) {
  password = await ask("Mật khẩu (≥10 ký tự, có chữ và số): ", true);
  const again = await ask("Nhập lại: ", true);
  if (password !== again) { console.error("✗ Không khớp."); process.exit(1); }
}
if (!/^[^@\s]+@[^@\s]+$/.test(email)) { console.error("✗ Email không hợp lệ."); process.exit(1); }
if (password.length < 10 || !/[a-z]/i.test(password) || !/\d/.test(password)) { console.error("✗ Mật khẩu yếu."); process.exit(1); }

const hash = await hashPassword(password);
const id = "u_" + randomUUID().replace(/-/g, "").slice(0, 20);
runSql(`INSERT INTO users (id, email, name, role, password_hash) VALUES (${q(id)}, ${q(email)}, ${q(name)}, 'owner', ${q(hash)})
ON CONFLICT(email) DO UPDATE SET password_hash = excluded.password_hash, role = 'owner', status = 'active', updated_at = unixepoch();
DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE email = ${q(email)});`);

if (generated && target === "--local") {
  mkdirSync(".local", { recursive: true });
  writeFileSync(".local/dev-admin.txt", `email=${email}\npassword=${password}\n`, { mode: 0o600 });
  console.log("✓ Đã tạo owner cục bộ; thông tin đăng nhập ở .local/dev-admin.txt (không commit).");
} else {
  console.log(`✓ Đã tạo/cập nhật owner ${email} (${target === "--remote" ? "Cloudflare D1" : "cục bộ"}). Đăng nhập tại /admin/login`);
}
