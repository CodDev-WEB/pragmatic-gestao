# Interface: padrão visual e acessibilidade

Identidade PRAGMATIC aplicada sobre fundo branco: azul-marinho `#022135` (marca) e dourado `#dcb484` (símbolo e detalhes), medidos na capa oficial. Nome em Marcellus (serifa, tracking largo); textos de interface em Inter. Símbolo extraído da capa em `public/brand/` (dourado para fundo azul, dourado escuro para fundo branco) e favicon.

Registro: formal e contido. Menu lateral claro, cantos de 6–8 px, bordas em vez de sombras, cores sólidas, dados compactos. Sombra só no que flutua. Detalhes de tokens, componentes e heurísticas em `docs/DESIGN-SYSTEM.md`.

## Regras aplicadas

| Regra | Antes | Agora |
|---|---|---|
| Contraste de texto (≥ 4,5:1) | `slate-400` em branco 2,56:1 | `slate-500` 4,76:1; azul `brand-600` 9,38:1 |
| Borda de campo e botão (≥ 3:1) | `slate-300` 1,48:1 | `#7b8aa0` 3,51:1 |
| Texto branco no botão de sucesso | `emerald-600` 3,77:1 | `emerald-700` 5,48:1 |
| Dourado | não existia | detalhes em fundo azul (`gold-300` 8,58:1); em fundo branco só decorativo, texto dourado usa `gold-600` 4,64:1 / `gold-700` 6,58:1 |
| Cores de gráfico (≥ 3:1) | suspenso 2,56:1, renovado 2,54:1, dispensado 1,48:1 | `#64748b` 4,76:1, `#9a6b33` 4,64:1, `#334155` |
| Indicadores | 11 cartões iguais com barra colorida no topo | 3 faixas por assunto (Documentos, Renovações, Solicitações); cor só no número quando pede atenção |
| Cartões | `rounded-2xl` + sombra em tudo | 6 px, borda, sem sombra |
| Selos de status | pílula com bolinha | retângulo pequeno com texto |
| Gradientes | menu, cabeçalho do portal e login | cores sólidas |
| Textos | "Olá! Aqui está…", travessões, lista de três vantagens no login | títulos diretos ("Situação documental"), frases simples |
| Foco | contorno padrão do navegador | anel visível em tudo, skip link, foco vai ao `<main>` na troca de rota, título da aba atualizado |
| Modais e menu lateral | sem Esc/prender foco | `role=dialog`, Esc fecha o de cima, Tab preso, fundo `inert`, foco volta à origem |
| Notificações e pesquisa | botão 36 px, sem `aria-expanded`, sem Esc | 44 px no celular, `aria-expanded`/`combobox`, Esc fecha e devolve o foco |
| Alvos de toque | 32–36 px | ≥ 44 px no celular (botões, abas, menu, itens de lista) |
| Campos no celular | 14 px (iPhone dá zoom) | 16 px no celular, 14 px a partir de 640 px |
| Formulários | rótulo envolvendo o campo, erro solto | `label for`, `aria-describedby`, `aria-invalid`, erro com `role=alert`; login com mostrar/ocultar senha e "Entrando…" |
| Gráficos | sem resumo | `role="img"` com resumo em texto, legenda neutra, tooltip |
| Altura de tela | `100vh` | `100dvh` com `100vh` de reserva |
| Movimento | sem controle | só opacidade/transform, `prefers-reduced-motion` respeitado |
| Rolagem lateral em 375 px | painel (462 px) e contatos do portal (416 px) | nenhuma (verificado em 375, 768, 1024 e 1440 px, equipe e cliente) |
| Carga inicial | ~930 kB de JS (gráficos sempre) | ~476 kB; páginas e gráficos carregam por rota |

## O que ficou de fora

- Modo escuro: não pedido e dobraria a verificação de contraste.
- Tabelas viram cartões no celular: hoje rolam dentro do próprio contêiner, sem rolar a página.
