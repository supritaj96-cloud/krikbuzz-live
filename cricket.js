export const OVERS = 20;
export const BUCKETS = ['0-5', '6-10', '11+'];
export const bucketOf = r => (r <= 5 ? '0-5' : r <= 10 ? '6-10' : '11+');
export const points = (guess, runs) => {
  const d = Math.abs(BUCKETS.indexOf(guess) - BUCKETS.indexOf(bucketOf(runs)));
  return d === 0 ? 10 : d === 1 ? 3 : 0;
};
export function scorecard(balls) {
  let runs = 0, wickets = 0, legal = 0, fours = 0, sixes = 0, lastWicket = null;
  const bat = {}, bowl = {};
  for (const b of balls) {
    const total = b.runs + b.extra;
    runs += total;
    if (b.legal) legal++;
    bat[b.batter] = (bat[b.batter] || 0) + b.runs;
    bowl[b.bowler] ||= { wickets: 0, runs: 0 };
    bowl[b.bowler].runs += total;
    if (b.wicket) { wickets++; bowl[b.bowler].wickets++; lastWicket = b; }
    if (b.runs === 4) fours++;
    if (b.runs === 6) sixes++;
  }
  return { runs, wickets, overs: `${Math.floor(legal / 6)}.${legal % 6}`,
    runRate: legal ? +(runs * 6 / legal).toFixed(2) : 0, fours, sixes, lastWicket, bat, bowl };
}
