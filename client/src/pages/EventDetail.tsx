import { useEffect, useState } from "react";
import { ArrowLeft, CalendarDays, MapPin } from "lucide-react";
import { Link, useRoute } from "wouter";
import SiteLayout from "@/components/SiteLayout";
import { api, type BlogEvent } from "@/lib/api";

export default function EventDetail() {
  const [, params] = useRoute("/etkinlikler/:slug");
  const [event, setEvent] = useState<BlogEvent | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { if (!params?.slug) return; api.get<BlogEvent>(`/api/blog/events/${encodeURIComponent(params.slug)}`).then(setEvent).catch(e => setError(e.message)); }, [params?.slug]);
  useEffect(() => { if (event) document.title = `${event.title} — Selma Demir`; }, [event]);
  return <SiteLayout><div className="container"><div className="event-details"><Link href="/etkinlikler" className="text-link"><ArrowLeft size={14} /> Etkinliklere dön</Link>{error ? <h1>Etkinlik bulunamadı.</h1> : !event ? <p>Etkinlik yükleniyor…</p> : <><span className="eyebrow" style={{ marginTop: 30 }}>birlikte buluşalım</span><h1>{event.title}</h1><div className="event-details-meta"><span><CalendarDays size={14} /> {new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(event.date))}</span><span><MapPin size={14} /> {event.venue}</span></div><p>{event.description}</p></>}</div></div></SiteLayout>;
}
