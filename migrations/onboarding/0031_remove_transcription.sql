-- Retire generated text and in-progress jobs from earlier deployments.
-- Check-in submissions and their original audio files remain available.
DROP TABLE IF EXISTS checkin_transcription_leases;
DROP TABLE IF EXISTS checkin_transcripts;
