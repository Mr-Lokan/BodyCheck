CREATE TABLE IF NOT EXISTS staff_positions (id TEXT PRIMARY KEY, name TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS staff_assignments (
  player TEXT PRIMARY KEY,
  position TEXT NOT NULL REFERENCES staff_positions(id)
);
