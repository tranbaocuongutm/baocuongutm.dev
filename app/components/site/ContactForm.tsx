import { useFetcher } from "react-router";
import { RoughBox } from "~/components/rough/rough";
import { t, type Lang } from "~/lib/i18n";

export function ContactForm({ lang }: { lang: Lang }) {
  const f = useFetcher<{ ok?: boolean; error?: string }>();
  const done = f.data?.ok;
  return (
    <RoughBox className="mx-auto max-w-xl p-6 sm:p-8" seed="contact" fill="var(--paper)" opts={{ fillStyle: "solid" }}>
      <h2 className="text-2xl font-extrabold mb-4">{t(lang, "contact.title")}</h2>
      {done ? <p className="font-bold text-lg">{t(lang, "contact.sent")}</p> : (
        <f.Form method="post" action="/contact" className="grid gap-3">
          <input type="hidden" name="lang" value={lang} />
          {/* bẫy bot */}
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
    </RoughBox>
  );
}
