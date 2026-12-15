import { createFileRoute, Link } from "@tanstack/react-router";

import { SplitScreen } from "@/components/site-chrome";
import { SITE } from "@/lib/site-config";

const TITLE = "Política de privacidade — Reembolso de Inscrições";
const DESCRIPTION = "Como a Prefeitura de Parnaíba trata os dados dos candidatos na devolução da taxa de inscrição.";

export const Route = createFileRoute("/privacidade")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "article" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Privacidade,
});

function Privacidade() {
  return (
    <SplitScreen
      title="Política de privacidade"
      text="Como a Prefeitura de Parnaíba trata os dados dos candidatos na devolução da taxa de inscrição."
      note={SITE.concurso}
    >
      <div className="mx-auto w-full max-w-xl">
        <div className="space-y-6 text-sm leading-relaxed text-foreground/85">
          <section>
            <h2 className="text-lg font-semibold text-foreground">Finalidade</h2>
            <p className="mt-2">
              Os dados são tratados exclusivamente para identificar o candidato e devolver a taxa de inscrição dos{" "}
              {SITE.concurso}, com base no cumprimento de obrigação legal e na execução de políticas públicas (Lei nº
              13.709/2018, art. 7º, II e III).
            </p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-foreground">Dados tratados</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>Dados da inscrição: nome, CPF, número de matrícula, celular, cargo e valor pago.</li>
              <li>Dados do pedido: tipo e chave PIX, declaração de titularidade, datas do pedido e do pagamento.</li>
              <li>Código de verificação enviado por WhatsApp ao celular do cadastro, guardado de forma irreversível e por tempo limitado.</li>
            </ul>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-foreground">Acesso e proteção</h2>
            <p className="mt-2">
              A consulta pública exibe apenas dados parcialmente ocultos. Os dados completos só aparecem após a
              confirmação pelo código enviado ao WhatsApp do cadastro. Somente a equipe autorizada da prefeitura acessa
              os pedidos e as chaves PIX, para realizar os pagamentos.
            </p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-foreground">Armazenamento no navegador</h2>
            <p className="mt-2">
              O site guarda no seu navegador apenas o que é essencial ao funcionamento: a confirmação deste aviso e,
              para a equipe, a sessão de acesso à área restrita. Não há cookies de publicidade ou rastreamento.
            </p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-foreground">Seus direitos</h2>
            <p className="mt-2">
              Você pode pedir confirmação, acesso e correção dos seus dados ao encarregado: {SITE.encarregado}, ou pelo
              atendimento: {SITE.contato.telefone}.
            </p>
          </section>
        </div>
        <Link to="/" className="mt-8 inline-block text-sm font-medium text-primary underline-offset-4 hover:underline">
          Voltar para a consulta
        </Link>
      </div>
    </SplitScreen>
  );
}
