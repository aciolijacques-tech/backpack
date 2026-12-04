// Backpack — Kanban: itens nas 5 colunas de status (Conteúdo, Fazendo, Feito, Aprovado, Entregue), com arrastar.
(function () {
  const { esc, $, $$ } = T;

  // ao arrastar perto da borda do quadro (ou da janela), rola para o lado sozinho
  T.rolarArrastando = (q, e) => {
    const r = q.getBoundingClientRect(), borda = 90;
    const dir = Math.min(r.right, innerWidth) - e.clientX < borda ? 1 : e.clientX - Math.max(r.left, 0) < borda ? -1 : 0;
    if (dir) q.scrollLeft += dir * 24;
  };

  T.paginas.kanban = () => {
    const c = T.db.config, v = $('#vista');
    const tag = c.kanbanTag || '', cli = c.kanbanCli || '';
    const L = T.db.itens
      .filter((it) => (!tag || it.tags.includes(tag)) && (!cli || it.cliente === cli))
      .sort((a, b) => (a.data || '9').localeCompare(b.data || '9') || (a.titulo || '').localeCompare(b.titulo || '', 'pt'));
    const clientes = (T.db.clientes || []).filter((x) => T.db.itens.some((it) => it.cliente === x.id));
    v.innerHTML = `<div class="pagina-cab"><div><h1>Kanban</h1><p>${L.length} ite${L.length === 1 ? 'm' : 'ns'} · arraste um cartão para mudar de coluna</p></div></div>
      <div class="kanban-filtros filtros vidro-cartao">
        <select id="kTag"><option value="">Todas as etiquetas</option>${T.todasTags().map((x) => `<option value="${esc(x)}" ${tag === x ? 'selected' : ''}>#${esc(x)}</option>`).join('')}</select>
        <select id="kCli"><option value="">Todos os clientes</option>${clientes.map((x) => `<option value="${x.id}" ${cli === x.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select>
      </div>
      <div class="quadro quadro--kanban" id="kQuadro">${T.STATUS.map((s) => {
        const its = L.filter((it) => it.status === s.id);
        return `<div class="coluna vidro-escuro" data-col="${s.id}"><h4>${esc(s.nome)}<span class="conta">${its.length}</span></h4><div class="coluna-cartoes">${its.map((it) => T.cartaoHTML(it)).join('')}</div></div>`;
      }).join('')}</div>`;

    $('#kTag').onchange = (e) => { c.kanbanTag = e.target.value; T.salvar(); T.render(); };
    $('#kCli').onchange = (e) => { c.kanbanCli = e.target.value; T.salvar(); T.render(); };

    const q = $('#kQuadro');
    q.onclick = (e) => T.cliqueCartao(e);
    q.oncontextmenu = (e) => { const x = e.target.closest('[data-id]'); if (x) T.menuItem(e, T.db.itens.find((i) => i.id === x.dataset.id)); };
    let arrasto = null;
    q.ondragstart = (e) => { const x = e.target.closest('[data-id]'); if (!x || e.target.closest('[data-baixar]')) return; arrasto = x.dataset.id; x.classList.add('arrastando'); e.dataTransfer.setData('text/x-backpack', arrasto); e.dataTransfer.effectAllowed = 'move'; };
    q.ondragend = () => { arrasto = null; $$('.arrastando').forEach((x) => x.classList.remove('arrastando')); $$('.coluna.sobre').forEach((x) => x.classList.remove('sobre')); };
    q.ondragover = (e) => { if (arrasto) T.rolarArrastando(q, e); const col = e.target.closest('.coluna'); if (col && arrasto) { e.preventDefault(); $$('.coluna.sobre').forEach((x) => { if (x !== col) x.classList.remove('sobre'); }); col.classList.add('sobre'); } };
    q.ondrop = (e) => {
      const col = e.target.closest('.coluna'); if (!col || !arrasto) return;
      e.preventDefault(); e.stopPropagation();
      const it = T.db.itens.find((i) => i.id === arrasto); if (!it) return;
      if (it.status !== col.dataset.col) { it.status = col.dataset.col; T.mexeu(it); T.som('soltar'); }
      T.render();
    };
  };
})();
