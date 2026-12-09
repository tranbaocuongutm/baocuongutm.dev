import { useState, type ReactNode } from "react";
import { Link, useFetcher } from "react-router";
import { Check, Coffee, Gamepad2, Loader2, Mail, MailCheck } from "lucide-react";
import { BRAND } from "~/lib/brand";
import { CONSENT_TEXT, SEGMENTS, type Segment } from "~/lib/newsletter";

type Lang = "vi" | "en";
type Result = { ok: true; state: string } | { ok: false; error: string };

const ICONS: Record<Segment, ReactNode> = {
  owner: <Coffee size={18} aria-hidden />,
  gamer: <Gamepad2 size={18} aria-hidden />,
};
const HINT_EN: Record<Segment, string> = {
  owner: "Running a café, coffee cart or F&B business",
  gamer: "Indie games, pixel art, Godot and community updates",
};
const ERRORS: Record<Lang, Record<string, string>> = {
  vi: {
    invalid: "Địa chỉ email chưa hợp lệ, bạn kiểm tra lại giúp mình nhé.",
    segments: "Hãy chọn ít nhất một chủ đề.",
    rate: "Bạn thử quá nhiều lần. Vui lòng quay lại sau ít phút.",
    "email-off": "Tính năng nhận thư đang tạm tắt. Mời bạn quay lại sau.",
    consent: "Bạn cần tích đồng ý nhận email trước khi đăng ký.",
    generic: "Có lỗi xảy ra. Vui lòng thử lại.",
  },
  en: {
    invalid: "That email address doesn't look valid. Please check it.",
    segments: "Please choose at least one topic.",
    rate: "Too many attempts. Please try again in a few minutes.",
    "email-off": "Email sign-up is temporarily unavailable. Please come back later.",
    consent: "Please tick the consent box before subscribing.",
    generic: "Something went wrong. Please try again.",
  },
};

/** Khung trang đơn giản cho các trang /email/* (không nằm trong layout site) */
export function EmailShell({ children, lang = "vi" }: { children: ReactNode; lang?: Lang }) {
  return (
    <div className="grid min-h-dvh grid-rows-[auto_1fr_auto] bg-bg text-ink">
      <header className="mx-auto flex w-full max-w-[520px] items-center px-4 py-4">
        <a href="/" className="flex items-center gap-2.5 font-semibold tracking-tight">
          <img src={BRAND.logo} alt="" width={32} height={32} className="size-8 rounded-[9px]" />
          baocuongutm.dev
        </a>
      </header>
      <main className="mx-auto w-full max-w-[520px] px-4 pb-8">{children}</main>
      <footer className="px-4 pb-6 text-center text-sm text-muted">
        <a href={lang === "en" ? "/en" : "/"} className="hover:text-ink">{lang === "en" ? "← Back to homepage" : "← Về trang chủ"}</a>
      </footer>
    </div>
  );
}

export function Subscribe({ source, lang = "vi", defaultSegments, compact }: {
  source: string; lang?: Lang; defaultSegments?: Segment[]; compact?: boolean;
}) {
  const f = useFetcher<Result>();
  const vi = lang === "vi";
  const [segs, setSegs] = useState<Segment[]>(defaultSegments ?? []);
  const [consent, setConsent] = useState(false);
  const [local, setLocal] = useState<string | null>(null);
  const busy = f.state !== "idle";
  const done = f.data?.ok === true;
  const serverErr = f.data && !f.data.ok ? (ERRORS[lang][f.data.error] ?? ERRORS[lang].generic) : null;
  const err = local ?? serverErr;
  const prefix = lang === "en" ? "/en" : "";
  const consentText = CONSENT_TEXT[lang];
  const phrase = vi ? "Chính sách quyền riêng tư" : "Privacy Policy";
  const [before, after] = consentText.split(phrase);
  const pad = compact ? "p-4" : "p-4 sm:p-6";

  if (done) {
    return (
      <section className={`card ${pad} mt-8 sm:mt-12`} aria-live="polite">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent/10 text-accent"><MailCheck size={20} aria-hidden /></span>
          <div>
            <h2 className="text-lg font-semibold tracking-tight">{vi ? "Kiểm tra hộp thư để xác nhận" : "Check your inbox to confirm"}</h2>
            <p className="mt-1 text-[15px] text-muted">
              {vi
                ? "Mình vừa gửi một email có nút xác nhận. Nếu bạn chưa bấm xác nhận thì sẽ không nhận được thư nào cả. Không thấy thư? Hãy xem cả mục Spam/Quảng cáo."
                : "We just sent you an email with a confirmation button. Until you confirm, you won't receive any emails. Can't find it? Check your spam or promotions folder."}
            </p>
          </div>
        </div>
      </section>
    );
  }

  const toggle = (s: Segment) => { setLocal(null); setSegs((c) => (c.includes(s) ? c.filter((x) => x !== s) : [...c, s])); };

  return (
    <section className={`card ${pad} mt-8 sm:mt-12`} aria-labelledby={`sub-${source}`}>
      <div className="flex items-center gap-2">
        <Mail size={18} className="text-accent" aria-hidden />
        <h2 id={`sub-${source}`} className="text-lg font-semibold tracking-tight">{vi ? "Nhận bài mới qua email" : "Get new posts by email"}</h2>
      </div>
      {!compact && <p className="mt-1 text-sm text-muted">{vi ? "Chọn chủ đề bạn quan tâm. Không spam, huỷ bất cứ lúc nào." : "Pick the topics you like. No spam, unsubscribe anytime."}</p>}
      <f.Form method="post" action="/email/subscribe" className="mt-4 grid gap-3" noValidate
        onSubmit={(e) => {
          if (!segs.length) { e.preventDefault(); setLocal(ERRORS[lang].segments); }
          else if (!consent) { e.preventDefault(); setLocal(ERRORS[lang].consent); }
          else setLocal(null);
        }}>
        <input type="hidden" name="source" value={source} />
        <input type="hidden" name="lang" value={lang} />
        <div className="hidden" aria-hidden>
          <label>Website<input type="text" name="website" tabIndex={-1} autoComplete="off" /></label>
        </div>
        <fieldset className="grid gap-2 sm:grid-cols-2">
          <legend className="sr-only">{vi ? "Chủ đề" : "Topics"}</legend>
          {(Object.keys(SEGMENTS) as Segment[]).map((s) => {
            const on = segs.includes(s);
            return (
              <label key={s} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors ${on ? "border-accent bg-accent/5" : "border-line hover:bg-fill"}`}>
                <input type="checkbox" name="segments" value={s} checked={on} onChange={() => toggle(s)} className="sr-only" />
                <span className={`grid size-9 shrink-0 place-items-center rounded-lg ${on ? "bg-accent text-white" : "bg-fill text-muted"}`}>{on ? <Check size={18} aria-hidden /> : ICONS[s]}</span>
                <span className="min-w-0">
                  <span className="block text-[15px] font-semibold">{SEGMENTS[s][lang]}</span>
                  <span className="block text-[13px] leading-snug text-muted">{vi ? SEGMENTS[s].hint : HINT_EN[s]}</span>
                </span>
              </label>
            );
          })}
        </fieldset>
        <div className={`grid gap-3 ${compact ? "" : "sm:grid-cols-2"}`}>
          <label className="field">Email
            <input className="input" type="email" name="email" required autoComplete="email" inputMode="email" placeholder="ban@example.com" onChange={() => setLocal(null)} />
          </label>
          <label className="field">{vi ? "Tên (tuỳ chọn)" : "Name (optional)"}
            <input className="input" type="text" name="name" autoComplete="given-name" maxLength={80} placeholder={vi ? "Bạn muốn được gọi là…" : "What should we call you?"} />
          </label>
        </div>
        <label className="flex cursor-pointer items-start gap-2.5 text-[13px] leading-snug text-muted">
          <input type="checkbox" name="consent" checked={consent} onChange={(e) => { setConsent(e.target.checked); setLocal(null); }} required className="mt-0.5 size-4 shrink-0 accent-[var(--accent)]" />
          <span>{before}<Link to={`${prefix}/chinh-sach/quyen-rieng-tu`} className="font-medium text-accent underline-offset-2 hover:underline">{phrase}</Link>{after}</span>
        </label>
        {err && <p role="alert" className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger">{err}</p>}
        <button type="submit" className="btn btn-primary w-full sm:w-auto sm:justify-self-start" disabled={busy}>
          {busy ? <><Loader2 size={16} className="animate-spin" aria-hidden />{vi ? "Đang gửi…" : "Sending…"}</> : vi ? "Đăng ký nhận thư" : "Subscribe"}
        </button>
      </f.Form>
    </section>
  );
}
