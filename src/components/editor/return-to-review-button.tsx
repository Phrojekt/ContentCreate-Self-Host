"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { callApi } from "@/components/ui/client-api";
import { BusyLabel } from "@/components/ui/busy-label";

/**
 * Botão "Voltar para revisão" (UI-35): devolve um rascunho APROVADO para
 * `PENDING` e recarrega a página — que então mostra o editor normal.
 */
export function ReturnToReviewButton({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    setBusy(true);
    setError(null);
    try {
      await callApi(`/api/drafts/${id}`, {
        body: { action: "returnToReview" },
      });
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        disabled={busy}
        onClick={() => void handleClick()}
        className="h-10 self-start rounded-lg border-0 bg-ink px-3 text-[13px] font-semibold text-white disabled:opacity-60"
      >
        <BusyLabel
          busy={busy}
          label="Voltar para revisão e editar"
          busyLabel="Devolvendo…"
        />
      </button>
      {error && <p className="m-0 text-xs text-red-600">{error}</p>}
    </div>
  );
}
