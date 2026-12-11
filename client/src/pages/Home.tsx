import { useEffect, useState } from "react";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { Link } from "wouter";
import SiteLayout from "@/components/SiteLayout";
import { api, type BlogEvent, type BlogPost } from "@/lib/api";

const heroImage = "/manus-storage/public/async-images/vjbocQqjqKALesX1YkklP4/image-1.webp";
const featureFallback = "/manus-storage/public/async-images/vjbocQqjqKALesX1YkklP4/image-2.webp";
const dateText = (value: string) => new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric" }).format(new Date(value));

function PostCard({ post }: { post: BlogPost }) {
  return <Link href={`/blog/${post.slug}`} className="post-card">
    <div className="post-image"><img src={post.coverImage || featureFallback} alt="" loading="lazy" /></div>
    <div className="post-card-body"><span className="pill">{post.category}</span><h3>{post.title}</h3><p>{post.summary}</p><div className="post-meta"><span>{dateText(post.date)}</span><span>·</span><span>{post.readingTime} dk okuma</span></div></div>
  </Link>;
}

export default function Home() {
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [event, setEvent] = useState<BlogEvent | null>(null);
  useEffect(() => { api.get<{ posts: BlogPost[]; events: BlogEvent[] }>("/api/blog/site").then(data => { setPosts(data.posts.slice(0, 3)); setEvent(data.events[0] || null); }).catch(() => undefined); }, []);
  useEffect(() => { document.title = "Selma Demir — Yazılar ve buluşmalar"; }, []);
  return <SiteLayout>
    <div className="container hero">
      <div>
        <span className="eyebrow">yazılar · gündelik hayat · buluşmalar</span>
        <h1>Biraz dur.<br />Biraz <em>bak.</em></h1>
        <p className="hero-copy">Gündelik hayatın içinden düşünceler, küçük keşifler ve birlikte olmanın iyi gelen hâli üzerine notlar.</p>
        <div className="hero-actions"><Link href="/blog" className="button">Yazılara göz at <ArrowRight size={15} /></Link><Link href="/iletisim" className="text-link">Merhaba de <ArrowUpRight size={14} /></Link></div>
      </div>
      <div className="hero-art"><img src={heroImage} alt="Gün ışığında bir defter ve zeytin dalı" fetchPriority="high" /><span className="hero-art-note">küçük şeylere dikkatle</span></div>
    </div>
    <section className="featured-section section">
      <div className="container">
        <div className="section-head"><div><span className="eyebrow">not defterinden</span><h2>Son yazılar</h2></div><p>Bir fincan kahve süresinde okunacak, hayatın içinden birkaç düşünce.</p></div>
        {posts.length ? <div className="post-grid">{posts.map(post => <PostCard key={post.id} post={post} />)}</div> : <div className="empty-state">Yazılar yükleniyor…</div>}
        <div style={{ marginTop: 26 }}><Link href="/blog" className="text-link">Tüm yazılar <ArrowRight size={14} /></Link></div>
      </div>
    </section>
    <section className="container note-band">
      <div className="note-band-art"><img src={featureFallback} alt="Sıcak tonlarda bir masa üzerinde not defteri" loading="lazy" /></div>
      <div className="note-band-copy"><span className="eyebrow">küçük bir hatırlatma</span><h2>Her şeyin<br />bir ritmi var.</h2><p>Bu sayfa; acele etmeden okumak, merak ettiğimiz şeylerin peşinden gitmek ve arada bir aynı masanın etrafında buluşmak için küçük bir alan.</p><Link href="/iletisim" className="text-link">İletişime geç <ArrowUpRight size={14} /></Link></div>
    </section>
    <section className="event-strip"><div className="container event-strip-inner"><div><span className="eyebrow">takvimde</span><h2>{event?.title || "Yakında buluşalım"}</h2><p>{event ? `${dateText(event.date)} · ${event.venue}` : "Yeni etkinlikler burada duyurulacak."}</p></div><Link href="/etkinlikler" className="button">Etkinlikleri gör <ArrowRight size={15} /></Link></div></section>
  </SiteLayout>;
}
