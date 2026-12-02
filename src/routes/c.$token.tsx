import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Scissors } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PunchCard, FlipCounter, WhatsIcon } from "@/components/card/LoyaltyCard";
import { cardProgress, cardSerial, firstName, plural, stampDates, waNumber } from "@/lib/fidelity";

export const Route = createFileRoute("/c/$token")({
  head: () => ({
    meta: [
      { title: "Meu cartão fidelidade" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: CartaoCliente,
});

type CardData = {
  client_id: string;
  name: string;
  shop_name: string;
  stamps_needed: number;
  reward: string;
  shop_phone: string | null;
  cuts: { date: string; courtesy: boolean }[];
};

function CartaoCliente() {
  const { token } = Route.useParams();

  const { data, isLoading } = useQuery({
    queryKey: ["loyalty-card", token],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_loyalty_card", { p_token: token });
      if (error) throw error;
      return (data as CardData | null) ?? null;
    },
  });

  if (isLoading) return <div className="lc-page" />;

  if (!data) {
    return (
      <div className="lc-page grid place-items-center px-6 text-center">
        <div>
          <h1 className="font-display text-3xl font-bold">Cartão não encontrado</h1>
          <p className="text-muted-foreground mt-2">Esse link não vale mais. Peça um novo ao seu barbeiro.</p>
        </div>
      </div>
    );
  }

  const cuts = data.cuts.map((c) => ({ cut_date: c.date, is_courtesy: c.courtesy }));
  const p = cardProgress(cuts, data.stamps_needed);
  const dates = stampDates(cuts, p);
  const visits = [...cuts].reverse().slice(0, 12);
  const shopWa = waNumber(data.shop_phone);
  const agendar = `https://wa.me/${shopWa}?text=${encodeURIComponent(`Fala! Aqui é o ${firstName(data.name)}, queria marcar um horário.`)}`;
  const serial = cardSerial(data.client_id);

  return (
    <div className="lc-page">
      <main className="lc-wrap">
        <header className="lc-head">
          <div className="lc-logo">
            <Scissors className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="lc-shop truncate">{data.shop_name}</div>
            <span className="lc-kicker">Cartão fidelidade</span>
          </div>
        </header>

        <h1 className="lc-hello">
          Fala,<em>{firstName(data.name)}.</em>
        </h1>

        <PunchCard shopName={data.shop_name} reward={data.reward} clientName={data.name} serial={serial} p={p} dates={dates} animate />

        <div className="lc-board">
          {p.available > 0 ? (
            <>
              <span className="lc-board-label">Cartão completo</span>
              <div className="lc-board-win">
                {data.reward}
                <br />
                liberado
              </div>
              <p>
                Avise o barbeiro na próxima visita.
                {p.available > 1 && (
                  <>
                    {" "}Você tem <b>{p.available}</b> acumulados.
                  </>
                )}
              </p>
            </>
          ) : (
            <>
              <span className="lc-board-label">Faltam</span>
              <FlipCounter from={data.stamps_needed} to={p.remaining} />
              <span className="lc-board-label">
                {p.remaining === 1 ? "corte" : "cortes"} para o {data.reward}
              </span>
            </>
          )}
        </div>

        {shopWa && (
          <a
            href={agendar}
            target="_blank"
            rel="noreferrer"
            className="mt-4 flex h-14 w-full items-center justify-center gap-2 rounded-[var(--radius)] bg-primary text-base font-semibold text-primary-foreground shadow-lg shadow-primary/20 transition hover:opacity-90"
          >
            <WhatsIcon /> Agendar meu horário
          </a>
        )}

        <section className="lc-receipt">
          <div className="lc-receipt-head">
            <h2>Seus cortes</h2>
            <p>
              {data.shop_name} · Nº {String(serial).padStart(4, "0")}
            </p>
          </div>
          {visits.length === 0 ? (
            <p className="lc-empty">Nenhum corte ainda.</p>
          ) : (
            <ul className="lc-lines">
              {visits.map((v, i) => (
                <li key={i} className="lc-line">
                  <span>{new Date(v.cut_date).toLocaleDateString("pt-BR")}</span>
                  <span className="lead" />
                  <span className={v.is_courtesy ? "free" : ""}>{v.is_courtesy ? "★ GRÁTIS" : "CORTE"}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="lc-total">
            <span>Total</span>
            <span>{plural(p.totalCuts, "visita", "visitas")}</span>
          </div>
        </section>

        <p className="lc-foot">Salve esta página na tela inicial do celular para acompanhar seu cartão.</p>
      </main>
    </div>
  );
}
