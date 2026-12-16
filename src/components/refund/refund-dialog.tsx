import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  MessageCircle,
  ShieldCheck,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { requestCode, submitPix, verifyCode } from "@/lib/refund/refund.functions";
import {
  PIX_KEY_LABELS,
  PIX_KEY_TYPES,
  RESEND_COOLDOWN_SECONDS,
  formatCpf,
  formatDateBR,
  formatOptionalBRL,
  validatePixKey,
  type PixKeyType,
} from "@/lib/refund/validation";
import { SITE } from "@/lib/site-config";

export type SearchHit = {
  edital: string;
  matricula: string;
  nome: string;
  cargo: string | null;
  cpf: string | null;
  documentoRg: string;
  statusIsencao: string | null;
  isExempt: boolean;
  eligibleForRefund: boolean;
  isento: boolean;
  celular: string;
  celularSecundario?: string | null;
  valorCentavos: number | null;
  status: "sem_pedido" | "solicitado" | "pago";
  protocolo: string | null;
  paidAt: string | null;
};

type Verified = {
  token: string;
  candidate: {
    edital: string;
    nome: string;
    cpf: string | null;
    documentoRg: string | null;
    matricula: string;
    celular: string;
    cargo: string | null;
    statusIsencao: string | null;
    valorCentavos: number | null;
  };
  request: { protocolo: string; pixKeyType: PixKeyType; pixKey: string } | null;
};

type Step = "result" | "code" | "pix" | "done";

const PIX_PLACEHOLDER: Record<PixKeyType, string> = {
  cpf: "000.000.000-00",
  email: "seu@email.com",
  celular: "(86) 99999-0000",
  aleatoria: "00000000-0000-0000-0000-000000000000",
};

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-4 py-2 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-right font-medium text-foreground">{value}</dd>
    </div>
  );
}

function ContactHint() {
  return (
    <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
      Não usa mais este número? Procure a prefeitura: {SITE.contato.telefone} · {SITE.contato.email}
    </p>
  );
}

export function RefundDialog({
  open,
  onOpenChange,
  query,
  hit,
  onChanged,
  onNewSearch,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  query: string;
  hit: SearchHit;
  onChanged: () => void;
  onNewSearch?: () => void;
}) {
  const [step, setStep] = useState<Step>("result");
  const [notice, setNotice] = useState<string | null>(null);
  const [sentCelular, setSentCelular] = useState<string | null>(null);
  const [usedFallback, setUsedFallback] = useState(false);
  const [code, setCode] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [verified, setVerified] = useState<Verified | null>(null);
  const [pixType, setPixType] = useState<PixKeyType>("cpf");
  const [pixKey, setPixKey] = useState("");
  const [pixKey2, setPixKey2] = useState("");
  const [declared, setDeclared] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState<{ protocolo: string; pixMasked: string } | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const requestCodeFn = useServerFn(requestCode);
  const verifyCodeFn = useServerFn(verifyCode);
  const submitPixFn = useServerFn(submitPix);

  const sendCode = useMutation({
    mutationFn: () => requestCodeFn({ data: { query, edital: hit.edital } }),
    onSuccess: (res) => {
      setNotice(null);
      if (res.ok) {
        setCode("");
        setSentCelular(res.celular);
        setUsedFallback(Boolean(res.usedFallback));
        setCooldown(RESEND_COOLDOWN_SECONDS);
        setStep("code");
        toast.success(
          res.usedFallback
            ? `Número principal sem WhatsApp. Código enviado para o número secundário ${res.celular}`
            : `Código enviado para o WhatsApp ${res.celular}`,
        );
        return;
      }
      if (res.reason === "cooldown") {
        setCooldown(res.retryInSeconds);
        setNotice(
          `Um código já foi enviado. Aguarde ${res.retryInSeconds} segundos para pedir outro.`,
        );
      } else if (res.reason === "not_whatsapp") {
        setNotice(
          res.triedFallback
            ? "Nenhum dos números cadastrados na sua inscrição possui WhatsApp ativo. Procure o atendimento da prefeitura para atualizar seu contato."
            : "O número cadastrado na sua inscrição não possui WhatsApp ativo. Procure o atendimento da prefeitura para atualizar seu contato.",
        );
      } else if (res.reason === "whatsapp_unavailable") {
        setNotice(
          "O envio do código por WhatsApp ainda não está disponível. Tente novamente mais tarde ou procure o atendimento da prefeitura.",
        );
      } else if (res.reason === "no_phone") {
        setNotice(
          "Não há celular no seu cadastro. Procure o atendimento da prefeitura para atualizar seus dados.",
        );
      } else if (res.reason === "exempt") {
        setNotice(
          "Este candidato obteve deferimento no pedido de isenção da taxa de inscrição e, portanto, não houve pagamento a restituir, não tendo direito ao reembolso.",
        );
      } else if (res.reason === "already_paid") {
        setNotice("Este reembolso já foi pago.");
      } else {
        setNotice("Inscrição não encontrada.");
      }
    },
    onError: () => setNotice("Não foi possível enviar o código agora. Tente novamente."),
  });

  const verify = useMutation({
    mutationFn: () => verifyCodeFn({ data: { query, edital: hit.edital, code } }),
    onSuccess: (res) => {
      if (res.ok) {
        setNotice(null);
        const req = res.request && res.request.status !== "pago" ? res.request : null;
        setVerified({ token: res.token, candidate: res.candidate, request: req });
        setPixType(req?.pixKeyType ?? "cpf");
        const initial = req?.pixKey ?? (res.candidate.cpf ? formatCpf(res.candidate.cpf) : "");
        setPixKey(req ? req.pixKey : initial);
        setPixKey2(req ? req.pixKey : initial);
        setDeclared(false);
        setFormError(null);
        setStep("pix");
        return;
      }
      setCode("");
      if (res.reason === "exempt") {
        setNotice(
          "Este candidato obteve deferimento no pedido de isenção da taxa de inscrição e não tem direito ao reembolso.",
        );
      } else if (res.reason === "invalid") {
        setNotice(`Código incorreto. Você ainda tem ${res.remaining} tentativa(s).`);
      } else if (res.reason === "too_many_attempts") {
        setNotice("Muitas tentativas erradas. Peça um novo código.");
      } else {
        setNotice("Este código expirou ou já foi usado. Peça um novo código.");
      }
    },
    onError: () => setNotice("Não foi possível validar o código agora. Tente novamente."),
  });

  const submit = useMutation({
    mutationFn: () => {
      if (!verified) throw new Error("sem verificação");
      return submitPixFn({
        data: {
          query,
          edital: hit.edital,
          token: verified.token,
          pixKeyType: pixType,
          pixKey,
          declaracao: true as const,
        },
      });
    },
    onSuccess: (res) => {
      if (res.ok) {
        setDone({ protocolo: res.protocolo, pixMasked: res.pixMasked });
        setStep("done");
        onChanged();
        return;
      }
      setFormError(res.error);
      if ("expired" in res && res.expired) {
        setVerified(null);
        setNotice(res.error);
        setStep("result");
      }
    },
    onError: () => setFormError("Não foi possível registrar o pedido agora. Tente novamente."),
  });

  function changeType(t: PixKeyType) {
    setPixType(t);
    setFormError(null);
    const v = t === "cpf" && verified?.candidate.cpf ? formatCpf(verified.candidate.cpf) : "";
    setPixKey(v);
    setPixKey2(v);
  }

  function onSubmitPix(e: React.FormEvent) {
    e.preventDefault();
    if (!verified) return;
    const check = validatePixKey(pixType, pixKey, verified.candidate.cpf);
    if (!check.ok) return setFormError(check.error);
    if (pixKey.trim() !== pixKey2.trim())
      return setFormError("As duas chaves digitadas são diferentes.");
    if (!declared) return setFormError("Marque a declaração de titularidade para continuar.");
    setFormError(null);
    submit.mutate();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        {step === "result" && (
          <>
            <DialogHeader>
              <DialogTitle>Inscrição encontrada</DialogTitle>
              <DialogDescription>
                Por segurança, parte dos dados fica oculta até a confirmação pelo WhatsApp.
              </DialogDescription>
            </DialogHeader>
            <dl className="divide-y rounded-lg border px-4">
              {hit.edital && <Row label="Edital" value={hit.edital} />}
              <Row label="Inscrição" value={hit.matricula} />
              <Row label="Candidato" value={hit.nome} />
              {hit.cargo && <Row label="Cargo" value={hit.cargo} />}
              {hit.cpf && <Row label="CPF" value={hit.cpf} />}
              {hit.documentoRg !== "não informado" && (
                <Row label="Documento RG" value={hit.documentoRg} />
              )}
              {!hit.isExempt && <Row label="WhatsApp do cadastro" value={hit.celular} />}
              {!hit.isExempt && hit.celularSecundario && (
                <Row label="Contato secundário" value={hit.celularSecundario} />
              )}
              {hit.statusIsencao && <Row label="Isenção" value={hit.statusIsencao} />}
              <Row
                label="Valor a devolver"
                value={
                  hit.isExempt
                    ? "Sem valor a restituir (isento)"
                    : formatOptionalBRL(hit.valorCentavos)
                }
              />
              <Row
                label="Situação"
                value={
                  hit.isExempt
                    ? "Isento / Sem direito a reembolso"
                    : hit.status === "pago"
                      ? `Pago em ${hit.paidAt ? formatDateBR(hit.paidAt) : "—"}`
                      : hit.status === "solicitado"
                        ? "Pedido recebido"
                        : "Aguardando pedido"
                }
              />
              {hit.protocolo && <Row label="Protocolo" value={hit.protocolo} />}
            </dl>

            {notice && (
              <Alert variant="destructive">
                <AlertDescription>{notice}</AlertDescription>
              </Alert>
            )}

            {hit.isExempt || !hit.eligibleForRefund ? (
              <div className="space-y-3">
                <Alert className="border-amber-500/40 bg-warning-soft">
                  <AlertTriangle className="h-4 w-4" />
                  <AlertTitle>Inscrição isenta — sem direito a reembolso</AlertTitle>
                  <AlertDescription>
                    Este candidato obteve deferimento no pedido de isenção da taxa de inscrição e,
                    portanto, não houve pagamento a restituir, não tendo direito ao reembolso.
                  </AlertDescription>
                </Alert>
                <Button
                  className="w-full"
                  size="lg"
                  onClick={() => {
                    onOpenChange(false);
                    onNewSearch?.();
                  }}
                >
                  Fazer nova consulta
                </Button>
              </div>
            ) : hit.status === "pago" ? (
              <Alert className="border-success/30 bg-success-soft">
                <CheckCircle2 className="h-4 w-4" />
                <AlertTitle>Reembolso pago</AlertTitle>
                <AlertDescription>
                  O valor foi enviado para a chave PIX informada no pedido. Em caso de dúvida,
                  procure o atendimento.
                </AlertDescription>
              </Alert>
            ) : (
              <div className="space-y-3">
                {hit.status === "solicitado" && (
                  <Alert className="bg-warning-soft">
                    <Clock className="h-4 w-4" />
                    <AlertTitle>Seu pedido está em análise</AlertTitle>
                    <AlertDescription>
                      Pagamento previsto: {SITE.prazoPagamento}. Você ainda pode corrigir a chave
                      PIX.
                    </AlertDescription>
                  </Alert>
                )}
                <Button
                  className="w-full"
                  size="lg"
                  disabled={sendCode.isPending || cooldown > 0}
                  onClick={() => sendCode.mutate()}
                >
                  {sendCode.isPending && <Loader2 className="animate-spin" />}
                  {hit.status === "solicitado"
                    ? "Corrigir chave PIX"
                    : "Receber código no WhatsApp"}
                  {cooldown > 0 ? ` (${cooldown}s)` : ""}
                </Button>
                <p className="text-center text-xs text-muted-foreground">
                  Enviaremos um código de verificação para o WhatsApp do cadastro.
                </p>
                <Button
                  variant="link"
                  className="w-full"
                  onClick={() => {
                    setNotice(null);
                    setCode("");
                    setStep("code");
                  }}
                >
                  Já recebi o código
                </Button>
                <ContactHint />
              </div>
            )}
          </>
        )}

        {step === "code" && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <MessageCircle className="h-5 w-5 text-primary" /> Digite o código
              </DialogTitle>
              <DialogDescription>
                Informe o código de 6 dígitos enviado para o WhatsApp {sentCelular ?? hit.celular}.
                Ele vale por 15 minutos.
              </DialogDescription>
            </DialogHeader>
            {usedFallback && sentCelular && (
              <Alert className="bg-warning-soft">
                <AlertDescription>
                  O número principal não possui WhatsApp ativo. O código foi enviado para o número
                  secundário cadastrado ({sentCelular}).
                </AlertDescription>
              </Alert>
            )}
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (code.length === 6) verify.mutate();
              }}
            >
              <div className="flex justify-center">
                <InputOTP
                  maxLength={6}
                  value={code}
                  onChange={setCode}
                  aria-label="Código de verificação"
                  autoFocus
                >
                  <InputOTPGroup>
                    {[0, 1, 2, 3, 4, 5].map((i) => (
                      <InputOTPSlot key={i} index={i} className="h-12 w-11 text-lg" />
                    ))}
                  </InputOTPGroup>
                </InputOTP>
              </div>
              {notice && (
                <Alert variant="destructive">
                  <AlertDescription>{notice}</AlertDescription>
                </Alert>
              )}
              <Button
                type="submit"
                className="w-full"
                size="lg"
                disabled={code.length !== 6 || verify.isPending}
              >
                {verify.isPending && <Loader2 className="animate-spin" />}
                Confirmar código
              </Button>
              <Button
                type="button"
                variant="outline"
                className="w-full"
                disabled={cooldown > 0 || sendCode.isPending}
                onClick={() => sendCode.mutate()}
              >
                {cooldown > 0 ? `Reenviar código em ${cooldown}s` : "Enviar novo código"}
              </Button>
              <ContactHint />
            </form>
          </>
        )}

        {step === "pix" && verified && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-success" /> Dados para a devolução
              </DialogTitle>
              <DialogDescription>
                Confira seus dados e informe a chave PIX de uma conta em seu nome.
              </DialogDescription>
            </DialogHeader>
            <dl className="divide-y rounded-lg border px-4">
              {verified.candidate.edital && (
                <Row label="Edital" value={verified.candidate.edital} />
              )}
              <Row label="Nome" value={verified.candidate.nome} />
              {verified.candidate.cpf && (
                <Row label="CPF" value={formatCpf(verified.candidate.cpf)} />
              )}
              {verified.candidate.documentoRg && (
                <Row label="Documento RG" value={verified.candidate.documentoRg} />
              )}
              <Row label="Matrícula" value={verified.candidate.matricula} />
              {verified.candidate.cargo && <Row label="Cargo" value={verified.candidate.cargo} />}
              {verified.candidate.statusIsencao && (
                <Row label="Isenção" value={verified.candidate.statusIsencao} />
              )}
              <Row
                label="Valor a devolver"
                value={formatOptionalBRL(verified.candidate.valorCentavos)}
              />
            </dl>
            <form className="space-y-4" onSubmit={onSubmitPix} noValidate>
              <div className="space-y-2">
                <Label htmlFor="pix-type">Tipo de chave PIX</Label>
                <Select value={pixType} onValueChange={(v) => changeType(v as PixKeyType)}>
                  <SelectTrigger id="pix-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PIX_KEY_TYPES.map((t) => (
                      <SelectItem key={t} value={t}>
                        {PIX_KEY_LABELS[t]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="pix-key">Chave PIX</Label>
                <Input
                  id="pix-key"
                  value={pixKey}
                  readOnly={pixType === "cpf" && Boolean(verified.candidate.cpf)}
                  placeholder={PIX_PLACEHOLDER[pixType]}
                  onChange={(e) => setPixKey(e.target.value)}
                  autoComplete="off"
                />
                {pixType === "cpf" && verified.candidate.cpf && (
                  <p className="text-xs text-muted-foreground">
                    A chave CPF é sempre o CPF da inscrição.
                  </p>
                )}
              </div>
              {!(pixType === "cpf" && Boolean(verified.candidate.cpf)) && (
                <div className="space-y-2">
                  <Label htmlFor="pix-key2">Repita a chave PIX</Label>
                  <Input
                    id="pix-key2"
                    value={pixKey2}
                    placeholder={PIX_PLACEHOLDER[pixType]}
                    onChange={(e) => setPixKey2(e.target.value)}
                    onPaste={(e) => e.preventDefault()}
                    autoComplete="off"
                  />
                </div>
              )}
              <div className="flex items-start gap-3 rounded-md border bg-muted/50 p-3">
                <Checkbox
                  id="declaracao"
                  checked={declared}
                  onCheckedChange={(v) => setDeclared(v === true)}
                  className="mt-0.5"
                />
                <Label htmlFor="declaracao" className="text-sm leading-snug font-normal">
                  Declaro que a chave PIX informada pertence a uma conta de minha titularidade e que
                  os dados são verdadeiros.
                </Label>
              </div>
              {formError && (
                <Alert variant="destructive">
                  <AlertDescription>{formError}</AlertDescription>
                </Alert>
              )}
              <Button type="submit" className="w-full" size="lg" disabled={submit.isPending}>
                {submit.isPending && <Loader2 className="animate-spin" />}
                {verified.request ? "Salvar nova chave PIX" : "Confirmar pedido de reembolso"}
              </Button>
            </form>
          </>
        )}

        {step === "done" && done && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-success" /> Pedido recebido
              </DialogTitle>
              <DialogDescription>
                Guarde o número do protocolo para acompanhar o pagamento.
              </DialogDescription>
            </DialogHeader>
            <div className="rounded-lg bg-success-soft p-5 text-center">
              <p className="text-xs tracking-wide text-muted-foreground uppercase">Protocolo</p>
              <p className="mt-1 text-2xl font-bold tracking-wider text-foreground">
                {done.protocolo}
              </p>
            </div>
            <dl className="divide-y rounded-lg border px-4">
              <Row label="Valor" value={formatOptionalBRL(hit.valorCentavos)} />
              <Row label="Chave PIX" value={done.pixMasked} />
              <Row label="Previsão de pagamento" value={SITE.prazoPagamento} />
            </dl>
            <Button className="w-full" onClick={() => onOpenChange(false)}>
              Concluir
            </Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
