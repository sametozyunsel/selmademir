import { useState } from "react";
import { Link, useLocation } from "wouter";
import { Menu, X, ArrowUpRight } from "lucide-react";

export function Brand({ light = false }: { light?: boolean }) {
  return <Link href="/" className={`brand${light ? " brand-light" : ""}`} aria-label="Selma Demir ana sayfa">
    <span className="brand-mark" aria-hidden="true">s</span><span>selma demir</span>
  </Link>;
}

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const links = [
    { href: "/", label: "Ana sayfa" },
    { href: "/blog", label: "Yazılar" },
    { href: "/etkinlikler", label: "Etkinlikler" },
    { href: "/iletisim", label: "İletişim", contact: true },
  ];
  return <div className="site-shell">
    <header className="site-header">
      <Brand />
      <button className="nav-toggle" aria-label={menuOpen ? "Menüyü kapat" : "Menüyü aç"} onClick={() => setMenuOpen(value => !value)}>{menuOpen ? <X size={21} /> : <Menu size={21} />}</button>
      <nav className={`site-nav${menuOpen ? " open" : ""}`} aria-label="Ana menü">
        {links.map(link => <Link key={link.href} href={link.href} onClick={() => setMenuOpen(false)} className={`${link.contact ? "nav-contact" : ""}${location === link.href ? " active" : ""}`}>{link.label}{link.contact && <ArrowUpRight size={14} />}</Link>)}
      </nav>
    </header>
    <main className="site-main">{children}</main>
    <footer className="site-footer">
      <div className="container">
        <div className="footer-inner">
          <div><Brand /><p>Gündelik hayattan notlar, yazılar ve buluşmalar.</p></div>
          <div className="footer-links"><Link href="/blog">Yazılar</Link><Link href="/etkinlikler">Etkinlikler</Link><Link href="/iletisim">İletişim</Link></div>
        </div>
        <div className="footer-bottom">© {new Date().getFullYear()} Selma Demir. Özenle hazırlandı.</div>
      </div>
    </footer>
  </div>;
}
