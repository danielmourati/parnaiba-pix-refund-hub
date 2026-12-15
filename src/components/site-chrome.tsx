import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { SITE } from "@/lib/site-config";

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <path d="M32 4 8 12v18c0 15 10 25 24 30 14-5 24-15 24-30V12L32 4Z" className="fill-primary" />
      <path
        d="M24 44V20h10c6 0 10 3.6 10 8.6S40 37 34 37h-4v7h-6Zm6-12.4h3.6c2.6 0 4.2-1.2 4.2-3.1s-1.6-3.1-4.2-3.1H30v6.2Z"
        className="fill-gold"
      />
    </svg>
  );
}

export function Brand() {
  return (
    <Link to="/" className="flex min-w-0 items-center gap-3">
      <BrandMark className="h-10 w-10 shrink-0" />
      <span className="min-w-0 leading-tight">
        <span className="block truncate text-sm font-semibold text-foreground">{SITE.orgao}</span>
        <span className="block truncate text-xs text-muted-foreground">{SITE.name}</span>
      </span>
    </Link>
  );
}

export function GovBar() {
  return (
    <div className="bg-brand-deep text-brand-deep-foreground">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-1.5 text-xs">
        <span className="truncate font-medium tracking-wide uppercase">
          {SITE.orgao} · {SITE.uf}
        </span>
        <span className="hidden shrink-0 sm:inline">Portal oficial de devolução de taxas</span>
      </div>
      <div className="h-1 bg-gold" />
    </div>
  );
}

export function SiteHeader() {
  return (
    <header className="border-b bg-card">
      <GovBar />
      <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-4 py-3">
        <Brand />
        <nav className="flex items-center gap-1 text-sm">
          <a href="#como-funciona" className="hidden rounded-md px-3 py-2 text-muted-foreground hover:text-foreground md:inline">
            Como funciona
          </a>
          <a href="#duvidas" className="hidden rounded-md px-3 py-2 text-muted-foreground hover:text-foreground md:inline">
            Dúvidas
          </a>
          <a href="#atendimento" className="hidden rounded-md px-3 py-2 text-muted-foreground hover:text-foreground md:inline">
            Atendimento
          </a>
          <Button asChild variant="outline" size="sm">
            <Link to="/admin/entrar">Área restrita</Link>
          </Button>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-auto bg-brand-deep text-brand-deep-foreground">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-8 text-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-semibold">{SITE.orgao}</p>
          <p className="opacity-80">{SITE.concurso}</p>
        </div>
        <div className="flex gap-5">
          <Link to="/privacidade" className="underline-offset-4 hover:underline">
            Política de privacidade
          </Link>
          <Link to="/" className="underline-offset-4 hover:underline">
            Consulta
          </Link>
        </div>
      </div>
    </footer>
  );
}

const CONSENT_KEY = "lgpd-aviso-ok";

export function LgpdNotice() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    setShow(window.localStorage.getItem(CONSENT_KEY) !== "1");
  }, []);
  if (!show) return null;
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-card shadow-card">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
        <p className="text-muted-foreground">
          Usamos apenas o armazenamento essencial ao funcionamento do sistema, conforme a Lei Geral de Proteção de
          Dados (LGPD).{" "}
          <Link to="/privacidade" className="font-medium text-primary underline-offset-4 hover:underline">
            Saiba mais
          </Link>
          .
        </p>
        <Button
          size="sm"
          className="shrink-0"
          onClick={() => {
            window.localStorage.setItem(CONSENT_KEY, "1");
            setShow(false);
          }}
        >
          Entendi
        </Button>
      </div>
    </div>
  );
}
