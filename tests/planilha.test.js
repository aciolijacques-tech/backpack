// Backpack — testes do leitor de planilha (public/planilha.js). Rodar: node --test tests/
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const zlib = require('zlib');
const P = require('../public/planilha.js');

const CSV_SERVICOS = `﻿Cliente,Serviço,Descrição,Quantidade,Valor unitário (BRL),Valor total (BRL),Status do pagamento,Observações
Wooday Botânica,Estratégia de conteúdo,"Diagnóstico da marca; posicionamento, público",1,1000.00,1000.00,Pendente,"Projeto inicial; sem data"
Wooday Botânica,Posts para o feed,"Quatro publicações",4,150.00,600.00,Pendente,
Wooday Botânica,Reels,"Três vídeos",3,300.00,,Pago,
,,,,,,,
Wooday Botânica,Sem valor,,1,,,Pendente,
`;

test('CSV com vírgula: colunas, valores, status e linhas ignoradas', () => {
  const r = P.interpretar(P.lerCSV(CSV_SERVICOS));
  assert.equal(r.erro, undefined);
  assert.equal(r.linhas.length, 3);
  assert.equal(r.ignoradas, 1);
  const [a, b, c] = r.linhas;
  assert.deepEqual([a.cliente, a.desc, a.valor, a.pago, a.data], ['Wooday Botânica', 'Estratégia de conteúdo', 1000, false, '']);
  assert.match(a.obs, /^Diagnóstico da marca; posicionamento, público\nProjeto inicial/);
  assert.equal(b.valor, 600);
  assert.match(b.obs, /4 × 150,00/);
  assert.equal(c.valor, 900, 'sem total: quantidade × unitário');
  assert.equal(c.pago, true);
});

test('CSV com ponto e vírgula, valor brasileiro e data', () => {
  const r = P.interpretar(P.lerCSV('Empresa;Item;Valor;Vencimento;Situação\r\nACME;Logo;"R$ 1.250,50";05/01/2027;Recebido\r\nACME;Site;2.000;2027-02-10;não pago'));
  assert.deepEqual(r.linhas.map((l) => [l.valor, l.data, l.pago]), [[1250.5, '2027-01-05', true], [2000, '2027-02-10', false]]);
});

test('planilha sem coluna de valor dá erro claro', () => {
  assert.match(P.interpretar(P.lerCSV('Cliente,Serviço\nA,B')).erro, /coluna de valor/);
});

test('acha cliente sem acento e sem maiúscula, e detecta lançamento repetido', () => {
  const cli = [{ id: 'c1', nome: 'Wooday Botanica', empresa: '' }];
  assert.equal(P.acharCliente('WOODAY BOTÂNICA', cli).id, 'c1');
  assert.equal(P.acharCliente('Outra', cli), null);
  const l = { desc: 'Reels', valor: 900 };
  assert.equal(P.jaLancado(l, 'c1', [{ tipo: 'entrada', cliente: 'c1', desc: 'reels', valor: 900 }]), true);
  assert.equal(P.jaLancado(l, 'c1', [{ tipo: 'entrada', cliente: 'c1', desc: 'Reels', valor: 300 }]), false);
});

// monta um .xlsx mínimo (zip com deflate) para testar o leitor sem depender do Excel
function zip(arqs) {
  const partes = [], central = []; let ofs = 0;
  for (const [nome, txt] of Object.entries(arqs)) {
    const n = Buffer.from(nome), dados = zlib.deflateRawSync(Buffer.from(txt)), cru = Buffer.byteLength(txt);
    const loc = Buffer.alloc(30); loc.writeUInt32LE(0x04034b50, 0); loc.writeUInt16LE(8, 8); loc.writeUInt32LE(dados.length, 18); loc.writeUInt32LE(cru, 22); loc.writeUInt16LE(n.length, 26);
    const cen = Buffer.alloc(46); cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(8, 10); cen.writeUInt32LE(dados.length, 20); cen.writeUInt32LE(cru, 24); cen.writeUInt16LE(n.length, 28); cen.writeUInt32LE(ofs, 42);
    partes.push(loc, n, dados); central.push(cen, n); ofs += 30 + n.length + dados.length;
  }
  const c = Buffer.concat(central), fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0); fim.writeUInt16LE(central.length / 2, 8); fim.writeUInt16LE(central.length / 2, 10); fim.writeUInt32LE(c.length, 12); fim.writeUInt32LE(ofs, 16);
  return Buffer.concat([...partes, c, fim]);
}

test('.xlsx: textos compartilhados, texto na célula, número e data do Excel', async () => {
  const buf = zip({
    'xl/workbook.xml': '<workbook><sheets><sheet name="Serviços" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/aba.xml"/></Relationships>',
    'xl/sharedStrings.xml': '<sst><si><t>Cliente</t></si><si><t>Serviço</t></si><si><t>Valor</t></si><si><t>Data</t></si><si><r><t>Wooday </t></r><r><t>Botânica</t></r></si><si><t>Reels &amp; capas</t></si></sst>',
    'xl/worksheets/aba.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c></row>'
      + '<row r="2"><c r="A2" t="s"><v>4</v></c><c r="B2" t="s"><v>5</v></c><c r="C2"><v>900.5</v></c><c r="D2" s="1"><v>46392</v></c></row>'
      + '<row r="3"><c r="A3" t="inlineStr"><is><t>ACME</t></is></c><c r="B3" t="str"><v>Logo</v></c><c r="C3"><v>300</v></c></row></sheetData></worksheet>',
  });
  const r = P.interpretar(await P.lerArquivo('servicos.xlsx', buf));
  assert.deepEqual(r.linhas.map((l) => [l.cliente, l.desc, l.valor, l.data]), [['Wooday Botânica', 'Reels & capas', 900.5, '2027-01-05'], ['ACME', 'Logo', 300, '']]);
});
