import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, Outlet, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, LogOut } from "lucide-react";

import { BrandLogo, GovBar } from "@/components/site-chrome";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { describeAccessError } from "@/lib/access-error";
import { getAdminStatus } from "@/lib/refund/admin.functions";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [{ title: "Gestão dos reembolsos — Prefeitura de Parnaíba" }, { name: "robots", content: "noindex" }],
  }),
  component: AdminLayout,
});

const NAV = [
  { to: "/admin", label: "Pedidos", exact: true },
  { to: "/admin/candidatos", label: "Candidatos", exact: false },
  { to: "/admin/equipe", label: "Equipe", exact: false },
] as const;

function AdminLayout() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const statusFn = useServerFn(getAdminStatus);
  const status = useQuery({ queryKey: ["admin-status"], queryFn: () => statusFn(), staleTime: 60_000 });

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    await navigate({ to: "/admin/entrar", replace: true });
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b bg-card">
        <GovBar />
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Link to="/admin" className="flex items-center gap-2">
            <BrandLogo priority className="h-8 w-auto" />
            <span className="text-sm font-semibold">Gestão dos reembolsos</span>
          </Link>
          {status.data?.isAdmin && (
            <nav className="flex gap-1 text-sm">
              {NAV.map((n) => (
                <Link
                  key={n.to}
                  to={n.to}
                  activeOptions={{ exact: n.exact }}
                  className="rounded-md px-3 py-2 text-muted-foreground hover:text-foreground"
                  activeProps={{ className: "bg-secondary font-medium text-secondary-foreground" }}
                >
                  {n.label}
                </Link>
              ))}
            </nav>
          )}
          <div className="ml-auto flex min-w-0 items-center gap-3">
            <span className="hidden truncate text-xs text-muted-foreground sm:inline">{status.data?.email}</span>
            <Button variant="outline" size="sm" onClick={signOut}>
              <LogOut /> Sair
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        {status.isPending ? (
          <div className="flex justify-center py-20 text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        ) : status.isError ? (
          <AccessError error={status.error} retrying={status.isFetching} onRetry={() => void status.refetch()} onSignOut={signOut} />
        ) : status.data.isAdmin ? (
          <Outlet />
        ) : (
          <div className="mx-auto max-w-md py-20 text-center">
            <h1 className="text-xl font-semibold">Sem permissão de acesso</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              O e-mail {status.data.email} não foi convidado para a área restrita. Peça a um administrador que inclua
              seu e-mail na equipe e entre novamente.
            </p>
          </div>
        )}
      </main>
    </div>
  );
}

function AccessError(props: { error: unknown; retrying: boolean; onRetry: () => void; onSignOut: () => void }) {
  const info = describeAccessError(props.error, typeof window === "undefined" ? "" : window.location.origin);
  return (
    <div className="mx-auto max-w-md space-y-4 py-20 text-center">
      <p className="text-sm text-destructive">Não foi possível verificar seu acesso.</p>
      <p className="text-sm text-muted-foreground">{info.explanation}</p>
      {info.detail !== "" && (
        <p className="rounded-md bg-muted px-3 py-2 text-left font-mono text-xs break-words text-muted-foreground">
          Detalhe técnico: {info.detail}
        </p>
      )}
      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={props.onRetry} disabled={props.retrying}>
          {props.retrying && <Loader2 className="animate-spin" />}
          Tentar novamente
        </Button>
        <Button variant="outline" onClick={props.onSignOut}>Sair e entrar novamente</Button>
      </div>
    </div>
  );
}
