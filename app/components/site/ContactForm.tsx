import { useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";
import { CircleCheck, Send } from "lucide-react";
import { t, type Lang } from "~/lib/i18n";

const TOPICS = { vi: ["Web/App", "Game", "Cà phê", "Khác"], en: ["Web/App", "Game", "Coffee", "Other"] } as const;

/** Form liên hệ gọn: 3 ô (tên, email/SĐT, lời nhắn) + chip chủ đề; gửi nền, không tải lại trang */
export function ContactForm({ lang, title }: { lang: Lang; title?: string }) {
  const f = useFetcher<{ ok?: boolean; error?: string }>();
  const form = useRef<HTMLFormElement>(null);
  const [sent, setSent] = useState(false);
  const busy = f.state !== "idle";
  useEffect(() => { if (f.state === "idle" && f.data?.ok) { setSent(true); form.current?.reset(); } }, [f.state, f.data]);

  return (
    <div className="card mx-auto max-w-xl p-4 sm:p-7">
      <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">{title || t(lang, "contact.title")}</h2>
      <p className="mt-1 text-sm text-muted">{t(lang, "contact.hint")}</p>
      {sent ? (
        <div className="mt-4 flex items-center gap-2.5 rounded-2xl bg-success/10 p-3 text-success sm:p-4" role="status">
          <CircleCheck size={20} className="shrink-0" aria-hidden />
          <span className="flex-1 text-sm font-medium sm:text-base">{t(lang, "contact.sent")}</span>
          <button type="button" className="btn btn-sm btn-plain shrink-0" onClick={() => setSent(false)}>{t(lang, "contact.again")}</button>
        </div>
      ) : (
        <f.Form ref={form} method="post" action="/contact" className="mt-4 grid gap-3">
          <input type="hidden" name="lang" value={lang} />
          <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
          <fieldset className="flex flex-wrap gap-1.5" aria-label={t(lang, "contact.topic")}>
            {TOPICS[lang].map((topic, i) => (
              <label key={topic} className="cursor-pointer">
                <input type="radio" name="topic" value={topic} defaultChecked={i === 0} className="peer sr-only" />
                <span className="inline-block rounded-full border border-line px-2.5 py-1 text-[13px] text-muted sm:px-3 sm:text-sm transition peer-checked:border-ink peer-checked:bg-ink peer-checked:text-bg peer-focus-visible:outline-2 peer-focus-visible:outline-accent">{topic}</span>
              </label>
            ))}
          </fieldset>
          <div className="grid gap-3 sm:grid-cols-2">
            <input className="input" name="name" required maxLength={120} autoComplete="name" placeholder={t(lang, "contact.name")} aria-label={t(lang, "contact.name")} />
            <input className="input" name="reach" required maxLength={160} autoComplete="email" inputMode="email" placeholder={t(lang, "contact.reach")} aria-label={t(lang, "contact.reach")} />
          </div>
          <textarea className="input !min-h-28 resize-y" name="message" rows={4} required maxLength={4000} placeholder={t(lang, "contact.message")} aria-label={t(lang, "contact.message")} />
          {f.data?.error && <p className="text-sm font-medium text-danger" role="alert">{t(lang, f.data.error === "rate" ? "contact.rate" : "contact.error")}</p>}
          <button className="btn btn-primary w-full sm:w-auto sm:justify-self-start" disabled={busy}>
            <Send size={16} aria-hidden /> {busy ? t(lang, "contact.sending") : t(lang, "contact.send")}
          </button>
        </f.Form>
      )}
    </div>
  );
}
