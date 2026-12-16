import { useMutation } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  Banknote,
  Clock,
  FileSearch,
  KeyRound,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Search,
} from "lucide-react";
import { useState } from "react";

import { RefundDialog, type SearchHit } from "@/components/refund/refund-dialog";
import { LgpdNotice, SiteFooter, SplitScreen } from "@/components/site-chrome";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { searchCandidate } from "@/lib/refund/refund.functions";
import { SITE } from "@/lib/site-config";

const TITLE = "Reembolso de Inscrições — Prefeitura de Parnaíba";
const SHOW_OFFICIAL_NOTICE = false;
const DESCRIPTION =
  "Consulte sua inscrição nos processos seletivos SEDUC e SEDESC cancelados pelo Município de Parnaíba e solicite a devolução da taxa via PIX.";

// The home route ships no og:image, so serve-time hosting can inject the
// project's social preview (explicit og:image or latest screenshot).
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const STEPS = [
  {
    icon: FileSearch,
    title: "Consulte",
    text: "Informe seu CPF, RG ou número de inscrição para localizar o cadastro.",
  },
  {
    icon: MessageCircle,
    title: "Confirme pelo WhatsApp",
    text: "Enviamos um código de 6 dígitos para o WhatsApp do seu cadastro.",
  },
  {
    icon: KeyRound,
    title: "Informe a chave PIX",
    text: "Digite o código na plataforma e cadastre uma chave PIX em seu nome.",
  },
  {
    icon: Banknote,
    title: "Receba",
    text: "A prefeitura faz a devolução e você acompanha a situação por aqui.",
  },
];

const FAQ = [
  {
    q: "Quem tem direito à devolução?",
    a: `Todos os candidatos com inscrição paga nos ${SITE.concurso}, cancelados pelo ${SITE.atoCancelamento}.`,
  },
  {
    q: "Por que os seletivos foram cancelados?",
    a: `${SITE.historico} A organização dos seletivos era da ${SITE.organizadora}.`,
  },
  {
    q: "Posso indicar a conta de outra pessoa?",
    a: "Não. A chave PIX (CPF, e-mail, celular ou chave aleatória) precisa ser de uma conta em nome do próprio candidato.",
  },
  {
    q: "Não uso mais o celular do cadastro. O que faço?",
    a: "Procure o atendimento da prefeitura com um documento de identificação. A troca do número é feita apenas pela equipe.",
  },
  {
    q: "Errei a chave PIX. Posso corrigir?",
    a: "Sim, enquanto o pagamento não tiver sido feito. Consulte de novo sua inscrição e escolha “Corrigir chave PIX”.",
  },
  {
    q: "A prefeitura pede senha ou código do banco?",
    a: "Nunca. O único código usado é o de verificação enviado ao seu WhatsApp, digitado somente nesta plataforma. Não informe esse código a ninguém.",
  },
];

type CandidateChoice = {
  edital: string;
  matricula: string;
  nome: string;
  cargo: string | null;
  isExempt: boolean;
};

const EDITAL_OPTIONS = [
  { value: "todos", label: "Todos os seletivos (SEDUC e SEDESC)" },
  { value: "001/2026 (SEDUC)", label: "001/2026 (SEDUC)" },
  { value: "002/2026 (SEDESC)", label: "002/2026 (SEDESC)" },
] as const;

function Index() {
  const [query, setQuery] = useState("");
  const [selectedEdital, setSelectedEdital] = useState<string>("todos");
  const [searched, setSearched] = useState("");
  const [hit, setHit] = useState<SearchHit | null>(null);
  const [choices, setChoices] = useState<CandidateChoice[]>([]);
  const [open, setOpen] = useState(false);
  const [dialogKey, setDialogKey] = useState(0);
  const [notFound, setNotFound] = useState(false);

  const searchFn = useServerFn(searchCandidate);
  const search = useMutation({
    mutationFn: (vars: { query: string; edital?: string }) => searchFn({ data: vars }),
    onSuccess: (res, vars) => {
      if (!res.found) {
        setHit(null);
        if (res.multiple) {
          setNotFound(false);
          setSearched(vars.query);
          setChoices(res.choices);
          return;
        }
        setChoices([]);
        setNotFound(true);
        return;
      }
      setNotFound(false);
      setChoices([]);
      setSearched(vars.query);
      setHit(res);
    },
  });

  function runSearch(q: string, edital?: string) {
    setNotFound(false);
    setChoices([]);
    search.mutate(edital ? { query: q, edital } : { query: q }, {
      onSuccess: (res) => {
        if (res.found) {
          setDialogKey((k) => k + 1);
          setOpen(true);
        }
      },
    });
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (q === "") return;
    runSearch(q, selectedEdital === "todos" ? undefined : selectedEdital);
  }

  return (
    <div className="flex min-h-screen flex-col">
      <SplitScreen
        title="Devolução da taxa de inscrição dos seletivos cancelados"
        text="O Município de Parnaíba vai devolver, via PIX, o valor pago por cada candidato inscrito nos seletivos da SEDUC e da SEDESC. Consulte sua inscrição e faça o pedido em poucos minutos."
        note={SITE.concurso}
      >
        <form onSubmit={onSubmit} className="mx-auto w-full max-w-md">
          <h2 className="text-2xl font-bold tracking-tight">Consultar inscrição</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Use o CPF, o documento RG ou o número de inscrição informado no seletivo.
          </p>
          <div className="mt-6 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="edital-filtro">Seletivo / Edital</Label>
              <Select value={selectedEdital} onValueChange={setSelectedEdital}>
                <SelectTrigger id="edital-filtro" className="h-11">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EDITAL_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="consulta">CPF, RG ou número de inscrição</Label>
              <Input
                id="consulta"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="CPF, RG ou nº de inscrição"
                inputMode="text"
                autoComplete="off"
                maxLength={60}
                className="h-12 text-base"
              />
            </div>
          </div>
          <Button
            type="submit"
            size="lg"
            className="mt-4 h-12 px-8 text-base"
            disabled={search.isPending || query.trim() === ""}
          >
            {search.isPending ? <Loader2 className="animate-spin" /> : <Search />}
            Consultar
          </Button>
          {choices.length > 0 && (
            <div className="mt-4 space-y-2 rounded-lg border bg-card p-4">
              <p className="text-sm font-semibold">Mais de uma inscrição encontrada</p>
              <p className="text-xs text-muted-foreground">
                Selecione a inscrição correspondente ao seu seletivo para continuar:
              </p>
              <div className="space-y-2 pt-1">
                {choices.map((c) => {
                  const tag = c.edital.toUpperCase().includes("SEDUC")
                    ? "SEDUC"
                    : c.edital.toUpperCase().includes("SEDESC")
                      ? "SEDESC"
                      : null;
                  return (
                    <Button
                      key={`${c.edital}-${c.matricula}`}
                      type="button"
                      variant="outline"
                      className="h-auto w-full min-w-0 flex-col items-start gap-1 p-3 text-left whitespace-normal"
                      disabled={search.isPending}
                      onClick={() => runSearch(c.matricula, c.edital)}
                    >
                      <span className="flex w-full flex-wrap items-center gap-1.5 font-semibold">
                        {tag && (
                          <Badge variant={tag === "SEDUC" ? "default" : "secondary"}>{tag}</Badge>
                        )}
                        <span className="break-words">
                          {c.edital || "Edital"} · Inscrição {c.matricula}
                        </span>
                        {c.isExempt && (
                          <Badge variant="outline" className="text-[11px] font-normal">
                            Isento
                          </Badge>
                        )}
                      </span>
                      <span className="w-full text-xs leading-snug font-normal break-words text-muted-foreground">
                        {c.nome}
                        {c.cargo ? ` — ${c.cargo}` : ""}
                      </span>
                    </Button>
                  );
                })}
              </div>
            </div>
          )}
          {notFound && (
            <Alert variant="destructive" className="mt-4">
              <AlertTitle>Inscrição não encontrada</AlertTitle>
              <AlertDescription>
                Confira o número digitado. Se o problema continuar, fale com o atendimento:{" "}
                {SITE.contato.telefone}.
              </AlertDescription>
            </Alert>
          )}
          {search.isError && (
            <Alert variant="destructive" className="mt-4">
              <AlertDescription>
                Não foi possível consultar agora. Tente novamente em instantes.
              </AlertDescription>
            </Alert>
          )}
          <div className="mt-6 rounded-lg border border-primary/15 bg-secondary p-4 text-sm leading-relaxed text-secondary-foreground">
            <strong className="font-semibold">Comunicado:</strong> a devolução é feita somente por
            esta plataforma, com confirmação por código no WhatsApp do cadastro. A prefeitura nunca
            pede senha ou código do banco.
          </div>
          <nav className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
            <a
              href="#como-funciona"
              className="underline-offset-4 hover:text-foreground hover:underline"
            >
              Como funciona
            </a>
            <a href="#duvidas" className="underline-offset-4 hover:text-foreground hover:underline">
              Dúvidas
            </a>
            <a
              href="#atendimento"
              className="underline-offset-4 hover:text-foreground hover:underline"
            >
              Atendimento
            </a>
            <Link
              to="/admin/entrar"
              className="underline-offset-4 hover:text-foreground hover:underline"
            >
              Área restrita
            </Link>
          </nav>
        </form>
      </SplitScreen>
      <div>
        <section id="como-funciona" className="mx-auto max-w-6xl scroll-mt-6 px-6 py-14">
          <h2 className="text-2xl font-bold tracking-tight">Como funciona</h2>
          <ol className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <li key={s.title} className="relative rounded-xl border bg-card p-5">
                <span className="absolute -top-3 left-5 flex h-7 w-7 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
                  {i + 1}
                </span>
                <s.icon className="mt-2 h-7 w-7 text-primary" />
                <h3 className="mt-3 font-semibold">{s.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{s.text}</p>
              </li>
            ))}
          </ol>

          {SHOW_OFFICIAL_NOTICE && (
            <div className="mt-10 rounded-xl border-l-4 border-gold bg-warning-soft p-5">
              <h3 className="font-semibold">Aviso oficial</h3>
              <ul className="mt-2 space-y-1 text-sm text-foreground/80">
                <li>Seletivos: {SITE.concurso}</li>
                <li>Ato de cancelamento: {SITE.atoCancelamento}</li>
                <li>Prazo para solicitar: {SITE.prazoPedido}</li>
                <li>Prazo de pagamento: {SITE.prazoPagamento}</li>
              </ul>
              <h3 className="mt-4 font-semibold">Histórico</h3>
              <p className="mt-1 text-sm leading-relaxed text-foreground/80">{SITE.historico}</p>
            </div>
          )}
        </section>

        <section id="duvidas" className="scroll-mt-6 border-y bg-card">
          <div className="mx-auto max-w-3xl px-6 py-14">
            <h2 className="text-2xl font-bold tracking-tight">Dúvidas frequentes</h2>
            <Accordion type="single" collapsible className="mt-6">
              {FAQ.map((f) => (
                <AccordionItem key={f.q} value={f.q}>
                  <AccordionTrigger className="text-left text-base">{f.q}</AccordionTrigger>
                  <AccordionContent className="text-sm leading-relaxed text-muted-foreground">
                    {f.a}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </div>
        </section>

        <section id="atendimento" className="mx-auto max-w-6xl scroll-mt-6 px-6 py-14">
          <h2 className="text-2xl font-bold tracking-tight">Atendimento</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { icon: Phone, label: "Telefone", value: SITE.contato.telefone },
              { icon: Mail, label: "E-mail", value: SITE.contato.email },
              { icon: MapPin, label: "Endereço", value: SITE.contato.endereco },
              { icon: Clock, label: "Horário", value: SITE.contato.horario },
            ].map((c) => (
              <div key={c.label} className="rounded-xl border bg-card p-5">
                <c.icon className="h-5 w-5 text-primary" />
                <p className="mt-3 text-xs tracking-wide text-muted-foreground uppercase">
                  {c.label}
                </p>
                <p className="mt-1 text-sm font-medium break-words">{c.value}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
      <SiteFooter />
      <LgpdNotice />

      {hit && (
        <RefundDialog
          key={dialogKey}
          open={open}
          onOpenChange={setOpen}
          query={searched}
          hit={hit}
          onChanged={() => search.mutate({ query: searched, edital: hit.edital })}
          onNewSearch={() => {
            setQuery("");
            setSelectedEdital("todos");
            setSearched("");
            setHit(null);
            setChoices([]);
            setNotFound(false);
          }}
        />
      )}
    </div>
  );
}
