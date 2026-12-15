# Design system PRAGMATIC

Referências usadas e como cada uma virou decisão concreta:

| Referência | O que tiramos dela | Onde está |
|---|---|---|
| **Brad Frost** (Atomic Design) | Componentes em níveis: tokens → átomos → moléculas → organismos → templates → páginas. Página nunca estiliza do zero, só compõe. | `src/design-system/` |
| **Figma** (Variables, Auto layout) | Tokens em formato W3C DTCG, grade de 4 px, escala tipográfica numérica, raios e sombras nomeados. O mesmo JSON alimenta o Tailwind e pode ser importado no Figma. | `src/design-system/tokens.json` |
| **Zeno Rocha** (Resend, Dracula) | Quase monocromático, bordas de 1 px, botão principal escuro, menu lateral claro com item ativo em "chip", atalho de teclado visível, tipografia com tracking negativo nos títulos. | Layouts e átomos |
| **Jony Ive** | Redução: nada decorativo, cor só onde há significado, alinhamento à grade, movimento curto e discreto (120–180 ms, só opacidade e transform). | Em tudo |
| **Jakob Nielsen** | As 10 heurísticas de usabilidade, auditadas abaixo. | Ver tabela |

A marca aparece no símbolo dourado, no nome em Marcellus e na cor do botão principal (azul-marinho `#022135`). O painel azul do login é o único bloco grande de cor.

## Tokens (parâmetros para o Figma)

Fonte única: `src/design-system/tokens.json`. Para levar ao Figma: plugin Tokens Studio → Import → JSON → este arquivo (ou converter para Figma Variables).

| Grupo | Valores |
|---|---|
| Espaço (gap/padding do Auto layout) | 4, 8, 12, 16, 20, 24, 32, 40, 48, 64 px |
| Tipo (tamanho/linha) | 12/16, 13/20, 14/20, 16/24, 18/28, 20/28, 24/32, 30/36. Inter 400/500/600; Marcellus só no nome |
| Raio | 4 (selo), 6 (botão, campo), 8 (cartão), 12 (modal) |
| Altura de controle | 32 / 36 px no desktop, 44 px no celular |
| Sombra | `xs` botão secundário e campo; `sm` item ativo; `overlay` menus e modais. Cartões não têm sombra |
| Cor | `brand` (marinho), `gold` (símbolo), `neutral` (cinzas puxados para o azul), semânticas `text`, `surface`, `border`, `action` |
| Movimento | 120 ms (hover), 180 ms (padrão), 240 ms (painéis); `cubic-bezier(0.2, 0, 0, 1)` |
| Layout | cabeçalho 56 px, menu lateral 248 px, conteúdo até 1152 px |

Contraste dos pares principais: texto `neutral-900` 17,6:1; texto secundário `neutral-500` 5,51:1 (4,86:1 sobre `neutral-100`); borda de campo `neutral-400` 3,61:1; botão principal branco sobre `brand-900` 15,9:1; dourado `gold-300` só sobre o marinho (8,58:1), em branco só decorativo.

## Inventário (Atomic Design)

| Nível | Componentes | Especificação (Figma) |
|---|---|---|
| Átomos | `Button` (primary, secondary, ghost, danger, success), `IconButton`, `Input`, `Select`, `Textarea`, `Badge`, `Spinner`, `Busy`, `Kbd` | Botão: altura 36 (44 no celular), padding horizontal 12, gap 6, raio 6, texto 14/500. Selo: altura 20, padding 6, raio 4, texto 12/500 |
| Moléculas | `Field`, `StatCard`, `InfoRow`, `Tabs`, `Pagination`, `EmptyState`, `ErrorBox`, `Breadcrumbs` | Campo: rótulo 12–14/500 acima, gap 6, erro abaixo. Indicador: padding 20×16, rótulo 13 cinza, valor 24/600 |
| Organismos | `Card`, `StatGroup`, `Modal` (+ `useDialog`), `PageHeader` | Cartão: borda 1, raio 8, cabeçalho 48 de altura, corpo com padding 20. Modal: raio 12, sombra overlay |
| Templates | `AppLayout` (equipe), `PortalApp` (cliente), `LoginPage` | Menu 248, cabeçalho 56, conteúdo 1152 com margem 32 |
| Páginas | `src/pages/*`, `src/portal/*` | Só compõem os níveis acima |

`src/components/ui.tsx` reexporta o design system, então os imports antigos continuam funcionando.

## Heurísticas de Nielsen

| # | Heurística | Como o sistema atende |
|---|---|---|
| 1 | Visibilidade do estado | Botões mostram carregando e ficam bloqueados; listas esmaecem com `aria-busy` ao recarregar; painel mostra a última verificação de vencimentos; aviso de quantas notificações não lidas |
| 2 | Linguagem do mundo real | Termos do escritório: certidão, validade, regularização, protocolo, dossiê. Datas e horas no fuso de São Paulo |
| 3 | Controle e liberdade | Esc fecha menus e modais e devolve o foco; descartar mensagem de WhatsApp revoga o link; documentos nunca são sobrescritos (versões) |
| 4 | Consistência e padrões | Um conjunto de componentes para equipe e portal; mesmos selos de status; mesmo cabeçalho de página |
| 5 | Prevenção de erros | Confirmação antes de arquivar e revogar; tarefa de renovação não duplica; consentimento exigido antes de liberar WhatsApp; campos obrigatórios marcados |
| 6 | Reconhecer em vez de lembrar | Caminho (breadcrumbs) nas páginas de detalhe; item ativo do menu destacado; abas com contagem |
| 7 | Flexibilidade e eficiência | Ctrl/⌘ K ou `/` abre a busca de qualquer tela; filtros ficam na URL (dá para salvar e compartilhar) |
| 8 | Estética e minimalismo | Cor só em estados que pedem atenção; cartões sem sombra; menu claro; indicadores agrupados por assunto |
| 9 | Ajudar a reconhecer e corrigir erros | Erro do campo logo abaixo dele, com causa e o que fazer; mensagens do banco traduzidas (ex.: "E-mail ou senha incorretos") |
| 10 | Ajuda e documentação | Textos de apoio nos campos e estados vazios explicando o que vai aparecer ali; `docs/` com a operação |
