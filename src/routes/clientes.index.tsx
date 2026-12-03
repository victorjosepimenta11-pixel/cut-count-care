import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Plus, Search, Gift, Scissors } from "lucide-react";
import { toast } from "sonner";
import { brl, cardProgress, isHaircut, useLoyaltySettings, waCardLink } from "@/lib/fidelity";
import { WhatsIcon } from "@/components/card/LoyaltyCard";

export const Route = createFileRoute("/clientes/")({
  head: () => ({ meta: [{ title: "Clientes — Darlan Barbearia" }] }),
  component: ClientsPage,
});

function ClientsPage() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [justStamped, setJustStamped] = useState<string | null>(null);
  const settings = useLoyaltySettings(user?.id);

  useEffect(() => {
    if (!loading && !user) navigate({ to: "/login" });
  }, [user, loading, navigate]);

  const { data: clients = [] } = useQuery({
    queryKey: ["clients", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from("clients").select("*").order("name");
      if (error) throw error;
      return data;
    },
  });

  const { data: cuts = [] } = useQuery({
    queryKey: ["all-cuts", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from("haircuts").select("*");
      if (error) throw error;
      return data;
    },
  });

  const enriched = useMemo(() => {
    return clients.map((c) => {
      const my = cuts.filter((h) => h.client_id === c.id);
      const fp = cardProgress(my, settings.stampsNeeded);
      const pending = my.filter((h) => !h.is_paid && !h.is_courtesy).reduce((s, h) => s + Number(h.price), 0);
      return { ...c, totalCuts: my.filter(isHaircut).length, fp, pending };
    });
  }, [clients, cuts, settings.stampsNeeded]);

  const term = search.toLowerCase();
  const digits = search.replace(/\D/g, "");
  const filtered = enriched.filter(
    (c) => c.name.toLowerCase().includes(term) || (!!digits && (c.phone ?? "").replace(/\D/g, "").includes(digits)),
  );

  // +1: carimba o corte de hoje com o último valor do cliente (ou R$ 40), já pago
  const stamp = useMutation({
    mutationFn: async (clientId: string) => {
      if (!user) throw new Error("Não autenticado");
      const last = cuts
        .filter((h) => h.client_id === clientId && !h.is_courtesy && isHaircut(h))
        .sort((a, b) => b.cut_date.localeCompare(a.cut_date))[0];
      const { data, error } = await supabase
        .from("haircuts")
        .insert({
          user_id: user.id,
          client_id: clientId,
          cut_date: new Date().toISOString(),
          price: last ? Number(last.price) : 40,
          is_courtesy: false,
          is_paid: true,
        })
        .select("id")
        .single();
      if (error) throw error;
      return { clientId, cutId: data.id };
    },
    onSuccess: async ({ clientId, cutId }) => {
      await qc.invalidateQueries();
      setJustStamped(clientId);
      const c = enriched.find((x) => x.id === clientId);
      const my = [...cuts.filter((h) => h.client_id === clientId), { cut_date: new Date().toISOString(), is_courtesy: false }];
      const fp = cardProgress(my, settings.stampsNeeded);
      const wa = c ? waCardLink(c, fp, settings) : "";
      toast.success(`Carimbado: ${c?.name ?? "cliente"}`, {
        description: fp.available > 0 ? `${settings.reward} liberado!` : `${fp.filled}/${settings.stampsNeeded} carimbos`,
        duration: 8000,
        action: {
          label: "Desfazer",
          onClick: async () => {
            const { error } = await supabase.from("haircuts").delete().eq("id", cutId);
            if (error) return toast.error(error.message);
            toast("Carimbo desfeito.");
            setJustStamped(null);
            qc.invalidateQueries();
          },
        },
        cancel: wa
          ? { label: "Avisar no WhatsApp", onClick: () => window.open(wa, "_blank", "noopener") }
          : undefined,
      });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const create = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Não autenticado");
      if (!name.trim()) throw new Error("Informe o nome");
      if (phone.replace(/\D/g, "").length < 10) throw new Error("Coloque o WhatsApp do cliente com DDD");
      const { error } = await supabase
        .from("clients")
        .insert({ user_id: user.id, name: name.trim(), phone: phone.trim(), notes: notes || null });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Cliente cadastrado!");
      qc.invalidateQueries({ queryKey: ["clients"] });
      setOpen(false);
      setName("");
      setPhone("");
      setNotes("");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (loading || !user) return null;

  return (
    <AppShell>
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-3xl md:text-4xl font-bold">Clientes</h1>
            <p className="text-muted-foreground text-sm mt-1">{clients.length} cadastrado(s)</p>
          </div>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button size="lg" className="gap-2">
                <Plus className="h-5 w-5" /> Novo
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle className="font-display text-2xl">Novo cliente</DialogTitle>
              </DialogHeader>
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Nome completo *</Label>
                  <Input value={name} onChange={(e) => setName(e.target.value)} className="h-11" />
                </div>
                <div className="space-y-2">
                  <Label>Telefone (WhatsApp) *</Label>
                  <Input value={phone} onChange={(e) => setPhone(e.target.value)} className="h-11" placeholder="(11) 9 9999-9999" />
                </div>
                <div className="space-y-2">
                  <Label>Observações</Label>
                  <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} />
                </div>
              </div>
              <DialogFooter>
                <Button className="w-full h-11" disabled={create.isPending} onClick={() => create.mutate()}>
                  Cadastrar
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Buscar por nome ou telefone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-10 h-12"
          />
        </div>

        <div className="space-y-3">
          {filtered.length === 0 && (
            <Card className="p-10 text-center text-muted-foreground">
              Nenhum cliente {search ? "encontrado" : "cadastrado ainda"}.
            </Card>
          )}
          {filtered.map((c) => {
            const wa = waCardLink(c, c.fp, settings);
            const isNew = c.id === justStamped;
            return (
              <Card key={c.id} className={`p-4 transition-colors hover:border-primary/50 ${isNew ? "border-primary/60" : ""}`}>
                <div className="flex items-center gap-3">
                  <Link to="/clientes/$id" params={{ id: c.id }} className="flex flex-1 min-w-0 items-center gap-4 group">
                    <div className="h-12 w-12 shrink-0 rounded-full bg-accent grid place-items-center font-display font-bold text-lg">
                      {c.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="font-semibold truncate group-hover:text-primary transition-colors">{c.name}</p>
                        {c.fp.available > 0 && (
                          <span className="inline-flex shrink-0 items-center gap-1 text-xs bg-warning/20 text-warning px-2 py-0.5 rounded-full">
                            <Gift className="h-3 w-3" /> {c.fp.available > 1 ? `${c.fp.available} grátis` : "Grátis"}
                          </span>
                        )}
                      </div>
                      <span className="lc-punches mt-2" aria-label={`${c.fp.filled} de ${settings.stampsNeeded}`}>
                        {Array.from({ length: settings.stampsNeeded }, (_, i) => (
                          <i
                            key={i}
                            className={`${i < c.fp.filled ? "on" : ""}${i === settings.stampsNeeded - 1 ? " prize" : ""}${isNew && i === c.fp.filled - 1 ? " new" : ""}`}
                          />
                        ))}
                      </span>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5">
                        <span className="text-xs text-muted-foreground">
                          {c.fp.filled}/{settings.stampsNeeded}
                        </span>
                        <span className="text-xs text-muted-foreground">·</span>
                        <span className="text-xs text-muted-foreground">{c.totalCuts} cortes</span>
                        {c.pending > 0 && (
                          <span className="text-xs font-semibold text-warning">{brl(c.pending)} pendente</span>
                        )}
                      </div>
                    </div>
                  </Link>
                  {wa && (
                    <a
                      href={wa}
                      target="_blank"
                      rel="noreferrer"
                      title={`Mandar o cartão para ${c.name} no WhatsApp`}
                      aria-label={`WhatsApp de ${c.name}`}
                      className="h-12 w-12 shrink-0 grid place-items-center rounded-full border border-border text-[#3ecf7a] hover:bg-accent transition"
                    >
                      <WhatsIcon size={22} />
                    </a>
                  )}
                  <button
                    type="button"
                    title={`Carimbar corte de ${c.name}`}
                    disabled={stamp.isPending}
                    onClick={() => stamp.mutate(c.id)}
                    className="h-14 w-14 shrink-0 rounded-full bg-primary text-primary-foreground grid place-items-center leading-none shadow-lg shadow-primary/25 transition active:translate-y-0.5 active:scale-95 disabled:opacity-60"
                  >
                    <span className="flex flex-col items-center">
                      <Scissors className="h-4 w-4" />
                      <b className="font-display text-base">+1</b>
                    </span>
                  </button>
                </div>
              </Card>
            );
          })}
        </div>
      </div>
    </AppShell>
  );
}
