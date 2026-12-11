import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Link } from "wouter";
import SiteLayout from "@/components/SiteLayout";
import { api, type BlogPost } from "@/lib/api";

export default function Blog() {
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("Tümü");
  const [error, setError] = useState("");
  useEffect(() => { document.title = "Yazılar — Selma Demir"; api.get<BlogPost[]>("/api/blog/posts").then(setPosts).catch(e => setError(e.message)); }, []);
  const categories = useMemo(() => ["Tümü", ...new Set(posts.map(post => post.category))], [posts]);
  const filtered = posts.filter(post => (category === "Tümü" || post.category === category) && `${post.title} ${post.summary}`.toLocaleLowerCase("tr-TR").includes(query.toLocaleLowerCase("tr-TR")));
  return <SiteLayout><div className="container">
    <header className="page-heading"><span className="eyebrow">not defterinden</span><h1>Yazılar</h1><p>Gündelik hayattan küçük keşifler, akılda kalan cümleler ve ara ara dönüp bakmak isteyeceğin notlar.</p></header>
    <div className="archive-toolbar"><label className="field" style={{ display: "flex", alignItems: "center", gap: 10 }}><Search size={16} color="#817970" /><input aria-label="Yazılarda ara" value={query} onChange={event => setQuery(event.target.value)} placeholder="Yazılarda ara…" style={{ border: 0, outline: 0, background: "transparent", width: "100%" }} /></label><select className="select-field" aria-label="Kategori seç" style={{ maxWidth: 220 }} value={category} onChange={event => setCategory(event.target.value)}>{categories.map(item => <option key={item}>{item}</option>)}</select></div>
    {error ? <div className="empty-state">Yazılar şu anda yüklenemiyor. {error}</div> : filtered.length ? <div className="post-grid" style={{ paddingBottom: 84 }}>{filtered.map(post => <Link key={post.id} href={`/blog/${post.slug}`} className="post-card"><div className="post-image"><img src={post.coverImage || "/manus-storage/public/async-images/vjbocQqjqKALesX1YkklP4/image-2.webp"} alt="" loading="lazy" /></div><div className="post-card-body"><span className="pill">{post.category}</span><h3>{post.title}</h3><p>{post.summary}</p><div className="post-meta"><span>{new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric" }).format(new Date(post.date))}</span><span>·</span><span>{post.readingTime} dk okuma</span></div></div></Link>)}</div> : <div className="empty-state">Aradığın ölçüde bir yazı bulamadık. Başka bir kelime ya da kategori deneyebilirsin.</div>}
  </div></SiteLayout>;
}
