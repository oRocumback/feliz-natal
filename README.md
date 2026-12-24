# Feliz Natal

Cartão de Natal com neve que se acumula de verdade: dá para juntar a neve do
chão e do telhado, rolar bolas, empilhar bonecos e atirá-los uns nos outros.

Site estático. Sem backend, sem canvas de jogo pronto, sem engine de física.
`npm run build` → ~48 KB (14 KB gzip).

```powershell
npm install; npm run dev
```

## A página

Uma página só, rolável, em três faixas:

| faixa | o que é |
|---|---|
| nuvem (topo) | o campo do nome. A pessoa digita, o botão desce a tela sozinho. Rolando para cima, a nuvem volta |
| cenário | céu, casa, árvores, cerca — e a área de brincar |
| faixa branca | "Feliz Natal, {nome}". **Altura fixa**: em tela grande a sobra toda vira área de brincar |

O cenário é **SVG**, não imagem. Por isso o modo noturno é troca de variáveis
(com lua, estrelas e janelas acesas) em vez de um filtro por cima, e por isso
ele escala sem borrar. Telas largas ganham **só mais árvores e pinheiros** —
uma segunda casa roubaria o ponto focal.

Noite entre 18:30 e 06:30 pelo relógio local, com botão sol/lua para forçar.

## Arquitetura

```
src/
  scene/layout.ts    uma única fonte de verdade para as medidas da tela
  sim/heightfield.ts o terreno de neve: um Float32Array, uma coluna a cada 3 px
  sim/flakes.ts      os flocos, em Structure of Arrays, pool de tamanho fixo
  sim/roof.ts        a neve do telhado e da chaminé
  sim/world.ts       bolas, bonecos, colisões — e o `tuning`
  render/draw.ts     só desenha; nunca muta nada
  input/pointer.ts   Pointer Events → intenções
  theme.ts           dia/noite
  ui/greeting.ts     o nome
```

A neve do chão **não** é um monte de partículas guardadas: é um heightfield de
uma dimensão. Floco que encosta vira altura e some do pool. É isso que permite
cavar, acumular e desmoronar a 120 Hz sem o custo crescer com o tempo.

Passo fixo de 1/120 s com acumulador, trava anti-espiral, pausa em
`visibilitychange`. Zero alocação dentro do laço.

## As decisões que custaram caro

**Nada de Matter.js / Rapier / Box2D.** Corpos rígidos pressupõem terreno
estático; aqui o terreno é a mecânica.

**A bola ara a COLUNA INTEIRA de neve**, não uma fatia fina. Logo
`dr/dx = h·grow / (2πr)` — e não o `dr/dx = sink·grow/2π` que eu supus de
início e errou por ~6×. Consequência boa: com pouca neve a bola cresce devagar,
com muita cresce rápido.

**Só a faixa nova sob a borda de ataque alimenta o crescimento.** Cavar a
pegada inteira a cada tick fazia a bola engordar parada, porque o desmoronamento
devolvia neve ao buraco e ela comia a mesma neve 120×/s.

**O `baseY` do boneco só anda para baixo.** Ele não sobe quando a neve sobe — a neve o
cobre; mas a neve descendo o traz junto, senão ele fica pendurado no ar. Os
bonecos são desenhados *antes* do campo justamente por isso; cavando,
eles reaparecem.

**Teto por coluna, não teto único.** Com um teto só, a crista da neve vira uma
régua reta assim que satura.

**Cores do `<use>` vão como atributo com `var()`.** CSS externo não alcança o
shadow tree de um `<use>` — era por isso que as copas apareciam pretas. E as
variáveis precisam de `@property { syntax: '<color>' }` para animar na
transição dia/noite.

**A neve do telhado é `clip-path: inset()` dirigido por variável CSS.** O teste
de raspagem usa a MESMA conta em Y do clip; um teste pelo parâmetro do segmento
quebra, porque as duas águas correm em sentidos opostos.

## Regras do jogo

- Boneco de **no máximo 3 bolas**. 2 bolas: olhos, nariz e mãos. 3 bolas: o
  mesmo + cachecol e três botões
- A bola de cima pode ter **no máximo 110%** do raio da de baixo; acima disso o
  boneco desmorona
- Bola **arremessada** (solta acima de `shatter`) ou caída de altura desmancha o
  **boneco inteiro e ela mesma** — nenhuma bola fica de pé. A neve
  volta para o chão como monte
- O telhado **escorrega sozinho** a cada 9–21 s e se recompõe devagar
- A neve acumula com freio `(1 − h/teto)²`: ~5 min até o nível da casa, aí
  assenta sozinha em 3,5 s. O botão ↓ força isso na hora. **Bolas e bonecos
  nunca são tocados**

## Ajustar o feel

Os números que definem a sensação estão em `tuning`, em `src/sim/world.ts`. Em
dev o mundo está no console:

```js
__world.tuning.grow = 0.6   // vale na hora
__world.tuning.snowfall = 6
```

| | |
|---|---|
| `seed` | neve que já existe ao abrir (fração da altura do cenário) |
| `snowfall` | px/s antes do freio |
| `autoReset` | fração do cenário que dispara o assentamento |
| `grow` | quanto da neve arada vira raio |
| `maxR` | `Infinity`: a bola não tem teto, só acaba a neve |
| `shatter` | velocidade a partir da qual o impacto desmancha |
| `giveBack` | quanto da bola desmanchada volta como neve |

**O impacto não olha a velocidade na hora da batida.** O atrito freia a bola no
caminho, então julgar pela velocidade do impacto fazia o mesmo arremesso
quebrar de perto e não quebrar de longe. A bola carrega uma marca `thrown`
desde o lançamento, e ela vale o voo inteiro.

**A colisão é varrida (segmento), não pontual.** A 120 Hz uma bola arremessada
forte anda dezenas de px por tick e atravessava alvos finos sem nunca se
sobrepor a eles.
