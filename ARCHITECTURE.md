# Architecture

```mermaid
flowchart LR
  B[Browser] -- REST --> S[Node + Express]
  S -- WebSocket --> B
  Sim[Ball simulator, 2.5 s] --> S
  S --> DB[(MongoDB Atlas)]
  S --> G[Gemini API]
```

## Data model
- **users**: email (unique), name, password (bcrypt), role (fan/admin)
- **balls**: matchId, seq (unique per match), game, innings, over, ball, batter, bowler, runs, extra, legal, wicket, commentary
- **predictions**: matchId, game, innings, over, userId, name, bucket, points. Unique per user per over.
- **chats**: matchId, userId, name, text, at

## Key flows
- **Reconnect:** client sends its last `seq`; server replays newer balls from memory and subscribes in the same synchronous step.
- **AI grounding:** the model only picks the question intent; code computes every number. Commentary containing a number not in the ball data is rejected.
- **Non-blocking AI:** the ball is broadcast first; commentary follows as a separate message.

## Trade-offs
- Single instance with an in-memory ball log: simple and fast, but no horizontal scaling.
- AI calls are throttled to stay within free quota, with template fallback.
- Rate limiter is in memory and resets on restart.
- All balls are loaded at startup, so memory and start time grow over time.

## At 100,000 fans
The single Node process fails first (open sockets, fan-out CPU, bandwidth). Fix: several WebSocket nodes behind a load balancer, Redis pub/sub and rate limits, one simulator leader, capped log with database replay.
