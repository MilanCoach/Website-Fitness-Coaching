-- Existing bookings use English until a guest selects a language.
CREATE TABLE IF NOT EXISTS managed_booking_languages (
  managed_id TEXT PRIMARY KEY,
  language TEXT NOT NULL DEFAULT 'en' CHECK(language IN ('en','de','fr','sr'))
);
