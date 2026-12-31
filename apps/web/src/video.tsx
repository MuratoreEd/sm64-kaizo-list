import { youtubeId } from "@kaizo/shared";

export { youtubeId };

/** Inline player for YouTube links; a plain link for anything else (Twitch, Bilibili, …). */
export function VideoEmbed({ url, title = "Submitted video", start = 0 }: { url: string; title?: string; start?: number }) {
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
        src={`https://www.youtube-nocookie.com/embed/${id}${start ? `?start=${start}` : ""}`}
        title={title}
        allow="encrypted-media; picture-in-picture; fullscreen"
        referrerPolicy="strict-origin-when-cross-origin"
      />
      <a className="small-inline" href={url} target="_blank" rel="noreferrer">
        Open on YouTube
      </a>
    </div>
  );
}
