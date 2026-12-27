"use client";

import { useState } from "react";

/** A clip's picture on its card; when none can be made the card shows its sign (components/clip-card.tsx). */
export function ClipStill({ id }: { id: string }) {
  const [none, setNone] = useState(false);
  if (none) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a session-checked still from our API, sized by its frame
    <img src={`/api/clips/${id}/still`} alt="" loading="lazy" decoding="async" draggable={false} ref={(el) => void (el?.complete && !el.naturalWidth && el.src && setNone(true))} onError={() => setNone(true)} />
  );
}
