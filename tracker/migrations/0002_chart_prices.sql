-- Historical estimates are separate from real-time observations and expire with them.
CREATE TABLE chart_prices (
  slot INTEGER NOT NULL REFERENCES snapshots(slot) ON DELETE CASCADE,
  mint TEXT NOT NULL,
  sampled INTEGER NOT NULL,
  usd REAL NOT NULL CHECK (usd > 0),
  PRIMARY KEY (slot, mint)
) WITHOUT ROWID;
