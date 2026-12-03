import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

export type Haircut = Tables<"haircuts">;

/** Regras do cartão fidelidade (tela Ajustes). */
export type LoyaltySettings = {
  shopName: string;
  stampsNeeded: number;
  reward: string;
  shopPhone: string;
};

export const DEFAULT_SETTINGS: LoyaltySettings = {
  shopName: "Darlan Barbearia",
  stampsNeeded: 10,
  reward: "1 corte grátis",
  shopPhone: "",
};

export function settingsFromRow(row: Tables<"loyalty_settings"> | null | undefined): LoyaltySettings {
  if (!row) return DEFAULT_SETTINGS;
  return {
    shopName: row.shop_name || DEFAULT_SETTINGS.shopName,
    stampsNeeded: row.stamps_needed || DEFAULT_SETTINGS.stampsNeeded,
    reward: row.reward || DEFAULT_SETTINGS.reward,
    shopPhone: row.shop_phone ?? "",
  };
}

/** Lê as regras do barbeiro logado (ou as padrão, se ainda não salvou). */
export function useLoyaltySettings(userId: string | undefined) {
  const q = useQuery({
    queryKey: ["loyalty-settings", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase.from("loyalty_settings").select("*").maybeSingle();
      if (error) throw error;
      return settingsFromRow(data);
    },
  });
  return q.data ?? DEFAULT_SETTINGS;
}

export type Progress = {
  needed: number;
  filled: number; // carimbos desenhados no cartão
  remaining: number; // quantos cortes faltam para o próximo prêmio
  available: number; // prêmios liberados e ainda não usados
  totalCuts: number;
};

/** Mesma conta do cartão fidelidade: cada N cortes libera 1 prêmio; usar o prêmio (cortesia) não conta carimbo. */
export function progress(cortes: number, gratis: number, needed: number): Progress {
  const earned = Math.floor(cortes / needed);
  const available = Math.max(0, earned - gratis);
  const current = cortes % needed;
  const full = current === 0 && available > 0;
  return {
    needed,
    filled: full ? needed : current,
    remaining: needed - current,
    available,
    totalCuts: cortes + gratis,
  };
}

type CutLike = { cut_date: string; is_courtesy: boolean; service?: string };

/** Sobrancelha entra no faturamento, mas não é corte e não carimba o cartão. */
export const isHaircut = (c: { service?: string }) => c.service !== "sobrancelha";

export function cardProgress(all: CutLike[], needed: number) {
  const cuts = all.filter(isHaircut);
  const cortes = cuts.filter((c) => !c.is_courtesy).length;
  return progress(cortes, cuts.length - cortes, needed);
}

/** Datas (ISO) dos carimbos que aparecem no cartão agora, em ordem. */
export function stampDates(cuts: CutLike[], p: Progress) {
  if (!p.filled) return [];
  return cuts
    .filter((c) => isHaircut(c) && !c.is_courtesy)
    .map((c) => c.cut_date)
    .sort()
    .slice(-p.filled);
}

export function brl(value: number) {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function onlyDigits(s: string) {
  return s.replace(/\D/g, "");
}

/** Número para wa.me: acrescenta 55 em números brasileiros de 10 ou 11 dígitos. */
export function waNumber(phone: string | null | undefined) {
  const d = onlyDigits(phone || "");
  if (!d) return "";
  if (d.length === 10 || d.length === 11) return `55${d}`;
  return d;
}

export function firstName(name: string) {
  const first = name.trim().split(/\s+/)[0] || name;
  return first.charAt(0).toLocaleUpperCase("pt-BR") + first.slice(1);
}

export function plural(n: number, um: string, varios: string) {
  return `${n} ${n === 1 ? um : varios}`;
}

/** Número curto e fixo do cartão, tirado do id do cliente. */
export function cardSerial(id: string) {
  return parseInt(id.replace(/-/g, "").slice(0, 6), 16) % 10000;
}

export function cardLink(token: string) {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return `${origin}/c/${token}`;
}

/** Mensagem pronta para o WhatsApp do cliente: status do cartão + link. */
export function cardMessage(name: string, p: Progress, s: LoyaltySettings, link: string) {
  const status =
    p.available > 0
      ? `Seu ${s.reward} já está liberado! É só avisar na próxima visita.`
      : `Você já tem ${p.filled} de ${s.stampsNeeded} carimbos. Faltam ${plural(p.remaining, "corte", "cortes")} pro seu ${s.reward}.`;
  return `Fala, ${firstName(name)}! Esse é o seu cartão fidelidade da ${s.shopName}.\n${status}\n\nAcompanhe por aqui: ${link}`;
}

export function waCardLink(c: { name: string; phone: string | null; card_token: string }, p: Progress, s: LoyaltySettings) {
  const wa = waNumber(c.phone);
  if (!wa) return "";
  return `https://wa.me/${wa}?text=${encodeURIComponent(cardMessage(c.name, p, s, cardLink(c.card_token)))}`;
}

export function newCardToken() {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
