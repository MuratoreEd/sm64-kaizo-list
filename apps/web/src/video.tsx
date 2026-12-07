/** YouTube video id from the usual link shapes, or null. */
export function youtubeId(link: string): string | null {
  try {
    const u = new URL(link);
    const host = u.hostname.replace(/^www\.|^m\./, "");
    if (host === "youtu.be") return u.pathname.slice(1) || null;
    if (host === "youtube.com") {
      if (u.pathname === "/watch") return u.searchParams.get("v");
      const m = u.pathname.match(/^\/(?:live|shorts|embed)\/([\w-]+)/);
      return m?.[1] ?? null;
    }
  } catch {
    // not a URL
  }
  return null;
}

/** Inline player for YouTube links; a plain link for anything else (Twitch, Bilibili, …). */
export function VideoEmbed({ url }: { url: string }) {
  const id = youtubeId(url);
  if (!id)
    return (
      <p>
        <a href={url} target="_blank" rel="noreferrer">
          {url}
        </a>
      </p>
    );
  return (
    <div className="video">
      <iframe
        src={`https://www.youtube-nocookie.com/embed/${id}`}
        title="Submitted video"
        allow="encrypted-media; picture-in-picture; fullscreen"
        referrerPolicy="strict-origin-when-cross-origin"
      />
      <a className="small-inline" href={url} target="_blank" rel="noreferrer">
        Open on YouTube
      </a>
    </div>
  );
}
