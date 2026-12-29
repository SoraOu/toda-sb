/* ===== Payments, violations, associations, dashboard trends =====
   Payments (0010): the encoder (Super Administrator) records each payment. A payment is only the record of
   who paid, the amount, the MTOP No. and the OR No. / date, which also go on the permit.
   Loaded after db.js and BEFORE app.js. Nothing here runs at load time: every function is
   called later by app.js (draw, prof, dash), so app.js globals (data, A, flt, esc, ...) exist by then.
   Payments and violations are written straight to the database (DB.addPayment etc.), not through persist(). */

// Suggestions only: any text can be typed.
const VIO_TYPES=["Overcharging / excess fare","Out of route","Operating with expired franchise","No franchise / colorum","Overloading","Reckless driving","Refusal to convey passenger","No driver's ID or uniform","Unregistered vehicle","Illegal terminal / parking"];
const SAVING="This record is still being saved. Try again in a moment.";
const MSHORT=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

/* ---------- association details (from the associations table) ---------- */
let ASD={};   // name -> {id,name,cat,route,president,contact,officers,note}
function applyAssocs(list){if(!list||!list.length)return;ASD={};A.TODA.length=0;A.PODA.length=0;
list.slice().sort((a,b)=>a.id-b.id).forEach(a=>{ASD[a.name]=a;if(A[a.cat])A[a.cat].push(a.name)})}
function upsertAssoc(a){const prev=Object.values(ASD).find(x=>x.id==a.id);
if(prev&&prev.name!=a.name){delete ASD[prev.name];const L2=A[prev.cat],i=L2.indexOf(prev.name);if(i>=0)L2[i]=a.name;data.forEach(d=>{if(d.assoc==prev.name)d.assoc=a.name})}
else if(!prev&&A[a.cat]&&!A[a.cat].includes(a.name))A[a.cat].push(a.name);
ASD[a.name]=a}

/* ---------- small helpers ---------- */
const openV=r=>(r.vio||[]).filter(v=>!v.void&&!v.settled);
const allPays=()=>data.flatMap(h=>(h.pay||[]).map(p=>[h,p]));
const allVios=()=>data.flatMap(h=>(h.vio||[]).map(v=>[h,v]));
const sumP=rows=>rows.reduce((t,x)=>t+(x[1].void?0:x[1].amount),0);
const amtOK=v=>/^\d{1,10}(?:\.\d{1,2})?$/.test(v);
function busyBtn(id,on){const b=g$(id);if(b){b.disabled=on;if(on){b.dataset.t=b.textContent;b.textContent="Saving…"}else if(b.dataset.t)b.textContent=b.dataset.t}}
function needSaved(r){if(!r._db){toast(SAVING);return false}return true}
function vioState(v){return v.void?`<span class="pill Cancelled">Voided</span>`:v.settled?`<span class="pill Active">Settled</span>`:`<span class="pill Expired">Open</span>`}
function vioTag(r){const n=openV(r).length;return n?` <small class="vtag">(${n} open violation${n>1?"s":""})</small>`:""}

/* Column chart: one series, months on x. Hover or focus a column for its value. Table view below. */
function cols(title,rows,fmt){const mx=Math.max(0,...rows.map(r=>r[1]));if(!mx)return `<section class="panel sec"><div class="sh"><h3>${title}</h3></div><p class="hint">Nothing recorded in this period yet.</p></section>`;
const pk=rows.findIndex(r=>r[1]==mx);
return `<section class="panel sec"><div class="sh"><h3>${title}</h3></div><div class="colc" role="img" aria-label="${esc(title)}">${rows.map((r,i)=>`<div class="colb" tabindex="0" data-tip="${esc(r[2]+": "+fmt(r[1]))}">${i==pk?`<b>${esc(fmt(r[1]))}</b>`:""}<i style="height:${r[1]/mx*100}%"></i></div>`).join("")}</div>
<div class="coll">${rows.map(r=>`<span>${esc(r[0])}</span>`).join("")}</div>
<details class="tv noprint"><summary>Show table</summary><table class="rt"><tr><th>Month</th><th>Value</th></tr>${rows.map(r=>`<tr><td>${esc(r[2])}</td><td>${esc(fmt(r[1]))}</td></tr>`).join("")}</table></details></section>`}
/* Summary card used on every page: icon, label, then the number. tone "gold" alternates the icon colour; attr adds click handlers. */
function stat(ic,label,val,tone,attr){return `<div class="card stt${attr?" lk":""}"${attr?" "+attr:""}><span class="kb noprint ${tone||""}" aria-hidden="true">${mtIcon(ic)}</span><span class="stx">${label}<b>${val}</b></span></div>`}
/* Small running-total line in a dashboard card (decoration: the card already shows the number). */
function spark(v,tone){const mx=Math.max(...v),mn=Math.min(...v),d=mx-mn||1,p=v.map((y,i)=>(i/(v.length-1)*100).toFixed(1)+","+(26-(y-mn)/d*20).toFixed(1)).join(" ");
return `<svg class="spk ${tone}" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><polygon points="0,30 ${p} 100,30"/><polyline points="${p}"/></svg>`}
/* Line chart: months on x, one shared scale, up to two series [name, perMonth rows, "a"|"b"]. Hover or focus a month for its values. Table view below. */
function lines(title,sub,ser){const n=ser[0][1].length,mx=Math.max(...ser.flatMap(s=>s[1].map(r=>r[1]))),st=Math.max(1,Math.ceil(mx/3)),top=st*3,X=i=>(i+.5)/n*100,Y=v=>v/top*100;
const lg=`<div class="lg inl">${ser.map(s=>`<span><i class="s${s[2]}"></i>${s[0]}</span>`).join("")}</div>`;
return `<section class="panel sec"><div class="sh"><h3>${mtIcon("trending-up")}${title}</h3>${lg}</div>${mx?`<p class="lcs">${sub}, last 12 months</p><div class="lc" role="group" aria-label="${esc(title+": "+sub)}"><div class="lcy" aria-hidden="true">${[3,2,1,0].map(k=>`<span>${k*st}</span>`).join("")}</div><div class="lcp"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${[0,1,2,3].map(k=>`<line x1="0" x2="100" y1="${k/3*100}" y2="${k/3*100}"/>`).join("")}${ser.map(s=>{const p=s[1].map((r,i)=>X(i).toFixed(2)+","+(100-Y(r[1])).toFixed(2)).join(" ");return `<polygon class="s${s[2]}" points="${X(0)},100 ${p} ${X(n-1)},100"/><polyline class="s${s[2]}" points="${p}"/>`}).join("")}</svg>
${ser[0][1].map((r,i)=>`<div class="lcx" tabindex="0" role="img" aria-label="${esc(r[2]+": "+ser.map(s=>s[0]+" "+s[1][i][1]).join(", "))}">${ser.map(s=>`<i class="s${s[2]}" style="bottom:${Y(s[1][i][1])}%"></i>`).join("")}<span class="lct"><b>${esc(r[2])}</b>${ser.map(s=>`<span><i class="s${s[2]}"></i>${s[0]} <b>${s[1][i][1]}</b></span>`).join("")}</span></div>`).join("")}</div></div>
<div class="coll lcm">${ser[0][1].map(r=>`<span>${esc(r[0])}</span>`).join("")}</div>
<details class="tv noprint"><summary>Show table</summary><table class="rt"><tr><th>Month</th>${ser.map(s=>`<th>${s[0]}</th>`).join("")}</tr>${ser[0][1].map((r,i)=>`<tr><td data-label="Month">${esc(r[2])}</td>${ser.map(s=>`<td data-label="${s[0]}">${s[1][i][1]}</td>`).join("")}</tr>`).join("")}</table></details>`:`<p class="hint">Nothing recorded in this period yet.</p>`}</section>`}
function last12(){const t=new Date(iso(0)),o=[];for(let i=11;i>=0;i--){const d=new Date(t.getFullYear(),t.getMonth()-i,1);o.push([d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0"),d])}return o}
function perMonth(dates,vals){return last12().map(([k,d])=>{let v=0;dates.forEach((x,i)=>{if(x&&x.slice(0,7)==k)v+=vals?vals[i]:1});return [MSHORT[d.getMonth()],v,MSHORT[d.getMonth()]+" "+d.getFullYear()]})}

/* ---------- dashboard ---------- */
function dashCards(){if(!isAdm())return[];const m=iso(0).slice(0,7),ov=allVios().filter(([h,v])=>!h.arch&&!v.void&&!v.settled);
// same shape as the dashboard KPI cards: [label, value, page, filters, icon, tone, description]
return [["Collected this month",amountDisplay(sumP(allPays().filter(([h,p])=>p.on.slice(0,7)==m))),"Payments",{},"wallet","ok","Valid receipts"],["Open violations",ov.length,"Violations",{},"triangle-alert",ov.length?"bad":"","Block renewal until settled"]]}
function dashTrends(){if(!isAdm())return "";const P=allPays().filter(x=>!x[1].void),R=data.flatMap(h=>(h.hist||[]).map(e=>e.at)),Vv=allVios().filter(x=>!x[1].void);
return `<h3 class="sech">Trends (last 12 months)</h3><div class="grid3">${cols("Collections per month",perMonth(P.map(x=>x[1].on),P.map(x=>x[1].amount)),amountDisplay)}${cols("Renewals per month",perMonth(R),String)}${cols("Violations recorded per month",perMonth(Vv.map(x=>x[1].on)),String)}</div>`}

/* ---------- profile: payments and violations sections (tabs on the holder page) ---------- */
function paySec(r){if(!isAdm())return "";const dr=r.cls=="Driver",can=!r.arch,ps=r.pay||[];if(dr&&!ps.length)return "";const tot=sumP(ps.map(p=>[r,p]));
return `<section><h3>Payments</h3>${can&&!dr?rcOpen(r)?`<div class="note noprint"><b>Receipt on the franchise record:</b> OR No. ${esc(r.or)} · ${esc(r.ordate)} · ${amountDisplay(r.amount)} · ${esc(rcPayer(r))}. It is not in the payments yet.<div class="tools" style="margin:10px 0 0"><button class="btn" id="rcgo" onclick="rcOne(${r.id})">Add this payment</button><button class="btn alt" onclick="pa(${r.id},'pay')">Record a different payment</button></div></div>`:`<div class="tools noprint"><button class="btn alt" onclick="pa(${r.id},'pay')">+ Record payment</button></div><p class="hint noprint">${rcMiss(r).length?`Missing on the franchise record: <b>${rcMiss(r).join(", ")}</b>. Fill it in with Edit and the payment is added automatically.`:"Correcting the OR No., OR date issued or Amount on the holder updates this payment. A new OR No. dated in another year is added as a new payment. For a second receipt in the same year, use + Record payment."}</p>`:""}${ps.length?`<div class="tw"><table class="rt"><tr><th>Date paid</th><th>OR No.</th><th>Paid by</th><th>MTOP No.</th><th>Amount</th><th></th></tr>${ps.map(p=>`<tr class="${p.void?"voided":""}"><td data-label="Date paid">${esc(p.on)}</td><td data-label="OR No.">${esc(p.or)}</td><td data-label="Paid by">${esc(p.payer||r.name)}${p.purpose?` <small>· ${esc(p.purpose)}</small>`:""}</td><td data-label="MTOP No.">${esc(p.mtop||r.mtop)||"—"}</td><td data-label="Amount">${amountDisplay(p.amount)}</td><td data-label="">${p.void?`<small>Voided ${esc(p.void)}: ${esc(p.voidWhy)}</small>`:can?`<button class="btn alt sm noprint" onclick="pa(${r.id},'editp:${p._id}')">Edit</button> <button class="btn alt sm noprint" onclick="pa(${r.id},'voidp:${p._id}')">Void</button>`:""}</td></tr>`).join("")}</table></div><p class="hint">Total paid (voided excluded): <b>${amountDisplay(tot)}</b>. Official receipts are issued by the cashier.</p>`:`<p class="hint">No payments recorded.</p>`}</section>`}
function vioSec(r){if(!isAdm())return "";const dr=r.cls=="Driver",can=!r.arch,vs=r.vio||[],ov=openV(r).length;
return `<section><h3>Violations${ov?` <small class="vtag">(${ov} open)</small>`:""}</h3>${can?`<div class="tools noprint"><button class="btn" onclick="pa(${r.id},'vio')">+ Record violation</button></div>`:""}${vs.length?`<div class="tw"><table class="rt"><tr><th>Date</th><th>Violation</th><th>Ticket No.</th><th>Fine</th><th>Status</th><th></th></tr>${vs.map(v=>`<tr class="${v.void?"voided":""}"><td data-label="Date">${esc(v.on)}</td><td data-label="Violation" style="white-space:normal">${esc(v.what)}${v.place?` <small>· ${esc(v.place)}</small>`:""}${v.note?` <small>· ${esc(v.note)}</small>`:""}</td><td data-label="Ticket No.">${esc(v.ticket)||"—"}</td><td data-label="Fine">${v.fine?amountDisplay(v.fine):"—"}</td><td data-label="Status">${vioState(v)}${v.settled&&!v.void?` <small>${esc(v.settled)}</small>`:""}${v.void?` <small>${esc(v.voidWhy)}</small>`:""}</td><td data-label="">${can&&!v.void?`${v.settled?"":`<button class="btn alt sm noprint" onclick="pa(${r.id},'settle:${v._id}')">Settle</button> `}<button class="btn alt sm noprint" onclick="pa(${r.id},'voidv:${v._id}')">Void</button>`:""}</td></tr>`).join("")}</table></div>`:`<p class="hint">No violations recorded.</p>`}${!dr?`<p class="hint">Open violations block renewal until they are settled or voided.</p>`:""}</section>`}
function extraSec(r){return paySec(r)+vioSec(r)}

function xPanel(r,act){if(!act||!isAdm())return "";const [k,sid]=String(act).split(":"),id=+sid;
if(k=="renew"){const n=openV(r).length;return n?`<div class="note act noprint"><b>Cannot renew yet.</b> This holder has ${n} open violation${n>1?"s":""}. Settle or void ${n>1?"them":"it"} first on the Violations tab.<br><button class="btn alt" onclick="pa(${r.id},null)">OK</button></div>`:""}
if(k=="pay")return payPanel(r);
if(k=="vio")return vioPanel(r);
const v=(r.vio||[]).find(x=>x._id==id),p=(r.pay||[]).find(x=>x._id==id);
if(k=="settle"&&v&&!v.settled&&!v.void)return settlePanel(r,v);
if(k=="voidv"&&v&&!v.void)return voidPanel(r,"v",v);
if(k=="editp"&&p&&!p.void&&!r.arch)return editPanel(r,p);
if(k=="voidp"&&p&&!p.void)return voidPanel(r,"p",p);
return ""}
function payPanel(r){const nw=!rcMiss(r).length&&!(r.pay||[]).some(p=>!p.void&&lc(p.or)==lc(r.or)),later=!r.ordate||iso(0)>=r.ordate;
return `<div class="note act noprint"><b>Record a payment</b> <span class="hint" style="margin:0">Filled in from the franchise record. Check it against the official receipt.</span><div class="f" style="margin-top:6px"><label>Paid by*<input id="ppay" value="${esc(nw?rcPayer(r):r.name)}" autocomplete="off"></label><label>Amount (₱)*<input id="pamt" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0.00" value="${esc(r.amount)}"></label><label>MTOP No.<input id="pmtop" value="${esc(r.mtop)}" readonly title="From the holder's record"></label><label>OR No.*<input id="por" autocomplete="off" value="${nw?esc(r.or):""}"></label><label>Date paid*<input type="date" id="pon" value="${nw?r.ordate:iso(0)}"></label></div>
<p class="hint">${later?"The OR No., date and amount printed on the permit are replaced with this payment.":"This holder's permit already shows a newer receipt ("+esc(r.ordate)+"). A payment dated earlier is recorded without changing the permit."}</p>
<button class="btn" id="pgo" onclick="doPay(${r.id})">Save payment</button><button class="btn alt" onclick="pa(${r.id},null)">Cancel</button></div>`}
function editPanel(r,p){const f=p.purpose=="Violation fine",cur=!f&&lc(p.or)==lc(r.or);
return `<div class="note act noprint"><b>Edit payment OR No. ${esc(p.or)}</b><div class="f" style="margin-top:6px"><label>Paid by*<input id="ppay" value="${esc(p.payer||r.name)}" autocomplete="off"></label><label>Amount (₱)*<input id="pamt" type="number" min="0" step="0.01" inputmode="decimal" value="${p.amount.toFixed(2)}" ${f?`readonly title="Set by the violation's fine"`:""}></label><label>MTOP No.<input id="pmtop" value="${esc(p.mtop||r.mtop)}" autocomplete="off"></label><label>OR No.*<input id="por" autocomplete="off" value="${esc(p.or)}"></label><label>Date paid*<input type="date" id="pon" value="${esc(p.on)}"></label></div>
<p class="hint">${cur?"This is the receipt on the permit, so its OR No., date and amount change there too. ":""}The Activity Log keeps the old and new values.</p>
<button class="btn" id="pgo" onclick="doEditPay(${r.id},${p._id})">Save changes</button><button class="btn alt" onclick="pa(${r.id},null)">Cancel</button></div>`}
function vioPanel(r){return `<div class="note act noprint"><b>Record a violation</b><div class="f" style="margin-top:6px"><label>Date committed*<input type="date" id="von" value="${iso(0)}"></label><label>Violation*<input id="vwhat" list="vlist" placeholder="Choose or type"></label><label>Place<input id="vplace"></label><label>Ticket / citation No.<input id="vticket"></label><label>Fine (₱)<input id="vfine" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0.00"></label><label>Remarks<input id="vnote"></label></div>
<datalist id="vlist">${VIO_TYPES.map(x=>`<option value="${esc(x)}">`).join("")}</datalist>
<button class="btn" id="vgo" onclick="doVio(${r.id})">Save violation</button><button class="btn alt" onclick="pa(${r.id},null)">Cancel</button></div>`}
function settlePanel(r,v){return `<div class="note act noprint"><b>Settle violation:</b> ${esc(v.what)} (${esc(v.on)})<div class="f" style="margin-top:6px"><label>Date settled*<input type="date" id="son" value="${iso(0)}"></label>${v.fine?`<label>OR No. for the ${amountDisplay(v.fine)} fine*<input id="sor"></label>`:""}</div>${v.fine?`<p class="hint">A ${amountDisplay(v.fine)} "Violation fine" payment will be added to this holder's payments.</p>`:""}
<button class="btn" id="sgo" onclick="doSettle(${r.id},${v._id})">Confirm settled</button><button class="btn alt" onclick="pa(${r.id},null)">Cancel</button></div>`}
function voidPanel(r,k,x){const what=k=="p"?`payment OR ${esc(x.or)} (${amountDisplay(x.amount)}, paid by ${esc(x.payer||r.name)})`:`violation "${esc(x.what)}"`;
return `<div class="note act noprint"><b>Void ${what}?</b> It stays on record, marked voided, and no longer counts in totals. This cannot be undone.<div class="f" style="margin-top:6px"><label>Reason*<input id="xwhy" placeholder="e.g. wrong holder, encoding error"></label></div>
<button class="btn" id="xgo" onclick="doVoid(${r.id},'${k}',${x._id})">Confirm void</button><button class="btn alt" onclick="pa(${r.id},null)">Cancel</button></div>`}

/* ---------- payments taken from the franchise record ----------
   The holder's OR No., OR date issued and amount are the receipt. When all three are there and that OR No. is not in the
   holder's payments yet, saving the holder adds the payment. Correcting the receipt on the holder updates that same payment.
   Only a new OR No. dated in another year (a renewal) becomes a new payment, so last year's collection stays.
   A voided payment is never added back by itself, and an OR No. already used by another holder is left for the encoder to check. */
const rcMiss=r=>[["OR No.",(r.or||"").trim()],["OR date issued",r.ordate&&r.ordate<=iso(0)],["Amount",amtOK(String(r.amount||""))&&Number(r.amount)>0]].filter(x=>!x[1]).map(x=>x[0]);
const rcSame=r=>(r.pay||[]).find(p=>lc(p.or)==lc(r.or));
const rcOpen=r=>r.cls!="Driver"&&!r.arch&&!rcMiss(r).length&&!rcSame(r);
const rcDup=r=>allPays().find(([h,p])=>h!==r&&!p.void&&lc(p.or)==lc(r.or));
const rcBusy=new Set();let rcRun="";
// the payer is whoever held the franchise on the receipt date, even if it was transferred later
const rcPayer=r=>{const t=(r.tr||[]).filter(x=>x.date>r.ordate).pop();return t?t.fromName:r.name};
async function rcAdd(r){if(rcBusy.has(r))return false;rcBusy.add(r);
try{const payer=rcPayer(r),orn=r.or.trim();await DB.addPayment(r,{on:r.ordate,or:orn,amount:Number(r.amount),payer,mtop:r.mtop});
L("Recorded payment for "+r.name+": "+amountDisplay(r.amount)+" (OR "+orn+(r.mtop?", MTOP "+r.mtop:"")+") from the franchise record");return true}finally{rcBusy.delete(r)}}
const rcDraw=()=>{if(!document.querySelector("main [data-hold]"))draw()};   // keep an open form
// the payment that belongs to the receipt the holder had before this save; null when this save is a new receipt
const rcPrev=(r,b)=>{const p=b&&b.or&&(r.pay||[]).find(p=>!p.void&&p.purpose!="Violation fine"&&lc(p.or)==lc(b.or));
return p&&!(r.or&&lc(r.or)!=lc(b.or)&&r.ordate&&r.ordate.slice(0,4)!=p.on.slice(0,4))?p:null};
// copies to the payment only what was changed in this save
async function rcFix(r,b,p){const ch=k=>String(r[k]||"").trim()!=String(b[k]||"").trim(),am=Number(r.amount)!=Number(b.amount);
const v={on:ch("ordate")?r.ordate:p.on,or:ch("or")?r.or.trim():p.or,amount:am?Number(r.amount):p.amount,payer:ch("name")&&lc(p.payer||b.name)==lc(b.name)?r.name:p.payer,mtop:ch("mtop")&&p.mtop==b.mtop?r.mtop:p.mtop};
if(["on","or","amount","payer","mtop"].every(k=>v[k]==p[k]))return;
const ms=rcMiss(r);if(ms.length&&(ch("or")||ch("ordate")||am))return toast("Saved. Payment not changed. Missing or not valid: "+ms.join(", ")+".");
const d=lc(v.or)!=lc(p.or)&&allPays().find(([h,x])=>x!==p&&!x.void&&lc(x.or)==lc(v.or));if(d)return toast("Saved. Payment not changed: OR "+v.or+" is already recorded for "+d[0].name+".");
await DB.flush();if(g$("dberr")||p.void)return;
try{await DB.editPayment(p,v);rcDraw();toast("Saved. Payment updated: "+amountDisplay(p.amount)+" (OR "+p.or+").")}catch(e){toast("Holder saved, but the payment was not changed: "+e.message)}}
async function autoPay(r,b){if(!r||!isAdm()||!window.DB||r.cls=="Driver")return;
const pv=rcPrev(r,b);if(pv)return rcFix(r,b,pv);
if(!rcOpen(r))return;const d=rcDup(r);if(d)return toast("Saved. Payment not added: OR "+r.or+" is already recorded for "+d[0].name+".");
await DB.flush();if(!r._db||g$("dberr")||!rcOpen(r))return;   // the holder itself was not saved: no payment
try{if(await rcAdd(r)){rcDraw();toast("Saved. Payment of "+amountDisplay(r.amount)+" (OR "+r.or+") added.")}}catch(e){toast("Holder saved, but the payment was not: "+e.message)}}
async function rcOne(id){const r=data.find(x=>x.id==id);if(!r||!isAdm()||!needSaved(r)||!rcOpen(r))return;
const d=rcDup(r);if(d&&!confirm("OR "+r.or+" is already recorded for "+d[0].name+". Record it again?"))return;
busyBtn("rcgo",true);try{if(await rcAdd(r)){draw();toast("Payment added")}}catch(e){busyBtn("rcgo",false);toast("Not saved: "+e.message)}}
const rcTodo=()=>{const used=new Set(allPays().filter(x=>!x[1].void).map(x=>lc(x[1].or)));return FR().filter(r=>r._db&&rcOpen(r)&&!used.has(lc(r.or)))};
async function rcAll(){if(!isAdm()||rcRun)return;const t=rcTodo();if(!t.length)return;
if(!confirm("Add "+t.length+" payment"+(t.length>1?"s":"")+" totalling "+amountDisplay(t.reduce((a,r)=>a+Number(r.amount),0))+" from the franchise records? They can be edited or voided afterwards, but not deleted."))return;
let n=0;try{for(const r of t){rcRun="Adding "+(n+1)+" of "+t.length+"…";const b=g$("rcall");if(b){b.disabled=true;b.textContent=rcRun}if(rcOpen(r)&&!rcDup(r)&&await rcAdd(r))n++}
rcRun="";rcDraw();toast(n+" payment"+(n==1?"":"s")+" added")}catch(e){rcRun="";rcDraw();toast("Stopped after "+n+" of "+t.length+": "+e.message)}}

/* ---------- profile actions ---------- */
// reads and checks the payment form (new or edit); null when something is wrong. self = the payment being edited
function payForm(self){const on=g$("pon").value,orn=g$("por").value.trim(),amt=g$("pamt").value.trim(),payer=g$("ppay").value.trim();
if(!payer)return toast("Enter who paid.");if(!amtOK(amt))return toast("Amount must be a number with up to 2 decimal places.");
if(!orn)return toast("Enter the OR number from the official receipt.");if(!on)return toast("Enter the date paid.");if(on>iso(0))return toast("The date paid cannot be in the future.");
const dup=(!self||lc(self.or)!=lc(orn))&&allPays().find(([h,p])=>p!==self&&!p.void&&lc(p.or)==lc(orn));
if(dup&&!confirm("OR "+orn+" is already recorded for "+dup[0].name+". "+(self?"Use it here too?":"Record it again?")))return;
return {on,orn,amt,payer}}
async function doEditPay(id,pid){const r=data.find(x=>x.id==id),p=r&&(r.pay||[]).find(x=>x._id==pid);if(!p||p.void||!isAdm()||r.arch||!needSaved(r))return;
const v=payForm(p);if(!v)return;const cur=p.purpose!="Violation fine"&&lc(p.or)==lc(r.or),was=p.or;busyBtn("pgo",true);
try{await DB.editPayment(p,{on:v.on,or:v.orn,amount:Number(v.amt),payer:v.payer,mtop:g$("pmtop").value.trim()});
if(cur){r.or=v.orn;r.ordate=v.on;r.amount=Number(v.amt).toFixed(2)}   // the permit prints the holder's receipt
L("Edited payment OR "+was+" for "+r.name+": "+amountDisplay(v.amt)+" (OR "+v.orn+", "+v.on+")");PA=null;draw();prof(id,"payments");toast("Payment updated")}
catch(e){busyBtn("pgo",false);toast("Not saved: "+e.message)}}
async function doPay(id){const r=data.find(x=>x.id==id);if(!r||!isAdm()||r.arch||!needSaved(r))return;
const f=payForm();if(!f)return;const {on,orn,amt,payer}=f;
busyBtn("pgo",true);
try{await DB.addPayment(r,{on,or:orn,amount:Number(amt),payer,mtop:r.mtop});
if(!r.ordate||on>=r.ordate){r.or=orn;r.ordate=on;r.amount=Number(amt).toFixed(2)}
L("Recorded payment for "+r.name+": "+amountDisplay(amt)+" (OR "+orn+(r.mtop?", MTOP "+r.mtop:"")+")"+(lc(payer)!=lc(r.name)?", paid by "+payer:""));PA=null;draw();prof(id,"payments");toast("Payment recorded")}
catch(e){busyBtn("pgo",false);toast("Not saved: "+e.message)}}
async function doVio(id){const r=data.find(x=>x.id==id);if(!r||!isAdm()||r.arch||!needSaved(r))return;
const on=g$("von").value,what=g$("vwhat").value.trim(),place=g$("vplace").value.trim(),ticket=g$("vticket").value.trim(),fine=g$("vfine").value.trim()||"0",nt=g$("vnote").value.trim();
if(!on)return toast("Enter the date of the violation.");if(!what)return toast("Enter the violation.");
if(on>iso(0))return toast("The date cannot be in the future.");
if(!amtOK(fine))return toast("Fine must be a number with up to 2 decimal places.");
busyBtn("vgo",true);
try{await DB.addViolation(r,{on,what,place,ticket,fine:Number(fine),note:nt});
L("Recorded violation for "+r.name+": "+what);PA=null;draw();prof(id);toast("Violation recorded")}
catch(e){busyBtn("vgo",false);toast("Not saved: "+e.message)}}
async function doSettle(id,vid){const r=data.find(x=>x.id==id),v=r&&(r.vio||[]).find(x=>x._id==vid);if(!v||!isAdm()||!needSaved(r))return;
const on=g$("son").value,orn=v.fine?g$("sor").value.trim():"";
if(!on)return toast("Enter the date settled.");if(v.fine&&!orn)return toast("Enter the OR number for the fine.");
busyBtn("sgo",true);
try{await DB.settleViolation(r,v,on,v.fine?{on,or:orn,purpose:"Violation fine",amount:v.fine,year:+on.slice(0,4),note:"Violation: "+v.what}:null);
L("Settled violation for "+r.name+": "+v.what);PA=null;draw();prof(id);toast("Violation settled")}
catch(e){busyBtn("sgo",false);toast("Not saved: "+e.message)}}
async function doVoid(id,k,xid){const r=data.find(x=>x.id==id);if(!r||!isAdm()||!needSaved(r))return;
const x=(k=="p"?r.pay:r.vio||[]).find(e=>e._id==xid),why=g$("xwhy").value.trim();if(!x)return;if(!why)return toast("Enter the reason for voiding.");
busyBtn("xgo",true);
try{if(k=="p")await DB.voidPayment(r,x,why);else await DB.voidViolation(r,x,why);
L("Voided "+(k=="p"?"payment OR "+x.or:"violation")+" for "+r.name+": "+why);PA=null;draw();prof(id);toast("Voided")}
catch(e){busyBtn("xgo",false);toast("Not saved: "+e.message)}}

/* ---------- Payments page ---------- */
function payData(){const cy=+iso(0).slice(0,4),y=+(flt.y||cy),q=lc(flt.q),all=allPays();
const years=[...new Set(all.map(x=>+x[1].on.slice(0,4)).concat([cy,y]))].sort((a,b)=>b-a);
const base=all.filter(([h,p])=>+p.on.slice(0,4)==y&&(!flt.assoc||h.assoc==flt.assoc)&&(!q||lc([h.name,p.payer,p.or,p.mtop||h.mtop].join(" ")).includes(q)));
const rows=base.filter(([h,p])=>(!flt.pm||+p.on.slice(5,7)==+flt.pm)&&(flt.vv||!p.void)).sort((a,b)=>b[1].on.localeCompare(a[1].on)||b[1]._id-a[1]._id);
const paid=new Set(all.filter(([h,p])=>!p.void&&+p.on.slice(0,4)==y).map(x=>x[0].id));
const unpaid=FR().filter(r=>r.status!="Cancelled"&&r.exp&&+r.exp.slice(0,4)>=y&&(!r.issued||+r.issued.slice(0,4)<=y)&&(!flt.assoc||r.assoc==flt.assoc)&&!paid.has(r.id)).sort((a,b)=>a.assoc.localeCompare(b.assoc)||a.name.localeCompare(b.name));
return {y,years,base,rows,unpaid}}
function pays(){if(!isAdm())return `<h2>Payments</h2><p>Available to administrators only.</p>`;
const todo=rcTodo().length,{y,years,base,rows,unpaid}=payData(),live=rows.filter(x=>!x[1].void),cap=300;
const month=MSHORT.map((m,i)=>[m,base.filter(([h,p])=>!p.void&&+p.on.slice(5,7)==i+1).reduce((t,x)=>t+x[1].amount,0),m+" "+y]);
const grp={};live.forEach(([h,p])=>{grp[h.assoc]=grp[h.assoc]||[0,0];grp[h.assoc][0]++;grp[h.assoc][1]+=p.amount});const byA=Object.entries(grp).sort((a,b)=>b[1][1]-a[1][1]);
const sel=(v,list,lbl,set)=>`<select onchange="${set}=this.value;draw()"><option value="">${lbl}</option>${list.map(o=>`<option value="${esc(o[0])}" ${String(o[0])==String(v)?"selected":""}>${esc(o[1])}</option>`).join("")}</select>`;
return `<div class="rpt"><h2>Payments</h2><p class="hint">Who paid, how much, and the MTOP No. and OR No. from the official receipt, taken from each holder's franchise record. Saving a holder with an OR No., OR date issued and Amount adds the payment automatically. Voided entries are kept but left out of totals.</p>
<div class="tools noprint"><input placeholder="Search payer, holder, OR or MTOP no." value="${esc(flt.q)}" oninput="flt.q=this.value;redraw()" id="q">
<select onchange="flt.y=this.value;draw()">${years.map(v=>`<option ${v==y?"selected":""}>${v}</option>`).join("")}</select>
${sel(flt.pm,MSHORT.map((m,i)=>[i+1,m]),"Whole year","flt.pm")}${sel(flt.assoc,[...A.TODA,...A.PODA].map(a=>[a,a]),"All associations","flt.assoc")}
<label class="chk"><input type="checkbox" ${flt.vv?"checked":""} onchange="flt.vv=this.checked;draw()"> Show voided</label>
<button class="btn alt" onclick="payCsv('rows')">Export CSV</button><button class="btn alt" onclick="L('Printed payments report');print()">Print</button></div>
${todo||rcRun?`<div class="note noprint"><b>${todo}</b> holder${todo==1?" has":"s have"} a complete receipt on the franchise record that is not in Payments yet (any year).<div class="tools" style="margin:10px 0 0"><button class="btn" id="rcall" onclick="rcAll()" ${rcRun?"disabled":""}>${rcRun||`Add ${todo} payment${todo==1?"":"s"}`}</button></div></div>`:""}
<div class="rhead"><b>MUNICIPALITY OF MOGPOG</b><br>Payments Record · ${flt.pm?MSHORT[flt.pm-1]+" ":""}${y}${flt.assoc?" · "+esc(flt.assoc):""}</div>
<div class="cards sts">${stat("wallet","Total paid",amountDisplay(sumP(live)))}${stat("file-text","Payments",live.length,"gold")}${stat("clock",`No payment recorded for ${y}`,unpaid.length)}</div>
${cols("Payments per month, "+y,month,amountDisplay)}
<div class="panel"><h3>By association</h3><div class="tw"><table class="rt"><tr><th>Association</th><th>Payments</th><th>Amount</th></tr>${byA.map(([g,v])=>`<tr><td data-label="Association">${esc(g)}</td><td data-label="Payments">${v[0]}</td><td data-label="Amount">${amountDisplay(v[1])}</td></tr>`).join("")||`<tr><td colspan="3">None</td></tr>`}<tr class="tot"><td>Total</td><td>${live.length}</td><td>${amountDisplay(sumP(live))}</td></tr></table></div></div>
<div class="panel"><h3>Payments (${rows.length})</h3><div class="tw"><table class="rt"><tr><th>Date paid</th><th>OR No.</th><th>Paid by</th><th>Holder</th><th>MTOP No.</th><th>Association</th><th>Amount</th><th>Status</th></tr>${rows.slice(0,cap).map(([h,p])=>`<tr class="${p.void?"voided":""}"><td data-label="Date paid">${esc(p.on)}</td><td data-label="OR No.">${esc(p.or)}</td><td data-label="Paid by">${esc(p.payer||h.name)}</td><td data-label="Holder"><a onclick="prof(${h.id},'payments')">${esc(h.name)}</a></td><td data-label="MTOP No.">${mtT({mtop:p.mtop||h.mtop,cat:h.cat})||"—"}</td><td data-label="Association">${esc(h.assoc)}</td><td data-label="Amount">${amountDisplay(p.amount)}</td><td data-label="Status">${p.void?"Voided":"Valid"}</td></tr>`).join("")||`<tr><td colspan="8">No payments match these filters.</td></tr>`}</table></div>${rows.length>cap?`<p class="hint">Showing the first ${cap} of ${rows.length}. Export CSV for the full list.</p>`:""}</div>
<div class="panel"><h3>No payment recorded for ${y} (${unpaid.length})</h3><p class="hint" style="margin:0 0 8px">Operators whose franchise is valid in ${y} with no payment dated ${y}. Cancelled and archived holders are left out. Payments made before this feature was added show here until they are recorded.</p><div class="tools noprint"><button class="btn alt" onclick="payCsv('unpaid')">Export CSV</button></div>
<div class="tw"><table class="rt"><tr><th>Holder</th><th>Association</th><th>MTOP No.</th><th>Expires</th><th>Status</th></tr>${unpaid.slice(0,cap).map(r=>`<tr><td data-label="Holder"><a onclick="prof(${r.id},'payments')">${esc(r.name)}</a></td><td data-label="Association">${esc(r.assoc)}</td><td data-label="MTOP No.">${mtT(r)}</td><td data-label="Expires">${esc(r.exp)}</td><td data-label="Status">${pill(eff(r))}</td></tr>`).join("")||`<tr><td colspan="5">Everyone has a payment recorded.</td></tr>`}</table></div>${unpaid.length>cap?`<p class="hint">Showing the first ${cap} of ${unpaid.length}. Export CSV for the full list.</p>`:""}</div>
<div class="sig"><div>Prepared by</div><div>Noted by</div></div></div>`}
function payCsv(k){if(!isAdm())return;const {y,rows,unpaid}=payData();let head,body;
if(k=="rows"){head=["Date paid","OR No.","Paid by","Holder","MTOP No.","Type","Association","Amount","Status","Void reason"];body=rows.map(([h,p])=>[p.on,p.or,p.payer||h.name,h.name,p.mtop||h.mtop,h.cat,h.assoc,p.amount.toFixed(2),p.void?"Voided":"Valid",p.voidWhy])}
else{head=["Holder","Association","Type","MTOP No.","Expires","Status","Contact No."];body=unpaid.map(r=>[r.name,r.assoc,r.cat,r.mtop,r.exp,eff(r),r.phone])}
dlf("payments-"+(k=="rows"?"list":"none-recorded")+"-"+y+".csv",[head.map(cq).join(",")].concat(body.map(r=>r.map(cq).join(","))).join("\r\n"));L("Exported payments ("+(k=="rows"?"list":"no payment recorded")+", "+y+")")}

/* ---------- Violations page ---------- */
function vioData(){const q=lc(flt.q),st=flt.vs||"open",all=allVios();
const years=[...new Set(all.map(x=>+x[1].on.slice(0,4)))].sort((a,b)=>b-a);
const rows=all.filter(([h,v])=>(st=="all"||(st=="open"&&!v.void&&!v.settled)||(st=="settled"&&!v.void&&v.settled)||(st=="voided"&&v.void))&&(!flt.y||v.on.slice(0,4)==flt.y)&&(!flt.assoc||h.assoc==flt.assoc)&&(!q||lc(h.name+" "+v.what+" "+v.ticket).includes(q))).sort((a,b)=>b[1].on.localeCompare(a[1].on)||b[1]._id-a[1]._id);
return {all,years,rows,st}}
function vios(){if(!isAdm())return `<h2>Violations</h2><p>Available to administrators only.</p>`;
const {all,years,rows,st}=vioData(),cy=iso(0).slice(0,4),live=all.filter(x=>!x[1].void),open=live.filter(x=>!x[1].settled),cap=300;
const top={};live.filter(x=>!flt.y||x[1].on.slice(0,4)==flt.y).forEach(x=>{const k=x[1].what;top[k]=(top[k]||0)+1});
const topRows=Object.entries(top).sort((a,b)=>b[1]-a[1]).slice(0,8);
return `<h2>Violations</h2><p class="hint">Record a violation from the holder's page (open a holder, then <b>+ Record violation</b>). Open violations block renewal until they are settled or voided.</p>
<div class="cards sts">${stat("triangle-alert","Open violations",open.length,"",`role="button" tabindex="0" onclick="flt.vs='open';draw()" onkeydown="if(event.key=='Enter'){flt.vs='open';draw()}"`)}${stat("wallet","Unpaid fines (open)",amountDisplay(open.reduce((t,x)=>t+x[1].fine,0)),"gold")}${stat("calendar",`Recorded in ${cy}`,live.filter(x=>x[1].on.slice(0,4)==cy).length)}${stat("check-circle",`Settled in ${cy}`,live.filter(x=>(x[1].settled||"").slice(0,4)==cy).length,"gold")}</div>
<div class="tools"><input placeholder="Search holder, violation or ticket no." value="${esc(flt.q)}" oninput="flt.q=this.value;redraw()" id="q">
<select onchange="flt.vs=this.value;draw()">${[["open","Open"],["settled","Settled"],["voided","Voided"],["all","All statuses"]].map(o=>`<option value="${o[0]}" ${o[0]==st?"selected":""}>${o[1]}</option>`).join("")}</select>
<select onchange="flt.y=this.value;draw()"><option value="">All years</option>${years.map(v=>`<option ${String(v)==flt.y?"selected":""}>${v}</option>`).join("")}</select>
<select onchange="flt.assoc=this.value;draw()"><option value="">All associations</option>${[...A.TODA,...A.PODA].map(a=>`<option ${a==flt.assoc?"selected":""}>${a}</option>`).join("")}</select>
<button class="btn alt" onclick="vioCsv()">Export CSV</button><button class="btn alt" onclick="print()">Print</button></div>
${topRows.length?`<div class="panel"><h3>Most common violations${flt.y?" ("+esc(flt.y)+")":""}</h3>${bars(topRows)}</div>`:""}
<div class="panel"><h3>${{open:"Open",settled:"Settled",voided:"Voided",all:"All"}[st]} violations (${rows.length})</h3><div class="tw"><table class="rt"><tr><th>Date</th><th>Holder</th><th>Classification</th><th>Association</th><th>Violation</th><th>Ticket No.</th><th>Fine</th><th>Status</th></tr>${rows.slice(0,cap).map(([h,v])=>`<tr class="${v.void?"voided":""}"><td data-label="Date">${esc(v.on)}</td><td data-label="Holder"><a onclick="prof(${h.id})">${esc(h.name)}</a>${h.arch?" <small>(archived)</small>":""}</td><td data-label="Classification">${esc(h.cls)}</td><td data-label="Association">${esc(h.assoc)}</td><td data-label="Violation" style="white-space:normal">${esc(v.what)}</td><td data-label="Ticket No.">${esc(v.ticket)||"—"}</td><td data-label="Fine">${v.fine?amountDisplay(v.fine):"—"}</td><td data-label="Status">${vioState(v)}</td></tr>`).join("")||`<tr><td colspan="8">No violations match these filters.</td></tr>`}</table></div>${rows.length>cap?`<p class="hint">Showing the first ${cap} of ${rows.length}. Export CSV for the full list.</p>`:""}</div>`}
function vioCsv(){if(!isAdm())return;const {rows}=vioData(),head=["Date","Holder","Classification","Type","Association","Violation","Place","Ticket No.","Fine","Status","Settled on","Void reason","Remarks"];
const body=rows.map(([h,v])=>[v.on,h.name,h.cls,h.cat,h.assoc,v.what,v.place,v.ticket,v.fine.toFixed(2),v.void?"Voided":v.settled?"Settled":"Open",v.settled||"",v.voidWhy,v.note]);
dlf("violations-"+iso(0)+".csv",[head.map(cq).join(",")].concat(body.map(r=>r.map(cq).join(","))).join("\r\n"));L("Exported violations list")}

/* ---------- Associations page ---------- */
function assocs(){if(!isAdm())return `<h2>Associations</h2><p>Available to administrators only.</p>`;const sa=role=="super_admin";
const cnt=(a,f)=>D().filter(r=>r.assoc==a&&f(r)).length,ovA=a=>D().filter(r=>r.assoc==a).reduce((t,r)=>t+openV(r).length,0);
return `<h2>Associations</h2><p class="hint">Officers, contact details and authorized route for each TODA and PODA. The route printed on the operator's permit comes from here.</p>
<div class="tools">${sa?`<button class="btn" onclick="assocForm()">+ Add association</button>`:""}<button class="btn alt" onclick="assocCsv()">Export CSV</button><button class="btn alt" onclick="print()">Print</button></div>
${["TODA","PODA"].map(c=>`<div class="panel"><h3>${c} (${A[c].length})</h3><div class="tw"><table class="rt"><tr><th>Association</th><th>Authorized route</th><th>President</th><th>Contact No.</th><th>Operators</th><th>Drivers</th><th>Open violations</th><th class="noprint"></th></tr>${A[c].map(a=>{const d=ASD[a]||{};return `<tr><td data-label="Association"><a onclick="goF('Franchise Holders',{assoc:'${esc(a).replace(/'/g,"\\'")}'})" title="Show this association's holders">${esc(a)}</a></td><td data-label="Authorized route" style="white-space:normal">${esc(d.route||authorizedRoute({cat:c,assoc:a}))||"—"}</td><td data-label="President">${esc(d.president)||"—"}</td><td data-label="Contact No.">${esc(d.contact)||"—"}</td><td data-label="Operators">${cnt(a,r=>r.cls!="Driver")}</td><td data-label="Drivers">${cnt(a,r=>r.cls=="Driver")}</td><td data-label="Open violations">${ovA(a)||"—"}</td><td class="noprint" data-label="">${d.id?`<button class="btn alt sm" onclick="assocForm(${d.id})">Edit</button>`:""}</td></tr>`}).join("")}</table></div></div>`).join("")}`}
function assocForm(id){if(!isAdm())return;const sa=role=="super_admin",a=id?Object.values(ASD).find(x=>x.id==id):null;if(id&&!a)return;if(!id&&!sa)return;
g$("modal").innerHTML=`<div class="modal"><div class="mb"><h2>${a?"Edit "+esc(a.name):"Add association"}</h2><form onsubmit="saveAssocForm(event,${a?a.id:0})">
<fieldset><legend>Association</legend><div class="f"><label>Name*<input name="name" value="${a?esc(a.name):""}" ${sa?"":"disabled"} required></label>
<label>Type*<select name="cat" ${a?"disabled":""}>${["TODA","PODA"].map(c=>`<option ${a&&a.cat==c?"selected":""}>${c}</option>`).join("")}</select></label>
<label style="grid-column:1/-1">Authorized route (printed on the permit)<input name="route" value="${a?esc(a.route||authorizedRoute({cat:a.cat,assoc:a.name})):""}" placeholder="e.g. BALANACAN-MOGPOG & V.V."></label>
<label>President<input name="president" value="${a?esc(a.president):""}"></label><label>Contact No.<input name="contact" value="${a?esc(a.contact):""}"></label>
<label style="grid-column:1/-1">Other officers<textarea name="officers" rows="3" placeholder="One per line, e.g. Secretary: Juan Dela Cruz">${a?esc(a.officers):""}</textarea></label>
<label style="grid-column:1/-1">Remarks<input name="note" value="${a?esc(a.note):""}"></label></div>
${a?`<p class="hint">${sa?"Renaming changes the name on every holder in this association. ":"Only a Super Administrator can rename an association. "}The type (TODA/PODA) cannot be changed once holders are registered under it.</p>`:""}</fieldset>
<div id="amsg" class="err" role="alert"></div><button class="btn" id="ago">${a?"Save changes":"Add association"}</button> <button type="button" class="btn alt" onclick="closeModal()">Cancel</button></form></div></div>`}
async function saveAssocForm(e,id){e.preventDefault();const f=Object.fromEntries(new FormData(e.target)),a=id?Object.values(ASD).find(x=>x.id==id):null,m=g$("amsg"),sa=role=="super_admin";
const name=(f.name==null?(a?a.name:""):f.name).trim().toUpperCase(),cat=a?a.cat:f.cat;m.textContent="";
if(!name)return m.textContent="Enter the association name.";
if(!/^[A-Z0-9][A-Z0-9 .\-]*$/.test(name))return m.textContent="Use letters, numbers, spaces, dots or dashes only.";
if(Object.values(ASD).some(x=>x.id!=id&&lc(x.name)==lc(name)))return m.textContent="That association name is already used.";
busyBtn("ago",true);
try{const res=await DB.saveAssoc({id:id||null,name:sa?name:null,cat,route:(f.route||"").trim(),president:(f.president||"").trim(),contact:(f.contact||"").trim(),officers:(f.officers||"").trim(),note:(f.note||"").trim()});
upsertAssoc(res.rec);L((a?"Edited association ":"Added association ")+res.rec.name+(a&&a.name!=res.rec.name?" (renamed from "+a.name+")":""));closeModal();draw();toast("Saved "+res.rec.name)}
catch(err){busyBtn("ago",false);m.textContent="Not saved: "+err.message}}
function assocCsv(){if(!isAdm())return;const head=["Association","Type","Authorized route","President","Contact No.","Other officers","Operators","Drivers","Remarks"];
const body=["TODA","PODA"].flatMap(c=>A[c].map(a=>{const d=ASD[a]||{};return [a,c,d.route||authorizedRoute({cat:c,assoc:a}),d.president||"",d.contact||"",(d.officers||"").replace(/\r?\n/g,"; "),D().filter(r=>r.assoc==a&&r.cls!="Driver").length,D().filter(r=>r.assoc==a&&r.cls=="Driver").length,d.note||""]}));
dlf("associations-"+iso(0)+".csv",[head.map(cq).join(",")].concat(body.map(r=>r.map(cq).join(","))).join("\r\n"));L("Exported associations list")}
