-- Publications Instagram et TikTok préparées dans le back-office : texte, vidéo ou photos, date, suivi par réseau.
-- Tables de plateforme réservées à l'équipe (même règle que 0037). Rien ne part sans la validation d'un administrateur.
-- Ajouts seulement, aucune donnée supprimée ; le script peut être relancé sans risque.

-- L'accès accordé à la connexion permet-il de publier (et pas seulement de lire les chiffres) ?
ALTER TABLE social_account ADD COLUMN IF NOT EXISTS can_publish boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS social_publication (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  caption       text NOT NULL DEFAULT '' CHECK (char_length(caption) <= 2200),
  cover_ms      integer NOT NULL DEFAULT 0 CHECK (cover_ms BETWEEN 0 AND 900000),   -- image de couverture : instant de la vidéo
  ai_label      boolean NOT NULL DEFAULT false,                                     -- mention « créé avec l'IA » demandée à Instagram
  scheduled_at  timestamptz,
  validated_by  uuid REFERENCES app_user(id) ON DELETE SET NULL,
  validated_at  timestamptz,                                                        -- vide : brouillon
  files_gone_at timestamptz,                                                        -- fichiers effacés après publication
  created_by    uuid REFERENCES app_user(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (validated_at IS NULL OR scheduled_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS social_publication_date ON social_publication (scheduled_at);

CREATE TABLE IF NOT EXISTS social_file (         -- une vidéo, ou jusqu'à dix photos ; le fichier lui-même est dans le stockage privé
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  publication_id  uuid NOT NULL REFERENCES social_publication(id) ON DELETE CASCADE,
  position        smallint NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 99),
  storage_key     text NOT NULL UNIQUE CHECK (char_length(storage_key) <= 200),
  mime            text NOT NULL CHECK (mime IN ('video/mp4', 'video/quicktime', 'image/jpeg')),
  bytes           integer NOT NULL CHECK (bytes BETWEEN 1 AND 52428800),
  uploaded_at     timestamptz,                                                      -- vide : envoi du fichier non terminé
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS social_file_publication ON social_file (publication_id, position);

CREATE TABLE IF NOT EXISTS social_target (       -- un réseau visé par une publication
  publication_id  uuid NOT NULL REFERENCES social_publication(id) ON DELETE CASCADE,
  network         text NOT NULL CHECK (network IN ('instagram', 'tiktok')),
  mode            text NOT NULL DEFAULT 'manuel' CHECK (mode IN ('auto', 'manuel')),  -- manuel : rappel à l'heure, l'équipe partage elle-même
  status          text NOT NULL DEFAULT 'brouillon' CHECK (status IN ('brouillon', 'programme', 'envoi', 'a_faire', 'publie', 'echec')),
  container_id    text CHECK (char_length(container_id) <= 100),                    -- publication préparée chez Instagram, publiable une seule fois
  container_at    timestamptz,
  external_id     text CHECK (char_length(external_id) <= 100),
  url             text CHECK (char_length(url) <= 500),
  error           text CHECK (char_length(error) <= 300),
  attempts        smallint NOT NULL DEFAULT 0,
  next_at         timestamptz,
  claimed_at      timestamptz,                                                      -- une seule tâche à la fois
  published_at    timestamptz,
  content_id      uuid REFERENCES pilot_content(id) ON DELETE SET NULL,             -- ligne du calendrier marketing
  PRIMARY KEY (publication_id, network)
);
CREATE INDEX IF NOT EXISTS social_target_due ON social_target (status) WHERE status IN ('programme', 'envoi');

DO $$
DECLARE t text; r text;
BEGIN
  FOREACH t IN ARRAY ARRAY['social_publication', 'social_file', 'social_target'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS staff_only ON %I', t);
    EXECUTE format('CREATE POLICY staff_only ON %I TO venio_app USING (crm_staff_role() IS NOT NULL) WITH CHECK (crm_staff_role() IS NOT NULL)', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO venio_app', t);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE ALL ON %I FROM %I', t, r);
      END IF;
    END LOOP;
  END LOOP;
END $$;

-- Espace de stockage privé des vidéos (Supabase seulement) : 50 Mo par fichier, la limite de l'offre gratuite.
DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    EXECUTE $q$INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
               VALUES ('venio-social', 'venio-social', false, 52428800, ARRAY['video/mp4', 'video/quicktime', 'image/jpeg']) ON CONFLICT (id) DO NOTHING$q$;
  END IF;
END $$;
