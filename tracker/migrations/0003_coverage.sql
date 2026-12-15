-- Older registrations recorded only the day of the most recent renewal.
ALTER TABLE registry ADD COLUMN started INTEGER;
ALTER TABLE registry ADD COLUMN attempted INTEGER;
UPDATE registry SET started = (
  SELECT min(slot) FROM snapshots WHERE json_extract(prices, '$.' || registry.mint) > 0
);
