import { randomBytes, randomUUID } from "node:crypto";
import type { Express, Request, Response, NextFunction } from "express";
import type { BlogEvent, BlogPost, ContactMessage, MediaUpload } from "../../shared/blog";
import { clearSessionCookie, hashPassword, publicUser, readSession, setSessionCookie, validatePassword, verifyPassword } from "./security";
import { isPublicEvent, isPublicPost, mutateCollection, readCollection, readMedia, storageMode, StorageConfigurationError, writeMedia, type StoredUser } from "./storage";

const now = () => new Date().toISOString();
const slugify = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("tr-TR").replace(/ı/g, "i").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 90);
const safeText = (value: unknown, limit: number) => typeof value === "string" ? value.trim().slice(0, limit) : "";
const validEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 320;
const safeId = (value: string) => /^[a-zA-Z0-9_-]{1,100}$/.test(value);
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function sendError(res: Response, error: unknown) {
  if (error instanceof StorageConfigurationError) return res.status(503).json({ error: "storage_not_configured", message: error.message });
  console.error("[blog-api]", error instanceof Error ? error.message : "Unexpected API error");
  return res.status(500).json({ error: "server_error", message: "İstek tamamlanamadı. Lütfen yeniden deneyin." });
}

function sameOrigin(req: Request) {
  const origin = req.headers.origin;
  if (!origin) return true;
  const host = req.headers.host;
  if (!host) return false;
  const forwarded = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim();
  const protocol = forwarded || (process.env.NODE_ENV === "production" ? "https" : req.protocol);
  return origin === `${protocol}://${host}`;
}

function requireSameOrigin(req: Request, res: Response, next: NextFunction) {
  if (!sameOrigin(req)) return res.status(403).json({ error: "origin_denied" });
  next();
}

function normalizeUsername(value: unknown) {
  const username = safeText(value, 32);
  return /^[a-zA-Z0-9._-]{3,32}$/.test(username) ? username : "";
}

async function ensureBootstrapUser() {
  const current = await readCollection<StoredUser[]>("users");
  if (current.length) return current;
  const username = process.env.BLOG_BOOTSTRAP_USERNAME;
  const password = process.env.BLOG_BOOTSTRAP_PASSWORD;
  if (!username || !password) return current;
  const initial: StoredUser = {
    id: "admin-" + randomUUID(),
    username,
    role: "admin",
    passwordHash: hashPassword(password),
    mustChangePassword: true,
    sessionVersion: 1,
  };
  return mutateCollection<StoredUser[], StoredUser[]>("users", users => users.length
    ? { value: users, result: users }
    : { value: [initial], result: [initial] });
}

async function authenticated(req: Request, res: Response, next: NextFunction) {
  try {
    const payload = readSession(req);
    if (!payload) return res.status(401).json({ error: "unauthorized" });
    const users = await readCollection<StoredUser[]>("users");
    const user = users.find(item => item.id === payload.id && item.username === payload.username && item.sessionVersion === payload.version);
    if (!user) return res.status(401).json({ error: "unauthorized" });
    if (user.mustChangePassword && !(req.method === "PUT" && req.path === `/api/blog/admin/users/${user.id}`)) return res.status(403).json({ error: "password_change_required", message: "Yönetim panelini kullanmadan önce parolanızı değiştirin." });
    (req as Request & { blogUser?: StoredUser }).blogUser = user;
    next();
  } catch (error) { return sendError(res, error); }
}

function getUser(req: Request) { return (req as Request & { blogUser: StoredUser }).blogUser; }
function parsePost(body: any, existing?: BlogPost): BlogPost | null {
  const title = safeText(body?.title, 160);
  const content = safeText(body?.content, 80_000);
  if (!title || !content) return null;
  const slug = slugify(safeText(body?.slug, 160) || title);
  if (!slug) return null;
  const dateInput = safeText(body?.date, 30);
  const date = dateInput && !Number.isNaN(Date.parse(dateInput)) ? new Date(dateInput).toISOString().slice(0, 10) : (existing?.date || now().slice(0, 10));
  return {
    id: existing?.id || randomUUID(),
    title,
    slug,
    summary: safeText(body?.summary, 360) || content.replace(/[#*_`!\[\]()]/g, " ").slice(0, 180),
    content,
    coverImage: safeText(body?.coverImage, 600),
    category: safeText(body?.category, 60) || "Gündelik hayat",
    date,
    readingTime: Math.max(1, Math.min(60, Number(body?.readingTime) || Math.ceil(content.split(/\s+/).length / 200))),
    published: Boolean(body?.published),
  };
}
function parseEvent(body: any, existing?: BlogEvent): BlogEvent | null {
  const title = safeText(body?.title, 160);
  const date = safeText(body?.date, 40);
  const description = safeText(body?.description, 12_000);
  if (!title || !date || !description || Number.isNaN(Date.parse(date))) return null;
  const slug = slugify(safeText(body?.slug, 160) || title);
  return { id: existing?.id || randomUUID(), title, slug, date: new Date(date).toISOString(), venue: safeText(body?.venue, 300), description, published: Boolean(body?.published) };
}

export function registerBlogApi(app: Express) {
  app.use("/api/blog", requireSameOrigin);

  app.get("/api/blog/site", async (_req, res) => {
    try {
      const [posts, events] = await Promise.all([readCollection<BlogPost[]>("posts"), readCollection<BlogEvent[]>("events")]);
      return res.json({ posts: posts.filter(isPublicPost).sort((a, b) => b.date.localeCompare(a.date)), events: events.filter(isPublicEvent).sort((a, b) => a.date.localeCompare(b.date)) });
    } catch (error) { return sendError(res, error); }
  });

  app.get("/api/blog/posts", async (req, res) => {
    try {
      const posts = await readCollection<BlogPost[]>("posts");
      const query = safeText(req.query.q, 80).toLocaleLowerCase("tr-TR");
      const category = safeText(req.query.category, 60);
      return res.json(posts.filter(isPublicPost).filter(post => !category || post.category === category).filter(post => !query || `${post.title} ${post.summary} ${post.category}`.toLocaleLowerCase("tr-TR").includes(query)).sort((a, b) => b.date.localeCompare(a.date)));
    } catch (error) { return sendError(res, error); }
  });

  app.get("/api/blog/posts/:slug", async (req, res) => {
    try {
      const posts = await readCollection<BlogPost[]>("posts");
      const post = posts.find(item => item.slug === req.params.slug && item.published);
      return post ? res.json(post) : res.status(404).json({ error: "not_found" });
    } catch (error) { return sendError(res, error); }
  });

  app.get("/api/blog/events", async (_req, res) => {
    try {
      const events = await readCollection<BlogEvent[]>("events");
      return res.json(events.filter(isPublicEvent).sort((a, b) => a.date.localeCompare(b.date)));
    } catch (error) { return sendError(res, error); }
  });

  app.get("/api/blog/events/:slug", async (req, res) => {
    try {
      const events = await readCollection<BlogEvent[]>("events");
      const event = events.find(item => item.slug === req.params.slug && item.published);
      return event ? res.json(event) : res.status(404).json({ error: "not_found" });
    } catch (error) { return sendError(res, error); }
  });

  app.post("/api/blog/contact", async (req, res) => {
    try {
      const name = safeText(req.body?.name, 120);
      const email = safeText(req.body?.email, 320);
      const subject = safeText(req.body?.subject, 180);
      const message = safeText(req.body?.message, 5000);
      if (!name || !validEmail(email) || !subject || message.length < 4) return res.status(400).json({ error: "invalid_form", message: "Lütfen tüm alanları kontrol edin." });
      // Cheap bot trap. Silently accept but do not store.
      if (safeText(req.body?.website, 200)) return res.json({ ok: true });
      const item: ContactMessage = { id: randomUUID(), name, email, subject, message, createdAt: now(), read: false };
      await mutateCollection<ContactMessage[], ContactMessage>("messages", current => ({ value: [item, ...current].slice(0, 5000), result: item }));
      const settings = await readCollection<{ web3FormsKey: string }>("settings");
      let web3Forms = false;
      if (settings.web3FormsKey) {
        try {
          const response = await fetch("https://api.web3forms.com/submit", {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({ access_key: settings.web3FormsKey, name, email, subject, message }),
            signal: AbortSignal.timeout(8000),
          });
          const result = await response.json() as { success?: boolean };
          web3Forms = response.ok && Boolean(result.success);
        } catch { web3Forms = false; }
      }
      return res.status(201).json({ ok: true, web3Forms, message: "Mesajınız alındı." });
    } catch (error) { return sendError(res, error); }
  });

  app.get("/api/blog/auth/me", async (req, res) => {
    try {
      const payload = readSession(req);
      if (!payload) return res.json({ user: null });
      const users = await readCollection<StoredUser[]>("users");
      const user = users.find(item => item.id === payload.id && item.username === payload.username && item.sessionVersion === payload.version);
      return res.json({ user: user ? publicUser(user) : null });
    } catch (error) { return sendError(res, error); }
  });

  app.post("/api/blog/auth/login", async (req, res) => {
    try {
      const ip = String(req.ip || req.socket.remoteAddress || "unknown");
      const attempt = loginAttempts.get(ip);
      const currentTime = Date.now();
      if (attempt && attempt.resetAt > currentTime && attempt.count >= 8) return res.status(429).json({ error: "rate_limited", message: "Çok fazla deneme yapıldı. Bir süre sonra yeniden deneyin." });
      const username = normalizeUsername(req.body?.username);
      const password = safeText(req.body?.password, 200);
      const users = await ensureBootstrapUser();
      const user = users.find(item => item.username.toLocaleLowerCase("tr-TR") === username.toLocaleLowerCase("tr-TR"));
      if (!user || !verifyPassword(password, user.passwordHash)) {
        const next = attempt && attempt.resetAt > currentTime ? { count: attempt.count + 1, resetAt: attempt.resetAt } : { count: 1, resetAt: currentTime + 15 * 60_000 };
        loginAttempts.set(ip, next);
        return res.status(401).json({ error: "invalid_login", message: "Kullanıcı adı veya şifre hatalı." });
      }
      loginAttempts.delete(ip);
      setSessionCookie(res, user);
      return res.json({ user: publicUser(user) });
    } catch (error) { return sendError(res, error); }
  });

  app.post("/api/blog/auth/logout", (req, res) => { clearSessionCookie(res); return res.json({ ok: true }); });

  app.get("/api/blog/admin/posts", authenticated, async (_req, res) => {
    try { return res.json((await readCollection<BlogPost[]>("posts")).sort((a, b) => b.date.localeCompare(a.date))); }
    catch (error) { return sendError(res, error); }
  });
  app.post("/api/blog/admin/posts", authenticated, async (req, res) => {
    try {
      const post = parsePost(req.body);
      if (!post) return res.status(400).json({ error: "invalid_post", message: "Başlık ve yazı metni zorunludur." });
      const result = await mutateCollection<BlogPost[], BlogPost>("posts", current => {
        if (current.some(item => item.slug === post.slug)) throw new Error("Bu bağlantı adıyla başka bir yazı var.");
        return { value: [post, ...current], result: post };
      });
      return res.status(201).json(result);
    } catch (error) { return sendError(res, error); }
  });
  app.put("/api/blog/admin/posts/:id", authenticated, async (req, res) => {
    try {
      const result = await mutateCollection<BlogPost[], BlogPost | null>("posts", current => {
        const old = current.find(item => item.id === req.params.id);
        if (!old) return { value: current, result: null };
        const post = parsePost(req.body, old);
        if (!post || current.some(item => item.id !== old.id && item.slug === post.slug)) throw new Error("Yazı bilgileri geçersiz veya bağlantı adı zaten kullanılıyor.");
        return { value: current.map(item => item.id === old.id ? post : item), result: post };
      });
      return result ? res.json(result) : res.status(404).json({ error: "not_found" });
    } catch (error) { return sendError(res, error); }
  });
  app.delete("/api/blog/admin/posts/:id", authenticated, async (req, res) => {
    try {
      const result = await mutateCollection<BlogPost[], boolean>("posts", current => ({ value: current.filter(item => item.id !== req.params.id), result: current.length !== current.filter(item => item.id !== req.params.id).length }));
      return result ? res.json({ ok: true }) : res.status(404).json({ error: "not_found" });
    } catch (error) { return sendError(res, error); }
  });

  app.get("/api/blog/admin/events", authenticated, async (_req, res) => {
    try { return res.json((await readCollection<BlogEvent[]>("events")).sort((a, b) => a.date.localeCompare(b.date))); }
    catch (error) { return sendError(res, error); }
  });
  app.post("/api/blog/admin/events", authenticated, async (req, res) => {
    try {
      const event = parseEvent(req.body);
      if (!event) return res.status(400).json({ error: "invalid_event", message: "Başlık, tarih ve açıklama zorunludur." });
      const result = await mutateCollection<BlogEvent[], BlogEvent>("events", current => {
        if (current.some(item => item.slug === event.slug)) throw new Error("Bu bağlantı adıyla başka bir etkinlik var.");
        return { value: [event, ...current], result: event };
      });
      return res.status(201).json(result);
    } catch (error) { return sendError(res, error); }
  });
  app.put("/api/blog/admin/events/:id", authenticated, async (req, res) => {
    try {
      const result = await mutateCollection<BlogEvent[], BlogEvent | null>("events", current => {
        const old = current.find(item => item.id === req.params.id);
        if (!old) return { value: current, result: null };
        const event = parseEvent(req.body, old);
        if (!event || current.some(item => item.id !== old.id && item.slug === event.slug)) throw new Error("Etkinlik bilgileri geçersiz veya bağlantı adı zaten kullanılıyor.");
        return { value: current.map(item => item.id === old.id ? event : item), result: event };
      });
      return result ? res.json(result) : res.status(404).json({ error: "not_found" });
    } catch (error) { return sendError(res, error); }
  });
  app.delete("/api/blog/admin/events/:id", authenticated, async (req, res) => {
    try {
      const result = await mutateCollection<BlogEvent[], boolean>("events", current => ({ value: current.filter(item => item.id !== req.params.id), result: current.some(item => item.id === req.params.id) }));
      return result ? res.json({ ok: true }) : res.status(404).json({ error: "not_found" });
    } catch (error) { return sendError(res, error); }
  });

  app.get("/api/blog/admin/messages", authenticated, async (_req, res) => {
    try { return res.json(await readCollection<ContactMessage[]>("messages")); }
    catch (error) { return sendError(res, error); }
  });
  app.patch("/api/blog/admin/messages/:id", authenticated, async (req, res) => {
    try {
      const result = await mutateCollection<ContactMessage[], ContactMessage | null>("messages", current => {
        let updated: ContactMessage | null = null;
        const value = current.map(item => {
          if (item.id !== req.params.id) return item;
          updated = { ...item, read: Boolean(req.body?.read) };
          return updated;
        });
        return { value, result: updated };
      });
      return result ? res.json(result) : res.status(404).json({ error: "not_found" });
    } catch (error) { return sendError(res, error); }
  });

  app.post("/api/blog/admin/upload", authenticated, async (req, res) => {
    try {
      const body = req.body as MediaUpload;
      const allowed: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
      if (!body || !allowed[body.mimeType] || typeof body.base64 !== "string" || body.base64.length > 4_200_000) return res.status(400).json({ error: "invalid_upload", message: "Yalnızca 3 MB altı JPG, PNG veya WebP görseller yüklenebilir." });
      const bytes = Buffer.from(body.base64.replace(/^data:[^;]+;base64,/, ""), "base64");
      if (!bytes.length || bytes.length > 3 * 1024 * 1024) return res.status(400).json({ error: "invalid_upload" });
      const signatures: Record<string, boolean> = {
        "image/jpeg": bytes[0] === 0xff && bytes[1] === 0xd8,
        "image/png": bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
        "image/webp": bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP",
      };
      if (!signatures[body.mimeType]) return res.status(400).json({ error: "invalid_image", message: "Dosyanın gerçek görsel biçimi doğrulanamadı." });
      const extension = allowed[body.mimeType];
      const filename = `${Date.now()}-${randomBytes(8).toString("hex")}.${extension}`;
      await writeMedia(filename, body.mimeType, bytes);
      return res.status(201).json({ filename, url: `/api/blog/media/${filename}`, mimeType: body.mimeType, purpose: body.purpose === "cover" ? "cover" : "inline" });
    } catch (error) { return sendError(res, error); }
  });

  app.get("/api/blog/media/:filename", async (req, res) => {
    try {
      const filename = safeText(req.params.filename, 120);
      if (!/^[a-zA-Z0-9._-]+\.(jpg|png|webp)$/.test(filename)) return res.status(404).end();
      const body = await readMedia(filename);
      if (!body) return res.status(404).end();
      const type = filename.endsWith(".png") ? "image/png" : filename.endsWith(".webp") ? "image/webp" : "image/jpeg";
      return res.set({ "Content-Type": type, "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" }).send(body);
    } catch (error) { return sendError(res, error); }
  });

  app.get("/api/blog/admin/settings", authenticated, async (_req, res) => {
    try {
      const settings = await readCollection<{ web3FormsKey: string }>("settings");
      return res.json({ web3FormsConfigured: Boolean(settings.web3FormsKey) });
    } catch (error) { return sendError(res, error); }
  });
  app.post("/api/blog/admin/settings", authenticated, async (req, res) => {
    try {
      const key = safeText(req.body?.web3FormsKey, 300);
      await mutateCollection<{ web3FormsKey: string }, void>("settings", current => ({ value: { ...current, web3FormsKey: key }, result: undefined }));
      return res.json({ ok: true, web3FormsConfigured: Boolean(key) });
    } catch (error) { return sendError(res, error); }
  });

  app.get("/api/blog/admin/users", authenticated, async (_req, res) => {
    try { return res.json((await readCollection<StoredUser[]>("users")).map(publicUser)); }
    catch (error) { return sendError(res, error); }
  });
  app.post("/api/blog/admin/users", authenticated, async (req, res) => {
    try {
      const username = normalizeUsername(req.body?.username);
      const password = req.body?.password;
      if (!username || !validatePassword(password)) return res.status(400).json({ error: "invalid_user", message: "Kullanıcı adı 3–32 karakter; şifre en az 8 karakter olmalı." });
      const user = await mutateCollection<StoredUser[], StoredUser | null>("users", current => {
        if (current.some(item => item.username.toLocaleLowerCase("tr-TR") === username.toLocaleLowerCase("tr-TR"))) return { value: current, result: null };
        const created: StoredUser = { id: randomUUID(), username, role: "admin", passwordHash: hashPassword(password), mustChangePassword: true, sessionVersion: 1 };
        return { value: [...current, created], result: created };
      });
      return user ? res.status(201).json(publicUser(user)) : res.status(409).json({ error: "username_exists" });
    } catch (error) { return sendError(res, error); }
  });
  app.put("/api/blog/admin/users/:id", authenticated, async (req, res) => {
    try {
      const currentUser = getUser(req);
      const password = req.body?.password;
      if (req.params.id !== currentUser.id || !validatePassword(password)) return res.status(400).json({ error: "invalid_password", message: "Kendi parolanızı en az 8 karakter olacak şekilde girin." });
      const updated = await mutateCollection<StoredUser[], StoredUser | null>("users", current => {
        let changed: StoredUser | null = null;
        const value = current.map(item => {
          if (item.id !== currentUser.id) return item;
          changed = { ...item, passwordHash: hashPassword(password), mustChangePassword: false, sessionVersion: item.sessionVersion + 1 };
          return changed;
        });
        return { value, result: changed };
      });
      clearSessionCookie(res);
      return updated ? res.json({ user: publicUser(updated), loggedOut: true }) : res.status(404).json({ error: "not_found" });
    } catch (error) { return sendError(res, error); }
  });
  app.delete("/api/blog/admin/users/:id", authenticated, async (req, res) => {
    try {
      if (req.params.id === getUser(req).id) return res.status(400).json({ error: "cannot_delete_self" });
      const removed = await mutateCollection<StoredUser[], boolean>("users", current => ({ value: current.filter(user => user.id !== req.params.id), result: current.some(user => user.id === req.params.id) }));
      return removed ? res.json({ ok: true }) : res.status(404).json({ error: "not_found" });
    } catch (error) { return sendError(res, error); }
  });

  app.get("/api/blog/storage", (_req, res) => {
    try { return res.json({ mode: storageMode(), runtime: process.env.NODE_ENV === "development" ? "preview" : "server" }); }
    catch (error) { return sendError(res, error); }
  });
}
