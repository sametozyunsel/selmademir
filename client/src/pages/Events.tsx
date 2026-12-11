import { useEffect, useState } from "react";
import { ArrowRight, MapPin } from "lucide-react";
import { Link } from "wouter";
import SiteLayout from "@/components/SiteLayout";
import { api, type BlogEvent } from "@/lib/api";

export default function Events() {
  const [events, setEvents] = useState<BlogEvent[]>([]);
  const [error, setError] = useState("");
  useEffect(() => { document.title = "Etkinlikler — Selma Demir"; api.get<BlogEvent[]>("/api/blog/events").then(setEvents).catch(e => setError(e.message)); }, []);
  return <SiteLayout><div className="container"><header className="page-heading"><span className="eyebrow">aynı masada</span><h1>Etkinlikler</h1><p>Dinlemek, paylaşmak ve birlikte yeni şeyler düşünmek için küçük buluşmalar.</p></header>
    {error ? <div className="empty-state">Etkinlikler yüklenemedi: {error}</div> : events.length ? <div className="event-list">{events.map(event => { const date = new Date(event.date); return <article className="event-card" key={event.id}><div className="event-date"><strong>{new Intl.DateTimeFormat("tr-TR", { day: "2-digit" }).format(date)}</strong><span>{new Intl.DateTimeFormat("tr-TR", { month: "short", year: "numeric" }).format(date)}</span></div><div><h3>{event.title}</h3><p>{event.description.slice(0, 180)}{event.description.length > 180 ? "…" : ""}</p><p style={{ marginTop: 7, display: "flex", alignItems: "center", gap: 5 }}><MapPin size={12} />{event.venue}</p></div><Link href={`/etkinlikler/${event.slug}`} className="text-link">Ayrıntılar <ArrowRight size={14} /></Link></article>; })}</div> : <div className="empty-state">Takvim şu an sakin. Yeni bir buluşma olduğunda burada duyuracağız.</div>}
  </div></SiteLayout>;
}
