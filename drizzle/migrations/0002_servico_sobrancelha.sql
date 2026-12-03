-- Tipo de serviço: "corte" (conta no cartão fidelidade) ou "sobrancelha" (só faturamento)
ALTER TABLE public.haircuts ADD COLUMN IF NOT EXISTS service TEXT NOT NULL DEFAULT 'corte';
ALTER TABLE public.haircuts DROP CONSTRAINT IF EXISTS haircuts_service_check;
ALTER TABLE public.haircuts ADD CONSTRAINT haircuts_service_check CHECK (service IN ('corte', 'sobrancelha'));

-- O cartão do cliente só mostra cortes (sobrancelha não carimba)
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
      WHERE h.client_id = c.id AND h.service = 'corte'
    ), '[]'::json)
  )
  FROM public.clients c
  LEFT JOIN public.loyalty_settings s ON s.user_id = c.user_id
  WHERE length(p_token) >= 12 AND c.card_token = p_token;
$$;

REVOKE ALL ON FUNCTION public.get_loyalty_card(TEXT) FROM public;
GRANT EXECUTE ON FUNCTION public.get_loyalty_card(TEXT) TO anon, authenticated;
