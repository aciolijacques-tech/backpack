// Backpack — leitor de planilha (CSV e .xlsx) para importar recebimentos no Financeiro.
// Sem dependências: o .xlsx é um zip, aberto com DecompressionStream. Funções puras, que também rodam
// no Node (tests/planilha.test.js). Spec: docs/specs/importar-planilha.md
(function (raiz) {
  'use strict';
  const norm = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  // ---------- CSV ----------
  function lerCSV(texto) {
    const t = String(texto).replace(/^﻿/, '');
    const prim = t.split(/\r?\n/).find((l) => l.trim()) || '';
    const conta = (c) => { let n = 0, q = false; for (const ch of prim) { if (ch === '"') q = !q; else if (!q && ch === c) n++; } return n; };
    const sep = [';', ',', '\t'].map((c) => [c, conta(c)]).sort((a, b) => b[1] - a[1])[0][0];
    const linhas = []; let lin = [], cel = '', q = false;
    for (let i = 0; i < t.length; i++) {
      const ch = t[i];
      if (q) {
        if (ch === '"') { if (t[i + 1] === '"') { cel += '"'; i++; } else q = false; } else cel += ch;
      } else if (ch === '"') q = true;
      else if (ch === sep) { lin.push(cel); cel = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; lin.push(cel); linhas.push(lin); lin = []; cel = ''; }
      else cel += ch;
    }
    if (cel || lin.length) { lin.push(cel); linhas.push(lin); }
    return linhas;
  }

  // ---------- XLSX (primeira aba) ----------
  const u16 = (b, o) => b[o] | (b[o + 1] << 8);
  const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
  async function abrirZip(buf) {
    const b = new Uint8Array(buf);
    let fim = -1;
    for (let i = b.length - 22; i >= Math.max(0, b.length - 66000); i--) if (u32(b, i) === 0x06054b50) { fim = i; break; }
    if (fim < 0) throw new Error('Este arquivo não é uma planilha .xlsx válida.');
    const total = u16(b, fim + 10); let p = u32(b, fim + 16);
    const arqs = {};
    for (let k = 0; k < total; k++) {
      if (u32(b, p) !== 0x02014b50) break;
      const metodo = u16(b, p + 10), tam = u32(b, p + 20), nl = u16(b, p + 28), el = u16(b, p + 30), cl = u16(b, p + 32), ofs = u32(b, p + 42);
      arqs[new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl))] = { metodo, tam, ofs };
      p += 46 + nl + el + cl;
    }
    return async (nome) => {
      const a = arqs[nome]; if (!a) return null;
      const ini = a.ofs + 30 + u16(b, a.ofs + 26) + u16(b, a.ofs + 28);
      const dados = b.subarray(ini, ini + a.tam);
      if (a.metodo === 0) return new TextDecoder().decode(dados);
      if (a.metodo !== 8) throw new Error('Formato de compressão do .xlsx não suportado.');
      if (typeof DecompressionStream === 'undefined') throw new Error('Este sistema não abre .xlsx. Salve a planilha como CSV e tente de novo.');
      const s = new Blob([dados]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Response(s).text();
    };
  }
  const ent = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&amp;/g, '&');
  const textos = (xml) => ent((xml.match(/<t(?:\s[^>]*)?>[\s\S]*?<\/t>/g) || []).map((t) => t.replace(/<[^>]+>/g, '')).join(''));
  const colNum = (ref) => { let n = 0; for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };

  async function lerXLSX(buf) {
    const ler = await abrirZip(buf);
    const ss = ((await ler('xl/sharedStrings.xml')) || '').match(/<si>[\s\S]*?<\/si>/g) || [];
    const compart = ss.map(textos);
    let alvo = 'xl/worksheets/sheet1.xml';
    const wb = await ler('xl/workbook.xml'), rels = await ler('xl/_rels/workbook.xml.rels');
    const rid = wb && (/<sheet\b[^>]*\br:id="([^"]+)"/.exec(wb) || [])[1];
    if (rid && rels) {
      const rel = new RegExp(`<Relationship\\b[^>]*\\bId="${rid}"[^>]*>`).exec(rels);
      const tgt = rel && (/Target="([^"]+)"/.exec(rel[0]) || [])[1];
      if (tgt) alvo = tgt.startsWith('/') ? tgt.slice(1) : `xl/${tgt.replace(/^\.\//, '')}`;
    }
    const aba = await ler(alvo);
    if (!aba) throw new Error('Não achei a primeira aba da planilha.');
    const linhas = [];
    for (const r of aba.match(/<row\b[\s\S]*?<\/row>/g) || []) {
      const lin = [];
      for (const c of r.match(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g) || []) {
        const ref = (/\br="([A-Z]+\d+)"/.exec(c) || [])[1], tipo = (/\bt="([^"]+)"/.exec(c) || [])[1];
        const v = (/<v>([\s\S]*?)<\/v>/.exec(c) || [])[1];
        let val = '';
        if (tipo === 's') val = compart[+v] || '';
        else if (tipo === 'inlineStr') val = textos(c);
        else if (v != null) val = ent(v);
        lin[ref ? colNum(ref) : lin.length] = val;
      }
      linhas.push(Array.from(lin, (x) => (x == null ? '' : x)));
    }
    return linhas;
  }

  async function lerArquivo(nome, buf) {
    if (/\.xlsx$/i.test(nome)) return lerXLSX(buf);
    if (/\.(xls|numbers)$/i.test(nome)) throw new Error('Esse formato não dá para ler. No Excel ou no Numbers, exporte como .xlsx ou CSV.');
    return lerCSV(new TextDecoder('utf-8').decode(buf));
  }

  // ---------- interpretar ----------
  // dinheiro: "1000.00", "1.000,50", "R$ 2.300" → número (mesma regra do T.lerValor)
  function valor(v) {
    let s = String(v == null ? '' : v).replace(/[^\d,.-]/g, '');
    if (!s) return 0;
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    const n = Number(s);
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
  }
  const p2 = (n) => String(n).padStart(2, '0');
  function data(v) {
    const s = String(v == null ? '' : v).trim();
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
    if (m) return `${m[1]}-${p2(m[2])}-${p2(m[3])}`;
    m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(s);
    if (m) { const y = m[3].length === 2 ? `20${m[3]}` : m[3]; if (+m[2] >= 1 && +m[2] <= 12 && +m[1] >= 1 && +m[1] <= 31) return `${y}-${p2(m[2])}-${p2(m[1])}`; }
    if (/^\d{5}(\.\d+)?$/.test(s) && +s > 20000 && +s < 80000) { // número de série de data do Excel
      const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(+s) * 86400000);
      return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`;
    }
    return '';
  }
  const PAGO = /(^| )(pago|paga|pagos|recebido|recebida|quitado|quitada|sim|ok|liquidado)( |$)/;
  const NAO = /(^| )(nao|pendente|aberto|em aberto|a receber|atrasado|atrasada|parcial)( |$)/;
  const pago = (v) => { const s = norm(v); return !!s && PAGO.test(s) && !NAO.test(s); };

  const REGRAS = [
    ['cliente', /^(cliente|empresa|marca|contratante|nome do cliente)/],
    ['unit', /unit/],
    ['total', /(^| )total|^(valor|preco|montante)/],
    ['qtd', /^(quantidade|quant|qtd|qtde)/],
    ['servico', /^(servico|item|produto|entrega|trabalho)/],
    ['descricao', /^descri/],
    ['obs', /^(observ|obs|nota|comentario)/],
    ['status', /^(status|situacao|pagamento|pago)/],
    ['data', /^(data|venc|prazo)/],
  ];
  function colunas(cab) {
    const c = {};
    cab.forEach((h, i) => { const n = norm(h); if (!n) return; const r = REGRAS.find(([k, re]) => c[k] == null && re.test(n)); if (r) c[r[0]] = i; });
    return c;
  }

  function interpretar(linhas) {
    const L = linhas.filter((l) => l.some((x) => String(x).trim()));
    if (L.length < 2) return { erro: 'A planilha está vazia ou só tem o cabeçalho.' };
    const c = colunas(L[0]);
    if (c.total == null && c.unit == null) return { erro: 'Não achei a coluna de valor. Dê a ela o nome "Valor" ou "Valor total".' };
    if (c.servico == null && c.descricao == null) return { erro: 'Não achei a coluna do serviço. Dê a ela o nome "Serviço" ou "Descrição".' };
    const pega = (l, k) => (c[k] == null ? '' : String(l[c[k]] == null ? '' : l[c[k]]).trim());
    const out = []; let ignoradas = 0;
    L.slice(1).forEach((l, i) => {
      const qtd = valor(pega(l, 'qtd')) || 1, unit = valor(pega(l, 'unit'));
      const v = valor(pega(l, 'total')) || Math.round(qtd * unit * 100) / 100;
      const serv = pega(l, 'servico'), desc = pega(l, 'descricao');
      if (!v || !(serv || desc)) { ignoradas++; return; }
      const obs = [serv ? desc : '', pega(l, 'obs'), qtd > 1 && unit ? `${String(qtd).replace('.', ',')} × ${unit.toFixed(2).replace('.', ',')}` : ''].filter(Boolean).join('\n');
      out.push({ linha: i + 2, cliente: pega(l, 'cliente'), desc: (serv || desc).slice(0, 300), obs: obs.slice(0, 2000), valor: v, pago: pago(pega(l, 'status')), data: data(pega(l, 'data')) });
    });
    return { linhas: out, ignoradas, colunas: c };
  }

  // cliente da planilha → cliente do Backpack (nome ou empresa, sem acento e sem maiúscula)
  const acharCliente = (nome, clientes) => { const n = norm(nome); return n ? (clientes || []).find((c) => norm(c.nome) === n || norm(c.empresa) === n) || null : null; };
  // já existe uma entrada igual (mesmo cliente, descrição e valor)?
  const jaLancado = (l, clienteId, fin) => (fin || []).some((f) => f.tipo === 'entrada' && (f.cliente || '') === (clienteId || '') && norm(f.desc) === norm(l.desc) && Math.abs(f.valor - l.valor) < 0.005);

  const P = { lerCSV, lerXLSX, lerArquivo, interpretar, acharCliente, jaLancado, norm, valor, data, pago };
  if (typeof module !== 'undefined' && module.exports) module.exports = P;
  else raiz.T.planilha = P;
})(typeof window !== 'undefined' ? window : globalThis);
