import express from "express";
import { registerBlogApi } from "../blog/api";
import { registerSeoRoutes, renderSeoHtml } from "../blog/seo";
import htmlTemplate from "../../dist/public/index.html";

const app = express();
app.set("trust proxy", 1);
app.use(express.json({ limit: "8mb" }));
app.use(express.urlencoded({ limit: "1mb", extended: true }));
app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
registerBlogApi(app);
registerSeoRoutes(app);

const publicPaths = ["/", "/blog", "/blog/:slug", "/etkinlikler", "/etkinlikler/:slug", "/iletisim", "/moto"];
app.get(publicPaths, async (req, res, next) => {
  try {
    const result = await renderSeoHtml(req.path, htmlTemplate);
    return res.status(result.status).type("html").send(result.html);
  } catch (error) { return next(error); }
});
app.get("*", async (req, res, next) => {
  if (req.path.startsWith("/api/")) return res.status(404).json({ error: "not_found" });
  try {
    const result = await renderSeoHtml("/not-found", htmlTemplate);
    const html = result.html
      .replace("<title>Selma Demir — Yazılar ve buluşmalar</title>", "<title>Sayfa bulunamadı — Selma Demir</title>")
      .replace('<div id="root"></div>', '<div id="root"><main><h1>Sayfa bulunamadı</h1><p>Aradığınız sayfa burada değil.</p><a href="/">Ana sayfaya dön</a></main></div>');
    return res.status(404).type("html").send(html);
  } catch (error) { return next(error); }
});
app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error("[vercel-express]", error instanceof Error ? error.message : "Unexpected error");
  if (!res.headersSent) res.status(500).json({ error: "server_error" });
});

export default app;
