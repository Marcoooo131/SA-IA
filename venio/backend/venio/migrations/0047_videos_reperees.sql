-- Vidéos qui marchent dans les métiers de Veanio : une sélection à reprendre à notre façon (l'idée, jamais les images ni le texte).
-- Table de plateforme réservée à l'équipe (même règle que 0046). Ajouts seulement ; le script peut être relancé sans risque.

CREATE TABLE IF NOT EXISTS social_trend (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  network     text NOT NULL CHECK (network IN ('tiktok', 'instagram', 'youtube')),
  url         text NOT NULL UNIQUE CHECK (char_length(url) <= 300 AND url LIKE 'https://%'),
  title       text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  author      text CHECK (char_length(author) <= 100),
  trade       text NOT NULL DEFAULT 'tous' CHECK (char_length(trade) <= 20),
  theme       text NOT NULL DEFAULT 'autre' CHECK (char_length(theme) <= 20),            -- ce qui fait marcher la vidéo ; nos idées en découlent
  views       bigint CHECK (views >= 0),
  likes       bigint CHECK (likes >= 0),
  posted_on   date,
  source      text NOT NULL DEFAULT 'equipe' CHECK (source IN ('selection', 'youtube', 'equipe')),
  status      text NOT NULL DEFAULT 'nouvelle' CHECK (status IN ('nouvelle', 'gardee', 'ecartee')),
  seen_at     timestamptz NOT NULL DEFAULT now(),                                         -- date du relevé des chiffres
  created_by  uuid REFERENCES app_user(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE social_trend ENABLE ROW LEVEL SECURITY;
ALTER TABLE social_trend FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_only ON social_trend;
CREATE POLICY staff_only ON social_trend TO venio_app USING (crm_staff_role() IS NOT NULL) WITH CHECK (crm_staff_role() IS NOT NULL);
GRANT SELECT, INSERT, UPDATE, DELETE ON social_trend TO venio_app;
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON social_trend FROM %I', r);
    END IF;
  END LOOP;
END $$;

-- Première sélection, chiffres publics relevés le 28 décembre 2026.
INSERT INTO social_trend (network, url, title, author, trade, theme, views, likes, posted_on, source, seen_at) VALUES
  ('tiktok',  'https://www.tiktok.com/@thebaileylavender/video/7611339722010447117', 'La cliente en retard veut parler à la patronne', 'thebaileylavender', 'coiffure', 'retard', NULL, 228800, '2026-02-27', 'selection', '2026-12-28'),
  ('tiktok',  'https://www.tiktok.com/@siiriparkss/video/7390138364776779039', 'La cliente qui arrive juste avant la fermeture', 'siiriparkss', 'coiffure', 'fermeture', NULL, 211500, '2024-07-10', 'selection', '2026-12-28'),
  ('youtube', 'https://www.youtube.com/shorts/q0al4TFXg1Q', 'Séverine, patronne de salon depuis 25 ans (parodie)', NULL, 'coiffure', 'personnage', 797000, NULL, NULL, 'selection', '2026-12-28'),
  ('tiktok',  'https://www.tiktok.com/@elitevoicetv/video/7329972167372852523', 'Si je répondais aux clients comme les techniciens me répondent', 'elitevoicetv', 'garage', 'reponse', NULL, 152600, NULL, 'selection', '2026-12-28'),
  ('tiktok',  'https://www.tiktok.com/@floofydoofyy/video/7688141967259143437', 'La cliente qui refuse tous les créneaux sauf celui qui est complet', 'floofydoofyy', 'tous', 'creneau', 974200, 126800, '2026-09-21', 'selection', '2026-12-28'),
  ('tiktok',  'https://www.tiktok.com/@natuveiculos/video/7428343689069595910', 'Le client qui vient avec son ami qui se croit mécanicien', 'natuveiculos', 'garage', 'expert', NULL, 121300, '2024-10-21', 'selection', '2026-12-28'),
  ('tiktok',  'https://www.tiktok.com/@mrbobgunit_elec/video/7190619028455509254', 'La petite blague d''électricien du vendredi', 'mrbobgunit_elec', 'artisan', 'blague', NULL, 69800, '2023-01-20', 'selection', '2026-12-28'),
  ('tiktok',  'https://www.tiktok.com/@estherium__/video/7669504165952900384', 'Le coiffeur qui coupe sans toucher', 'estherium__', 'coiffure', 'absurde', NULL, 65800, NULL, 'selection', '2026-12-28'),
  ('tiktok',  'https://www.tiktok.com/@paulinebcht__/video/7434483481880677664', 'La cliente désagréable que la prothésiste ne reprend plus', 'paulinebcht__', 'ongles', 'limite', NULL, 47600, NULL, 'selection', '2026-12-28'),
  ('tiktok',  'https://www.tiktok.com/@sharleneleelee/video/7469703492974775559', 'Que faire quand un client ne vient pas à son rendez-vous ?', 'sharleneleelee', 'coiffure', 'lapin', NULL, 8903, '2025-02-10', 'selection', '2026-12-28')
ON CONFLICT (url) DO NOTHING;
