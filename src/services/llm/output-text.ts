// Acesso uniforme aos TEXTOS de um `LlmOutput` (título, legenda e cada campo
// de texto dos slides). Usado pela higienização determinística e pelo reparo
// de idioma (DEC-031), que precisam ler e regravar os mesmos campos.
//
// Chaves: "title", "caption", "s<i>.<campo>" (ex.: "s4.body", "s4.quote.text").
// Não entram: números/valores (`stat.value`, `*Value`), nomes de autor e
// hashtags — não são prosa e não devem ser traduzidos.

import type { SlideContent } from "@/types";
import type { LlmOutput } from "./llm-provider";

type Setter = (s: SlideContent, v: string) => void;

const SLIDE_FIELDS: {
  path: string;
  get: (s: SlideContent) => string | undefined;
  set: Setter;
}[] = [
  { path: "lead", get: (s) => s.lead, set: (s, v) => void (s.lead = v) },
  { path: "body", get: (s) => s.body, set: (s, v) => void (s.body = v) },
  {
    path: "eyebrow",
    get: (s) => s.eyebrow,
    set: (s, v) => void (s.eyebrow = v),
  },
  {
    path: "stat.label",
    get: (s) => s.stat?.label,
    set: (s, v) => void (s.stat && (s.stat.label = v)),
  },
  {
    path: "stat.supporting",
    get: (s) => s.stat?.supporting,
    set: (s, v) => void (s.stat && (s.stat.supporting = v)),
  },
  {
    path: "cmp.leftLabel",
    get: (s) => s.comparison?.leftLabel,
    set: (s, v) => void (s.comparison && (s.comparison.leftLabel = v)),
  },
  {
    path: "cmp.leftDetail",
    get: (s) => s.comparison?.leftDetail,
    set: (s, v) => void (s.comparison && (s.comparison.leftDetail = v)),
  },
  {
    path: "cmp.rightLabel",
    get: (s) => s.comparison?.rightLabel,
    set: (s, v) => void (s.comparison && (s.comparison.rightLabel = v)),
  },
  {
    path: "cmp.rightDetail",
    get: (s) => s.comparison?.rightDetail,
    set: (s, v) => void (s.comparison && (s.comparison.rightDetail = v)),
  },
  {
    path: "quote.text",
    get: (s) => s.quote?.text,
    set: (s, v) => void (s.quote && (s.quote.text = v)),
  },
  {
    path: "quote.role",
    get: (s) => s.quote?.role,
    set: (s, v) => void (s.quote && (s.quote.role = v)),
  },
];

/** Todos os campos de prosa preenchidos, por chave estável. */
export function collectTextFields(output: LlmOutput): Record<string, string> {
  const out: Record<string, string> = {};
  if (output.shortTitle?.trim()) out["title"] = output.shortTitle;
  if (output.caption?.trim()) out["caption"] = output.caption;
  (output.slides ?? []).forEach((slide, i) => {
    for (const f of SLIDE_FIELDS) {
      const v = f.get(slide);
      if (v?.trim()) out[`s${i}.${f.path}`] = v;
    }
  });
  return out;
}

/** Cópia do output com os campos informados substituídos (chaves desconhecidas são ignoradas). */
export function applyTextFields(
  output: LlmOutput,
  fields: Record<string, string>,
): LlmOutput {
  const next: LlmOutput = {
    ...output,
    ...(fields["title"] !== undefined ? { shortTitle: fields["title"] } : {}),
    ...(fields["caption"] !== undefined ? { caption: fields["caption"] } : {}),
    slides: (output.slides ?? []).map((s) => ({
      ...s,
      ...(s.stat ? { stat: { ...s.stat } } : {}),
      ...(s.comparison ? { comparison: { ...s.comparison } } : {}),
      ...(s.quote ? { quote: { ...s.quote } } : {}),
    })),
  };
  next.slides!.forEach((slide, i) => {
    for (const f of SLIDE_FIELDS) {
      const v = fields[`s${i}.${f.path}`];
      if (v !== undefined) f.set(slide, v);
    }
  });
  return next;
}

/** Aplica `fn` a todo campo de prosa (título, legenda e slides). */
export function mapTextFields(
  output: LlmOutput,
  fn: (text: string) => string,
): LlmOutput {
  const fields = collectTextFields(output);
  const mapped: Record<string, string> = {};
  for (const [k, v] of Object.entries(fields)) mapped[k] = fn(v);
  return applyTextFields(output, mapped);
}
