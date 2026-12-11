import { lazy, Suspense, useEffect, useState } from "react";
import { ArrowLeft, Clock3 } from "lucide-react";
import { Link, useRoute } from "wouter";
import SiteLayout from "@/components/SiteLayout";
import { api, type BlogPost } from "@/lib/api";

const MarkdownRenderer = lazy(() => import("react-markdown"));

export default function BlogPostPage() {
  const [, params] = useRoute("/blog/:slug");
  const [post, setPost] = useState<BlogPost | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { if (!params?.slug) return; setPost(null); setError(""); api.get<BlogPost>(`/api/blog/posts/${encodeURIComponent(params.slug)}`).then(setPost).catch(e => setError(e.message)); }, [params?.slug]);
  useEffect(() => { if (post) document.title = `${post.title} — Selma Demir`; }, [post]);
  return <SiteLayout><div className="container">
    {error ? <div className="page-heading"><span className="eyebrow">yazı bulunamadı</span><h1>Bu sayfa burada değil.</h1><Link href="/blog" className="button secondary"><ArrowLeft size={15} /> Yazılara dön</Link></div> : !post ? <div className="page-heading">Yazı yükleniyor…</div> : <div className="article-layout">
      <article>
        <Link href="/blog" className="text-link"><ArrowLeft size={14} /> Tüm yazılar</Link>
        <div style={{ marginTop: 23 }}><span className="pill">{post.category}</span><h1 className="article-title">{post.title}</h1><p className="article-lead">{post.summary}</p><div className="post-meta"><span>{new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric" }).format(new Date(post.date))}</span><span>·</span><Clock3 size={13} /><span>{post.readingTime} dk okuma</span></div></div>
        {post.coverImage && <div className="article-cover"><img src={post.coverImage} alt={post.title} /></div>}
        <div className="article-body"><Suspense fallback={<p>Yazı hazırlanıyor…</p>}><MarkdownRenderer>{post.content}</MarkdownRenderer></Suspense></div>
      </article>
      <aside className="article-aside"><strong>Selma Demir</strong><p>Gündelik hayattan düşünceler, küçük keşifler ve buluşmalar.</p><Link href="/iletisim" className="text-link">Bir not bırak <ArrowLeft size={13} /></Link></aside>
    </div>}
  </div></SiteLayout>;
}
