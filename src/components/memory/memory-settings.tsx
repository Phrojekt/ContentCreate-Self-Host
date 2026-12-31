"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { BusyLabel } from "@/components/ui/busy-label";
import { callApi } from "@/components/ui/client-api";
import { btnDanger, btnSecondary, Dialog } from "@/components/ui/dialog";
import type { AppSettingsData } from "@/lib/settings-schema";

type Policy = AppSettingsData["memory"];
type FactoryAction = "rules" | "examples" | "restore";

const number =
  "h-10 w-24 rounded-[10px] border border-line-field bg-surface px-3 text-sm text-ink disabled:opacity-50";

export interface FactoryState {
  /** Há alguma regra/exemplo de fábrica ligado? */
  rulesOn: boolean;
  examplesOn: boolean;
}

/** Conteúdo de fábrica em bloco + limpeza automática do aprendizado (DEC-047). */
export function MemorySettings({
  policy: saved,
  factory,
  hasFactoryExamples,
  onDone,
}: {
  policy: Policy;
  factory: FactoryState;
  /** Os exemplos de `config/` são do nicho da marca de fábrica (DEC-048). */
  hasFactoryExamples: boolean;
  onDone: (message: string) => void;
}) {
  const router = useRouter();
  const [policy, setPolicy] = useState(saved);
  const [busy, setBusy] = useState<FactoryAction | "policy" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const dirty = JSON.stringify(policy) !== JSON.stringify(saved);

  async function run(
    key: FactoryAction | "policy",
    call: () => Promise<unknown>,
    message: string,
  ) {
    setBusy(key);
    setError(null);
    try {
      await call();
      onDone(message);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao salvar.");
    } finally {
      setBusy(null);
      setConfirm(false);
    }
  }

  const toggleFactory = (key: "rules" | "examples", on: boolean) =>
    run(
      key,
      () =>
        callApi("/api/memory/factory", {
          body: {
            action: on ? "disable" : "enable",
            kind: key === "rules" ? "PROCEDURAL" : "EPISODIC",
          },
        }),
      `${key === "rules" ? "Regras" : "Exemplos"} de fábrica ${on ? "desligad" : "ligad"}${key === "rules" ? "as" : "os"}.`,
    );

  return (
    <details className="rounded-2xl border border-line bg-surface px-5 py-4">
      <summary className="cursor-pointer text-sm font-semibold">
        Conteúdo de fábrica e limpeza automática
      </summary>
      <div className="grid gap-6 pt-4 md:grid-cols-2">
        <div className="flex flex-col gap-3">
          <p className="m-0 text-[13px] leading-normal text-muted">
            {hasFactoryExamples
              ? "O projeto vem com regras de escrita e exemplos feitos para o nicho IA & Dados. Vai falar de outro assunto? Desligue os exemplos e escreva os seus."
              : "Esta marca começa com as regras gerais de escrita. Os exemplos são por sua conta: escreva os do seu nicho ou deixe que as aprovações ensinem."}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void toggleFactory("rules", factory.rulesOn)}
              className={btnSecondary}
            >
              {factory.rulesOn ? "Desligar regras" : "Ligar regras"}
            </button>
            {hasFactoryExamples && (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() =>
                  void toggleFactory("examples", factory.examplesOn)
                }
                className={btnSecondary}
              >
                {factory.examplesOn ? "Desligar exemplos" : "Ligar exemplos"}
              </button>
            )}
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => setConfirm(true)}
              className={btnSecondary}
            >
              Restaurar originais
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <label className="flex cursor-pointer items-start gap-3 text-sm">
            <input
              type="checkbox"
              checked={policy.autoCleanup}
              onChange={(e) =>
                setPolicy({ ...policy, autoCleanup: e.target.checked })
              }
              className="mt-0.5 h-4 w-4 accent-accent"
            />
            <span className="flex flex-col gap-0.5">
              <span className="font-semibold">Desligar aprendizado antigo</span>
              <span className="text-xs leading-normal text-muted">
                Ao fim de cada rodada. Só vale para o que veio de aprovações e
                descartes; nada é apagado, e o que você escreveu, editou ou
                fixou fica de fora.
              </span>
            </span>
          </label>
          <div className="flex flex-wrap items-end gap-4">
            <label className="flex flex-col gap-1 text-[13px]">
              Dias sem uso
              <input
                type="number"
                min={30}
                max={3650}
                disabled={!policy.autoCleanup}
                value={policy.maxIdleDays}
                onChange={(e) =>
                  setPolicy({ ...policy, maxIdleDays: Number(e.target.value) })
                }
                className={number}
              />
            </label>
            <label className="flex flex-col gap-1 text-[13px]">
              Máximo de ligadas
              <input
                type="number"
                min={10}
                max={1000}
                disabled={!policy.autoCleanup}
                value={policy.maxLearned}
                onChange={(e) =>
                  setPolicy({ ...policy, maxLearned: Number(e.target.value) })
                }
                className={number}
              />
            </label>
            <button
              type="button"
              disabled={!dirty || busy !== null}
              onClick={() =>
                void run(
                  "policy",
                  () =>
                    callApi("/api/settings", {
                      method: "PATCH",
                      body: { memory: policy },
                    }),
                  "Limpeza automática salva.",
                )
              }
              className="h-10 rounded-[10px] border-0 bg-accent px-4 text-sm font-semibold text-white disabled:opacity-60"
            >
              <BusyLabel
                busy={busy === "policy"}
                label="Salvar"
                busyLabel="Salvando…"
              />
            </button>
          </div>
        </div>
        {error && (
          <p role="alert" className="m-0 text-sm text-discard md:col-span-2">
            {error}
          </p>
        )}
      </div>

      <Dialog
        open={confirm}
        role="alertdialog"
        maxWidth={480}
        onClose={() => setConfirm(false)}
        title="Restaurar as entradas de fábrica?"
        description="As regras e os exemplos que vieram com o projeto voltam ao texto original e ficam ligados, inclusive os que você editou ou excluiu. O que você criou e o que veio de aprovações e descartes não muda."
        footer={
          <>
            <button
              type="button"
              data-autofocus
              onClick={() => setConfirm(false)}
              className={btnSecondary}
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() =>
                void run(
                  "restore",
                  () =>
                    callApi("/api/memory/factory", {
                      body: { action: "restore" },
                    }),
                  "Entradas de fábrica restauradas.",
                )
              }
              className={btnDanger}
            >
              Restaurar
            </button>
          </>
        }
      />
    </details>
  );
}
