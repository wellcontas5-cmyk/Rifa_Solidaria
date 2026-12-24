# Instruções para o Claude Code neste projeto

## O que é

Rifa solidária online — 100 números, R$15 cada, pagamento via Pix com envio de
comprovante pelo próprio site, confirmação manual pelo admin. Feita pra ajudar
o sogro do Wellington com tratamento de saúde. **Projeto temporário** — existe
só enquanto a rifa estiver rolando.

## Arquitetura — TEMPORÁRIA, reaproveitando o I.Merca

Este projeto **não tem GAS próprio**. O backend vive dentro do
`/media/wellington/BACKUP_1/repos/I_Merca/gas/backend.gs`, num bloco isolado
marcado como "RIFA SOLIDÁRIA — BLOCO TEMPORÁRIO" (procure por esse texto).
Motivo: reaproveitar a mesma implantação GAS e a mesma conta Google Drive do
I.Merca, sem precisar criar/implantar um Apps Script novo. Quando a rifa
acabar, o bloco é removido de lá (instruções de limpeza no topo do próprio
bloco, dentro do backend.gs do I.Merca).

- **Planilha da rifa:** própria, separada da master do I.Merca. ID vai na
  Script Property `RIFA_SHEET_ID` (não mexe nos dados de nenhum cliente real).
- **Pasta de comprovantes:** `Rifa Solidária — Comprovantes` no Drive da
  mesma conta do I.Merca, criada automaticamente na primeira vez que alguém
  envia um comprovante.
- **Token admin:** reaproveita o mesmo `ADMIN_TOKEN` do I.Merca (Script
  Properties) — não precisa gerar outro.
- **GitHub Pages:** repositório **separado** deste (`Rifa_Solidaria`), para
  não misturar com o código do I.Merca.

## Arquivos

| Arquivo | Papel |
|---|---|
| `src/index.html` + `src/app.js` | Página pública — grade de números, reserva, Pix, upload de comprovante |
| `admin/index.html` + `admin/app.js` | Painel do Wellington — confirmar pagamentos, cancelar reservas |
| `setup.md` | Passo a passo de configuração (planilha, Script Properties, gatilho) |

## Fluxo de status de cada número

```
disponivel
  │ clique + nome/telefone → rifaReservar
  ▼
reservado ───(sem comprovante em N minutos)───► disponivel  (automático, rifaLiberarExpiradas)
  │ envia comprovante → rifaEnviarComprovante
  ▼
aguardando_confirmacao ───(admin cancela)───► disponivel
  │ admin confirma → rifaAdminConfirmarPagamento
  ▼
vendido  (definitivo)
```

- Com nome/telefone mas **sem** comprovante → expira sozinho (padrão 30 min,
  configurável em `Config.tempo_reserva_minutos`).
- **Com** comprovante enviado → NÃO expira, fica travado até o admin confirmar
  ou cancelar manualmente, mesmo que demore horas/dias.

## Configuração do conteúdo (sem precisar editar código)

Tudo que aparece na página (chave Pix, foto do produto, data do sorteio etc.)
vem da aba **Config** da planilha da rifa — editar a planilha direto já
atualiza o site, sem precisar reimplantar o GAS.

## Sorteio — data decidida depois, perto do fim das vendas

`Config.sorteio_data_hora` começa **vazio** de propósito. Enquanto estiver
vazio, a página mostra o percentual de vendas (`vendidos / total_numeros`) e o
texto "sorteio marcado quando atingir X%" (`sorteio_percentual_gatilho`,
padrão 95). Quando as vendas estiverem perto da meta, o Wellington decide a
data e preenche `sorteio_data_hora` na planilha — a partir daí a página passa
a mostrar a data marcada em vez do percentual. Não criar lógica para disparar
isso sozinho; é decisão manual.

## Regras de desenvolvimento

- Toda edição de HTML/JS → perguntar ao usuário se quer que um agente revisor
  seja rodado, igual os outros projetos da família.
- Nunca commitar a URL do GAS como se fosse permanente — ela é do I.Merca,
  comentário no topo de cada `app.js` já avisa disso.
- Ao remover o projeto (depois da rifa), lembrar de limpar também o bloco
  temporário no `I_Merca/gas/backend.gs` e reimplantar o GAS do I.Merca sem
  ele.
- **Desligar tudo que é temporário:** rodar a função `rifaDesativarTudo` pelo
  editor do Apps Script do I.Merca — ela remove o gatilho automático e manda
  a planilha da rifa + a pasta de comprovantes pra lixeira do Drive (não
  apaga definitivo, fica recuperável por 30 dias). Depois disso ainda falta
  apagar a Script Property `RIFA_SHEET_ID` e o bloco de código manualmente —
  ver passo a passo completo em `setup.md`.

## Flag "é WhatsApp" por reserva

A aba `Numeros` tem uma 9ª coluna, `ehWhatsapp` (boolean), preenchida no
momento da reserva pelo checkbox "Esse número é WhatsApp" (marcado por
padrão) no modal público. Aparece no admin como `📱 WhatsApp` ou `☎️ não é
WhatsApp` ao lado do telefone, nas listas de pendentes e vendidos — útil pra
saber se dá pra chamar no WhatsApp ou se precisa ligar/mandar SMS. Limpa
sozinha junto com nome/telefone em toda reversão pra "disponível" (expiração
automática, recusa manual).

## Comprovante só aceita imagem

`src/app.js` valida o `type` do arquivo escolhido (`image/*` apenas) antes de
converter pra base64 — rejeita com mensagem clara se a pessoa mandar vídeo,
áudio, PDF etc. por engano. O `accept="image/*"` do `<input type="file">` é
só a sugestão do navegador (não impede nada sozinho); a validação de verdade
é o `if (arquivo.type.indexOf('image/') !== 0)` logo depois. O backend
(`rifaEnviarComprovante`) repete a mesma checagem em cima do `mimeType`
recebido — nunca confia só na validação do navegador, já que a ação pode ser
chamada direto por quem souber a URL do GAS.

## Sorteio gravado direto no admin (vídeo do sorteio)

Em vez de gravar o sorteio num app externo e subir o vídeo manualmente, o
admin tem um painel ("🎲 Gerar sorteio") que faz tudo sem sair da página:
sorteia, grava a tela e sobe pro Drive automaticamente.

**Fluxo completo (admin/app.js, bloco "SORTEIO GRAVADO NO NAVEGADOR"):**
1. "Carregar números elegíveis" busca via `rifaAdminListarVendidos` só os
   números `vendido` — números reservados, aguardando confirmação ou
   disponíveis NUNCA entram no sorteio.
2. "Gravar e sortear" pede a gravação de tela nativa do navegador
   (`getDisplayMedia`) e começa a gravar com `MediaRecorder`.
3. **Antes de sortear**, mostra um aviso em tela cheia (`#overlayAvisoSorteio`)
   explicando que só número vendido participa e que qualquer erro cancela o
   sorteio — com uma contagem regressiva de 5s visível, **tudo já gravado**.
   Isso é proposital: quem assistir o vídeo depois vê a regra sendo
   explicada antes do número sair, não só o resultado pronto.
4. Depois dos 5s, a animação roda (`rodarAnimacaoSorteio`) usando
   `crypto.getRandomValues` com rejeição de viés (nunca `% max` direto —
   enviesaria levemente os números mais baixos quando a lista não é potência
   de 2), e mostra o número + nome do vencedor (puxado automaticamente da
   lista de elegíveis).
5. Grava mais 2.5s com o resultado na tela, para sozinho, monta o vídeo e
   mostra a prévia com um campo de descrição pré-preenchido (editável).
6. "Enviar pro Drive e aplicar como vencedor" faz três chamadas em sequência:
   `rifaAdminSubirVideoSorteio` (sobe o vídeo, já com permissão de link
   aberta) → `rifaAdminDefinirVencedor` (marca o número oficial) →
   `rifaAdminDefinirVideoSorteio` (salva link + descrição) — e dispara, sem
   bloquear a UI, `rifaAdminRegistrarSorteio` (log append-only numa aba
   `Sorteios`, com timestamp do servidor — serve de trilha de auditoria
   independente do vídeo, nunca lido pelo front).

**Cancelamento automático em caso de erro (`cancelarSorteioPorErro`):**
- Dispara em três situações: exceção inesperada em qualquer ponto do fluxo
  (capturada pelo `try/catch` do clique), evento `offline` do navegador
  (conexão caiu) a qualquer momento entre o início da gravação e o fim do
  sorteio, ou o próprio admin clicando "Parar gravação" antes do resultado
  sair.
- Zera `estadoSorteio.cancelado = true` — checado nos dois pontos de
  continuação assíncrona (`mostrarAvisoAntesDoSorteio`'s `setInterval` e cada
  `tique()` de `rodarAnimacaoSorteio`) pra nenhum dos dois "ressuscitar" o
  sorteio depois que ele já foi cancelado. Sem essa flag, um cancelamento
  durante a contagem de 5s não impediria o `setInterval` de completar e
  disparar a animação mesmo assim.
- `mediaRecorder.onstop = null` antes de `.stop()` — garante que nenhum vídeo
  é montado a partir de uma gravação cancelada (o `onstop` normal é quem
  gera o blob; sem anular, geraria um vídeo incompleto/sem sentido pronto
  pra, por engano, ser enviado).
- Reseta toda a UI do painel e deixa pronto pra tentar de novo do zero, sem
  precisar recarregar a página.

**Limite de tamanho:** o upload passa pelo Apps Script em base64, que tem
teto de payload por requisição. `RIFA_LIMITE_VIDEO_BYTES` (backend) e o
mesmo valor duplicado no front cortam em ~25MB — o aviso recomenda gravar
um trecho mais curto (até uns 20-30s) se estourar.

**Só funciona em navegador de computador** (Chrome/Edge) — celular não
permite gravar a própria tela dessa forma; o painel detecta isso
(`suportaGravacaoSorteio`) e desativa o botão com uma mensagem, em vez de
deixar o admin clicar e tomar um erro confuso.

## Backup JSON automático — redundância fora da planilha

A planilha do Google Sheets já É o banco de dados — isso não substitui ela.
É uma SEGUNDA cópia, em outro formato e em outro lugar, pra sobrar algo
legível se a planilha corromper, o GAS parar de responder, ou o GitHub Pages
sair do ar.

**Como funciona (`backend.gs`, bloco "BACKUP JSON"):**
- `_rifaMontarBackupJson()` monta um retrato completo: toda a Config
  (chave/valor vira objeto), toda a aba Numeros (cada linha vira objeto
  usando o cabeçalho como chave) e todo o histórico da aba Sorteios.
- `_rifaAtualizarBackupJson()` sobrescreve (nunca acumula) um único arquivo
  `backup.json` na subpasta da campanha atual, dentro da pasta raiz fixa
  `Rifa Solidária — Backups JSON (dados)` — mesma lógica de "raiz fixa +
  subpasta por campanha" dos comprovantes (`_rifaSubpastaDaCampanha`,
  generalizada a partir do padrão já existente, sem tocar no código de
  comprovantes já revisado). Sobrescrever em vez de acumular é proposital:
  o histórico detalhado por ação já existe, timestampado, na própria
  planilha (aba Sorteios, colunas `tsReserva`/`tsConfirmacao`) — acumular um
  JSON por ação viraria lixo digital rápido demais.
- Chamado ao final de **toda** ação que muda dado: `rifaReservar`,
  `rifaEnviarComprovante`, `rifaLiberarExpiradas` (só se liberou alguma),
  `rifaAdminConfirmarPagamento`, `rifaAdminReverterConfirmacao`,
  `rifaAdminCancelarReserva`, `rifaAdminAdicionarBloco`,
  `rifaAdminDefinirVencedor`, `rifaAdminDefinirVideoSorteio`,
  `rifaAdminDefinirMensagemVencedor`, `rifaAdminRegistrarSorteio`,
  `rifaAdminAtualizarConfig`, `rifaAdminReiniciarCampanha` (gera o primeiro
  backup da campanha NOVA, já na subpasta nova) e `rifaInicializar`.
- **Nunca dentro do `LockService`**: em `rifaReservar`/`rifaEnviarComprovante`/
  `rifaAdminAdicionarBloco`/`rifaAdminReiniciarCampanha`, o resultado é
  guardado numa variável e o backup roda só DEPOIS do `lock.releaseLock()`
  (no `finally`) — escrever no Drive dentro do lock seguraria qualquer outra
  reserva concorrente esperando uma chamada de rede sem relação nenhuma com
  ela.
- **Nunca quebra a ação principal**: tudo dentro de um `try/catch` que só
  loga (`console.error`) e nunca propaga — falha de cota/rede no backup não
  pode fazer uma reserva ou confirmação de pagamento falhar.
- **Toda função nova que mude Config, Numeros ou Sorteios** deve terminar
  chamando `_rifaAtualizarBackupJson()` — regra permanente, não é "fiz uma
  vez e esqueci".

**Nova chave de ação importante:** se a próxima funcionalidade escrever numa
aba nova (além de Numeros/Config/Sorteios), `_rifaMontarBackupJson` também
precisa ser atualizado pra incluir essa aba no retrato.

## Mensagem de agradecimento personalizada + botão "Ver prêmio"

Além do agradecimento genérico fixo que já existe no popup do vencedor, o
admin pode escrever uma mensagem mais pessoal daquela campanha específica
(`vencedor_mensagem_extra` na Config, via `rifaAdminDefinirMensagemVencedor`
— ação própria, separada de `rifaAdminDefinirVencedor`/
`rifaAdminDefinirVideoSorteio`, porque pode ser editada a qualquer momento
sem reabrir nem o vencedor nem o vídeo).

- Exibida (via `textContent`, nunca `innerHTML`) dentro do popup de
  vencedor, logo abaixo do agradecimento padrão — só aparece se não estiver
  vazia.
- **Botão "🎁 Ver prêmio"** no cabeçalho da página pública: visível só
  quando existe `vencedor_numero`, abre o MESMO popup do vencedor (número +
  nome + mensagem extra + botão de vídeo se houver) a qualquer momento,
  quantas vezes quiser — diferente do popup automático, que só abre sozinho
  uma vez por carregamento de página (`estado.popupVencedorMostrado`). A
  lógica de preencher+abrir foi extraída pra uma função só
  (`preencherEAbrirPopupVencedor`) reaproveitada pelos dois casos.
- Limpa automaticamente junto com `rifaAdminDefinirVencedor(numero: 0)`
  ("Remover destaque") — mesmo padrão do link/descrição do vídeo.
