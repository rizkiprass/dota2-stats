import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";

const API = (import.meta.env.VITE_UPLOAD_API_URL ?? "").replace(/\/+$/, "");
type Clip = { id: string; title: string; duration: number; created_at: number };

export function HighlightTeaser() {
  const [clips, setClips] = useState<Clip[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState<string | null>(null);

  useEffect(() => {
    if (!API) return;
    const controller = new AbortController();
    fetch(`${API}/highlights`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("Could not load highlights.");
        return response.json() as Promise<{ highlights: Clip[] }>;
      })
      .then((data) => setClips(data.highlights.slice(0, 3)))
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, []);

  if (!API) return null;

  return (
    <section className="home-highlights" aria-labelledby="home-highlights-title">
      <div className="recent-head">
        <h2 className="section-title" id="home-highlights-title">Video highlights</h2>
        <Link to="/highlights" className="recent-link">All highlights
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
        </Link>
      </div>
      {failed ? <p className="home-highlights-status" role="status">Could not load highlights. Visit the gallery to try again.</p>
        : clips === null ? <p className="home-highlights-status" role="status">Loading highlights…</p>
        : clips.length === 0 ? <p className="home-highlights-status">No highlights yet. Share one in the gallery.</p>
        : <div className="highlight-grid">{clips.map((clip) => <article className="card highlight-card" key={clip.id}>
          {playing === clip.id ? <video controls autoPlay playsInline preload="none" src={`/videos/${clip.id}.mp4`} aria-label={clip.title} /> : <button type="button" className="highlight-play" onClick={() => setPlaying(clip.id)} aria-label={`Play ${clip.title}`}><svg viewBox="0 0 24 24" width="32" height="32" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg></button>}
          <h3>{clip.title}</h3><p>{Math.ceil(clip.duration)} {Math.ceil(clip.duration) === 1 ? "second" : "seconds"} · {new Date(clip.created_at * 1000).toLocaleDateString()}</p>
        </article>)}</div>}
    </section>
  );
}
