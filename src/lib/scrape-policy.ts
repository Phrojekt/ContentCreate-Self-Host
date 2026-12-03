// Política de coleta que respeita privacidade e termos de uso (DEC-035). Puro.
//
// Redes sociais NÃO são lidas por scraping de HTML: os termos da Meta (e de
// LinkedIn, TikTok, X) proíbem coleta automatizada, e as páginas misturam
// dados pessoais de terceiros (comentários, marcações, rostos). Conteúdo do
// Instagram entra SÓ pela API oficial (`InstagramSource`, Business Discovery),
// de contas comerciais públicas que o dono escolheu acompanhar.

/** Domínios (e subdomínios) que a esteira nunca baixa por HTTP cru. */
const NO_SCRAPE_DOMAINS = [
  "instagram.com",
  "cdninstagram.com",
  "facebook.com",
  "fb.com",
  "fbcdn.net",
  "threads.net",
  "threads.com",
  "whatsapp.com",
  "linkedin.com",
  "licdn.com",
  "tiktok.com",
  "tiktokcdn.com",
  "x.com",
  "twitter.com",
  "twimg.com",
];

/** O host pertence a uma rede social protegida? */
export function isNoScrapeHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  return NO_SCRAPE_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));
}

/** Atalho para URLs completas (URL inválida → `false`, outra guarda cuida). */
export function isNoScrapeUrl(raw: string): boolean {
  try {
    return isNoScrapeHost(new URL(raw).hostname);
  } catch {
    return false;
  }
}
