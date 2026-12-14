ALTER TABLE reports
ADD COLUMN location_public INTEGER NOT NULL DEFAULT 0
CHECK (location_public IN (0, 1));
