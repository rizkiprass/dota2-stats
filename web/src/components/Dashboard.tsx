import { useEffect, useState } from "react";
import { useDashboard } from "../lib/dashboard-context";
import { Summary } from "./Summary";
import { RecentMatches } from "./RecentMatches";
import { Leaderboards } from "./Leaderboards";
import pledgeImg from "../assets/lobby-pledge.png";

const PLEDGE_ALT =
  "Akbar pinned a pledge in the KOLONIST DOTA chat: from today no more manipulating, harsh talk, or insulting friends";

function BannerLightbox({ onClose }: { onClose: () => void }) {
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="banner-lightbox" role="dialog" aria-modal="true" onClick={onClose}>
      <img
        className={zoomed ? "zoomed" : undefined}
        src={pledgeImg}
        alt={PLEDGE_ALT}
        onClick={(e) => {
          e.stopPropagation();
          setZoomed((z) => !z);
        }}
      />
    </div>
  );
}

export function Dashboard() {
  const { stats } = useDashboard();
  const [open, setOpen] = useState(false);
  return (
    <main className="wrap">
      <div className="overview-banner" onClick={() => setOpen(true)}>
        <img src={pledgeImg} alt={PLEDGE_ALT} />
        <h2 className="overview-banner-title">Highlight</h2>
        <time className="overview-banner-date" dateTime={new Date().toISOString().slice(0, 10)}>
          {new Date().toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}
        </time>
      </div>
      {open && <BannerLightbox onClose={() => setOpen(false)} />}
      <Summary stats={stats} />
      <RecentMatches />
      <Leaderboards stats={stats} overview />
    </main>
  );
}
