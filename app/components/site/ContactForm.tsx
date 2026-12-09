import { useFetcher } from "react-router";
import { t, type Lang } from "~/lib/i18n";
import { CircleCheck } from "lucide-react";

export function ContactForm({ lang, title }: { lang: Lang; title?: string }) {
  const f = useFetcher<{ ok?: boolean; error?: string }>();
  return (
    <div className="card mx-auto max-w-2xl p-5 sm:p-10">
      <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title || t(lang, "contact.title")}</h2>
      {f.data?.ok ? (
        <div className="mt-4 sm:mt-6 flex items-center gap-3 rounded-2xl bg-success/10 p-3 sm:p-4 font-medium text-success">
          <CircleCheck size={22} aria-hidden />
          {t(lang, "contact.sent")}
        </div>
      ) : (
        <f.Form method="post" action="/contact" className="mt-4 sm:mt-6 grid gap-3 sm:gap-4">
          <input type="hidden" name="lang" value={lang} />
          <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
          <label className="field">{t(lang, "contact.name")}<input className="input" name="name" required maxLength={120} autoComplete="name" /></label>
          <div className="grid gap-3 sm:gap-4 sm:grid-cols-2">
            <label className="field">{t(lang, "contact.email")}<input className="input" type="email" name="email" maxLength={160} autoComplete="email" /></label>
            <label className="field">{t(lang, "contact.phone")}<input className="input" type="tel" name="phone" maxLength={30} autoComplete="tel" /></label>
          </div>
          <label className="field">{t(lang, "contact.message")}<textarea className="input" name="message" rows={5} required maxLength={4000} /></label>
          {f.data?.error && <p className="text-sm font-medium text-danger">{t(lang, "contact.error")}</p>}
          <div><button className="btn btn-primary btn-lg" disabled={f.state !== "idle"}>{f.state !== "idle" ? "…" : t(lang, "contact.send")}</button></div>
        </f.Form>
      )}
    </div>
  );
}
