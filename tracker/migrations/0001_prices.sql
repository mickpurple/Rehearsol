-- Shared token registry. No identifiers link a mint to a user or portfolio.
CREATE TABLE registry (
  mint TEXT PRIMARY KEY,
  seen INTEGER NOT NULL
) WITHOUT ROWID;

-- One row per scheduled run. Only observed is used to value portfolios.
CREATE TABLE snapshots (
  slot INTEGER PRIMARY KEY,
  observed INTEGER NOT NULL,
  prices TEXT NOT NULL
);
