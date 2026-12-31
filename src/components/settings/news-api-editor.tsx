"use client";

import { useState } from "react";

import { BusyLabel } from "@/components/ui/busy-label";
import { callApi } from "@/components/ui/client-api";
import type { NewsApiQuerySetting } from "@/lib/settings-schema";

const input =
  "h-10 rounded-[10px] border border-line-field bg-surface px-3 text-sm text-ink";
const btn =
  "h-10 rounded-[10px] border border-line-field bg-surface px-3 text-[13px] font-medium text-ink disabled:opacity-50";

const LANGUAGES = { pt: "Português", en: "Inglês", es: "Espanhol" } as const;

/** Buscas em API de notícias da marca (NewsAPI). */
export function NewsApiEditor({
  initial,
  ready,
  onSaved,
}: {
  initial: NewsApiQuerySetting[];
  /** NEWS_API_KEY configurada no servidor. */
  ready: boolean;
  onSaved: (message: string) => void;
}) {
  const [queries, setQueries] = useState(initial);
  const [saved, setSaved] = useState(JSON.stringify(initial));
  const [text, setText] = useState("");
  const [language, setLanguage] = useState("pt");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function add() {
    const query = text.trim();
    if (query.length < 2) return;
    setQueries((list) => [
      ...list,
      {
        id: `busca-${Date.now().toString(36)}`,
        query,
        language,
        provider: "newsapi",
        enabled: true,
      },
    ]);
    setText("");
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await callApi("/api/settings", {
        method: "PATCH",
        body: { newsApiQueries: queries },
      });
      setSaved(JSON.stringify(queries));
      onSaved("Salvo — vale a partir da próxima rodada.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao salvar.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-label="Buscas em API de notícias"
      className="rounded-2xl border border-line bg-surface p-5 md:p-6"
    >
      <div className="mb-1 flex flex-wrap items-center justify-between gap-3">
        <h2 className="m-0 text-base font-semibold">
          Buscas em API de notícias{" "}
          <span className="font-mono text-[13px] font-medium text-muted">
            {queries.filter((q) => q.enabled).length} ativas de {queries.length}
          </span>
        </h2>
        <button
          type="button"
          disabled={JSON.stringify(queries) === saved || busy}
          onClick={() => void save()}
          className="h-11 rounded-[10px] border-0 bg-accent px-4 text-sm font-semibold text-white disabled:opacity-60"
        >
          <BusyLabel busy={busy} label="Salvar buscas" busyLabel="Salvando…" />
        </button>
      </div>
      <p className="m-0 mb-3 text-[13px] text-muted">
        Procura o assunto em muitos veículos de uma vez. Aceita OR e AND entre
        os termos.
      </p>
      {!ready && (
        <p className="m-0 mb-3 rounded-xl bg-warn-bg px-3 py-2 text-[13px] text-warn-ink">
          A chave da API de notícias não está configurada no servidor
          (NEWS_API_KEY). As buscas ficam salvas, mas só rodam depois disso.
        </p>
      )}
      <ul className="m-0 mb-3 flex list-none flex-col gap-2 p-0">
        {queries.map((q) => (
          <li key={q.id} className="flex flex-wrap items-center gap-2">
            <label className="flex min-w-0 flex-1 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={q.enabled}
                onChange={(e) =>
                  setQueries((list) =>
                    list.map((x) =>
                      x.id === q.id ? { ...x, enabled: e.target.checked } : x,
                    ),
                  )
                }
              />
              <span className="break-words">{q.query}</span>
            </label>
            <span className="text-xs text-muted">
              {LANGUAGES[q.language as keyof typeof LANGUAGES] ?? q.language}
              {q.enabled ? "" : " · pausada"}
            </span>
            <button
              type="button"
              aria-label={`Remover a busca ${q.query}`}
              onClick={() =>
                setQueries((list) => list.filter((x) => x.id !== q.id))
              }
              className={`${btn} text-discard`}
            >
              Remover
            </button>
          </li>
        ))}
        {queries.length === 0 && (
          <li className="text-sm text-muted">Nenhuma busca cadastrada.</li>
        )}
      </ul>
      <div className="flex flex-wrap gap-2">
        <label htmlFor="news-query" className="sr-only">
          Nova busca
        </label>
        <input
          id="news-query"
          value={text}
          maxLength={300}
          placeholder="Ex.: renda fixa OR tesouro direto"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          className={`${input} min-w-[180px] flex-1`}
        />
        <label htmlFor="news-lang" className="sr-only">
          Idioma da busca
        </label>
        <select
          id="news-lang"
          value={language}
          onChange={(e) => setLanguage(e.target.value)}
          className={input}
        >
          {Object.entries(LANGUAGES).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={add}
          disabled={text.trim().length < 2}
          className={btn}
        >
          Adicionar
        </button>
      </div>
      {error && (
        <p role="alert" className="m-0 mt-3 text-sm text-discard">
          {error}
        </p>
      )}
    </section>
  );
}
