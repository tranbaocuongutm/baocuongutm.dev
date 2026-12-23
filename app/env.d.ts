// Bí mật đặt bằng `wrangler secret put`: máy CI không có .dev.vars nên `wrangler types` không tự sinh ra các tên này
interface Env { SESSION_SECRET: string }
