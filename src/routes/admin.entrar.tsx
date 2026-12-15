import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { useState } from "react";

import { BrandMark } from "@/components/site-chrome";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { SITE } from "@/lib/site-config";

export const Route = createFileRoute("/admin/entrar")({
  head: () => ({
    meta: [
      { title: "Área restrita — Reembolso de Inscrições" },
      { name: "description", content: "Acesso da equipe da Prefeitura de Parnaíba à gestão dos reembolsos." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Área restrita — Reembolso de Inscrições" },
      { property: "og:description", content: "Acesso da equipe da Prefeitura de Parnaíba à gestão dos reembolsos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Entrar,
});

type Mode = "entrar" | "primeiro" | "esqueci";

function Entrar() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>("entrar");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      const mail = email.trim().toLowerCase();
      if (mode === "entrar") {
        const { error: err } = await supabase.auth.signInWithPassword({ email: mail, password });
        if (err) {
          setError(
            err.message.toLowerCase().includes("confirm")
              ? "Confirme seu e-mail pelo link que enviamos antes de entrar."
              : "E-mail ou senha incorretos.",
          );
          return;
        }
        await navigate({ to: "/admin" });
      } else if (mode === "primeiro") {
        if (password.length < 8) {
          setError("A senha precisa ter pelo menos 8 caracteres.");
          return;
        }
        const { data, error: err } = await supabase.auth.signUp({
          email: mail,
          password,
          options: { emailRedirectTo: `${window.location.origin}/admin/entrar` },
        });
        if (err) {
          setError("Não foi possível criar a conta. Confira o e-mail e a senha.");
          return;
        }
        if (data.session) await navigate({ to: "/admin" });
        else setInfo("Enviamos um link de confirmação para o seu e-mail. Depois de confirmar, volte e entre com sua senha.");
      } else {
        const { error: err } = await supabase.auth.resetPasswordForEmail(mail, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (err) setError("Não foi possível enviar o link agora. Tente novamente.");
        else setInfo("Se este e-mail tiver uma conta, enviamos um link para criar uma nova senha.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <aside className="bg-hero relative hidden flex-col justify-between p-12 text-brand-deep-foreground lg:flex">
        <div className="flex items-center gap-3">
          <span className="rounded-xl bg-card p-2">
            <BrandMark className="h-9 w-9" />
          </span>
          <span className="text-sm font-semibold tracking-wide uppercase">{SITE.orgao}</span>
        </div>
        <div>
          <div className="mb-6 h-1 w-16 bg-gold" />
          <h2 className="text-4xl leading-tight font-extrabold tracking-tight">Gestão dos reembolsos de inscrição</h2>
          <p className="mt-4 max-w-md text-base opacity-90">
            Envie a planilha de candidatos, acompanhe os pedidos e registre os pagamentos via PIX.
          </p>
        </div>
        <p className="text-xs opacity-75">{SITE.concurso}</p>
      </aside>

      <main className="flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <BrandMark className="h-10 w-10" />
            <span className="text-sm font-semibold">{SITE.orgao}</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Área restrita</h1>
          <p className="mt-1 text-sm text-muted-foreground">Acesso exclusivo da equipe da prefeitura.</p>

          {mode !== "esqueci" && (
            <Tabs value={mode} onValueChange={(v) => { setMode(v as Mode); setError(null); setInfo(null); }} className="mt-6">
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="entrar">Entrar</TabsTrigger>
                <TabsTrigger value="primeiro">Primeiro acesso</TabsTrigger>
              </TabsList>
            </Tabs>
          )}

          <form onSubmit={onSubmit} className="mt-6 space-y-4">
            {mode === "primeiro" && (
              <p className="text-sm text-muted-foreground">
                Crie sua senha usando o e-mail que foi convidado pela equipe. Outros e-mails não recebem acesso.
              </p>
            )}
            {mode === "esqueci" && (
              <p className="text-sm text-muted-foreground">Informe seu e-mail para receber o link de nova senha.</p>
            )}
            <div className="space-y-2">
              <Label htmlFor="email">E-mail</Label>
              <Input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            {mode !== "esqueci" && (
              <div className="space-y-2">
                <Label htmlFor="senha">Senha</Label>
                <Input
                  id="senha"
                  type="password"
                  required
                  autoComplete={mode === "entrar" ? "current-password" : "new-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
            )}
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            {info && (
              <Alert>
                <AlertDescription>{info}</AlertDescription>
              </Alert>
            )}
            <Button type="submit" className="w-full" size="lg" disabled={busy}>
              {busy && <Loader2 className="animate-spin" />}
              {mode === "entrar" ? "Entrar" : mode === "primeiro" ? "Criar acesso" : "Enviar link"}
            </Button>
          </form>

          <div className="mt-4 flex justify-between text-sm">
            <button
              type="button"
              className="text-primary underline-offset-4 hover:underline"
              onClick={() => { setMode(mode === "esqueci" ? "entrar" : "esqueci"); setError(null); setInfo(null); }}
            >
              {mode === "esqueci" ? "Voltar para entrar" : "Esqueci minha senha"}
            </button>
            <Link to="/" className="text-muted-foreground underline-offset-4 hover:underline">
              Ir para a consulta
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
