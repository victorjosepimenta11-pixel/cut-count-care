import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app/AppShell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { RegisterCutDialog } from "@/components/app/RegisterCutDialog";
import { ArrowLeft, Phone, Gift, CheckCircle2, Trash2, Copy, ExternalLink, RefreshCw, Pencil } from "lucide-react";
import { toast } from "sonner";
import {
  brl,
  isHaircut,
  cardLink,
  cardProgress,
  cardSerial,
  newCardToken,
  stampDates,
  useLoyaltySettings,
  waCardLink,
} from "@/lib/fidelity";
import { PunchCard, WhatsIcon } from "@/components/card/LoyaltyCard";

export const Route = createFileRoute("/clientes/$id")({
  component: ClientDetailPage,
});

function ClientDetailPage() {
  const { id } = Route.useParams();
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();

  useEffect(() => {
    if (!loading && !user) navigate({ to: "/login" });
  }, [user, loading, navigate]);

  const { data: client } = useQuery({
    queryKey: ["client", id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from("clients").select("*").eq("id", id).single();
      if (error) throw error;
      return data;
    },
  });

  const { data: cuts = [] } = useQuery({
    queryKey: ["client-cuts", id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("haircuts")
        .select("*")
        .eq("client_id", id)
        .order("cut_date", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const togglePaid = useMutation({
    mutationFn: async ({ cutId, paid }: { cutId: string; paid: boolean }) => {
      const { error } = await supabase.from("haircuts").update({ is_paid: paid }).eq("id", cutId);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries(),
  });

  const removeCut = useMutation({
    mutationFn: async (cutId: string) => {
      const { error } = await supabase.from("haircuts").delete().eq("id", cutId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Corte removido");
      qc.invalidateQueries();
    },
  });

  const settings = useLoyaltySettings(user?.id);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: "", phone: "", notes: "" });

  const redeem = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Não autenticado");
      const { error } = await supabase.from("haircuts").insert({
        user_id: user.id,
        client_id: id,
        cut_date: new Date().toISOString(),
        price: 0,
        is_courtesy: true,
        is_paid: true,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(`${settings.reward} usado. Cartão novo começando.`);
      qc.invalidateQueries();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const regenerate = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("clients").update({ card_token: newCardToken() }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Link novo gerado. O antigo parou de funcionar.");
      qc.invalidateQueries({ queryKey: ["client", id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const updateClient = useMutation({
    mutationFn: async () => {
      if (!form.name.trim()) throw new Error("Informe o nome");
      const { error } = await supabase
        .from("clients")
        .update({ name: form.name.trim(), phone: form.phone.trim() || null, notes: form.notes.trim() || null })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Dados salvos");
      setEditing(false);
      qc.invalidateQueries();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // anima o carimbo novo quando um corte acabou de ser registrado
  const lastCount = useRef<number | null>(null);
  const [animate, setAnimate] = useState(false);
  useEffect(() => {
    const n = cuts.filter((c) => isHaircut(c) && !c.is_courtesy).length;
    if (lastCount.current !== null && n > lastCount.current) setAnimate(true);
    lastCount.current = n;
  }, [cuts]);

  const removeClient = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("clients").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Cliente removido");
      navigate({ to: "/clientes" });
    },
  });

  if (loading || !user || !client) return null;

  const p = cardProgress(cuts, settings.stampsNeeded);
  const dates = stampDates(cuts, p);
  const link = cardLink(client.card_token);
  const waHref = waCardLink(client, p, settings);
  const totalSpent = cuts.filter((c) => c.is_paid && !c.is_courtesy).reduce((s, c) => s + Number(c.price), 0);
  const pending = cuts.filter((c) => !c.is_paid && !c.is_courtesy).reduce((s, c) => s + Number(c.price), 0);

  return (
    <AppShell>
      <div className="space-y-6">
        <Link to="/clientes" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Voltar
        </Link>

        <Card className="p-6 bg-gradient-to-br from-primary/10 to-card border-primary/20">
          <div className="flex items-start gap-4">
            <div className="h-16 w-16 rounded-full bg-primary text-primary-foreground grid place-items-center font-display font-bold text-2xl shadow-lg shadow-primary/30">
              {client.name.charAt(0).toUpperCase()}
            </div>
            <div className="flex-1">
              <h1 className="font-display text-3xl font-bold">{client.name}</h1>
              {client.phone && (
                <a
                  href={`https://wa.me/${client.phone.replace(/\D/g, "")}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-primary mt-1"
                >
                  <Phone className="h-4 w-4" /> {client.phone}
                </a>
              )}
              {client.notes && <p className="text-sm text-muted-foreground mt-2">{client.notes}</p>}
            </div>
          </div>

        </Card>

        <div className="py-2">
          <PunchCard
            key={animate ? "live" : "still"}
            shopName={settings.shopName}
            reward={settings.reward}
            clientName={client.name}
            serial={cardSerial(client.id)}
            p={p}
            dates={dates}
            animate={animate}
          />
        </div>

        {p.available > 0 && (
          <Button
            size="lg"
            variant="outline"
            className="w-full h-14 text-base border-warning/50 text-warning hover:bg-warning/10 hover:text-warning"
            disabled={redeem.isPending}
            onClick={() => {
              if (confirm(`Registrar o ${settings.reward} hoje?`)) redeem.mutate();
            }}
          >
            <Gift className="h-5 w-5 mr-2" /> Usar {settings.reward}
            {p.available > 1 ? ` (${p.available} acumulados)` : ""}
          </Button>
        )}

        <div className="grid grid-cols-3 gap-3">
          <Card className="p-4">
            <p className="text-xs text-muted-foreground uppercase">Total cortes</p>
            <p className="font-display text-2xl font-bold mt-1">{cuts.filter(isHaircut).length}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-muted-foreground uppercase">Pago</p>
            <p className="font-display text-2xl font-bold mt-1">{brl(totalSpent)}</p>
          </Card>
          <Card className="p-4 bg-warning/10 border-warning/30">
            <p className="text-xs text-muted-foreground uppercase">Pendente</p>
            <p className="font-display text-2xl font-bold mt-1 text-warning">{brl(pending)}</p>
          </Card>
        </div>

        <RegisterCutDialog
          defaultClientId={id}
          trigger={<Button size="lg" className="w-full h-14 text-base">Registrar corte para {client.name.split(" ")[0]}</Button>}
        />

        <Card className="p-5 space-y-3">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-display text-xl font-bold">Mandar o cartão</h2>
            <span className="text-xs uppercase tracking-widest text-muted-foreground">sem senha</span>
          </div>
          <p className="text-sm text-muted-foreground">O cliente abre no celular e vê os carimbos e quantos cortes faltam.</p>
          <p className="rounded-md bg-muted px-3 py-2 font-mono text-xs break-all">{link}</p>
          <div className="flex flex-wrap gap-2">
            {waHref ? (
              <Button asChild className="bg-[#1f8a4c] text-white hover:bg-[#1f8a4c]/90">
                <a href={waHref} target="_blank" rel="noreferrer">
                  <WhatsIcon /> Enviar no WhatsApp
                </a>
              </Button>
            ) : (
              <span className="text-xs text-muted-foreground self-center">Coloque o WhatsApp do cliente para enviar direto.</span>
            )}
            <Button
              variant="outline"
              onClick={async () => {
                await navigator.clipboard.writeText(link);
                toast.success("Link copiado");
              }}
            >
              <Copy className="h-4 w-4" /> Copiar link
            </Button>
            <Button variant="outline" asChild>
              <a href={link} target="_blank" rel="noreferrer">
                <ExternalLink className="h-4 w-4" /> Ver como o cliente
              </a>
            </Button>
          </div>
        </Card>

        <div>
          <h2 className="font-display text-xl font-bold mb-3">Histórico</h2>
          <div className="space-y-2">
            {cuts.length === 0 && (
              <Card className="p-6 text-center text-sm text-muted-foreground">Nenhum corte ainda.</Card>
            )}
            {cuts.map((c) => (
              <Card key={c.id} className="p-4 flex items-center gap-3">
                <div className="flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-medium">
                      {new Date(c.cut_date).toLocaleDateString("pt-BR", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })}
                    </p>
                    {c.service === "sobrancelha" && (
                      <Badge variant="outline" className="border-primary/40 text-primary">Sobrancelha</Badge>
                    )}
                    {c.is_courtesy ? (
                      <Badge className="bg-warning/20 text-warning border-warning/40 hover:bg-warning/20">
                        <Gift className="h-3 w-3 mr-1" /> Cortesia
                      </Badge>
                    ) : c.is_paid ? (
                      <Badge className="bg-success/20 text-success border-success/40 hover:bg-success/20">
                        <CheckCircle2 className="h-3 w-3 mr-1" /> Pago
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="border-warning/40 text-warning">
                        Pendente
                      </Badge>
                    )}
                  </div>
                  {!c.is_courtesy && (
                    <p className="text-sm text-muted-foreground mt-1">{brl(Number(c.price))}</p>
                  )}
                </div>
                {!c.is_courtesy && !c.is_paid && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => togglePaid.mutate({ cutId: c.id, paid: true })}
                  >
                    Marcar pago
                  </Button>
                )}
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => {
                    if (confirm("Remover este corte?")) removeCut.mutate(c.id);
                  }}
                >
                  <Trash2 className="h-4 w-4 text-muted-foreground" />
                </Button>
              </Card>
            ))}
          </div>
        </div>

        <Card className="p-5">
          {editing ? (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Nome</Label>
                <Input className="h-11" maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label>Telefone (WhatsApp)</Label>
                <Input className="h-11" inputMode="tel" maxLength={30} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label>Observações</Label>
                <Textarea rows={3} maxLength={500} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
              </div>
              <div className="flex gap-2">
                <Button disabled={updateClient.isPending} onClick={() => updateClient.mutate()}>Salvar</Button>
                <Button variant="ghost" onClick={() => setEditing(false)}>Cancelar</Button>
              </div>
            </div>
          ) : (
            <Button
              variant="ghost"
              className="w-full justify-start"
              onClick={() => {
                setForm({ name: client.name, phone: client.phone ?? "", notes: client.notes ?? "" });
                setEditing(true);
              }}
            >
              <Pencil className="h-4 w-4 mr-2" /> Editar dados do cliente
            </Button>
          )}
        </Card>

        <div className="pt-4 border-t border-border flex flex-wrap gap-2">
          <Button
            variant="ghost"
            disabled={regenerate.isPending}
            onClick={() => {
              if (confirm("Gerar link novo? O link antigo para de funcionar.")) regenerate.mutate();
            }}
          >
            <RefreshCw className="h-4 w-4 mr-2" /> Gerar link novo
          </Button>
          <Button
            variant="ghost"
            className="text-destructive hover:text-destructive"
            onClick={() => {
              if (confirm("Remover este cliente e todo o seu histórico?")) removeClient.mutate();
            }}
          >
            <Trash2 className="h-4 w-4 mr-2" /> Excluir cliente
          </Button>
        </div>
      </div>
    </AppShell>
  );
}
