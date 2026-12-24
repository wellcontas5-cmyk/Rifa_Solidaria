# Setup — Rifa Solidária

## 1. Criar a planilha da rifa

1. Crie uma planilha Google Sheets **em branco**, na mesma conta Google do
   I.Merca (pra reaproveitar o Drive).
2. Copie o ID dela pela URL (a parte entre `/d/` e `/edit`).

## 2. Atualizar o backend do I.Merca (já feito no código, falta implantar)

O bloco da rifa já está dentro de
`/media/wellington/BACKUP_1/repos/I_Merca/gas/backend.gs` (procure por "RIFA
SOLIDÁRIA — BLOCO TEMPORÁRIO"). Falta só colar no editor e implantar:

1. Abra o projeto Apps Script do I.Merca (script.google.com).
2. Apague todo o conteúdo e cole o `gas/backend.gs` atualizado (local).
3. Projeto > Configurações > Propriedades do script → adicione:
   - `RIFA_SHEET_ID` → o ID da planilha do passo 1
   - `RIFA_ADMIN_PIN` → PIN inicial, só pra fazer o primeiro acesso (escolha
     um número qualquer de 4 a 8 dígitos, ex.: `123456`). É um PIN de
     "bootstrap": funciona só até você logar a
     primeira vez — o painel vai pedir pra você trocar por um PIN definitivo
     na hora, e a partir daí só o **hash** desse novo PIN fica salvo (em
     `RIFA_ADMIN_PIN_HASH`, criado automaticamente), nunca o PIN em texto
     puro. Nem você, abrindo as Script Properties depois, consegue ler o PIN
     de volta — só o GAS consegue conferir se bate, comparando hashes.
4. No editor, selecione a função `rifaInicializar` no menu de funções e clique
   em ▶ Executar (autoriza o script na primeira vez). Isso cria as abas
   `Numeros` (100 linhas) e `Config` (com valores padrão) na planilha da rifa.
5. Selecione a função `rifaCriarGatilhoLiberacao` e execute também — isso cria
   o gatilho que libera reservas expiradas a cada 5 minutos.
6. Implantar > Gerenciar implantações > editar (ícone de lápis) > Nova versão
   > Implantar. **Não** crie uma implantação nova — a URL do GAS que o site já
   usa tem que continuar a mesma.

## 3. Preencher a aba Config na planilha

Edite a aba `Config` com os dados reais:

| chave | valor |
|---|---|
| `pix_chave` | sua chave Pix (copia-e-cola, telefone, e-mail ou aleatória) |
| `pix_nome` | nome do titular da chave Pix |
| `valor_numero` | 15 |
| `total_numeros` | 100 |
| `tempo_reserva_minutos` | 30 (ou o que preferir) |
| `produto_titulo` | nome do prêmio — já vem preenchido: "Kit Natura Ekos Maracujá" |
| `produto_descricao` | descrição curta — já vem preenchida com o texto do kit (óleo + creme + sabonete) |
| `produto_foto_url` | deixe **vazio** pra usar a foto já salva em `assets/produto_foto.jpg`; só preencha se quiser trocar por outra foto/outro prêmio depois |
| `sorteio_data_hora` | deixe **vazio** por enquanto — só preencher perto do fim das vendas |
| `sorteio_percentual_gatilho` | 95 |
| `sorteio_metodo` | "Loteria Federal" (ou outro) |
| `admin_email` | seu e-mail, pra receber aviso de cada comprovante novo |
| `titulo_rifa` | título que aparece no topo da página |
| `subtitulo_rifa` | frase de efeito/explicação |
| `sogro_nome` | nome dele (aparece como "A história de ___") |
| `sogro_foto_url` | link de uma foto dele (mesmo esquema da foto do produto) |
| `sogro_historia` | o relato — pode ter várias linhas/parágrafos, aparece exatamente como digitado. Deixe em branco pra esse bloco não aparecer na página. |

## 4. Publicar no GitHub Pages

1. Crie um repositório novo no GitHub (ex.: `Rifa_Solidaria`), público.
2. Suba as pastas `src/` e `admin/` deste projeto.
3. Em Settings > Pages, ative o GitHub Pages apontando pra branch `main`,
   pasta `/ (root)` (ou `/docs`, dependendo de como organizar).
4. URLs finais ficam algo como:
   - Página pública: `https://SEU-USUARIO.github.io/Rifa_Solidaria/src/`
   - Painel admin: `https://SEU-USUARIO.github.io/Rifa_Solidaria/admin/`

## 5. Pegar o token admin

Na planilha **master do I.Merca** não — o `ADMIN_TOKEN` é uma Script Property
do projeto Apps Script. Veja o valor em Projeto > Configurações >
Propriedades do script, ou gere um novo rodando
`Logger.log(Utilities.getUuid())` se preferir um token separado (nesse caso
seria preciso trocar a checagem no backend — hoje reaproveita o mesmo
`ADMIN_TOKEN` do I.Merca de propósito, pra simplicidade).

Use esse valor pra entrar em `admin/index.html`.

## 6. Testar o fluxo completo

1. Abra `src/index.html` (local ou pelo GitHub Pages).
2. Clique em 2-3 números, preencha nome/telefone, reserve.
3. Confira que eles aparecem como "reservado" (laranja) pra qualquer outra
   aba/navegador aberto na mesma página.
4. Anexe uma imagem qualquer como teste de comprovante, envie.
5. Confira que virou "aguardando confirmação" (roxo) e que chegou o e-mail de
   aviso.
6. Abra `admin/index.html`, confirme o pagamento, confira que virou "vendido"
   (vermelho) na página pública.
7. Teste também: reservar um número e **não** enviar comprovante — esperar o
   tempo configurado (ou reduzir `tempo_reserva_minutos` pra 1 minuto só
   durante o teste) e confirmar que ele libera sozinho.

## Reaproveitando o sistema pra uma campanha nova

O painel admin tem um botão **"🔄 Reiniciar para uma campanha nova"**
(exige reconfirmar o PIN atual). Ele faz tudo de uma vez:

- Arquiva (não apaga) a planilha de números da campanha atual numa aba
  `Numeros_arquivo_<data>`, dentro da mesma planilha.
- Zera a grade de números com a quantidade que você escolher (padrão 100,
  mas pode ser 50, 20, o que quiser).
- Limpa produto, foto, Pix, história e vencedor — tudo pronto pra você
  preencher de novo no formulário "✏️ Editar conteúdo da campanha".
- **Organização do Drive:** os comprovantes ficam numa pasta raiz
  `Rifa Solidária — Comprovantes`, com uma **subpasta por campanha**
  (`Campanha 1 — 2026-12-24`, `Campanha 2 — 2027-03-10`, etc.). Ao reiniciar,
  abre uma subpasta nova automaticamente — a da campanha anterior fica
  intocada, com os comprovantes antigos preservados. Nada se mistura.
- Derruba o PIN de volta pro inicial — o próximo acesso ao painel pede o PIN
  de bootstrap e força trocar de novo, igual da primeira vez.

## Depois que a rifa acabar de vez — um comando pra desligar tudo

1. No editor do Apps Script do I.Merca, selecione a função `rifaDesativarTudo`
   no menu de funções e clique em ▶ Executar.
   - Remove o gatilho automático de liberação de reservas.
   - Move a planilha da rifa pra lixeira do Drive (recuperável por 30 dias).
   - Move a pasta `Rifa Solidária — Comprovantes` pra lixeira do Drive.
   - Veja o resultado em Execuções > ver log, ou no valor retornado.
2. Manualmente (não dá pra automatizar com segurança):
   - Apague a Script Property `RIFA_SHEET_ID`.
   - Apague o bloco "RIFA SOLIDÁRIA — BLOCO TEMPORÁRIO" inteiro do
     `backend.gs` e reimplante (Nova versão > Implantar, mesma URL).
   - Quando tiver certeza que não precisa mais de nada, esvazie a lixeira do
     Drive — antes disso a planilha e os comprovantes continuam recuperáveis.
3. Pode manter o repositório `Rifa_Solidaria` no GitHub como histórico, ou
   apagar — é temporário por design.
