import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, CalendarDays, FileText, Inbox, KeyRound, LayoutDashboard, LogOut, Plus, Save, Settings, Shield, Trash2, Upload, Users, X } from "lucide-react";
import { Link } from "wouter";
import { api, uploadImage, type AdminUser, type BlogEvent, type BlogPost, type ContactMessage } from "@/lib/api";
import { Brand } from "@/components/SiteLayout";

type Panel = "overview" | "posts" | "events" | "messages" | "settings" | "users" | "account";
type AdminSettings = { web3FormsConfigured: boolean };
type StorageStatus = { mode: "github" | "filesystem"; runtime: "preview" | "server" };
const EMPTY_POST: Omit<BlogPost, "id"> = { title: "", slug: "", summary: "", content: "", coverImage: "", category: "Gündelik hayat", date: new Date().toISOString().slice(0, 10), readingTime: 4, published: false };
const EMPTY_EVENT: Omit<BlogEvent, "id"> = { title: "", slug: "", date: "", venue: "", description: "", published: false };

function errorText(error: unknown) { return error instanceof Error ? error.message : "İşlem tamamlanamadı."; }
function dateText(value: string) { const date = new Date(value); return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", year: "numeric" }).format(date); }

export default function Admin() {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [checking, setChecking] = useState(true);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [panel, setPanel] = useState<Panel>("overview");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [events, setEvents] = useState<BlogEvent[]>([]);
  const [messages, setMessages] = useState<ContactMessage[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [settings, setSettings] = useState<AdminSettings>({ web3FormsConfigured: false });
  const [storageStatus, setStorageStatus] = useState<StorageStatus | null>(null);
  const [postDraft, setPostDraft] = useState<Partial<BlogPost> | null>(null);
  const [eventDraft, setEventDraft] = useState<Partial<BlogEvent> | null>(null);
  const [web3Key, setWeb3Key] = useState("");
  const [newUsername, setNewUsername] = useState("");
  const [newUserPassword, setNewUserPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const contentRef = useRef<HTMLTextAreaElement>(null);

  const refreshPanel = useCallback(async (selected: Panel) => {
    setNotice("");
    if (selected === "overview" || selected === "posts") setPosts(await api.get<BlogPost[]>("/api/blog/admin/posts"));
    if (selected === "overview" || selected === "events") setEvents(await api.get<BlogEvent[]>("/api/blog/admin/events"));
    if (selected === "overview" || selected === "messages") setMessages(await api.get<ContactMessage[]>("/api/blog/admin/messages"));
    if (selected === "users") setUsers(await api.get<AdminUser[]>("/api/blog/admin/users"));
    if (selected === "settings") setSettings(await api.get<AdminSettings>("/api/blog/admin/settings"));
  }, []);

  useEffect(() => {
    document.title = "Yönetim paneli — Selma Demir";
    api.get<{ user: AdminUser | null }>("/api/blog/auth/me").then(result => { setUser(result.user); if (result.user) setPanel(result.user.mustChangePassword ? "account" : "overview"); }).catch(() => undefined).finally(() => setChecking(false));
  }, []);
  useEffect(() => { api.get<StorageStatus>("/api/blog/storage").then(setStorageStatus).catch(() => setStorageStatus(null)); }, []);
  useEffect(() => { if (user) refreshPanel(panel).catch(error => setNotice(errorText(error))); }, [user, panel, refreshPanel]);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setLoginError("");
    try { const result = await api.post<{ user: AdminUser }>("/api/blog/auth/login", { username, password }); setUser(result.user); setPassword(""); setPanel(result.user.mustChangePassword ? "account" : "overview"); }
    catch (error) { setLoginError(errorText(error)); }
    finally { setBusy(false); }
  }
  async function logout() { await api.post("/api/blog/auth/logout").catch(() => undefined); setUser(null); setPanel("overview"); }
  async function savePost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!postDraft) return; setBusy(true); setNotice("");
    try {
      const payload = { ...EMPTY_POST, ...postDraft };
      if (postDraft.id) await api.put(`/api/blog/admin/posts/${postDraft.id}`, payload);
      else await api.post("/api/blog/admin/posts", payload);
      setPostDraft(null); await refreshPanel("posts"); setNotice("Yazı kaydedildi. Kalıcı içerik deposuna işlendi.");
    } catch (error) { setNotice(errorText(error)); }
    finally { setBusy(false); }
  }
  async function saveEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!eventDraft) return; setBusy(true); setNotice("");
    try {
      const payload = { ...EMPTY_EVENT, ...eventDraft };
      if (eventDraft.id) await api.put(`/api/blog/admin/events/${eventDraft.id}`, payload);
      else await api.post("/api/blog/admin/events", payload);
      setEventDraft(null); await refreshPanel("events"); setNotice("Etkinlik kaydedildi.");
    } catch (error) { setNotice(errorText(error)); }
    finally { setBusy(false); }
  }
  async function remove(path: string, label: string, reload: Panel) {
    if (!window.confirm(`${label} silinsin mi? Bu işlem veri deposuna hemen kaydedilir.`)) return;
    setBusy(true); setNotice("");
    try { await api.delete(path); await refreshPanel(reload); setNotice(`${label} silindi.`); }
    catch (error) { setNotice(errorText(error)); }
    finally { setBusy(false); }
  }
  async function uploadCover(file?: File) {
    if (!file || !postDraft) return;
    setBusy(true); setNotice("");
    try { const result = await uploadImage(file, "cover"); setPostDraft(value => value ? { ...value, coverImage: result.url } : value); setNotice("Kapak görseli yüklendi."); }
    catch (error) { setNotice(errorText(error)); }
    finally { setBusy(false); }
  }
  async function uploadInline(file?: File) {
    if (!file || !postDraft) return;
    setBusy(true); setNotice("");
    try {
      const result = await uploadImage(file, "inline");
      const textarea = contentRef.current;
      const value = postDraft.content || "";
      const start = textarea?.selectionStart ?? value.length;
      const end = textarea?.selectionEnd ?? value.length;
      const insert = `\n\n![${file.name.replace(/[\[\]]/g, "")} ](${result.url})\n\n`;
      const next = value.slice(0, start) + insert + value.slice(end);
      setPostDraft(current => current ? { ...current, content: next } : current);
      setNotice("Görsel yüklendi ve yazı metnine eklendi.");
      requestAnimationFrame(() => { if (textarea) { textarea.focus(); textarea.setSelectionRange(start + insert.length, start + insert.length); } });
    } catch (error) { setNotice(errorText(error)); }
    finally { setBusy(false); }
  }
  async function saveWeb3Settings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setNotice("");
    try { const result = await api.post<AdminSettings>("/api/blog/admin/settings", { web3FormsKey: web3Key }); setSettings(result); setWeb3Key(""); setNotice("Web3Forms ayarı kaydedildi. Anahtar yönetim ekranında yeniden gösterilmez."); }
    catch (error) { setNotice(errorText(error)); }
    finally { setBusy(false); }
  }
  async function addUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setNotice("");
    try { await api.post("/api/blog/admin/users", { username: newUsername, password: newUserPassword }); setNewUsername(""); setNewUserPassword(""); await refreshPanel("users"); setNotice("Kullanıcı oluşturuldu. İlk girişinde parolasını değiştirmesi gerekecek."); }
    catch (error) { setNotice(errorText(error)); }
    finally { setBusy(false); }
  }
  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (newPassword !== confirmPassword) { setNotice("Yeni parolalar birbiriyle eşleşmiyor."); return; }
    setBusy(true); setNotice("");
    try { await api.put(`/api/blog/admin/users/${user!.id}`, { password: newPassword }); setNewPassword(""); setConfirmPassword(""); setNotice("Parolan değiştirildi. Güvenlik için yeniden giriş yapmalısın."); setTimeout(() => { setUser(null); }, 1100); }
    catch (error) { setNotice(errorText(error)); }
    finally { setBusy(false); }
  }
  async function markRead(message: ContactMessage) {
    try { await api.patch(`/api/blog/admin/messages/${message.id}`, { read: !message.read }); await refreshPanel("messages"); }
    catch (error) { setNotice(errorText(error)); }
  }

  if (checking) return <div className="admin-login-wrap"><div className="admin-login">Giriş kontrol ediliyor…</div></div>;
  if (!user) return <div className="admin-login-wrap"><form className="admin-login" onSubmit={login}>
    <Link href="/" className="text-link"><ArrowLeft size={14} /> Siteye dön</Link><div style={{ marginTop: 26 }}><Brand /></div><h1>Yönetim paneli</h1><p>Bu alan yalnızca site yöneticileri içindir. Giriş bilgileriniz sunucu tarafında doğrulanır.</p>
    <div className="form-field" style={{ marginTop: 24 }}><label htmlFor="admin-user">Kullanıcı adı</label><input className="field" id="admin-user" autoComplete="username" value={username} onChange={e => setUsername(e.target.value)} required /></div>
    <div className="form-field" style={{ marginTop: 15 }}><label htmlFor="admin-password">Şifre</label><input className="field" id="admin-password" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required /></div>
    {loginError && <div className="admin-alert" style={{ marginTop: 15 }}>{loginError}</div>}
    <button className="button" style={{ width: "100%", marginTop: 20 }} disabled={busy}>{busy ? "Kontrol ediliyor…" : "Giriş yap"}</button>
  </form></div>;

  const nav: { id: Panel; label: string; icon: typeof LayoutDashboard }[] = [
    { id: "overview", label: "Genel bakış", icon: LayoutDashboard },
    { id: "posts", label: "Blog yazıları", icon: FileText },
    { id: "events", label: "Etkinlikler", icon: CalendarDays },
    { id: "messages", label: "Mesaj kutusu", icon: Inbox },
    { id: "settings", label: "Web3Forms", icon: Settings },
    { id: "users", label: "Kullanıcılar", icon: Users },
    { id: "account", label: "Şifre değiştir", icon: KeyRound },
  ];
  const titles: Record<Panel, string> = { overview: "Genel bakış", posts: "Blog yazıları", events: "Etkinlikler", messages: "Mesaj kutusu", settings: "İletişim ayarları", users: "Kullanıcılar", account: "Hesap güvenliği" };

  return <div className="admin-page"><div className="admin-layout">
    <aside className="admin-sidebar"><Brand light /><span className="admin-side-label">Yönetim</span><nav className="admin-nav">{nav.filter(item => !user.mustChangePassword || item.id === "account").map(item => { const Icon = item.icon; return <button key={item.id} className={panel === item.id ? "selected" : ""} onClick={() => setPanel(item.id)}><Icon size={16} />{item.label}{item.id === "messages" && messages.some(message => !message.read) ? <span className="badge" style={{ marginLeft: "auto" }}>Yeni</span> : null}</button>; })}</nav><div className="admin-sidebar-bottom"><Link href="/" className="text-link" style={{ color: "#e4d9c8", display: "flex", padding: "8px 0" }}><ArrowLeft size={14} /> Siteyi görüntüle</Link><button onClick={logout}><LogOut size={14} style={{ verticalAlign: "middle", marginRight: 8 }} />Oturumu kapat</button></div></aside>
    <main className="admin-main"><header className="admin-topbar"><div><h1>{titles[panel]}</h1><p>Merhaba, {user.username}. {storageStatus?.mode === "github" ? "Kayıtlar özel GitHub veri dalına yazılır." : storageStatus?.runtime === "preview" ? "Geçici geliştirme önizlemesi; içerik kalıcı değildir." : "Değişiklikler sunucudaki dosya deposuna kaydedilir."}</p></div><span className="badge"><Shield size={12} style={{ marginRight: 5 }} /> Yönetici</span></header>
      {storageStatus?.runtime === "preview" && storageStatus.mode === "filesystem" && <div className="admin-alert" style={{ marginBottom: 18 }}>Bu Manus önizlemesi geçici yerel dosya modunda. Burada oluşturulan yazılar ve görseller Vercel'e veya sonraki oturumlara taşınmaz. Gerçek içerik girmeden önce Vercel'de GitHub veri deposu ayarlarını tamamlayın.</div>}
      {notice && <div className="form-status" style={{ marginBottom: 18 }}>{notice}</div>}
      {user.mustChangePassword && <div className="admin-alert" style={{ marginBottom: 18 }}>Başlangıç parolasını kullanıyorsun. Güvenliğiniz için devam etmeden önce yeni bir parola belirle.</div>}
      {panel === "overview" && <section className="admin-section"><div className="admin-grid"><div className="stat-card"><span>Yayımlanmış yazılar</span><strong>{posts.filter(item => item.published).length}</strong></div><div className="stat-card"><span>Etkinlikler</span><strong>{events.filter(item => item.published).length}</strong></div><div className="stat-card"><span>Okunmamış mesajlar</span><strong>{messages.filter(item => !item.read).length}</strong></div></div><div className="admin-card"><div className="admin-toolbar"><h2>Son yazılar</h2><button className="small-button" onClick={() => { setPostDraft({ ...EMPTY_POST }); setPanel("posts"); }}>+ Yeni yazı</button></div>{posts.slice(0, 4).map(post => <div className="admin-list-item" key={post.id}><div><strong>{post.title}</strong><span>{dateText(post.date)} · {post.published ? "Yayında" : "Taslak"}</span></div><button className="small-button" onClick={() => { setPostDraft(post); setPanel("posts"); }}>Düzenle</button></div>)}</div><div className="admin-card"><h2>Hızlı işlemler</h2><div className="admin-actions"><button className="button" onClick={() => { setPostDraft({ ...EMPTY_POST }); setPanel("posts"); }}><Plus size={14} /> Yazı oluştur</button><button className="button secondary" onClick={() => { setEventDraft({ ...EMPTY_EVENT }); setPanel("events"); }}><CalendarDays size={14} /> Etkinlik ekle</button></div></div></section>}

      {panel === "posts" && <section className="admin-section">{postDraft ? <form className="admin-card" onSubmit={savePost}><div className="admin-toolbar"><h2>{postDraft.id ? "Yazıyı düzenle" : "Yeni yazı"}</h2><button type="button" className="small-button" onClick={() => setPostDraft(null)}><X size={14} /> Kapat</button></div><div className="editor-grid">
        <label className="editor-label"><span>Yazı başlığı</span><input className="field" value={postDraft.title || ""} onChange={e => setPostDraft({ ...postDraft, title: e.target.value })} required maxLength={160} placeholder="Başlık" /></label>
        <label className="editor-label"><span>Kategori</span><input className="field" value={postDraft.category || ""} onChange={e => setPostDraft({ ...postDraft, category: e.target.value })} maxLength={60} placeholder="Gündelik hayat" /></label>
        <label className="editor-label full"><span>Kısa açıklama</span><input className="field" value={postDraft.summary || ""} onChange={e => setPostDraft({ ...postDraft, summary: e.target.value })} maxLength={360} placeholder="Yazı kartında gösterilecek kısa özet" /></label>
        <div className="editor-label full"><span>Kapak görseli — ayrı dosya yükleme alanı (JPG/PNG/WebP, en fazla 3 MB)</span><div className="upload-row">{postDraft.coverImage && <img className="upload-preview" src={postDraft.coverImage} alt="Kapak önizlemesi" />}<label className="button secondary" style={{ cursor: "pointer" }}><Upload size={14} /> Kapak görseli yükle<input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e => { void uploadCover(e.target.files?.[0]); e.currentTarget.value = ""; }} /></label><span style={{ fontSize: 10, color: "var(--muted)" }}>{postDraft.coverImage ? "Yüklendi" : "Henüz görsel seçilmedi"}</span></div></div>
        <label className="editor-label full"><span>Yazı metni</span><textarea ref={contentRef} className="textarea-field" style={{ minHeight: 260 }} value={postDraft.content || ""} onChange={e => setPostDraft({ ...postDraft, content: e.target.value })} required maxLength={80000} placeholder="Yazını burada oluştur… Markdown başlıkları ve bağlantıları desteklenir." /><div className="inline-upload"><label className="small-button" style={{ cursor: "pointer" }}><Upload size={13} /> Metin içine görsel yükle<input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e => { void uploadInline(e.target.files?.[0]); e.currentTarget.value = ""; }} /></label><span style={{ fontSize: 10, color: "var(--muted)" }}>Yüklenen görsel imlecin bulunduğu yere eklenir.</span></div></label>
        <label className="editor-label"><span>Yayın tarihi</span><input className="field" type="date" value={String(postDraft.date || "").slice(0, 10)} onChange={e => setPostDraft({ ...postDraft, date: e.target.value })} /></label>
        <label className="editor-label"><span>Okuma süresi (dakika)</span><input className="field" type="number" min="1" max="60" value={postDraft.readingTime || 4} onChange={e => setPostDraft({ ...postDraft, readingTime: Number(e.target.value) })} /></label>
        <label className="editor-label full" style={{ display: "flex", alignItems: "center", gap: 9 }}><input type="checkbox" checked={Boolean(postDraft.published)} onChange={e => setPostDraft({ ...postDraft, published: e.target.checked })} /> <span>Yayımla (işaretlenmezse taslak kalır)</span></label>
      </div><div className="editor-footer" style={{ marginTop: 18 }}><button className="button" disabled={busy}><Save size={14} /> {busy ? "Kaydediliyor…" : "Yazıyı kaydet"}</button><span style={{ fontSize: 10, color: "var(--muted)" }}>Yüklenen dosya ve içerik seçili depoya kaydedilir.</span></div></form> : <><div className="admin-toolbar"><h2>Yazıların</h2><button className="button" onClick={() => setPostDraft({ ...EMPTY_POST })}><Plus size={14} /> Yeni yazı</button></div><div className="admin-list">{posts.map(post => <div className="admin-list-item" key={post.id}><div><strong>{post.title}</strong><span>{post.category} · {dateText(post.date)} · {post.published ? "Yayında" : "Taslak"}</span></div><div className="admin-actions"><button className="small-button" onClick={() => setPostDraft(post)}>Düzenle</button><button className="small-button danger" onClick={() => void remove(`/api/blog/admin/posts/${post.id}`, "Yazı", "posts")}><Trash2 size={13} /></button></div></div>)}{!posts.length && <div className="empty-state">Henüz yazı yok.</div>}</div></>}</section>}

      {panel === "events" && <section className="admin-section">{eventDraft ? <form className="admin-card" onSubmit={saveEvent}><div className="admin-toolbar"><h2>{eventDraft.id ? "Etkinliği düzenle" : "Etkinlik oluştur"}</h2><button type="button" className="small-button" onClick={() => setEventDraft(null)}><X size={14} /> Kapat</button></div><div className="editor-grid">
        <label className="editor-label"><span>Etkinlik başlığı</span><input className="field" value={eventDraft.title || ""} onChange={e => setEventDraft({ ...eventDraft, title: e.target.value })} required maxLength={160} /></label>
        <label className="editor-label"><span>Tarih ve saat</span><input className="field" type="datetime-local" value={eventDraft.date ? new Date(eventDraft.date).toISOString().slice(0, 16) : ""} onChange={e => setEventDraft({ ...eventDraft, date: e.target.value ? new Date(e.target.value).toISOString() : "" })} required /></label>
        <label className="editor-label full"><span>Yer</span><input className="field" value={eventDraft.venue || ""} onChange={e => setEventDraft({ ...eventDraft, venue: e.target.value })} maxLength={300} placeholder="Mekân veya çevrimiçi buluşma" /></label>
        <label className="editor-label full"><span>Açıklama</span><textarea className="textarea-field" value={eventDraft.description || ""} onChange={e => setEventDraft({ ...eventDraft, description: e.target.value })} required maxLength={12000} /></label>
        <label className="editor-label full" style={{ display: "flex", alignItems: "center", gap: 9 }}><input type="checkbox" checked={Boolean(eventDraft.published)} onChange={e => setEventDraft({ ...eventDraft, published: e.target.checked })} /><span>Yayımla</span></label>
      </div><div className="editor-footer" style={{ marginTop: 18 }}><button className="button" disabled={busy}><Save size={14} /> Etkinliği kaydet</button></div></form> : <><div className="admin-toolbar"><h2>Etkinlik takvimi</h2><button className="button" onClick={() => setEventDraft({ ...EMPTY_EVENT })}><Plus size={14} /> Etkinlik oluştur</button></div><div className="admin-list">{events.map(item => <div className="admin-list-item" key={item.id}><div><strong>{item.title}</strong><span>{dateText(item.date)} · {item.venue} · {item.published ? "Yayında" : "Taslak"}</span></div><div className="admin-actions"><button className="small-button" onClick={() => setEventDraft(item)}>Düzenle</button><button className="small-button danger" onClick={() => void remove(`/api/blog/admin/events/${item.id}`, "Etkinlik", "events")}><Trash2 size={13} /></button></div></div>)}{!events.length && <div className="empty-state">Henüz etkinlik yok. Yeni buluşmanı buradan başlatabilirsin.</div>}</div></>}</section>}

      {panel === "messages" && <section className="admin-section"><div className="admin-card"><div className="admin-toolbar"><h2>Gelen kutusu</h2><span className="badge">{messages.length} mesaj</span></div><p style={{ color: "var(--muted)", fontSize: 11 }}>İletişim formundaki mesajlar önce bu kalıcı kutuya kaydedilir. Web3Forms yönlendirmesi ayrıca ayarlanabilir.</p></div>{messages.map(message => <article className={`message-card${message.read ? "" : " unread"}`} key={message.id}><div className="admin-toolbar"><div><strong>{message.subject}</strong><span style={{ display: "block", fontSize: 10, color: "var(--muted)", marginTop: 5 }}>{message.name} · <a href={`mailto:${message.email}`} className="text-link">{message.email}</a> · {dateText(message.createdAt)}</span></div><button className="small-button" onClick={() => void markRead(message)}>{message.read ? "Okunmadı yap" : "Okundu işaretle"}</button></div><p>{message.message}</p></article>)}{!messages.length && <div className="empty-state">Henüz mesaj yok. İletişim formu ile gelen notlar burada görünür.</div>}</section>}

      {panel === "settings" && <section className="admin-section"><div className="admin-card"><h2>Web3Forms</h2><p style={{ color: "var(--muted)", fontSize: 12, lineHeight: 1.8 }}>İletişim mesajları önce bu sitenin kalıcı mesaj kutusuna kaydedilir. Buraya Web3Forms erişim anahtarını eklediğinde sunucu mesajı ayrıca Web3Forms'a iletir. Anahtar API yanıtında gösterilmez; GitHub veri deposu özel/private olmalıdır.</p><span className="badge">{settings.web3FormsConfigured ? "API anahtarı tanımlı" : "API anahtarı henüz eklenmedi"}</span><form onSubmit={saveWeb3Settings} style={{ display: "grid", gap: 14, maxWidth: 560, marginTop: 20 }}><label className="editor-label"><span>Web3Forms Access Key</span><input className="field" value={web3Key} onChange={e => setWeb3Key(e.target.value)} placeholder={settings.web3FormsConfigured ? "Güncellemek için yeni anahtarı gir" : "Erişim anahtarını buraya ekle"} autoComplete="off" /></label><div className="admin-actions"><button className="button" disabled={busy}><Save size={14} /> Ayarı kaydet</button>{settings.web3FormsConfigured && <button className="small-button danger" type="button" onClick={() => { setWeb3Key(""); void api.post("/api/blog/admin/settings", { web3FormsKey: "" }).then(() => { setSettings({ web3FormsConfigured: false }); setNotice("Web3Forms anahtarı kaldırıldı."); }).catch(error => setNotice(errorText(error))); }}>Anahtarı kaldır</button>}</div></form></div></section>}

      {panel === "users" && <section className="admin-section"><form className="admin-card" onSubmit={addUser}><h2>Yeni kullanıcı ekle</h2><div className="editor-grid"><label className="editor-label"><span>Kullanıcı adı</span><input className="field" value={newUsername} onChange={e => setNewUsername(e.target.value)} minLength={3} maxLength={32} required autoComplete="off" /></label><label className="editor-label"><span>Geçici şifre (en az 8 karakter)</span><input className="field" type="password" value={newUserPassword} onChange={e => setNewUserPassword(e.target.value)} minLength={8} required autoComplete="new-password" /></label></div><button className="button" style={{ marginTop: 16 }} disabled={busy}><Plus size={14} /> Kullanıcı oluştur</button></form><div className="admin-card"><h2>Yetkili hesaplar</h2><div className="admin-list">{users.map(item => <div className="admin-list-item" key={item.id}><div><strong>{item.username}{item.id === user.id ? " (sen)" : ""}</strong><span>{item.mustChangePassword ? "İlk girişte parola değişmeli" : "Yönetici"}</span></div>{item.id !== user.id && <button className="small-button danger" onClick={() => void remove(`/api/blog/admin/users/${item.id}`, "Kullanıcı", "users")}><Trash2 size={13} /> Kaldır</button>}</div>)}</div></div></section>}

      {panel === "account" && <section className="admin-section"><div className="admin-card"><h2>Parolanı değiştir</h2><p style={{ fontSize: 12, color: "var(--muted)", lineHeight: 1.8 }}>Parolalar açık metin olarak saklanmaz; sunucu tarafında scrypt ile hash'lenir. Kaydettikten sonra oturumun kapatılır ve yeni parolanla yeniden giriş yaparsın.</p><form onSubmit={changePassword} style={{ display: "grid", gap: 14, maxWidth: 460, marginTop: 20 }}><label className="editor-label"><span>Yeni parola</span><input className="field" type="password" autoComplete="new-password" minLength={8} value={newPassword} onChange={e => setNewPassword(e.target.value)} required /></label><label className="editor-label"><span>Yeni parola (tekrar)</span><input className="field" type="password" autoComplete="new-password" minLength={8} value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} required /></label><button className="button" disabled={busy}><KeyRound size={14} /> Parolayı değiştir</button></form></div></section>}
    </main>
  </div></div>;
}
