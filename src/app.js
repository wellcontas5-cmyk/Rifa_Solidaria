// Rifa Solidária — frontend público
// Backend: I.Merca GAS (ações "rifa*"), temporário — ver CLAUDE.md

var URL_GAS = 'https://script.google.com/macros/s/AKfycbx0sLqEbERBL50mq5ZfzXBqEUz5V0LS77Jw15xpdlR9njleZKaRRnioKxPT7P1LP53-1Q/exec';

var CHAVE_MEUS_NUMEROS = 'rifa_meus_numeros';
var CHAVE_ACOMPANHAMENTO = 'rifa_acompanhamento';
var CHAVE_AVISO_GERAL_VISTO = 'rifa_aviso_geral_visto';
var CHAVE_META_BATIDA_VISTA = 'rifa_meta_batida_vista';

var estado = {
  config: null,
  grade: [],        // [{numero, status}]
  selecionados: [],
  numerosReservados: [], // números já reservados no servidor, aguardando Pix/comprovante
  arquivoBase64: null,
  arquivoNome: '',
  arquivoMime: '',
  etapaModal: 'dados', // 'dados' | 'pix' | 'sucesso'
  // números que ESTE navegador reservou, mesmo depois de fechar a aba e voltar —
  // sem isso, quem clica em "Enviar depois" perde o jeito de voltar e mandar o
  // comprovante mais tarde, porque o clique no número amarelo só mostrava um
  // popup de consulta (sem campo de upload). Guardado só neste navegador —
  // não autentica nada no servidor, é só pra decidir se reabre o card de
  // envio ou o popup de consulta.
  meusNumeros: carregarMeusNumeros(),
  // último status visto por ESTE navegador pra cada número que já foi seu
  // (diferente de meusNumeros: esse aqui sobrevive depois que o número sai
  // de 'reservado', porque é exatamente a mudança reservado/aguardando →
  // vendido que a gente precisa flagrar pra abrir o popup de parabéns — ver
  // verificarConfirmacoes()). Fica só enquanto o número é "nosso"; some
  // quando expira/cancela antes de confirmar, ou quando já foi comemorado.
  acompanhamento: carregarAcompanhamento(),
  // guarda em memória (não precisa persistir) pra avisar sobre pendência só
  // uma vez por carregamento de página, não a cada poll de 6s — ver
  // avisarPendenciaSeHouver()
  avisoPendenciaMostrado: false
};

function carregarMeusNumeros() {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_MEUS_NUMEROS) || '{}');
  } catch (e) {
    return {};
  }
}

function salvarMeusNumeros() {
  try {
    localStorage.setItem(CHAVE_MEUS_NUMEROS, JSON.stringify(estado.meusNumeros));
  } catch (e) { /* localStorage indisponível (modo privado etc.) — segue sem persistir */ }
}

function carregarAcompanhamento() {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_ACOMPANHAMENTO) || '{}');
  } catch (e) {
    return {};
  }
}

function salvarAcompanhamento() {
  try {
    localStorage.setItem(CHAVE_ACOMPANHAMENTO, JSON.stringify(estado.acompanhamento));
  } catch (e) { /* localStorage indisponível (modo privado etc.) — segue sem persistir */ }
}

// `codigo` (opcional): o código de verificação devolvido por rifaReservar,
// exigido por rifaCancelarReservaPropria — quando omitido (ex.: ao salvar
// nome/telefone depois de enviar o comprovante), preserva o código já salvo
// em vez de apagá-lo.
function registrarMeusNumeros(numeros, nome, telefone, ehWhatsapp, codigo, tsReserva) {
  numeros.forEach(function (n) {
    var anterior = estado.meusNumeros[n] || {};
    estado.meusNumeros[n] = {
      nome: nome, telefone: telefone, ehWhatsapp: !!ehWhatsapp,
      codigo: codigo !== undefined ? codigo : anterior.codigo,
      tsReserva: tsReserva !== undefined ? tsReserva : anterior.tsReserva
    };
    // começa (ou mantém) o acompanhamento deste número pra flagrar quando
    // ele virar 'vendido' mais tarde, mesmo depois de sair de meusNumeros —
    // ver verificarConfirmacoes()
    if (!estado.acompanhamento[n]) estado.acompanhamento[n] = 'reservado';
  });
  salvarMeusNumeros();
  salvarAcompanhamento();
}

// tira da lista local os números que já saíram do estado "reservado" (foram
// confirmados, expiraram e voltaram a ficar disponíveis, etc.) — sem isso,
// a lista local cresce pra sempre com números que não servem mais pra nada.
function limparMeusNumerosObsoletos() {
  var mudou = false;
  Object.keys(estado.meusNumeros).forEach(function (numStr) {
    var item = estado.grade.find(function (g) { return String(g.numero) === numStr; });
    if (!item || item.status !== 'reservado') {
      delete estado.meusNumeros[numStr];
      mudou = true;
    }
  });
  if (mudou) salvarMeusNumeros();
}

// Compara o status atual de cada número que já foi nosso (estado.acompanhamento)
// com o último visto — quando um vira 'vendido' sem ter sido antes, é porque
// o admin acabou de confirmar o pagamento, e esse navegador precisa saber
// (ele pode nem estar mais com a reserva em meusNumeros a essa altura, já
// que limparMeusNumerosObsoletos tira de lá assim que o status deixa de ser
// 'reservado' — por isso o acompanhamento é uma lista separada e mais
// duradoura). Roda a cada carregarGrade() (carga inicial + poll de 6s), então
// o popup aparece tanto reabrindo a página quanto com a aba já aberta na hora
// em que o admin confirma. Vários números confirmados juntos (mesma compra)
// viram um popup só, não um por número.
function verificarConfirmacoes() {
  var confirmadosAgora = [];
  var mudou = false;
  Object.keys(estado.acompanhamento).forEach(function (numStr) {
    var numero = Number(numStr);
    var statusAnterior = estado.acompanhamento[numStr];
    var item = estado.grade.find(function (g) { return g.numero === numero; });
    var statusAtual = item ? item.status : null;
    if (statusAtual === 'vendido') {
      if (statusAnterior !== 'vendido') {
        confirmadosAgora.push(numero);
        mudou = true;
      }
      estado.acompanhamento[numStr] = 'vendido';
    } else if (statusAtual === 'reservado' || statusAtual === 'aguardando_confirmacao') {
      if (statusAnterior !== statusAtual) {
        estado.acompanhamento[numStr] = statusAtual;
        mudou = true;
      }
    } else {
      // número expirou/foi cancelado antes de confirmar, ou sumiu da grade —
      // não tem mais nada pra acompanhar nele
      delete estado.acompanhamento[numStr];
      mudou = true;
    }
  });
  if (mudou) salvarAcompanhamento();
  if (confirmadosAgora.length > 0) mostrarPopupParabens(confirmadosAgora);
}

function mostrarPopupParabens(numeros) {
  numeros.sort(function (a, b) { return a - b; });
  document.getElementById('parabensTextoNumeros').textContent =
    numeros.length === 1 ? 'Seu número confirmado:' : 'Seus números confirmados:';
  document.getElementById('parabensNumeros').textContent = numeros.join(', ');
  document.getElementById('overlayParabens').classList.add('visivel');
}

document.getElementById('btnFecharParabens').addEventListener('click', function () {
  document.getElementById('overlayParabens').classList.remove('visivel');
});
document.getElementById('btnEscolherMaisNumeros').addEventListener('click', function () {
  document.getElementById('overlayParabens').classList.remove('visivel');
  var grade = document.getElementById('grade');
  if (grade) grade.scrollIntoView({ behavior: 'smooth', block: 'center' });
});

// Popup "meta batida" — mostra uma vez por navegador quando a meta (total ×
// valor) é atingida, pra qualquer visitante (não só quem comprou), pedido em
// 2026-12-25. Guarda em localStorage QUAL valor de meta já foi celebrado —
// se o admin aumentar a quantidade de números depois (meta sobe) e a rifa
// bater a nova meta também, o popup aparece de novo (chave guarda o valor,
// não só um booleano "já viu").
function mostrarPopupMetaBatidaSeNovo(valorMeta) {
  var jaVisto;
  try { jaVisto = localStorage.getItem(CHAVE_META_BATIDA_VISTA); } catch (e) { jaVisto = null; }
  if (jaVisto === String(valorMeta)) return;
  document.getElementById('overlayMetaBatida').classList.add('visivel');
}

document.getElementById('btnFecharMetaBatida').addEventListener('click', function () {
  document.getElementById('overlayMetaBatida').classList.remove('visivel');
  var c = estado.config || {};
  var valorNumero = Number(c.valor_numero) || 15;
  var totalNumeros = estado.grade.length || Number(c.total_numeros) || 100;
  try { localStorage.setItem(CHAVE_META_BATIDA_VISTA, String(totalNumeros * valorNumero)); } catch (e) { /* localStorage indisponível */ }
});

// Avisa, só uma vez por carregamento de página (não a cada poll de 6s), que
// este navegador tem número(s) reservado(s) sem comprovante enviado ainda —
// pra quem clicou e saiu no meio do caminho (ou reservou "pra preencher
// depois" e esqueceu) lembrar de voltar e terminar. Reaproveita o modal
// genérico (#overlayModal) — o botão "Pagar agora" fecha este aviso e
// abre o card de pagamento de verdade, igual ao botão "Continuar" da barra
// flutuante.
function avisarPendenciaSeHouver() {
  if (estado.avisoPendenciaMostrado) return;
  var pendentes = numerosPendentesDoNavegador();
  if (pendentes.length === 0) return;
  estado.avisoPendenciaMostrado = true;
  var lista = pendentes.join(', ');
  // mesmo timer regressivo do card de pagamento (ver abrirModalPix) — sem
  // ele, quem via só este popup não tinha ideia de que o prazo de reserva
  // está correndo, e podia achar que "Depois" não tem pressa nenhuma.
  // Usa o tsReserva do primeiro pendente como referência, igual
  // retomarEnvioComprovante faz ao reabrir o card de pagamento de verdade.
  var tsReserva = (estado.meusNumeros[pendentes[0]] || {}).tsReserva;
  var minutosPrazo = (estado.config && estado.config.tempo_reserva_minutos) || 30;
  document.getElementById('modalConteudo').innerHTML =
    '<h3>Você tem número(s) pendente(s)</h3>' +
    '<p style="font-size:1.1rem;"><b>' + lista + '</b></p>' +
    (tsReserva ? '<p id="infoReservaTimer" style="color:#c7cedd; font-size:0.9rem; margin:-4px 0 10px;"></p>' : '') +
    '<p style="color:#c7cedd;">Ainda falta enviar o comprovante do Pix pra garantir ' +
    (pendentes.length === 1 ? 'esse número' : 'esses números') + '. Deseja pagar agora?</p>' +
    '<div style="margin-top:16px; display:flex; flex-wrap:wrap; gap:10px; justify-content:flex-end;">' +
    '<button class="btn btn-secundario" id="btnPendenciaDepois">Depois</button>' +
    '<button class="btn btn-primario" id="btnPendenciaContinuar">Pagar agora</button>' +
    '</div>';
  if (tsReserva) iniciarContadorReserva(tsReserva + minutosPrazo * 60 * 1000, 'infoReservaTimer', tsReserva);
  document.getElementById('btnPendenciaDepois').addEventListener('click', fecharModal);
  document.getElementById('btnPendenciaContinuar').addEventListener('click', function () {
    fecharModal();
    retomarEnvioComprovante(pendentes[0]);
  });
  abrirOverlay();
}

async function chamarGas(payload) {
  var resp = await fetch(URL_GAS, {
    method: 'POST',
    body: JSON.stringify(payload),
    redirect: 'follow'
  });
  if (!resp.ok) throw new Error('Erro de rede: ' + resp.status);
  return await resp.json();
}

// o valor de um atributo HTML gerado via innerHTML precisa escapar aspas e
// "&" — sem isso, um nome com aspas (ex.: um apelido entre "") fecha o
// atributo value="..." na marra e quebra o input inteiro em silêncio
function escaparAtributo(v) {
  return (v || '').toString().replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}

// pra texto inserido via innerHTML (não atributo) — escapa também < e >, que
// escaparAtributo não cobre; usado em campos de Config que o admin digita e
// que viram texto solto na página (nome de contato, etc.)
function escaparHtml(v) {
  return (v || '').toString().replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// alert()/confirm() nativos do navegador mostram a URL do site no título
// ("wellcontas5-cmyk.github.io diz") — visualmente agressivo pra quem não
// entende do que se trata. Estes dois substituem por um popup próprio, com
// o nome da rifa, reaproveitando o visual dos modais (.overlay/.modal) que
// já existem na página. Pedido em 2026-12-25.
function popupProprio(mensagem, comCancelar) {
  return new Promise(function (resolve) {
    var overlay = document.createElement('div');
    overlay.className = 'overlay visivel';
    overlay.style.zIndex = '999';
    overlay.innerHTML =
      '<div class="modal" style="max-width:380px;">' +
      '<h3>🎟️ Rifa Solidária</h3>' +
      '<p style="white-space:pre-line; margin:0 0 18px; color:#c7cedd;">' + escaparHtml(mensagem) + '</p>' +
      '<div style="display:flex; gap:10px;">' +
      (comCancelar ? '<button type="button" id="btnPopupNao" class="btn btn-secundario" style="flex:1;">Cancelar</button>' : '') +
      '<button type="button" id="btnPopupSim" class="btn btn-primario" style="flex:1;">OK</button>' +
      '</div></div>';
    document.body.appendChild(overlay);
    function fechar(v) {
      document.body.removeChild(overlay);
      resolve(v);
    }
    var btnSim = overlay.querySelector('#btnPopupSim');
    btnSim.addEventListener('click', function () { fechar(true); });
    btnSim.focus();
    if (comCancelar) {
      overlay.querySelector('#btnPopupNao').addEventListener('click', function () { fechar(false); });
    }
  });
}
function alertarApp(mensagem) { return popupProprio(mensagem, false); }
function confirmarApp(mensagem) { return popupProprio(mensagem, true); }

// máscara (DD) DDDDD-DDDD (ou DDDD-DDDD pra fixo) aplicada no onInput do
// campo de telefone — sempre a partir só dos dígitos, pra funcionar digitando
// ou colando, com ou sem formatação prévia
function formatarTelefone(v) {
  var d = (v || '').replace(/\D/g, '').slice(0, 11);
  if (d.length <= 2) return d.length ? '(' + d : '';
  if (d.length <= 6) return '(' + d.slice(0, 2) + ') ' + d.slice(2);
  if (d.length <= 10) return '(' + d.slice(0, 2) + ') ' + d.slice(2, 6) + '-' + d.slice(6);
  return '(' + d.slice(0, 2) + ') ' + d.slice(2, 7) + '-' + d.slice(7);
}

// Primeira letra de cada palavra maiúscula, resto minúsculo — "joão da
// silva" -> "João Da Silva". Não mexe em acentos (toUpperCase/toLowerCase
// já tratam "ã"/"é" certo em qualquer navegador moderno).
function capitalizarNome(s) {
  return s.toLowerCase().replace(/(^|\s)([^\s])/g, function (m, espaco, letra) {
    return espaco + letra.toUpperCase();
  });
}

function formatarMoeda(v) {
  return 'R$ ' + Number(v).toFixed(2).replace('.', ',');
}

// Monta o payload EMV do Pix ("BR Code" / copia-e-cola) — é isso que o app
// do banco sabe ler, não a chave em texto puro. Sem essa montagem, o QR só
// guarda a chave como texto comum e o banco recusa com "não conseguimos ler
// esse formato" (bug encontrado em 2026-12-25, testado no app do Nubank).
// Campo "cidade" não é validado pelo banco contra localização real, então
// "BRASIL" como fallback é aceito universalmente quando não configurado.
function montarPayloadPixEstatico(chave, nomeTitular) {
  function campo(id, valor) {
    var tam = String(valor.length).padStart(2, '0');
    return id + tam + valor;
  }
  function semAcento(s) {
    return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }
  var nome = semAcento((nomeTitular || 'RIFA SOLIDARIA').toUpperCase()).replace(/[^A-Z0-9 ]/g, '').slice(0, 25).trim() || 'RIFA SOLIDARIA';
  var merchantAccount = campo('00', 'br.gov.bcb.pix') + campo('01', chave || '');
  var payloadSemCrc =
    campo('00', '01') +                              // Payload Format Indicator
    campo('26', merchantAccount) +                   // Merchant Account Info (Pix)
    campo('52', '0000') +                             // Merchant Category Code
    campo('53', '986') +                               // Moeda: BRL
    campo('58', 'BR') +                                // País
    campo('59', nome) +                                // Nome do recebedor
    campo('60', 'BRASIL') +                            // Cidade (fallback genérico)
    campo('62', campo('05', '***')) +                  // Txid — "***" = sem referência fixa
    '6304';                                             // CRC16 — tamanho fixo, valor calculado abaixo
  return payloadSemCrc + crc16Pix(payloadSemCrc);
}

// CRC16/CCITT-FALSE — algoritmo exigido pelo padrão EMV do Pix, calculado
// sobre o payload inteiro (incluindo o "6304" que antecede o próprio CRC).
function crc16Pix(payload) {
  var polinomio = 0x1021;
  var resultado = 0xFFFF;
  for (var i = 0; i < payload.length; i++) {
    resultado ^= (payload.charCodeAt(i) << 8);
    for (var j = 0; j < 8; j++) {
      resultado = (resultado & 0x8000) ? ((resultado << 1) ^ polinomio) : (resultado << 1);
      resultado &= 0xFFFF;
    }
  }
  return resultado.toString(16).toUpperCase().padStart(4, '0');
}

// QR Code gerado via API pública (api.qrserver.com) — sem lib própria no
// bundle. O conteúdo do QR (o payload Pix) já é equivalente ao "copia e
// cola" que qualquer app de banco aceita colar manualmente, então gerar a
// imagem num serviço externo não expõe nada que a chave em texto puro,
// já visível nesta mesma tela, não expusesse.
function urlQrCodePix(chave, nomeTitular) {
  return 'https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=' + encodeURIComponent(montarPayloadPixEstatico(chave, nomeTitular));
}

// ───────────────────────────
// CARREGAMENTO
// ───────────────────────────

function formatarDataHoraPublicacao(iso) {
  if (!iso) return '';
  var d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('pt-BR') + ' às ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

async function carregarConfig() {
  var r = await chamarGas({ acao: 'rifaGetConfig' });
  if (!r.ok) { await alertarApp('Não foi possível carregar a rifa. Tente recarregar a página.'); return; }
  estado.config = r;
  // "fora do ar" cobre inclusive antes do primeiríssimo "Publicar" — sem
  // publicado = true o conteúdo (produto, Pix, história) vem todo vazio,
  // então mostrar a grade normal seria só uma tela quebrada, não uma opção real
  if (r.publicado !== true && r.publicado !== 'true') {
    document.querySelector('.topo').style.display = 'none';
    document.querySelector('.container').style.display = 'none';
    document.getElementById('telaForaDoAr').style.display = 'block';
    return;
  }
  // Com o repolling periódico (ver iniciar), dá pra chegar aqui depois de
  // ter passado pelo bloco "fora do ar" acima numa checagem anterior — sem
  // restaurar os displays, a página ficaria presa na tela de offline mesmo
  // depois de o admin publicar de novo.
  document.querySelector('.topo').style.display = '';
  document.querySelector('.container').style.display = '';
  document.getElementById('telaForaDoAr').style.display = 'none';
  var rodapePub = document.getElementById('publicadoEmRodape');
  if (rodapePub) {
    var dataHora = formatarDataHoraPublicacao(r.publicado_em);
    rodapePub.textContent = dataHora ? 'Publicado em ' + dataHora : '';
  }
  renderizarCabecalho();
  verificarAvisoGeral();
}

// Mensagem avulsa que o admin publica pro topo da página (ver
// rifaAdminDefinirMensagemAviso) — mostra em popup uma vez por TEXTO distinto:
// se a pessoa já fechou esse exato aviso antes (mesmo navegador, guardado em
// localStorage), não mostra de novo nos próximos carregarConfig() (chamado a
// cada 20s de poll); mas se o admin trocar o texto (nova "atualização"), ou
// remover e publicar outro depois, o aviso volta a aparecer, por ser
// diferente do último que a pessoa já viu.
function verificarAvisoGeral() {
  var mensagem = ((estado.config && estado.config.mensagem_aviso) || '').trim();
  if (!mensagem) return;
  var visto;
  try { visto = localStorage.getItem(CHAVE_AVISO_GERAL_VISTO); } catch (e) { visto = null; }
  if (visto === mensagem) return;
  document.getElementById('avisoGeralTexto').textContent = mensagem;
  document.getElementById('overlayAvisoGeral').classList.add('visivel');
}

document.getElementById('btnFecharAvisoGeral').addEventListener('click', function () {
  document.getElementById('overlayAvisoGeral').classList.remove('visivel');
  var mensagem = ((estado.config && estado.config.mensagem_aviso) || '').trim();
  try { localStorage.setItem(CHAVE_AVISO_GERAL_VISTO, mensagem); } catch (e) { /* localStorage indisponível */ }
});

async function carregarGrade() {
  var r = await chamarGas({ acao: 'rifaGetGrade' });
  if (!r.ok) return;
  estado.grade = r.grade;
  limparMeusNumerosObsoletos();
  verificarConfirmacoes();
  renderizarGrade();
  renderizarSelo();
  // renderizarBarra() já chama renderizarResumoPendente() por dentro — e
  // também recalcula a contagem/total da barra flutuante a partir do que
  // sobrou em meusNumeros. Sem isso aqui, a barra só se atualizava quando
  // uma ação do próprio usuário chamava renderizarBarra() na mão — uma
  // reserva que expira sozinha no servidor (30 min) ou um cancelamento em
  // lote (cancelarVariosNumeros, que não chamava renderizarBarra()) deixava
  // a barra flutuante com contagem/total desatualizados até a pessoa clicar
  // em algo. Como carregarGrade() roda a cada 6s (ver iniciar()), isso
  // também corrige sozinho qualquer barra que ficou pra trás.
  renderizarBarra();
}

function renderizarCabecalho() {
  var c = estado.config;
  document.getElementById('tituloRifa').textContent = c.titulo_rifa || 'Rifa Solidária';
  document.getElementById('subtituloRifa').textContent = c.subtitulo_rifa || '';
  document.getElementById('produtoTitulo').textContent = c.produto_titulo || '';
  document.getElementById('produtoDescricao').textContent = c.produto_descricao || '';
  document.getElementById('valorRodape').textContent = formatarMoeda(c.valor_numero || 15);
  var anoEl = document.getElementById('anoRodape');
  if (anoEl) anoEl.textContent = new Date().getFullYear();
  carregarFotoLocal('produtoFoto', c.produto_foto_url, 'produto_foto.jpg');
  document.title = c.titulo_rifa || 'Rifa Solidária';
  renderizarHistoria();
  renderizarRegras();
  renderizarVencedor();
}

function renderizarRegras() {
  var c = estado.config;
  document.getElementById('regraValor').textContent = formatarMoeda(c.valor_numero || 15);
  document.getElementById('regraTempo').textContent = (c.tempo_reserva_minutos || 30) + ' minutos';
  var contatoEl = document.getElementById('regraContato');
  if (c.contato_whatsapp) {
    contatoEl.style.display = 'block';
    var quem = c.contato_nome ? ' ' + escaparHtml(c.contato_nome) : '';
    // emoji numa coluna própria (flex) — sem isso, a quebra de linha do
    // telefone ficava rente à margem esquerda, um pouco à esquerda do "D"
    // de "Dúvidas" de cima (que vem depois do emoji); com o texto inteiro
    // numa coluna ao lado do emoji, as duas linhas ficam alinhadas entre si
    // (pedido em 2026-12-25).
    contatoEl.innerHTML =
      '<div style="display:flex; gap:6px;"><span>💬</span><span>Dúvidas? Chama' + quem + ' no WhatsApp:<br>' +
      '<b style="font-size:1.05em;">' + escaparHtml(c.contato_whatsapp) + '</b> ' +
      '<button type="button" id="btnCopiarContato" class="btn btn-secundario" style="padding:2px 10px; font-size:0.8rem; margin-left:4px;">📋 Copiar</button>' +
      '</span></div>';
    var btnCopiarContato = document.getElementById('btnCopiarContato');
    btnCopiarContato.addEventListener('click', function () {
      navigator.clipboard.writeText(c.contato_whatsapp || '').then(function () {
        btnCopiarContato.textContent = 'Copiado! ✅';
        setTimeout(function () { btnCopiarContato.textContent = '📋 Copiar'; }, 2000);
      });
    });
  } else {
    contatoEl.style.display = 'none';
  }
}

// Extrai o ID de arquivo de um link de compartilhamento do Drive — mesmos
// dois formatos aceitos pelo backend (_rifaExtrairIdDrive em backend.gs).
function extrairIdDrive(url) {
  if (!url) return '';
  var m = String(url).match(/\/file\/d\/([a-zA-Z0-9_-]+)/) || String(url).match(/[?&]id=([a-zA-Z0-9_-]+)/);
  return m ? m[1] : '';
}

// As fotos do produto e do Elias agora vêm de assets/ (escolhidas no admin
// num <select> de arquivos já publicados no projeto, ver manifest_fotos.json)
// — não dependem mais do atalho não-oficial do Drive (lh3.googleusercontent.com),
// que falhava de forma intermitente. nomeArquivo vem da Config; se vier vazio
// (campanha antiga, antes dessa mudança) cai no nome padrão.
function carregarFotoLocal(elId, nomeArquivo, nomePadrao) {
  var el = document.getElementById(elId);
  el.style.display = '';
  el.onerror = function () { el.style.display = 'none'; };
  // uma campanha migrada de antes dessa mudança pode ainda ter um link
  // completo do Drive salvo nesse campo (o admin só troca pro nome do
  // arquivo quando alguém reabre e resalva no seletor) — tratar como "não
  // configurado" e cair no arquivo padrão em vez de montar um caminho
  // quebrado tipo '../assets/https://drive.google.com/...'
  var valido = nomeArquivo && nomeArquivo.indexOf('://') === -1;
  el.src = '../assets/' + (valido ? nomeArquivo : nomePadrao);
}

function renderizarVencedor() {
  var c = estado.config;
  var banner = document.getElementById('bannerVencedor');
  var temVideo = !!extrairIdDrive(c.vencedor_video_url);
  var btnVerPremio = document.getElementById('btnVerPremio');
  if (c.vencedor_numero) {
    banner.classList.add('visivel');
    document.getElementById('vencedorNumeroTexto').textContent = 'Nº ' + c.vencedor_numero;
    document.getElementById('vencedorNomeTexto').textContent = c.vencedor_nome ? '— Parabéns, ' + c.vencedor_nome + '! 🎉' : '';
    document.getElementById('btnAssistirSorteioBanner').style.display = temVideo ? 'inline-block' : 'none';
    document.getElementById('btnAssistirSorteioPopup').style.display = temVideo ? 'block' : 'none';
    btnVerPremio.style.display = 'inline-block';
    mostrarPopupVencedorUmaVez(c);
  } else {
    banner.classList.remove('visivel');
    btnVerPremio.style.display = 'none';
  }
}

// Preenche o conteúdo do popup (número, nome, mensagem pessoal do admin se
// houver) e abre — usado tanto pelo popup automático (uma vez por
// carregamento de página) quanto pelo botão "Ver prêmio" (sempre que a
// pessoa clicar, sem limite de vezes).
function preencherEAbrirPopupVencedor(c) {
  document.getElementById('vencedorPopupNumero').textContent = 'Nº ' + c.vencedor_numero;
  document.getElementById('vencedorPopupNome').textContent = c.vencedor_nome ? 'Parabéns, ' + c.vencedor_nome + '! 🎉' : '';
  var mensagemEl = document.getElementById('mensagemExtraVencedor');
  var mensagemExtra = (c.vencedor_mensagem_extra || '').trim();
  if (mensagemExtra) {
    mensagemEl.textContent = mensagemExtra;
    mensagemEl.style.display = 'block';
  } else {
    mensagemEl.style.display = 'none';
  }
  document.getElementById('overlayVencedor').classList.add('visivel');
}

function mostrarPopupVencedorUmaVez(c) {
  // guarda de segurança: a Config só é carregada uma vez no carregamento da
  // página hoje, mas isso impede reabrir o popup sozinho se isso mudar no
  // futuro — o botão "Ver prêmio" continua podendo abrir quantas vezes quiser
  if (estado.popupVencedorMostrado) return;
  estado.popupVencedorMostrado = true;
  preencherEAbrirPopupVencedor(c);
}

document.getElementById('btnFecharVencedor').addEventListener('click', function () {
  document.getElementById('overlayVencedor').classList.remove('visivel');
});

document.getElementById('btnVerPremio').addEventListener('click', function () {
  if (!estado.config || !estado.config.vencedor_numero) return;
  preencherEAbrirPopupVencedor(estado.config);
});

function abrirVideoSorteio() {
  var id = extrairIdDrive(estado.config && estado.config.vencedor_video_url);
  if (!id) return;
  document.getElementById('iframeVideoSorteio').src = 'https://drive.google.com/file/d/' + id + '/preview';
  var descricao = (estado.config.vencedor_video_descricao || '').trim();
  var descricaoEl = document.getElementById('descricaoVideoSorteio');
  if (descricao) {
    descricaoEl.textContent = descricao;
    descricaoEl.style.display = 'block';
  } else {
    descricaoEl.style.display = 'none';
  }
  document.getElementById('overlayVideoSorteio').classList.add('visivel');
}

function fecharVideoSorteio() {
  document.getElementById('overlayVideoSorteio').classList.remove('visivel');
  document.getElementById('iframeVideoSorteio').src = ''; // para a reprodução ao fechar
}

document.getElementById('btnAssistirSorteioBanner').addEventListener('click', abrirVideoSorteio);
document.getElementById('btnAssistirSorteioPopup').addEventListener('click', abrirVideoSorteio);
document.getElementById('btnFecharVideoSorteio').addEventListener('click', fecharVideoSorteio);

function renderizarHistoria() {
  var c = estado.config;
  if (!c.sogro_historia) return; // sem relato cadastrado ainda → bloco some
  document.getElementById('cardHistoria').style.display = 'flex';
  // "A história de..." soava como um relato de vida qualquer — o texto
  // normalmente conta um pedido de ajuda de verdade, não uma biografia
  // (pedido em 2026-12-24)
  if (c.sogro_nome) document.getElementById('sogroTitulo').textContent = 'Pedido de ajuda de ' + c.sogro_nome;
  document.getElementById('sogroHistoria').textContent = c.sogro_historia;
  // escolhida no admin entre as fotos já publicadas em assets/ (ver manifest_fotos.json)
  carregarFotoLocal('sogroFoto', c.sogro_foto_url, 'sogro_foto.jpg');
}

function renderizarSelo() {
  // defesa: carregarGrade() roda mesmo se a Config não tiver carregado ainda
  // (ex.: 1ª requisição falhou) — sem isso, c.sorteio_data_hora quebra com
  // "Cannot read properties of null" e trava o polling silenciosamente
  var c = estado.config || {};
  var selo = document.getElementById('seloSorteio');
  var seloArrecadado = document.getElementById('seloArrecadado');
  var seloMeta = document.getElementById('seloMeta');
  var seloFalta = document.getElementById('seloFalta');
  var valorNumero = Number(c.valor_numero) || 15;
  var totalNumeros = estado.grade.length || Number(c.total_numeros) || 100;
  var vendidos = estado.grade.filter(function (n) { return n.status === 'vendido'; }).length;
  var valorArrecadado = vendidos * valorNumero;
  // só conta números JÁ CONFIRMADOS (vendido) — "aguardando_confirmacao"
  // ainda pode cair por falta de pagamento, então entraria aqui como
  // "arrecadado" sem ter entrado de verdade (pedido em 2026-12-25, logo
  // abaixo do selo de progresso do sorteio).
  if (vendidos > 0) {
    seloArrecadado.textContent = '💰 Já arrecadado: ' + formatarMoeda(valorArrecadado);
    seloArrecadado.style.display = 'block';
  } else {
    seloArrecadado.style.display = 'none';
  }
  // meta = valor de TODOS os números da rifa vendidos (total atual de
  // números × valor do número) — pedido em 2026-12-25, logo abaixo do já
  // arrecadado, pra dar noção de quanto falta. Atualiza sozinha se o admin
  // aumentar a quantidade de números (totalNumeros vem de estado.grade.length).
  var valorMeta = totalNumeros * valorNumero;
  seloMeta.textContent = '🎯 Meta: ' + formatarMoeda(valorMeta);
  seloMeta.style.display = 'block';
  // falta = meta - arrecadado, NUNCA negativo — "falta -R$ 800" não faz
  // sentido pra quem está lendo (pedido em 2026-12-25). Se já bateu ou
  // passou da meta, troca a mensagem por "Meta batida!" em vez de mostrar
  // um valor negativo ou zero sem graça.
  var valorFaltante = valorMeta - valorArrecadado;
  if (valorFaltante > 0) {
    seloFalta.textContent = '📉 Falta: ' + formatarMoeda(valorFaltante);
    seloFalta.classList.remove('batida');
  } else {
    seloFalta.textContent = '🎉 Meta batida!';
    seloFalta.classList.add('batida');
    // só dispara o popup de agradecimento com pelo menos 1 venda confirmada —
    // evita o caso de borda de uma rifa recém-criada com total_numeros=0
    if (vendidos > 0) mostrarPopupMetaBatidaSeNovo(valorMeta);
  }
  seloFalta.style.display = 'block';
  if (c.sorteio_data_hora) {
    var d = new Date(c.sorteio_data_hora);
    var dataFmt = isNaN(d.getTime()) ? c.sorteio_data_hora :
      d.toLocaleDateString('pt-BR') + ' às ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    // texto enxuto — a versão anterior ("Sorteio marcado: ... (método)") quebrava
    // em 2-3 linhas na pílula verde em tela estreita e ficava poluído
    selo.textContent = 'Sorteio: ' + dataFmt;
  } else {
    var gatilho = Number(c.sorteio_percentual_gatilho) || 95;
    var pct = Math.round((vendidos / totalNumeros) * 100);
    selo.textContent = 'Sorteio em ' + gatilho + '% das vendas — hoje: ' + pct + '% (' + vendidos + '/' + totalNumeros + ')';
  }
}

// ───────────────────────────
// GRADE DE NÚMEROS
// ───────────────────────────

function renderizarGrade() {
  var grade = document.getElementById('grade');
  grade.innerHTML = '';
  estado.grade.forEach(function (item) {
    var btn = document.createElement('button');
    var status = statusVisual(item);
    btn.className = 'numero ' + status;
    // "cancelando": troca o número pelo spinner giratório — deixa claro que
    // esse clique específico está em processo de liberação (pedido em
    // 2026-12-25, depois do usuário notar que o verde-escuro sozinho não
    // deixava óbvio que algo estava acontecendo, só que tinha mudado de cor)
    if (status === 'cancelando') {
      btn.innerHTML = '<span class="spinner" style="width:16px; height:16px; margin:0;"></span>';
    } else {
      btn.textContent = item.numero;
    }
    // nunca desabilita: disponível seleciona, já selecionado deseleciona,
    // qualquer outro estado abre um popup mostrando de quem é (só o nome)
    btn.addEventListener('click', function () { tratarCliqueNumero(item.numero); });
    grade.appendChild(btn);
  });
}

function rifaEncerrada() {
  return !!(estado.config && estado.config.vencedor_numero);
}

function tratarCliqueNumero(numero) {
  var item = estado.grade.find(function (g) { return g.numero === numero; });
  if (!item) return;
  // rifa encerrada: ninguém seleciona mais nada, nem número disponível —
  // todo clique vira só consulta de quem comprou aquele número
  if (rifaEncerrada()) { abrirModalInfoNumero(item); return; }
  if (item.status === 'disponivel' || estado.selecionados.includes(numero)) {
    alternarSelecao(numero);
  } else if (item.status === 'reservado' && estado.meusNumeros[numero]) {
    // número já reservado por ESTE navegador (verde/"Seu número"): o clique
    // "desmarca" cancelando a reserva na hora — igual desistir de uma
    // cadeira de cinema que você mudou de ideia, sem abrir card nenhum
    // (pedido em 2026-12-24: marcar/desmarcar direto no clique, tanto pra
    // número recém-selecionado quanto pra já reservado). Reservado por
    // OUTRA pessoa (amarelo) vira só consulta informativa, igual
    // aguardando_confirmacao/vendido, nunca cancela reserva alheia.
    cancelarReservaDireto(numero);
  } else {
    abrirModalInfoNumero(item);
  }
}

// Todos os números que ESTE navegador ainda tem pendentes (reservados, sem
// comprovante confirmado ainda) — de qualquer lote, reservados juntos ou em
// cliques separados, mesmo minutos/horas depois. É a base do "vai somando
// conforme reserva aos poucos" (pedido em 2026-12-24, comparado com comprar
// cadeiras de cinema aos poucos): o card de pagamento sempre junta TUDO que
// ainda está pendente neste navegador, nunca só o lote mais recente.
// `limparMeusNumerosObsoletos` já garante que só sobra aqui o que ainda está
// com status 'reservado' na grade (paga/expirou/foi cancelado = some sozinho).
// Não chama limparMeusNumerosObsoletos() aqui: esta função é usada logo após
// reservar/cancelar, num momento em que estado.grade ainda é a cópia antiga
// (o último fetch, de antes da ação) — o número recém-reservado ainda
// aparece como 'disponivel' nela, e a limpeza por status o apagaria de
// estado.meusNumeros na hora, fazendo-o sumir da lista de pendentes assim
// que reservado. A limpeza de verdade já roda em carregarGrade() (chamada
// logo em seguida em todos os fluxos) e no polling de 6s — não precisa
// rodar de novo aqui.
function numerosPendentesDoNavegador() {
  return Object.keys(estado.meusNumeros).map(Number).sort(function (a, b) { return a - b; });
}

function retomarEnvioComprovante(numero) {
  var dados = estado.meusNumeros[numero] || {};
  estado.numerosReservados = numerosPendentesDoNavegador();
  estado.nomeComprador = dados.nome;
  estado.telefoneComprador = dados.telefone;
  estado.ehWhatsappComprador = dados.ehWhatsapp;
  estado.arquivoBase64 = null;
  abrirModalPix(numero);
}

// Chama o backend pra cancelar UM número reservado por este navegador, sem
// abrir nenhum card/modal e sem `confirm()` — pedido em 2026-12-24 pra ser
// um toggle rápido (clique marca/desmarca), igual ao clique num número ainda
// disponível. Compartilhada com `cancelarVariosNumeros` (o botão "cancelar"
// de dentro do card de Pix, que ainda pede confirmação e fecha o modal —
// contextos diferentes, mesma chamada ao servidor por baixo, um número de
// cada vez via Promise.all quando é mais de um).
// `silencioso` (opcional): não mostra o próprio alert() de falha — usado por
// cancelarVariosNumeros, que cancela vários números em paralelo e mostra UM
// alert só, consolidado, em vez de um popup bloqueante empilhado por número
// que falhar (achado na revisão de 2026-12-25: com 3 cancelamentos em
// paralelo, 3 falhas viravam 3 alerts em sequência, cada um travando a
// página até ser fechado).
async function executarCancelamentoReserva(numero, silencioso) {
  var codigo = (estado.meusNumeros[numero] && estado.meusNumeros[numero].codigo) || '';
  var r = await chamarGas({ acao: 'rifaCancelarReservaPropria', numero: numero, codigo: codigo }).catch(function () { return { ok: false }; });
  // apaga a flag ANTES de carregarGrade(): carregarGrade() já chama
  // renderizarGrade() internamente, e se a flag ainda estivesse true nesse
  // momento o número ficaria preso com a classe "cancelando" (esmaecido,
  // sem clique) mesmo depois de já liberado de verdade no servidor — só
  // sumiria no próximo render (polling de 6s), parecendo travado.
  delete numerosCancelandoAgora[numero];
  atualizarBotaoLimpar();
  await carregarGrade();
  renderizarBarra();
  if (!r.ok && !silencioso) {
    await alertarApp(
      'Não foi possível cancelar o número ' + numero + '. ' +
      'Isso acontece quando a reserva já não é mais deste navegador (ex.: foi feita noutro aparelho) ' +
      'ou já passou da fase de reserva. O número continua como estava — fale com quem organiza a rifa se precisar de ajuda.'
    );
  }
  return r.ok;
}

// evita cancelamento duplicado se a pessoa clicar várias vezes rápido no
// mesmo número enquanto a chamada ao servidor ainda está em andamento
var numerosCancelandoAgora = {};

// Reflete em #btnLimpar o mesmo spinner/estado desabilitado sempre que
// HOUVER algum cancelamento em andamento — seja ele disparado pelo próprio
// botão Limpar, por um clique isolado num número verde (cancelarReservaDireto)
// ou pelo card de Pix (cancelarVariosNumeros). Pedido em 2026-12-25: antes só
// o clique no PRÓPRIO Limpar mostrava esse feedback nele mesmo — cancelar um
// número isolado na grade deixava o botão Limpar parado, sem nenhum sinal de
// que havia algo em andamento no mesmo "estilo" dos outros cancelamentos.
function atualizarBotaoLimpar() {
  var btn = document.getElementById('btnLimpar');
  if (!btn) return;
  var emAndamento = Object.keys(numerosCancelandoAgora).length > 0;
  if (emAndamento) {
    if (!btn.disabled) btn.dataset.textoOriginal = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> Limpando…';
  } else if (btn.disabled) {
    btn.disabled = false;
    btn.innerHTML = btn.dataset.textoOriginal || 'Limpar';
    delete btn.dataset.textoOriginal;
  }
}

function cancelarReservaDireto(numero) {
  if (numerosCancelandoAgora[numero]) return;
  numerosCancelandoAgora[numero] = true;
  // feedback na hora do clique — sem esperar a ida e volta ao servidor
  // (cancelar + recarregar grade, ~1-2s) pra mostrar que o clique "pegou"
  renderizarGrade();
  atualizarBotaoLimpar();
  executarCancelamentoReserva(numero).finally(function () {
    delete numerosCancelandoAgora[numero];
    atualizarBotaoLimpar();
  });
}

function abrirModalInfoNumero(item) {
  var rotulos = {
    disponivel: 'Ninguém comprou esse número.',
    reservado: 'Reservado, aguardando pagamento',
    aguardando_confirmacao: 'Aguardando confirmação do pagamento',
    vendido: 'Vendido (confirmado)'
  };
  var encerrada = rifaEncerrada();
  // o próprio número sorteado merece uma mensagem diferente de "rifa
  // encerrada" genérico — deixa claro, ao clicar nele, que foi ELE o
  // vencedor (pedido em 2026-12-24, depois do popup confundir com o aviso
  // padrão de encerramento pros outros números vendidos).
  var ehONumeroSorteado = estado.config && Number(estado.config.vencedor_numero) === item.numero;
  // número reservado por OUTRA pessoa: mostra a contagem até o prazo acabar,
  // pra quem está de olho nesse número saber quando tentar de novo. Só existe
  // quando o backend manda expiraEm (reserva dentro do prazo, sem comprovante
  // ainda) — reservas antigas, de antes dessa coluna existir, não têm.
  var mostrarTimer = item.status === 'reservado' && item.expiraEm;
  document.getElementById('modalConteudo').innerHTML =
    '<h3>Número ' + item.numero + '</h3>' +
    (ehONumeroSorteado
      ? '<p style="color:#facc15; font-weight:700;">🏆 Este foi o número sorteado!' +
        (estado.config.vencedor_nome ? ' Parabéns, ' + escaparHtml(estado.config.vencedor_nome) + '!' : '') + '</p>'
      : (encerrada ? '<p style="color:#facc15; font-weight:700;">Rifa encerrada — sorteio já realizado.</p>' : '')) +
    '<p style="color:#c7cedd;">' + (rotulos[item.status] || item.status) + '</p>' +
    (mostrarTimer ? '<p id="infoReservaTimerOutro" style="color:#c7cedd; font-size:0.9rem; margin:-4px 0 10px;"></p>' : '') +
    (item.nome ? '<p>Reservado por: <b>' + escaparHtml(item.nome) + '</b></p>' : (item.status !== 'disponivel' ? '<p style="color:#8a93a8;">Sem nome informado.</p>' : '')) +
    '<button class="btn btn-primario" id="btnFecharInfoNumero" style="width:100%; margin-top:10px;">Fechar</button>';
  document.getElementById('btnFecharInfoNumero').addEventListener('click', fecharModal);
  if (mostrarTimer) iniciarContadorReserva(item.expiraEm, 'infoReservaTimerOutro');
  abrirOverlay();
}

function statusVisual(item) {
  var vencedor = estado.config && Number(estado.config.vencedor_numero);
  if (vencedor && item.numero === vencedor) return 'vencedor';
  // feedback imediato do clique que cancela — antes da resposta do servidor
  // chegar (pedido em 2026-12-25: sem isso o número ficava verde parado por
  // 1-2s, parecendo travado/sem resposta ao clique)
  if (numerosCancelandoAgora[item.numero]) return 'cancelando';
  if (estado.selecionados.includes(item.numero)) return 'selecionado';
  // reservado por ESTE navegador: mostra verde ("Seu número"), igual à seleção
  // local — diferencia visualmente de uma reserva amarela de outra pessoa,
  // que continua travada/indisponível pra todo mundo
  if (item.status === 'reservado' && estado.meusNumeros[item.numero]) return 'selecionado';
  return item.status; // disponivel | reservado | aguardando_confirmacao | vendido
}

function alternarSelecao(numero) {
  var item = estado.grade.find(function (g) { return g.numero === numero; });
  if (!item || (item.status !== 'disponivel' && !estado.selecionados.includes(numero))) return;
  var idx = estado.selecionados.indexOf(numero);
  if (idx >= 0) estado.selecionados.splice(idx, 1);
  else estado.selecionados.push(numero);
  renderizarGrade();
  renderizarBarra();
}

// A barra flutuante soma pendentes (já reservados de verdade, sobrevivem a
// um refresh) + selecionados agora (ainda soltos) num total só — pedido em
// 2026-12-24, pra ela continuar visível e com "Limpar"/"Continuar" mesmo
// depois de recarregar a página com números já reservados. "Limpar" cancela
// TUDO que ainda está pendente (selecionados soltos + reservas sem
// comprovante enviado) — ver comentário do btnLimpar mais abaixo.
function renderizarBarra() {
  var barra = document.getElementById('barraFlutuante');
  var qtd = numerosPendentesDoNavegador().length + estado.selecionados.length;
  document.getElementById('qtdSelecionada').textContent = qtd;
  var valor = (estado.config && estado.config.valor_numero) || 15;
  document.getElementById('totalSelecionado').textContent = formatarMoeda(qtd * valor);
  barra.classList.toggle('visivel', qtd > 0);
  renderizarResumoPendente();
}

// Mostra, logo abaixo do título da grade, o total que este navegador já vai
// pagar somando reservas pendentes de qualquer lote anterior + o que está
// selecionado agora (ainda não reservado) — pedido em 2026-12-24, porque o
// primeiro clique isolado ("cliquei em 1 número e já reservei") mostrava só
// o valor daquele clique, sem deixar claro que ele ia se somar ao que já
// estava pendente. Esconde quando não há nada pendente nem selecionado.
function renderizarResumoPendente() {
  var el = document.getElementById('resumoPendente');
  if (!el) return;
  var valor = (estado.config && estado.config.valor_numero) || 15;
  var qtdPendente = numerosPendentesDoNavegador().length;
  var qtdTotal = qtdPendente + estado.selecionados.length;
  if (qtdTotal === 0) { el.style.display = 'none'; return; }
  el.style.display = 'block';
  el.innerHTML = qtdTotal === 1
    ? '1 número — <b>' + formatarMoeda(qtdTotal * valor) + '</b>'
    : qtdTotal + ' números — <b>' + formatarMoeda(qtdTotal * valor) + '</b>';
}

// Limpa TUDO que ainda não tem comprovante enviado: os selecionados soltos
// (clicados agora, sem reserva no servidor ainda) E as reservas reais sem
// comprovante (meusNumeros — "reservar e preencher depois"). Nunca toca em
// quem já mandou comprovante (vira 'aguardando_confirmacao' na grade e
// `limparMeusNumerosObsoletos` já tira esses de meusNumeros sozinho, então
// nunca aparecem aqui pra cancelar) — pedido em 2026-12-25, depois do
// usuário notar que reservar "pra depois" e dar refresh deixava esses
// números presos, sem jeito de limpá-los pelo botão (só clicando um por um).
// Spinner dentro do próprio botão enquanto cancela no servidor — pode levar
// 1-2s por ter mais de um número pra cancelar.
document.getElementById('btnLimpar').addEventListener('click', async function () {
  estado.selecionados = [];
  var pendentes = numerosPendentesDoNavegador();
  if (pendentes.length === 0) {
    renderizarGrade();
    renderizarBarra();
    return;
  }
  // spinner DENTRO de cada número também (não só no botão Limpar) — mesmo
  // feedback visual já usado no cancelamento individual e no cancelamento
  // em lote do card de Pix (pedido em 2026-12-25, pro usuário ver os
  // números "em processo de liberação" na própria grade, não só o botão).
  // O próprio botão Limpar usa `atualizarBotaoLimpar()` (não gerencia mais
  // seu innerHTML/disabled na mão) — assim ele reflete certo mesmo se um
  // cancelamento individual (clique num número verde) já estiver em
  // andamento ao mesmo tempo, sem os dois fluxos pisarem um no outro.
  pendentes.forEach(function (numero) { numerosCancelandoAgora[numero] = true; });
  renderizarGrade();
  renderizarBarra();
  atualizarBotaoLimpar();
  await Promise.all(pendentes.map(function (numero) {
    var codigo = (estado.meusNumeros[numero] && estado.meusNumeros[numero].codigo) || '';
    return chamarGas({ acao: 'rifaCancelarReservaPropria', numero: numero, codigo: codigo }).catch(function () { return { ok: false }; })
      .finally(function () {
        delete numerosCancelandoAgora[numero];
        atualizarBotaoLimpar();
      });
  }));
  // limpa/atualiza o estado local com base no que a grade de verdade disser
  // depois — se algum cancelamento individual falhar (ex.: já não era mais
  // deste navegador), o número simplesmente continua aparecendo normalmente
  // na grade, sem travar o resto da limpeza.
  await carregarGrade();
  renderizarBarra();
});

// "Continuar" é o único jeito de abrir o card de pagamento a partir da
// barra — reúne os recém-selecionados (reservando-os agora) com o que já
// estava pendente de antes. Se não há nada novo selecionado (só reservas
// de um lote anterior, sobreviventes de um refresh, por exemplo), pula
// direto pro card de pagamento combinado, sem tentar reservar uma lista
// vazia (pedido em 2026-12-24).
document.getElementById('btnContinuar').addEventListener('click', function () {
  if (estado.selecionados.length > 0) {
    abrirModalDados();
    return;
  }
  var pendentes = numerosPendentesDoNavegador();
  if (pendentes.length > 0) retomarEnvioComprovante(pendentes[0]);
});

// ───────────────────────────
// MODAL — passo 1: nome/telefone + reservar
// ───────────────────────────

function abrirModalDados() {
  estado.etapaModal = 'dados';
  estado.arquivoBase64 = null;
  var c = estado.config;
  var valor = (c && c.valor_numero) || 15;
  var minutos = (c && c.tempo_reserva_minutos) || 30;

  // Total e lista aqui já somam/juntam o que este navegador tiver pendente de
  // ANTES (outro lote, reservado minutos/horas atrás) com o que está sendo
  // reservado agora — sem isso o primeiro card de confirmação mostrava só o
  // número e o valor da seleção atual (ex.: "número 35" / R$15 de 1 número
  // novo), escondendo que o total real ia ficar maior e que o número novo ia
  // se juntar a uma reserva pendente já existente (pedido em 2026-12-24,
  // ajustado em 2026-12-25 depois do usuário notar que o título continuava
  // listando só o recém-clicado mesmo com o valor somado certo).
  var pendentes = numerosPendentesDoNavegador();
  var qtdPendente = pendentes.length;
  var qtdNovos = estado.selecionados.length;
  var total = (qtdPendente + qtdNovos) * valor;
  var todosOsNumeros = pendentes.concat(estado.selecionados).sort(function (a, b) { return a - b; });

  // passo 1 não pede mais nome/telefone — só confirma a reserva. Isso existe
  // pra travar o número na hora mesmo que a pessoa esteja com pressa e não
  // tenha os dados à mão; ela preenche nome, telefone e sobe o comprovante
  // depois, a qualquer momento dentro da janela de reserva, tocando em
  // "Continuar" na barra flutuante (texto corrigido em 2026-12-25 — dizia
  // "clique no número de novo", mas isso virou o toggle de cancelar desde o
  // pedido de marcar/desmarcar direto no clique; ver cancelarReservaDireto)
  document.getElementById('modalConteudo').innerHTML =
    '<h3>Reservar número(s):</h3>' +
    '<p style="margin:-8px 0 14px; font-size:1.15rem;"><b>' + todosOsNumeros.join(', ') + '</b></p>' +
    (qtdPendente > 0
      ? '<p>Total com esse(s) + o que já está reservado:<br><b>' + formatarMoeda(total) + '</b></p>'
      : '<p>Total: <b>' + formatarMoeda(total) + '</b></p>') +
    '<div class="erro-msg" id="erroModal"></div>' +
    '<div class="aviso">Fica travado só pra você por ' + minutos + ' min — depois volta a ficar ' +
    'livre se não enviar o comprovante. Toque em "Pagar agora" pra preencher os dados e enviar ' +
    'o comprovante já, ou em "Reservar e preencher depois" pra fazer isso mais tarde, tocando em ' +
    '"Continuar" na barra flutuante quando quiser (o número fica verde pra você).</div>' +
    '<div style="margin-top:16px; display:flex; flex-wrap:wrap; gap:10px; justify-content:flex-end;">' +
    '<button class="btn btn-secundario" id="btnCancelarModal">Cancelar</button>' +
    '<button class="btn btn-secundario" id="btnReservarDepois">Reservar e preencher depois</button>' +
    '<button class="btn btn-primario" id="btnReservar">Pagar agora</button>' +
    '</div>';

  document.getElementById('btnCancelarModal').addEventListener('click', fecharModal);
  // os dois botões fazem exatamente a mesma reserva no servidor (sem pedir
  // nome/telefone) — a única diferença é o que acontece DEPOIS de reservar:
  // "Pagar agora" já leva direto pro passo do Pix/comprovante; "Reservar
  // e preencher depois" só trava o número e fecha, igual clicar "Enviar
  // depois" no passo 2 — pra quem só quer garantir o número rápido e
  // preencher os dados com calma, sem sentir que "tem que fazer tudo agora".
  document.getElementById('btnReservar').addEventListener('click', function () { confirmarReserva(true, this); });
  document.getElementById('btnReservarDepois').addEventListener('click', function () { confirmarReserva(false, this); });
  abrirOverlay();
}

async function confirmarReserva(abrirPixDepois, btnClicado) {
  var erroEl = document.getElementById('erroModal');
  erroEl.style.display = 'none';

  var btnReservar = document.getElementById('btnReservar');
  var btnReservarDepois = document.getElementById('btnReservarDepois');
  var textoOriginalClicado = btnClicado.textContent;
  // desabilita os dois botões (não só o clicado) — sem isso dava pra clicar
  // no outro botão enquanto a primeira chamada ainda está em andamento,
  // disparando uma segunda reserva dos mesmos números em paralelo
  btnReservar.disabled = true;
  btnReservarDepois.disabled = true;
  btnClicado.innerHTML = '<span class="spinner"></span> Reservando…';

  try {
    // nome/telefone/WhatsApp ficam em branco por enquanto — a pessoa preenche
    // no passo seguinte (agora ou reabrindo o número depois, dentro do prazo)
    var r = await chamarGas({ acao: 'rifaReservar', numeros: estado.selecionados, nome: '', telefone: '', ehWhatsapp: false });
    if (!r.ok) {
      erroEl.textContent = r.erro || 'Não foi possível reservar. Atualize a página e tente de novo.';
      erroEl.style.display = 'block';
      btnReservar.disabled = false;
      btnReservarDepois.disabled = false;
      btnClicado.textContent = textoOriginalClicado;
      // sem isso, um número que outra pessoa acabou de pegar continuava
      // marcado como "selecionado" (verde, como se fosse seu) pra sempre —
      // já que statusVisual() prioriza estado.selecionados sobre o status real
      if (r.ocupados && r.ocupados.length) {
        estado.selecionados = estado.selecionados.filter(function (n) { return r.ocupados.indexOf(n) === -1; });
      }
      await carregarGrade();
      renderizarBarra();
      return;
    }
    estado.nomeComprador = '';
    estado.telefoneComprador = '';
    estado.ehWhatsappComprador = true;
    estado.nomePublicoComprador = true;
    // os números já estão reservados no servidor — tira da seleção local pra
    // não correr o risco de reservar de novo (o próprio usuário) se "Continuar"
    // for clicado outra vez, e some a barra flutuante durante o passo do Pix
    registrarMeusNumeros(estado.selecionados, '', '', true, r.codigo, Date.now());
    // combina com qualquer outra reserva pendente que este navegador já
    // tivesse de ANTES (lote diferente, minutos ou horas atrás) — reservar
    // aos poucos soma tudo, igual comprar cadeiras de cinema aos poucos
    // (pedido em 2026-12-24), em vez de abrir um Pix novo isolado cada vez.
    estado.numerosReservados = numerosPendentesDoNavegador();
    estado.selecionados = [];
    if (abrirPixDepois) {
      renderizarBarra();
      abrirModalPix();
    } else {
      fecharModal();
      await carregarGrade();
      renderizarBarra();
    }
  } catch (e) {
    erroEl.textContent = 'Erro de conexão. Verifique sua internet e tente de novo.';
    erroEl.style.display = 'block';
    btnReservar.disabled = false;
    btnReservarDepois.disabled = false;
    btnClicado.textContent = textoOriginalClicado;
  }
}

// ───────────────────────────
// MODAL — passo 2: Pix + comprovante
// ───────────────────────────

// `numeroReferencia` é o número que o usuário efetivamente clicou pra
// reabrir este card (quando reabre um número verde — ver
// `retomarEnvioComprovante`); fica `undefined` logo após um "Reservar
// agora" fresco. `estado.numerosReservados` SEMPRE traz todos os números
// pendentes deste navegador combinados (ver `numerosPendentesDoNavegador`,
// pedido em 2026-12-24 — reservar aos poucos vai somando, igual comprar
// cadeiras de cinema aos poucos), não só o lote mais recente nem só o
// número clicado — por isso o total usa `.length` do array inteiro.
function abrirModalPix(numeroReferencia) {
  estado.etapaModal = 'pix';
  var c = estado.config;
  var valor = (c.valor_numero || 15) * estado.numerosReservados.length;

  // o horário da reserva só existe localmente (o backend não devolve
  // tsReserva pra página pública, por privacidade) — se este navegador não
  // reservou (ex.: reabriu de outro aparelho) ou é uma reserva de antes
  // dessa funcionalidade, simplesmente não mostra o contador, sem travar nada.
  // Com números de lotes diferentes combinados, o contador mostrado é só do
  // número de referência (ou do primeiro da lista) — números pendentes de
  // lotes diferentes podem ter prazos diferentes; mostrar um único contador
  // "médio" seria enganoso, então fica o do número de referência mesmo.
  var primeiro = estado.meusNumeros[numeroReferencia || estado.numerosReservados[0]] || {};
  var tsReserva = primeiro.tsReserva;
  var minutosPrazo = c.tempo_reserva_minutos || 30;

  // O botão "Cancelar" deste card é tudo-ou-nada: cancela TODOS os números
  // dele de uma vez (nunca um por um aqui dentro) — esse card representa um
  // pagamento Pix único (um valor só, um comprovante só), então ou a pessoa
  // paga tudo, ou desiste de tudo. Pra cancelar só ALGUNS números dentre
  // vários pendentes, é fechar o card e clicar direto no número verde na
  // grade (cancela na hora, ver cancelarReservaDireto) — ali sim é
  // individual. (Ajustado em 2026-12-25: a primeira versão tinha um link por
  // número dentro do próprio card, o que confundia — misturava os dois
  // jeitos de cancelar na mesma tela.)
  // Só entra em `numerosCancelaveis` quem ESTE navegador tem o código —
  // sem o código, oferecer "cancelar" pra uma reserva que não é deste
  // navegador é confuso: o backend recusa certo (testado), mas mostrar a
  // opção parece uma falha mesmo não sendo. Reabrir pra PAGAR continua
  // liberado pra qualquer navegador (ver comentário de
  // retomarEnvioComprovante) — só o cancelamento é que exige ser o dono.
  var numerosCancelaveis = estado.numerosReservados.filter(function (n) {
    return !!(estado.meusNumeros[n] && estado.meusNumeros[n].codigo);
  });

  document.getElementById('modalConteudo').innerHTML =
    '<h3>Número(s) reservado(s):</h3>' +
    '<p style="margin:-8px 0 14px; font-size:1.15rem;"><b>' + estado.numerosReservados.join(', ') + '</b></p>' +
    (tsReserva ? '<p id="infoReservaTimer" style="color:#c7cedd; font-size:0.9rem; margin:-8px 0 14px;"></p>' : '') +
    // Passo a passo recolhido por padrão (pedido em 2026-12-25 — a versão
    // anterior vinha sempre aberta e deixava a tela mais longa do que
    // precisava pra quem já sabe o fluxo); quem quiser relembrar só toca
    // no ⓘ pra expandir.
    '<div style="margin-bottom:14px;">' +
    '<button type="button" id="btnTogglePassoAPasso" style="background:none; border:1px solid #475569; color:#c7cedd; border-radius:8px; padding:6px 12px; font-size:0.85rem; cursor:pointer; display:flex; align-items:center; gap:6px; width:100%; justify-content:space-between;">' +
    '<span style="flex:1; text-align:center;">ⓘ Como funciona esse passo</span><span id="setaPassoAPasso">▼</span>' +
    '</button>' +
    '<div id="infoPassoAPasso" style="display:none; margin-top:8px; background:#1a2232; border:1px solid #334155; border-radius:10px; padding:12px 14px; font-size:0.85rem; line-height:1.6; color:#c7cedd;">' +
    '<ol style="margin:0; padding-left:18px;">' +
    '<li>Copie a chave Pix aqui embaixo.</li>' +
    '<li>Saia desta tela e abra o app do seu banco pra pagar.</li>' +
    '<li>Pague o valor exato, usando a chave que você copiou.</li>' +
    '<li>Salve o comprovante (print da tela ou o PDF do banco).</li>' +
    '<li><b>Volte aqui</b> — ou toque em "Continuar" na barra flutuante — e anexe o comprovante no campo abaixo.</li>' +
    '</ol>' +
    '</div>' +
    '</div>' +
    '<label>Seu nome <span style="color:#f87171;">*</span></label>' +
    '<input type="text" id="campoNomePix" placeholder="Nome completo" value="' + escaparAtributo(estado.nomeComprador) + '">' +
    '<label>Telefone de contato (com DDD) <span style="color:#f87171;">*</span></label>' +
    '<input type="tel" id="campoTelefonePix" placeholder="(00) 00000-0000" value="' + escaparAtributo(formatarTelefone(estado.telefoneComprador)) + '">' +
    '<label style="display:flex; align-items:center; gap:8px; margin-top:10px; cursor:pointer;">' +
    '<input type="checkbox" id="campoEhWhatsappPix" ' + (estado.ehWhatsappComprador !== false ? 'checked' : '') + ' style="width:auto; margin:0;"> ' +
    'Esse número é WhatsApp' +
    '</label>' +
    '<label style="display:flex; align-items:center; gap:8px; margin-top:6px; cursor:pointer;">' +
    '<input type="checkbox" id="campoNomePublicoPix" ' + (estado.nomePublicoComprador !== false ? 'checked' : '') + ' style="width:auto; margin:0;"> ' +
    'Nome visível' +
    '</label>' +
    '<p>Pague <b>' + formatarMoeda(valor) + '</b> via Pix e envie o comprovante abaixo:</p>' +
    '<div class="pix-box">' +
    '<div style="text-align:center;"><b>Titular:</b> ' + escaparHtml(c.pix_nome) + '</div>' +
    '<div class="qr-pix-miniatura" id="qrPixMiniatura">' +
    '<img id="imgQrPixPequeno" src="' + urlQrCodePix(c.pix_chave, c.pix_nome) + '" alt="QR Code da chave Pix">' +
    '<span>🔍 Toque pra expandir</span>' +
    '</div>' +
    '<button class="btn btn-primario" style="width:100%;" id="btnCopiarPix">📋 Clique para copiar chave Pix</button>' +
    '</div>' +
    '<label style="margin-top:18px; display:block; text-align:center;">Comprovante do pagamento</label>' +
    '<div class="upload-area" id="areaUpload">' +
    '<span id="textoUpload">📎 Anexar comprovante do Pix</span>' +
    '<input type="file" id="inputArquivo" accept="image/*,application/pdf">' +
    '</div>' +
    '<div class="erro-msg" id="erroModalPix"></div>' +
    '<div class="aviso">Até confirmarmos o pagamento, o número fica travado só pra você.</div>' +
    '<div style="margin-top:16px; display:flex; gap:10px; justify-content:center;">' +
    '<button class="btn" style="background:var(--alerta); color:#3a2400;" id="btnFecharDepois">Enviar depois</button>' +
    '<button class="btn btn-primario" id="btnEnviarComprovante" disabled>Enviar comprovante</button>' +
    '</div>' +
    // Este card é tudo-ou-nada: ou paga TODOS os números dele, ou cancela
    // TODOS de uma vez (um botão só) — pedido em 2026-12-25, depois de um
    // link por número confundir ("eu quero cancelar só um aqui, ou todos de
    // uma vez, nunca os dois misturados nesta mesma tela"). Pra cancelar só
    // UM dentre vários, fecha o card e clica no número verde na grade (que
    // cancela na hora, ver cancelarReservaDireto) — aqui dentro é tudo junto.
    (numerosCancelaveis.length > 0 ?
      '<div style="text-align:center; margin-top:10px;">' +
      '<button type="button" id="btnCancelarTodosDoCard" style="background:none; border:none; color:#f87171; text-decoration:underline; cursor:pointer; font-size:0.85rem; padding:4px;">' +
      (numerosCancelaveis.length === 1
        ? 'Cancelar número ' + numerosCancelaveis[0]
        : 'Cancelar números ' + numerosCancelaveis.join(', ')) +
      '</button>' +
      '</div>'
    : '');

  if (tsReserva) iniciarContadorReserva(tsReserva + minutosPrazo * 60 * 1000, 'infoReservaTimer', tsReserva);

  document.getElementById('btnTogglePassoAPasso').addEventListener('click', function () {
    var bloco = document.getElementById('infoPassoAPasso');
    var seta = document.getElementById('setaPassoAPasso');
    var aberto = bloco.style.display !== 'none';
    bloco.style.display = aberto ? 'none' : 'block';
    seta.textContent = aberto ? '▼' : '▲';
  });

  document.getElementById('campoTelefonePix').addEventListener('input', function (ev) {
    ev.target.value = formatarTelefone(ev.target.value);
    validarHabilitarEnvioPix();
  });
  document.getElementById('campoNomePix').addEventListener('input', function (ev) {
    // mantém a posição do cursor — sem isso, toda digitação jogava o cursor
    // pro final do campo, atrapalhando quem corrige uma letra no meio do nome
    var cursor = ev.target.selectionStart;
    ev.target.value = capitalizarNome(ev.target.value);
    ev.target.setSelectionRange(cursor, cursor);
    validarHabilitarEnvioPix();
  });

  document.getElementById('btnCopiarPix').addEventListener('click', function () {
    navigator.clipboard.writeText(c.pix_chave || '').then(function () {
      document.getElementById('btnCopiarPix').textContent = 'Copiado! ✅';
      setTimeout(function () { document.getElementById('btnCopiarPix').textContent = '📋 Clique para copiar chave Pix'; }, 2000);
    });
  });

  document.getElementById('qrPixMiniatura').addEventListener('click', function () {
    document.getElementById('imgQrPixGrande').src = urlQrCodePix(c.pix_chave, c.pix_nome);
    document.getElementById('overlayQrPix').classList.add('visivel');
  });

  var areaUpload = document.getElementById('areaUpload');
  var input = document.getElementById('inputArquivo');
  areaUpload.addEventListener('click', function () { input.click(); });
  input.addEventListener('change', function (ev) {
    var arquivo = ev.target.files[0];
    if (!arquivo) return;
    // "accept" no input é só uma sugestão do navegador — a pessoa ainda
    // consegue escolher "Todos os arquivos" e mandar vídeo, áudio etc. por
    // engano. Bloqueia de verdade aqui, com aviso claro pra corrigir. PDF é
    // aceito junto com imagem porque alguns apps de banco só oferecem salvar
    // o comprovante como PDF, não como print/foto (pedido em 2026-12-25).
    if (arquivo.type.indexOf('image/') !== 0 && arquivo.type !== 'application/pdf') {
      input.value = '';
      var erroUploadEl = document.getElementById('erroModalPix');
      erroUploadEl.textContent = 'Esse arquivo não é uma imagem nem um PDF (' + (arquivo.type || 'tipo desconhecido') + '). Envie um print, foto ou PDF do comprovante.';
      erroUploadEl.style.display = 'block';
      return;
    }
    document.getElementById('erroModalPix').style.display = 'none';
    var leitor = new FileReader();
    leitor.onload = function () {
      estado.arquivoBase64 = leitor.result.split(',')[1];
      estado.arquivoMime = arquivo.type || 'image/jpeg';
      estado.arquivoNome = arquivo.name;
      areaUpload.classList.add('preenchido');
      document.getElementById('textoUpload').textContent = '✅ ' + arquivo.name;
      validarHabilitarEnvioPix();
    };
    leitor.readAsDataURL(arquivo);
  });

  // "Enviar depois" fecha sem mandar o comprovante, mas o que já foi digitado
  // (nome/telefone) precisa sobreviver a um fechar+reabrir — sem isso, quem
  // preenche os dados e decide continuar mais tarde reabre a tela achando os
  // campos em branco, como se nada tivesse sido salvo (bug encontrado em
  // 2026-12-25: só a reserva inicial salvava nome/telefone vazios, e nada
  // persistia o que o usuário digitava neste passo 2 até ele clicar em
  // "Enviar comprovante" — fechar antes disso perdia tudo).
  document.getElementById('btnFecharDepois').addEventListener('click', function () {
    var nome = document.getElementById('campoNomePix').value.trim();
    var telefone = document.getElementById('campoTelefonePix').value.replace(/\D/g, '');
    var ehWhatsapp = document.getElementById('campoEhWhatsappPix').checked;
    estado.nomeComprador = nome;
    estado.telefoneComprador = telefone;
    estado.ehWhatsappComprador = ehWhatsapp;
    registrarMeusNumeros(estado.numerosReservados, nome, telefone, ehWhatsapp);
    fecharModal();
    carregarGrade();
  });
  document.getElementById('btnEnviarComprovante').addEventListener('click', enviarComprovante);
  var btnCancelarTodos = document.getElementById('btnCancelarTodosDoCard');
  if (btnCancelarTodos) {
    btnCancelarTodos.addEventListener('click', function () {
      cancelarVariosNumeros(numerosCancelaveis, btnCancelarTodos);
    });
  }
  // reflete o estado inicial do botão quando nome/telefone já vêm preenchidos
  // de estado.nomeComprador/telefoneComprador (reabrindo uma reserva) — sem
  // isso o botão fica desabilitado até a pessoa digitar algo, mesmo com os
  // 3 campos já válidos
  validarHabilitarEnvioPix();
  abrirOverlay();
}

// Desiste da reserva ANTES de mandar o comprovante — libera o(s) número(s)
// na hora pra qualquer pessoa (inclusive quem está cancelando) escolher
// outro. Só funciona enquanto o status ainda é 'reservado' (sem comprovante
// enviado) — o backend (rifaCancelarReservaPropria) recusa depois disso, e
// aí é preciso falar com quem organiza a rifa.
//
// Cancela TODOS os números passados em `numeros`, de uma vez — este card
// (abrirModalPix) representa um pagamento Pix único (um valor só, um
// comprovante só), então o cancelamento aqui dentro também é tudo-ou-nada
// (pedido em 2026-12-25: um link por número dentro do card confundia com o
// cancelamento individual, que já existe clicando direto no número verde na
// grade — ver cancelarReservaDireto). `numeros` normalmente é
// `numerosCancelaveis` (todo o card), mas a função aceita qualquer lista.
async function cancelarVariosNumeros(numeros, btn) {
  var pergunta = numeros.length === 1
    ? 'Cancelar a reserva do número ' + numeros[0] + ' e deixá-lo livre pra escolher outro?'
    : 'Cancelar a reserva dos números ' + numeros.join(', ') + ' e deixá-los livres pra escolher outros?';
  if (!await confirmarApp(pergunta)) return;

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> Cancelando…';
  }

  fecharModal();
  estado.numerosReservados = estado.numerosReservados.filter(function (n) { return numeros.indexOf(n) === -1; });
  // marca TODOS como "cancelando" (spinner dentro do número, na grade por
  // trás do card) antes de chamar o servidor — mesmo feedback visual que já
  // existe no cancelamento individual (cancelarReservaDireto), só que pra
  // vários números de uma vez (pedido em 2026-12-25). Sem isso, os números
  // ficavam verdes parados na grade até carregarGrade() terminar, sem
  // nenhum sinal de que algo estava acontecendo.
  numeros.forEach(function (n) { numerosCancelandoAgora[n] = true; });
  renderizarGrade();
  atualizarBotaoLimpar();
  // silencioso=true: um alert só, consolidado, em vez de um por número que
  // falhar (3 cancelamentos em paralelo com 3 falhas viravam 3 popups em
  // sequência — achado na revisão de 2026-12-25)
  var resultados = await Promise.all(numeros.map(function (n) { return executarCancelamentoReserva(n, true); }));
  var falharam = numeros.filter(function (n, i) { return !resultados[i]; });
  if (falharam.length) {
    await alertarApp(
      (falharam.length === 1
        ? 'Não foi possível cancelar o número ' + falharam[0] + '. '
        : 'Não foi possível cancelar o(s) número(s) ' + falharam.join(', ') + '. ') +
      'Isso acontece quando a reserva já não é mais deste navegador (ex.: foi feita noutro aparelho) ' +
      'ou já passou da fase de reserva. O(s) número(s) continua(m) como estava(m) — fale com quem organiza a rifa se precisar de ajuda.'
    );
  }
}

// habilita "Enviar comprovante" só com nome + telefone preenchidos + imagem
// anexada — as 3 informações são obrigatórias porque o admin precisa
// conseguir identificar quem pagou; sem elas não dá pra confirmar a venda
//
// "Enviar depois" faz o oposto: fica desabilitado quando tudo já está
// pronto pra enviar (pedido em 2026-12-25). Não persiste o arquivo anexado
// pra reabrir sozinho depois — se persistisse, um cenário real quebraria:
// a pessoa anexa o comprovante de 1 número, clica "Enviar depois", depois
// reabre a tela e seleciona MAIS números antes de voltar pro card de Pix —
// o valor total muda, mas o comprovante (de um pagamento menor) ficaria
// preso ali como se ainda valesse. Com tudo pronto, forçar o envio na hora
// evita esse descompasso; só fica disponível adiar enquanto falta algo.
function validarHabilitarEnvioPix() {
  var nome = document.getElementById('campoNomePix').value.trim();
  var telefone = document.getElementById('campoTelefonePix').value.replace(/\D/g, '');
  var pronto = !!(nome && telefone && estado.arquivoBase64);
  document.getElementById('btnEnviarComprovante').disabled = !pronto;
  var btnDepois = document.getElementById('btnFecharDepois');
  if (btnDepois) {
    // o botão tem cor de fundo inline (background:var(--alerta)) — inline
    // sempre vence CSS, então ":disabled" no stylesheet não o esmaeceria;
    // por isso o esmaecimento visual também é feito aqui via opacity/cursor
    btnDepois.disabled = pronto;
    btnDepois.style.opacity = pronto ? '0.45' : '1';
    btnDepois.style.cursor = pronto ? 'not-allowed' : 'pointer';
    btnDepois.title = pronto ? 'Já está tudo pronto — é só enviar o comprovante agora' : '';
  }
}

async function enviarComprovante() {
  var erroEl = document.getElementById('erroModalPix');
  erroEl.style.display = 'none';
  if (!estado.arquivoBase64) return;

  // lê os campos agora (podem ter sido deixados em branco na reserva e
  // preenchidos só aqui, ou editados de novo ao reabrir o número depois)
  var nome = document.getElementById('campoNomePix').value.trim();
  var telefone = document.getElementById('campoTelefonePix').value.trim();
  var ehWhatsapp = document.getElementById('campoEhWhatsappPix').checked;
  var nomePublico = document.getElementById('campoNomePublicoPix').checked;
  if (!nome || !telefone.replace(/\D/g, '')) {
    erroEl.textContent = 'Preencha seu nome e telefone antes de enviar o comprovante.';
    erroEl.style.display = 'block';
    return;
  }
  estado.nomeComprador = nome;
  estado.telefoneComprador = telefone;
  estado.ehWhatsappComprador = ehWhatsapp;
  estado.nomePublicoComprador = nomePublico;

  var btn = document.getElementById('btnEnviarComprovante');
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Enviando…';

  // um código de posse por número (não um só pro lote inteiro): números
  // combinados de lotes/reservas diferentes (ver numerosPendentesDoNavegador)
  // têm codigos diferentes entre si — o backend agora exige bater o código
  // de CADA número individualmente (achado na varredura de 2026-12-25:
  // antes bastava saber o número, público na grade, pra mandar um
  // comprovante falso em nome de outra pessoa).
  var codigosPorNumero = {};
  estado.numerosReservados.forEach(function (n) {
    codigosPorNumero[n] = (estado.meusNumeros[n] && estado.meusNumeros[n].codigo) || '';
  });

  try {
    var r = await chamarGas({
      acao: 'rifaEnviarComprovante',
      numeros: estado.numerosReservados,
      codigos: codigosPorNumero,
      nome: nome,
      telefone: telefone,
      ehWhatsapp: ehWhatsapp,
      nomePublico: nomePublico,
      arquivoBase64: estado.arquivoBase64,
      mimeType: estado.arquivoMime,
      nomeArquivo: estado.arquivoNome
    });
    if (!r.ok) {
      erroEl.textContent = r.erro || 'Não foi possível enviar o comprovante. Tente de novo.';
      erroEl.style.display = 'block';
      btn.disabled = false;
      btn.textContent = 'Enviar comprovante';
      return;
    }
    registrarMeusNumeros(estado.numerosReservados, nome, telefone, ehWhatsapp);
    abrirModalSucesso();
  } catch (e) {
    erroEl.textContent = 'Erro de conexão ao enviar o comprovante. Tente de novo.';
    erroEl.style.display = 'block';
    btn.disabled = false;
    btn.textContent = 'Enviar comprovante';
  }
}

function abrirModalSucesso() {
  document.getElementById('modalConteudo').innerHTML =
    '<div class="sucesso">' +
    '<div class="check">🎉</div>' +
    '<h3>Comprovante enviado!</h3>' +
    '<p>Assim que confirmarmos o pagamento, o(s) número(s) <b>' + estado.numerosReservados.join(', ') + '</b> ' +
    'ficam definitivamente seus.<br>Boa&nbsp;sorte!&nbsp;🍀</p>' +
    '<button class="btn btn-primario" id="btnFecharSucesso" style="width:100%; margin-top:10px;">Fechar</button>' +
    '</div>';
  document.getElementById('btnFecharSucesso').addEventListener('click', function () {
    fecharModal();
    estado.numerosReservados = [];
    carregarGrade();
    renderizarBarra();
  });
}

function abrirOverlay() { document.getElementById('overlayModal').classList.add('visivel'); }
// timer do contador de prazo da reserva (ver iniciarContadorReserva) — guardado
// fora da função pra poder ser cancelado de qualquer lugar que feche o modal
var timerContadorReserva = null;

// mostra a contagem regressiva até o prazo da reserva acabar, e atualiza
// sozinho a cada segundo; some quando o prazo zera (nesse momento o backend
// já liberou o número de verdade — expiração automática roda do lado do
// servidor, isto aqui é só o mostrador, não é o que de fato libera o número).
// `tsReserva` é opcional — só existe quando É o próprio navegador que
// reservou (vem do localStorage); pra número de OUTRA pessoa o backend não
// devolve o horário em que ela reservou (privacidade), só `expiraEm`, então
// o texto nesse caso não tem o "Reservado às HH:MM" na frente.
function iniciarContadorReserva(expiraEm, elId, tsReserva) {
  clearInterval(timerContadorReserva);
  var horaReserva = tsReserva ? new Date(tsReserva).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : null;
  var horaLimite = new Date(expiraEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

  function tick() {
    var el = document.getElementById(elId);
    if (!el) { clearInterval(timerContadorReserva); return; } // modal fechou/trocou de etapa
    var restanteMs = expiraEm - Date.now();
    var prefixo = horaReserva ? 'Reservado às ' + horaReserva + ' — ' : 'Reservado por outra pessoa — ';
    if (restanteMs <= 0) {
      el.textContent = prefixo + 'prazo esgotado (' + horaLimite + '), pode já ter voltado a ficar disponível.';
      clearInterval(timerContadorReserva);
      return;
    }
    var min = Math.floor(restanteMs / 60000);
    var seg = Math.floor((restanteMs % 60000) / 1000);
    el.textContent = prefixo + 'expira em ' + min + ':' + (seg < 10 ? '0' : '') + seg + ' (até ' + horaLimite + ')';
  }

  tick();
  timerContadorReserva = setInterval(tick, 1000);
}

function fecharModal() {
  clearInterval(timerContadorReserva);
  document.getElementById('overlayModal').classList.remove('visivel');
}

// X fixo no canto do modal — fecha em qualquer etapa (passo 1, passo 2, ou
// reabrindo um número já reservado), sem desfazer nada já salvo no servidor.
// É o mesmo "fechar sem perder a reserva" que os botões "Cancelar" (passo 1)
// e "Enviar depois" (passo 2) já fazem — só que disponível o tempo todo,
// não só no rodapé do modal.
document.getElementById('btnFecharModalX').addEventListener('click', async function () {
  // Mesmo salvamento do "Enviar depois" (ver comentário lá) — o X precisa
  // persistir nome/telefone já digitados no passo 2, senão fechar por aqui
  // perde os dados do mesmo jeito que o bug de 2026-12-25 descrito acima.
  // Só existe nesses campos no passo 2 — no passo 1 (reservar) eles nem
  // estão no DOM ainda, por isso o guard de existência.
  var campoNome = document.getElementById('campoNomePix');
  if (campoNome) {
    var nome = campoNome.value.trim();
    var telefone = document.getElementById('campoTelefonePix').value.replace(/\D/g, '');
    var ehWhatsapp = document.getElementById('campoEhWhatsappPix').checked;
    // o X tem o mesmo efeito de "fechar sem enviar" que "Enviar depois" —
    // sem essa checagem, dava pra contornar o bloqueio de lá (ver comentário
    // de validarHabilitarEnvioPix) clicando aqui em vez do botão desabilitado
    // (achado na revisão de 2026-12-25).
    if (nome && telefone && estado.arquivoBase64) {
      await alertarApp('Nome, telefone e comprovante já estão prontos — toque em "Enviar comprovante" pra concluir, em vez de fechar por aqui.');
      return;
    }
    estado.nomeComprador = nome;
    estado.telefoneComprador = telefone;
    estado.ehWhatsappComprador = ehWhatsapp;
    registrarMeusNumeros(estado.numerosReservados, nome, telefone, ehWhatsapp);
  }
  fecharModal();
  carregarGrade();
});

document.getElementById('btnFecharQrPix').addEventListener('click', function () {
  document.getElementById('overlayQrPix').classList.remove('visivel');
});

// Lightbox — toca na foto do produto ou da pessoa ajudada e ela abre em tela
// cheia. Só abre se a foto carregou de verdade (display !== 'none' — ver
// carregarFotoLocal, que esconde a tag quando nem o fallback local carrega).
function abrirLightbox(elFoto) {
  if (getComputedStyle(elFoto).display === 'none' || !elFoto.src) return;
  document.getElementById('imgLightbox').src = elFoto.src;
  document.getElementById('imgLightbox').alt = elFoto.alt || '';
  document.getElementById('overlayLightbox').classList.add('visivel');
}
function fecharLightbox() { document.getElementById('overlayLightbox').classList.remove('visivel'); }

document.getElementById('produtoFoto').addEventListener('click', function () { abrirLightbox(this); });
document.getElementById('sogroFoto').addEventListener('click', function () { abrirLightbox(this); });
document.getElementById('overlayLightbox').addEventListener('click', fecharLightbox);
document.getElementById('btnFecharLightbox').addEventListener('click', fecharLightbox);

// ───────────────────────────
// INICIALIZAÇÃO
// ───────────────────────────

(async function iniciar() {
  // Bug real encontrado na varredura de 2026-12-25: os dois `setInterval`
  // só eram armados DEPOIS do primeiro carregarGrade() bem-sucedido, dentro
  // do `if` de "publicado". Duas situações deixavam a página travada pra
  // sempre, sem nenhum poll rodando pra se recuperar sozinha: (1) a rifa
  // estar "fora do ar" bem no instante em que a página carrega — o `return`
  // saía da IIFE antes de chegar nos setInterval, então mesmo depois do
  // admin publicar, ninguém que já estava com a aba aberta via a tela
  // trocar sozinha, só com F5 manual; (2) uma falha de rede nesse primeiro
  // carregarConfig()/carregarGrade() (chamarGas rejeita a Promise quando o
  // fetch falha) virava uma exceção não tratada que interrompia a IIFE no
  // meio, antes dos setInterval também. Agora os pollings são armados
  // sempre, logo de cara, dentro de um try/finally — tanto o "fora do ar"
  // quanto uma rede instável se resolvem sozinhos no próximo poll (6s/20s),
  // sem precisar de F5.
  try {
    await carregarConfig();
    if (!estado.config || (estado.config.publicado !== true && estado.config.publicado !== 'true')) return;
    await carregarGrade();
    renderizarBarra();
    // só na carga inicial da página, nunca a cada poll de 6s — e nunca se a
    // rifa já encerrou (não dá mais pra pagar nada)
    if (!rifaEncerrada()) avisarPendenciaSeHouver();
  } catch (e) {
    // sem internet (ou instável) bem no carregamento inicial — os pollings
    // armados no finally abaixo tentam de novo sozinhos, sem travar a página
  } finally {
    // atualização "em tempo real" — repolling a cada 6s
    setInterval(carregarGrade, 6000);
    // Config (onde mora o vencedor do sorteio, preço, etc.) — intervalo mais
    // longo que o da grade porque muda com bem menos frequência.
    setInterval(carregarConfig, 20000);
  }
})();
