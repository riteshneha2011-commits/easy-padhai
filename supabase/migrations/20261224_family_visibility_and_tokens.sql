-- Easy Padhai: Class visibility & private family access tokens
-- Runtime uses the private Supabase Storage bucket `app-private-config`
-- (public: false) for immediate zero-downtime operation; this migration
-- documents the equivalent relational schema for future SQL migration.

ALTER TABLE public.subjects
  ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'public'
  CHECK (visibility IN ('public', 'private'));

UPDATE public.subjects
  SET visibility = 'private'
  WHERE class_level = 5;

CREATE TABLE IF NOT EXISTS public.family_access_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text NOT NULL UNIQUE,
  label text NOT NULL DEFAULT 'Family Access',
  class_levels integer[] NOT NULL DEFAULT ARRAY[5],
  session_version integer NOT NULL DEFAULT 1,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.family_access_tokens ENABLE ROW LEVEL SECURITY;
