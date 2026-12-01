/**
 * Rótulo de botão com estado "ocupado" que NÃO muda a largura do botão.
 *
 * Trocar "Salvar" por "Salvando…" encolhia/alargava o botão; em linhas com
 * `flex-wrap` isso fazia os vizinhos pularem de linha ou de lugar logo depois
 * do clique. Aqui os dois textos ocupam a mesma célula de grid: o botão fica
 * com a largura do MAIOR deles e só a visibilidade alterna.
 */
export function BusyLabel({
  busy,
  label,
  busyLabel,
}: {
  busy: boolean;
  label: React.ReactNode;
  busyLabel: React.ReactNode;
}) {
  return (
    <span className="inline-grid place-items-center">
      <span
        className={`col-start-1 row-start-1 ${busy ? "invisible" : ""}`}
        aria-hidden={busy}
      >
        {label}
      </span>
      <span
        className={`col-start-1 row-start-1 inline-flex items-center gap-2 ${
          busy ? "" : "invisible"
        }`}
        aria-hidden={!busy}
      >
        <span
          aria-hidden="true"
          className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
        />
        {busyLabel}
      </span>
    </span>
  );
}
