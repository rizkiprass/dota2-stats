import { Link, useParams } from "@tanstack/react-router";
import { trophySpecs } from "../lib/derived";
import { useDashboard } from "../lib/dashboard-context";
import { PlayerName } from "./ui";

export function TrophyDetail() {
  const { badgeId } = useParams({ from: "/trophy-case/$badgeId" });
  const { stats } = useDashboard();
  const trophy = trophySpecs.find((entry) => entry.id === badgeId);
  if (!trophy) return <main className="wrap"><div className="board-page"><Link to="/trophy-case">← Trophy case</Link><h1>Badge not found</h1></div></main>;

  const holders = Object.entries(stats.players).flatMap(([id, player]) => {
    const value = Number(player[trophy.metric]) || 0;
    const tier = [...trophy.tiers].reverse().find((entry) => value >= entry.value);
    return tier ? [{ id, value, tier: tier.tier, matchId: trophy.matchField ? player[trophy.matchField] ?? null : null }] : [];
  }).sort((a, b) => b.value - a.value || a.id.localeCompare(b.id));
  const hasMatchLinks = holders.some((holder) => holder.matchId);

  return (
    <main className="wrap"><div className="board-page trophy-page">
      <Link to="/trophy-case" className="back-link">← Trophy case</Link>
      <header className="trophy-intro"><h1 className="board-title">{trophy.name}</h1>
        <p>{trophy.description}</p>
        <p>{holders.length} {holders.length === 1 ? "player" : "players"} earned this badge</p>
      </header>
      {holders.length === 0 ? <p>No players have earned this badge yet.</p> : (
        <div className="card table-card trophy-holders"><table className="board-table"><thead><tr><th>Rank</th><th>Player</th><th>Tier</th><th>{trophy.recordLabel}</th>{hasMatchLinks && <th>Match</th>}</tr></thead>
          <tbody>{holders.map((holder) => {
            const rank = holders.findIndex((item) => item.value === holder.value) + 1;
            return <tr key={holder.id}><td>{rank}</td><td><PlayerName id={holder.id} /></td><td>{holder.tier}</td><td className="trophy-record">{holder.value.toLocaleString()}</td>{hasMatchLinks && <td>{holder.matchId ? <Link className="trophy-match-link" to="/matches/$matchId" params={{ matchId: holder.matchId }} aria-label={`View ${trophy.name} match ${holder.matchId}`}>View match <span aria-hidden="true">→</span></Link> : null}</td>}</tr>;
          })}</tbody></table></div>
      )}
    </div></main>
  );
}
