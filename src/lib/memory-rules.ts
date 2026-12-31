// Limites e regras da Memória controlável (DEC-047). Puro — usado pela tela,
// pelas rotas e pelo serviço.
import { z } from "zod";

import { DEFAULT_BRAND_ID } from "@/lib/brand";

/** Regra: curta, vai inteira no prompt. */
export const MEMORY_RULE_MAX = 1000;
/** Exemplo: um carrossel completo cabe aqui. */
export const MEMORY_EXAMPLE_MAX = 6000;
/** Quantas regras podem ser "sempre usar" (todas entram em todo prompt). */
export const MEMORY_PINNED_MAX = 8;

const FACTORY_RULE_PREFIX = "manual:";
const FACTORY_EXAMPLE_PREFIX = "manual-episodic:";

/** Cada marca tem a sua cópia; a de fábrica mantém os ids de antes (DEC-048). */
const scoped = (brandId: string, id: string) =>
  brandId === DEFAULT_BRAND_ID ? id : `${brandId}:${id}`;
export const factoryRuleId = (brandId: string, id: string) =>
  `${FACTORY_RULE_PREFIX}${scoped(brandId, id)}`;
export const factoryExampleId = (brandId: string, id: string) =>
  `${FACTORY_EXAMPLE_PREFIX}${scoped(brandId, id)}`;

/** Veio de `config/` (e não foi escrita na interface). */
export function isFactoryMemory(id: string): boolean {
  return (
    id.startsWith(FACTORY_RULE_PREFIX) || id.startsWith(FACTORY_EXAMPLE_PREFIX)
  );
}

const content = z
  .string()
  .trim()
  .min(10, "escreva ao menos 10 caracteres")
  .max(MEMORY_EXAMPLE_MAX, `no máximo ${MEMORY_EXAMPLE_MAX} caracteres`);
const category = z
  .string()
  .trim()
  .regex(/^[a-z0-9-]{1,40}$/, "categoria inválida")
  .nullable();
const kind = z.enum(["PROCEDURAL", "EPISODIC"]);

export const memoryCreateSchema = z.object({
  kind,
  content,
  category: category.default(null),
  pinned: z.boolean().default(false),
});
export type MemoryCreate = z.infer<typeof memoryCreateSchema>;

export const memoryPatchSchema = z
  .object({
    content: content.optional(),
    category: category.optional(),
    pinned: z.boolean().optional(),
    active: z.boolean().optional(),
  })
  .refine(
    (p) => Object.values(p).some((v) => v !== undefined),
    "nada para mudar",
  );
export type MemoryPatch = z.infer<typeof memoryPatchSchema>;

/** Por que esta entrada não pode ficar assim, ou `null` se pode. */
export function memoryShapeError(e: {
  kind: "PROCEDURAL" | "EPISODIC";
  content: string;
  pinned: boolean;
}): string | null {
  if (!e.pinned) return null;
  if (e.kind !== "PROCEDURAL") {
    return "Só regras podem ser “sempre usar”; exemplos são longos demais para todo prompt.";
  }
  if (e.content.length > MEMORY_RULE_MAX) {
    return `Uma regra “sempre usar” tem no máximo ${MEMORY_RULE_MAX} caracteres.`;
  }
  return null;
}
