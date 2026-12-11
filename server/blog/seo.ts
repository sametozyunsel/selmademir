import type { Express, Request, Response } from "express";
import type { BlogEvent, BlogPost } from "../../shared/blog";
import { readCollection } from "./storage";

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
const cleanText = (value: string) => value.replace(/!\[[^\]]*\]\([^)]*\)/g, " ").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[#>*_`~]/g, " ").replace(/\s+/g, " ").trim();
const publicOrigin = () => process.env.PUBLIC_SITE_URL?.replace(/\/$/, "") || "";

async function seoContent(pathname: string) {
  const home = { title: "Selma Demir — Yazılar ve buluşmalar", description: "Gündelik hayatın içinden düşünceler, küçük keşifler ve buluşmalar.", type: "website", body: `<main><h1>Biraz dur. Biraz bak.</h1><p>Gündelik hayatın içinden düşünceler, küçük keşifler ve birlikte olmanın iyi gelen hâli üzerine notlar.</p><h2>Son yazılar</h2>` };
  if (pathname === "/") {
    const posts = (await readCollection<BlogPost[]>("posts")).filter(post => post.published).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
    return { ...home, body: `${home.body}<ul>${posts.map(post => `<li><a href="/blog/${encodeURIComponent(post.slug)}">${escapeHtml(post.title)}</a> — ${escapeHtml(post.summary)}</li>`).join("")}</ul></main>` };
  }
  if (pathname === "/blog") {
    const posts = (await readCollection<BlogPost[]>("posts")).filter(post => post.published).sort((a, b) => b.date.localeCompare(a.date));
    return { title: "Yazılar — Selma Demir", description: "Gündelik hayattan küçük keşifler, akılda kalan cümleler ve notlar.", type: "website", body: `<main><h1>Yazılar</h1><p>Gündelik hayattan küçük keşifler ve notlar.</p><ul>${posts.map(post => `<li><a href="/blog/${encodeURIComponent(post.slug)}">${escapeHtml(post.title)}</a> — ${escapeHtml(post.summary)}</li>`).join("")}</ul></main>` };
  }
  if (pathname === "/etkinlikler") {
    const events = (await readCollection<BlogEvent[]>("events")).filter(event => event.published).sort((a, b) => a.date.localeCompare(b.date));
    return { title: "Etkinlikler — Selma Demir", description: "Dinlemek, paylaşmak ve birlikte yeni şeyler düşünmek için buluşmalar.", type: "website", body: `<main><h1>Etkinlikler</h1><p>Birlikte paylaşmak ve düşünmek için buluşmalar.</p><ul>${events.map(event => `<li><a href="/etkinlikler/${encodeURIComponent(event.slug)}">${escapeHtml(event.title)}</a> — ${escapeHtml(event.description)}</li>`).join("")}</ul></main>` };
  }
  if (pathname === "/iletisim") return { title: "İletişim — Selma Demir", description: "Selma Demir'e bir soru, bir not ya da merhaba bırakın.", type: "website", body: "<main><h1>İletişim</h1><p>Bir şey paylaşmak, soru sormak ya da merhaba demek için Selma Demir'e yazın.</p><a href=\"/\">Ana sayfa</a></main>" };
  const postSlug = pathname.match(/^\/blog\/([^/]+)$/)?.[1];
  if (postSlug) {
    const slug = decodeURIComponent(postSlug);
    const post = (await readCollection<BlogPost[]>("posts")).find(item => item.slug === slug && item.published);
    if (!post) return { status: 404, title: "Yazı bulunamadı — Selma Demir", description: "Aradığınız yazı bulunamadı.", type: "website", body: "<main><h1>Yazı bulunamadı</h1><p>Bu yazı yayımlanmamış ya da kaldırılmış olabilir.</p><a href=\"/blog\">Yazılara dön</a></main>" };
    return { title: `${post.title} — Selma Demir`, description: post.summary, type: "article", image: post.coverImage, body: `<main><article><p>${escapeHtml(post.category)} · ${escapeHtml(post.date)}</p><h1>${escapeHtml(post.title)}</h1><p>${escapeHtml(post.summary)}</p>${post.coverImage ? `<img src="${escapeHtml(post.coverImage)}" alt="${escapeHtml(post.title)}">` : ""}<div>${cleanText(post.content).split(/(?<=[.!?])\s+(?=[A-ZÇĞİÖŞÜ0-9])/u).map(part => `<p>${escapeHtml(part)}</p>`).join("")}</div></article></main>` };
  }
  const eventSlug = pathname.match(/^\/etkinlikler\/([^/]+)$/)?.[1];
  if (eventSlug) {
    const slug = decodeURIComponent(eventSlug);
    const event = (await readCollection<BlogEvent[]>("events")).find(item => item.slug === slug && item.published);
    if (!event) return { status: 404, title: "Etkinlik bulunamadı — Selma Demir", description: "Aradığınız etkinlik bulunamadı.", type: "website", body: "<main><h1>Etkinlik bulunamadı</h1><a href=\"/etkinlikler\">Etkinliklere dön</a></main>" };
    return { title: `${event.title} — Selma Demir`, description: event.description, type: "article", body: `<main><article><p>${escapeHtml(event.date)} · ${escapeHtml(event.venue)}</p><h1>${escapeHtml(event.title)}</h1><p>${escapeHtml(event.description)}</p></article></main>` };
  }
  if (pathname === "/moto") return { title: "Yönetim paneli — Selma Demir", description: "Yönetim paneli", type: "website", noindex: true, body: "<main><h1>Yönetim paneli</h1></main>" };
  return null;
}

export async function renderSeoHtml(pathname: string, template: string) {
  let content: Awaited<ReturnType<typeof seoContent>> | null;
  try { content = await seoContent(pathname); }
  catch { return { html: template, status: 200 }; }
  if (!content) return { html: template, status: 200 };
  let html = template.replace(/<title>[^<]*<\/title>/i, `<title>${escapeHtml(content.title)}</title>`);
  html = html.replace(/<meta name="description"[^>]*>/i, `<meta name="description" content="${escapeHtml(content.description)}">`);
  html = html.replace(/<meta property="og:type"[^>]*>/i, `<meta property="og:type" content="${content.type}">`);
  html = html.replace(/<meta property="og:site_name"[^>]*>/i, `<meta property="og:site_name" content="Selma Demir">`);
  const absolute = (value: string) => /^https?:\/\//i.test(value) ? value : (publicOrigin() && value.startsWith("/") ? `${publicOrigin()}${value}` : "");
  const origin = publicOrigin();
  const og: string[] = [];
  if (origin) {
    og.push(`<meta property="og:url" content="${escapeHtml(origin + pathname)}">`);
    og.push(`<link rel="canonical" href="${escapeHtml(origin + pathname)}">`);
    const image = content.image ? absolute(content.image) : "";
    if (image) og.push(`<meta property="og:image" content="${escapeHtml(image)}"><meta name="twitter:image" content="${escapeHtml(image)}">`);
  }
  og.push(`<meta property="og:title" content="${escapeHtml(content.title)}"><meta property="og:description" content="${escapeHtml(content.description)}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${escapeHtml(content.title)}"><meta name="twitter:description" content="${escapeHtml(content.description)}">`);
  if (content.noindex) og.push(`<meta name="robots" content="noindex,nofollow">`);
  html = html.replace(/<meta name="twitter:card"[^>]*>/i, "");
  html = html.replace("</head>", `${og.join("\n    ")}\n  </head>`);
  html = html.replace('<div id="root"></div>', `<div id="root"><div class="seo-prerender" style="max-width:920px;margin:40px auto;padding:24px;color:#44372f;font-family:Georgia,serif;line-height:1.75">${content.body}</div></div>`);
  return { html, status: content.status || 200 };
}

export function registerSeoRoutes(app: Express) {
  app.get("/robots.txt", (_req: Request, res: Response) => {
    const origin = publicOrigin();
    res.type("text/plain").send(`User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /moto\n${origin ? `Sitemap: ${origin}/sitemap.xml\n` : ""}`);
  });
  app.get("/sitemap.xml", async (_req: Request, res: Response) => {
    const origin = publicOrigin();
    if (!origin) return res.status(503).type("text/plain").send("Set PUBLIC_SITE_URL to generate absolute sitemap URLs.");
    try {
      const [posts, events] = await Promise.all([readCollection<BlogPost[]>("posts"), readCollection<BlogEvent[]>("events")]);
      const urls = ["/", "/blog", "/etkinlikler", "/iletisim", ...posts.filter(item => item.published).map(item => `/blog/${encodeURIComponent(item.slug)}`), ...events.filter(item => item.published).map(item => `/etkinlikler/${encodeURIComponent(item.slug)}`)];
      const xml = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(url => `<url><loc>${escapeHtml(origin + url)}</loc></url>`).join("")}</urlset>`;
      return res.type("application/xml").send(xml);
    } catch (error) { return res.status(503).type("text/plain").send(error instanceof Error ? error.message : "Sitemap unavailable"); }
  });
}
