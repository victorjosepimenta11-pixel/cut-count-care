-- Cartão fidelidade: link único do cliente (sem senha) + regras da casa

-- 1) Link único de cada cliente
CREATE OR REPLACE FUNCTION public.new_card_token()
RETURNS TEXT
LANGUAGE sql
VOLATILE
SET search_path = public, extensions
AS $$
  SELECT translate(encode(extensions.gen_random_bytes(12), 'base64'), '+/=', '-_');
$$;

ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS card_token TEXT;
UPDATE public.clients SET card_token = public.new_card_token() WHERE card_token IS NULL;
ALTER TABLE public.clients ALTER COLUMN card_token SET DEFAULT public.new_card_token();
ALTER TABLE public.clients ALTER COLUMN card_token SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS clients_card_token_idx ON public.clients(card_token);

-- 2) Regras do cartão (uma linha por barbeiro)
CREATE TABLE IF NOT EXISTS public.loyalty_settings (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  shop_name TEXT NOT NULL DEFAULT 'Darlan Barbearia',
  stamps_needed INT NOT NULL DEFAULT 10 CHECK (stamps_needed BETWEEN 2 AND 30),
  reward TEXT NOT NULL DEFAULT '1 corte grátis',
  shop_phone TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.loyalty_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own settings select" ON public.loyalty_settings FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "own settings insert" ON public.loyalty_settings FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own settings update" ON public.loyalty_settings FOR UPDATE USING (auth.uid() = user_id);

-- 3) Página pública do cartão: só quem tem o link vê, e só nome, datas e tipo do corte (sem valores)
CREATE OR REPLACE FUNCTION public.get_loyalty_card(p_token TEXT)
RETURNS JSON
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT json_build_object(
    'client_id', c.id,
    'name', c.name,
    'shop_name', COALESCE(s.shop_name, 'Darlan Barbearia'),
    'stamps_needed', COALESCE(s.stamps_needed, 10),
    'reward', COALESCE(s.reward, '1 corte grátis'),
    'shop_phone', s.shop_phone,
    'cuts', COALESCE((
      SELECT json_agg(json_build_object('date', h.cut_date, 'courtesy', h.is_courtesy) ORDER BY h.cut_date)
      FROM public.haircuts h
      WHERE h.client_id = c.id
    ), '[]'::json)
  )
  FROM public.clients c
  LEFT JOIN public.loyalty_settings s ON s.user_id = c.user_id
  WHERE length(p_token) >= 12 AND c.card_token = p_token;
$$;

REVOKE ALL ON FUNCTION public.get_loyalty_card(TEXT) FROM public;
GRANT EXECUTE ON FUNCTION public.get_loyalty_card(TEXT) TO anon, authenticated;
