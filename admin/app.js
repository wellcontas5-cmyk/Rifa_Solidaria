// Rifa Solidária — painel admin
// Backend: I.Merca GAS (ações "rifaAdmin*"), temporário — ver CLAUDE.md

var URL_GAS = 'https://script.google.com/macros/s/AKfycbx0sLqEbERBL50mq5ZfzXBqEUz5V0LS77Jw15xpdlR9njleZKaRRnioKxPT7P1LP53-1Q/exec';

var estado = {
  adminToken: localStorage.getItem('rifa_admin_token') || '',
  valorNumero: 15,
  minutosReserva: 30
};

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
async function comSpinner(btn, textoCarregando, fn) {
  mostrarEsperaTela(textoCarregando);
  if (!btn) {
    try { return await fn(); } finally { esconderEsperaTela(); }
  }
  var original = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> ' + textoCarregando;
  try {
    return await fn();
  } finally {
    btn.disabled = false;
    btn.innerHTML = original;
    esconderEsperaTela();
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
    opcao.innerHTML = '<img src="../assets/' + item.arquivo + '" alt=""><span>' + (item.rotulo || item.arquivo) + '</span>';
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

async function carregarManifestoFotos() {
  try {
    var r = await fetch('../assets/manifest_fotos.json');
    var manifesto = await r.json();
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
    if (!confirm('Tirar a rifa do ar? Quem acessar o link vai ver uma tela de "fora do ar" até você publicar de novo. Nada é apagado — o rascunho e a última versão publicada continuam salvos. Essa ação pede o PIN.')) return;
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
    if (!confirm('Publicar o conteúdo atual? Tudo que está salvo como rascunho agora (título, produto, Pix, história, etc.) vai aparecer pra quem acessar o link. Essa ação pede o PIN.')) return;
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
      avisoEl.textContent = automatico
        ? 'Salvo como rascunho ✓'
        : 'Salvo como rascunho! Clique em "Publicar" pra refletir na página pública.';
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
  var quantidade = parseInt(document.getElementById('reiniciarQuantidade').value, 10) || 100;
  var pin = document.getElementById('reiniciarPin').value.trim();

  if (!pin) { avisoEl.style.color = '#fca5a5'; avisoEl.textContent = 'Digite seu PIN atual pra confirmar.'; return; }
  if (!confirm(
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
  var quantidade = parseInt(document.getElementById('apagarQuantidade').value, 10) || 100;
  var pin = document.getElementById('apagarPin').value.trim();

  if (!pin) { avisoEl.style.color = '#fca5a5'; avisoEl.textContent = 'Digite seu PIN atual pra confirmar.'; return; }
  if (!confirm(
    'ATENÇÃO: isso APAGA DE VEZ todas as pastas de comprovantes e de backup JSON de TODAS ' +
    'as campanhas no Drive (vão pra lixeira), apaga o histórico de campanhas arquivadas e de ' +
    'sorteios na planilha, zera a grade com ' + quantidade + ' números, limpa todo o conteúdo e ' +
    'derruba o PIN pro inicial. Não é só esta campanha — é TUDO que já existiu nesse sistema.\n\n' +
    'Tem certeza que quer apagar tudo e recomeçar do absoluto zero?'
  )) return;
  // segunda confirmação, digitada — uma ação desse tamanho não devia acontecer
  // só com dois cliques em sequência (confirm() é fácil de clicar sem ler)
  var digitado = prompt('Pra confirmar de vez, digite APAGAR (em maiúsculas):');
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
      '<b>Campanha ' + c.numeroCampanha + '</b> — "' + c.nomePasta + '"' +
      '<br><small style="color:#8a93a8;">Arquivada em ' + formatarDataSimples(c.dataArquivamento) + '</small>' +
      '</div>' +
      '<div class="acoes">' +
      '<button class="btn btn-erro" onclick="apagarCampanhaArquivada(\'' + c.nomeAbaArquivo.replace(/'/g, "\\'") + '\', this)">Apagar esta campanha</button>' +
      '</div>' +
      '</div>'
    );
  }).join('');
}

async function apagarCampanhaArquivada(nomeAbaArquivo, btn) {
  if (!confirm('Apagar de vez a planilha e as pastas de comprovantes/backup dessa campanha arquivada? As outras campanhas e a atual não são afetadas. Isso não pode ser desfeito.')) return;
  var pin = await pedirPin('Digite seu PIN atual pra confirmar:');
  if (!pin) return;
  await comSpinner(btn, 'Apagando…', async function () {
    var r = await chamarGas({ acao: 'rifaAdminApagarCampanhaArquivada', nomeAbaArquivo: nomeAbaArquivo, pin: pin });
    if (!r.ok) { alert(r.erro || 'Erro ao apagar essa campanha.'); return; }
    carregarCampanhasArquivadas();
  });
}

async function carregarTotalNumeros() {
  try {
    var r = await chamarGas({ acao: 'rifaGetGrade' });
    if (r.ok) document.getElementById('statTotalNumeros').textContent = r.grade.length;
  } catch (e) { /* não crítico — estatística, não bloqueia o painel */ }
}

function rotuloTelefone(telefone, ehWhatsapp) {
  if (!telefone) return '(sem telefone)';
  return telefone + (ehWhatsapp ? ' 📱 WhatsApp' : ' ☎️ não é WhatsApp');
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

  container.innerHTML = r.reservas.map(function (res) {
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
      '<div>' +
      '<b>Nº ' + res.numero + '</b> — ' + (res.nome || '(sem nome)') + ' · ' + rotuloTelefone(res.telefone, res.ehWhatsapp) +
      '<br><span class="badge ' + res.status + '">' + (temComprovante ? 'Aguardando confirmação' : 'Reservado, sem comprovante') + '</span>' +
      (temComprovante ? ' <a class="link-comprovante" href="' + res.comprovanteUrl + '" target="_blank">Ver comprovante</a>' : '') +
      '<br><small style="color:#8a93a8;">Reservado em ' + formatarData(res.tsReserva) + ateHorario +
      (res.tsComprovante ? ' · comprovante em ' + formatarData(res.tsComprovante) : '') + '</small>' +
      '</div>' +
      '<div class="acoes">' +
      (temComprovante ? '<button class="btn btn-primario" onclick="confirmarPagamento(' + res.numero + ', this)">Confirmar</button>' : '') +
      '<button class="btn btn-erro" onclick="cancelarReserva(' + res.numero + ', false, this)">Cancelar</button>' +
      '</div>' +
      '</div>'
    );
  }).join('');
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
      '<b>Nº ' + v.numero + '</b> — ' + (v.nome || '') + ' · ' + rotuloTelefone(v.telefone, v.ehWhatsapp) +
      (v.comprovanteUrl ? ' <a class="link-comprovante" href="' + v.comprovanteUrl + '" target="_blank">Ver comprovante</a>' : '') +
      (v.tsConfirmacao ? '<br><small style="color:#8a93a8;">Confirmado em ' + formatarData(v.tsConfirmacao) + '</small>' : '') +
      '</div>' +
      '<div class="acoes">' +
      '<button class="btn btn-secundario" onclick="reverterConfirmacao(' + v.numero + ', this)">Reverter</button>' +
      '<button class="btn btn-erro" onclick="cancelarReserva(' + v.numero + ', true, this)">Recusar</button>' +
      '</div>' +
      '</div>'
    );
  }).join('');
}

async function reverterConfirmacao(numero, btn) {
  if (!confirm('Reverter a confirmação do número ' + numero + '? Ele volta pra "aguardando confirmação" (o comprovante continua lá, não se perde nada) e deixa de contar como vendido.')) return;
  var pin = await pedirPin('Digite seu PIN atual pra confirmar:');
  if (!pin) return;
  await comSpinner(btn, 'Revertendo…', async function () {
    var r = await chamarGas({ acao: 'rifaAdminReverterConfirmacao', numero: numero, pin: pin });
    if (!r.ok) { alert(r.erro || 'Erro ao reverter.'); return; }
    carregarTudo();
  });
}

async function confirmarPagamento(numero, btn) {
  if (!confirm('Confirmar pagamento do número ' + numero + '? Isso marca como vendido definitivamente.')) return;
  await comSpinner(btn, 'Confirmando…', async function () {
    var r = await chamarGas({ acao: 'rifaAdminConfirmarPagamento', numero: numero });
    if (!r.ok) { alert(r.erro || 'Erro ao confirmar.'); return; }
    carregarTudo();
  });
}

// ehVendido=true quando chamado a partir da lista de vendidos ("Recusar") —
// aí o número JÁ foi pago e confirmado, então cancelar desfaz uma venda de
// verdade. Vindo da lista de pendentes é mais leve (o número nunca chegou a
// ser vendido), mas também pede o PIN — pode já ter nome/telefone/comprovante
// reais de alguém, então não pode sair de um clique errado.
async function cancelarReserva(numero, ehVendido, btn) {
  if (ehVendido) {
    if (!confirm('Cancelar a VENDA CONFIRMADA do número ' + numero + '? Isso desfaz um pagamento já confirmado e libera o número pra qualquer pessoa. Essa ação pede o PIN.')) return;
  } else {
    if (!confirm('Cancelar a reserva do número ' + numero + '? Ele volta a ficar disponível pra qualquer pessoa. Essa ação pede o PIN.')) return;
  }
  var pin = await pedirPin('Digite seu PIN atual pra confirmar o cancelamento:');
  if (!pin) return;
  await comSpinner(btn, 'Cancelando…', async function () {
    var r = await chamarGas({ acao: 'rifaAdminCancelarReserva', numero: numero, pin: pin });
    if (!r.ok) { alert(r.erro || 'Erro ao cancelar.'); return; }
    carregarTudo();
  });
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
  if (!confirm('Adicionar mais ' + quantidade + ' números à rifa? Essa ação não pode ser desfeita sozinha.')) return;

  var btn = document.getElementById('btnAdicionarBloco');
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Adicionando…';
  mostrarEsperaTela('Adicionando números…');
  try {
    var r = await chamarGas({ acao: 'rifaAdminAdicionarBloco', quantidade: quantidade });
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

// ───────────────────────────
// SORTEIO GRAVADO NO NAVEGADOR
// ───────────────────────────
// Sorteia entre os números já confirmados/pagos usando o gerador aleatório
// criptográfico do navegador (crypto.getRandomValues), grava a tela durante
// a animação via MediaRecorder, e deixa pronto pra baixar ou enviar direto
// pro Drive + aplicar como vencedor oficial. Tudo roda no próprio admin, sem
// precisar de app de terceiro nem subir o vídeo manualmente.

var estadoSorteio = {
  elegiveis: [],       // [{numero, nome}] — só números 'vendido'
  mediaRecorder: null,
  chunks: [],
  streamAtual: null,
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
}

document.getElementById('btnCarregarElegiveis').addEventListener('click', async function () {
  var info = document.getElementById('infoElegiveis');
  await comSpinner(this, 'Carregando…', async function () {
    var r = await chamarGas({ acao: 'rifaAdminListarVendidos' });
    if (!r.ok) { info.textContent = 'Erro ao carregar os números confirmados/pagos.'; return; }
    estadoSorteio.elegiveis = r.vendidos.map(function (v) { return { numero: v.numero, nome: v.nome }; });
    if (estadoSorteio.elegiveis.length === 0) {
      info.textContent = 'Nenhum número confirmado/pago ainda — ainda não dá pra sortear.';
      document.getElementById('btnGravarSortear').disabled = true;
    } else {
      info.textContent = estadoSorteio.elegiveis.length + ' número(s) confirmado(s)/pago(s) elegível(eis) pro sorteio.';
      document.getElementById('btnGravarSortear').disabled = false;
    }
  });
});

// Sorteio sem viés: rejeita valores que não dividem igualmente o espaço de
// 32 bits, em vez de só aplicar "% max" direto (que levemente favoreceria
// os números mais baixos quando a lista não é potência de 2).
function sortearIndiceCripto(max) {
  var array = new Uint32Array(1);
  var limite = Math.floor(0xFFFFFFFF / max) * max;
  var valor;
  do {
    window.crypto.getRandomValues(array);
    valor = array[0];
  } while (valor >= limite);
  return valor % max;
}

function rodarAnimacaoSorteio() {
  return new Promise(function (resolve) {
    var elNumero = document.getElementById('numeroSorteioAnimado');
    var elResultado = document.getElementById('resultadoSorteioAnimado');
    elResultado.style.display = 'none';
    var tiques = 0;
    var totalTiques = 24;
    var intervalo = 60;
    function tique() {
      // mesma proteção do aviso de 5s: se o sorteio foi cancelado no meio da
      // animação (erro/queda de internet), simplesmente para de agendar o
      // próximo tique e nunca resolve — cancelarSorteioPorErro já cuidou da
      // tela e do recorder, não tem nada mais a fazer aqui
      if (estadoSorteio.cancelado) return;
      var idx = sortearIndiceCripto(estadoSorteio.elegiveis.length);
      elNumero.textContent = estadoSorteio.elegiveis[idx].numero;
      tiques++;
      if (tiques < totalTiques) {
        intervalo += 12; // desacelera gradualmente até parar
        setTimeout(tique, intervalo);
      } else {
        // esse último sorteio é o que vale — os anteriores foram só pra animação
        var idxFinal = sortearIndiceCripto(estadoSorteio.elegiveis.length);
        var sorteado = estadoSorteio.elegiveis[idxFinal];
        elNumero.textContent = sorteado.numero;
        estadoSorteio.numeroSorteado = sorteado.numero;
        estadoSorteio.nomeSorteado = sorteado.nome;
        elResultado.style.display = 'block';
        elResultado.textContent = '🏆 Sorteado: Nº ' + sorteado.numero + (sorteado.nome ? ' — ' + sorteado.nome : '');
        setTimeout(resolve, 1200);
      }
    }
    tique();
  });
}

function pararGravacaoSorteio() {
  if (estadoSorteio.mediaRecorder && estadoSorteio.mediaRecorder.state !== 'inactive') {
    estadoSorteio.mediaRecorder.stop();
  }
  document.getElementById('btnPararGravacao').style.display = 'none';
  var btnGravar = document.getElementById('btnGravarSortear');
  btnGravar.style.display = 'inline-block';
  btnGravar.disabled = false;
  // se foi parado manualmente antes do sorteio terminar (ex.: durante o
  // aviso de 5s ou no meio da animação), não deixa nada aberto na tela —
  // o onstop já cuida de não gerar vídeo quando numeroSorteado ainda é null
  document.getElementById('overlayAvisoSorteio').style.display = 'none';
  document.getElementById('painelSorteioAnimado').style.display = 'none';
}

// Mostra o aviso ("só número vendido participa" + "se der erro, cancela")
// já DURANTE a gravação, com uma contagem de 5s visível na tela — a pessoa
// que assistir o vídeo depois vê o aviso sendo lido/contado antes do sorteio
// disparar, não só o resultado pronto. Resolve a Promise quando o aviso some
// sozinho e está na hora de rodar o sorteio de verdade.
function mostrarAvisoAntesDoSorteio() {
  return new Promise(function (resolve) {
    var overlay = document.getElementById('overlayAvisoSorteio');
    var contagemEl = document.getElementById('contagemAvisoSorteio');
    var restante = 5;
    overlay.style.display = 'flex';
    contagemEl.textContent = 'Começando em ' + restante + '…';
    estadoSorteio.intervaloAviso = setInterval(function () {
      // se cancelarSorteioPorErro rodou nesse meio-tempo (ex.: internet caiu
      // durante a contagem), não deixa esse intervalo "ressuscitar" o
      // sorteio chamando resolve() depois do cancelamento já ter acontecido
      if (estadoSorteio.cancelado) { clearInterval(estadoSorteio.intervaloAviso); return; }
      restante--;
      if (restante <= 0) {
        clearInterval(estadoSorteio.intervaloAviso);
        overlay.style.display = 'none';
        resolve();
      } else {
        contagemEl.textContent = 'Começando em ' + restante + '…';
      }
    }, 1000);
  });
}

// Cancela o sorteio em andamento por qualquer motivo (erro de página, queda
// de internet, exceção inesperada) — descarta a gravação (não vira vídeo
// nenhum, não sobra lixo pra enviar), esconde os painéis e deixa tudo pronto
// pra tentar de novo do zero, sem travar o admin.
function cancelarSorteioPorErro(motivo) {
  estadoSorteio.cancelado = true;
  if (estadoSorteio.intervaloAviso) { clearInterval(estadoSorteio.intervaloAviso); estadoSorteio.intervaloAviso = null; }
  if (estadoSorteio.mediaRecorder && estadoSorteio.mediaRecorder.state !== 'inactive') {
    estadoSorteio.mediaRecorder.onstop = null; // não gera vídeo de um sorteio cancelado
    estadoSorteio.mediaRecorder.stop();
  }
  if (estadoSorteio.streamAtual) {
    estadoSorteio.streamAtual.getTracks().forEach(function (t) { t.stop(); });
  }
  estadoSorteio.chunks = [];
  estadoSorteio.numeroSorteado = null;
  estadoSorteio.nomeSorteado = null;
  document.getElementById('overlayAvisoSorteio').style.display = 'none';
  document.getElementById('painelSorteioAnimado').style.display = 'none';
  document.getElementById('btnPararGravacao').style.display = 'none';
  var btnGravarCancelado = document.getElementById('btnGravarSortear');
  btnGravarCancelado.style.display = 'inline-block';
  btnGravarCancelado.disabled = false;
  window.removeEventListener('offline', aoFicarOffline);
  var avisoEl = document.getElementById('avisoSorteioAnimado');
  avisoEl.style.color = '#fca5a5';
  avisoEl.textContent = 'Sorteio cancelado (' + motivo + '). Nenhum vídeo foi salvo — pode clicar em "Gravar e sortear" de novo quando quiser.';
}

function aoFicarOffline() {
  cancelarSorteioPorErro('a conexão com a internet caiu');
}

document.getElementById('btnGravarSortear').addEventListener('click', async function () {
  if (!estadoSorteio.elegiveis.length) return;
  // desabilita JÁ, antes de qualquer await — sem isso o botão fica clicável
  // durante os vários segundos em que o diálogo "compartilhar tela" do
  // navegador pode ficar aberto (o display:none só acontece depois que
  // getDisplayMedia resolve), e um segundo clique nessa janela dispararia
  // uma segunda gravação concorrente, corrompendo o estado global
  // compartilhado (estadoSorteio.chunks, numeroSorteado, os elementos de
  // tela da animação) entre as duas tentativas simultâneas.
  this.disabled = true;
  var avisoEl = document.getElementById('avisoSorteioAnimado');
  avisoEl.textContent = '';
  estadoSorteio.cancelado = false;
  // estadoSorteio.mediaRecorder/streamAtual nunca voltam a null depois de uma
  // primeira tentativa — essa flag local (não o estado global, que fica
  // "sujo" de tentativas anteriores) é o que diz se ESTA tentativa chegou a
  // iniciar a captura, pra decidir certo qual mensagem mostrar no catch
  var iniciouCaptura = false;
  try {
    var stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
    iniciouCaptura = true;
    estadoSorteio.streamAtual = stream;
    estadoSorteio.chunks = [];
    var mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
    var recorder = new MediaRecorder(stream, { mimeType: mimeType });
    estadoSorteio.mediaRecorder = recorder;
    recorder.ondataavailable = function (e) { if (e.data && e.data.size > 0) estadoSorteio.chunks.push(e.data); };
    recorder.onstop = function () {
      stream.getTracks().forEach(function (t) { t.stop(); });
      window.removeEventListener('offline', aoFicarOffline);
      if (!estadoSorteio.numeroSorteado) return; // sorteio cancelado no meio — não monta vídeo nenhum
      var blob = new Blob(estadoSorteio.chunks, { type: 'video/webm' });
      estadoSorteio.blobVideo = blob;
      document.getElementById('videoPreviaSorteio').src = URL.createObjectURL(blob);
      document.getElementById('previaVideoSorteio').style.display = 'block';
      var descricaoAuto = 'Sorteio realizado em ' + new Date().toLocaleString('pt-BR') +
        ', entre ' + estadoSorteio.elegiveis.length + ' número(s) confirmado(s)/pago(s), usando o ' +
        'gerador aleatório criptográfico do navegador. Número sorteado: ' + estadoSorteio.numeroSorteado +
        (estadoSorteio.nomeSorteado ? ' — ' + estadoSorteio.nomeSorteado : '') + '.';
      document.getElementById('descricaoAutomaticaSorteio').value = descricaoAuto;
    };

    // se o usuário clicar "Parar de compartilhar" na própria barra do
    // navegador (em vez do nosso botão), trata como cancelamento completo —
    // não só pararGravacaoSorteio(): se isso acontecer durante os 5s de
    // aviso ou no meio da animação, o setInterval/setTimeout pendente ainda
    // ia disparar sozinho mais tarde e "ressuscitar" um sorteio sem gravação
    // nenhuma rodando por trás (número sorteado aparecendo na tela sem
    // nenhum vídeo real sendo produzido) — cancelarSorteioPorErro já limpa
    // tudo isso (intervalo, flag `cancelado`, onstop anulado)
    stream.getVideoTracks()[0].addEventListener('ended', function () {
      cancelarSorteioPorErro('o compartilhamento de tela foi interrompido');
    });

    // se a internet cair a qualquer momento entre o início da gravação e o
    // fim do sorteio, cancela tudo automaticamente — sem isso o admin pode
    // achar que deu certo e na verdade o resultado não é confiável
    window.addEventListener('offline', aoFicarOffline);

    recorder.start();
    document.getElementById('btnGravarSortear').style.display = 'none';
    document.getElementById('btnPararGravacao').style.display = 'inline-block';

    // aviso + contagem de 5s ANTES do sorteio começar — já gravado, pra quem
    // assistir depois ver a regra sendo explicada antes do número sair
    await mostrarAvisoAntesDoSorteio();
    if (estadoSorteio.cancelado) return; // caiu a internet bem durante os 5s — já tratado

    document.getElementById('painelSorteioAnimado').style.display = 'block';
    await rodarAnimacaoSorteio();
    if (estadoSorteio.cancelado) return; // cancelado no meio da animação — já tratado

    // segura mais 2.5s gravando o resultado na tela antes de encerrar sozinho
    setTimeout(pararGravacaoSorteio, 2500);
  } catch (e) {
    // qualquer erro inesperado no meio do processo (ou o usuário cancelando
    // o pedido de compartilhamento de tela) cancela o sorteio do mesmo jeito
    // — nunca deixa um vídeo pela metade pronto pra enviar por engano
    if (iniciouCaptura) {
      cancelarSorteioPorErro('erro inesperado durante a gravação');
    } else {
      this.disabled = false; // nunca chegou a iniciar nada — nem getDisplayMedia resolveu
      avisoEl.style.color = '#fca5a5';
      avisoEl.textContent = 'Não foi possível gravar (você precisa permitir o compartilhamento de tela quando o navegador pedir).';
    }
  }
});

document.getElementById('btnPararGravacao').addEventListener('click', function () {
  // se o sorteio já saiu (numeroSorteado já definido — ex.: clicou durante os
  // 2.5s de espera depois do resultado), é só um "parar mais cedo" normal e
  // o vídeo é montado igual. Se clicou ANTES do resultado sair (durante o
  // aviso de 5s ou no meio da animação), é um cancelamento de verdade — sem
  // isso, o setInterval/setTimeout pendente da etapa em andamento ia
  // continuar e disparar o sorteio sozinho, sem gravação nenhuma rodando atrás.
  if (estadoSorteio.numeroSorteado) {
    pararGravacaoSorteio();
  } else {
    cancelarSorteioPorErro('parado manualmente antes do sorteio terminar');
  }
});

document.getElementById('btnBaixarVideoSorteio').addEventListener('click', function () {
  if (!estadoSorteio.blobVideo) return;
  var a = document.createElement('a');
  a.href = URL.createObjectURL(estadoSorteio.blobVideo);
  a.download = 'sorteio_numero_' + estadoSorteio.numeroSorteado + '.webm';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
});

// descarta a gravação (teste ou ruim) sem baixar nem subir pro Drive — libera
// o painel pra gravar de novo do zero. Não mexe em nada que já foi
// efetivamente enviado/aplicado; só apaga o que ainda está só no navegador.
document.getElementById('btnApagarVideoSorteio').addEventListener('click', function () {
  if (!confirm('Apagar esta gravação? Ela não foi enviada e será descartada.')) return;
  estadoSorteio.blobVideo = null;
  estadoSorteio.numeroSorteado = null;
  estadoSorteio.nomeSorteado = null;
  estadoSorteio.chunks = [];
  var video = document.getElementById('videoPreviaSorteio');
  video.pause();
  video.removeAttribute('src');
  video.load();
  document.getElementById('descricaoAutomaticaSorteio').value = '';
  document.getElementById('previaVideoSorteio').style.display = 'none';
  document.getElementById('avisoSorteioAnimado').textContent = '';
  document.getElementById('btnGravarSortear').style.display = 'inline-block';
  document.getElementById('btnPararGravacao').style.display = 'none';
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
  if (!confirm('Marcar o número ' + estadoSorteio.numeroSorteado + ' como vencedor oficial e subir este vídeo? Isso já atualiza a página pública.')) return;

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

document.getElementById('btnDefinirVencedor').addEventListener('click', async function () {
  var avisoEl = document.getElementById('avisoVencedor');
  avisoEl.textContent = '';
  var numero = parseInt(document.getElementById('campoVencedorNumero').value, 10);
  var nomeExibicao = document.getElementById('campoVencedorNome').value.trim();
  if (!numero) { avisoEl.style.color = '#fca5a5'; avisoEl.textContent = 'Digite o número sorteado.'; return; }
  if (!confirm('Marcar o número ' + numero + ' como vencedor? Ele aparece destacado pra todo mundo na página pública.')) return;

  var btn = this;
  await comSpinner(btn, 'Marcando…', async function () {
    var r = await chamarGas({ acao: 'rifaAdminDefinirVencedor', numero: numero, nomeExibicao: nomeExibicao });
    if (!r.ok) {
      avisoEl.style.color = '#fca5a5';
      avisoEl.textContent = r.erro || 'Erro ao marcar o vencedor.';
    } else {
      avisoEl.style.color = '#22c55e';
      avisoEl.textContent = 'Vencedor marcado! Já aparece na página pública em poucos segundos.';
    }
  });
});

document.getElementById('btnLimparVencedor').addEventListener('click', async function () {
  if (!confirm('Remover o destaque de vencedor da página pública?')) return;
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
  if (!confirm('Remover a mensagem de agradecimento personalizada?')) return;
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
  if (!confirm('Remover o vídeo do sorteio? O botão "Assistir ao sorteio" deixa de aparecer na página pública.')) return;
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
