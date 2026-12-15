import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addInvite, listInvites, removeInvite } from "@/lib/refund/admin.functions";

export const Route = createFileRoute("/_authenticated/admin/equipe")({
  component: Equipe,
});

function Equipe() {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const listFn = useServerFn(listInvites);
  const addFn = useServerFn(addInvite);
  const removeFn = useServerFn(removeInvite);
  const invites = useQuery({ queryKey: ["admin-invites"], queryFn: () => listFn() });

  const add = useMutation({
    mutationFn: () => addFn({ data: { email } }),
    onSuccess: async () => {
      setEmail("");
      toast.success("E-mail convidado. A pessoa deve usar “Primeiro acesso” para criar a senha.");
      await queryClient.invalidateQueries({ queryKey: ["admin-invites"] });
    },
    onError: () => toast.error("Não foi possível convidar. Confira o e-mail."),
  });
  const remove = useMutation({
    mutationFn: (id: string) => removeFn({ data: { id } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-invites"] }),
    onError: () => toast.error("Não foi possível remover o convite."),
  });

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Equipe</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Só os e-mails convidados aqui conseguem acessar a área restrita. Remover um convite impede novos acessos por
          esse e-mail; quem já entrou continua com acesso.
        </p>
      </div>
      <form
        className="flex items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (email.trim() !== "") add.mutate();
        }}
      >
        <div className="min-w-0 flex-1 space-y-2">
          <Label htmlFor="convite">Convidar por e-mail</Label>
          <Input id="convite" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nome@parnaiba.pi.gov.br" />
        </div>
        <Button type="submit" disabled={add.isPending}>
          Convidar
        </Button>
      </form>
      <ul className="divide-y rounded-xl border bg-card">
        {(invites.data?.invites ?? []).map((i) => (
          <li key={i.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
            <span className="truncate text-sm">{i.email}</span>
            <Button variant="ghost" size="icon" aria-label={`Remover ${i.email}`} onClick={() => remove.mutate(i.id)}>
              <Trash2 />
            </Button>
          </li>
        ))}
        {invites.data?.invites.length === 0 && (
          <li className="px-4 py-6 text-center text-sm text-muted-foreground">Nenhum e-mail convidado.</li>
        )}
      </ul>
    </div>
  );
}
