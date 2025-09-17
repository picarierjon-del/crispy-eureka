(function(){
  // ---------- Utils ----------
  const $ = s => document.querySelector(s);
  const $$ = s => document.querySelectorAll(s);
  const fmt = n => new Intl.NumberFormat('it-IT',{style:'currency',currency:'EUR'}).format(n||0);
  const parseMath = (str) => {
    // consente "25*3" o "100,50" ecc.
    if (typeof str !== 'string') return 0;
    const safe = str.replace(',', '.').replace(/[^-+/*().\d]/g,'');
    try { const v = Function(`"use strict";return (${safe||0})`)(); return isFinite(v)? +v : 0; } catch { return 0; }
  };

  // ---------- Stato ----------
  const LS_STATE = 'contabilita_supersmart_v1';
  const LS_THEME = 'cont_theme';
  const state = JSON.parse(localStorage.getItem(LS_STATE) || '{"vendite":[],"spese":[]}');
  let filter = { start: null, end: null };

  function save(){ localStorage.setItem(LS_STATE, JSON.stringify(state)); }
  function showSnack(msg){ const el = $('#snackbar'); el.textContent = msg; el.classList.add('show'); setTimeout(()=>el.classList.remove('show'), 1800); }

  // ---------- Tema ----------
  function applyTheme(theme){
    document.body.setAttribute('data-theme', theme);
    $('#darkToggle').checked = (theme === 'dark');
  }
  const pref = localStorage.getItem(LS_THEME) || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark':'light');
  applyTheme(pref);

  // ---------- Drawer ----------
  const drawer = $('#drawer'), scrim = $('#scrim');
  function openDrawer(){ drawer.classList.add('open'); scrim.hidden = false; }
  function closeDrawer(){ drawer.classList.remove('open'); scrim.hidden = true; }

  $('#menuToggle').addEventListener('click', openDrawer);
  $('#drawerClose').addEventListener('click', closeDrawer);
  scrim.addEventListener('click', closeDrawer);

  $('#darkToggle').addEventListener('change', e=>{
    const t = e.target.checked ? 'dark' : 'light';
    localStorage.setItem(LS_THEME, t); applyTheme(t);
  });
  $('#darkToggleTop').addEventListener('click', ()=>{
    const cur = document.body.getAttribute('data-theme')==='dark' ? 'light' : 'dark';
    localStorage.setItem(LS_THEME, cur); applyTheme(cur);
  });

  // ---------- TABELLE ----------
  function row(tbody,item,type){
    const tr=document.createElement('tr');
    tr.innerHTML =
      `<td>${item.data}</td>
       <td>${item.desc}</td>
       <td>${fmt(item.netto)}</td>
       <td>${item.ivaPerc}%</td>
       <td>${fmt(item.iva)}</td>
       <td>${fmt(item.tot)}</td>
       <td><button class="danger" data-type="${type}" data-id="${item.id}">✕</button></td>`;
    tbody.appendChild(tr);
  }

  function renderTables(){
    const vtb=$('#tableVendite tbody'), stb=$('#tableSpese tbody');
    vtb.innerHTML=''; stb.innerHTML='';
    state.vendite.forEach(v=>row(vtb,v,'vendite'));
    state.spese.forEach(s=>row(stb,s,'spese'));
  }

  // ---------- KPI + Grafici ----------
  let chSaldo, chWeek, chMonth, chYear;

  function inRange(d){
    if(!filter.start && !filter.end) return true;
    const dt = new Date(d);
    if(filter.start && dt < filter.start) return false;
    if(filter.end && dt > filter.end) return false;
    return true;
  }
  function sums(){
    const vendite = state.vendite.filter(v=>inRange(v.data));
    const spese   = state.spese.filter(s=>inRange(s.data));
    const vNet=vendite.reduce((a,b)=>a+b.netto,0);
    const vIva=vendite.reduce((a,b)=>a+b.iva,0);
    const sNet=spese.reduce((a,b)=>a+b.netto,0);
    const sIva=spese.reduce((a,b)=>a+b.iva,0);
    const utile=vNet-sNet, ivaVers=vIva-sIva, saldo=utile+ivaVers;
    return {vendite,spese,vNet,vIva,sNet,sIva,utile,ivaVers,saldo};
  }

  function renderKPI(){
    const {vNet,vIva,sNet,sIva,utile,ivaVers,saldo} = sums();
    $('#v-netto-sum').textContent = fmt(vNet);
    $('#v-iva-sum').textContent   = fmt(vIva);
    $('#s-netto-sum').textContent = fmt(sNet);
    $('#s-iva-sum').textContent   = fmt(sIva);
    $('#utile').textContent       = fmt(utile);
    $('#iva-versare').textContent = fmt(ivaVers);
    $('#saldo').textContent       = fmt(saldo);
  }

  function firstDayOfWeek(d){
    const x = new Date(d); const wd = (x.getDay()+6)%7; // lun=0
    x.setHours(0,0,0,0); x.setDate(x.getDate()-wd); return x;
  }
  function nextDays(d, n){ const x=new Date(d); x.setDate(x.getDate()+n); return x; }
  function firstOfMonth(d){ return new Date(d.getFullYear(), d.getMonth(), 1); }
  function firstOfNextMonth(d){ return new Date(d.getFullYear(), d.getMonth()+1, 1); }
  function firstOfYear(d){ return new Date(d.getFullYear(), 0, 1); }
  function firstOfNextYear(d){ return new Date(d.getFullYear()+1, 0, 1); }

  function sumInRange(list, start, end){
    return list.filter(x=>{ const d=new Date(x.data); return d>=start && d<end; })
               .reduce((a,b)=>a+b.netto,0);
  }

  function renderCharts(){
    // destroy old
    [chSaldo, chWeek, chMonth, chYear].forEach(c=>{ if(c) c.destroy(); });

    const now = new Date();
    const {vendite,spese} = sums();

    // Saldo cumulativo (per tutti i dati filtrati)
    const all = [...vendite.map(v=>({t:v.data, val:+v.netto})),
                 ...spese.map(s=>({t:s.data, val:-s.netto}))];
    all.sort((a,b)=> (a.t||'').localeCompare(b.t||''));
    let cum=0, labels=[], values=[];
    all.forEach(p=>{ cum += p.val; labels.push(p.t||''); values.push(cum); });
    if(labels.length===0){ labels=['']; values=[0]; }

    chSaldo = new Chart($('#chartSaldo').getContext('2d'), {
      type:'line',
      data:{ labels, datasets:[{ label:'Saldo cumulativo', data: values }] },
      options:{ responsive:true, maintainAspectRatio:false, scales:{ y:{ beginAtZero:true } } }
    });

    // Week
    const fw = firstDayOfWeek(now), nw = nextDays(fw,7);
    const vW = sumInRange(vendite, fw, nw);
    const sW = sumInRange(spese, fw, nw);
    chWeek = new Chart($('#chartWeek').getContext('2d'), {
      type:'bar',
      data:{ labels:['Vendite','Spese'],
        datasets:[{ label:'Settimana', data:[vW,sW] }]},
      options:{ responsive:true, maintainAspectRatio:false, scales:{ y:{ beginAtZero:true } } }
    });

    // Month
    const fm = firstOfMonth(now), nm = firstOfNextMonth(now);
    const vM = sumInRange(vendite, fm, nm);
    const sM = sumInRange(spese, fm, nm);
    chMonth = new Chart($('#chartMonth').getContext('2d'), {
      type:'bar',
      data:{ labels:['Vendite','Spese'],
        datasets:[{ label:'Mese', data:[vM,sM] }]},
      options:{ responsive:true, maintainAspectRatio:false, scales:{ y:{ beginAtZero:true } } }
    });

    // Year
    const fy = firstOfYear(now), ny = firstOfNextYear(now);
    const vY = sumInRange(vendite, fy, ny);
    const sY = sumInRange(spese, fy, ny);
    chYear = new Chart($('#chartYear').getContext('2d'), {
      type:'bar',
      data:{ labels:['Vendite','Spese'],
        datasets:[{ label:'Anno', data:[vY,sY] }]},
      options:{ responsive:true, maintainAspectRatio:false, scales:{ y:{ beginAtZero:true } } }
    });
  }

  function renderAll(){
    renderTables();
    renderKPI();
    // disegna grafici solo se tab riepilogo visibile: per sicurezza ridisegno sempre
    renderCharts();
  }

  // ---------- Aggiunta / Eliminazione ----------
  function addItem(type,data,desc,nettoStr,ivaPerc){
    const netto=parseMath(nettoStr)||0; const ivaP=+ivaPerc||0;
    const iva=netto*ivaP/100, tot=netto+iva;
    (state[type]).push({id:Date.now().toString(), data, desc, netto, ivaPerc:ivaP, iva, tot});
    save(); renderAll(); showSnack(type==='vendite' ? 'Vendita aggiunta' : 'Spesa aggiunta');
  }

  // Tabs (indicatori) + Drawer links
  function switchTab(tab){
    $$('.tab-button').forEach(b=>b.classList.toggle('active', b.dataset.tab===tab));
    $$('.tab').forEach(s=> s.classList.toggle('active', s.id===tab));
    if(tab==='riepilogo') renderAll();
    window.scrollTo({top:0, behavior:'smooth'});
    closeDrawer();
  }
  $$('.tab-button').forEach(btn=>btn.addEventListener('click',()=>switchTab(btn.dataset.tab)));
  $$('.drawer-link').forEach(btn=>btn.addEventListener('click',()=>switchTab(btn.dataset.tab)));

  // Form submit
  $('#formVendite').addEventListener('submit',e=>{
    e.preventDefault();
    addItem('vendite',$('#v-data').value,$('#v-desc').value,$('#v-netto').value,$('#v-iva').value);
    e.target.reset();
  });
  $('#formSpese').addEventListener('submit',e=>{
    e.preventDefault();
    addItem('spese',$('#s-data').value,$('#s-desc').value,$('#s-netto').value,$('#s-iva').value);
    e.target.reset();
  });

  // Delete
  document.body.addEventListener('click',e=>{
    const btn=e.target.closest('button[data-id]');
    if(!btn) return;
    const t = btn.dataset.type, id = btn.dataset.id;
    state[t] = state[t].filter(x=>x.id!==id);
    save(); renderAll(); showSnack('Riga eliminata');
  });

  // Backup / Restore
  $('#btnExport').addEventListener('click',()=>{
    const blob=new Blob([JSON.stringify(state,null,2)],{type:'application/json'});
    const a=document.createElement('a');
    a.href=URL.createObjectURL(blob); a.download='backup_contabilita.json'; a.click();
    URL.revokeObjectURL(a.href);
  });
  $('#fileImport').addEventListener('change',e=>{
    const f=e.target.files[0]; if(!f) return;
    const r=new FileReader();
    r.onload=()=>{
      try{
        const d=JSON.parse(r.result);
        state.vendite=d.vendite||[]; state.spese=d.spese||[];
        save(); renderAll(); showSnack('Dati importati');
      }catch{ alert('File non valido'); }
    };
    r.readAsText(f); e.target.value='';
  });
  $('#btnReset').addEventListener('click',()=>{
    if(confirm('Cancellare tutti i dati?')){
      state.vendite=[]; state.spese=[]; save(); renderAll(); showSnack('Dati cancellati');
    }
  });

  // FAB
  $('#fabVendita').addEventListener('click',()=>{ switchTab('vendite'); $('#v-data').focus(); });
  $('#fabSpesa').addEventListener('click',()=>{ switchTab('spese'); $('#s-data').focus(); });

  // CSV
  $('#btnCSV').addEventListener('click', ()=>{
    let csv='Tipo,Data,Descrizione,Netto,IVA%,IVA,Totale\n';
    ['vendite','spese'].forEach(t=>{
      state[t].forEach(r=>{
        csv+=`${t},${r.data},${r.desc},${r.netto},${r.ivaPerc},${r.iva},${r.tot}\n`;
      });
    });
    const blob=new Blob([csv],{type:'text/csv'});
    const a=document.createElement('a');
    a.href=URL.createObjectURL(blob); a.download='contabilita.csv'; a.click();
    URL.revokeObjectURL(a.href);
  });

  // Filtri
  function setFilter(start, end){ filter.start=start; filter.end=end; renderAll(); }
  $('#btnFilter').addEventListener('click', ()=>{
    const s = $('#dateStart').value ? new Date($('#dateStart').value) : null;
    const e = $('#dateEnd').value ? new Date($('#dateEnd').value) : null;
    if(s) s.setHours(0,0,0,0);
    if(e) e.setHours(23,59,59,999);
    setFilter(s,e);
  });
  $('#btnClearFilter').addEventListener('click', ()=>{
    $('#dateStart').value=''; $('#dateEnd').value=''; setFilter(null,null);
  });
  $$('.chip').forEach(b=>{
    b.addEventListener('click', ()=>{
      const now=new Date();
      if(b.dataset.range==='week'){
        const s=firstDayOfWeek(now); const e=nextDays(s,7); setFilter(s,e);
      } else if(b.dataset.range==='month'){
        const s=firstOfMonth(now); const e=firstOfNextMonth(now); setFilter(s,e);
      } else if(b.dataset.range==='year'){
        const s=firstOfYear(now); const e=firstOfNextYear(now); setFilter(s,e);
      }
      // aggiorna datepicker visivamente
      $('#dateStart').value = filter.start ? filter.start.toISOString().slice(0,10) : '';
      $('#dateEnd').value   = filter.end ? filter.end.toISOString().slice(0,10) : '';
    });
  });

  // Avvio
  renderAll();
})();