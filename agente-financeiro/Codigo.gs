/**
 * Agente financeiro no WhatsApp
 * ---------------------------------------------------------------
 * Você manda um texto, um áudio ou a foto de um cupom fiscal para o
 * número do agente. Ele entende o gasto (com a IA Gemini), anota na
 * aba "Gastos" desta planilha e responde confirmando.
 *
 * Também responde perguntas como "quanto gastei esse mês?" ou
 * "quanto gastei de mercado em novembro?", e "apaga o último".
 *
 * Configuração (Projeto > Configurações do projeto > Propriedades do script):
 *   GEMINI_API_KEY   chave do Google AI Studio
 *   WHATSAPP_TOKEN   token permanente da Meta (usuário do sistema)
 *   PHONE_NUMBER_ID  "Identificação do número de telefone" na tela da API do WhatsApp
 *   VERIFY_TOKEN     uma senha qualquer que você inventa (a mesma vai no webhook da Meta)
 *   MEU_NUMERO       seu WhatsApp pessoal com DDI e DDD, só números (ex.: 5511987654321)
 * Telegram (opcional, pode usar junto ou no lugar do WhatsApp):
 *   TELEGRAM_TOKEN   token do bot criado no @BotFather
 *   TELEGRAM_CHAT_ID preenchido sozinho na 1ª mensagem que você mandar ao bot
 * Opcionais:
 *   GEMINI_MODEL     padrão: gemini-3.1-flash-lite
 *   GRAPH_VERSION    padrão: v25.0
 *   WABA_ID          "Identificação da conta de mensagens" (só para ligarWebhookNaConta)
 */

const ABA_GASTOS = 'Gastos';
const CABECALHO = ['Data', 'Valor (R$)', 'Categoria', 'Descrição', 'Origem', 'Mensagem', 'ID da mensagem', 'Anotado em'];
const CATEGORIAS = [
  'Mercado', 'Açougue', 'Padaria', 'Feira/Hortifruti', 'Comida fora', 'Casa (água, luz, gás, aluguel)',
  'Internet/Telefone', 'Transporte', 'Combustível', 'Saúde/Farmácia', 'Educação', 'Lazer',
  'Roupas', 'Dívidas/Parcelas', 'Outros'
];
const FUSO = 'America/Sao_Paulo';

// ---------------------------------------------------------------
// Webhook da Meta
// ---------------------------------------------------------------

/** Verificação do webhook (a Meta chama uma vez, quando você salva o endereço). */
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p['hub.mode'] === 'subscribe' && p['hub.verify_token'] === prop_('VERIFY_TOKEN')) {
    return ContentService.createTextOutput(p['hub.challenge']);
  }
  return ContentService.createTextOutput('Agente financeiro no ar.');
}

/** Cada mensagem recebida chega aqui. */
function doPost(e) {
  try {
    const corpo = JSON.parse(e.postData.contents);
    if (corpo.update_id !== undefined) {   // veio do Telegram
      tratarTelegram_(corpo);
      return ContentService.createTextOutput('ok');
    }
    const valor = (((corpo.entry || [])[0] || {}).changes || [])[0];
    const msg = valor && valor.value && valor.value.messages && valor.value.messages[0];
    if (msg) tratarMensagem_(msg);
    // Avisos de entrega: se uma resposta não chegou, anota o motivo na aba Erros.
    const status = valor && valor.value && valor.value.statuses && valor.value.statuses[0];
    if (status && status.status === 'failed') {
      registrarErro_('Resposta não entregue para ' + status.recipient_id + ': ' + JSON.stringify(status.errors || ''));
    }
  } catch (err) {
    console.error('Erro no doPost: ' + (err && err.stack || err));
  }
  return ContentService.createTextOutput('ok');
}

function tratarMensagem_(msg) {
  // A Meta pode reenviar a mesma mensagem: ignora repetidas.
  const cache = CacheService.getScriptCache();
  if (cache.get('msg_' + msg.id)) return;
  cache.put('msg_' + msg.id, '1', 21600);

  // Só responde ao seu número.
  const meu = prop_('MEU_NUMERO', '');
  if (meu && !mesmoNumero_(msg.from, meu)) {
    console.warn('Mensagem ignorada de ' + msg.from);
    return;
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    marcarComoLida_(msg.id);
    const entrada = montarEntrada_(msg);
    if (!entrada) {
      enviar_(msg.from, 'Por enquanto eu entendo texto, áudio e foto. Me mande o gasto de um desses jeitos. 🙂');
      return;
    }
    const resposta = processar_(entrada, msg);
    enviar_(msg.from, resposta);
  } catch (err) {
    console.error('Erro ao tratar mensagem: ' + (err && err.stack || err));
    registrarErro_('Erro ao tratar mensagem: ' + (err && err.message || err));
    enviar_(msg.from, 'Ops, não consegui anotar agora. Pode mandar de novo daqui a pouco?');
  } finally {
    lock.releaseLock();
  }
}

/** Transforma a mensagem do WhatsApp em partes que o Gemini entende. */
function montarEntrada_(msg) {
  if (msg.type === 'text') {
    return { origem: 'Texto', texto: msg.text.body, partes: [{ text: msg.text.body }] };
  }
  if (msg.type === 'audio') {
    const midia = baixarMidia_(msg.audio.id);
    return {
      origem: 'Áudio', texto: '(áudio)',
      partes: [{ text: 'O usuário mandou este áudio:' }, { inline_data: { mime_type: limparMime_(midia.mime), data: midia.base64 } }]
    };
  }
  if (msg.type === 'image') {
    const midia = baixarMidia_(msg.image.id);
    const legenda = msg.image.caption || '';
    return {
      origem: 'Foto', texto: legenda || '(foto)',
      partes: [
        { text: 'O usuário mandou esta foto (provavelmente um cupom fiscal ou nota).' + (legenda ? ' Legenda: ' + legenda : '') },
        { inline_data: { mime_type: limparMime_(midia.mime), data: midia.base64 } }
      ]
    };
  }
  return null;
}

// ---------------------------------------------------------------
// Inteligência (Gemini)
// ---------------------------------------------------------------

function processar_(entrada, msg) {
  const hoje = Utilities.formatDate(new Date(), FUSO, 'yyyy-MM-dd');
  const instrucao = [
    'Você é o agente financeiro pessoal de uma pessoa no Brasil. Ela te manda gastos por texto, áudio ou foto de cupom fiscal.',
    'Hoje é ' + hoje + ' (' + Utilities.formatDate(new Date(), FUSO, 'EEEE') + ').',
    'Decida a ação:',
    '- "registrar": a mensagem informa um ou mais gastos. Extraia cada gasto. Num cupom fiscal, use o VALOR TOTAL PAGO (não cada item), a data do cupom e o nome da loja.',
    '- "consultar": a pessoa pergunta quanto gastou (num período e/ou categoria).',
    '- "apagar_ultimo": a pessoa pede para apagar, desfazer ou corrigir o último lançamento.',
    '- "outro": conversa, dúvida ou algo que não é gasto.',
    'Categorias permitidas (use exatamente uma): ' + CATEGORIAS.join('; ') + '.',
    'Valores em reais como número (ex.: 30.5). "30 conto", "trinta reais" = 30. Se não houver data, use hoje. "ontem" = dia anterior.',
    'Para "consultar", devolva periodo_inicio e periodo_fim (AAAA-MM-DD). "esse mês" = do dia 1 do mês até hoje. Sem período = mês atual. categoria vazia = todas.',
    'Em "resposta", escreva uma frase curta e simpática em português, só usada na ação "outro".'
  ].join('\n');

  const esquema = {
    type: 'OBJECT',
    properties: {
      acao: { type: 'STRING', enum: ['registrar', 'consultar', 'apagar_ultimo', 'outro'] },
      gastos: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            valor: { type: 'NUMBER' },
            categoria: { type: 'STRING', enum: CATEGORIAS },
            descricao: { type: 'STRING' },
            data: { type: 'STRING' }
          },
          required: ['valor', 'categoria', 'descricao', 'data']
        }
      },
      periodo_inicio: { type: 'STRING' },
      periodo_fim: { type: 'STRING' },
      categoria: { type: 'STRING' },
      resposta: { type: 'STRING' }
    },
    required: ['acao']
  };

  const r = gemini_(instrucao, entrada.partes, esquema);

  if (r.acao === 'registrar' && r.gastos && r.gastos.length) {
    return registrar_(r.gastos, entrada, msg.id);
  }
  if (r.acao === 'consultar') {
    return consultar_(r.periodo_inicio, r.periodo_fim, r.categoria);
  }
  if (r.acao === 'apagar_ultimo') {
    return apagarUltimo_();
  }
  return (r.resposta ? r.resposta + '\n\n' : '') + ajuda_();
}

function gemini_(instrucao, partes, esquema) {
  const modelo = prop_('GEMINI_MODEL', 'gemini-3.1-flash-lite');
  const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + modelo + ':generateContent';
  const corpo = {
    system_instruction: { parts: [{ text: instrucao }] },
    contents: [{ role: 'user', parts: partes }],
    generationConfig: { responseMimeType: 'application/json', responseSchema: esquema, temperature: 0 }
  };
  const resp = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-goog-api-key': prop_('GEMINI_API_KEY') },
    payload: JSON.stringify(corpo),
    muteHttpExceptions: true
  });
  if (resp.getResponseCode() !== 200) {
    throw new Error('Gemini ' + resp.getResponseCode() + ': ' + resp.getContentText().slice(0, 500));
  }
  const json = JSON.parse(resp.getContentText());
  const texto = json.candidates[0].content.parts.map(function (p) { return p.text || ''; }).join('');
  return JSON.parse(texto);
}

// ---------------------------------------------------------------
// Planilha
// ---------------------------------------------------------------

function aba_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let aba = ss.getSheetByName(ABA_GASTOS);
  if (!aba) {
    aba = ss.insertSheet(ABA_GASTOS);
  }
  if (aba.getLastRow() === 0) {
    aba.appendRow(CABECALHO);
    aba.setFrozenRows(1);
    aba.getRange(1, 1, 1, CABECALHO.length).setFontWeight('bold');
    aba.getRange('A:A').setNumberFormat('dd/mm/yyyy');
    aba.getRange('B:B').setNumberFormat('"R$" #,##0.00');
  }
  return aba;
}

function registrar_(gastos, entrada, idMsg) {
  const aba = aba_();
  const agora = new Date();
  const linhas = [];
  gastos.forEach(function (g) {
    const valor = Math.round(Number(g.valor) * 100) / 100;
    if (!(valor > 0)) return;
    linhas.push([paraData_(g.data), valor, g.categoria || 'Outros', g.descricao || '', entrada.origem, entrada.texto, idMsg, agora]);
  });
  if (!linhas.length) {
    return 'Não achei o valor. Pode repetir? Ex.: "gastei 30 de comida".';
  }
  aba.getRange(aba.getLastRow() + 1, 1, linhas.length, linhas[0].length).setValues(linhas);

  const partes = linhas.map(function (l) {
    return '✅ Anotado: ' + reais_(l[1]) + ' · ' + l[2] + (l[3] ? ' (' + l[3] + ')' : '') +
      (mesmoDia_(l[0], agora) ? '' : ' · ' + Utilities.formatDate(l[0], FUSO, 'dd/MM'));
  });
  const ini = inicioDoMes_(agora);
  const totalMes = somar_(ini, agora, '').total;
  partes.push('Total do mês: ' + reais_(totalMes));
  return partes.join('\n');
}

function consultar_(inicio, fim, categoria) {
  const hoje = new Date();
  const ini = inicio ? paraData_(inicio) : inicioDoMes_(hoje);
  const fi = fim ? paraData_(fim) : hoje;
  const r = somar_(ini, fi, categoria || '');
  const periodo = Utilities.formatDate(ini, FUSO, 'dd/MM') + ' a ' + Utilities.formatDate(fi, FUSO, 'dd/MM');
  if (!r.qtd) return 'Nenhum gasto anotado de ' + periodo + (categoria ? ' em ' + categoria : '') + '.';

  const linhas = ['💰 ' + (categoria ? categoria + ', ' : '') + periodo + ': *' + reais_(r.total) + '* (' + r.qtd + ' gastos)'];
  if (!categoria) {
    Object.keys(r.porCategoria)
      .sort(function (a, b) { return r.porCategoria[b] - r.porCategoria[a]; })
      .forEach(function (c) { linhas.push('• ' + c + ': ' + reais_(r.porCategoria[c])); });
  }
  return linhas.join('\n');
}

function somar_(ini, fim, categoria) {
  const aba = aba_();
  const n = aba.getLastRow() - 1;
  const res = { total: 0, qtd: 0, porCategoria: {} };
  if (n < 1) return res;
  const a = chaveDia_(ini), b = chaveDia_(fim);
  aba.getRange(2, 1, n, 3).getValues().forEach(function (l) {
    if (!(l[0] instanceof Date)) return;
    const d = chaveDia_(l[0]);
    if (d < a || d > b) return;
    if (categoria && String(l[2]).toLowerCase() !== categoria.toLowerCase()) return;
    const v = Number(l[1]) || 0;
    res.total += v;
    res.qtd += 1;
    res.porCategoria[l[2]] = (res.porCategoria[l[2]] || 0) + v;
  });
  return res;
}

function apagarUltimo_() {
  const aba = aba_();
  const ultima = aba.getLastRow();
  if (ultima < 2) return 'Não há nenhum gasto para apagar.';
  const l = aba.getRange(ultima, 1, 1, 4).getValues()[0];
  aba.deleteRow(ultima);
  return '🗑️ Apaguei: ' + reais_(l[1]) + ' · ' + l[2] + (l[3] ? ' (' + l[3] + ')' : '');
}

// ---------------------------------------------------------------
// WhatsApp (Meta Cloud API)
// ---------------------------------------------------------------

function graph_(caminho) {
  return 'https://graph.facebook.com/' + prop_('GRAPH_VERSION', 'v25.0') + '/' + caminho;
}

function enviar_(para, texto) {
  // Responde sempre para MEU_NUMERO (o mesmo formato cadastrado na Meta).
  // Evita o problema do 9º dígito dos celulares do Brasil.
  const meu = prop_('MEU_NUMERO', '');
  if (meu && mesmoNumero_(para, meu)) para = meu.replace(/\D/g, '');
  const resp = UrlFetchApp.fetch(graph_(prop_('PHONE_NUMBER_ID') + '/messages'), {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + prop_('WHATSAPP_TOKEN') },
    payload: JSON.stringify({ messaging_product: 'whatsapp', to: para, type: 'text', text: { body: texto } }),
    muteHttpExceptions: true
  });
  if (resp.getResponseCode() !== 200) {
    console.error('Falha ao enviar: ' + resp.getResponseCode() + ' ' + resp.getContentText());
    registrarErro_('Falha ao enviar para ' + para + ': ' + resp.getResponseCode() + ' ' + resp.getContentText());
  }
}

function marcarComoLida_(idMsg) {
  UrlFetchApp.fetch(graph_(prop_('PHONE_NUMBER_ID') + '/messages'), {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + prop_('WHATSAPP_TOKEN') },
    payload: JSON.stringify({ messaging_product: 'whatsapp', status: 'read', message_id: idMsg }),
    muteHttpExceptions: true
  });
}

function baixarMidia_(idMidia) {
  const auth = { Authorization: 'Bearer ' + prop_('WHATSAPP_TOKEN') };
  const info = JSON.parse(UrlFetchApp.fetch(graph_(idMidia), { headers: auth }).getContentText());
  const arquivo = UrlFetchApp.fetch(info.url, { headers: auth });
  return { mime: info.mime_type, base64: Utilities.base64Encode(arquivo.getContent()) };
}

// ---------------------------------------------------------------
// Telegram
// ---------------------------------------------------------------

function telegram_(metodo, dados) {
  const resp = UrlFetchApp.fetch('https://api.telegram.org/bot' + prop_('TELEGRAM_TOKEN') + '/' + metodo, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(dados || {}),
    muteHttpExceptions: true
  });
  const json = JSON.parse(resp.getContentText());
  if (!json.ok) registrarErro_('Telegram ' + metodo + ': ' + resp.getContentText());
  return json;
}

function tratarTelegram_(upd) {
  const msg = upd.message || upd.edited_message;
  if (!msg || !msg.chat) return;

  // O Telegram pode reenviar a mesma mensagem: ignora repetidas.
  const cache = CacheService.getScriptCache();
  if (cache.get('tg_' + upd.update_id)) return;
  cache.put('tg_' + upd.update_id, '1', 21600);

  // Só responde a você: a 1ª conversa que falar com o bot fica gravada como a sua.
  const props = PropertiesService.getScriptProperties();
  const dono = props.getProperty('TELEGRAM_CHAT_ID');
  const chat = String(msg.chat.id);
  if (!dono) {
    props.setProperty('TELEGRAM_CHAT_ID', chat);
  } else if (dono.trim() !== chat) {
    return;
  }

  const responder = function (texto) { telegram_('sendMessage', { chat_id: msg.chat.id, text: texto }); };

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    if (msg.text && msg.text.indexOf('/start') === 0) {
      responder('Olá! Sou seu agente financeiro. 👋\n\n' + ajuda_());
      return;
    }
    const entrada = montarEntradaTelegram_(msg);
    if (!entrada) {
      responder('Por enquanto eu entendo texto, áudio e foto. Me mande o gasto de um desses jeitos. 🙂');
      return;
    }
    responder(processar_(entrada, { id: 'tg-' + upd.update_id }));
  } catch (err) {
    registrarErro_('Telegram, erro ao tratar mensagem: ' + (err && err.message || err));
    responder('Ops, não consegui anotar agora. Pode mandar de novo daqui a pouco?');
  } finally {
    lock.releaseLock();
  }
}

function montarEntradaTelegram_(msg) {
  if (msg.text) {
    return { origem: 'Texto', texto: msg.text, partes: [{ text: msg.text }] };
  }
  const audio = msg.voice || msg.audio;
  if (audio) {
    const m = baixarTelegram_(audio.file_id, audio.mime_type || 'audio/ogg');
    return {
      origem: 'Áudio', texto: '(áudio)',
      partes: [{ text: 'O usuário mandou este áudio:' }, { inline_data: { mime_type: m.mime, data: m.base64 } }]
    };
  }
  let fotoId = null, mime = 'image/jpeg';
  if (msg.photo && msg.photo.length) fotoId = msg.photo[msg.photo.length - 1].file_id;
  if (msg.document && /^image\//.test(msg.document.mime_type || '')) { fotoId = msg.document.file_id; mime = msg.document.mime_type; }
  if (fotoId) {
    const legenda = msg.caption || '';
    const m = baixarTelegram_(fotoId, mime);
    return {
      origem: 'Foto', texto: legenda || '(foto)',
      partes: [
        { text: 'O usuário mandou esta foto (provavelmente um cupom fiscal ou nota).' + (legenda ? ' Legenda: ' + legenda : '') },
        { inline_data: { mime_type: m.mime, data: m.base64 } }
      ]
    };
  }
  return null;
}

function baixarTelegram_(fileId, mime) {
  const info = telegram_('getFile', { file_id: fileId });
  const url = 'https://api.telegram.org/file/bot' + prop_('TELEGRAM_TOKEN') + '/' + info.result.file_path;
  const arq = UrlFetchApp.fetch(url);
  return { mime: limparMime_(mime), base64: Utilities.base64Encode(arq.getContent()) };
}

/**
 * Liga o bot do Telegram a este programa. Rode uma vez, depois de criar a
 * propriedade TELEGRAM_TOKEN e de implantar o App da Web.
 */
function ligarTelegram() {
  const url = prop_('WEBAPP_URL', '') || ScriptApp.getService().getUrl();
  console.log('Endereço do programa: ' + url);
  const r = telegram_('setWebhook', { url: url, allowed_updates: ['message', 'edited_message'] });
  console.log(JSON.stringify(r));
}

// ---------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------

/** Guarda erros na aba "Erros" da planilha, para facilitar a investigação. */
function registrarErro_(texto) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const aba = ss.getSheetByName('Erros') || ss.insertSheet('Erros');
    aba.appendRow([new Date(), String(texto).slice(0, 2000)]);
  } catch (e) {
    console.error('Não consegui registrar o erro: ' + e);
  }
}

function prop_(nome, padrao) {
  const v = PropertiesService.getScriptProperties().getProperty(nome);
  if (v) return v.trim();
  if (padrao !== undefined) return padrao;
  throw new Error('Falta a propriedade do script: ' + nome);
}

/** Compara números ignorando o 9º dígito que às vezes some nos celulares do Brasil. */
function mesmoNumero_(a, b) {
  const so = function (x) { return String(x).replace(/\D/g, ''); };
  return so(a).slice(-8) === so(b).slice(-8);
}

function limparMime_(m) { return String(m || 'application/octet-stream').split(';')[0].trim(); }

function paraData_(txt) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(txt || ''));
  if (!m) return new Date();
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
}

function chaveDia_(d) { return Utilities.formatDate(d, FUSO, 'yyyy-MM-dd'); }
function mesmoDia_(a, b) { return chaveDia_(a) === chaveDia_(b); }
function inicioDoMes_(d) {
  const k = chaveDia_(d);
  return paraData_(k.slice(0, 8) + '01');
}

function reais_(v) {
  return 'R$ ' + Number(v).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function ajuda_() {
  return 'Você pode me mandar:\n' +
    '• "gastei 30 de comida"\n' +
    '• um áudio falando o gasto\n' +
    '• a foto do cupom fiscal\n' +
    '• "quanto gastei esse mês?"\n' +
    '• "apaga o último"';
}

// ---------------------------------------------------------------
// Funções para rodar à mão no editor (botão ▶ Executar)
// ---------------------------------------------------------------

/** 1º passo: cria a aba "Gastos" e pede as permissões do Google. */
function configurar() {
  aba_();
  ['GEMINI_API_KEY', 'WHATSAPP_TOKEN', 'PHONE_NUMBER_ID', 'VERIFY_TOKEN', 'MEU_NUMERO'].forEach(function (n) {
    const ok = !!PropertiesService.getScriptProperties().getProperty(n);
    console.log((ok ? '✅ ' : '❌ falta ') + n);
  });
}

/** Testa a IA sem precisar do WhatsApp: deve anotar um gasto de teste na planilha. */
function testarSemWhatsApp() {
  const entrada = { origem: 'Teste', texto: 'gastei 12,50 na padaria', partes: [{ text: 'gastei 12,50 na padaria' }] };
  console.log(processar_(entrada, { id: 'teste-' + Date.now() }));
  console.log(processar_({ origem: 'Teste', texto: '', partes: [{ text: 'quanto gastei esse mês?' }] }, { id: 'x' }));
}

/** Testa o envio pelo WhatsApp: você deve receber uma mensagem. */
function testarEnvio() {
  enviar_(prop_('MEU_NUMERO'), 'Olá! Sou seu agente financeiro. 👋\n\n' + ajuda_());
}

/**
 * Liga o app à sua conta do WhatsApp para as mensagens de verdade chegarem.
 * Rode uma vez, depois de configurar o webhook. Precisa da propriedade WABA_ID.
 */
function ligarWebhookNaConta() {
  const resp = UrlFetchApp.fetch(graph_(prop_('WABA_ID') + '/subscribed_apps'), {
    method: 'post',
    headers: { Authorization: 'Bearer ' + prop_('WHATSAPP_TOKEN') },
    muteHttpExceptions: true
  });
  console.log(resp.getResponseCode() + ' ' + resp.getContentText());
}
