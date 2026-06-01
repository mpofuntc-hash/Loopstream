import Link from "next/link";
import SiteShell from "./SiteShell";

export default function LegalPage({ title, children }) {
  return (
    <SiteShell>
      <article className="legal-page">
        <Link href="/">LoopStream</Link>
        <h1>{title}</h1>
        {children}
      </article>
    </SiteShell>
  );
}
