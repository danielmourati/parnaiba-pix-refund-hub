import { useMutation } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Banknote, Clock, FileSearch, KeyRound, Loader2, Mail, MapPin, MessageCircle, Phone, Search } from "lucide-react";
import { useState } from "react";

import { RefundDialog, type SearchHit } from "@/components/refund/refund-dialog";
import { LgpdNotice, SiteFooter, SplitScreen } from "@/components/site-chrome";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { searchCandidate } from "@/lib/refund/refund.functions";
import { SITE } from "@/lib/site-config";

const TITLE = "Reembolso de Inscrições — Prefeitura de Parnaíba";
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
  { icon: FileSearch, title: "Consulte", text: "Informe seu CPF ou número de matrícula para localizar a inscrição." },
  { icon: MessageCircle, title: "Confirme pelo WhatsApp", text: "Enviamos um código de 6 dígitos para o WhatsApp do seu cadastro." },
  { icon: KeyRound, title: "Informe a chave PIX", text: "Digite o código na plataforma e cadastre uma chave PIX em seu nome." },
  { icon: Banknote, title: "Receba", text: "A prefeitura faz a devolução e você acompanha a situação por aqui." },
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

function Index() {
  const [query, setQuery] = useState("");
  const [searched, setSearched] = useState("");
  const [hit, setHit] = useState<SearchHit | null>(null);
  const [open, setOpen] = useState(false);
  const [dialogKey, setDialogKey] = useState(0);
  const [notFound, setNotFound] = useState(false);

  const searchFn = useServerFn(searchCandidate);
  const search = useMutation({
    mutationFn: (q: string) => searchFn({ data: { query: q } }),
    onSuccess: (res, q) => {
      if (!res.found) {
        setHit(null);
        setNotFound(true);
        return;
      }
      setNotFound(false);
      setSearched(q);
      setHit(res);
    },
  });

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (q === "") return;
    setNotFound(false);
    search.mutate(q, {
      onSuccess: (res) => {
        if (res.found) {
          setDialogKey((k) => k + 1);
          setOpen(true);
        }
      },
    });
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
          <p className="mt-1 text-sm text-muted-foreground">Use o CPF ou o número de matrícula informado na inscrição.</p>
          <div className="mt-6 space-y-2">
            <Label htmlFor="consulta">CPF ou número de matrícula</Label>
            <Input
              id="consulta"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="000.000.000-00"
              inputMode="text"
              autoComplete="off"
              maxLength={40}
              className="h-12 text-base"
            />
          </div>
          <Button type="submit" size="lg" className="mt-4 h-12 px-8 text-base" disabled={search.isPending || query.trim() === ""}>
            {search.isPending ? <Loader2 className="animate-spin" /> : <Search />}
            Consultar
          </Button>
          {notFound && (
            <Alert variant="destructive" className="mt-4">
              <AlertTitle>Inscrição não encontrada</AlertTitle>
              <AlertDescription>
                Confira o número digitado. Se o problema continuar, fale com o atendimento: {SITE.contato.telefone}.
              </AlertDescription>
            </Alert>
          )}
          {search.isError && (
            <Alert variant="destructive" className="mt-4">
              <AlertDescription>Não foi possível consultar agora. Tente novamente em instantes.</AlertDescription>
            </Alert>
          )}
          <div className="mt-6 rounded-lg border border-primary/15 bg-secondary p-4 text-sm leading-relaxed text-secondary-foreground">
            <strong className="font-semibold">Comunicado:</strong> a devolução é feita somente por esta plataforma, com
            confirmação por código no WhatsApp do cadastro. A prefeitura nunca pede senha ou código do banco.
          </div>
          <nav className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
            <a href="#como-funciona" className="underline-offset-4 hover:text-foreground hover:underline">
              Como funciona
            </a>
            <a href="#duvidas" className="underline-offset-4 hover:text-foreground hover:underline">
              Dúvidas
            </a>
            <a href="#atendimento" className="underline-offset-4 hover:text-foreground hover:underline">
              Atendimento
            </a>
            <Link to="/admin/entrar" className="underline-offset-4 hover:text-foreground hover:underline">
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
        </section>

        <section id="duvidas" className="scroll-mt-6 border-y bg-card">
          <div className="mx-auto max-w-3xl px-6 py-14">
            <h2 className="text-2xl font-bold tracking-tight">Dúvidas frequentes</h2>
            <Accordion type="single" collapsible className="mt-6">
              {FAQ.map((f) => (
                <AccordionItem key={f.q} value={f.q}>
                  <AccordionTrigger className="text-left text-base">{f.q}</AccordionTrigger>
                  <AccordionContent className="text-sm leading-relaxed text-muted-foreground">{f.a}</AccordionContent>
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
                <p className="mt-3 text-xs tracking-wide text-muted-foreground uppercase">{c.label}</p>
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
          onChanged={() => search.mutate(searched)}
        />
      )}
    </div>
  );
}
