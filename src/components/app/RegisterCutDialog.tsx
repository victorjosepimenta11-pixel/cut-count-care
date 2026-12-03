import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { ChevronsUpDown, Scissors, Gift, CalendarDays } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { cardProgress, brl, onlyDigits, useLoyaltySettings, waCardLink } from "@/lib/fidelity";
import { Eye } from "lucide-react";
import type { Tables } from "@/integrations/supabase/types";

type Client = Tables<"clients">;

export function RegisterCutDialog({
  trigger,
  defaultClientId,
}: {
  trigger?: React.ReactNode;
  defaultClientId?: string;
}) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [clientId, setClientId] = useState<string | undefined>(defaultClientId);
  const [price, setPrice] = useState("40");
  const [paid, setPaid] = useState(true);
  const [courtesy, setCourtesy] = useState(false);
  const [service, setService] = useState<"corte" | "sobrancelha">("corte");
  const brow = service === "sobrancelha";
  const [pickerOpen, setPickerOpen] = useState(false);
  const [cutDate, setCutDate] = useState<Date>(() => new Date());
  const [datePickerOpen, setDatePickerOpen] = useState(false);

  const handleOpenChange = (next: boolean) => {
    // Always start from today when the dialog opens
    if (next) {
      setCutDate(new Date());
      setService("corte");
    }
    setOpen(next);
  };

  const { data: clients = [] } = useQuery({
    queryKey: ["clients", user?.id],
    enabled: !!user && open,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("clients")
        .select("*")
        .order("name");
      if (error) throw error;
      return data as Client[];
    },
  });

  const { data: clientCuts = [] } = useQuery({
    queryKey: ["client-cuts", clientId],
    enabled: !!clientId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("haircuts")
        .select("*")
        .eq("client_id", clientId!)
        .order("cut_date", { ascending: true });
      if (error) throw error;
      return data;
    },
  });

  const settings = useLoyaltySettings(user?.id);
  const progress = cardProgress(clientCuts, settings.stampsNeeded);
  const selected = clients.find((c) => c.id === clientId);
  const [phone, setPhone] = useState("");

  // ao escolher o cliente (ou abrir a janela), puxa o telefone que já está na ficha
  useEffect(() => {
    if (open) setPhone(selected?.phone ?? "");
  }, [open, selected?.id, selected?.phone]);

  const mutation = useMutation({
    mutationFn: async () => {
      if (!user || !clientId) throw new Error("Selecione um cliente");
      // Keep the current time of day, only swapping the chosen day
      const now = new Date();
      const when = new Date(
        cutDate.getFullYear(),
        cutDate.getMonth(),
        cutDate.getDate(),
        now.getHours(),
        now.getMinutes(),
        now.getSeconds(),
      );
      if (when.getTime() > now.getTime()) throw new Error("A data do corte não pode ser futura");
      const digits = onlyDigits(phone);
      if (digits.length < 10) throw new Error("Coloque o WhatsApp do cliente com DDD");
      const newPhone = phone.trim();
      if (newPhone !== (selected?.phone ?? "")) {
        const { error: phoneError } = await supabase.from("clients").update({ phone: newPhone }).eq("id", clientId);
        if (phoneError) throw phoneError;
      }
      const { error } = await supabase.from("haircuts").insert({
        user_id: user.id,
        client_id: clientId,
        cut_date: when.toISOString(),
        price: courtesy ? 0 : Number(price.replace(",", ".")) || 0,
        is_courtesy: courtesy,
        is_paid: courtesy ? true : paid,
        service,
      });
      if (error) throw error;
      // status do cartão já contando este corte, para a mensagem do WhatsApp
      const after = cardProgress([...clientCuts, { cut_date: when.toISOString(), is_courtesy: courtesy, service }], settings.stampsNeeded);
      const name = selected?.name ?? "";
      return {
        name,
        after,
        wa: selected ? waCardLink({ name, phone: newPhone, card_token: selected.card_token }, after, settings) : "",
      };
    },
    onSuccess: ({ name, after, wa }) => {
      toast.success(brow ? "Sobrancelha registrada!" : courtesy ? "Cortesia registrada! 🎁" : "Corte registrado!", {
        description: brow
          ? `${name}: não conta no cartão fidelidade`
          : after.available > 0 ? `${name}: ${settings.reward} liberado!` : `${name}: ${after.filled}/${settings.stampsNeeded} carimbos`,
        duration: 10000,
        action: wa ? { label: "Avisar no WhatsApp", onClick: () => window.open(wa, "_blank", "noopener") } : undefined,
      });
      qc.invalidateQueries();
      setOpen(false);
      setCourtesy(false);
      setPaid(true);
      setPrice("40");
      setService("corte");
      setCutDate(new Date());
      if (!defaultClientId) setClientId(undefined);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="lg" className="gap-2">
            <Scissors className="h-5 w-5" /> Registrar corte
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Novo corte</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {!defaultClientId && (
            <div className="space-y-2">
              <Label>Cliente</Label>
              <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" role="combobox" className="w-full justify-between h-12">
                    {selected ? selected.name : "Selecione um cliente"}
                    <ChevronsUpDown className="h-4 w-4 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="p-0 w-[--radix-popover-trigger-width]">
                  <Command>
                    <CommandInput placeholder="Buscar cliente..." />
                    <CommandList>
                      <CommandEmpty>Nenhum cliente encontrado.</CommandEmpty>
                      <CommandGroup>
                        {clients.map((c) => (
                          <CommandItem
                            key={c.id}
                            value={c.name}
                            onSelect={() => {
                              setClientId(c.id);
                              setPickerOpen(false);
                            }}
                          >
                            {c.name}
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>
          )}

          {clientId && (
            <div className="rounded-lg bg-accent/40 p-3 text-sm">
              {progress.available > 0 ? (
                <p className="flex items-center gap-2 text-warning">
                  <Gift className="h-4 w-4" /> {settings.reward} liberado{progress.available > 1 ? ` (${progress.available} acumulados)` : ""}. Use a opção Cortesia.
                </p>
              ) : (
                <p className="text-muted-foreground">
                  Cartão fidelidade: <span className="text-foreground font-semibold">{progress.filled}/{settings.stampsNeeded}</span> · faltam {progress.remaining}
                </p>
              )}
            </div>
          )}

          {clientId && (
            <div className="space-y-2">
              <Label>WhatsApp do cliente *</Label>
              <Input
                inputMode="tel"
                maxLength={30}
                placeholder="(62) 99999-9999"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="h-12"
              />
              <p className="text-xs text-muted-foreground">
                {selected?.phone ? "Confira se está certo." : "Esse cliente ainda não tem telefone. Ele fica salvo na ficha."} É para onde vai o cartão fidelidade.
              </p>
            </div>
          )}

          <div className="space-y-2">
            <Label>Serviço</Label>
            <div className="grid grid-cols-2 gap-2">
              {([
                ["corte", "Corte", Scissors],
                ["sobrancelha", "Só sobrancelha", Eye],
              ] as const).map(([value, label, Icon]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => {
                    setService(value);
                    if (value === "sobrancelha") {
                      setCourtesy(false);
                      if (price === "40") setPrice("");
                    } else if (!price) setPrice("40");
                  }}
                  className={`h-12 rounded-md border text-sm font-medium inline-flex items-center justify-center gap-2 transition ${
                    service === value ? "border-primary bg-primary/15 text-primary" : "border-border hover:bg-accent"
                  }`}
                >
                  <Icon className="h-4 w-4" /> {label}
                </button>
              ))}
            </div>
            {brow && <p className="text-xs text-muted-foreground">Entra no faturamento, mas não carimba o cartão fidelidade.</p>}
          </div>

          <div className="space-y-2">
            <Label>Data do {brow ? "serviço" : "corte"}</Label>
            <Popover open={datePickerOpen} onOpenChange={setDatePickerOpen}>
              <PopoverTrigger asChild>
                <Button variant="outline" className="w-full justify-between h-12 font-normal">
                  {format(cutDate, "dd/MM/yyyy")}
                  <CalendarDays className="h-4 w-4 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                  mode="single"
                  locale={ptBR}
                  selected={cutDate}
                  defaultMonth={cutDate}
                  endMonth={new Date()}
                  disabled={{ after: new Date() }}
                  onSelect={(d) => {
                    if (!d) return;
                    setCutDate(d);
                    setDatePickerOpen(false);
                  }}
                />
              </PopoverContent>
            </Popover>
          </div>

          {!brow && (
          <div className="flex items-center justify-between rounded-lg border border-border p-3">
            <div>
              <Label className="text-base">Cortesia</Label>
              <p className="text-xs text-muted-foreground">Corte gratuito de fidelidade</p>
            </div>
            <Switch checked={courtesy} onCheckedChange={setCourtesy} />
          </div>
          )}

          {!courtesy && (
            <>
              <div className="space-y-2">
                <Label>Valor (R$)</Label>
                <Input
                  inputMode="decimal"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  className="h-12 text-lg"
                />
              </div>
              <div className="flex items-center justify-between rounded-lg border border-border p-3">
                <div>
                  <Label className="text-base">Já foi pago</Label>
                  <p className="text-xs text-muted-foreground">{paid ? "Pago" : `Pendente · ${brl(Number(price.replace(",", ".")) || 0)}`}</p>
                </div>
                <Switch checked={paid} onCheckedChange={setPaid} />
              </div>
            </>
          )}
        </div>

        <DialogFooter>
          <Button
            size="lg"
            className="w-full h-12 text-base"
            disabled={!clientId || onlyDigits(phone).length < 10 || mutation.isPending}
            onClick={() => mutation.mutate()}
          >
            {brow ? <Eye className="h-5 w-5 mr-2" /> : <Scissors className="h-5 w-5 mr-2" />}
            {brow ? "Registrar sobrancelha" : "Registrar corte"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
