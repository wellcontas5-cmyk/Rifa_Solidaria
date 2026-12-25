// Rifa Solidária — painel admin
// Backend: I.Merca GAS (ações "rifaAdmin*"), temporário — ver CLAUDE.md

var URL_GAS = 'https://script.google.com/macros/s/AKfycbx0sLqEbERBL50mq5ZfzXBqEUz5V0LS77Jw15xpdlR9njleZKaRRnioKxPT7P1LP53-1Q/exec';

var estado = {
  adminToken: localStorage.getItem('rifa_admin_token') || '',
  valorNumero: 15,
  minutosReserva: 30
};

// escapa texto vindo do comprador (nome, telefone) antes de inserir via
// innerHTML — sem isso, alguém que reserva um número e digita um nome tipo
// `<img src=x onerror=alert(1)>` no campo "Seu nome" do site público
// executaria esse HTML/script dentro do NAVEGADOR DO ADMIN assim que a
// lista de pendentes/vendidos renderizasse (achado na varredura de
// 2026-12-25 — nenhum dos dois arquivos deste painel escapava dado nenhum
// vindo do backend, diferente do site público que já tinha escaparHtml/
// escaparAtributo desde o início).
function escaparHtml(v) {
  return (v || '').toString().replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function escaparAtributo(v) {
  return (v || '').toString().replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}

// alert()/confirm() nativos do navegador mostram a URL do site no título
// ("wellcontas5-cmyk.github.io diz") — visualmente agressivo. Substituem por
// um popup próprio, com o nome do painel, usando as mesmas cores do admin
// (--card/--borda/--marca). Pedido em 2026-12-25.
function popupProprio(mensagem, comCancelar) {
  return new Promise(function (resolve) {
    var overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed; inset:0; background:rgba(5,8,15,0.8); display:flex; align-items:center; justify-content:center; z-index:9999; padding:16px;';
    overlay.innerHTML =
      '<div style="background:var(--card); border:1px solid var(--borda); border-radius:16px; padding:20px; max-width:380px; width:100%;">' +
      '<h3 style="margin-top:0; color:var(--marca);">🛠️ Painel da Rifa</h3>' +
      '<p style="white-space:pre-line; margin:0 0 18px; color:var(--texto);">' + escaparHtml(mensagem) + '</p>' +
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

// mesma máscara (DD) DDDDD-DDDD do site público — ver formatarTelefone em src/app.js
function formatarTelefone(v) {
  var d = (v || '').replace(/\D/g, '').slice(0, 11);
  if (d.length <= 2) return d.length ? '(' + d : '';
  if (d.length <= 6) return '(' + d.slice(0, 2) + ') ' + d.slice(2);
  if (d.length <= 10) return '(' + d.slice(0, 2) + ') ' + d.slice(2, 6) + '-' + d.slice(6);
  return '(' + d.slice(0, 2) + ') ' + d.slice(2, 7) + '-' + d.slice(7);
}

// substitui o prompt() nativo pra pedir PIN — prompt() nunca mascara a
// digitação (não existe um "prompt de senha" no navegador), então o PIN
// ficava visível na tela de qualquer um que estivesse olhando. Este modal
// usa um <input type="password"> de verdade, com os mesmos * de qualquer
// campo de senha. Resolve com o PIN digitado, ou null se cancelar/Escape.
function pedirPin(mensagem) {
  return new Promise(function (resolve) {
    var overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed; inset:0; background:rgba(5,8,16,0.88); z-index:9999; display:flex; align-items:center; justify-content:center; padding:20px;';
    overlay.innerHTML =
      '<div style="background:var(--card); border:1px solid var(--borda); border-radius:14px; padding:24px; max-width:380px; width:100%;">' +
      '<p style="margin:0 0 14px; color:var(--texto);">' + mensagem + '</p>' +
      '<input type="password" id="pedirPinInput" autofocus style="width:100%; padding:10px 12px; border-radius:8px; border:1px solid var(--borda); background:var(--card-2); color:var(--texto); font-family:inherit; font-size:inherit; box-sizing:border-box;">' +
      '<div style="display:flex; gap:8px; margin-top:16px; justify-content:flex-end;">' +
      '<button class="btn btn-secundario" id="pedirPinCancelar">Cancelar</button>' +
      '<button class="btn btn-primario" id="pedirPinOk">OK</button>' +
      '</div>' +
      '</div>';
    document.body.appendChild(overlay);
    var input = document.getElementById('pedirPinInput');
    input.focus();

    function finalizar(valor) {
      overlay.remove();
      resolve(valor);
    }
    document.getElementById('pedirPinOk').addEventListener('click', function () { finalizar(input.value.trim() || null); });
    document.getElementById('pedirPinCancelar').addEventListener('click', function () { finalizar(null); });
    input.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') finalizar(input.value.trim() || null);
      if (ev.key === 'Escape') finalizar(null);
    });
  });
}

// Mesmo padrão de modal do pedirPin, mas pra confirmação digitada de texto
// (não é segredo, não mascara) — usado só em "Apagar tudo" pra exigir
// digitar a palavra "APAGAR" antes de seguir. Antes isso usava o prompt()
// nativo do navegador, que fica sem rótulo nenhum junto do campo de PIN
// mascarado logo acima — achado em 2026-12-24: o admin confundiu os dois e
// digitou o próprio PIN ali, que ficou visível em texto puro na tela (o
// prompt() nativo não tem como mascarar). Este modal deixa claro, com texto
// e placeholder, que é a palavra "APAGAR" que se espera ali, não o PIN.
function pedirConfirmacaoTexto(mensagem, placeholder) {
  return new Promise(function (resolve) {
    var overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed; inset:0; background:rgba(5,8,16,0.88); z-index:9999; display:flex; align-items:center; justify-content:center; padding:20px;';
    overlay.innerHTML =
      '<div style="background:var(--card); border:1px solid var(--erro); border-radius:14px; padding:24px; max-width:380px; width:100%;">' +
      '<p style="margin:0 0 14px; color:var(--texto);">' + mensagem + '</p>' +
      '<input type="text" id="pedirTextoInput" autocomplete="off" autofocus placeholder="' + placeholder + '" style="width:100%; padding:10px 12px; border-radius:8px; border:1px solid var(--borda); background:var(--card-2); color:var(--texto); font-family:inherit; font-size:inherit; box-sizing:border-box;">' +
      '<div style="display:flex; gap:8px; margin-top:16px; justify-content:flex-end;">' +
      '<button class="btn btn-secundario" id="pedirTextoCancelar">Cancelar</button>' +
      '<button class="btn btn-erro" id="pedirTextoOk">Confirmar</button>' +
      '</div>' +
      '</div>';
    document.body.appendChild(overlay);
    var input = document.getElementById('pedirTextoInput');
    input.focus();

    function finalizar(valor) {
      overlay.remove();
      resolve(valor);
    }
    document.getElementById('pedirTextoOk').addEventListener('click', function () { finalizar(input.value.trim() || null); });
    document.getElementById('pedirTextoCancelar').addEventListener('click', function () { finalizar(null); });
    input.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') finalizar(input.value.trim() || null);
      if (ev.key === 'Escape') finalizar(null);
    });
  });
}

async function chamarGas(payload) {
  payload.adminToken = estado.adminToken;
  var resp = await fetch(URL_GAS, { method: 'POST', body: JSON.stringify(payload), redirect: 'follow' });
  if (!resp.ok) throw new Error('Erro de rede: ' + resp.status);
  return await resp.json();
}

// Spinner grande no MEIO DA TELA, além do spinner pequeno que já troca o
// texto do próprio botão — o botão clicado às vezes é pequeno, ou a lista ao
// redor dele é recarregada e some da vista, e aí o spinner do botão sozinho
// passa despercebido. Esse overlay cobre a tela toda enquanto qualquer ação
// de servidor está rodando, pra nunca restar dúvida de que algo está
// acontecendo. Um único elemento é criado uma vez e reaproveitado (troca só
// o texto) nas chamadas seguintes — nunca empilha overlays um sobre o outro.
function mostrarEsperaTela(mensagem) {
  var overlay = document.getElementById('esperaTelaGlobal');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'esperaTelaGlobal';
    overlay.style.cssText = 'position:fixed; inset:0; background:rgba(5,8,16,0.75); z-index:10000; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:14px;';
    overlay.innerHTML =
      '<span class="spinner" style="width:36px; height:36px; border-width:4px;"></span>' +
      '<span id="esperaTelaTexto" style="color:#f4f6fb; font-size:1rem;"></span>';
    document.body.appendChild(overlay);
  }
  document.getElementById('esperaTelaTexto').textContent = mensagem || 'Processando…';
  overlay.style.display = 'flex';
}
function esconderEsperaTela() {
  var overlay = document.getElementById('esperaTelaGlobal');
  if (overlay) overlay.style.display = 'none';
}

// Toda ação que depende de uma chamada ao servidor (qualquer `chamarGas`)
// precisa dar algum feedback visual de "estou rodando" — sem isso a pessoa
// clica de novo achando que não funcionou, ou não sabe se já pode fechar a
// aba. `comSpinner` desabilita o botão clicado e troca o texto por um
// spinner girando + a mensagem de carregamento, e mostra o mesmo texto no
// spinner grande do meio da tela (`mostrarEsperaTela`); ao final (sucesso OU
// erro) restaura o texto e reabilita — exceto quando a própria ação já
// destrói o botão (ex.: a lista é recarregada e o botão nem existe mais),
// caso em que restaurar um botão que já sumiu do DOM não tem efeito nenhum
// e é inofensivo.
// `semTelaCheia=true` pula o overlay que cobre a tela toda — só o próprio
// botão fica com spinner, travado. Usado nas ações de autorizar/reverter/
// recusar número (pedido em 2026-12-24): o admin pode ter vários números
// pendentes pra aprovar de uma vez e o overlay cheio obrigava esperar um
// terminar pra clicar no próximo. Sem o overlay, cada botão trava só o
// próprio clique duplo (disabled) e os outros continuam livres — dá pra
// clicar em "Confirmar" de 5 números em sequência rápida, cada um rodando
// em paralelo.
async function comSpinner(btn, textoCarregando, fn, semTelaCheia) {
  if (!semTelaCheia) mostrarEsperaTela(textoCarregando);
  if (!btn) {
    try { return await fn(); } finally { if (!semTelaCheia) esconderEsperaTela(); }
  }
  var original = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> ' + textoCarregando;
  try {
    return await fn();
  } finally {
    btn.disabled = false;
    btn.innerHTML = original;
    if (!semTelaCheia) esconderEsperaTela();
  }
}

document.getElementById('btnVerificarPin').addEventListener('click', async function () {
  var pin = document.getElementById('campoPin').value.trim();
  var erroEl = document.getElementById('erroPin');
  erroEl.textContent = '';
  if (!pin) { erroEl.textContent = 'Digite o PIN.'; return; }

  var btn = document.getElementById('btnVerificarPin');
  var original = btn.textContent;
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Verificando…';
  mostrarEsperaTela('Verificando…');
  try {
    var r = await fetch(URL_GAS, { method: 'POST', body: JSON.stringify({ acao: 'rifaVerificarPin', pin: pin }), redirect: 'follow' });
    var json = await r.json();
    if (!json.ok) {
      erroEl.textContent = json.erro || 'PIN incorreto.';
      btn.disabled = false;
      btn.textContent = original;
      return;
    }
    document.getElementById('telaPin').style.display = 'none';
    if (json.precisaTrocarPin) {
      estado.pinAtual = pin; // só em memória, nunca salvo — usado uma vez pra confirmar a troca
      document.getElementById('telaTrocarPin').style.display = 'block';
    } else {
      document.getElementById('telaLogin').style.display = 'block';
    }
  } catch (e) {
    erroEl.textContent = 'Erro de conexão. Tente de novo.';
    btn.disabled = false;
    btn.textContent = original;
  } finally {
    esconderEsperaTela();
  }
});

document.getElementById('campoPin').addEventListener('keydown', function (ev) {
  if (ev.key === 'Enter') document.getElementById('btnVerificarPin').click();
});

document.getElementById('btnSalvarNovoPin').addEventListener('click', async function () {
  var novo = document.getElementById('campoNovoPin').value.trim();
  var confirma = document.getElementById('campoNovoPinConfirma').value.trim();
  var erroEl = document.getElementById('erroTrocarPin');
  erroEl.textContent = '';

  if (!/^[0-9]{4,8}$/.test(novo)) { erroEl.textContent = 'O PIN precisa ter entre 4 e 8 números.'; return; }
  if (novo !== confirma) { erroEl.textContent = 'Os dois PINs não são iguais.'; return; }

  var btn = document.getElementById('btnSalvarNovoPin');
  var original = btn.textContent;
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Salvando…';
  mostrarEsperaTela('Salvando novo PIN…');
  try {
    var r = await fetch(URL_GAS, {
      method: 'POST',
      body: JSON.stringify({ acao: 'rifaTrocarPin', pinAtual: estado.pinAtual, pinNovo: novo }),
      redirect: 'follow'
    });
    var json = await r.json();
    if (!json.ok) {
      erroEl.textContent = json.erro || 'Não foi possível salvar o novo PIN.';
      btn.disabled = false;
      btn.textContent = original;
      return;
    }
    estado.pinAtual = '';
    document.getElementById('telaTrocarPin').style.display = 'none';
    document.getElementById('telaLogin').style.display = 'block';
  } catch (e) {
    erroEl.textContent = 'Erro de conexão. Tente de novo.';
    btn.disabled = false;
    btn.textContent = original;
  } finally {
    esconderEsperaTela();
  }
});

document.getElementById('btnEntrar').addEventListener('click', async function () {
  var token = document.getElementById('campoToken').value.trim();
  var erroEl = document.getElementById('erroLogin');
  erroEl.textContent = '';
  if (!token) { erroEl.textContent = 'Cole o token admin.'; return; }
  estado.adminToken = token;
  var btn = this;
  var original = btn.textContent;
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Entrando…';
  mostrarEsperaTela('Entrando…');
  try {
    var cfg = await chamarGas({ acao: 'rifaAdminGetConfig' });
    if (!cfg.ok) { erroEl.textContent = 'Token inválido.'; btn.disabled = false; btn.textContent = original; return; }
    estado.valorNumero = Number(cfg.valor_numero) || 15;
    estado.minutosReserva = Number(cfg.tempo_reserva_minutos) || 30;
    estado.publicado = cfg.publicado === true || cfg.publicado === 'true';
    estado.publicadoEm = cfg.publicado_em || '';
    await carregarManifestoFotos();
    preencherFormularioConfig(cfg);
    // mensagem_aviso não passa pelo ciclo de rascunho/Publicar (ver
    // rifaAdminDefinirMensagemAviso) — mostra o que estiver no ar agora,
    // pra reabrir o painel não esconder que já existe uma mensagem publicada
    document.getElementById('campoMensagemAviso').value = cfg.mensagem_aviso || '';
    atualizarStatusPublicacao();
    localStorage.setItem('rifa_admin_token', token);
    document.getElementById('telaLogin').style.display = 'none';
    document.getElementById('telaPainel').style.display = 'block';
    carregarTudo();
    setInterval(carregarTudo, 15000);
  } catch (e) {
    erroEl.textContent = 'Erro de conexão. Tente de novo.';
    btn.disabled = false;
    btn.textContent = original;
  } finally {
    esconderEsperaTela();
  }
});

// mapeia id do campo no formulário → chave na Config
var MAPA_CAMPOS_CONFIG = {
  cfgTituloRifa: 'titulo_rifa',
  cfgSubtituloRifa: 'subtitulo_rifa',
  cfgProdutoTitulo: 'produto_titulo',
  cfgProdutoDescricao: 'produto_descricao',
  cfgProdutoFotoUrl: 'produto_foto_url',
  cfgPixChave: 'pix_chave',
  cfgPixNome: 'pix_nome',
  cfgValorNumero: 'valor_numero',
  cfgTempoReserva: 'tempo_reserva_minutos',
  cfgSogroNome: 'sogro_nome',
  cfgSogroFotoUrl: 'sogro_foto_url',
  cfgSogroHistoria: 'sogro_historia',
  cfgSorteioMetodo: 'sorteio_metodo',
  cfgSorteioPercentual: 'sorteio_percentual_gatilho',
  cfgSorteioData: 'sorteio_data_hora',
  cfgAdminEmail: 'admin_email',
  cfgContatoNome: 'contato_nome',
  cfgContatoWhatsapp: 'contato_whatsapp'
};

// monta a grade de miniaturas clicáveis com as fotos já publicadas em
// assets/manifest_fotos.json (não um <select> de texto) — o admin precisa
// VER a foto antes de escolher, não só um rótulo. Pra usar uma foto nova
// numa campanha nova, peça pra adicionar o arquivo em assets/ e incluir a
// entrada no manifesto.
function montarGradeFotos(gradeId, inputId, lista) {
  var grade = document.getElementById(gradeId);
  var input = document.getElementById(inputId);
  grade.innerHTML = '';
  (lista || []).forEach(function (item) {
    var opcao = document.createElement('div');
    opcao.className = 'opcao-foto';
    opcao.innerHTML = '<img src="../assets/' + escaparAtributo(item.arquivo) + '" alt=""><span>' + escaparHtml(item.rotulo || item.arquivo) + '</span>';
    opcao.addEventListener('click', function () {
      input.value = item.arquivo;
      input.dispatchEvent(new Event('change'));
      marcarFotoSelecionada(gradeId, item.arquivo);
    });
    opcao.dataset.arquivo = item.arquivo;
    grade.appendChild(opcao);
  });
  marcarFotoSelecionada(gradeId, input.value);
}

// destaca com borda a miniatura cujo arquivo bate com o valor salvo —
// chamada tanto no clique quanto depois que a Config carregada preenche o
// <input type="hidden"> (preencherFormularioConfig)
function marcarFotoSelecionada(gradeId, valor) {
  var grade = document.getElementById(gradeId);
  Array.prototype.forEach.call(grade.children, function (opcao) {
    opcao.classList.toggle('selecionada', opcao.dataset.arquivo === valor);
  });
}

var manifestoFotosCarregado = null; // guardado pra preencherFormularioConfig poder escolher um padrão

async function carregarManifestoFotos() {
  try {
    var r = await fetch('../assets/manifest_fotos.json');
    var manifesto = await r.json();
    manifestoFotosCarregado = manifesto;
    montarGradeFotos('gradeFotosProduto', 'cfgProdutoFotoUrl', manifesto.produto);
    montarGradeFotos('gradeFotosSogro', 'cfgSogroFotoUrl', manifesto.sogro);
  } catch (e) {
    // sem manifesto (ou falha de rede) — grade fica vazia; o site público
    // já cai no fallback de assets/produto_foto.jpg / sogro_foto.jpg
  }
}

function preencherFormularioConfig(cfg) {
  Object.keys(MAPA_CAMPOS_CONFIG).forEach(function (idCampo) {
    var chave = MAPA_CAMPOS_CONFIG[idCampo];
    var el = document.getElementById(idCampo);
    if (el && cfg[chave] !== undefined) {
      el.value = idCampo === 'cfgContatoWhatsapp' ? formatarTelefone(cfg[chave]) : cfg[chave];
    }
  });
  // Campanha nova (ou recém-reiniciada) chega com os campos de foto em
  // branco — sem uma foto marcada, a gravação do sorteio sai sem imagem
  // nenhuma, e é fácil esquecer de escolher manualmente antes de gravar
  // (pedido em 2026-12-24: "já deixa clicado, não precisa de eu clicar").
  // Só entra um padrão quando o campo está REALMENTE vazio — se já tiver um
  // arquivo salvo (campanha em andamento), a escolha do admin nunca é
  // sobrescrita. O padrão escolhido já é salvo (como qualquer outra edição),
  // não fica só na tela.
  var produtoFotoEl = document.getElementById('cfgProdutoFotoUrl');
  var sogroFotoEl = document.getElementById('cfgSogroFotoUrl');
  var escolheuPadrao = false;
  if (!produtoFotoEl.value && manifestoFotosCarregado && manifestoFotosCarregado.produto && manifestoFotosCarregado.produto.length) {
    produtoFotoEl.value = manifestoFotosCarregado.produto[0].arquivo;
    escolheuPadrao = true;
  }
  if (!sogroFotoEl.value && manifestoFotosCarregado && manifestoFotosCarregado.sogro && manifestoFotosCarregado.sogro.length) {
    sogroFotoEl.value = manifestoFotosCarregado.sogro[0].arquivo;
    escolheuPadrao = true;
  }
  if (escolheuPadrao) agendarSalvarConfigAutomatico();
  // sincroniza o destaque visual da grade de fotos com o valor que acabou de
  // ser carregado da Config (carregarManifestoFotos já rodou antes e marcou
  // com a grade ainda vazia) — se o valor salvo for um link antigo do Drive
  // (de antes da migração pro seletor local), nenhuma miniatura bate e a
  // grade fica sem destaque, o que é o comportamento certo: avisa visualmente
  // que precisa escolher uma foto de novo
  marcarFotoSelecionada('gradeFotosProduto', document.getElementById('cfgProdutoFotoUrl').value);
  marcarFotoSelecionada('gradeFotosSogro', document.getElementById('cfgSogroFotoUrl').value);
  var numero = Number(cfg.campanha_numero) || 1;
  document.getElementById('indicadorCampanha').textContent =
    '📋 Campanha ' + numero + (cfg.campanha_pasta_atual ? ' — pasta "' + cfg.campanha_pasta_atual + '"' : '');
}

function formatarDataHora(iso) {
  if (!iso) return '';
  var d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('pt-BR') + ' às ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

// Reflete `estado.publicado`/`estado.publicadoEm` no texto de status e no
// botão — o mesmo botão vira "Publicar" (verde) ou "Tirar do ar" (vermelho)
// dependendo se a rifa está no ar agora, sem precisar de dois botões.
function atualizarStatusPublicacao() {
  var statusEl = document.getElementById('statusPublicacao');
  var btn = document.getElementById('btnPublicar');
  if (estado.publicado) {
    statusEl.innerHTML = '🟢 <b>No ar</b> — publicado em ' + (formatarDataHora(estado.publicadoEm) || '—');
    btn.className = 'btn btn-erro';
    btn.textContent = '🔴 Tirar do ar';
  } else {
    statusEl.innerHTML = '⚪ <b>Fora do ar</b>' + (estado.publicadoEm ? ' — última publicação: ' + formatarDataHora(estado.publicadoEm) : ' — nunca publicado');
    btn.className = 'btn btn-primario';
    btn.textContent = '📤 Publicar';
  }
}

document.getElementById('btnPublicar').addEventListener('click', async function () {
  var avisoEl = document.getElementById('avisoPublicar');
  avisoEl.textContent = '';
  var btn = this;

  if (estado.publicado) {
    if (!await confirmarApp('Tirar a rifa do ar? Quem acessar o link vai ver uma tela de "fora do ar" até você publicar de novo. Nada é apagado — o rascunho e a última versão publicada continuam salvos. Essa ação pede o PIN.')) return;
    var pinDespublicar = await pedirPin('Digite seu PIN atual pra tirar a rifa do ar:');
    if (!pinDespublicar) return;
    // atualizarStatusPublicacao() tem que rodar DEPOIS do comSpinner terminar
    // — ele restaura o innerHTML original do botão no finally, então
    // chamar aqui dentro seria sobrescrito e o botão ficaria com o texto
    // antigo (ex.: classe nova mas texto "Tirar do ar" preso, mesmo já
    // publicado de novo)
    var sucesso1 = false;
    await comSpinner(btn, 'Tirando do ar…', async function () {
      var r = await chamarGas({ acao: 'rifaAdminDespublicar', pin: pinDespublicar });
      if (!r.ok) { avisoEl.style.color = '#fca5a5'; avisoEl.textContent = r.erro || 'Erro ao tirar do ar.'; return; }
      estado.publicado = false;
      sucesso1 = true;
      avisoEl.style.color = '#22c55e';
      avisoEl.textContent = 'Fora do ar. O link agora mostra que a rifa está indisponível.';
    });
    if (sucesso1) atualizarStatusPublicacao();
  } else {
    if (!await confirmarApp('Publicar o conteúdo atual? Tudo que está salvo como rascunho agora (título, produto, Pix, história, etc.) vai aparecer pra quem acessar o link. Essa ação pede o PIN.')) return;
    var pinPublicar = await pedirPin('Digite seu PIN atual pra publicar:');
    if (!pinPublicar) return;
    var sucesso2 = false;
    await comSpinner(btn, 'Publicando…', async function () {
      var r = await chamarGas({ acao: 'rifaAdminPublicarConteudo', pin: pinPublicar });
      if (!r.ok) { avisoEl.style.color = '#fca5a5'; avisoEl.textContent = r.erro || 'Erro ao publicar.'; return; }
      estado.publicado = true;
      estado.publicadoEm = r.publicadoEm || new Date().toISOString();
      sucesso2 = true;
      avisoEl.style.color = '#22c55e';
      avisoEl.textContent = 'Publicado! Já está no ar pra quem acessar o link.';
    });
    if (sucesso2) atualizarStatusPublicacao();
  }
});

// espera a pessoa parar de digitar por `atraso`ms antes de rodar `fn` — sem
// isso, salvar a cada tecla digitada manda uma chamada ao GAS por letra
function debounce(fn, atraso) {
  var timer = null;
  return function () {
    var args = arguments, ctx = this;
    clearTimeout(timer);
    timer = setTimeout(function () { fn.apply(ctx, args); }, atraso);
  };
}

async function salvarConfig(automatico) {
  var avisoEl = document.getElementById('avisoConfig');
  var payload = { acao: 'rifaAdminAtualizarConfig' };
  Object.keys(MAPA_CAMPOS_CONFIG).forEach(function (idCampo) {
    var chave = MAPA_CAMPOS_CONFIG[idCampo];
    var el = document.getElementById(idCampo);
    payload[chave] = el ? el.value.trim() : '';
  });

  var btn = document.getElementById('btnSalvarConfig');
  avisoEl.style.color = '#9aa4b8';
  avisoEl.textContent = 'Salvando…';
  // o spinner grande do meio da tela só aparece no clique manual — no
  // salvamento automático (digitando) ele interromperia a pessoa a cada
  // 1,2s sem necessidade; o aviso de texto já avisa "Salvando…" nesse caso
  if (!automatico) { btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Salvando…'; mostrarEsperaTela('Salvando conteúdo…'); }
  try {
    var r = await chamarGas(payload);
    if (!r.ok) {
      avisoEl.style.color = '#fca5a5';
      avisoEl.textContent = r.erro || 'Erro ao salvar.';
    } else {
      estado.valorNumero = Number(payload.valor_numero) || estado.valorNumero;
      avisoEl.style.color = '#22c55e';
      // Com a rifa já no ar, salvar já republica sozinho (ver
      // rifaAdminAtualizarConfig no backend) — só precisa do clique manual
      // em "Publicar" na primeira vez ou depois de "Tirar do ar".
      if (r.republicado) {
        estado.publicadoEm = r.publicadoEm || estado.publicadoEm;
        atualizarStatusPublicacao();
        avisoEl.textContent = automatico
          ? 'Salvo e já no ar ✓'
          : 'Salvo e já reflete na página pública — a rifa está no ar.';
      } else {
        avisoEl.textContent = automatico
          ? 'Salvo como rascunho ✓'
          : 'Salvo como rascunho! Clique em "Publicar" pra colocar no ar.';
      }
    }
  } catch (e) {
    avisoEl.style.color = '#fca5a5';
    avisoEl.textContent = 'Erro de conexão. Tente de novo.';
  } finally {
    if (!automatico) { btn.disabled = false; btn.textContent = 'Salvar conteúdo'; esconderEsperaTela(); }
  }
}

document.getElementById('btnSalvarConfig').addEventListener('click', function () { salvarConfig(false); });

// salvamento automático: qualquer edição em qualquer campo do formulário
// dispara o salvamento sozinho ~1,2s depois que a pessoa para de digitar —
// o botão "Salvar conteúdo" continua ali, só não é mais obrigatório.
// Timer exposto (não é um debounce() anônimo) pra poder ser cancelado por
// "Reiniciar campanha" — sem isso, uma edição pendente no formulário podia
// salvar sozinha por cima da Config recém-zerada, alguns segundos depois do
// reinício, bem antes do reload automático da página.
var timerConfigAutomatico = null;
function agendarSalvarConfigAutomatico() {
  clearTimeout(timerConfigAutomatico);
  timerConfigAutomatico = setTimeout(function () {
    // zera ANTES de salvar, não depois — sem isso a variável fica com o id
    // do timer já disparado (não nulo, mesmo inválido) até a próxima edição,
    // e o listener de 'pagehide' lá embaixo interpretaria qualquer saída da
    // página nesse meio-tempo como "ainda tem autosave pendente", disparando
    // um fetch duplicado com os mesmos dados que acabaram de ser salvos
    timerConfigAutomatico = null;
    salvarConfig(true);
  }, 1200);
}
Object.keys(MAPA_CAMPOS_CONFIG).forEach(function (idCampo) {
  var el = document.getElementById(idCampo);
  if (!el) return;
  // <input type="hidden"> das fotos (preenchido por clique na grade de
  // miniaturas, via dispatchEvent) e <select> não disparam 'input' de forma
  // confiável em todo navegador — 'change' cobre os dois casos
  var usaChange = el.tagName === 'SELECT' || el.type === 'hidden';
  el.addEventListener(usaChange ? 'change' : 'input', agendarSalvarConfigAutomatico);
});

// Rede de segurança: se a pessoa der F5/fechar a aba ANTES dos 1,2s do
// autosave passarem, o setTimeout pendente nunca dispara e a última letra
// digitada se perde — fica valendo só o que foi salvo na pausa anterior.
// 'pagehide' dispara exatamente nesse momento (recarregar, fechar, navegar
// pra outro link); se ainda houver um autosave pendente, cancela o timer e
// manda o payload na hora com `keepalive: true`, que faz o navegador
// terminar a requisição mesmo com a página já saindo (sem isso, um fetch
// comum é abortado junto com a navegação).
window.addEventListener('pagehide', function () {
  if (!timerConfigAutomatico) return;
  clearTimeout(timerConfigAutomatico);
  timerConfigAutomatico = null;
  var payload = { acao: 'rifaAdminAtualizarConfig', adminToken: estado.adminToken };
  Object.keys(MAPA_CAMPOS_CONFIG).forEach(function (idCampo) {
    var chave = MAPA_CAMPOS_CONFIG[idCampo];
    var el = document.getElementById(idCampo);
    payload[chave] = el ? el.value.trim() : '';
  });
  try {
    fetch(URL_GAS, { method: 'POST', body: JSON.stringify(payload), keepalive: true });
  } catch (e) { /* melhor esforço — não há como mostrar erro, a página já saiu */ }
});

document.getElementById('cfgContatoWhatsapp').addEventListener('input', function (ev) {
  ev.target.value = formatarTelefone(ev.target.value);
});

document.getElementById('btnReiniciarCampanha').addEventListener('click', async function () {
  var avisoEl = document.getElementById('avisoReiniciar');
  avisoEl.textContent = '';
  var campoQuantidade = document.getElementById('reiniciarQuantidade').value.trim();
  // antes, qualquer valor inválido (0, negativo, texto) virava silenciosamente
  // 100 pelo `|| 100` — o admin podia digitar errado e reiniciar com uma
  // quantidade que não pediu, sem nenhum aviso (achado na varredura de
  // 2026-12-25). Vazio continua caindo no padrão de 100; valor digitado e
  // inválido agora é rejeitado com uma mensagem clara.
  var quantidade = campoQuantidade ? parseInt(campoQuantidade, 10) : 100;
  if (!quantidade || quantidade < 1 || quantidade > 100000) {
    avisoEl.style.color = '#fca5a5';
    avisoEl.textContent = 'Digite uma quantidade inicial válida (maior que 0).';
    return;
  }
  var pin = document.getElementById('reiniciarPin').value.trim();

  if (!pin) { avisoEl.style.color = '#fca5a5'; avisoEl.textContent = 'Digite seu PIN atual pra confirmar.'; return; }
  if (!await confirmarApp(
    'ATENÇÃO: isso arquiva (não apaga) todos os números e vendas desta campanha, ' +
    'zera a grade com ' + quantidade + ' números disponíveis, limpa produto/Pix/história/vencedor ' +
    'e derruba o PIN pro inicial — você vai precisar trocar o PIN de novo no próximo acesso.\n\n' +
    'Tem certeza que quer reiniciar tudo pra uma campanha nova?'
  )) return;

  // cancela qualquer salvamento automático pendente do formulário de conteúdo
  // antes de reiniciar — sem isso, uma edição feita segundos antes podia
  // disparar depois do reinício e sobrescrever a Config recém-zerada
  clearTimeout(timerConfigAutomatico);

  var btn = document.getElementById('btnReiniciarCampanha');
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Reiniciando…';
  mostrarEsperaTela('Reiniciando campanha…');
  try {
    var r = await chamarGas({ acao: 'rifaAdminReiniciarCampanha', quantidadeInicial: quantidade, pinConfirmacao: pin });
    if (!r.ok) {
      avisoEl.style.color = '#fca5a5';
      avisoEl.textContent = r.erro || 'Erro ao reiniciar.';
      btn.disabled = false;
      btn.textContent = 'Reiniciar tudo';
      return;
    }
    avisoEl.style.color = '#22c55e';
    avisoEl.textContent = 'Campanha reiniciada! Dados antigos arquivados em "' + r.arquivoCriado + '". ' +
      'Comprovantes novos vão pra pasta "' + r.pastaCampanha + '" no Drive (a pasta antiga fica intacta). ' +
      'Esta página vai recarregar e pedir o PIN inicial de novo em instantes.';
    localStorage.removeItem('rifa_admin_token');
    setTimeout(function () { window.location.reload(); }, 3500);
  } catch (e) {
    avisoEl.style.color = '#fca5a5';
    avisoEl.textContent = 'Erro de conexão. Tente de novo.';
    btn.disabled = false;
    btn.textContent = 'Reiniciar tudo';
  } finally {
    esconderEsperaTela();
  }
});

document.getElementById('btnApagarTudo').addEventListener('click', async function () {
  var avisoEl = document.getElementById('avisoApagarTudo');
  avisoEl.textContent = '';
  var campoQuantidadeApagar = document.getElementById('apagarQuantidade').value.trim();
  // mesmo problema do "Reiniciar campanha" acima: valor inválido não pode
  // virar 100 em silêncio numa ação deste tamanho.
  var quantidade = campoQuantidadeApagar ? parseInt(campoQuantidadeApagar, 10) : 100;
  if (!quantidade || quantidade < 1 || quantidade > 100000) {
    avisoEl.style.color = '#fca5a5';
    avisoEl.textContent = 'Digite uma quantidade inicial válida (maior que 0).';
    return;
  }
  var pin = document.getElementById('apagarPin').value.trim();

  if (!pin) { avisoEl.style.color = '#fca5a5'; avisoEl.textContent = 'Digite seu PIN atual pra confirmar.'; return; }
  if (!await confirmarApp(
    'ATENÇÃO: isso APAGA DE VEZ todas as pastas de comprovantes e de backup JSON de TODAS ' +
    'as campanhas no Drive (vão pra lixeira), apaga o histórico de campanhas arquivadas e de ' +
    'sorteios na planilha, zera a grade com ' + quantidade + ' números, limpa todo o conteúdo e ' +
    'derruba o PIN pro inicial. Não é só esta campanha — é TUDO que já existiu nesse sistema.\n\n' +
    'Tem certeza que quer apagar tudo e recomeçar do absoluto zero?'
  )) return;
  // segunda confirmação, digitada — uma ação desse tamanho não devia acontecer
  // só com dois cliques em sequência (confirm() é fácil de clicar sem ler)
  var digitado = await pedirConfirmacaoTexto('Pra confirmar de vez, digite a palavra <b>APAGAR</b> (em maiúsculas) — isso não é o PIN:', 'Ex.: APAGAR');
  if (digitado !== 'APAGAR') {
    avisoEl.style.color = '#fca5a5';
    avisoEl.textContent = 'Cancelado — nada foi apagado.';
    return;
  }

  clearTimeout(timerConfigAutomatico);

  var btn = document.getElementById('btnApagarTudo');
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Apagando…';
  mostrarEsperaTela('Apagando tudo…');
  try {
    var r = await chamarGas({ acao: 'rifaAdminApagarTudoDeVez', quantidadeInicial: quantidade, pinConfirmacao: pin });
    if (!r.ok) {
      avisoEl.style.color = '#fca5a5';
      avisoEl.textContent = r.erro || 'Erro ao apagar.';
      btn.disabled = false;
      btn.textContent = 'Apagar tudo de vez';
      return;
    }
    avisoEl.style.color = '#22c55e';
    avisoEl.textContent = 'Tudo apagado! Pastas antigas do Drive foram pra lixeira, histórico zerado. ' +
      'Nova pasta: "' + r.pastaCampanha + '". Esta página vai recarregar e pedir o PIN inicial de novo em instantes.';
    localStorage.removeItem('rifa_admin_token');
    setTimeout(function () { window.location.reload(); }, 3500);
  } catch (e) {
    avisoEl.style.color = '#fca5a5';
    avisoEl.textContent = 'Erro de conexão. Tente de novo.';
    btn.disabled = false;
    btn.textContent = 'Apagar tudo de vez';
  } finally {
    esconderEsperaTela();
  }
});

async function carregarTudo() {
  await Promise.all([carregarPendentes(), carregarVendidos(), carregarTotalNumeros(), carregarCampanhasArquivadas()]);
}

function formatarDataSimples(ts) {
  if (!ts) return '';
  var d = new Date(ts);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('pt-BR');
}

async function carregarCampanhasArquivadas() {
  var container = document.getElementById('listaCampanhasArquivadas');
  var r = await chamarGas({ acao: 'rifaAdminListarCampanhasArquivadas' });
  if (!r.ok) { container.innerHTML = '<p class="vazio">Erro ao carregar.</p>'; return; }

  if (!r.campanhas.length) {
    container.innerHTML = '<p class="vazio">Nenhuma campanha arquivada ainda — só aparece aqui depois do primeiro "Reiniciar tudo".</p>';
    return;
  }

  container.innerHTML = r.campanhas.map(function (c) {
    return (
      '<div class="linha-reserva">' +
      '<div>' +
      '<b>Campanha ' + c.numeroCampanha + '</b> — "' + escaparHtml(c.nomePasta) + '"' +
      '<br><small style="color:#8a93a8;">Arquivada em ' + formatarDataSimples(c.dataArquivamento) + '</small>' +
      '</div>' +
      '<div class="acoes">' +
      // data-attribute + listener (não onclick="...nomeAbaArquivo...") — nomeAbaArquivo
      // é texto livre (nome de aba da planilha); o onclick antigo só escapava aspas
      // simples, mas o atributo HTML em volta usa aspas DUPLAS — um nome de campanha
      // com " quebraria o atributo e poderia injetar HTML/JS no próprio painel admin
      // (achado na varredura de 2026-12-25). data-nome-aba + escaparAtributo fecha
      // essa brecha sem mudar o comportamento.
      '<button class="btn btn-erro" data-nome-aba="' + escaparAtributo(c.nomeAbaArquivo) + '">Apagar esta campanha</button>' +
      '</div>' +
      '</div>'
    );
  }).join('');
  Array.prototype.forEach.call(container.querySelectorAll('button[data-nome-aba]'), function (btn) {
    btn.addEventListener('click', function () { apagarCampanhaArquivada(btn.dataset.nomeAba, btn); });
  });
}

async function apagarCampanhaArquivada(nomeAbaArquivo, btn) {
  if (!await confirmarApp('Apagar de vez a planilha e as pastas de comprovantes/backup dessa campanha arquivada? As outras campanhas e a atual não são afetadas. Isso não pode ser desfeito.')) return;
  var pin = await pedirPin('Digite seu PIN atual pra confirmar:');
  if (!pin) return;
  try {
    await comSpinner(btn, 'Apagando…', async function () {
      var r = await chamarGas({ acao: 'rifaAdminApagarCampanhaArquivada', nomeAbaArquivo: nomeAbaArquivo, pin: pin });
      if (!r.ok) { await alertarApp(r.erro || 'Erro ao apagar essa campanha.'); return; }
      carregarCampanhasArquivadas();
    });
  } catch (e) {
    // sem isso, uma falha de REDE (não lógica — chamarGas lança exceção, não
    // devolve {ok:false}) numa ação destrutiva ficava como promise rejeitada
    // sem nenhum aviso: o botão voltava ao normal (comSpinner cuida disso no
    // finally) mas o admin não sabia se apagou ou não (achado na varredura de
    // 2026-12-25).
    await alertarApp('Erro de conexão. Tente de novo.');
  }
}

async function carregarTotalNumeros() {
  try {
    var r = await chamarGas({ acao: 'rifaGetGrade' });
    if (r.ok) document.getElementById('statTotalNumeros').textContent = r.grade.length;
  } catch (e) { /* não crítico — estatística, não bloqueia o painel */ }
}

function rotuloTelefone(telefone, ehWhatsapp) {
  if (!telefone) return '(sem telefone)';
  return escaparHtml(telefone) + (ehWhatsapp ? ' 📱 WhatsApp' : ' ☎️ não é WhatsApp');
}

// só deixa virar link clicável (href) se for http(s) de verdade — sem isso,
// um comprovanteUrl que viesse como "javascript:..." (nunca deveria vir do
// Drive, mas nada no front garantia isso) executaria código ao ser clicado
// no navegador do admin. Com isso, qualquer coisa que não comece com
// http(s) aparece como texto puro em vez de link.
function linkComprovanteSeguro(url) {
  return typeof url === 'string' && /^https?:\/\//i.test(url) ? url : '';
}

function formatarData(ts) {
  if (!ts) return '';
  var d = new Date(ts);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

async function carregarPendentes() {
  var r = await chamarGas({ acao: 'rifaAdminListarReservas' });
  var container = document.getElementById('listaPendentes');
  if (!r.ok) { container.innerHTML = '<p class="vazio">Erro ao carregar.</p>'; return; }

  document.getElementById('statPendentes').textContent = r.reservas.length;
  document.getElementById('contagemPendentes').textContent = '(' + r.reservas.length + ')';

  if (!r.reservas.length) {
    container.innerHTML = '<p class="vazio">Nenhuma reserva pendente no momento.</p>';
    return;
  }

  // Botão "Preencher selecionados" pra quando a mesma pessoa comprou mais
  // de um número do mesmo lote (mesmo comprovante serve pra todos) — sem
  // isso o admin tinha que repetir o formulário inteiro, número por número,
  // pra uma compra só (pedido em 2026-12-25).
  var temAlgumSemComprovante = r.reservas.some(function (res) { return res.status !== 'aguardando_confirmacao'; });
  var barraSelecao = temAlgumSemComprovante
    ? '<div style="display:flex; align-items:center; gap:10px; margin-bottom:10px;">' +
      '<button class="btn btn-secundario" id="btnPreencherSelecionados" disabled>✏️ Preencher selecionados (0)</button>' +
      '</div>'
    : '';

  container.innerHTML = barraSelecao + r.reservas.map(function (res) {
    var temComprovante = res.status === 'aguardando_confirmacao';
    // só sem comprovante o prazo de 30 min corre de verdade (com comprovante
    // enviado o número já não expira mais, ver regra no backend) — por isso
    // o "até HH:MM" só aparece nesse caso, pra não sugerir uma expiração que
    // não existe mais
    var ateHorario = (!temComprovante && res.tsReserva)
      ? ' (até ' + new Date(new Date(res.tsReserva).getTime() + estado.minutosReserva * 60 * 1000)
          .toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) + ')'
      : '';
    return (
      '<div class="linha-reserva">' +
      '<div style="display:flex; align-items:flex-start; gap:8px;">' +
      // checkbox só nas reservas sem comprovante — "selecionar e preencher em
      // lote" não faz sentido pra quem já enviou o comprovante (temComprovante)
      (!temComprovante ? '<input type="checkbox" class="chk-pendente-lote" value="' + Number(res.numero) + '" style="width:auto; margin-top:3px;">' : '') +
      '<div>' +
      '<b>Nº ' + res.numero + '</b> — ' + (res.nome ? escaparHtml(res.nome) : '(sem nome)') + ' · ' + rotuloTelefone(res.telefone, res.ehWhatsapp) +
      '<br><span class="badge ' + escaparAtributo(res.status) + '">' + (temComprovante ? 'Aguardando confirmação' : 'Reservado, sem comprovante') + '</span>' +
      (temComprovante && linkComprovanteSeguro(res.comprovanteUrl) ? ' <a class="link-comprovante" href="' + escaparAtributo(linkComprovanteSeguro(res.comprovanteUrl)) + '" target="_blank" rel="noopener">Ver comprovante</a>' : '') +
      '<br><small style="color:#8a93a8;">Reservado em ' + formatarData(res.tsReserva) + ateHorario +
      (res.tsComprovante ? ' · comprovante em ' + formatarData(res.tsComprovante) : '') + '</small>' +
      '</div>' +
      '</div>' +
      '<div class="acoes">' +
      (temComprovante ? '<button class="btn btn-primario" onclick="confirmarPagamento(' + Number(res.numero) + ', this)">Confirmar</button>' : '') +
      // só faz sentido preencher por conta do comprador enquanto ainda falta
      // o comprovante — quem já enviou (temComprovante) não precisa disso
      (!temComprovante ? '<button class="btn btn-secundario" title="Preencher nome/telefone/comprovante por conta do comprador" onclick="abrirFormularioComprovanteAdminDesteBotao(' + Number(res.numero) + ')">✏️</button>' : '') +
      '<button class="btn btn-erro" onclick="cancelarReserva(' + Number(res.numero) + ', false, this)">Cancelar</button>' +
      '</div>' +
      '</div>'
    );
  }).join('');

  if (temAlgumSemComprovante) {
    var checkboxes = Array.prototype.slice.call(document.querySelectorAll('.chk-pendente-lote'));
    var btnLote = document.getElementById('btnPreencherSelecionados');
    function atualizarBotaoLote() {
      var marcados = checkboxes.filter(function (c) { return c.checked; });
      btnLote.disabled = marcados.length === 0;
      btnLote.textContent = '✏️ Preencher selecionados (' + marcados.length + ')';
    }
    checkboxes.forEach(function (c) { c.addEventListener('change', atualizarBotaoLote); });
    btnLote.addEventListener('click', function () {
      var numeros = checkboxes.filter(function (c) { return c.checked; }).map(function (c) { return Number(c.value); });
      if (numeros.length) abrirFormularioComprovanteAdmin(numeros);
    });
  }
}

async function carregarVendidos() {
  var r = await chamarGas({ acao: 'rifaAdminListarVendidos' });
  var container = document.getElementById('listaVendidos');
  if (!r.ok) { container.innerHTML = '<p class="vazio">Erro ao carregar.</p>'; return; }

  document.getElementById('statVendidos').textContent = r.vendidos.length;
  document.getElementById('contagemVendidos').textContent = '(' + r.vendidos.length + ')';
  document.getElementById('statArrecadado').textContent =
    'R$ ' + (r.vendidos.length * estado.valorNumero).toFixed(2).replace('.', ',');

  if (!r.vendidos.length) {
    container.innerHTML = '<p class="vazio">Nenhum número vendido ainda.</p>';
    return;
  }

  container.innerHTML = r.vendidos.map(function (v) {
    return (
      '<div class="linha-reserva">' +
      '<div>' +
      '<b>Nº ' + v.numero + '</b> — ' + escaparHtml(v.nome) + ' · ' + rotuloTelefone(v.telefone, v.ehWhatsapp) +
      (linkComprovanteSeguro(v.comprovanteUrl) ? ' <a class="link-comprovante" href="' + escaparAtributo(linkComprovanteSeguro(v.comprovanteUrl)) + '" target="_blank" rel="noopener">Ver comprovante</a>' : '') +
      (v.tsConfirmacao ? '<br><small style="color:#8a93a8;">Confirmado em ' + formatarData(v.tsConfirmacao) + '</small>' : '') +
      '</div>' +
      '<div class="acoes">' +
      '<button class="btn btn-secundario" onclick="reverterConfirmacao(' + Number(v.numero) + ', this)">Reverter</button>' +
      '<button class="btn btn-erro" onclick="cancelarReserva(' + Number(v.numero) + ', true, this)">Recusar</button>' +
      '</div>' +
      '</div>'
    );
  }).join('');
}

async function reverterConfirmacao(numero, btn) {
  if (!await confirmarApp('Reverter a confirmação do número ' + numero + '? Ele volta pra "aguardando confirmação" (o comprovante continua lá, não se perde nada) e deixa de contar como vendido.')) return;
  var pin = await pedirPin('Digite seu PIN atual pra confirmar:');
  if (!pin) return;
  await comSpinner(btn, 'Revertendo…', async function () {
    var r = await chamarGas({ acao: 'rifaAdminReverterConfirmacao', numero: numero, pin: pin });
    if (!r.ok) { await alertarApp(r.erro || 'Erro ao reverter.'); return; }
    carregarTudo();
  }, true);
}

// Preenche nome/telefone/comprovante por conta do comprador — pra quando a
// pessoa manda o comprovante direto pro admin (WhatsApp, etc.) em vez de
// terminar sozinha no site (dificuldade com o aparelho, por exemplo).
// Chama rifaAdminPreencherComprovante, que NÃO exige o código de posse do
// número (o adminToken já autentica). Depois disso o número vai pra
// "Aguardando confirmação" igual qualquer outro — ainda precisa do botão
// "Confirmar" de sempre. A pessoa não é avisada nesse fluxo (não tem como
// notificar o aparelho dela a partir daqui) — é uma limitação aceita, não
// um bug: o admin está completando manualmente o que ela já pagou.
// Chamado pelo ✏️ de uma linha específica — se o admin já tinha marcado
// outras checkboxes de lote antes de clicar no lápis de uma delas, respeita
// a seleção (junta o número clicado com os já marcados) em vez de abrir só
// com o número daquela linha e perder a marcação visual dos outros.
function abrirFormularioComprovanteAdminDesteBotao(numero) {
  var marcados = Array.prototype.slice.call(document.querySelectorAll('.chk-pendente-lote:checked'))
    .map(function (c) { return Number(c.value); });
  var numeros = marcados.indexOf(numero) === -1 ? marcados.concat([numero]) : marcados;
  return abrirFormularioComprovanteAdmin(numeros);
}

function abrirFormularioComprovanteAdmin(numeros) {
  var listaNumeros = numeros.join(', ');
  var tituloNumeros = numeros.length === 1 ? 'nº ' + numeros[0] : 'nºs ' + listaNumeros;
  return new Promise(function (resolve) {
    var overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed; inset:0; background:rgba(5,8,16,0.88); z-index:9999; display:flex; align-items:center; justify-content:center; padding:20px; overflow-y:auto;';
    overlay.innerHTML =
      '<div style="background:var(--card); border:1px solid var(--borda); border-radius:14px; padding:24px; max-width:420px; width:100%; margin:auto;">' +
      '<h3 style="margin-top:0; color:var(--marca);">✏️ Preencher ' + escaparHtml(tituloNumeros) + '</h3>' +
      (numeros.length > 1
        ? '<p style="margin:0 0 10px; color:var(--marca); font-size:0.85rem;">Mesmo nome, telefone e comprovante serão gravados nos ' + numeros.length + ' números selecionados — use quando é a mesma compra.</p>'
        : '') +
      '<p style="margin:0 0 14px; color:#8a93a8; font-size:0.85rem;">Use quando a pessoa já mandou o comprovante direto pra você (WhatsApp, etc.) mas não conseguiu terminar sozinha no site. Ela NÃO será avisada por aqui — é só pra você registrar o que ela já pagou.</p>' +
      '<label style="display:block; margin-bottom:4px; color:var(--texto); font-size:0.85rem;">Nome do comprador</label>' +
      '<input type="text" id="formCompNome" placeholder="Nome completo" style="width:100%; padding:10px 12px; border-radius:8px; border:1px solid var(--borda); background:var(--card-2); color:var(--texto); font-family:inherit; font-size:inherit; box-sizing:border-box; margin-bottom:12px;">' +
      '<label style="display:block; margin-bottom:4px; color:var(--texto); font-size:0.85rem;">Telefone (com DDD)</label>' +
      '<input type="tel" id="formCompTelefone" placeholder="(00) 00000-0000" style="width:100%; padding:10px 12px; border-radius:8px; border:1px solid var(--borda); background:var(--card-2); color:var(--texto); font-family:inherit; font-size:inherit; box-sizing:border-box; margin-bottom:10px;">' +
      '<label style="display:flex; align-items:center; gap:8px; margin-bottom:6px; color:var(--texto); font-size:0.85rem; cursor:pointer;">' +
      '<input type="checkbox" id="formCompWhatsapp" checked style="width:auto; margin:0;"> Esse número é WhatsApp</label>' +
      '<label style="display:flex; align-items:center; gap:8px; margin-bottom:14px; color:var(--texto); font-size:0.85rem; cursor:pointer;">' +
      '<input type="checkbox" id="formCompNomePublico" style="width:auto; margin:0;"> Nome visível pra outras pessoas</label>' +
      '<label style="display:block; margin-bottom:4px; color:var(--texto); font-size:0.85rem;">Comprovante (imagem ou PDF)</label>' +
      '<input type="file" id="formCompArquivo" accept="image/*,application/pdf" style="width:100%; margin-bottom:6px;">' +
      '<div id="formCompErro" style="color:#fca5a5; font-size:0.82rem; margin-bottom:6px; display:none;"></div>' +
      '<div style="display:flex; gap:8px; margin-top:16px; justify-content:flex-end;">' +
      '<button class="btn btn-secundario" id="formCompCancelar">Cancelar</button>' +
      '<button class="btn btn-primario" id="formCompSalvar">Salvar</button>' +
      '</div>' +
      '</div>';
    document.body.appendChild(overlay);

    var arquivoBase64 = null, arquivoMime = '', arquivoNome = '';
    document.getElementById('formCompTelefone').addEventListener('input', function (ev) {
      ev.target.value = formatarTelefone(ev.target.value);
    });
    document.getElementById('formCompArquivo').addEventListener('change', function (ev) {
      var erroEl = document.getElementById('formCompErro');
      erroEl.style.display = 'none';
      var arquivo = ev.target.files[0];
      if (!arquivo) { arquivoBase64 = null; return; }
      if (arquivo.type.indexOf('image/') !== 0 && arquivo.type !== 'application/pdf') {
        ev.target.value = '';
        arquivoBase64 = null;
        erroEl.textContent = 'Esse arquivo não é imagem nem PDF.';
        erroEl.style.display = 'block';
        return;
      }
      // desabilita "Salvar" enquanto o arquivo ainda está sendo lido — sem
      // isso, um clique rápido logo após escolher o arquivo (ou um arquivo
      // grande) podia cair no "Anexe o comprovante antes de salvar" mesmo
      // já tendo escolhido um, só porque a leitura ainda não tinha terminado
      var btnSalvar = document.getElementById('formCompSalvar');
      var textoSalvarOriginal = btnSalvar.textContent;
      btnSalvar.disabled = true;
      btnSalvar.textContent = 'Carregando arquivo…';
      var leitor = new FileReader();
      leitor.onload = function () {
        arquivoBase64 = leitor.result.split(',')[1];
        arquivoMime = arquivo.type || 'image/jpeg';
        arquivoNome = arquivo.name;
        btnSalvar.disabled = false;
        btnSalvar.textContent = textoSalvarOriginal;
      };
      leitor.readAsDataURL(arquivo);
    });

    function finalizar(v) { overlay.remove(); resolve(v); }
    document.getElementById('formCompCancelar').addEventListener('click', function () { finalizar(false); });
    document.getElementById('formCompSalvar').addEventListener('click', async function () {
      var erroEl = document.getElementById('formCompErro');
      var nome = document.getElementById('formCompNome').value.trim();
      var telefone = document.getElementById('formCompTelefone').value.replace(/\D/g, '');
      if (!nome || !telefone) {
        erroEl.textContent = 'Preencha nome e telefone.';
        erroEl.style.display = 'block';
        return;
      }
      if (!arquivoBase64) {
        erroEl.textContent = 'Anexe o comprovante antes de salvar.';
        erroEl.style.display = 'block';
        return;
      }
      var btn = this;
      var original = btn.textContent;
      btn.disabled = true;
      btn.textContent = 'Salvando…';
      try {
        var r = await chamarGas({
          acao: 'rifaAdminPreencherComprovante',
          numeros: numeros,
          nome: nome,
          telefone: telefone,
          ehWhatsapp: document.getElementById('formCompWhatsapp').checked,
          nomePublico: document.getElementById('formCompNomePublico').checked,
          arquivoBase64: arquivoBase64,
          mimeType: arquivoMime,
          nomeArquivo: arquivoNome
        });
        if (!r.ok) {
          erroEl.textContent = r.erro || 'Erro ao salvar.';
          erroEl.style.display = 'block';
          btn.disabled = false;
          btn.textContent = original;
          return;
        }
        finalizar(true);
        carregarTudo();
      } catch (e) {
        erroEl.textContent = 'Erro de conexão. Tente de novo.';
        erroEl.style.display = 'block';
        btn.disabled = false;
        btn.textContent = original;
      }
    });
  });
}

async function confirmarPagamento(numero, btn) {
  if (!await confirmarApp('Confirmar pagamento do número ' + numero + '? Isso marca como vendido definitivamente.')) return;
  await comSpinner(btn, 'Confirmando…', async function () {
    var r = await chamarGas({ acao: 'rifaAdminConfirmarPagamento', numero: numero });
    if (!r.ok) { await alertarApp(r.erro || 'Erro ao confirmar.'); return; }
    carregarTudo();
  }, true);
}

// ehVendido=true quando chamado a partir da lista de vendidos ("Recusar") —
// aí o número JÁ foi pago e confirmado, então cancelar desfaz uma venda de
// verdade. Vindo da lista de pendentes é mais leve (o número nunca chegou a
// ser vendido), mas também pede o PIN — pode já ter nome/telefone/comprovante
// reais de alguém, então não pode sair de um clique errado.
async function cancelarReserva(numero, ehVendido, btn) {
  if (ehVendido) {
    if (!await confirmarApp('Cancelar a VENDA CONFIRMADA do número ' + numero + '? Isso desfaz um pagamento já confirmado e libera o número pra qualquer pessoa. Essa ação pede o PIN.')) return;
  } else {
    if (!await confirmarApp('Cancelar a reserva do número ' + numero + '? Ele volta a ficar disponível pra qualquer pessoa. Essa ação pede o PIN.')) return;
  }
  var pin = await pedirPin('Digite seu PIN atual pra confirmar o cancelamento:');
  if (!pin) return;
  await comSpinner(btn, 'Cancelando…', async function () {
    var r = await chamarGas({ acao: 'rifaAdminCancelarReserva', numero: numero, pin: pin });
    if (!r.ok) { await alertarApp(r.erro || 'Erro ao cancelar.'); return; }
    carregarTudo();
  }, true);
}

document.getElementById('btnAdicionarBloco').addEventListener('click', async function () {
  var avisoEl = document.getElementById('avisoBloco');
  avisoEl.textContent = '';
  var campo = document.getElementById('campoQuantidadeBloco');
  var quantidade = parseInt(campo.value, 10);
  if (!quantidade || quantidade < 1 || quantidade > 1000) {
    avisoEl.style.color = '#fca5a5';
    avisoEl.textContent = 'Digite uma quantidade válida (entre 1 e 1000).';
    return;
  }
  if (!await confirmarApp('Adicionar mais ' + quantidade + ' números à rifa? Essa ação não pode ser desfeita sozinha. Essa ação pede o PIN.')) return;
  var pin = await pedirPin('Digite seu PIN atual pra adicionar o bloco:');
  if (!pin) return;

  var btn = document.getElementById('btnAdicionarBloco');
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Adicionando…';
  mostrarEsperaTela('Adicionando números…');
  try {
    var r = await chamarGas({ acao: 'rifaAdminAdicionarBloco', quantidade: quantidade, pin: pin });
    if (!r.ok) {
      avisoEl.style.color = '#fca5a5';
      avisoEl.textContent = r.erro || 'Erro ao adicionar o bloco.';
    } else {
      avisoEl.style.color = '#22c55e';
      avisoEl.textContent = 'Pronto! Números ' + r.numeroInicial + ' a ' + r.numeroFinal + ' adicionados. Total agora: ' + r.novoTotal + '.';
      campo.value = '';
      document.getElementById('statTotalNumeros').textContent = r.novoTotal;
    }
  } catch (e) {
    avisoEl.style.color = '#fca5a5';
    avisoEl.textContent = 'Erro de conexão. Tente de novo.';
  } finally {
    btn.disabled = false;
    btn.textContent = 'Adicionar bloco';
    esconderEsperaTela();
  }
});

// Reverso do "Adicionar bloco" — tira os últimos números (maior numeração).
// O backend (rifaAdminRemoverBloco) recusa se algum deles já tiver reserva,
// comprovante ou venda, então não precisa confirmar isso aqui de novo — só
// mostra o erro que vier.
document.getElementById('btnRemoverBloco').addEventListener('click', async function () {
  var avisoEl = document.getElementById('avisoBloco');
  avisoEl.textContent = '';
  var campo = document.getElementById('campoQuantidadeBloco');
  var quantidade = parseInt(campo.value, 10);
  if (!quantidade || quantidade < 1 || quantidade > 1000) {
    avisoEl.style.color = '#fca5a5';
    avisoEl.textContent = 'Digite uma quantidade válida (entre 1 e 1000).';
    return;
  }
  if (!await confirmarApp('Remover os últimos ' + quantidade + ' números da rifa? Só funciona se nenhum deles já tiver reserva/venda. Essa ação pede o PIN.')) return;
  var pin = await pedirPin('Digite seu PIN atual pra remover o bloco:');
  if (!pin) return;

  var btn = this;
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Removendo…';
  mostrarEsperaTela('Removendo números…');
  try {
    var r = await chamarGas({ acao: 'rifaAdminRemoverBloco', quantidade: quantidade, pin: pin });
    if (!r.ok) {
      avisoEl.style.color = '#fca5a5';
      avisoEl.textContent = r.erro || 'Erro ao remover o bloco.';
    } else {
      avisoEl.style.color = '#22c55e';
      avisoEl.textContent = 'Pronto! ' + r.quantidadeRemovida + ' número(s) removido(s). Total agora: ' + r.novoTotal + '.';
      campo.value = '';
      document.getElementById('statTotalNumeros').textContent = r.novoTotal;
    }
  } catch (e) {
    avisoEl.style.color = '#fca5a5';
    avisoEl.textContent = 'Erro de conexão. Tente de novo.';
  } finally {
    btn.disabled = false;
    btn.textContent = 'Remover bloco';
    esconderEsperaTela();
  }
});

// ───────────────────────────
// SORTEIO GRAVADO NO NAVEGADOR
// ───────────────────────────
// Sorteia entre os números já confirmados/pagos usando o gerador aleatório
// criptográfico do navegador (crypto.getRandomValues), grava a tela durante
// a animação via MediaRecorder, e deixa pronto pra baixar ou enviar direto
// pro Drive + aplicar como vencedor oficial. Tudo roda no próprio admin, sem
// precisar de app de terceiro nem subir o vídeo manualmente. A gravação em
// si (MediaRecorder, getDisplayMedia) roda na janela separada sorteio.html —
// aqui só guardamos os elegíveis enviados pra ela e o resultado que ela
// manda de volta por postMessage.

var estadoSorteio = {
  elegiveis: [],       // [{numero, nome}] — só números 'vendido'
  blobVideo: null,
  numeroSorteado: null,
  nomeSorteado: null
};

// feature detection — navegador sem suporte (ex.: celular, navegador antigo)
// não trava a página, só desativa o recurso com uma mensagem clara
var suportaGravacaoSorteio = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia && typeof MediaRecorder !== 'undefined');
if (!suportaGravacaoSorteio) {
  document.getElementById('infoElegiveis').textContent = 'Esse navegador não permite gravar a própria tela. Use um computador com Chrome ou Edge.';
  document.getElementById('btnCarregarElegiveis').disabled = true;
  // sem isso, clicar em "Abrir janela de sorteio" (que não checa suporte,
  // só o array de elegíveis) sobrescrevia essa mensagem clara pela genérica
  // "clique em carregar números elegíveis antes" — relatado em 2026-12-24
  // por um admin testando pelo celular, que ficou sem entender o motivo real.
  document.getElementById('btnGravarSortear').disabled = true;
}

document.getElementById('btnCarregarElegiveis').addEventListener('click', async function () {
  var info = document.getElementById('infoElegiveis');
  await comSpinner(this, 'Carregando…', async function () {
    var r = await chamarGas({ acao: 'rifaAdminListarVendidos' });
    if (!r.ok) { info.textContent = 'Erro ao carregar os números confirmados/pagos.'; return; }
    estadoSorteio.elegiveis = r.vendidos.map(function (v) { return { numero: v.numero, nome: v.nome }; });
    // sortear com 0 ou 1 número não faz sentido nenhum — com 1 só, já se
    // sabe o resultado de antemão, não é um sorteio de verdade (pedido em
    // 2026-12-24: exige pelo menos 2 números confirmados/pagos)
    if (estadoSorteio.elegiveis.length < 2) {
      info.textContent = estadoSorteio.elegiveis.length === 0
        ? 'Nenhum número confirmado/pago ainda — ainda não dá pra sortear.'
        : 'Só tem 1 número confirmado/pago — precisa de pelo menos 2 pra fazer sentido sortear.';
      document.getElementById('btnGravarSortear').disabled = true;
    } else {
      info.textContent = estadoSorteio.elegiveis.length + ' número(s) confirmado(s)/pago(s) elegível(eis) pro sorteio.';
      document.getElementById('btnGravarSortear').disabled = false;
    }
  });
});

// Abre a janela dedicada do sorteio (sorteio.html) — é ELA que faz a
// gravação de tela de verdade, sorteia e grava via MediaRecorder; esta aba
// admin só prepara os dados (elegiveis + cabeçalho com nome da campanha) via
// sessionStorage antes de abrir, e recebe o resultado de volta via
// postMessage quando a outra janela termina. Grava "numa janela separada"
// em vez de inline nesta página pra gravação não incluir as listas de
// números vendidos/pendentes no fundo (pedido em 2026-12-24).
document.getElementById('btnGravarSortear').addEventListener('click', function () {
  // Antes o botão ficava simplesmente desabilitado até "Carregar números
  // elegíveis" ser clicado — sem nenhuma pista visível de por quê, o clique
  // não fazia nada e parecia que o sistema tinha travado (relatado em
  // 2026-12-24). Agora o botão fica sempre clicável e avisa o que falta.
  if (!estadoSorteio.elegiveis.length) {
    document.getElementById('infoElegiveis').textContent =
      '⚠️ Clique em "Carregar números elegíveis" antes de abrir a janela de sorteio.';
    return;
  }
  // mesma trava de "pelo menos 2" do carregamento acima — reforçada aqui
  // também, caso o botão tenha ficado habilitado de um carregamento anterior
  // (ex.: cancelou uma reserva depois de carregar, sobrando só 1 elegível)
  if (estadoSorteio.elegiveis.length < 2) {
    document.getElementById('infoElegiveis').textContent =
      '⚠️ Só tem 1 número confirmado/pago — precisa de pelo menos 2 pra fazer sentido sortear.';
    return;
  }
  var tituloRifa = (document.getElementById('cfgTituloRifa').value || 'Rifa Solidária').trim();
  sessionStorage.setItem('rifaSorteioElegiveis', JSON.stringify(estadoSorteio.elegiveis));
  sessionStorage.setItem('rifaSorteioCabecalho', JSON.stringify({
    titulo: tituloRifa,
    fotoBeneficiario: document.getElementById('cfgSogroFotoUrl').value.trim(),
    nomeBeneficiario: document.getElementById('cfgSogroNome').value.trim(),
    fotoProduto: document.getElementById('cfgProdutoFotoUrl').value.trim()
  }));
  window.open('sorteio.html', 'sorteioRifa', 'width=900,height=820');
});

// Recebe o resultado da janela de sorteio quando ela termina (número, nome,
// vídeo) — valida a origem pra nunca aceitar isso de outro site. A partir
// daqui o fluxo é igual ao de antes: preenche a prévia do vídeo e a
// descrição automática, prontos pra "Enviar pro Drive e aplicar como vencedor".
window.addEventListener('message', function (ev) {
  if (ev.origin !== location.origin) return;
  if (!ev.data || ev.data.tipo !== 'rifaSorteioConcluido') return;
  estadoSorteio.numeroSorteado = ev.data.numeroSorteado;
  estadoSorteio.nomeSorteado = ev.data.nomeSorteado || '';
  estadoSorteio.blobVideo = ev.data.blobVideo;

  var horaSorteio = ev.data.horaSorteio ? new Date(ev.data.horaSorteio) : new Date();
  var descricaoAuto = 'Sorteio realizado em ' + horaSorteio.toLocaleString('pt-BR') +
    ', entre ' + (ev.data.totalElegiveis || estadoSorteio.elegiveis.length) + ' número(s) confirmado(s)/pago(s), usando o ' +
    'gerador aleatório criptográfico do navegador. Número sorteado: ' + estadoSorteio.numeroSorteado +
    (estadoSorteio.nomeSorteado ? ' — ' + estadoSorteio.nomeSorteado : '') + '.';
  document.getElementById('descricaoAutomaticaSorteio').value = descricaoAuto;
  document.getElementById('videoPreviaSorteio').src = URL.createObjectURL(estadoSorteio.blobVideo);
  document.getElementById('previaVideoSorteio').style.display = 'block';

  // Pré-preenche o card "marcar o número vencedor" também, pra quem usa esse
  // caminho manual (ou só quer conferir visualmente antes de clicar em
  // "Enviar pro Drive e aplicar como vencedor") não precisar redigitar o que
  // o próprio sorteio já sorteou (pedido em 2026-12-24).
  document.getElementById('campoVencedorNumero').value = estadoSorteio.numeroSorteado;
  document.getElementById('campoVencedorNome').value = estadoSorteio.nomeSorteado || '';
});

document.getElementById('btnBaixarVideoSorteio').addEventListener('click', function () {
  if (!estadoSorteio.blobVideo) return;
  var a = document.createElement('a');
  a.href = URL.createObjectURL(estadoSorteio.blobVideo);
  // Pedido em 2026-12-24: nome simples, sem o número sorteado — um download
  // antigo na pasta Downloads do admin, com o número de outro sorteio
  // embutido no nome, gerou confusão sobre qual arquivo era de qual sorteio.
  a.download = 'gravacao_sorteio_rifa_solidaria.webm';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
});

// descarta a gravação (teste ou ruim) sem baixar nem subir pro Drive — libera
// o painel pra gravar de novo do zero. Não mexe em nada que já foi
// efetivamente enviado/aplicado; só apaga o que ainda está só no navegador.
document.getElementById('btnApagarVideoSorteio').addEventListener('click', async function () {
  if (!await confirmarApp('Apagar esta gravação? Ela não foi enviada e será descartada.')) return;
  estadoSorteio.blobVideo = null;
  estadoSorteio.numeroSorteado = null;
  estadoSorteio.nomeSorteado = null;
  var video = document.getElementById('videoPreviaSorteio');
  video.pause();
  video.removeAttribute('src');
  video.load();
  document.getElementById('descricaoAutomaticaSorteio').value = '';
  document.getElementById('previaVideoSorteio').style.display = 'none';
  document.getElementById('avisoSorteioAnimado').textContent = '';
});

function blobParaBase64(blob) {
  return new Promise(function (resolve, reject) {
    var reader = new FileReader();
    reader.onloadend = function () { resolve(reader.result.split(',')[1]); };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

document.getElementById('btnEnviarVideoSorteio').addEventListener('click', async function () {
  var avisoEl = document.getElementById('avisoSorteioAnimado');
  avisoEl.textContent = '';
  if (!estadoSorteio.blobVideo || !estadoSorteio.numeroSorteado) return;

  var LIMITE_VIDEO_BYTES = 25 * 1024 * 1024;
  if (estadoSorteio.blobVideo.size > LIMITE_VIDEO_BYTES) {
    avisoEl.style.color = '#fca5a5';
    avisoEl.textContent = 'Vídeo muito grande (~' + Math.round(estadoSorteio.blobVideo.size / 1024 / 1024) + ' MB). Grave um trecho mais curto e tente de novo.';
    return;
  }
  if (!await confirmarApp('Marcar o número ' + estadoSorteio.numeroSorteado + ' como vencedor oficial e subir este vídeo? Isso já atualiza a página pública.')) return;

  var btn = this;
  var textoOriginalBtn = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Enviando…';
  avisoEl.style.color = '#c7cedd';
  avisoEl.textContent = 'Enviando vídeo pro Drive, isso pode levar alguns segundos…';
  mostrarEsperaTela('Enviando vídeo pro Drive, isso pode levar alguns segundos…');
  try {
    var base64 = await blobParaBase64(estadoSorteio.blobVideo);
    var rUpload = await chamarGas({
      acao: 'rifaAdminSubirVideoSorteio',
      base64: base64,
      mimeType: 'video/webm',
      nomeArquivo: 'sorteio_numero_' + estadoSorteio.numeroSorteado + '.webm'
    });
    if (!rUpload.ok) {
      avisoEl.style.color = '#fca5a5';
      avisoEl.textContent = rUpload.erro || 'Erro ao enviar o vídeo.';
      return;
    }

    var descricao = document.getElementById('descricaoAutomaticaSorteio').value.trim();

    var rVencedor = await chamarGas({ acao: 'rifaAdminDefinirVencedor', numero: estadoSorteio.numeroSorteado, nomeExibicao: estadoSorteio.nomeSorteado || '' });
    if (!rVencedor.ok) {
      avisoEl.style.color = '#fca5a5';
      avisoEl.textContent = 'Vídeo enviado, mas houve erro ao marcar o vencedor: ' + (rVencedor.erro || '');
      return;
    }

    var rVideo = await chamarGas({ acao: 'rifaAdminDefinirVideoSorteio', url: rUpload.url, descricao: descricao });
    if (!rVideo.ok) {
      avisoEl.style.color = '#fca5a5';
      avisoEl.textContent = 'Vencedor marcado, mas houve erro ao salvar o link do vídeo: ' + (rVideo.erro || '');
      return;
    }

    // log de auditoria — não bloqueia o fluxo se falhar, é só histórico extra
    chamarGas({
      acao: 'rifaAdminRegistrarSorteio',
      numero: estadoSorteio.numeroSorteado,
      nome: estadoSorteio.nomeSorteado || '',
      metodo: 'interno - navegador (crypto.getRandomValues)',
      observacao: descricao
    }).catch(function () {});

    avisoEl.style.color = '#22c55e';
    avisoEl.textContent = 'Pronto! Vencedor marcado, vídeo disponível, botão liberado na página pública.';
    document.getElementById('campoVencedorNumero').value = estadoSorteio.numeroSorteado;
    document.getElementById('campoVencedorNome').value = estadoSorteio.nomeSorteado || '';
    document.getElementById('campoVideoSorteioUrl').value = rUpload.url;
    document.getElementById('campoVideoSorteioDescricao').value = descricao;
  } catch (e) {
    avisoEl.style.color = '#fca5a5';
    avisoEl.textContent = 'Erro de conexão ao enviar. Tente de novo.';
  } finally {
    btn.disabled = false;
    btn.innerHTML = textoOriginalBtn;
    esconderEsperaTela();
  }
});

// Pedido em 2026-12-24: se o link do vídeo (e o resto) já salva sozinho
// enquanto o admin digita, marcar o vencedor tem que seguir o mesmo padrão —
// sem isso, o número/nome ficavam preenchidos (preview do sorteio ou digitação
// manual) mas o "Marcar vencedor" continuava pendente de um clique + confirm()
// separado, fácil de esquecer depois de já ter salvo o link do vídeo.
var ultimoVencedorAutoSalvo = null; // evita re-salvar o mesmo número/nome a cada tecla
async function salvarVencedor(automatico, btn) {
  var avisoEl = document.getElementById('avisoVencedor');
  var numero = parseInt(document.getElementById('campoVencedorNumero').value, 10);
  var nomeExibicao = document.getElementById('campoVencedorNome').value.trim();
  if (!numero) {
    if (!automatico) { avisoEl.style.color = '#fca5a5'; avisoEl.textContent = 'Digite o número sorteado.'; }
    return;
  }
  if (automatico) {
    var chave = numero + '|' + nomeExibicao;
    if (chave === ultimoVencedorAutoSalvo) return;
    ultimoVencedorAutoSalvo = chave;
  } else if (!await confirmarApp('Marcar o número ' + numero + ' como vencedor? Ele aparece destacado pra todo mundo na página pública.')) {
    return;
  }

  avisoEl.textContent = '';
  var original = btn ? btn.innerHTML : null;
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Marcando…'; mostrarEsperaTela('Marcando vencedor…'); }
  try {
    var r = await chamarGas({ acao: 'rifaAdminDefinirVencedor', numero: numero, nomeExibicao: nomeExibicao });
    if (!r.ok) {
      avisoEl.style.color = '#fca5a5';
      avisoEl.textContent = r.erro || 'Erro ao marcar o vencedor.';
      if (automatico) ultimoVencedorAutoSalvo = null; // falhou — deixa tentar de novo no próximo input
    } else {
      avisoEl.style.color = '#22c55e';
      avisoEl.textContent = automatico
        ? 'Salvo automaticamente ✓'
        : 'Vencedor marcado! Já aparece na página pública em poucos segundos.';
    }
  } catch (e) {
    avisoEl.style.color = '#fca5a5';
    avisoEl.textContent = 'Erro de conexão. Tente de novo.';
    if (automatico) ultimoVencedorAutoSalvo = null;
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = original; esconderEsperaTela(); }
  }
}

document.getElementById('btnDefinirVencedor').addEventListener('click', function () { salvarVencedor(false, this); });
var salvarVencedorAutomatico = debounce(function () { salvarVencedor(true); }, 1200);
document.getElementById('campoVencedorNumero').addEventListener('input', salvarVencedorAutomatico);
document.getElementById('campoVencedorNome').addEventListener('input', salvarVencedorAutomatico);

document.getElementById('btnLimparVencedor').addEventListener('click', async function () {
  if (!await confirmarApp('Remover o destaque de vencedor da página pública?')) return;
  var btn = this;
  var avisoEl = document.getElementById('avisoVencedor');
  await comSpinner(btn, 'Removendo…', async function () {
    var r = await chamarGas({ acao: 'rifaAdminDefinirVencedor', numero: 0 });
    if (!r.ok) { avisoEl.style.color = '#fca5a5'; avisoEl.textContent = r.erro || 'Erro ao remover.'; }
    else {
      avisoEl.style.color = '#22c55e';
      avisoEl.textContent = 'Destaque removido.';
      document.getElementById('campoVencedorNumero').value = '';
      document.getElementById('campoVencedorNome').value = '';
      // rifaAdminDefinirVencedor(0) também apaga o link/descrição do vídeo e a
      // mensagem extra no backend — reflete isso aqui pra não ficar nada
      // "fantasma" visualmente
      document.getElementById('campoVideoSorteioUrl').value = '';
      document.getElementById('campoVideoSorteioDescricao').value = '';
      document.getElementById('campoMensagemVencedor').value = '';
    }
  });
});

async function salvarMensagemVencedor(automatico, btn) {
  var avisoEl = document.getElementById('avisoMensagemVencedor');
  var mensagem = document.getElementById('campoMensagemVencedor').value.trim();
  avisoEl.style.color = '#9aa4b8';
  avisoEl.textContent = 'Salvando…';
  var original = btn ? btn.innerHTML : null;
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Salvando…'; mostrarEsperaTela('Salvando mensagem…'); }
  try {
    var r = await chamarGas({ acao: 'rifaAdminDefinirMensagemVencedor', mensagem: mensagem });
    if (!r.ok) {
      avisoEl.style.color = '#fca5a5';
      avisoEl.textContent = r.erro || 'Erro ao salvar a mensagem.';
    } else {
      avisoEl.style.color = '#22c55e';
      avisoEl.textContent = automatico
        ? 'Salvo automaticamente ✓'
        : (mensagem ? 'Mensagem salva! Já aparece no popup do vencedor e no "Ver prêmio".' : 'Mensagem removida.');
    }
  } catch (e) {
    avisoEl.style.color = '#fca5a5';
    avisoEl.textContent = 'Erro de conexão. Tente de novo.';
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = original; esconderEsperaTela(); }
  }
}

document.getElementById('btnSalvarMensagemVencedor').addEventListener('click', function () { salvarMensagemVencedor(false, this); });
document.getElementById('campoMensagemVencedor').addEventListener('input', debounce(function () { salvarMensagemVencedor(true); }, 1200));

document.getElementById('btnLimparMensagemVencedor').addEventListener('click', async function () {
  if (!await confirmarApp('Remover a mensagem de agradecimento personalizada?')) return;
  var avisoEl = document.getElementById('avisoMensagemVencedor');
  await comSpinner(this, 'Removendo…', async function () {
    var r = await chamarGas({ acao: 'rifaAdminDefinirMensagemVencedor', mensagem: '' });
    if (!r.ok) { avisoEl.style.color = '#fca5a5'; avisoEl.textContent = r.erro || 'Erro ao remover.'; }
    else {
      avisoEl.style.color = '#22c55e';
      avisoEl.textContent = 'Mensagem removida.';
      document.getElementById('campoMensagemVencedor').value = '';
    }
  });
});

// Mensagem avulsa pro topo da página pública — diferente da mensagem do
// vencedor (vencedor_mensagem_extra), essa não depende de sorteio nenhum,
// aparece como popup pra qualquer visitante enquanto estiver publicada.
async function salvarMensagemAviso(btn) {
  var avisoEl = document.getElementById('avisoMensagemAviso');
  var mensagem = document.getElementById('campoMensagemAviso').value.trim();
  if (!mensagem) {
    avisoEl.style.color = '#fca5a5';
    avisoEl.textContent = 'Escreva uma mensagem antes de publicar (pra remover, use o botão "Remover").';
    return;
  }
  var original = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Publicando…';
  mostrarEsperaTela('Publicando mensagem…');
  try {
    var r = await chamarGas({ acao: 'rifaAdminDefinirMensagemAviso', mensagem: mensagem });
    if (!r.ok) {
      avisoEl.style.color = '#fca5a5';
      avisoEl.textContent = r.erro || 'Erro ao publicar a mensagem.';
    } else {
      avisoEl.style.color = '#22c55e';
      avisoEl.textContent = 'Mensagem publicada! Quem acessar o site já vai ver o popup.';
    }
  } catch (e) {
    avisoEl.style.color = '#fca5a5';
    avisoEl.textContent = 'Erro de conexão. Tente de novo.';
  } finally {
    btn.disabled = false;
    btn.innerHTML = original;
    esconderEsperaTela();
  }
}

document.getElementById('btnPublicarMensagemAviso').addEventListener('click', function () { salvarMensagemAviso(this); });

document.getElementById('btnRemoverMensagemAviso').addEventListener('click', async function () {
  if (!await confirmarApp('Remover a mensagem publicada? O popup deixa de aparecer pra quem acessar o site.')) return;
  var avisoEl = document.getElementById('avisoMensagemAviso');
  await comSpinner(this, 'Removendo…', async function () {
    var r = await chamarGas({ acao: 'rifaAdminDefinirMensagemAviso', mensagem: '' });
    if (!r.ok) { avisoEl.style.color = '#fca5a5'; avisoEl.textContent = r.erro || 'Erro ao remover.'; }
    else {
      avisoEl.style.color = '#22c55e';
      avisoEl.textContent = 'Mensagem removida — o popup não aparece mais.';
      document.getElementById('campoMensagemAviso').value = '';
    }
  });
});

async function salvarVideoSorteio(automatico, btn) {
  var avisoEl = document.getElementById('avisoVideoSorteio');
  var url = document.getElementById('campoVideoSorteioUrl').value.trim();
  var descricao = document.getElementById('campoVideoSorteioDescricao').value.trim();
  // no modo automático (digitando), um link ainda incompleto não é erro —
  // só não salva nada até ter um link de verdade colado no campo
  if (!url) {
    if (!automatico) { avisoEl.style.color = '#fca5a5'; avisoEl.textContent = 'Cole o link do vídeo antes de salvar.'; }
    return;
  }
  avisoEl.style.color = '#9aa4b8';
  avisoEl.textContent = 'Salvando…';
  var original = btn ? btn.innerHTML : null;
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Salvando…'; mostrarEsperaTela('Salvando link do vídeo…'); }

  try {
    var r = await chamarGas({ acao: 'rifaAdminDefinirVideoSorteio', url: url, descricao: descricao });
    if (!r.ok) {
      avisoEl.style.color = '#fca5a5';
      avisoEl.textContent = r.erro || 'Erro ao salvar o link do vídeo.';
    } else {
      avisoEl.style.color = '#22c55e';
      avisoEl.textContent = automatico
        ? 'Salvo automaticamente ✓'
        : 'Link salvo! O botão "Assistir ao sorteio" já aparece na página pública.';
      // Pedido em 2026-12-24: se o link do vídeo já está sendo salvo, o número
      // sorteado (se já preenchido no campo) tem que virar vencedor junto —
      // sem isso o admin colava o link, via "salvo automaticamente", e só
      // depois lembrava que faltava clicar em "Marcar vencedor" à parte.
      salvarVencedor(true);
    }
  } catch (e) {
    avisoEl.style.color = '#fca5a5';
    avisoEl.textContent = 'Erro de conexão. Tente de novo.';
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = original; esconderEsperaTela(); }
  }
}

document.getElementById('btnSalvarVideoSorteio').addEventListener('click', function () { salvarVideoSorteio(false, this); });
var salvarVideoSorteioAutomatico = debounce(function () { salvarVideoSorteio(true); }, 1200);
document.getElementById('campoVideoSorteioUrl').addEventListener('input', salvarVideoSorteioAutomatico);
document.getElementById('campoVideoSorteioDescricao').addEventListener('input', salvarVideoSorteioAutomatico);

document.getElementById('btnLimparVideoSorteio').addEventListener('click', async function () {
  if (!await confirmarApp('Remover o vídeo do sorteio? O botão "Assistir ao sorteio" deixa de aparecer na página pública.')) return;
  var avisoEl = document.getElementById('avisoVideoSorteio');
  await comSpinner(this, 'Removendo…', async function () {
    var r = await chamarGas({ acao: 'rifaAdminDefinirVideoSorteio', url: '' });
    if (!r.ok) { avisoEl.style.color = '#fca5a5'; avisoEl.textContent = r.erro || 'Erro ao remover.'; }
    else {
      avisoEl.style.color = '#22c55e';
      avisoEl.textContent = 'Vídeo removido.';
      document.getElementById('campoVideoSorteioUrl').value = '';
      document.getElementById('campoVideoSorteioDescricao').value = '';
    }
  });
});

// pré-preenche o token salvo (se houver), mas NUNCA pula a tela de PIN —
// o PIN é a camada que protege contra o link cair em outra mão.
if (estado.adminToken) {
  document.getElementById('campoToken').value = estado.adminToken;
}
