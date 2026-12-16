import { Link } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";

import logoAzul from "@/assets/logo-seduc-parnaiba-azul.webp.asset.json";
import logoBranco from "@/assets/logo-seduc-parnaiba-branco.webp.asset.json";
import { Button } from "@/components/ui/button";
import { SITE } from "@/lib/site-config";

const LOGO_ALT = "SEDUC – Secretaria Municipal de Educação · Prefeitura de Parnaíba";
// The asset-serving path exists on Lovable, not on exported/self-hosted copies.
const ASSET_ORIGIN = "https://seduc-sedesc.lovable.app";

/** Marca oficial SEDUC + Prefeitura. "branco" para fundos azuis, "azul" para fundos claros. */
export function BrandLogo({
  tone = "azul",
  className,
  priority = false,
}: {
  tone?: "azul" | "branco";
  className?: string;
  priority?: boolean;
}) {
  return (
    <img
      src={new URL(tone === "branco" ? logoBranco.url : logoAzul.url, ASSET_ORIGIN).href}
      alt={LOGO_ALT}
      width={720}
      height={110}
      decoding="async"
      {...(priority ? { fetchPriority: "high" as const } : { loading: "lazy" as const })}
      className={className}
    />
  );
}

/** Tela dividida: painel azul com a marca e o título à esquerda, conteúdo à direita. */
export function SplitScreen({
  title,
  text,
  note,
  children,
}: {
  title: string;
  text: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <div className="grid lg:min-h-screen lg:grid-cols-2">
      <aside className="relative flex flex-col bg-gradient-to-br from-brand-deep via-primary to-brand-indigo px-6 pt-8 pb-10 text-primary-foreground lg:sticky lg:top-0 lg:h-screen lg:px-14 lg:py-12 xl:px-20">
        <Link to="/" className="block w-fit">
          <BrandLogo tone="branco" priority className="h-auto w-64 max-w-full sm:w-80" />
        </Link>
        <div className="mt-10 max-w-lg lg:my-auto">
          <h1 className="text-3xl leading-tight font-extrabold tracking-tight text-balance sm:text-4xl xl:text-5xl">
            {title}
          </h1>
          <p className="mt-4 text-base leading-relaxed opacity-90 lg:text-lg">{text}</p>
        </div>
        {note && <p className="mt-8 text-xs leading-relaxed opacity-75 lg:mt-0">{note}</p>}
        <div className="absolute inset-x-0 bottom-0 h-1.5 bg-gold" />
      </aside>
      <main className="flex flex-col justify-center bg-card px-6 py-10 lg:px-14 lg:py-12 xl:px-20">
        {children}
      </main>
    </div>
  );
}

export function GovBar() {
  return (
    <div className="bg-primary text-primary-foreground">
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

export function SiteFooter() {
  return (
    <footer className="mt-auto bg-brand-deep text-brand-deep-foreground">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-6 py-8 text-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="font-semibold">{SITE.orgao}</p>
          <p className="opacity-80">{SITE.concursoCurto}</p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-5">
          <Link to="/privacidade" className="underline-offset-4 hover:underline">
            Política de privacidade
          </Link>
          <Link to="/admin/entrar" className="underline-offset-4 hover:underline">
            Área restrita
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
          Usamos apenas o armazenamento essencial ao funcionamento do sistema, conforme a Lei Geral
          de Proteção de Dados (LGPD).{" "}
          <Link
            to="/privacidade"
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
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
