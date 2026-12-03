import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { toast } from "sonner";
import { useLoyaltySettings } from "@/lib/fidelity";

export const Route = createFileRoute("/ajustes")({
  head: () => ({ meta: [{ title: "Ajustes — Darlan Barbearia" }] }),
  component: AjustesPage,
});

function AjustesPage() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const s = useLoyaltySettings(user?.id);
  const [form, setForm] = useState(s);

  useEffect(() => {
    if (!loading && !user) navigate({ to: "/login" });
  }, [user, loading, navigate]);

  useEffect(() => setForm(s), [s]);

  const save = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Não autenticado");
      const needed = Math.round(Number(form.stampsNeeded));
      const { error } = await supabase.from("loyalty_settings").upsert({
        user_id: user.id,
        shop_name: form.shopName.trim().slice(0, 60) || "Darlan Barbearia",
        stamps_needed: needed >= 2 && needed <= 30 ? needed : 10,
        reward: form.reward.trim().slice(0, 60) || "1 corte grátis",
        shop_phone: form.shopPhone.trim().slice(0, 30) || null,
        updated_at: new Date().toISOString(),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Regras salvas");
      qc.invalidateQueries({ queryKey: ["loyalty-settings"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (loading || !user) return null;

  return (
    <AppShell>
      <div className="space-y-5 max-w-xl">
        <div>
          <h1 className="font-display text-3xl md:text-4xl font-bold">Ajustes</h1>
          <p className="text-muted-foreground text-sm mt-1">Regras do cartão fidelidade</p>
        </div>

        <Card className="p-6 space-y-4">
          <div className="space-y-2">
            <Label>Nome da barbearia</Label>
            <Input className="h-11" maxLength={60} value={form.shopName} onChange={(e) => setForm({ ...form, shopName: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Carimbos para ganhar</Label>
              <Input
                className="h-11"
                type="number"
                min={2}
                max={30}
                value={form.stampsNeeded}
                onChange={(e) => setForm({ ...form, stampsNeeded: Number(e.target.value) })}
              />
            </div>
            <div className="space-y-2">
              <Label>Prêmio</Label>
              <Input className="h-11" maxLength={60} value={form.reward} onChange={(e) => setForm({ ...form, reward: e.target.value })} />
            </div>
          </div>
          <div className="space-y-2">
            <Label>WhatsApp da barbearia</Label>
            <Input
              className="h-11"
              inputMode="tel"
              maxLength={30}
              placeholder="(62) 99999-9999"
              value={form.shopPhone}
              onChange={(e) => setForm({ ...form, shopPhone: e.target.value })}
            />
            <p className="text-xs text-muted-foreground">Aparece no botão “Agendar meu horário” do cartão do cliente.</p>
          </div>
          <p className="text-xs text-muted-foreground">Mudar a quantidade de carimbos recalcula o cartão de todo mundo a partir do histórico.</p>
          <Button size="lg" className="w-full h-12" disabled={save.isPending} onClick={() => save.mutate()}>
            Salvar regras
          </Button>
        </Card>
      </div>
    </AppShell>
  );
}
