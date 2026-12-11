import { FormEvent, useEffect, useState } from "react";
import { ArrowUpRight, Check } from "lucide-react";
import SiteLayout from "@/components/SiteLayout";
import { api } from "@/lib/api";

export default function Contact() {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  useEffect(() => { document.title = "İletişim — Selma Demir"; }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setStatus(null);
    const form = new FormData(event.currentTarget);
    try {
      const result = await api.post<{ ok: boolean; web3Forms: boolean; message: string }>("/api/blog/contact", Object.fromEntries(form.entries()));
      setStatus({ kind: "ok", text: result.web3Forms ? "Mesajın iletildi, teşekkür ederim. En kısa zamanda döneceğim." : "Mesajın alındı ve yönetim paneline kaydedildi. Web3Forms anahtarı henüz eklenmemiş olabilir." });
      event.currentTarget.reset();
    } catch (error) {
      setStatus({ kind: "error", text: error instanceof Error ? error.message : "Mesaj gönderilemedi. Lütfen tekrar dene." });
    } finally { setBusy(false); }
  }
  return <SiteLayout><div className="container"><header className="page-heading"><span className="eyebrow">bir not bırak</span><h1>İletişim</h1><p>Bir şey paylaşmak, bir soru sormak ya da sadece merhaba demek istersen yazabilirsin.</p></header>
    <div className="contact-layout"><div className="contact-copy"><h2>Her güzel sohbet<br />küçük bir selamla başlar.</h2><p>Mesajın önce güvenle site yönetim panelindeki gelen kutusuna kaydedilir. Web3Forms ayarı eklendiğinde aynı mesaj ayrıca e-posta yönlendirmesine gönderilir.</p><a className="text-link" href="mailto:merhaba@selmademir.net">E-posta gönder <ArrowUpRight size={14} /></a></div>
      <form className="contact-form form-grid" onSubmit={submit}>
        <div className="form-field"><label htmlFor="name">Adın</label><input className="field" id="name" name="name" required maxLength={120} autoComplete="name" placeholder="Adını yaz" /></div>
        <div className="form-field"><label htmlFor="email">E-posta adresin</label><input className="field" id="email" name="email" type="email" required maxLength={320} autoComplete="email" placeholder="ornek@eposta.com" /></div>
        <div className="form-field full"><label htmlFor="subject">Konu</label><input className="field" id="subject" name="subject" required maxLength={180} placeholder="Mesajın ne hakkında?" /></div>
        <div className="form-field full"><label htmlFor="message">Mesajın</label><textarea className="textarea-field" id="message" name="message" required minLength={4} maxLength={5000} placeholder="Aklından geçenleri buraya yaz…" /></div>
        <div className="form-field" aria-hidden="true" style={{ position: "absolute", left: "-10000px", width: 1, height: 1, overflow: "hidden" }}><label htmlFor="website">Web sitesi</label><input id="website" name="website" tabIndex={-1} autoComplete="off" /></div>
        <div className="form-field full">{status && <div className={`form-status${status.kind === "error" ? " error" : ""}`}>{status.kind === "ok" && <Check size={14} style={{ marginRight: 5, verticalAlign: "middle" }} />}{status.text}</div>}</div>
        <div className="form-field full"><button className="button" type="submit" disabled={busy}>{busy ? "Gönderiliyor…" : "Mesajı gönder"}<ArrowUpRight size={14} /></button></div>
      </form>
    </div>
  </div></SiteLayout>;
}
