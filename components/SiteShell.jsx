"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import AdSlot from "./AdSlot";
import AuthPanel from "./AuthPanel";

export default function SiteShell({ children, showSidebar = false }) {
  const [dark, setDark] = useState(true);

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);

  return (
    <div className="site-shell">
      <header className="topbar">
        <Link className="brand" href="/">
          <span className="brand-mark">LS</span>
          <span>
            <strong>LoopStream</strong>
            <small>anime catalogue</small>
          </span>
        </Link>
        <nav aria-label="Primary navigation">
          <Link href="/">Home</Link>
          <Link href="/catalogue">Catalogue</Link>
          <Link href="/dmca">DMCA</Link>
        </nav>
        <button className="toggle" type="button" onClick={() => setDark(value => !value)}>
          {dark ? "Light" : "Dark"}
        </button>
      </header>
      <AuthPanel />
      <AdSlot slot="1000000001" className="header-ad" />
      <div className={showSidebar ? "page-with-sidebar" : ""}>
        <main>{children}</main>
        {showSidebar && <AdSlot slot="1000000003" className="sidebar-ad" />}
      </div>
      <footer className="footer">
        <AdSlot slot="1000000004" className="footer-ad" />
        <div className="footer-links">
          <Link href="/disclaimer">Disclaimer</Link>
          <Link href="/dmca">DMCA</Link>
          <Link href="/terms">Terms</Link>
          <Link href="/privacy">Privacy</Link>
        </div>
        <p>LoopStream is independent and displays only catalogue entries configured by the site operator.</p>
      </footer>
    </div>
  );
}
