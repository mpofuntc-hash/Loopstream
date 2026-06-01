"use client";

import { useEffect } from "react";

export default function AdSlot({ slot, format = "auto", className = "" }) {
  const client = process.env.NEXT_PUBLIC_ADSENSE_CLIENT;

  useEffect(() => {
    if (!client || client.includes("000000")) return;
    try {
      window.adsbygoogle = window.adsbygoogle || [];
      window.adsbygoogle.push({});
    } catch {
      // Ad blockers and development previews can safely skip ad rendering.
    }
  }, [client, slot]);

  return (
    <aside className={`ad-slot ${className}`} aria-label="Advertisement">
      <span>Advertisement</span>
      {client && !client.includes("000000") ? (
        <ins
          className="adsbygoogle"
          style={{ display: "block" }}
          data-ad-client={client}
          data-ad-slot={slot}
          data-ad-format={format}
          data-full-width-responsive="true"
        />
      ) : (
        <div className="ad-placeholder">AdSense slot {slot}</div>
      )}
    </aside>
  );
}
