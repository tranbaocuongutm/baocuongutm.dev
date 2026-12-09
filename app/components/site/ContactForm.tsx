import { useFetcher } from "react-router";
import { t, type Lang } from "~/lib/i18n";

export function ContactForm({ lang, title }: { lang: Lang; title?: string }) {
  const f = useFetcher<{ ok?: boolean; error?: string }>();
  return (
    <div>
      <h2 className="text-2xl font-extrabold mb-4">{title || t(lang, "contact.title")}</h2>
      {f.data?.ok ? <p className="font-bold text-lg">{t(lang, "contact.sent")}</p> : (
        <f.Form method="post" action="/contact" className="grid gap-3">
          <input type="hidden" name="lang" value={lang} />
          <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
          <label className="field">{t(lang, "contact.name")}<input className="input" name="name" required maxLength={120} /></label>
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="field">{t(lang, "contact.email")}<input className="input" type="email" name="email" maxLength={160} /></label>
            <label className="field">{t(lang, "contact.phone")}<input className="input" type="tel" name="phone" maxLength={30} /></label>
          </div>
          <label className="field">{t(lang, "contact.message")}<textarea className="input" name="message" required maxLength={4000} /></label>
          {f.data?.error && <p className="text-red-600 font-bold">{t(lang, "contact.error")}</p>}
          <div><button className="btn btn-primary" disabled={f.state !== "idle"}>{t(lang, "contact.send")}</button></div>
        </f.Form>
      )}
    </div>
  );
}
