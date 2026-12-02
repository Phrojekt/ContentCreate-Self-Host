import { AppError } from "@/lib/errors";
import type { DraftStatus } from "@/types";

/** Ações que um humano dispara sobre um rascunho (humano no loop — DEC-011). */
export type DraftAction =
  | "approve"
  | "reject"
  | "publish"
  | "restore"
  | "returnToReview";

/**
 * Máquina de estados do `Draft` (DEC-011): rascunho → aprovado → publicado,
 * com rejeição possível antes de publicar. Função pura, sem I/O.
 *
 * - PENDING  --approve--------> APPROVED   (aprova e exporta o pacote)
 * - PENDING  --reject---------> REJECTED
 * - APPROVED --publish--------> PUBLISHED  (humano confirma que postou no agendador)
 * - APPROVED --reject---------> REJECTED
 * - APPROVED --returnToReview-> PENDING    (desfazer aprovação / voltar para editar — UI-35, revoga DEC-025 item "desfazer aprovação não existe")
 * - REJECTED --restore--------> PENDING    (desfazer descarte / devolver à revisão — UI-11)
 *
 * PUBLISHED é terminal.
 */
const TRANSITIONS: Record<
  DraftStatus,
  Partial<Record<DraftAction, DraftStatus>>
> = {
  PENDING: { approve: "APPROVED", reject: "REJECTED" },
  APPROVED: {
    publish: "PUBLISHED",
    reject: "REJECTED",
    returnToReview: "PENDING",
  },
  REJECTED: { restore: "PENDING" },
  PUBLISHED: {},
};

export function nextStatus(
  current: DraftStatus,
  action: DraftAction,
): DraftStatus {
  const next = TRANSITIONS[current][action];
  if (!next) {
    throw new AppError(
      `Transição inválida: não é possível "${action}" um rascunho ${current}.`,
      409,
      "INVALID_DRAFT_TRANSITION",
    );
  }
  return next;
}

/** Campos de decisão gravados junto da mudança de status (UI-10/UI-11/UI-12). */
export interface DecisionFields {
  approvedAt?: Date | null;
  rejectedAt?: Date | null;
  publishedAt?: Date;
  rejectionReason?: string | null;
  rejectionNote?: string | null;
}

/**
 * Campos que acompanham a transição para `next` (função pura). Ao voltar para
 * PENDING (restaurar um descarte ou devolver uma aprovação para revisão),
 * limpa motivo/nota/data do descarte e a data de aprovação.
 */
export function decisionFields(
  next: DraftStatus,
  now: Date,
  rejection: { reason?: string | null; note?: string | null } = {},
): DecisionFields {
  switch (next) {
    case "APPROVED":
      return { approvedAt: now };
    case "PUBLISHED":
      return { publishedAt: now };
    case "REJECTED":
      return {
        rejectedAt: now,
        rejectionReason: rejection.reason ?? null,
        rejectionNote: rejection.note?.trim() || null,
      };
    case "PENDING":
      return {
        approvedAt: null,
        rejectedAt: null,
        rejectionReason: null,
        rejectionNote: null,
      };
  }
}
