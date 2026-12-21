import { Link } from "@tanstack/react-router";
import { medalTable, trophySpecs } from "../lib/derived";
import { useDashboard } from "../lib/dashboard-context";
import { PlayerName } from "./ui";

function MedalTable() {
  const { stats } = useDashboard();
  const rows = medalTable(stats);
  return (
    <section className="trophy-section medal-section" aria-labelledby="medal-table-title">
      <h2 id="medal-table-title">Medal table</h2>
      <p>Ranked by gold, then silver, then bronze. Each trophy counts once, at your highest tier. Only players with at least one medal are listed.</p>
      {rows.length === 0 ? <p className="dp-empty">No medals have been won yet.</p> : (
      <div className="card table-card medal-table">
        <table className="board-table">
          <thead>
            <tr>
              <th>Rank</th>
              <th>Player</th>
              <th className="num"><span className="medal-dot medal-dot--gold" aria-hidden="true" /><span className="medal-label">Gold</span></th>
              <th className="num"><span className="medal-dot medal-dot--silver" aria-hidden="true" /><span className="medal-label">Silver</span></th>
              <th className="num"><span className="medal-dot medal-dot--bronze" aria-hidden="true" /><span className="medal-label">Bronze</span></th>
              <th className="num">Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td><div className={`lb-rank${row.rank <= 3 ? ` medal medal-${row.rank}` : ""}`}>{row.rank}</div></td>
                <td className="medal-player"><PlayerName id={row.id} /></td>
                <td className={`num${row.gold === 0 ? " is-zero" : ""}`}>{row.gold}</td>
                <td className={`num${row.silver === 0 ? " is-zero" : ""}`}>{row.silver}</td>
                <td className={`num${row.bronze === 0 ? " is-zero" : ""}`}>{row.bronze}</td>
                <td className="num medal-total">{row.total}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}
    </section>
  );
}

export function TrophyCase() {
  return (
    <main className="wrap">
      <div className="board-page trophy-page">
        <header className="trophy-intro">
          <h1 className="board-title">Trophy case</h1>
          <p>Explore the tiered achievements you can earn in the lobby.</p>
        </header>
        <MedalTable />
        {trophySpecs.map((trophy) => (
          <section className="card trophy-section" aria-labelledby={`${trophy.id}-title`} key={trophy.id}>
            <h2 id={`${trophy.id}-title`}><Link to="/trophy-case/$badgeId" params={{ badgeId: trophy.id }}>{trophy.name}</Link></h2>
            <p>{trophy.description}</p>
            <div className="trophy-tiers">
              {trophy.tiers.map((tier) => (
                <Link to="/trophy-case/$badgeId" params={{ badgeId: trophy.id }} className={`trophy-tier streak-achievement--${tier.className}`} key={tier.tier}>
                  <span className="trophy-tier-name">{tier.tier}</span>
                  <strong>{tier.title}</strong>
                  <span>{tier.value.toLocaleString()} {trophy.unit}</span>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
