import { useEffect, useState, type FormEvent } from "react";
import { getStoredToken, setStoredToken } from "../lib/upload";

const API = (import.meta.env.VITE_UPLOAD_API_URL ?? "").replace(/\/+$/, "");
type Clip = { id: string; title: string; duration: number; created_at: number };

export function Highlights() {
  const [clips, setClips] = useState<Clip[]>([]);
  const [message, setMessage] = useState("");
  const [title, setTitle] = useState("");
  const [token, setToken] = useState(getStoredToken() ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [playing, setPlaying] = useState<string | null>(null);
  async function refresh() {
    const response = await fetch(`${API}/highlights`);
    if (!response.ok) throw new Error("Could not load highlights.");
    const data = await response.json() as { highlights: Clip[] };
    setClips(data.highlights);
  }
  useEffect(() => { if (API) void refresh().catch((e: Error) => setMessage(e.message)); }, []);
  useEffect(() => {
    if (!file) { setPreview(""); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!file) return;
    setBusy(true); setMessage("Checking video…");
    try {
      if (!file.name.toLowerCase().endsWith(".mp4") || file.size > 50 * 1024 * 1024 || !file.size) throw new Error("Choose an MP4 file up to 50 MB.");
      const duration = await new Promise<number>((resolve, reject) => {
        const video = document.createElement("video");
        const url = URL.createObjectURL(file);
        video.onloadedmetadata = () => { URL.revokeObjectURL(url); resolve(video.duration); };
        video.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Could not read the video.")); };
        video.src = url;
      });
      if (!Number.isFinite(duration) || duration <= 0 || duration > 60) throw new Error("Video must be 60 seconds or shorter.");
      const response = await fetch(`${API}/highlights`, { method: "POST", headers: { "content-type": "application/json", "x-upload-token": token }, body: JSON.stringify({ title, size: file.size }) });
      const ticket = await response.json() as { id: string; url: string; headers: Record<string, string>; message?: string };
      if (!response.ok) throw new Error(ticket.message ?? "Could not start upload.");
      setStoredToken(token); setMessage("Uploading…");
      const upload = await fetch(ticket.url, { method: "PUT", headers: ticket.headers, body: file });
      if (!upload.ok) throw new Error("Upload failed. Please try again.");
      setMessage("Processing…");
      for (let i = 0; i < 60; i++) {
        await new Promise((resolve) => setTimeout(resolve, 3000));
        const check = await fetch(`${API}/highlights/${ticket.id}`, { headers: { "x-upload-token": token } });
        if (!check.ok) throw new Error("Could not check processing status.");
        const result = await check.json() as { status: string; error?: string };
        if (result.status === "failed") throw new Error(result.error ?? "Video could not be processed.");
        if (result.status === "published") { await refresh(); setMessage("Highlight published."); setTitle(""); setFile(null); setFileInputKey((key) => key + 1); return; }
      }
      setMessage("Still processing. Refresh the gallery later.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Upload failed."); }
    finally { setBusy(false); }
  }
  return <main className="wrap"><div className="board-head"><h1 className="board-title">Highlights</h1><p className="board-blurb">The moments worth watching again.</p></div>
    {!API ? <p>Highlights are not configured.</p> : <>
      <details className="highlight-upload">
      <summary>Share a highlight</summary>
      <form className="card highlight-form" onSubmit={(event) => void submit(event)}><p>MP4, up to 60 seconds and 50 MB.</p>
        <label>Title<input required maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
        <label>Video<input key={fileInputKey} required type="file" accept="video/mp4,.mp4" onChange={(event) => setFile(event.target.files?.[0] ?? null)} /></label>
        {preview && <video className="highlight-preview" controls preload="metadata" src={preview} aria-label="Video preview" />}
        <label>Replay upload password<input required type="password" value={token} onChange={(event) => setToken(event.target.value)} /></label>
        <button type="submit" disabled={busy}>{busy ? "Working…" : "Upload highlight"}</button>
      </form>
      </details>
      {message && <p role="status">{message}</p>}
      <div className="highlight-grid">{clips.map((clip) => <article className="card highlight-card" key={clip.id}>
        {playing === clip.id ? <video controls autoPlay playsInline preload="none" src={`/videos/${clip.id}.mp4`} /> : <button type="button" className="highlight-play" onClick={() => setPlaying(clip.id)} aria-label={`Play ${clip.title}`}>▶</button>}
        <h2>{clip.title}</h2><p>{Math.ceil(clip.duration)} {Math.ceil(clip.duration) === 1 ? "second" : "seconds"} · {new Date(clip.created_at * 1000).toLocaleDateString()}</p>
      </article>)}</div>
      {!clips.length && <p>No highlights yet.</p>}
    </>}
  </main>;
}
