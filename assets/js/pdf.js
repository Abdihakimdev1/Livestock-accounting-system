/* PDF report: a real .pdf file built without any library (Helvetica, WinAnsi). English / Somali labels. */
const PDF_SO = {'Livestock Accounting Report':'Warbixinta Xisaabaadka Xoolaha','Livestock Accounting System':'Nidaamka Xisaabaadka Xoolaha','Capital summary':'Koobka raasumaalka','Opening capital':'Raasumaalkii hore','Purchases':'Iibsiyo','Sales':'Iib','Expenses':'Kharashyo','Livestock value':'Qiimaha xoolaha','Current capital':'Raasumaalka hadda','Profit & loss':'Faa\'iido & khasaaro','Sales revenue':'Dakhliga iibka','Cost of animals sold':'Kharashka xoolaha la iibiyay','Loss on deaths':'Khasaaraha dhimashada','Operating expenses':'Kharashka hawlgalka','Valuation change':'Isbeddelka qiimaha','Net profit':'Faa\'iido saafi ah','Animal movement':'Dhaqdhaqaaqa xoolaha','Purchased':'La iibsaday','Born':'La dhalay','Sold':'La iibiyay','Died':'Dhintay','Current animals':'Xoolaha hadda','Animals':'Xoolaha','Movement':'Dhaqdhaqaaq','Animal ID':'Animal ID','Type':'Nooc','Gender':'Jinsi','Qty':'Tiro','Bought from':'Laga soo iibiyay','Date':'Taariikh','Purchase':'Iibsi','Value':'Qiimo','Status':'Xaalad','Total':'Wadarta','Reference':'Tixraac','Amount':'Lacag','By':'Qofka','Note':'Faallo','Category':'Qaybta','No records.':'Diiwaan ma jiro.','All records':'Diiwaanka oo dhan','Period':'Muddo','start':'bilow','today':'maanta','User':'Isticmaale','Generated':'La sameeyay','Currency':'Lacagta','Page':'Bogga','of':'ee','Summary figures cover all records, not only the filtered ones.':'Koobku wuxuu qaadayaa diiwaanka oo dhan, ma aha kuwa la shaandheeyay oo keliya.'};
const L = s => (state.lang === 'so' && PDF_SO[s]) || s;
function pdfData(o){
  const inR=d=>(!o.from||(d&&d>=o.from))&&(!o.to||(d&&d<=o.to)),byOk=x=>!o.user||(o.user==='__none'?!x.by:x.by===o.user),plOk=x=>!o.place||x.place===o.place;
  return{animals:state.animals.filter(a=>inR(a.date)&&plOk(a)&&byOk(a)),movement:state.transactions.filter(x=>inR(x.date)&&(!o.type||x.type===o.type)&&plOk(x)&&byOk(x)),expenses:state.transactions.filter(x=>x.type==='EXPENSE'&&inR(x.date)&&byOk(x))}
}
function buildPDF(o){
  const x=totals(),d=pdfData(o),W=595.28,H=841.89,M=42,pages=[];
  const HW=[278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
  const norm=s=>String(s??'').replace(/[‘’‚′]/g,"'").replace(/[“”„]/g,'"').replace(/[–—]/g,'-').replace(/…/g,'...').replace(/[^\x20-\x7e\xa0-\xff]/g,'?');
  const pe=s=>norm(s).replace(/[\\()]/g,'\\$&');
  const tw=(s,size,bold)=>norm(s).split('').reduce((a,c)=>{const k=c.charCodeAt(0);return a+(k>=32&&k<=126?HW[k-32]:556)},0)*size/1000*(bold?1.06:1);
  const fit=(s,w,size,bold)=>{s=norm(s);if(tw(s,size,bold)<=w)return s;while(s.length>1&&tw(s+'...',size,bold)>w)s=s.slice(0,-1);return s+'...'};
  const C={ink:'0.08 0.13 0.10',muted:'0.40 0.47 0.43',line:'0.86 0.89 0.86',deep:'0.06 0.23 0.15',tag:'0.95 0.77 0.19'};
  let ops,y;
  const text=(px,top,s,size,bold,col,align)=>{const w=tw(s,size,bold),X=align==='right'?px-w:align==='center'?px-w/2:px;ops.push(`BT /F${bold?2:1} ${size} Tf ${C[col||'ink']} rg ${X.toFixed(2)} ${(H-top).toFixed(2)} Td (${pe(s)}) Tj ET`)};
  const rule=(top,col,wd)=>ops.push(`${wd||.6} w ${C[col||'line']} RG ${M} ${(H-top).toFixed(2)} m ${W-M} ${(H-top).toFixed(2)} l S`);
  const newPage=()=>{ops=[];pages.push(ops);y=M;if(pages.length>1){text(M,y+8,L('Livestock Accounting Report'),9,false,'muted');rule(y+16);y+=34}};
  const need=h=>{if(y+h>H-M-24)newPage()};
  const pm=n=>`${state.currency} ${Number(n||0).toLocaleString('en-US',{maximumFractionDigits:2})}`;
  const dt=s=>s?`${s} ${dayName(s,true,state.lang)}`:'-';
  const section=(t,note)=>{need(90);y+=30;text(M,y,t,13,true,'deep');y+=8;rule(y,'deep',1);y+=4;if(note){y+=12;text(M,y,note,8.5,false,'muted');y+=2}};
  const kv=rows=>rows.forEach(([k,v,b])=>{need(20);y+=17;text(M,y,k,10,!!b,b?'ink':'muted');text(W-M,y,v,10,!!b,'ink','right');rule(y+5)});
  const table=(cols,rows,total)=>{
    const fs=8.5,head=()=>{need(40);y+=16;let px=M;cols.forEach(c=>{text(c.r?px+c.w-6:px+6,y,c.h,fs,true,'muted',c.r?'right':'left');px+=c.w});rule(y+5,'muted',.8)};
    const cells=(r,bold)=>{let px=M;cols.forEach((c,i)=>{const s=r[i]==null?'':String(r[i]);text(c.r?px+c.w-6:px+6,y,c.r?s:fit(s,c.w-12,fs,bold),fs,bold,'ink',c.r?'right':'left');px+=c.w})};
    head();
    if(!rows.length){y+=18;text(M+6,y,L('No records.'),9,false,'muted');return}
    rows.forEach(r=>{if(y+20>H-M-24){newPage();head()}y+=18;cells(r,false);rule(y+5)});
    if(total){if(y+22>H-M-24){newPage();head()}y+=18;cells(total,true);rule(y+5,'deep',1)}
  };
  const filters=[];if(o.from||o.to)filters.push(`${L('Period')}: ${o.from||L('start')} - ${o.to||L('today')}`);if(o.type)filters.push(`${L('Movement')}: ${o.type}`);if(o.place)filters.push(`${L('Bought from')}: ${o.place}`);if(o.user)filters.push(`${L('User')}: ${o.user==='__none'?'-':o.user}`);
  newPage();
  y=M+14;text(M,y,L('Livestock Accounting Report'),22,true,'deep');
  y+=20;text(M,y,`${L('Generated')} ${todayISO()} ${dayName(todayISO(),true,state.lang)}  |  ${L('Currency')}: ${state.currency}`,10,false,'muted');
  y+=14;text(M,y,filters.length?filters.join('  |  '):L('All records'),10,false,'muted');
  y+=12;ops.push(`${C.tag} rg ${M} ${(H-y-3).toFixed(2)} 48 3 re f`);y+=6;
  const S=o.sections;
  if(S.summary){
    section(L('Capital summary'),filters.length?L('Summary figures cover all records, not only the filtered ones.'):'');
    kv([[L('Opening capital'),pm(state.openingCapital)],[L('Purchases'),pm(x.purchases)],[L('Sales'),pm(x.sales)],[L('Expenses'),pm(x.expenses)],[L('Livestock value'),pm(x.value)],[L('Current capital'),pm(x.currentCapital),1]]);
    section(L('Profit & loss'));
    kv([[L('Sales revenue'),pm(x.sales)],[L('Cost of animals sold'),pm(x.costSold)],[L('Loss on deaths'),pm(x.deathLoss)],[L('Operating expenses'),pm(x.expenses)],[L('Valuation change'),pm(x.valuation)],[L('Net profit'),pm(x.profit),1]]);
    section(L('Animal movement'));
    kv([[L('Purchased'),String(moveCount('PURCHASE'))],[L('Born'),String(moveCount('BIRTH'))],[L('Sold'),String(moveCount('SALE'))],[L('Died'),String(moveCount('DEATH'))],[L('Current animals'),String(x.qty),1]]);
  }
  if(S.animals){
    section(L('Animals'));
    const q=d.animals.reduce((s,a)=>s+a.qty,0),pv=d.animals.reduce((s,a)=>s+a.qty*a.purchasePrice,0),cv=d.animals.reduce((s,a)=>s+a.qty*a.currentValue,0);
    table([{h:L('Animal ID'),w:52},{h:L('Type'),w:42},{h:L('Gender'),w:42},{h:L('Qty'),w:24,r:1},{h:L('Bought from'),w:72},{h:L('Date'),w:82},{h:L('Purchase'),w:82,r:1},{h:L('Value'),w:82,r:1},{h:L('Status'),w:33}],d.animals.map(a=>[a.code,a.type,a.gender,a.qty,a.place||'-',dt(a.date),pm(a.qty*a.purchasePrice),pm(a.qty*a.currentValue),a.status]),d.animals.length?[L('Total'),'','',q,'','',pm(pv),pm(cv),'']:null);
  }
  if(S.movement){
    section(L('Movement'));
    table([{h:L('Date'),w:82},{h:L('Type'),w:54},{h:L('Reference'),w:62},{h:L('Qty'),w:26,r:1},{h:L('Amount'),w:80,r:1},{h:L('Bought from'),w:60},{h:L('By'),w:45},{h:L('Note'),w:102}],d.movement.map(a=>[dt(a.date),a.type,a.ref||'-',a.qty||0,pm(a.amount),a.place||'-',a.by||'-',a.note||'']),o.type&&d.movement.length?[L('Total'),'','',d.movement.reduce((s,a)=>s+(+a.qty||0),0),pm(d.movement.reduce((s,a)=>s+a.amount,0)),'','','']:null);
  }
  if(S.expenses){
    section(L('Expenses'));
    table([{h:L('Date'),w:86},{h:L('Category'),w:80},{h:L('Amount'),w:90,r:1},{h:L('By'),w:60},{h:L('Note'),w:195}],d.expenses.map(a=>[dt(a.date),a.category||'',pm(a.amount),a.by||'-',a.note||'']),d.expenses.length?[L('Total'),'',pm(d.expenses.reduce((s,a)=>s+a.amount,0)),'','']:null);
  }
  pages.forEach((p,i)=>{ops=p;rule(H-M+6);text(M,H-M+20,L('Livestock Accounting System'),8,false,'muted');text(W-M,H-M+20,`${L('Page')} ${i+1} ${L('of')} ${pages.length}`,8,false,'muted','right')});
  const objs=[],add=s=>objs.push(s)&&objs.length;
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add(`<< /Type /Pages /Kids [${pages.map((_,i)=>`${6+i*2} 0 R`).join(' ')}] /Count ${pages.length} >>`);
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  add('<< /Title (Livestock Accounting Report) /Producer (Livestock Accounting System) >>');
  pages.forEach((p,i)=>{const c=p.join('\n');add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${7+i*2} 0 R >>`);add(`<< /Length ${c.length} >>\nstream\n${c}\nendstream`)});
  let out='%PDF-1.4\n',offs=[];
  objs.forEach((ob,i)=>{offs.push(out.length);out+=`${i+1} 0 obj\n${ob}\nendobj\n`});
  const xr=out.length;
  out+=`xref\n0 ${objs.length+1}\n0000000000 65535 f \n${offs.map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')}trailer\n<< /Size ${objs.length+1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xr}\n%%EOF`;
  const bytes=new Uint8Array(out.length);for(let i=0;i<out.length;i++)bytes[i]=out.charCodeAt(i)&255;
  return bytes
}

function exportPDF(o){ download(`livestock-report-${todayISO()}.pdf`, buildPDF(o), 'application/pdf'); }
