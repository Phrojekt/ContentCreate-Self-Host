"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { callApi } from "@/components/ui/client-api";
import { btnDanger, btnSecondary, Dialog } from "@/components/ui/dialog";
import { Toast, useToast } from "@/components/ui/toast";
import { isFactoryMemory } from "@/lib/memory-rules";
import type { AppSettingsData } from "@/lib/settings-schema";
import { MemoryForm, type CategoryOption } from "./memory-form";
import { MemorySettings } from "./memory-settings";

export interface MemoryCard {
  id: string;
  kind: "PROCEDURAL" | "EPISODIC";
  source: "MANUAL" | "FEEDBACK_APPROVED" | "FEEDBACK_REJECTED";
  content: string;
  category: string | null;
  active: boolean;
  /** "Sempre usar": entra em todo prompt. */
  pinned: boolean;
  edited: boolean;
  /** Já indexada para a busca por semelhança. */
  indexed: boolean;
  useCount: number;
  lastUsed: string | null;
  when: string;
  /** Onde está hoje o rascunho de origem (null se não há ou foi excluído). */
  draftHref: string | null;
}

type Tab = "all" | MemoryCard["source"];

const TABS: { key: Tab; label: string }[] = [
  { key: "all", label: "Tudo" },
  { key: "MANUAL", label: "Regras e exemplos" },
  { key: "FEEDBACK_APPROVED", label: "De aprovações" },
  { key: "FEEDBACK_REJECTED", label: "De descartes" },
];

const ORIGIN: Record<MemoryCard["source"], [string, string]> = {
  MANUAL: ["Regra sua", "bg-accent-soft text-accent-ink"],
  FEEDBACK_APPROVED: ["Exemplo aprovado", "bg-approve-soft text-approve-ink"],
  FEEDBACK_REJECTED: ["Lição de descarte", "bg-discard-soft text-discard"],
};

function originOf(c: MemoryCard): [string, string] {
  return isFactoryMemory(c.id)
    ? [c.edited ? "De fábrica, editada" : "De fábrica", "bg-chip text-ink-2"]
    : ORIGIN[c.source];
}

const smallBtn =
  "h-8 rounded-[8px] border border-line-field bg-surface px-3 text-[13px] font-medium hover:bg-surface-2 disabled:opacity-50";

export function MemoryBoard({
  cards,
  categories,
  policy,
  hasFactoryExamples,
}: {
  cards: MemoryCard[];
  categories: CategoryOption[];
  policy: AppSettingsData["memory"];
  hasFactoryExamples: boolean;
}) {
  const router = useRouter();
  /** `"new"` = criar; card = editar. */
  const [form, setForm] = useState<MemoryCard | "new" | null>(null);
  const [removing, setRemoving] = useState<MemoryCard | null>(null);
  const { toast, show, hide } = useToast();
  const [tab, setTab] = useState<Tab>("all");
  const [query, setQuery] = useState("");
  /** Troca otimista enquanto o servidor responde; depois vale o que vem dele. */
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [seen, setSeen] = useState(cards);
  if (seen !== cards) {
    setSeen(cards);
    setPending({});
  }
  const [busy, setBusy] = useState<string | null>(null);

  const counts = useMemo(() => {
    const c = { MANUAL: 0, FEEDBACK_APPROVED: 0, FEEDBACK_REJECTED: 0 };
    for (const card of cards) c[card.source] += 1;
    return c;
  }, [cards]);
  const inactive = cards.filter((c) => !c.active).length;
  const factoryOn = (kind: MemoryCard["kind"]) =>
    cards.some((c) => c.active && c.kind === kind && isFactoryMemory(c.id));
  const labelOf = (id: string) =>
    categories.find((c) => c.id === id)?.label ?? id;

  const q = query.trim().toLowerCase();
  const visible = cards.filter(
    (c) =>
      (tab === "all" || c.source === tab) &&
      (!q ||
        c.content.toLowerCase().includes(q) ||
        (c.category ?? "").toLowerCase().includes(q)),
  );

  async function toggle(card: MemoryCard) {
    const next = !card.active;
    setBusy(card.id);
    setPending({ [card.id]: next });
    try {
      await callApi(`/api/memory/${encodeURIComponent(card.id)}`, {
        method: "PATCH",
        body: { active: next },
      });
      show({
        message: next
          ? "Entrada reativada — volta a ser consultada."
          : "Entrada desativada — o assistente deixa de consultá-la. Nada foi apagado.",
      });
      router.refresh();
    } catch (err) {
      setPending({});
      show({
        message: err instanceof Error ? err.message : "Falha ao salvar.",
        tone: "error",
      });
    } finally {
      setBusy(null);
    }
  }

  async function remove(card: MemoryCard) {
    setBusy(card.id);
    try {
      await callApi(`/api/memory/${encodeURIComponent(card.id)}`, {
        method: "DELETE",
      });
      setRemoving(null);
      show({ message: "Entrada excluída." });
      router.refresh();
    } catch (err) {
      show({
        message: err instanceof Error ? err.message : "Falha ao excluir.",
        tone: "error",
      });
    } finally {
      setBusy(null);
    }
  }

  return (
    <main className="px-5 pt-5 pb-10 md:px-10 md:pt-7 md:pb-12">
      <div className="mx-auto flex max-w-[1120px] flex-col gap-5">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <h1 className="m-0 text-[22px] font-bold tracking-[-0.02em] md:text-[26px]">
              Memória
            </h1>
            <p className="m-0 max-w-[720px] text-sm leading-normal text-muted">
              O que o assistente consulta antes de escrever cada rascunho:
              regras que você definiu e o que ele aprendeu com as suas
              aprovações e descartes. Tudo aqui é seu: edite, desligue ou
              exclua.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setForm("new")}
            className="h-11 rounded-[10px] border-0 bg-accent px-4 text-sm font-semibold text-white"
          >
            Nova regra ou exemplo
          </button>
        </header>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            [counts.MANUAL, "regras e exemplos"],
            [counts.FEEDBACK_APPROVED, "exemplos de posts aprovados"],
            [counts.FEEDBACK_REJECTED, "lições de descartes"],
            [inactive, "desativadas"],
          ].map(([n, label]) => (
            <div
              key={label}
              className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-4"
            >
              <span className="font-mono text-[22px] font-semibold">{n}</span>
              <span className="text-[13px] text-muted">{label}</span>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Origem"
            className="flex flex-wrap rounded-[10px] bg-chip p-[3px]"
          >
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                aria-pressed={tab === t.key}
                onClick={() => setTab(t.key)}
                className={`h-[34px] rounded-lg px-3 text-[13px] ${
                  tab === t.key
                    ? "bg-surface font-semibold text-ink"
                    : "font-medium text-ink-2"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="flex w-full max-w-[320px] flex-col">
            <label htmlFor="msearch" className="sr-only">
              Buscar na memória
            </label>
            <input
              id="msearch"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar na memória"
              className="h-10 rounded-[10px] border border-line-field bg-surface px-3 text-sm"
            />
          </div>
        </div>

        <MemorySettings
          key={JSON.stringify(policy)}
          policy={policy}
          hasFactoryExamples={hasFactoryExamples}
          factory={{
            rulesOn: factoryOn("PROCEDURAL"),
            examplesOn: factoryOn("EPISODIC"),
          }}
          onDone={(message) => show({ message })}
        />

        <section
          aria-label="Entradas da memória"
          className="flex flex-col gap-2.5"
        >
          {visible.length === 0 && (
            <p className="m-0 rounded-2xl border border-dashed border-line-field bg-surface p-8 text-center text-sm text-muted">
              Nada encontrado.
            </p>
          )}
          {visible.map((c) => {
            const on = pending[c.id] ?? c.active;
            return (
              <article
                key={c.id}
                className={`flex gap-4 rounded-2xl border border-line bg-surface p-4 md:p-5 ${
                  on ? "" : "opacity-60"
                }`}
              >
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`rounded-md px-2 py-0.5 font-semibold ${originOf(c)[1]}`}
                    >
                      {originOf(c)[0]}
                    </span>
                    {c.pinned && (
                      <span className="rounded-md bg-accent-soft px-2 py-0.5 font-semibold text-accent-ink">
                        Sempre usar
                      </span>
                    )}
                    {c.category && (
                      <span className="rounded-md bg-line-soft px-2 py-0.5 font-mono text-ink-2">
                        {labelOf(c.category)}
                      </span>
                    )}
                    <span className="text-muted">
                      {c.kind === "PROCEDURAL" ? "regra" : "exemplo"} · {c.when}{" "}
                      ·{" "}
                      {c.useCount === 0
                        ? "ainda não usada"
                        : `usada ${c.useCount}× (última: ${c.lastUsed})`}
                    </span>
                    {!c.indexed && !c.pinned && (
                      <span
                        className="text-warn-ink"
                        title="A busca por semelhança precisa do Ollama com o modelo de embeddings. A esteira tenta de novo a cada rodada."
                      >
                        aguardando indexação
                      </span>
                    )}
                  </div>
                  <p className="m-0 line-clamp-4 text-sm leading-normal whitespace-pre-line text-ink">
                    {c.content}
                  </p>
                  {c.draftHref && (
                    <Link
                      href={c.draftHref}
                      className="text-[13px] font-medium"
                    >
                      Ver rascunho de origem
                    </Link>
                  )}
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busy === c.id}
                      onClick={() => setForm(c)}
                      className={`${smallBtn} text-ink`}
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      disabled={busy === c.id}
                      onClick={() => setRemoving(c)}
                      className={`${smallBtn} text-discard`}
                    >
                      Excluir
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  aria-label={`${on ? "Desativar" : "Ativar"}: ${c.content.slice(0, 60)}`}
                  disabled={busy === c.id}
                  onClick={() => void toggle(c)}
                  className="flex h-11 w-14 flex-none items-center justify-center self-start rounded-xl disabled:opacity-50"
                >
                  <span
                    aria-hidden="true"
                    className={`relative h-7 w-12 rounded-full transition-colors ${
                      on ? "bg-approve" : "bg-line-field"
                    }`}
                  >
                    <span
                      className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-[left] ${
                        on ? "left-6" : "left-1"
                      }`}
                    />
                  </span>
                </button>
              </article>
            );
          })}
        </section>
      </div>
      {form && (
        <MemoryForm
          {...(form === "new" ? {} : { card: form })}
          categories={categories}
          onClose={() => setForm(null)}
          onSaved={(message) => {
            setForm(null);
            show({ message });
            router.refresh();
          }}
        />
      )}
      <Dialog
        open={removing !== null}
        role="alertdialog"
        maxWidth={480}
        onClose={() => setRemoving(null)}
        title="Excluir esta entrada?"
        description={
          removing && isFactoryMemory(removing.id)
            ? "Ela veio com o projeto: some da lista e do assistente, e só volta com “Restaurar originais”."
            : "Sai da memória de vez e não dá para desfazer. Para só parar de usar, desligue."
        }
        footer={
          <>
            <button
              type="button"
              data-autofocus
              onClick={() => setRemoving(null)}
              className={btnSecondary}
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => removing && void remove(removing)}
              className={btnDanger}
            >
              Excluir
            </button>
          </>
        }
      />
      <Toast toast={toast} onClose={hide} />
    </main>
  );
}
