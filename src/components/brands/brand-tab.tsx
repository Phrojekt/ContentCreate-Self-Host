"use client";

import { useEffect } from "react";

import { rememberBrand } from "./open-brand";

/**
 * O cookie vale para o navegador todo, mas cada aba pode estar em uma marca.
 * Ao voltar para uma aba, a marca dela volta a valer — senão o próximo clique
 * abriria a tela da outra marca.
 */
export function BrandTab({ id }: { id: string }) {
  useEffect(() => {
    const claim = () => {
      if (document.visibilityState === "visible") rememberBrand(id);
    };
    window.addEventListener("focus", claim);
    document.addEventListener("visibilitychange", claim);
    return () => {
      window.removeEventListener("focus", claim);
      document.removeEventListener("visibilitychange", claim);
    };
  }, [id]);
  return null;
}
