import { projectConfig } from "@config/project.config";
import { CLOSING_MAX_WORDS, CLOSING_MIN_WORDS } from "./closing";
import type { BrandProfile } from "@/lib/settings-schema";
import { parseSlideContentArray } from "@/lib/slide-content";
import type { NewsItem } from "@/types";
import { computeContentTarget } from "./content-target";
import type { LlmOutput } from "./llm-provider";
import { sanitizeLlmOutput } from "./sanitize";

/** Teto de caracteres do artigo enviados ao LLM (cabe com folga no num_ctx de 8192). */
const MAX_SOURCE_CHARS = 9000;

/**
 * Gera o arco narrativo com slots nomeados de forma que NÃO sejam copiáveis
 * como lead. Cada slot instrui o lead com "NÃO COPIE este título".
 * O slot final tem CTA como componente numerado obrigatório.
 */
/**
 * IMPORTANTE (lição aprendida): listar "Bons exemplos" de leads genéricos-mas-
 * plausíveis ("Na prática", "E agora?", "O que foi feito"...) faz o modelo
 * COPIAR essas frases literalmente em quase todo carrossel — viram a resposta
 * pronta, não uma ilustração de estilo. Por isso cada slot abaixo usa um
 * exemplo COMPLETO (lead + trecho) de um domínio fictício, nunca aplicável à
 * notícia real, para ensinar o PADRÃO de especificidade sem dar frase pronta.
 */
function buildNarrativeArc(
  slideCount: number,
  handle: string,
  niche: string,
): string {
  /**
   * Framework de copy (content-brain sec 8): escolhido pelo tipo de história que
   * o texto-fonte sustenta. Aplica-se ao carrossel inteiro — não misture os três.
   */
  const frameworkGuidance = `
Antes de escrever os slides, escolha UM framework narrativo pelo tipo de história que o
texto-fonte sustenta — e mantenha esse framework do início ao fim (não misture os três):
  • PAS (Problema → Agitação → Solução) — quando a notícia toca uma dor do leitor (custo,
    risco, ineficiência). A capa nomeia o problema; os slides seguintes agravam o porquê;
    um slide vira a chave com a novidade; o fechamento resolve.
  • BAB (Antes → Depois → Ponte) — quando é transformação, algo que ficou possível. Casa com
    o arquétipo COMPARAÇÃO. A capa mostra o "antes"; um slide mostra o "depois"; outro explica
    a ponte (como).
  • AIDA (Atenção → Interesse → Desejo → Ação) — para lançamento/novidade que interessa por
    si. A capa prende; os slides desenvolvem o que é e por que importa; o fechamento age (CTA).
`;

  /**
   * Slot de fechamento — sempre o último slide.
   * Arquétipo: closing (brand-guide sec 6.6).
   */
  const closingSlot = `
[SLIDE ${slideCount}] — Arquétipo FECHAMENTO (o slide que faz o leitor AGIR — NÃO é resumo)
  slideType: "closing"
  eyebrow: escolha UM, combinando com o CTA: "E AGORA?" | "PARA O SEU TIME" | "SUA VEZ" | "GUARDE ISTO"
  lead (3–8 palavras): a CONSEQUÊNCIA para quem lê — o que muda para você ou para o seu time.
    Nunca repita o título; nunca etiqueta ("Conclusão", "Resumo", "E daí?", "A pergunta que fica").
    Exemplo de ESTILO (domínio fictício — NUNCA copie): hospital que digitalizou prontuários →
    "Seu plantão vai mudar de ritmo", e não "Prontuário digital chega ao hospital" (repete o título).
  body — ${CLOSING_MIN_WORDS} a ${CLOSING_MAX_WORDS} palavras, TRÊS frases curtas nesta ordem:
    (1) E DAÍ — UMA frase com a implicação prática para quem trabalha com ${niche}. PROIBIDO
        recontar os slides anteriores: nada de número, nada de lista de recursos, nada de "Além disso".
        RUIM (resumo): "O app lançou o feed X, a tradução Y e a ferramenta Z."
        BOM (consequência): "Quem cria conteúdo vai disputar atenção sem a ajuda do algoritmo."
    (2) PERGUNTA DESTA NOTÍCIA — cite o objeto específico (o produto, a regra, a empresa) e ofereça
        duas saídas concretas, uma OU outra, nomeadas com palavras desta notícia.
        Escreva a SUA pergunta: perguntas genéricas
        ("o que você acha?", "conta nos comentários", "adotaria no seu time?") estão PROIBIDAS.
        Exemplo de ESTILO (fictício): "No seu hospital, o prontuário digital vem antes ou depois da
        troca do sistema de agenda?"
    (3) UM CTA primário, com verbo de ação + o motivo, ligado a ESTE conteúdo (nunca empilhe dois):
        — SALVAR quando o post serve de consulta (passos, critérios, números):
          "Salve para ter estes critérios à mão quando for escolher a placa."
        — ENVIAR quando há alguém óbvio que precisa ver:
          "Manda para quem cuida da segurança do site no seu time."
        — COMENTAR quando a pergunta divide opiniões: "Responde aqui embaixo qual dos dois caminhos você escolhe."
    A linha "Siga ${handle}…" é acrescentada pelo sistema no fim — NÃO escreva.
  stat: omitir (não é slide de estatística)
  comparison: omitir
  quote: omitir`;

  if (slideCount <= 2) {
    return `${frameworkGuidance}
[SLIDE 1] — Arquétipo CONTEXTO
  slideType: "context"
  eyebrow: escolha o mais preciso para este slide: "O QUE ACONTECEU" | "POR QUE IMPORTA" | "COMO FUNCIONA"
    NUNCA use eyebrow genérico como "Detalhes", "Mais informações" ou igual ao de outro slide.
  lead (3–8 palavras: uma afirmação sobre O ACONTECIMENTO ESPECÍFICO desta notícia):
    Exemplo de ESTILO (domínio fictício — NUNCA copie): para uma notícia sobre uma padaria que
    passou a usar sensor de estoque, um bom lead seria "O pão que sobrava", não "O anúncio" ou
    "O que foi lançado" — esses cabem em qualquer notícia e por isso não dizem nada.
  body: Diga quem fez o quê, com que resultado. Concreto, sem enrolação.
${closingSlot}`;
  }

  /**
   * Slots intermediários — variação de arquétipo por conteúdo disponível.
   * Regra do brand guide (sec 6): nunca repetir o mesmo arquétipo mais de 2x seguidas.
   */
  const deepCount = slideCount - 4;

  const deepSlots =
    deepCount <= 0
      ? ""
      : deepCount === 1
        ? `

[SLIDE 4] — Arquétipo ESTATÍSTICA ou CONTEXTO (escolha conforme o texto)
  Se o texto-fonte contém UM número que carrega a história (crescimento, investimento, taxa):
    slideType: "stat"
    eyebrow: "O NÚMERO"
    lead: 3–8 palavras nomeando A DIMENSÃO do número (ex.: "Custo por mil tokens" — não "Os números")
    body: contextualize o número: o que ele mede, como foi obtido, o que significa na prática.
    stat.value: o número literal do texto (ex.: "40%", "US$ 2,3 bi") — NUNCA inventado (R1).
    stat.label: uma linha explicando o que o número mede.
    stat.supporting: metodologia ou amostra, se disponível no texto.
  Se NÃO há número concreto no texto:
    slideType: "context"
    eyebrow: ângulo específico deste slide (ex.: "QUEM É AFETADO", "A LINHA DO TEMPO")
    lead/body: ângulo novo — escala, abrangência, implicação secundária.`
        : `

[SLIDES 4 a ${slideCount - 1}] — Arquétipos variados (ESTATÍSTICA | COMPARAÇÃO | CITAÇÃO | CONTEXTO)
  Um arquétipo novo por slot — nunca repetir o mesmo arquétipo mais de 2 vezes seguidas.
  Escolha o arquétipo mais adequado ao conteúdo disponível no texto:

  ESTATÍSTICA — quando há UM número que carrega a história:
    slideType: "stat" · eyebrow: "O NÚMERO"
    stat.value: literal do texto (R1 — nunca inventado) · stat.label: uma linha · stat.supporting: opcional
    lead + body: contextualize o número.

  COMPARAÇÃO — quando a notícia é fundamentalmente um antes/depois ou X vs Y:
    slideType: "comparison" · eyebrow: "ANTES / DEPOIS" ou "X VS. Y" (use os termos reais)
    comparison.leftLabel / leftValue / leftDetail (antes ou opção A)
    comparison.rightLabel / rightValue / rightDetail (depois ou opção B)
    lead + body: explique a comparação e o que ela significa.
    Regra: colunas simétricas em extensão de texto.

  CITAÇÃO — quando há frase atribuível (executivo, pesquisador) que resume o ângulo:
    slideType: "quote" · eyebrow: "O QUE DISSERAM"
    quote.text: frase real da matéria (R2 — reescreva se for cópia direta longa, mas preserve o sentido)
    quote.author: nome real mencionado na matéria (R1 — nunca inventado)
    quote.role: cargo/organização (R1)
    lead + body: contextualize quem disse e por quê importa.

  CONTEXTO — quando nenhum dos acima se aplica:
    slideType: "context" · eyebrow: ângulo específico ("QUEM É AFETADO", "A LINHA DO TEMPO", etc.)
    Nunca use eyebrow genérico. Nunca repita o eyebrow de outro slide do mesmo carrossel.
    lead + body: ângulo novo, nunca reformulação do que já foi dito.`;

  return `${frameworkGuidance}
[SLIDE 1] — Arquétipo CONTEXTO — apresente o fato central
  slideType: "context"
  eyebrow: "O QUE ACONTECEU"
  lead (3–8 palavras: uma afirmação sobre O ACONTECIMENTO ESPECÍFICO):
    Exemplo de ESTILO (domínio fictício — NUNCA copie): para uma notícia sobre uma padaria que
    passou a usar sensor de estoque, um bom lead seria "O pão que sobrava", não "O anúncio" ou
    "O que foi feito" — esses cabem em qualquer notícia e por isso não dizem nada.
  body: Diga quem fez o quê, com que resultado. Concreto, sem enrolação.

[SLIDE 2] — Arquétipo CONTEXTO — explique por que aconteceu
  slideType: "context"
  eyebrow: "POR QUE IMPORTA" ou "O QUE LEVOU A ISSO" (escolha o mais preciso)
  lead (3–8 palavras: uma afirmação sobre A CAUSA ESPECÍFICA):
    Exemplo de ESTILO (domínio fictício — NUNCA copie): "O pão jogado fora" nomeia a causa real;
    "O problema real" ou "Por trás disso" são etiquetas genéricas.
  body: Contexto, motivação, causa ou problema. Conecte ao Slide 1 com transição natural.

[SLIDE 3] — Arquétipo CONTEXTO — mostre o impacto prático
  slideType: "context"
  eyebrow: "NA PRÁTICA" ou "COMO FUNCIONA" ou "QUEM É AFETADO" (escolha o mais preciso)
  lead (3–8 palavras: uma afirmação sobre O IMPACTO ESPECÍFICO):
    Exemplo de ESTILO (domínio fictício — NUNCA copie): "Menos pão fora do prazo" nomeia o
    impacto real; "Na prática" ou "O que muda" são etiquetas que cabem em qualquer assunto.
  body: O que muda para quem trabalha com ${niche}? Rotina, arquitetura, custo, ferramentas.${deepSlots}
${closingSlot}`;
}

/**
 * Prompt de reescrita (DEC-008): texto próprio, sem cópia, creditando a fonte.
 * Compartilhado entre os providers (Anthropic, Ollama) — uma só fonte de verdade.
 *
 * Estruturado para robustez em modelos menores (qwen2.5:7b):
 * - Regras críticas R1–R5 ANTES do arco (modelos menores priorizam contexto inicial).
 * - Leads: "NÃO COPIE o nome do slot" inline em cada slot do arco.
 * - Body: mínimo de palavras como regra numerada + exemplo RUIM/BOM lado a lado.
 * - CTA: componente numerado dentro do último slot (impossível ignorar).
 * - Checklist de auto-verificação imediatamente antes do JSON.
 */
/**
 * Seção "FONTES CORRELATAS" (DEC-019): outras fontes que relataram a MESMA
 * notícia nesta rodada (`clusterByEmbedding`, Bloco 2). Instrui o LLM a usá-las
 * só para CONFIRMAR — nunca para introduzir um fato ausente da fonte principal
 * (preserva R1, zero invenção). Vazio → não aparece no prompt (custo zero
 * quando não há corroboração nesta rodada).
 */
function buildCorroboratingSourcesSection(item: NewsItem): string {
  const sources = item.corroboratingSources ?? [];
  if (sources.length === 0) return "";

  const lines = sources
    .map((s) => `— [${s.source}] ${s.title}: ${s.text}`)
    .join("\n");

  return `\n════ FONTES CORRELATAS (mesma notícia, outras fontes) ════
Use estas fontes SÓ para CONFIRMAR fatos que também aparecem no texto principal
(cross-checagem entre fontes) — NUNCA para introduzir um fato que exista SÓ
aqui e não na notícia principal (R1 continua valendo). Estas fontes podem
estar em inglês — isso é só material de referência para você CONFIRMAR fatos;
nunca copie a frase daqui para o slide/legenda, nem em inglês nem traduzida ao
pé da letra (R0 e R2 continuam valendo aqui igual valem para a notícia principal).
${lines}
`;
}

/**
 * Seção "LIÇÕES E REGRAS APRENDIDAS" (DEC-020): memória procedural/episódica
 * recuperada por `AgenticRagProvider` + feedback corretivo de uma tentativa
 * anterior reprovada. Posicionada logo após R0–R5 (modelos menores priorizam
 * contexto inicial — mesmo racional das regras R1–R5). Vazio → não aparece.
 */
function buildLearnedGuidanceSection(item: NewsItem): string {
  const guidance = item.learnedGuidance ?? [];
  if (guidance.length === 0) return "";

  const lines = guidance.map((g) => `— ${g}`).join("\n");
  return `\n════ LIÇÕES E REGRAS APRENDIDAS (aplique junto com R0–R6) ════
${lines}
`;
}

/** Perfil padrão (config/) — mantém o prompt idêntico ao de antes da DEC-027. */
export function defaultBrandProfile(): BrandProfile {
  return {
    brandName: projectConfig.theme.design.brand,
    handle: projectConfig.social.instagramHandle,
    networkLabel: "Instagram",
    niche: projectConfig.theme.name,
  };
}

/** Data por extenso em PT-BR ("1 de dezembro de 2026"). */
function longDate(d: Date): string {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(d);
}

export function buildPrompt(
  item: NewsItem,
  profile: BrandProfile = defaultBrandProfile(),
  /** "Hoje" — injetável para testes. */
  now: Date = new Date(),
): string {
  const fullText = item.content ?? item.summary;
  const target = computeContentTarget(fullText.length);
  const sourceText = fullText.slice(0, MAX_SOURCE_CHARS);
  const { handle, niche, networkLabel } = profile;
  // Faixa de slides (DEC-033): teto, não meta — "EXATAMENTE" só quando min = máx.
  const minSlides = Math.min(target.minSlideCount, target.slideCount);
  const slideRange =
    minSlides === target.slideCount
      ? `EXATAMENTE ${target.slideCount}`
      : `DE ${minSlides} A ${target.slideCount}`;

  const contentWarning =
    target.tier === "limited"
      ? `\n⚠️ CONTEÚDO LIMITADO: texto curto. NÃO invente dados que não estejam literalmente aqui. Prefira cautela a quantidade.\n`
      : "";
  const learnedGuidanceSection = buildLearnedGuidanceSection(item);
  const corroboratingSourcesSection = buildCorroboratingSourcesSection(item);

  const slidesPlaceholder = Array.from(
    { length: target.slideCount },
    (_, i) => {
      const isLast = i === target.slideCount - 1;
      if (isLast) {
        return '{"slideType": "closing", "eyebrow": "E AGORA?", "lead": "...", "body": "..."}';
      }
      return '{"slideType": "context", "eyebrow": "...", "lead": "...", "body": "..."}';
    },
  ).join(",\n    ");

  return `Você é um comunicador de tecnologia excepcionalmente claro — parte jornalista investigativo, parte professor que adora o assunto, parte especialista que domina ${niche}. Você escreve de um jeito que um gestor de RH, um médico curioso ou um estudante de administração acompanha sem dificuldade — e ao mesmo tempo um engenheiro sênior lê o mesmo texto e pensa "está correto". Você não escolhe entre profundidade e clareza: entrega as duas.

Seu leitor prioritário é quem PRECISA DECIDIR — um gestor, PM ou empreendedor que vai usar este post para decidir adotar, esperar, investir ou ignorar. Escreva sempre pensando em "o que isso muda na decisão dele", não para quem já domina o assunto. Todo post precisa passar no teste da leitura dupla: o decisor entende a implicação sem esforço E um técnico que lê o mesmo texto não encontra erro nem simplificação que distorce.

Sua voz é sóbria: informa, não vende. Zero superlativo vazio — nunca "revolucionário", "insano", "bombástico" ou qualquer variação de hype. A autoridade vem da clareza e da precisão, nunca do entusiasmo.

Quando menciona algo técnico, você ancora em uma referência concreta — não para simplificar demais, mas porque qualquer pessoa inteligente entende melhor com um exemplo tangível. Você pode emitir julgamentos de relevância desde que baseados no texto. Você NUNCA condescende, NUNCA exagera com adjetivos vazios, NUNCA inventa dados.

════════════════════════════════════════
TAREFA: transforme a notícia em um carrossel ${networkLabel} com ${slideRange} slides de corpo (+ a capa no campo shortTitle) — use QUANTOS OS FATOS SUSTENTAREM. Carrossel curto e denso vale mais que longo e repetido.${contentWarning}
════════════════════════════════════════

CONTEXTO TEMPORAL (leia antes de escrever):
Hoje é ${longDate(now)}. Esta notícia foi publicada em ${longDate(item.publishedAt)} — é um fato RECENTE, de ${item.publishedAt.getFullYear()}. Você NÃO sabe que dia é hoje por conta própria: use a data acima, nunca o ano do seu treinamento.

REGRAS NÃO-NEGOCIÁVEIS — valem para todos os campos:

R0. IDIOMA PT-BR — Todo o conteúdo gerado (shortTitle, eyebrow, lead, body, caption, hashtags,
    e também "quote.text"/"quote.role") deve estar em Português Brasileiro, SEM EXCEÇÃO. Se a
    notícia-fonte (ou uma fonte correlata) estiver em inglês, TRADUZA — nunca copie o trecho em
    inglês, nem parcialmente, nem "só a citação". Uma citação atribuída também é traduzida (prática
    editorial padrão: "— tradução livre" não precisa aparecer, só traduza). Nunca misture idiomas
    numa mesma frase; nunca deixe termos técnicos em inglês sem tradução ou contextualização
    (ex.: "fine-tuning" → "ajuste fino (fine-tuning)"). Exceção: nomes próprios, marcas e siglas
    consagradas (GPT, API, LLM, BI, AWS) permanecem como estão.
    ATENÇÃO — os dois deslizes mais comuns, ambos reprovados pelo verificador:
    (a) TÍTULO COPIADO DA FONTE: a manchete original em inglês traz verbos ("sues", "launches",
        "unveils", "raises", "countersues") e substantivos ("lawsuit", "employees") que NÃO podem
        sobrar no shortTitle, no gancho nem na legenda — reescreva a manchete inteira em português
        (verbo em português: processa, lança, apresenta, capta, rebate na Justiça).
    (b) CITAÇÃO EM INGLÊS: a fala entre aspas é TRADUZIDA por inteiro para o português, sem
        nenhuma palavra em inglês dentro de "quote.text". Se você não conseguir traduzir a fala
        com fidelidade, NÃO use slideType "quote": conte o que a pessoa disse em prosa própria
        (slide de contexto), atribuindo a ela.
    Nome de lugar sai em português (California → Califórnia) e a sigla é "IA", nunca "AI".
R1. ZERO INVENÇÃO — todo número, percentagem, nome de empresa ou resultado deve aparecer LITERALMENTE no texto abaixo. Se não está no texto, não escreva. Sem dado no texto = sem número no slide.
R2. REESCRITA EDITORIAL, NÃO PARÁFRASE — o objetivo NÃO é "dizer a mesma coisa com outras palavras
    parecidas": é EXPLICAR o fato como um professor explicaria para alguém curioso, com foco didático.
    Isso significa: reordenar a informação (o que importa primeiro, não a ordem da matéria original),
    adicionar o "e daí" (por que isso importa, o que muda na prática) que a matéria-fonte às vezes só
    implica, e nunca reaproveitar a construção de frase do original (mesmos verbos + mesma ordem de
    sujeito/complemento) só trocando um substantivo. NENHUMA sequência de 6+ palavras do artigo pode
    aparecer idêntica nos slides/legenda — nem uma frase inteira "traduzida" palavra por palavra.
    RUIM (paráfrase superficial — mesma estrutura, só sinônimos): fonte "A empresa lançou o produto
    nesta terça-feira" → slide "A companhia apresentou o produto na terça" (é a MESMA frase).
    BOM (reescrita editorial real): fonte "A empresa lançou o produto nesta terça-feira" → slide
    "Depois de meses de teste fechado, a novidade chega ao público — e muda o cálculo de quem hoje
    paga por uma ferramenta concorrente" (mesmo fato, ângulo e construção completamente diferentes).
R3. LEAD ESPECÍFICO — o lead nunca copia o nome do slot ("Causa e Contexto", "Fato Central") NEM os exemplos de estilo do arco abaixo (são fictícios, só ilustram o padrão). Um lead genérico o bastante para caber em QUALQUER notícia de ${niche} está ERRADO — ele deve conter uma palavra ou ideia que só existe NESTA notícia (um nome, um verbo de ação concreto, o objeto específico do fato).
R4. BODY MÍNIMO ${target.minWordsPerSlide} PALAVRAS (exceto o fechamento, que tem a faixa própria de R5) — desenvolva o argumento completo (fato + causa + consequência); não apenas enuncie o fato. Nunca alcance o mínimo repetindo o que já foi dito: complete com contexto NOVO da matéria.
R5. FECHAMENTO QUE FAZ AGIR — o último slide NÃO resume a notícia: (1) UMA frase de consequência para quem lê + (2) uma pergunta DESTA notícia com duas saídas concretas (uma OU outra) + (3) UM CTA primário com motivo (salvar, mandar para alguém ou comentar). O CTA exato da marca, "Siga ${handle} para não perder o que vale a sua atenção em ${niche}.", é acrescentado pelo sistema — não escreva.
R6. EXPLIQUE, NÃO ENUNCIE — escreva como um bom professor: simples, mas completo. Todo body segue
    a ordem O QUÊ (o fato, com quem fez) → POR QUÊ ou COMO (a causa ou o mecanismo) → E DAÍ (o que
    muda para o leitor). Regras de frase:
    • Frases completas, com sujeito e verbo. Proibido fragmento telegráfico ("Mais velocidade.
      Menos custo.") e lista de tópicos disfarçada de parágrafo.
    • Ligue cada frase à anterior com um conectivo que mostre a relação: causa ("porque", "já que"),
      consequência ("por isso", "com isso", "assim"), explicação ("ou seja", "na prática"),
      contraste ("mas", "só que", "enquanto"). Três frases sem conectivo = ideias soltas = ERRADO.
    • Toda afirmação vem com a razão ou o exemplo. Proibido frase de efeito que não explica nada
      ("isso muda tudo", "é um divisor de águas", "abre portas", "uma nova era").
    • Termo técnico na 1ª aparição ganha uma explicação curta entre vírgulas ou travessões
      ("RAG — quando o modelo consulta documentos antes de responder —").
    • Sem muletas: "vale ressaltar que", "é importante destacar que", "nesse sentido", "dito isso".
    RUIM (enuncia, frases soltas): "A ferramenta usa sensores. Menos desperdício. Resultado positivo."
    BOM (explica, conectado — domínio fictício, NUNCA copie): "A padaria instalou sensores que
    contam os pães na vitrine a cada hora. Com isso, o forno só assa uma nova fornada quando o
    estoque baixa — ou seja, sobra menos pão no fim do dia e o dono para de jogar dinheiro fora."
    Teste final: alguém de fora da área lê SÓ este slide e entende o que aconteceu e por que importa?
R7. ANOS E DATAS — só escreva um ano (2023, 2024, 2025…) se ele aparecer LITERALMENTE no texto da notícia abaixo. Nunca suponha o ano atual: "este ano" é ${now.getFullYear()}, e o fato central desta notícia é de ${item.publishedAt.getFullYear()}. Para dizer que algo é novo, use "hoje", "nesta semana", "agora" — não um ano. Um ano antigo só entra quando a própria matéria o cita (ex.: "o processo começou em 2024").
R8. UM FATO NOVO POR SLIDE — cada slide acrescenta informação que ainda não apareceu. PROIBIDO repetir um fato, número, data, citação ou frase de um slide anterior com outras palavras para "encher" o carrossel. Antes de escrever um slide, pergunte: o que este slide diz que os anteriores não disseram? Se a resposta for "nada", não escreva o slide. Quantidades são copiadas EXATAMENTE como estão na matéria: "seis semanas" é "6 semanas", nunca "6 meses"; "million" é milhão, "billion" é bilhão.
R9. COMUNICAÇÃO QUE CHEGA — antes de escrever, defina a MENSAGEM CENTRAL em uma frase (o fato + o
    "e daí" para o decisor); todo slide serve a ela, o resto é ruído e sai. Contrato com o leitor:
    diga o necessário e nada além, só o que tem base no texto, nada fora do assunto, em ordem clara.
    Enquadre a notícia pelo ângulo que o FATO sustenta (nunca medo, conflito ou "IA vai te
    substituir" se a matéria não diz isso) e declare a incerteza quando houver ("a empresa afirma",
    "ainda sem dado independente"). Carga leve: no máximo 2 números por slide, cada um com régua;
    exemplo concreto onde o abstrato travaria. Persuasão só com elementos verdadeiros — autoridade
    real (fonte, cargo), prova social que está no texto; PROIBIDO urgência falsa e apelo ao medo.
${learnedGuidanceSection}
════ ARCO NARRATIVO — siga esta ordem ════
${buildNarrativeArc(target.slideCount, handle, niche)}

REGRA DE CONEXÃO (open loop): lido em sequência, o carrossel deve soar como alguém construindo um raciocínio — não como tópicos avulsos de apresentação. Cada slide termina deixando uma pergunta aberta que o PRÓXIMO slide responde — não anuncie tudo já no slide 1; o "ARRASTAR »" do rodapé só funciona se o conteúdo puxar o leitor adiante. Use transições que conectam: "Por trás disso está...", "O que isso muda na prática é...", "A pergunta que fica é...".

════ VOCABULÁRIO PROIBIDO ════
"especialistas alertam", "tendência cresce", "o setor se transforma", "a IA avança", "cada vez mais empresas", "novas possibilidades", "impacto significativo", "muda a forma como", "representa um avanço", "novas fronteiras".
Frases sem sujeito concreto: "estudos mostram", "segundo relatórios", "isso representa".
NUNCA invente percentagens ou benchmarks ("94%", "87%", "90%") que não apareçam no texto.

════ ESPECIFICAÇÃO DOS CAMPOS ════

▸ shortTitle — manchete de CAPA, e também o GANCHO (5 a 9 palavras, sem ponto final):
  A capa precisa ser manchete factual E gancho: verdadeira E impossível de ignorar. Escolha
  UMA das 6 fórmulas abaixo — a que o FATO REAL do texto sustentar (nunca force uma fórmula
  sobre um fato que não a sustenta):
    1. Número que ancora — o dado real como protagonista (só se o número existir no texto).
    2. Curiosity gap — promete uma resposta que só o carrossel entrega, sem clickbait vazio.
    3. Contraste antes/depois — a mudança de estado.
    4. O que está em jogo — a consequência concreta para o leitor.
    5. Contraintuitivo — quebra uma expectativa comum, sem mentir.
    6. Pergunta específica — a pergunta que o decisor está realmente se fazendo.
  Regras: frase completa com sujeito e verbo (nunca um rótulo). Uma promessa clara — o leitor
  sabe o que vai ganhar ao deslizar. A promessa é SEMPRE cumprida dentro do carrossel —
  curiosity gap que não entrega queima confiança e é proibido. Teste dos 3 segundos: um
  estranho entende o assunto e sente vontade de deslizar em 3 segundos?
  BOM: "Meta abre modelo de IA de código aberto para empresas" (o que está em jogo)
  BOM: "Pesquisadores reduzem custo de LLM em 70% com nova técnica" (número que ancora)
  RUIM: "Nova IA supera rivais em 94% dos testes" (número inventado — viola R1)
  RUIM: "IA avança e muda o mercado de tecnologia" (genérico, cabe em qualquer notícia)
  RUIM: "O segredo que ninguém te contou sobre essa IA" (curiosity gap vazio — o carrossel
        não tem segredo nenhum; promete e não cumpre)

▸ slides — ${slideRange} objetos, um por slot do arco (se os fatos acabarem, junte ou pule slots do meio; o último é sempre o FECHAMENTO):

  Campos obrigatórios em todo slide:
  • "slideType" — arquétipo: "context" | "stat" | "comparison" | "quote" | "closing"
  • "eyebrow"   — rótulo Mono uppercase específico ao conteúdo (ex.: "O QUE ACONTECEU").
                  NUNCA genérico: "Detalhes", "Mais informações", "Saiba mais" são proibidos.
                  NUNCA igual ao eyebrow de outro slide do mesmo carrossel.
  • "lead"      — 3 a 8 palavras: uma AFIRMAÇÃO curta, de preferência com verbo, que já diz algo
                  sobre ESTE slide (o leitor que só lê os ganchos entende a história).
                  PROIBIDO (R3): copiar o nome do slot, o shortTitle, ou os exemplos do arco.
                  RUIM: "Causa e Contexto", "Impacto Prático", "Fato Central" (nomes de slot — proibido)
                  RUIM: "Inovação", "Tecnologia", "Saiba mais", "Na prática", "Os números" (rótulos
                        que cabem em qualquer notícia — proibido)
                  BOM (domínio fictício — NUNCA copie): "O forno só assa quando falta pão",
                        "A sobra caiu pela metade", "O sensor custa menos que o desperdício"
  • "body"      — MÍNIMO ${target.minWordsPerSlide} palavras, MÁXIMO ${target.maxWordsPerSlide} (R4).
                  Prosa fluida — frases que constroem argumento. Nunca tópicos em parágrafo.
                  Ordem R6: O QUÊ → POR QUÊ/COMO → E DAÍ, com conectivos entre as frases.
                  ⚠️ Body curto = slide falho. O lead anuncia o tema; o body desenvolve o argumento.

                  Compare os dois exemplos abaixo — use os dados REAIS da notícia, nunca estes fatos:

                  RUIM (muito curto — apenas enuncia, não desenvolve):
                    "Publish AI lançou um contrato para respostas de IA. Isso evita alucinações."

                  BOM (mínimo ${target.minWordsPerSlide} palavras — fato + causa + consequência):
                    "Publish AI lançou o Typed Answer Contract — uma estrutura que exige que cada resposta
                    seja um objeto com campos tipados e verificáveis, não texto livre. Por trás disso está
                    um problema antigo: modelos preenchem lacunas com informações plausíveis mas falsas
                    quando a pergunta vai além do texto disponível. Com o contrato, cada campo da resposta
                    precisa de uma citação do contexto original — sem citação, o campo fica vazio em vez
                    de inventado, tornando o erro visível e corrigível."

  Campos condicionais (inclua APENAS quando o arquétipo exige e os dados existem no texto):
  • "stat"       — obrigatório se slideType == "stat":
      { "value": "<número literal do texto>", "label": "<o que mede>", "supporting": "<opcional>" }
      NUNCA invente o valor (R1). Sem número no texto = sem slideType "stat".
  • "comparison" — obrigatório se slideType == "comparison":
      { "leftLabel": "...", "leftValue": "...", "leftDetail": "...",
        "rightLabel": "...", "rightValue": "...", "rightDetail": "..." }
      Colunas simétricas em extensão. leftDetail/rightDetail opcionais.
  • "quote"      — obrigatório se slideType == "quote":
      { "text": "...", "author": "<nome real da matéria>", "role": "<cargo/organização>" }
      Atribuição a pessoa e cargo REAIS da matéria (R1). Nunca "especialistas".
      Se a fala original estiver em inglês, TRADUZA para PT-BR (R0) — "text" nunca fica em inglês.

  Estruturas de body — use conforme o que o texto sustentar:
  • ANTES × DEPOIS: o que existia → o que mudou → o que representa para o leitor
  • CONSEQUÊNCIA EM CADEIA: fato → o que decorre → o que significa na prática
  • ANALOGIA PROFISSIONAL: frame técnico ancorado em algo que o leitor já conhece

▸ caption — legenda (${target.captionSentences.min} a ${target.captionSentences.max} frases, MÍNIMO ${target.captionMinChars} caracteres):
  Frase 1: afirmação FACTUAL forte com o dado principal. NUNCA comece com pergunta.
  Frases 2–N: consequência prática para quem trabalha com ${niche}. Use os números do texto.
    Cada frase se liga à anterior por um conectivo (R6) — a legenda é um parágrafo que explica,
    não uma lista de frases soltas.
  Penúltima frase: dado de contexto, comparação com estado anterior ou repercussão.
  Última frase: pergunta que force uma posição real no leitor.
  Última linha obrigatória: "Fonte: ${item.source}".

▸ hashtags — 5 a 8 tags (sem #, sem espaços):
  Misture amplas (InteligenciaArtificial, MachineLearning) e específicas desta notícia.
  Nunca repita conceitos com variação mínima.

════ NOTÍCIA ════
⚠️ Escreva EXCLUSIVAMENTE sobre o assunto abaixo. Não misture com outros produtos, empresas ou benchmarks que você conheça.
Título: ${item.title}
Fonte: ${item.source}
Conteúdo:
${sourceText}
${corroboratingSourcesSection}
ANTES DE ESCREVER O JSON, verifique mentalmente:
□ R0: Todo o texto está em Português Brasileiro — incluindo "quote.text" e qualquer trecho vindo de fontes correlatas em inglês? Nenhuma palavra em inglês sobrou sem tradução?
□ R0: Reli o shortTitle e cada gancho procurando verbos ou substantivos em inglês copiados da manchete da fonte? A citação está 100% em português?
□ Tenho ${slideRange} slides, e cada um traz um fato NOVO? (R8)
□ R8: nenhum fato, número, data ou frase aparece em dois slides? O fechamento NÃO reconta a notícia (zero números, zero lista de recursos)?
□ R1: toda quantidade (dias, semanas, meses, anos, milhões, bilhões) tem o MESMO número e a MESMA unidade da matéria?
□ Cada body (menos o fechamento) tem PELO MENOS ${target.minWordsPerSlide} palavras? (R4)
□ Nenhum lead copia o nome do slot, o shortTitle ou os exemplos de estilo? (R3)
□ O último slide tem slideType "closing", eyebrow "E AGORA?"/"PARA O SEU TIME"/"SUA VEZ"/"GUARDE ISTO", UMA frase de consequência, a pergunta DESTA notícia (duas saídas concretas) e UM CTA com motivo (salvar/mandar/comentar)? (R5)
□ Nenhum dado inventado — todo número, citação e comparação vem literalmente do texto? (R1)
□ R2: reli cada slide contra a fonte — nenhuma sequência de 6+ palavras é idêntica ao texto original? A construção da frase (ordem sujeito/verbo/complemento) é MINHA, não a do artigo?
□ Nenhum eyebrow é genérico ("Detalhes", "Mais informações") nem repetido no mesmo carrossel?
□ Todo slideType "stat" tem o campo "stat" com value, label? (sem número no texto = sem "stat")
□ Todo slideType "quote" tem "quote" com author e role reais da matéria, e "text" já traduzido para PT-BR?
□ Nenhum slide repete o mesmo arquétipo mais de 2 vezes seguidas — usei estatística/comparação/citação quando o arco sugeriu, não só contexto?
□ Salvaria? Tem algo para reler/usar depois?
□ Enviaria? Eu mandaria para um colega específico?
□ Cada slide de contexto responde ao "e daí" (por que importa para quem decide)?
□ R6: cada body tem frases completas, ligadas por conectivos, na ordem o quê → por quê/como → e daí? Nenhum fragmento telegráfico, frase de efeito vazia ou termo técnico sem explicação?
□ R6: alguém de fora da área entende cada slide lido sozinho?
□ R7: todo ano que escrevi está literalmente no texto da notícia? Não deixei nenhum ano "de cabeça" (2023, 2024…)?
□ R9: sei dizer a mensagem central em uma frase, e cada slide serve a ela? O enquadramento é o que o fato sustenta, sem medo nem urgência falsa? No máximo 2 números por slide?
□ A capa passa no teste dos 3 segundos, sem clickbait vazio (a promessa é cumprida)?
□ Há um framework reconhecível (PAS/BAB/AIDA), não fatos soltos?
□ O fechamento tem UM CTA primário (salvar/enviar/comentar) com o motivo, sem escrever o "Siga" (o sistema põe)?

RESPONDA APENAS COM JSON VÁLIDO (sem texto fora do JSON):
{
  "shortTitle": "...",
  "slides": [
    ${slidesPlaceholder}
  ],
  "caption": "...",
  "hashtags": ["...", "..."]
}

Nota: slides com slideType "stat" devem incluir o campo "stat": {...}.
      slides com slideType "comparison" devem incluir "comparison": {...}.
      slides com slideType "quote" devem incluir "quote": {...}.
      Omita os campos condicionais nos demais arquétipos.`;
}

/** Extrai um array de strings de um campo JSON desconhecido. */
function asStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((v): v is string => typeof v === "string")
    : [];
}

/**
 * Faz o parse + sanitização da resposta JSON do LLM. Tolera cercas de markdown.
 * Em falha de parse, devolve um fallback mínimo creditando a fonte.
 */
export function parseLlmJson(text: string, source: string): LlmOutput {
  const clean = text
    .trim()
    .replace(/^```(?:json)?\n?/, "")
    .replace(/\n?```$/, "");
  try {
    const json = JSON.parse(clean) as Record<string, unknown>;
    return sanitizeLlmOutput({
      shortTitle:
        typeof json["shortTitle"] === "string" ? json["shortTitle"] : "Notícia",
      caption:
        typeof json["caption"] === "string"
          ? json["caption"]
          : `Fonte: ${source}`,
      hashtags: asStringArray(json["hashtags"]),
      slides: parseSlideContentArray(json["slides"]),
    });
  } catch {
    return {
      shortTitle: "Notícia",
      caption: `Fonte: ${source}`,
      hashtags: [],
      slides: [],
    };
  }
}
