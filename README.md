# Krikbuzz Live
Node, Express, ws, MongoDB, Gemini. One service serves API, WebSocket and web client.

## Run
    npm install
    cp .env.example .env    # fill values
    node --env-file=.env server.js   # Node 20.6+
    npm test

## Deploy (Render)
Web Service, build `npm install`, start `npm start`, add the env variables. Atlas: allow 0.0.0.0/0. Keep ONE instance.

## Design
- Reconnect: client sends last `seq`; server replays from an in-memory log and subscribes in the same synchronous tick, so no gap or duplicate.
- No invented stats: the LLM only classifies the question; code computes every number. Commentary with an unknown number is replaced by a template.
- Predictions: unique DB index stops doubles; an over locks at its first ball.
- At 100k fans the single Node process breaks first (sockets, fan-out CPU, bandwidth), then the in-memory log and rate limiter. Fix: many WS nodes behind a load balancer, Redis pub/sub and rate limits, one leader simulator, capped log with DB replay.

## Not done
Redis scaling, innings summary, bonus features, API contract tests.
