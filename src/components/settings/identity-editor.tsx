"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { callApi } from "@/components/ui/client-api";
import { btnDanger, btnSecondary, Dialog } from "@/components/ui/dialog";
import { Toast, useToast } from "@/components/ui/toast";
import {
  SOCIAL_NETWORKS,
  type AppSettingsData,
  type SocialNetwork,
} from "@/lib/settings-schema";
import { CategoriesEditor } from "./categories-editor";
import { ImageryEditor } from "./imagery-editor";
import { PaletteEditor } from "./palette-editor";
import { BusyLabel } from "@/components/ui/busy-label";

type Profile = AppSettingsData["profile"];
type Colors = AppSettingsData["colors"];

const card = "rounded-2xl border border-line bg-surface p-5 md:p-6";
const input =
  "h-11 w-full rounded-[10px] border border-line-field bg-surface px-3 text-sm text-ink";
const btnPrimary =
  "h-11 rounded-[10px] border-0 bg-accent px-4 text-sm font-semibold text-white disabled:opacity-60";

export function IdentityEditor({
  initial,
  isFactoryBrand,
}: {
  initial: AppSettingsData;
  /** Só a marca de `config/` tem perfil e fontes de fábrica (DEC-048). */
  isFactoryBrand: boolean;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const { toast, show, hide } = useToast();
  const [profile, setProfile] = useState<Profile>(initial.profile);
  const [colors, setColors] = useState<Colors>(initial.colors);
  const [categories, setCategories] = useState(initial.categories);
  const [imagery, setImagery] = useState(initial.imagery);
  const [resetCount, setResetCount] = useState(0);
  const [busy, setBusy] = useState<"profile" | "colors" | "reset" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [confirmReset, setConfirmReset] = useState(false);

  const profileDirty =
    JSON.stringify(profile) !== JSON.stringify(initial.profile);
  const colorsDirty = JSON.stringify(colors) !== JSON.stringify(initial.colors);

  async function save(section: "profile" | "colors") {
    setBusy(section);
    setError(null);
    try {
      await callApi("/api/settings", {
        method: "PATCH",
        body: section === "profile" ? { profile } : { colors },
      });
      show({
        message:
          section === "profile"
            ? "Perfil salvo — vale para os próximos rascunhos."
            : "Cores salvas — prévias e exportações já usam as novas cores.",
      });
      setVersion((v) => v + 1);
      startTransition(() => router.refresh());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao salvar.");
    } finally {
      setBusy(null);
    }
  }

  async function reset() {
    setBusy("reset");
    try {
      const res = await callApi<{ settings: AppSettingsData }>(
        "/api/settings/reset",
      );
      setProfile(res.settings.profile);
      setColors(res.settings.colors);
      setCategories(res.settings.categories);
      setImagery(res.settings.imagery);
      setResetCount((n) => n + 1);
      setConfirmReset(false);
      setVersion((v) => v + 1);
      show({
        message: isFactoryBrand
          ? "Padrão de fábrica restaurado."
          : "Visual padrão restaurado.",
      });
      startTransition(() => router.refresh());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao restaurar.");
    } finally {
      setBusy(null);
    }
  }

  const setP = (patch: Partial<Profile>) =>
    setProfile((p) => ({ ...p, ...patch }));

  return (
    <>
      {error && (
        <p
          role="alert"
          className="m-0 rounded-xl bg-discard-soft px-4 py-3 text-sm text-discard"
        >
          {error}
        </p>
      )}

      <section aria-label="Perfil" className={card}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="m-0 text-base font-semibold">Perfil</h2>
          <button
            type="button"
            disabled={!profileDirty || busy !== null}
            onClick={() => void save("profile")}
            className={btnPrimary}
          >
            <BusyLabel
              busy={busy === "profile"}
              label="Salvar perfil"
              busyLabel="Salvando…"
            />
          </button>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="brand" className="text-[13px] font-semibold">
              Nome da marca
            </label>
            <input
              id="brand"
              maxLength={40}
              value={profile.brandName}
              onChange={(e) => setP({ brandName: e.target.value })}
              className={input}
            />
            <span className="text-xs text-muted">
              Aparece no topo de cada slide.
            </span>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="handle" className="text-[13px] font-semibold">
              Perfil (@)
            </label>
            <input
              id="handle"
              maxLength={41}
              value={profile.handle}
              onChange={(e) => setP({ handle: e.target.value })}
              className={input}
            />
            <span className="text-xs text-muted">
              Vai no CTA final: “Siga {profile.handle || "@perfil"}…”
            </span>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="network" className="text-[13px] font-semibold">
              Rede social
            </label>
            <select
              id="network"
              value={profile.network}
              onChange={(e) =>
                setP({ network: e.target.value as SocialNetwork })
              }
              className={input}
            >
              {Object.entries(SOCIAL_NETWORKS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <span className="text-xs text-muted">
              Muda o texto do prompt e os rótulos. O formato (carrossel 4:5) e a
              exportação para o agendador são os mesmos.
            </span>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="niche" className="text-[13px] font-semibold">
              Tema / nicho
            </label>
            <input
              id="niche"
              maxLength={60}
              value={profile.niche}
              onChange={(e) => setP({ niche: e.target.value })}
              placeholder="Ex.: IA e Dados, Finanças pessoais, Saúde digital"
              className={input}
            />
            <span className="text-xs text-muted">
              Diz ao assistente sobre o que é o perfil. As notícias buscadas
              seguem as palavras do tema em Fontes.
            </span>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="audience" className="text-[13px] font-semibold">
              Para quem você escreve
            </label>
            <textarea
              id="audience"
              rows={3}
              maxLength={300}
              value={profile.audience}
              onChange={(e) => setP({ audience: e.target.value })}
              placeholder="Ex.: pais de primeira viagem que querem decidir com calma"
              className={`${input} h-auto py-2.5 leading-normal`}
            />
            <span className="text-xs text-muted">
              Completa a frase “Seu leitor prioritário é…” no pedido ao
              assistente.
            </span>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="tone" className="text-[13px] font-semibold">
              Tom de voz
            </label>
            <textarea
              id="tone"
              rows={3}
              maxLength={200}
              value={profile.tone}
              onChange={(e) => setP({ tone: e.target.value })}
              placeholder="Ex.: próxima e bem-humorada, sem perder a precisão"
              className={`${input} h-auto py-2.5 leading-normal`}
            />
            <span className="text-xs text-muted">
              Completa a frase “Sua voz é…”. Regras mais específicas vão em
              Memória.
            </span>
          </div>
        </div>
      </section>

      <PaletteEditor
        colors={colors}
        onChange={setColors}
        onSave={() => void save("colors")}
        dirty={colorsDirty}
        busy={busy === "colors"}
        disabled={busy !== null}
      />

      <CategoriesEditor
        key={`cats-${resetCount}`}
        initial={categories}
        version={version}
        onSaved={(c) => {
          setCategories(c);
          setVersion((v) => v + 1);
          show({
            message:
              "Categorias salvas — valem para prévias, exportações e rodadas.",
          });
          startTransition(() => router.refresh());
        }}
      />

      <ImageryEditor
        key={`img-${resetCount}`}
        initial={imagery}
        onSaved={(message) => {
          show({ message });
          startTransition(() => router.refresh());
        }}
      />

      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setConfirmReset(true)}
          className={btnSecondary}
        >
          {isFactoryBrand
            ? "Restaurar padrão de fábrica"
            : "Restaurar visual padrão"}
        </button>
      </div>

      <Dialog
        open={confirmReset}
        role="alertdialog"
        maxWidth={480}
        onClose={() => setConfirmReset(false)}
        title={
          isFactoryBrand
            ? "Restaurar o padrão de fábrica?"
            : "Restaurar o visual padrão?"
        }
        description={
          isFactoryBrand
            ? "Perfil, cores, categorias, palavras-chave, fontes e imagens de reserva voltam ao que está em config/. Rascunhos e Memória não mudam."
            : "Cores, estilo e a limpeza automática da memória voltam ao padrão. Perfil, categorias, fontes, palavras e rascunhos não mudam."
        }
        footer={
          <>
            <button
              type="button"
              data-autofocus
              onClick={() => setConfirmReset(false)}
              className={btnSecondary}
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={busy === "reset"}
              onClick={() => void reset()}
              className={btnDanger}
            >
              <BusyLabel
                busy={busy === "reset"}
                label="Restaurar"
                busyLabel="Restaurando…"
              />
            </button>
          </>
        }
      />
      <Toast toast={toast} onClose={hide} />
    </>
  );
}
