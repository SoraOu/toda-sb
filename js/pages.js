/* ===== Holder profile page, global search, report builder, users, activity log =====
   Loaded after features.js and BEFORE app.js. Nothing here runs at load time except declarations:
   app.js calls these from draw() (holderPage, rbuild, usersPage, logs) and initSearch() once at start. */

/* ---------- shared ---------- */
const vh=t=>`<span class="vh">${t}</span>`;
const localDay=s=>{const d=new Date(s);return isNaN(d)?"":d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")};

/* ===================== Holder profile (holder.html?id=…&tab=…) ===================== */
function profGoBack(e){if(e&&(e.ctrlKey||e.metaKey||e.shiftKey||e.button>0))return true;if(profBack&&history.length>1){history.back();return false}nav("Franchise Holders");return false}
function setTab(t){flt.tab=t;draw();const b=g$("hpt-"+t);if(b)b.focus()}
function tabKey(e){const k=e.key;if(!["ArrowLeft","ArrowRight","Home","End"].includes(k))return;e.preventDefault();
const bs=[...document.querySelectorAll(".hp-tabs [role=tab]")],i=bs.indexOf(e.target),n=k=="Home"?0:k=="End"?bs.length-1:(i+(k=="ArrowRight"?1:-1)+bs.length)%bs.length;
setTab(bs[n].id.slice(4))}
function holderPage(){const id=+flt.id,r=data.find(x=>x.id==id);
const back=`<div class="hp-top noprint"><a class="hp-bk" href="holders.html" onclick="return profGoBack(event)">${mtIcon("arrow-left")}<span>Back</span></a></div>`;
if(!r)return back+`<div class="panel"><h2>Holder not found</h2><p>This record may have been deleted, archived, or not loaded yet.</p><button class="btn" onclick="nav('Franchise Holders')">Open Franchise Holders</button></div>`;
document.title=r.name+" – MTPFMS";
const ad=isAdm(),sa=role=="super_admin",dr=r.cls=="Driver",op=dr&&data.find(x=>x.id==r.asg),dl=D().filter(x=>x.asg==r.id),V=v=>esc(v)||"—",K=(k,v)=>`<dt>${k}</dt><dd>${v}</dd>`,act=PA&&PA.id==id?PA.t:null,canRenew=ad&&!dr&&!r.arch&&r.status!="Suspended"&&r.status!="Cancelled";
const cy=+iso(0).slice(0,4),ey=!dr&&r.exp?+r.exp.slice(0,4):cy,sug=!dr&&days(r)<0?Math.max(cy,ey):ey+1,nOpen=openV(r).length;
const panel=xPanel(r,act)||(act=="transfer"?trPanel(r):act=="renew"?`<div class="note act noprint"><b>Renew franchise</b> (current expiry ${V(r.exp)}). Valid until December 31, <select id="ry">${[sug,sug+1].map(y=>`<option>${y}</option>`).join("")}</select><br><button class="btn" onclick="doRenew(${r.id})">Confirm renewal</button><button class="btn alt" onclick="pa(${r.id},null)">Cancel</button></div>`:
act=="delete"?delPanel(r):act=="archive"?`<div class="note act noprint">${dl.length?`<b>Cannot archive yet.</b> This operator still has ${dl.length} active driver${dl.length>1?"s":""}. Archive or reassign them first.<br><button class="btn alt" onclick="pa(${r.id},null)">OK</button>`:`<b>Archive this record?</b> It will be hidden from lists, the dashboard and the public directory, and can be restored by a Super Administrator.<br><button class="btn" onclick="doArchive(${r.id})">Confirm archive</button><button class="btn alt" onclick="pa(${r.id},null)">Cancel</button>`}</div>`:"");

const tabs=[["overview","Overview"]];
if(!dr)tabs.push(["permit","Permit"]);
if(ad&&(!dr||(r.pay||[]).length))tabs.push(["payments","Payments"+((r.pay||[]).length?` (${r.pay.length})`:"")]);
if(ad)tabs.push(["violations","Violations"+(nOpen?` (${nOpen} open)`:"")]);
tabs.push(["history","History"]);
const ak=String(act||"").split(":")[0],forced=["pay","voidp"].includes(ak)?"payments":["vio","settle","voidv"].includes(ak)?"violations":"";
const tab=tabs.some(t=>t[0]==forced)?forced:tabs.some(t=>t[0]==flt.tab)?flt.tab:"overview";

const btn=(show,txt,fn,cls)=>show?`<button class="btn ${cls||"alt"}" onclick="${fn}">${txt}</button>`:"";
const actions=btn(ad&&!r.arch,"Edit",`openForm(${r.id})`)+btn(canRenew,"Renew",`pa(${r.id},'renew')`)+btn(ad&&!dr&&!r.arch,"Transfer",`pa(${r.id},'transfer')`)
+btn(sa&&!r.arch,"Archive",`pa(${r.id},'archive')`)+btn(sa&&r.arch,"Restore",`doRestore(${r.id})`)+btn(sa&&r.arch,"Delete permanently",`pa(${r.id},'delete')`,"danger")
+btn(ad,"Print page","print()")+btn(ad&&!dr,"Print permit",`printPermit(${r.id})`,"pri");
const meta=[r.cls,r.cat,r.assoc,!dr&&r.mtop?"MTOP "+r.mtop:"",!dr&&r.plate?"Plate "+r.plate:"",!dr&&r.exp?"Expires "+r.exp:"",dr&&op?"Driver for "+op.name:""].filter(Boolean).map(esc).join(" · ");

let body="";
if(tab=="overview"){
const upl=ad&&!r.arch?`<div class="noprint upl"><label>Upload or replace photo<input type="file" accept="image/*" onchange="photo(${r.id},this)"></label></div>`:"";
body=`<div class="hp-grid"><div class="hp-col"><section><h3>Personal Information</h3><dl class="kv">${K("Barangay",V(r.brgy))}${ad?K("Address",V(r.addr))+K("Contact no.",V(r.phone)):K("Contact details","<i>Restricted</i>")}</dl></section>${!dr&&upl?`<section><h3>Photo</h3>${upl}</section>`:""}</div>
<section><h3>Franchise Information</h3><dl class="kv">${K("Classification",r.cls)}${K("Type",r.cat)}${K("Association",V(r.assoc))}${dr?K("Operator",op?`<a onclick="prof(${op.id})">${esc(op.name)}</a>`:"—"):K("Date issued",V(r.issued))+K("Expires",V(r.exp))+K("Status",pill(eff(r)))+K("Amount",amountDisplay(r.amount))}</dl>${dr?`<p class="hint">A driver holds no franchise or vehicle of their own.</p>`:""}${dl.length?`<h4>Drivers (${dl.length})</h4><ul>${dl.map(d=>`<li>↳ <a onclick="prof(${d.id})">${esc(d.name)}</a></li>`).join("")}</ul>`:""}</section>
${dr?"":`<section><h3>Vehicle Information</h3><dl class="kv">${isPed(r)?"":K("Plate no.",V(r.plate))}${K("MTOP No.",V(r.mtop))}${K("OR No.",V(r.or))}${K("OR date issued",V(r.ordate))}${K("(LTO) OR Issued",V(r.ltoor))}${K("Vehicle type",V(r.vtype))}${K("Make and model",V(r.model))}${isPed(r)?K("Bike color",V(r.color))+K("Sidecar color",V(r.sidecar))+K("Busina",V(r.busina))+K("Ilaw",V(r.ilaw)):K("Color",V(r.color))+K("Engine No.",V(r.engine))+(ad?K("Chassis No.",V(r.chassis)):K("Chassis No.","<i>Restricted</i>"))}</dl></section>`}
${dr?`<section><h3>Holder ID</h3><div class="idc"><div class="h">MUNICIPALITY OF MOGPOG · FRANCHISE HOLDER ID</div><div class="b">${r.photo?`<img class="ph" src="${esc(r.photo)}" alt="Photo of ${esc(r.name)}">`:`<div class="ph">No photo</div>`}<dl><dt>Name:</dt><dd>${esc(r.name)}</dd><dt>Classification / Type:</dt><dd>${r.cls} · ${r.cat}</dd><dt>Association:</dt><dd>${esc(r.assoc)}</dd>${op?`<dt>Operator:</dt><dd>${esc(op.name)}</dd>`:""}</dl></div></div>${upl}</section>`:""}</div>`}
else if(tab=="permit"){body=`<section class="permit-wrap"><div class="hp-ptools noprint"><p class="hint" style="margin:0">OR No., date and amount come from the latest payment recorded on the Payments tab.</p>${ad?`<button class="btn alt" onclick="printPermit(${r.id})">Print permit</button>`:""}</div><div class="permit-sheet">${permitCard(r,ad)}<div class="permit-copy2">${permitCard(r,ad)}</div></div></section>`;setTimeout(permitFit,0);if(document.fonts&&document.fonts.ready)document.fonts.ready.then(permitFit)}
else if(tab=="payments")body=paySec(r);
else if(tab=="violations")body=vioSec(r);
else{const hs=r.hist||[],mine=sa?log.filter(l=>l[3]&&l[3].table_name=="holders"&&l[3].row_id==r.id):[];
body=(hs.length?`<section><h3>Renewal history</h3><ul class="hist">${hs.map(h=>`<li>${esc(h.at)}: ${esc(h.from)} → ${esc(h.to)}</li>`).join("")}</ul></section>`:"")+(dr?"":histSec(r))
+(sa?`<section><h3>Record changes</h3>${mine.length?`<ul class="lgl">${mine.slice(0,50).map(logItem).join("")}</ul>${mine.length>50?`<p class="hint">Showing the latest 50. See Activity Logs for all.</p>`:""}`:`<p class="hint">No changes in the loaded activity log.</p>`}</section>`:"");
if(!body)body=`<p class="hint">No renewals, status changes or transfers recorded yet.</p>`}

return back+`<section class="panel hp-head"><div class="hp-ph">${r.photo?`<img src="${esc(r.photo)}" alt="Photo of ${esc(r.name)}">`:"No photo"}</div>
<div class="hp-id"><h2>${esc(r.name)}</h2><div class="hp-pills">${dr?"":pill(eff(r))}${r.arch?` <span class="pill Cancelled">Archived</span>`:""}${ad&&nOpen?` <span class="pill Expired">${nOpen} open violation${nOpen>1?"s":""}</span>`:""}</div><p class="hp-meta">${meta}</p></div>
${actions?`<div class="hp-act noprint">${actions}</div>`:""}</section>
${panel?`<div data-hold>${panel}</div>`:""}
<div class="hp-tabs noprint" role="tablist" aria-label="Holder record">${tabs.map(t=>`<button type="button" role="tab" id="hpt-${t[0]}" aria-selected="${t[0]==tab}" aria-controls="hpp" tabindex="${t[0]==tab?0:-1}" onclick="setTab('${t[0]}')" onkeydown="tabKey(event)">${t[1]}</button>`).join("")}</div>
<div class="pd hp-body" id="hpp" role="tabpanel" aria-labelledby="hpt-${tab}" tabindex="0">${body}</div>`}

/* ===================== Global search (header, Ctrl+K or /) ===================== */
let GS=[],GSi=-1;
function initSearch(){if(g$("gsw"))return;const bk=g$("bk");if(!bk)return;
const w=document.createElement("div");w.id="gsw";w.className="gs noprint";w.setAttribute("role","search");
w.innerHTML=`<label for="gsq" class="vh">Search holders by name, MTOP, plate${isAdm()?" or OR number":""}</label>${mtIcon("search")}<input id="gsq" type="search" autocomplete="off" spellcheck="false" placeholder="Search name, MTOP, plate…" role="combobox" aria-expanded="false" aria-controls="gsl" aria-autocomplete="list"><kbd aria-hidden="true">Ctrl K</kbd><ul id="gsl" class="gsl" role="listbox" aria-label="Search results" hidden></ul>`;
bk.parentNode.insertBefore(w,bk);
const q=g$("gsq");q.addEventListener("input",gsRun);q.addEventListener("keydown",gsKey);q.addEventListener("focus",()=>{if(q.value.trim().length>1)gsRun()});
document.addEventListener("mousedown",e=>{if(!w.contains(e.target))gsClose()});
document.addEventListener("keydown",e=>{const a=document.activeElement,typing=a&&(/^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)||a.isContentEditable);
if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()=="k"||(!typing&&e.key=="/")){e.preventDefault();q.focus();q.select()}})}
function gsClose(){const l=g$("gsl"),q=g$("gsq");if(!l)return;l.hidden=true;l.innerHTML="";GS=[];GSi=-1;q.setAttribute("aria-expanded","false");q.removeAttribute("aria-activedescendant")}
function gsRun(){const q=lc(g$("gsq").value),l=g$("gsl");if(q.length<2)return gsClose();
const tok=q.split(/\s+/).filter(Boolean),sa=role=="super_admin";
const hay=r=>lc([r.name,r.mtop,r.plate,isAdm()?r.or:"",r.assoc,r.brgy].join(" "));
const score=r=>{const n=lc(r.name);return lc(r.mtop)==q||lc(r.plate)==q?0:n.startsWith(q)?1:n.split(/\s+/).some(w=>w.startsWith(tok[0]))?2:3};
const hs=data.filter(r=>(!r.arch||sa)&&tok.every(t=>hay(r).includes(t))).map(r=>[score(r),r]).sort((a,b)=>a[0]-b[0]||a[1].name.localeCompare(b[1].name)).slice(0,8)
.map(([,r])=>({k:"h",id:r.id,t:r.name+(r.arch?" (archived)":""),s:[r.cls=="Driver"?"Driver":r.cat,r.assoc,r.mtop?"MTOP "+r.mtop:"",r.plate?"Plate "+r.plate:""].filter(Boolean).join(" · "),st:r.cls=="Driver"?"":eff(r)}));
const ps=isAdm()?allPays().filter(([h,p])=>tok.every(t=>lc(p.or+" "+(p.payer||"")).includes(t))).slice(0,4).map(([h,p])=>({k:"p",id:h.id,t:"OR "+p.or+" · "+amountDisplay(p.amount)+(p.void?" (voided)":""),s:(p.payer||h.name)+" · "+p.on})):[];
const gs=MENU[role].filter(v=>v!="Holder Profile"&&lc(v).includes(q)).slice(0,3).map(v=>({k:"g",v,t:v,s:"Go to page"}));
GS=hs.concat(ps,gs);GSi=GS.length?0:-1;
const head=(k,t)=>GS.some(x=>x.k==k)?`<li class="gsh" role="presentation">${t}</li>`:"";
const opt=(x)=>{const i=GS.indexOf(x);return `<li id="gso-${i}" role="option" aria-selected="${i==GSi}" class="gso${i==GSi?" on":""}" onmousedown="event.preventDefault()" onclick="gsPick(${i})"><span class="gst"><b>${esc(x.t)}</b><small>${esc(x.s)}</small></span>${x.st?pill(x.st):""}</li>`};
l.innerHTML=GS.length?head("h","Holders")+hs.map(opt).join("")+head("p","Payments")+ps.map(opt).join("")+head("g","Pages")+gs.map(opt).join("")+`<li class="gsf" role="presentation">↑ ↓ to move · Enter to open · Esc to close</li>`:`<li class="gsf" role="presentation">No matches for “${esc(g$("gsq").value.trim())}”.</li>`;
l.hidden=false;g$("gsq").setAttribute("aria-expanded","true");gsMark()}
function gsMark(){const q=g$("gsq");document.querySelectorAll("#gsl .gso").forEach(o=>{const on=o.id=="gso-"+GSi;o.classList.toggle("on",on);o.setAttribute("aria-selected",on)});
if(GSi>=0){q.setAttribute("aria-activedescendant","gso-"+GSi);const o=g$("gso-"+GSi);if(o)o.scrollIntoView({block:"nearest"})}else q.removeAttribute("aria-activedescendant")}
function gsKey(e){const l=g$("gsl");
if(e.key=="Escape"){if(!l.hidden)gsClose();else{e.target.value="";e.target.blur()}return}
if(l.hidden||!GS.length){if(e.key=="ArrowDown")gsRun();return}
if(e.key=="ArrowDown"||e.key=="ArrowUp"){e.preventDefault();GSi=(GSi+(e.key=="ArrowDown"?1:-1)+GS.length)%GS.length;gsMark()}
else if(e.key=="Enter"){e.preventDefault();if(GSi>=0)gsPick(GSi)}}
function gsPick(i){const x=GS[i];if(!x)return;const q=g$("gsq");gsClose();q.value="";q.blur();
if(x.k=="h")prof(x.id);else if(x.k=="p")prof(x.id,"payments");else nav(x.v)}

/* ===================== Report builder ===================== */
// columns: [key, label, kind (t text | n number | m money | p percent), shown by default]
const RBD={
assoc:{label:"Association summary",period:true,f:["cat"],cols:[["assoc","Association","t",1],["cat","Type","t",1],["route","Authorized route","t",0],["president","President","t",0],["contact","Contact No.","t",0],["ops","Operators","n",1],["drv","Drivers","n",1],["act","Active","n",0],["expd","Expired","n",0],["paid","Payments","n",0],["amt","Total paid","m",1],["ren","Renewals","n",0],["pct","Renewed on time","p",1],["vio","Violations recorded","n",0],["open","Open violations","n",1]]},
holders:{label:"Franchise holders",period:false,f:["cat","assoc","st","br"],cols:[["name","Name","t",1],["cls","Classification","t",0],["cat","Type","t",1],["assoc","Association","t",1],["brgy","Barangay","t",1],["addr","Address","t",0],["phone","Contact No.","t",0],["mtop","MTOP No.","t",1],["plate","Plate No.","t",1],["model","Make","t",0],["engine","Engine No.","t",0],["chassis","Chassis No.","t",0],["or","OR No.","t",0],["ordate","OR date","t",0],["amount","Amount","m",0],["issued","Date issued","t",0],["exp","Expires","t",1],["status","Status","t",1]]},
payments:{label:"Payments",period:true,f:["cat","assoc"],cols:[["on","Date paid","t",1],["or","OR No.","t",1],["payer","Paid by","t",1],["name","Holder","t",0],["mtop","MTOP No.","t",1],["cat","Type","t",1],["assoc","Association","t",1],["amt","Amount","m",1],["state","Status","t",0]]},
violations:{label:"Violations",period:true,f:["cat","assoc"],cols:[["on","Date","t",1],["name","Holder","t",1],["cls","Classification","t",0],["assoc","Association","t",1],["what","Violation","t",1],["place","Place","t",0],["ticket","Ticket No.","t",0],["fine","Fine","m",1],["state","Status","t",1]]},
renewals:{label:"Renewals",period:true,f:["cat","assoc"],cols:[["at","Renewed on","t",1],["name","Holder","t",1],["mtop","MTOP No.","t",1],["cat","Type","t",1],["assoc","Association","t",1],["from","Old expiry","t",1],["to","New expiry","t",1],["ontime","On time","t",1]]}};
const RBF={cat:"Type",assoc:"Association",st:"Status",br:"Barangay"};
function rbState(){let s={};try{s=JSON.parse(localStorage.getItem("mtpfms-rb")||"{}")||{}}catch(e){}const cy=iso(0).slice(0,4);
return Object.assign({ds:"assoc",per:"year",from:cy+"-01-01",to:iso(0),cat:"",assoc:"",st:"",br:"",vv:false,cols:{}},s)}
let RB=null;
function rbSave(){try{localStorage.setItem("mtpfms-rb",JSON.stringify(RB))}catch(e){}}
function rbSet(k,v){RB[k]=v;if(k=="ds"){RB.assoc="";RB.st="";RB.br=""}rbSave();draw()}
function rbCol(k,on){const d=RBD[RB.ds],cur=rbCols().map(c=>c[0]);RB.cols[RB.ds]=d.cols.map(c=>c[0]).filter(x=>x==k?on:cur.includes(x));rbSave();draw()}
function rbCols(){const d=RBD[RB.ds],sel=RB.cols[RB.ds];return d.cols.filter(c=>(sel?sel.includes(c[0]):c[3])&&(c[0]!="chassis"||role=="super_admin"))}
function rbRange(){const t=iso(0),y=+t.slice(0,4),m=t.slice(0,7);
return RB.per=="year"?[y+"-01-01",y+"-12-31"]:RB.per=="lastyear"?[(y-1)+"-01-01",(y-1)+"-12-31"]:RB.per=="month"?[m+"-01",m+"-31"]:RB.per=="all"?["0000-01-01","9999-12-31"]:[RB.from||"0000-01-01",RB.to||"9999-12-31"]}
function rbRows(){const [a,b]=rbRange(),inP=d=>!!d&&d>=a&&d<=b,okC=h=>!RB.cat||h.cat==RB.cat,okA=h=>!RB.assoc||h.assoc==RB.assoc;
if(RB.ds=="assoc")return ["TODA","PODA"].filter(c=>!RB.cat||c==RB.cat).flatMap(c=>A[c].map(n=>{const d=ASD[n]||{},hs=D().filter(r=>r.assoc==n),ops=hs.filter(r=>r.cls!="Driver");
const P=allPays().filter(([h,p])=>h.assoc==n&&!p.void&&inP(p.on)),R=data.filter(r=>r.assoc==n).flatMap(r=>(r.hist||[]).filter(e=>inP(e.at))),on=R.filter(e=>e.at<=e.from).length;
return {assoc:n,cat:c,route:d.route||authorizedRoute({cat:c,assoc:n}),president:d.president||"",contact:d.contact||"",ops:ops.length,drv:hs.length-ops.length,act:ops.filter(r=>eff(r)=="Active").length,expd:ops.filter(r=>eff(r)=="Expired").length,
paid:P.length,amt:P.reduce((t,x)=>t+x[1].amount,0),ren:R.length,_on:on,pct:R.length?Math.round(on/R.length*100):null,vio:hs.reduce((t,r)=>t+(r.vio||[]).filter(v=>!v.void&&inP(v.on)).length,0),open:hs.reduce((t,r)=>t+openV(r).length,0)}}));
if(RB.ds=="holders")return D().filter(r=>okC(r)&&okA(r)&&(!RB.st||(r.cls!="Driver"&&eff(r)==RB.st))&&(!RB.br||r.brgy==RB.br)).sort((x,y)=>x.assoc.localeCompare(y.assoc)||x.name.localeCompare(y.name))
.map(r=>({name:r.name,cls:r.cls,cat:r.cat,assoc:r.assoc,brgy:r.brgy,addr:r.addr,phone:r.phone,mtop:r.mtop,plate:r.plate,model:r.model,engine:r.engine,chassis:r.chassis,or:r.or,ordate:r.ordate,amount:r.amount===""?null:+r.amount,issued:r.issued,exp:r.exp,status:r.cls=="Driver"?"":eff(r),_id:r.id}));
if(RB.ds=="payments")return allPays().filter(([h,p])=>okC(h)&&okA(h)&&inP(p.on)&&(RB.vv||!p.void)).sort((x,y)=>y[1].on.localeCompare(x[1].on))
.map(([h,p])=>({on:p.on,or:p.or,payer:p.payer||h.name,name:h.name,mtop:p.mtop||h.mtop,cat:h.cat,assoc:h.assoc,amt:p.void?0:p.amount,state:p.void?"Voided":"Valid",_id:h.id}));
if(RB.ds=="violations")return allVios().filter(([h,v])=>okC(h)&&okA(h)&&inP(v.on)&&!v.void).sort((x,y)=>y[1].on.localeCompare(x[1].on))
.map(([h,v])=>({on:v.on,name:h.name,cls:h.cls,assoc:h.assoc,what:v.what,place:v.place,ticket:v.ticket,fine:v.fine,state:v.settled?"Settled":"Open",_id:h.id}));
return data.filter(r=>okC(r)&&okA(r)).flatMap(r=>(r.hist||[]).filter(e=>inP(e.at)).map(e=>({at:e.at,name:r.name,mtop:r.mtop,cat:r.cat,assoc:r.assoc,from:e.from,to:e.to,ontime:e.at<=e.from?"Yes":"Late",_id:r.id}))).sort((x,y)=>y.at.localeCompare(x.at))}
function rbTotals(rows,cols){if(!rows.length||!cols.some(c=>c[2]=="n"||c[2]=="m"||c[2]=="p"))return null;const t={};
cols.forEach((c,i)=>{if(c[2]=="n"||c[2]=="m")t[c[0]]=rows.reduce((s,r)=>s+(+r[c[0]]||0),0);else if(c[2]=="p"){const ren=rows.reduce((s,r)=>s+(r.ren||0),0),on=rows.reduce((s,r)=>s+(r._on||0),0);t[c[0]]=ren?Math.round(on/ren*100):null}else t[c[0]]=i==0?"Total":""});return t}
const rbFmt=(c,v,html)=>v==null||v===""?(html?"—":""):c[2]=="m"?(html?amountDisplay(v):(+v).toFixed(2)):c[2]=="p"?(html?`<span class="rbp${v<50?" low":""}"><span class="rbt"><i style="width:${Math.max(0,Math.min(100,v))}%"></i></span>${v}%</span>`:v+"%"):html?esc(v):v;
function rbuild(){if(role!="super_admin")return `<h2>Report Builder</h2><p>Available to the Super Administrator only.</p>`;
RB=RB||rbState();if(!RBD[RB.ds])RB.ds="assoc";const d=RBD[RB.ds],cols=rbCols(),rows=rbRows(),tot=rbTotals(rows,cols),[a,b]=rbRange(),cap=500,cy=iso(0).slice(0,4);
let pres=[];try{pres=JSON.parse(localStorage.getItem("mtpfms-rbp")||"[]")}catch(e){}
const opts=(list,v,all)=>`<option value="">${all}</option>`+list.map(o=>`<option ${o==v?"selected":""}>${esc(o)}</option>`).join("");
const fsel={cat:`<label>Type<select onchange="rbSet('cat',this.value)">${opts(["TODA","PODA"],RB.cat,"TODA and PODA")}</select></label>`,
assoc:`<label>Association<select onchange="rbSet('assoc',this.value)">${opts(RB.cat?A[RB.cat]:[...A.TODA,...A.PODA],RB.assoc,"All associations")}</select></label>`,
st:`<label>Status<select onchange="rbSet('st',this.value)">${opts(ST,RB.st,"All statuses")}</select></label>`,
br:`<label>Barangay<select onchange="rbSet('br',this.value)">${opts(BR,RB.br,"All barangays")}</select></label>`};
const perTxt=RB.per=="all"?"All dates":RB.per=="custom"?(RB.from||"…")+" to "+(RB.to||"…"):{year:"Year "+cy,lastyear:"Year "+(+cy-1),month:MSHORT[+iso(0).slice(5,7)-1]+" "+cy}[RB.per];
let cards="";
if(RB.ds=="assoc"){const t=tot||{};cards=`<div class="cards sts">${stat("wallet","Total paid",amountDisplay(t.amt||0))}${stat("refresh-cw","Renewed on time",t.pct==null?"—":t.pct+"%","gold")}${stat("users","Operators",t.ops||0)}${stat("triangle-alert","Open violations",t.open||0,"gold")}</div>`}
else{const m=d.cols.find(c=>c[2]=="m");cards=`<div class="cards sts">${stat("layers","Rows",rows.length)}${m&&RB.ds!="holders"?stat("wallet",`Total ${esc(m[1].toLowerCase())}`,amountDisplay(rows.reduce((s,r)=>s+(+r[m[0]]||0),0)),"gold"):""}</div>`}
return `<h2>Report Builder</h2><div class="rb">
<aside class="panel rbs noprint" aria-label="Report settings"><h3>Build a report</h3>
<label>Data<select onchange="rbSet('ds',this.value)">${Object.entries(RBD).filter(([k])=>k!="violations"||isAdm()).map(([k,v])=>`<option value="${k}" ${k==RB.ds?"selected":""}>${v.label}</option>`).join("")}</select></label>
${d.period?`<label>Period<select onchange="rbSet('per',this.value)">${[["year","This year"],["lastyear","Last year"],["month","This month"],["all","All dates"],["custom","Custom dates"]].map(o=>`<option value="${o[0]}" ${o[0]==RB.per?"selected":""}>${o[1]}</option>`).join("")}</select></label>
${RB.per=="custom"?`<div class="rb2"><label>From<input type="date" value="${esc(RB.from)}" onchange="rbSet('from',this.value)"></label><label>To<input type="date" value="${esc(RB.to)}" onchange="rbSet('to',this.value)"></label></div>`:""}`:""}
${d.f.map(k=>fsel[k]).join("")}${RB.ds=="payments"?`<label class="chk"><input type="checkbox" ${RB.vv?"checked":""} onchange="rbSet('vv',this.checked)"> Include voided</label>`:""}
<fieldset class="rbc"><legend>Columns</legend>${d.cols.filter(c=>c[0]!="chassis"||role=="super_admin").map(c=>`<label class="chk"><input type="checkbox" ${cols.some(x=>x[0]==c[0])?"checked":""} onchange="rbCol('${c[0]}',this.checked)"> ${esc(c[1])}</label>`).join("")}</fieldset>
<div class="rbx"><button class="btn" onclick="rbPrint()">Print / PDF</button><button class="btn alt" onclick="rbCsv()">Export CSV</button></div>
<div class="rbx"><button class="btn alt" onclick="rbPreset()">Save as preset</button>${pres.length?`<label>${vh("Saved presets")}<select onchange="rbLoad(this.value);this.value=''"><option value="">Open a preset…</option>${pres.map((p,i)=>`<option value="${i}">${esc(p.name)}</option>`).join("")}</select></label><button class="btn alt sm" onclick="rbDelPreset()" title="Delete a saved preset">Delete preset</button>`:""}</div></aside>
<section class="rbv rpt"><div class="rhead"><b>MUNICIPALITY OF MOGPOG</b><br>${esc(d.label)}${d.period?" · "+esc(perTxt):""}${RB.cat?" · "+RB.cat:""}${RB.assoc?" · "+esc(RB.assoc):""}${RB.st?" · "+RB.st:""}${RB.br?" · "+esc(RB.br):""}<br><small>Prepared ${new Date().toLocaleDateString("en-PH",{year:"numeric",month:"long",day:"numeric"})}. Archived records are left out${RB.ds=="payments"&&!RB.vv?"; voided payments are left out":""}.</small></div>
${cards}
${cols.length?`<div class="tw"><table class="rt rbt-t"><tr>${cols.map(c=>`<th${c[2]!="t"?' class="num"':""}>${esc(c[1])}</th>`).join("")}</tr>${rows.slice(0,cap).map(r=>`<tr>${cols.map((c,i)=>`<td data-label="${esc(c[1])}"${c[2]!="t"?' class="num"':""}>${i==0&&r._id?`<a onclick="prof(${r._id})">${rbFmt(c,r[c[0]],1)}</a>`:rbFmt(c,r[c[0]],1)}</td>`).join("")}</tr>`).join("")||`<tr><td colspan="${cols.length}">Nothing matches these settings.</td></tr>`}${tot?`<tr class="tot">${cols.map((c,i)=>`<td data-label="${esc(c[1])}"${c[2]!="t"?' class="num"':""}>${c[2]=="t"?(i==0?"Total":""):rbFmt(c,tot[c[0]],1)}</td>`).join("")}</tr>`:""}</table></div>${rows.length>cap?`<p class="hint">Showing the first ${cap} of ${rows.length} rows. Export CSV for all of them.</p>`:""}`:`<p class="hint">Choose at least one column.</p>`}
${RB.ds=="assoc"?`<p class="hint">Renewed on time: renewals in the period made on or before the old expiry date. Bars under 50% are amber.</p>`:""}
<div class="sig"><div>Prepared by</div><div>Noted by</div></div></section></div>`}
function rbCsv(){if(role!="super_admin")return;const cols=rbCols(),rows=rbRows(),tot=rbTotals(rows,cols);
const lines=[cols.map(c=>cq(c[1])).join(",")].concat(rows.map(r=>cols.map(c=>cq(rbFmt(c,r[c[0]]))).join(",")));if(tot)lines.push(cols.map(c=>cq(rbFmt(c,tot[c[0]]))).join(","));
dlf("report-"+RB.ds+"-"+iso(0)+".csv",lines.join("\r\n"));L("Exported report: "+RBD[RB.ds].label)}
function rbPrint(){L("Printed report: "+RBD[RB.ds].label);print()}
function rbPreset(){const n=(prompt("Name for this preset (e.g. Monthly collections by association):")||"").trim();if(!n)return;let p=[];try{p=JSON.parse(localStorage.getItem("mtpfms-rbp")||"[]")}catch(e){}
p=p.filter(x=>x.name!=n);p.push({name:n,s:JSON.parse(JSON.stringify(RB))});try{localStorage.setItem("mtpfms-rbp",JSON.stringify(p))}catch(e){}draw();toast("Preset saved in this browser")}
function rbLoad(i){let p=[];try{p=JSON.parse(localStorage.getItem("mtpfms-rbp")||"[]")}catch(e){}if(!p[i])return;RB=Object.assign(rbState(),p[i].s);rbSave();draw()}
function rbDelPreset(){let p=[];try{p=JSON.parse(localStorage.getItem("mtpfms-rbp")||"[]")}catch(e){}if(!p.length)return;
const n=(prompt("Type the name of the preset to delete:\n"+p.map(x=>"• "+x.name).join("\n"))||"").trim();if(!n)return;const k=p.filter(x=>x.name!=n);if(k.length==p.length)return toast("No preset is named "+n);
try{localStorage.setItem("mtpfms-rbp",JSON.stringify(k))}catch(e){}draw();toast("Preset deleted")}

/* ===================== Users (Super Administrator) ===================== */
const USR={list:null,err:"",busy:false,edit:null};
function usersLoad(force){if(USR.busy||(USR.list&&!force))return;USR.busy=true;USR.err="";
DB.users().then(l=>{USR.list=l},e=>{USR.err=e.message}).finally(()=>{USR.busy=false;if(view=="Users"||view=="Activity Logs")draw()})}
const userName=u=>u?(u.full_name||u.email):"";
function usersPage(){if(role!="super_admin")return `<h2>Users</h2><p>Available to the Super Administrator only.</p>`;
if(!USR.list&&!USR.err)usersLoad();const me=window.AUTH&&AUTH.user&&AUTH.user.id,L2=USR.list||[];
const when=s=>s?new Date(s).toLocaleString("en-PH",{year:"numeric",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"}):"Never";
const state=u=>!u.role?`<span class="pill Pending">No access</span>`:u.disabled_at?`<span class="pill Cancelled">Turned off</span>`:`<span class="pill Active">Active</span>`;
const editor=u=>{const self=u.user_id==me,r=u.role||"viewer",on=!u.role||!u.disabled_at;return `<tr class="uedit"><td colspan="6"><div class="note act" data-hold><b>${u.role?"Edit "+esc(userName(u)):"Give access to "+esc(u.email)}</b>
<div class="f" style="margin-top:6px"><label>Full name<input id="uname" value="${esc(u.full_name||"")}" placeholder="Shown in the header and the logs"></label>
<label>Role<select id="urole" ${self?"disabled":""}>${[["viewer","Viewer"],["admin","Administrator"],["super_admin","Super Administrator"]].map(o=>`<option value="${o[0]}" ${o[0]==r?"selected":""}>${o[1]}</option>`).join("")}</select></label>
<label class="chk" style="align-self:end"><input type="checkbox" id="uon" ${on?"checked":""} ${self?"disabled":""}> Can sign in</label></div>
${self?`<p class="hint">You cannot change your own role or turn off your own access.</p>`:""}<p class="hint">Viewer: sees holders and expiry only. Administrator (cashier side): pre-registration with the automatic MTOP No., and views holders. Cannot record payments. Super Administrator (encoder): records payments and everything else, including this page.</p>
<button class="btn" id="ugo" onclick="userSave('${u.user_id}')">${u.role?"Save changes":"Give access"}</button><button class="btn alt" onclick="USR.edit=null;draw()">Cancel</button><span id="umsg" class="err" role="alert"></span></div></td></tr>`};
return `<h2>Users</h2><p class="hint">Everyone who can sign in to MTPFMS. Turning access off keeps the person's past entries in the Activity Log.</p>
<div class="note"><b>To add a person:</b> create their login in Supabase › Authentication › Users (<i>Add user</i>, with their email and a password, or <i>Send invitation</i>). Then press <b>Refresh</b> here: they appear as <i>No access</i>. Press <b>Give access</b> and choose their role.</div>
<div class="tools"><button class="btn alt" onclick="usersLoad(true)" ${USR.busy?"disabled":""}>${USR.busy?"Loading…":"Refresh"}</button></div>
${USR.err?`<div class="panel"><p class="err" role="alert">${esc(USR.err)}</p></div>`:!USR.list?`<div class="panel" role="status">Loading users…</div>`:`<div class="panel"><div class="tw"><table class="rt"><tr><th>Name</th><th>Email</th><th>Role</th><th>Access</th><th>Last sign-in</th><th></th></tr>
${L2.map(u=>`<tr><td data-label="Name"><b>${esc(u.full_name||"—")}</b>${u.user_id==me?" <small>(you)</small>":""}</td><td data-label="Email">${esc(u.email)}</td><td data-label="Role">${u.role?ROLEN[u.role]:"—"}</td><td data-label="Access">${state(u)}</td><td data-label="Last sign-in">${when(u.last_sign_in_at)}</td><td data-label="">${USR.edit==u.user_id?"":`<button class="btn ${u.role?"alt":""} sm" onclick="USR.edit='${u.user_id}';draw()">${u.role?"Edit":"Give access"}</button>`}</td></tr>${USR.edit==u.user_id?editor(u):""}`).join("")||`<tr><td colspan="6">No login accounts found.</td></tr>`}</table></div></div>`}`}
async function userSave(id){const u=(USR.list||[]).find(x=>x.user_id==id);if(!u)return;const m=g$("umsg"),b=g$("ugo"),self=id==(AUTH.user&&AUTH.user.id);
const name=g$("uname").value.trim(),rl=self?u.role:g$("urole").value,on=self?true:g$("uon").checked;
if(!u.role&&!on){m.textContent=" Tick “Can sign in” to give access.";return}
b.disabled=true;m.textContent=" Saving…";
try{await DB.setUser(id,rl,name,on);USR.edit=null;toast("Saved "+(name||u.email));L("Updated user "+(name||u.email)+": "+ROLEN[rl]+(on?"":", access off"));usersLoad(true)}
catch(e){b.disabled=false;m.textContent=" Not saved: "+e.message}}

/* ===================== Activity Logs (filters + what changed) ===================== */
const LOGE=["VIEW","PRINT","EXPORT","IMPORT"];
const LOGA={holders:["Holder records",(t,a)=>t=="holders"&&!LOGE.includes(a)],pre:["Pre-registrations",t=>t=="pre_registrations"],holder_payments:["Payments",t=>t=="holder_payments"],holder_violations:["Violations",t=>t=="holder_violations"],associations:["Associations",t=>t=="associations"],session:["Sign-ins and sign-outs",t=>t=="session"],print:["Printing",(t,a)=>a=="PRINT"],files:["Exports and imports",(t,a)=>a=="EXPORT"||a=="IMPORT"],view:["Viewed records",(t,a)=>a=="VIEW"],mtpfms_roles:["Users and access",t=>t=="mtpfms_roles"]};
function logChanges(x){const d=x.detail||{};if(d.changed&&Object.keys(d.changed).length)return d.changed;if(x.action=="RENEW"&&d.from)return {expires_on:{from:d.from,to:d.to}};return null}
const logMe=()=>(window.AUTH&&AUTH.user&&AUTH.user.id)||"";
function logWho(l){const x=l[3];if(!x)return (window.AUTH&&(AUTH.name||(AUTH.user&&AUTH.user.email)))||ROLEN[l[1]]||"";if(x.user_name)return x.user_name;const u=x.user_id&&(USR.list||[]).find(v=>v.user_id==x.user_id);return u?userName(u):(ROLEN[x.role]||x.role||"System")}
function logItem(l){const x=l[3],ch=x&&logChanges(x),hid=x&&x.table_name=="holders"&&x.row_id&&data.some(r=>r.id==x.row_id)&&view!="Holder Profile"?x.row_id:null;
return `<li><div class="lgh"><span class="lgt">${esc(l[0])}</span><span class="lgw">${esc(logWho(l))}</span>${ROLEN[l[1]]&&ROLEN[l[1]]!=logWho(l)?`<span class="lgr">${ROLEN[l[1]]}</span>`:""}</div><div class="lga">${esc(l[2])}${hid?` <a onclick="prof(${hid},'history')">Open holder</a>`:""}</div>
${ch?`<details class="lgd"><summary>What changed (${Object.keys(ch).length})</summary><table class="lgdiff"><tr><th>Field</th><th>Before</th><th>After</th></tr>${Object.entries(ch).map(([k,v])=>`<tr><td>${esc(DB.logLabel(k))}</td><td><del>${esc(DB.logValue(k,v&&v.from))}</del></td><td><ins>${esc(DB.logValue(k,v&&v.to))}</ins></td></tr>`).join("")}</table></details>`:""}</li>`}
function logRows(){const q=lc(flt.q),a=flt.la,u=flt.lu,f=flt.lf,t=flt.lt;
return log.filter(l=>{const x=l[3];if(q&&!lc(l[2]+" "+logWho(l)).includes(q))return false;
if(a){if(a=="now"){if(x)return false}else if(!x||!LOGA[a]||!LOGA[a][1](x.table_name,x.action))return false}
if(u&&(x?x.user_id:logMe())!=u)return false;if((f||t)&&x){const d=localDay(x.at);if(f&&d<f||t&&d>t)return false}else if((f||t)&&!x)return false;return true})}
function logs(){if(role!="super_admin")return `<h2>Activity Logs</h2><p>Available to the Super Administrator only.</p>`;
if(!USR.list&&!USR.err&&!USR.busy)usersLoad();const rows=logRows(),cap=300,us=(USR.list||[]).filter(x=>x.role);
return `<h2>Activity Logs</h2><p class="hint">Everything each account does: sign-ins, pre-registrations, changes, payments, printing, exports and viewed records. Only Super Administrators can open this page. Nobody can edit or remove entries in the app. Open “What changed” to see the old and new values. ${log.filter(l=>l[3]).length} entries loaded (newest first).</p>
<div class="tools"><input id="q" placeholder="Search action or person" value="${esc(flt.q)}" oninput="flt.q=this.value;redraw()">
<label>${vh("Type")}<select onchange="flt.la=this.value;draw()"><option value="">All types</option>${Object.entries(LOGA).map(([k,v])=>`<option value="${k}" ${k==flt.la?"selected":""}>${v[0]}</option>`).join("")}<option value="now" ${flt.la=="now"?"selected":""}>Mine since this page loaded</option></select></label>
<label>${vh("Person")}<select onchange="flt.lu=this.value;draw()"><option value="">Everyone</option>${us.map(x=>`<option value="${x.user_id}" ${x.user_id==flt.lu?"selected":""}>${esc(userName(x))}</option>`).join("")}</select></label>
<label class="chk">From <input type="date" value="${esc(flt.lf)}" onchange="flt.lf=this.value;draw()"></label><label class="chk">To <input type="date" value="${esc(flt.lt)}" onchange="flt.lt=this.value;draw()"></label>
${flt.q||flt.la||flt.lu||flt.lf||flt.lt?`<button class="btn alt" onclick="flt.q='';flt.la='';flt.lu='';flt.lf='';flt.lt='';draw()">Clear filters</button>`:""}<button class="btn alt" onclick="logCsv()">Export CSV</button></div>
<div class="panel"><h3>${rows.length} entr${rows.length==1?"y":"ies"}</h3>${rows.length?`<ul class="lgl">${rows.slice(0,cap).map(logItem).join("")}</ul>`:`<p class="hint">No entries match these filters.</p>`}
${rows.length>cap?`<p class="hint">Showing the first ${cap} matches. Narrow the filters or export CSV.</p>`:""}<div class="tools" style="margin-top:10px"><button class="btn alt" id="lmore" onclick="logMore()">Load older entries</button></div></div>`}
async function logMore(){const b=g$("lmore");if(b){b.disabled=true;b.textContent="Loading…"}try{const n=await DB.moreLog();draw();toast(n?"Loaded "+n+" older entries":"No older entries")}catch(e){toast("Could not load: "+e.message);if(b){b.disabled=false;b.textContent="Load older entries"}}}
function logCsv(){const rows=logRows();dlf("activity-log-"+iso(0)+".csv",[["Time","Person","Role","Action","Changes"].map(cq).join(",")].concat(rows.map(l=>{const ch=l[3]&&logChanges(l[3]);
return [l[0],logWho(l),ROLEN[l[1]]||l[1]||"",l[2],ch?Object.entries(ch).map(([k,v])=>DB.logLabel(k)+": "+DB.logValue(k,v&&v.from)+" → "+DB.logValue(k,v&&v.to)).join("; "):""].map(cq).join(",")})).join("\r\n"));L("Exported activity log")}
