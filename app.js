import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

const LOCALES=["RECTA","DONATO","DOCTA","RUTA 20","YRIGOYEN","LIBERTADOR","7 SOLES"];
const DIAS=["domingo","lunes","martes","miércoles","jueves","viernes","sábado"];
const $=s=>document.querySelector(s);
const fmt=n=>"$"+Math.round(Number(n)||0).toLocaleString("es-AR");
const fmtD=s=>{if(!s)return"";const [y,m,d]=s.split("-");return d+"/"+m+"/"+y.slice(2)};
const norm=s=>(s||"").toString().normalize("NFD").replace(/[̀-ͯ]/g,"").toLowerCase().replace(/\s+/g," ").trim();
const today=()=>{const d=new Date();d.setMinutes(d.getMinutes()-d.getTimezoneOffset());return d.toISOString().slice(0,10)};
const esc=s=>(s==null?"":String(s)).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const parseMonto=s=>{s=(s||"").toString().trim().replace(/\$/g,"").replace(/\s/g,"");if(!s)return NaN;
  if(s.includes(",")){s=s.replace(/\./g,"").replace(",",".")}else if((s.match(/\./g)||[]).length>1||/\.\d{3}$/.test(s)){s=s.replace(/\./g,"")}
  return Number(s)};
const store={get(k){try{return localStorage.getItem(k)}catch(e){return null}},set(k,v){try{localStorage.setItem(k,v)}catch(e){}}};
const uid=()=>crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2);

const configurado=!SUPABASE_URL.includes("TU-PROYECTO")&&!SUPABASE_ANON_KEY.includes("PEGAR");
const sb=configurado?createClient(SUPABASE_URL,SUPABASE_ANON_KEY):null;

let myId=null,isOwner=false,seesAll=false,perfil=null;
let lectura=null, leyendo=false, lectTurno=0, lectErr=null, fotoBlob=null;
let admRows=[]; let admList=[]; let perfiles=[]; let names={};
let loaded=false;
let facturas=[];
let canal=null;
let toastT;
function toast(m){const t=$("#toast");t.textContent=m;t.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>t.hidden=true,3200)}
function status(m){const b=$("#status");if(!m){b.hidden=true;return}b.textContent=m;b.hidden=false}
const myLocal=()=>perfil&&perfil.local||"";

/* ---------- tabs ---------- */
const views=["cargar","adm","rend","prov"];
function show(v){if(!views.includes(v))v="cargar";
  views.forEach(x=>{$("#v-"+x).hidden=x!==v;document.querySelector('nav [data-view="'+x+'"]').setAttribute("aria-selected",x===v)});
  // No tocar la dirección si trae datos de login (vuelta desde el email de Supabase)
  if(location.hash!=="#"+v&&!/[=&]/.test(location.hash))history.replaceState(null,"","#"+v)}
document.querySelectorAll("nav button").forEach(b=>b.addEventListener("click",()=>show(b.dataset.view)));
window.addEventListener("hashchange",()=>show(location.hash.slice(1)));
show(location.hash.slice(1)||"cargar");

/* ---------- login ---------- */
let modo="entrar";
function setModo(m){modo=m;
  $("#nombreBox").hidden=m!=="crear";
  $("#loginBtn").textContent=m==="crear"?"Crear cuenta":"Entrar";
  $("#toggleMode").textContent=m==="crear"?"Ya tengo cuenta":"Crear cuenta nueva";
  $("#l-pass").autocomplete=m==="crear"?"new-password":"current-password";
  $("#loginMsg").textContent=""}
$("#toggleMode").addEventListener("click",()=>setModo(modo==="crear"?"entrar":"crear"));
const loginMsg=(t,bad)=>{const m=$("#loginMsg");m.textContent=t;m.style.color=bad?"var(--bad)":"var(--ok)"};
$("#loginForm").addEventListener("submit",async e=>{
  e.preventDefault(); if(!sb)return loginMsg("Falta configurar Supabase.",true);
  const email=$("#l-email").value.trim(), password=$("#l-pass").value, nombre=$("#l-nombre").value.trim();
  if(!email||!password)return loginMsg("Completá email y contraseña.",true);
  if(modo==="crear"&&!nombre)return loginMsg("Poné tu nombre así la dueña sabe quién sos.",true);
  if(password.length<6)return loginMsg("La contraseña tiene que tener al menos 6 caracteres.",true);
  const btn=$("#loginBtn"); btn.disabled=true;
  try{
    if(modo==="crear"){
      const {data,error}=await sb.auth.signUp({email,password,options:{data:{nombre},emailRedirectTo:location.origin+location.pathname}});
      if(error)throw error;
      if(!data.session)loginMsg("Cuenta creada. Revisá tu email para confirmarla y después entrá.");
    }else{
      const {error}=await sb.auth.signInWithPassword({email,password});
      if(error)throw error;
    }
  }catch(err){
    const m=(err&&err.message)||"";
    loginMsg(/invalid login/i.test(m)?"Email o contraseña incorrectos.":/already registered/i.test(m)?"Ese email ya tiene cuenta. Entrá con tu contraseña.":/not confirmed/i.test(m)?"Todavía no confirmaste tu email. Revisá tu correo.":"No se pudo: "+m,true);
  }finally{btn.disabled=false}
});
$("#forgotBtn").addEventListener("click",async()=>{
  const email=$("#l-email").value.trim(); if(!email)return loginMsg("Escribí tu email y tocá de nuevo “Olvidé mi contraseña”.",true);
  if(!sb)return;
  const {error}=await sb.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname});
  loginMsg(error?"No se pudo enviar el email.":"Te mandamos un email para cambiar la contraseña.",!!error);
});
$("#logoutBtn").addEventListener("click",async()=>{await sb.auth.signOut()});

/* ---------- form ---------- */
$("#f-fecha").value=today();
const savedLocal=store.get("rf-local"); if(savedLocal)$("#f-local").value=savedLocal;
$("#f-local").addEventListener("change",e=>{store.set("rf-local",e.target.value);renderLast()});
function applyLocalLock(){
  const l=myLocal(), sel=$("#f-local"), info=$("#localFijo");
  if(l&&!seesAll){sel.value=l;sel.disabled=true;info.hidden=false;info.textContent="Tu usuario está asignado a "+l+"."}
  else{sel.disabled=false;info.hidden=true}
}
function admMatch(p){const n=norm(p);if(!n)return null;return admList.find(a=>{const x=norm(a);return x&&(n===x||n.includes(x)||(x.includes(n)&&n.length>=4))})||null}
let lastSuggested=null;
function updatePago(){
  const m=admMatch($("#f-prov").value), note=$("#admNote");
  if(m){note.hidden=false;note.textContent="“"+m+"” normalmente lo paga ADM. Si la pagaste de caja, cambialo.";
    if(!document.querySelector('input[name="pago"]:checked')||lastSuggested===null){$("#p-adm").checked=true;lastSuggested=m}}
  else{note.hidden=true;lastSuggested=null}
  checkDup();
}
function checkDup(){
  const p=norm($("#f-prov").value), n=norm($("#f-nro").value), d=$("#dupNote");
  if(!p||!n){d.hidden=true;return}
  const f=facturas.find(x=>norm(x.proveedor)===p&&norm(x.nro)===n);
  if(f){d.hidden=false;d.textContent="Ojo: esta factura ya se cargó ("+f.local+", "+fmtD(f.fecha)+", "+fmt(f.monto)+"). Revisá que no esté duplicada."}else d.hidden=true;
}
$("#f-prov").addEventListener("input",updatePago);
$("#f-nro").addEventListener("input",checkDup);

function limpiarForm(){
  ["#f-prov","#f-nro","#f-monto","#f-obs","#f-vence"].forEach(s=>$(s).value="");
  $("#f-foto").value=""; fotoBlob=null; document.querySelectorAll('input[name="pago"]').forEach(r=>r.checked=false);
  $("#admNote").hidden=true;$("#dupNote").hidden=true;lastSuggested=null;
  lectura=null;lectErr=null;clearLeido();$("#fotoPrev").style.backgroundImage="";$("#fotoPrev").textContent="Sin foto";$("#f-fecha").value=today();
  setLect("","Sacá la foto y la app lee sola el número de factura y el monto.");
}

$("#form").addEventListener("submit",async e=>{
  e.preventDefault();
  const msg=$("#formMsg"); msg.textContent=""; msg.style.color="";
  const local=$("#f-local").value, fecha=$("#f-fecha").value, proveedor=$("#f-prov").value.trim();
  const monto=parseMonto($("#f-monto").value); const pago=(document.querySelector('input[name="pago"]:checked')||{}).value;
  const falta=[]; if(!local)falta.push("local"); if(!fecha)falta.push("fecha"); if(!proveedor)falta.push("proveedor");
  if(!(monto>0))falta.push("monto"); if(!pago)falta.push("cómo se paga");
  if(falta.length){msg.textContent="Falta completar: "+falta.join(", ")+".";msg.style.color="var(--bad)";return}
  if(!myId){msg.textContent="Tenés que entrar con tu cuenta para guardar facturas.";msg.style.color="var(--bad)";return}
  const bad=t=>{msg.textContent=t;msg.style.color="var(--bad)"};
  if(!fotoBlob)return bad("Falta la foto de la factura. Sin foto no se puede guardar.");
  if(leyendo)return bad("Esperá a que termine de leer la foto.");
  if(lectura&&!lectura.legible)return bad("La foto no se lee bien. Sacá otra antes de guardar.");
  if(!lectura&&lectErr!=="sin-lector")return bad("La foto todavía no se pudo leer. Sacala de nuevo.");
  const dif=diffs();
  const alertas=dif.map(d=>d.txt); if(!lectura)alertas.push("Foto sin verificar: la app no pudo leerla, datos cargados a mano");
  if(lectura&&lectura.legible&&lectura.proveedor&&norm(proveedor)&&!norm(lectura.proveedor).includes(norm(proveedor).split(" ")[0])&&!norm(proveedor).includes(norm(lectura.proveedor).split(" ")[0]))alertas.push("Proveedor cargado “"+proveedor+"” y la foto dice “"+lectura.proveedor+"”");
  const btn=$("#saveBtn"); btn.disabled=true; btn.textContent="Guardando…";
  try{
    const path=myId+"/"+uid()+".jpg";
    const up=await sb.storage.from("facturas").upload(path,fotoBlob,{contentType:"image/jpeg"});
    if(up.error)throw up.error;
    const obsUser=$("#f-obs").value.trim();
    const row={local,fecha,proveedor,tipo_comp:$("#f-tipo").value,nro:$("#f-nro").value.trim(),monto,
      pago,estado:pago==="caja"?"pagada-caja":"pendiente",vence:$("#f-vence").value||null,
      obs:(alertas.length?"⚠ "+alertas.join(" · ")+(obsUser?" — ":""):"")+obsUser,
      alertas,verificada:!!(lectura&&lectura.legible),
      lectura:lectura?{proveedor:lectura.proveedor||null,tipoComp:lectura.tipoComp||null,nro:lectura.nro||null,fecha:lectura.fecha||null,total:lectura.total==null?null:lectura.total}:null,
      foto_path:path};
    const ins=await sb.from("facturas").insert(row);
    if(ins.error)throw ins.error;
    limpiarForm();
    toast(alertas.length?"Guardada con aviso: "+alertas[0]:"Factura guardada: "+proveedor+" "+fmt(monto));
    cargarDatos();
  }catch(err){console.error(err);msg.style.color="var(--bad)";
    msg.textContent=/row-level security|permission|unauthorized/i.test((err&&err.message)||"")?"Tu usuario no tiene permiso para cargar. Avisale a la dueña de la app.":"No se pudo guardar. Revisá la conexión y probá de nuevo."}
  finally{btn.disabled=false;btn.textContent="Guardar factura"}
});

/* ---------- foto: achicar y leer con IA ---------- */
async function comprimir(file,max=1600,calidad=.82){
  const bmp=await createImageBitmap(file).catch(()=>null);
  if(!bmp)return null;
  const k=Math.min(1,max/Math.max(bmp.width,bmp.height));
  const c=document.createElement("canvas");c.width=Math.round(bmp.width*k);c.height=Math.round(bmp.height*k);
  c.getContext("2d").drawImage(bmp,0,0,c.width,c.height);
  return new Promise(r=>c.toBlob(b=>r(b),"image/jpeg",calidad));
}
const aBase64=blob=>new Promise((res,rej)=>{const fr=new FileReader();fr.onload=()=>res(String(fr.result).split(",")[1]);fr.onerror=rej;fr.readAsDataURL(blob)});

const fieldMap={proveedor:"#f-prov",tipoComp:"#f-tipo",nro:"#f-nro",fecha:"#f-fecha",total:"#f-monto",vence:"#f-vence"};
function setLect(cls,txt){const l=$("#lect");l.className="lect "+(cls||"");l.textContent=txt}
function clearLeido(){["f-fecha","f-prov","f-tipo","f-nro","f-monto"].forEach(id=>{$("#l-"+id).hidden=true;$("#"+id).classList.remove("difiere")})}
const digits=s=>(s||"").toString().replace(/\D/g,"");
const nroKey=s=>{const p=(s||"").toString().split(/[-\s\/]/).map(x=>digits(x).replace(/^0+/,"")).filter(Boolean);return p.join("-")};
function diffs(){
  const out=[]; if(!lectura||!lectura.legible)return out;
  const m=parseMonto($("#f-monto").value);
  if(lectura.total!=null&&m>0&&Math.abs(m-Number(lectura.total))>1)out.push({campo:"f-monto",txt:"Monto cargado "+fmt(m)+" y la foto dice "+fmt(lectura.total)});
  const n=$("#f-nro").value.trim();
  if(lectura.nro&&n&&nroKey(n)!==nroKey(lectura.nro))out.push({campo:"f-nro",txt:"N° cargado "+n+" y la foto dice "+lectura.nro});
  const f=$("#f-fecha").value;
  if(lectura.fecha&&f&&f!==lectura.fecha)out.push({campo:"f-fecha",txt:"Fecha cargada "+fmtD(f)+" y la foto dice "+fmtD(lectura.fecha)});
  return out;
}
function markDiffs(){["f-monto","f-nro","f-fecha"].forEach(id=>$("#"+id).classList.remove("difiere"));diffs().forEach(d=>$("#"+d.campo).classList.add("difiere"))}
["#f-monto","#f-nro","#f-fecha"].forEach(x=>$(x).addEventListener("input",markDiffs));

$("#f-foto").addEventListener("change",async()=>{
  const file=$("#f-foto").files[0];
  const turno=++lectTurno;
  lectura=null; lectErr=null; fotoBlob=null; clearLeido();
  const pv=$("#fotoPrev");
  if(!file){pv.style.backgroundImage="";pv.textContent="Sin foto";leyendo=false;setLect("","Sacá la foto y la app lee sola el número de factura y el monto.");return}
  leyendo=true;
  setLect("wait","Preparando la foto…");
  const blob=await comprimir(file);
  if(turno!==lectTurno)return;
  if(!blob){leyendo=false;lectErr="foto";setLect("bad","No se pudo usar esa imagen. Sacá la foto de nuevo con la cámara.");return}
  fotoBlob=blob;
  try{pv.style.backgroundImage="url("+URL.createObjectURL(blob)+")";pv.textContent=""}catch(e){}
  setLect("wait","Leyendo la foto… (puede tardar unos segundos)");
  try{
    const {data,error}=await sb.functions.invoke("leer-factura",{body:{image:await aBase64(blob),mediaType:"image/jpeg"}});
    if(turno!==lectTurno)return;
    if(error){const st=error.context&&error.context.status;const e2=new Error("fn");e2.status=st;throw e2}
    lectura=data&&typeof data==="object"?data:{legible:false,motivo:"No se pudo interpretar la foto"};
    if(lectura.total!=null)lectura.total=Number(lectura.total);
    if(!lectura.legible||!lectura.nro||!(lectura.total>0)){
      lectura.legible=false;
      setLect("bad","La foto no se lee bien"+(lectura.motivo?": "+lectura.motivo:"")+". Sacá otra foto, con la factura entera, derecha y con buena luz. Sin una foto legible no se puede guardar.");
    }else{
      for(const k in fieldMap){const v=lectura[k];if(v==null||v==="")continue;const el=$(fieldMap[k]);
        if(k==="total")el.value=String(v).replace(".",",");else if(k==="tipoComp"){if([...el.options].some(o=>o.value===v))el.value=v}else el.value=v;
        const lid="#l-"+fieldMap[k].slice(1); if($(lid))$(lid).hidden=false}
      setLect("ok","Foto leída: "+(lectura.tipoComp||"comprobante")+" "+lectura.nro+" por "+fmt(lectura.total)+(lectura.proveedor?" de "+lectura.proveedor:"")+". Revisá que esté bien; si cambiás algo, queda anotado en observaciones.");
      updatePago();
    }
  }catch(e){
    if(turno!==lectTurno)return;
    lectura=null;
    if(e&&e.status===429){lectErr="espera";setLect("bad","Se hicieron muchas lecturas seguidas. Esperá un minuto y volvé a elegir la foto.")}
    else{lectErr="sin-lector";setLect("wait","Esta vez no se pudo leer la foto automáticamente. Completá los datos a mano: la factura queda marcada como “sin verificar”.")}
  }finally{if(turno===lectTurno)leyendo=false}
  markDiffs();
});

/* ---------- ver fotos ---------- */
function fotoLink(f){if(!f.fotoPath)return"";return ' <a href="#" data-foto="'+esc(f.fotoPath)+'">ver foto</a>'}
document.addEventListener("click",async e=>{
  const a=e.target.closest&&e.target.closest("a[data-foto]"); if(!a)return;
  e.preventDefault();
  const {data,error}=await sb.storage.from("facturas").createSignedUrl(a.dataset.foto,3600);
  if(error||!data){toast("No se pudo abrir la foto.");return}
  $("#fotoGrande").src=data.signedUrl; $("#fotoDialog").showModal();
});
$("#fotoCerrar").addEventListener("click",()=>{$("#fotoDialog").close();$("#fotoGrande").removeAttribute("src")});

/* ---------- render ---------- */
const alertPill=f=>(f.alertas&&f.alertas.length)?' <span class="pill alerta" title="'+esc(f.alertas.join(" · "))+'">⚠ Revisar</span>':'';
function estadoPill(f){return estadoPill0(f)+alertPill(f)}
function estadoPill0(f){if(f.pago==="caja")return'<span class="pill caja">Pagada de caja</span>';
  if(f.estado==="pagada")return'<span class="pill pagada">ADM pagó '+esc(fmtD(f.pagoFecha))+'</span>';return'<span class="pill pend">Pendiente ADM</span>'}
const who=id=>esc(names[id]||"");
function obsHtml(f){const o=f.obs||"";if(o.startsWith("⚠")){const i=o.indexOf(" — ");return '<span class="alertxt">'+esc(i>0?o.slice(0,i):o)+'</span>'+(i>0?'<br>'+esc(o.slice(i+3)):'')}return esc(o)}

function renderLast(){
  const loc=$("#f-local").value; $("#lastLocal").textContent=loc?"· "+loc:"· todos los locales";
  const rows=facturas.filter(f=>!loc||f.local===loc).slice(0,8);
  const w=$("#lastWrap");
  if(!loaded){w.innerHTML='<div class="empty">Cargando…</div>';return}
  if(!rows.length){w.innerHTML='<div class="empty">Todavía no hay facturas cargadas'+(loc?" para "+esc(loc):"")+'.</div>';return}
  w.innerHTML='<table><thead><tr><th>Fecha</th><th>Proveedor</th><th>Comprobante</th><th class="num">Monto</th><th>Pago</th></tr></thead><tbody>'+
    rows.map(f=>'<tr><td>'+fmtD(f.fecha)+'</td><td>'+esc(f.proveedor)+(loc?"":' <span class="muted">· '+esc(f.local)+'</span>')+'</td><td>'+esc(f.tipoComp)+' '+esc(f.nro)+fotoLink(f)+'</td><td class="num">'+fmt(f.monto)+'</td><td>'+estadoPill(f)+'</td></tr>').join("")+'</tbody></table>';
}

function renderAdm(){
  const pend=facturas.filter(f=>f.pago==="adm"&&f.estado!=="pagada");
  const b=$("#badgeAdm"); b.hidden=!pend.length; b.textContent=pend.length;
  $("#admTitle").textContent=seesAll?"Facturas a pagar por ADM":"Tus facturas que tiene que pagar ADM";
  $("#admSub").textContent=seesAll?"Agrupadas por proveedor. Cuando ADM la paga, se marca acá con la fecha y el medio de pago.":"Cuando ADM las paga, cambian a Pagada.";
  const tot=pend.reduce((s,f)=>s+f.monto,0);
  const t=today(); const venc=pend.filter(f=>f.vence&&f.vence<=t);
  const pag30=facturas.filter(f=>f.pago==="adm"&&f.estado==="pagada"&&f.pagoFecha&&(new Date(t)-new Date(f.pagoFecha))/864e5<=30);
  $("#admTiles").innerHTML=
    '<div class="tile"><div class="k">Total pendiente</div><div class="v">'+fmt(tot)+'</div></div>'+
    '<div class="tile"><div class="k">Facturas pendientes</div><div class="v">'+pend.length+'</div></div>'+
    '<div class="tile'+(venc.length?' alert':'')+'"><div class="k">Vencidas o vencen hoy</div><div class="v">'+venc.length+(venc.length?' · '+fmt(venc.reduce((s,f)=>s+f.monto,0)):'')+'</div></div>'+
    '<div class="tile"><div class="k">Pagado últimos 30 días</div><div class="v">'+fmt(pag30.reduce((s,f)=>s+f.monto,0))+'</div></div>';
  const g=$("#admGroups");
  if(!loaded){g.innerHTML='<div class="card empty">Cargando…</div>';return}
  if(!pend.length){g.innerHTML='<div class="card empty">No hay facturas pendientes de pago por ADM.</div>';return}
  const gm=$("#a-group").value, fl=$("#a-local").value;
  const list=pend.filter(f=>!fl||f.local===fl);
  if(!list.length){g.innerHTML='<div class="card empty">No hay pendientes para '+esc(fl)+'.</div>';return}
  const keyOf=f=>gm==="local"?f.local:gm==="fecha"?f.fecha:gm==="vence"?(f.vence||"~"):f.proveedor.trim().toUpperCase();
  const label=k=>gm==="fecha"?fmtD(k)+" · "+DIAS[new Date(k+"T12:00").getDay()]:gm==="vence"?(k==="~"?"Sin vencimiento":"Vence "+fmtD(k)+" · "+DIAS[new Date(k+"T12:00").getDay()]+(k<t?" (vencida)":k===t?" (hoy)":"")):k;
  const by={}; list.forEach(f=>{const k=keyOf(f);(by[k]=by[k]||[]).push(f)});
  const keys=Object.keys(by).sort((a,b)=>gm==="fecha"||gm==="vence"?a.localeCompare(b):gm==="local"?LOCALES.indexOf(a)-LOCALES.indexOf(b):by[b].reduce((s,f)=>s+f.monto,0)-by[a].reduce((s,f)=>s+f.monto,0));
  g.innerHTML=keys.map(k=>{const fs=by[k].sort((a,b)=>(a.vence||a.fecha).localeCompare(b.vence||b.fecha));
    return '<div class="group"><h3><span>'+esc(label(k))+' <span class="muted" style="font:400 14px var(--body);text-transform:none">· '+fs.length+(fs.length===1?' factura':' facturas')+'</span></span><span class="money">'+fmt(fs.reduce((s,f)=>s+f.monto,0))+'</span></h3><div class="tablewrap"><table><thead><tr><th>Fecha</th><th>Local</th>'+(gm!=="prov"?'<th>Proveedor</th>':'')+'<th>Comprobante</th><th>Vence</th><th class="num">Monto</th>'+(seesAll?'<th></th>':'')+'</tr></thead><tbody>'+
    fs.map(f=>'<tr><td>'+fmtD(f.fecha)+'</td><td>'+esc(f.local)+(seesAll&&names[f._owner]?'<div class="muted" style="font-size:13px">'+who(f._owner)+'</div>':'')+'</td>'+(gm!=="prov"?'<td>'+esc(f.proveedor)+'</td>':'')+'<td>'+esc(f.tipoComp)+' '+esc(f.nro)+fotoLink(f)+(f.obs?'<div class="muted" style="font-size:13px">'+obsHtml(f)+'</div>':'')+'</td><td'+(f.vence&&f.vence<=t?' style="color:var(--bad);font-weight:700"':'')+'>'+(f.vence?fmtD(f.vence):'–')+'</td><td class="num">'+fmt(f.monto)+'</td>'+(seesAll?'<td><button class="btn small ghost" data-pay="'+esc(f.id)+'" type="button">Marcar pagada</button></td>':'')+'</tr>').join("")+
    '</tbody></table></div></div>'}).join("");
}
$("#admGroups").addEventListener("click",e=>{
  const p=e.target.getAttribute&&e.target.getAttribute("data-pay");
  if(p){const tr=e.target.closest("tr");if(tr.nextElementSibling&&tr.nextElementSibling.classList.contains("payrow"))return;
    const k="pf"+Math.random().toString(36).slice(2,8);
    const r=document.createElement("tr");r.className="payrow";
    r.innerHTML='<td colspan="8"><form class="payform"><div><label for="'+k+'f">Fecha de pago</label><input type="date" id="'+k+'f" value="'+today()+'"></div><div><label for="'+k+'m">Medio</label><select id="'+k+'m"><option>Transferencia</option><option>Cheque</option><option>Efectivo ADM</option><option>E-cheq</option></select></div><div><label for="'+k+'r">N° cheque / operación</label><input id="'+k+'r"></div><div class="actions"><button class="btn small" type="submit">Confirmar</button><button class="btn small ghost" type="button" data-cancel="1">Cancelar</button></div></form></td>';
    r.querySelector("form").dataset.id=p; tr.after(r);return}
  if(e.target.getAttribute&&e.target.getAttribute("data-cancel")){e.target.closest("tr").remove()}
});
$("#admGroups").addEventListener("submit",async e=>{
  e.preventDefault(); const fm=e.target; const id=fm.dataset.id;
  const btn=fm.querySelector('button[type="submit"]'); btn.disabled=true;
  const ins=fm.querySelectorAll("input");
  const {error}=await sb.from("facturas").update({estado:"pagada",pago_fecha:ins[0].value||today(),pago_medio:fm.querySelector("select").value,pago_ref:ins[1].value.trim(),pagado_por:myId}).eq("id",id);
  if(error){btn.disabled=false;toast("No se pudo guardar el pago.");return}
  toast("Marcada como pagada"); cargarDatos();
});

function filtered(){
  const l=$("#r-local").value,d=$("#r-desde").value,h=$("#r-hasta").value,t=$("#r-tipo").value;
  return facturas.filter(f=>(!l||f.local===l)&&(!d||f.fecha>=d)&&(!h||f.fecha<=h)&&
    (!t||(t==="caja"&&f.pago==="caja")||(t==="adm-pend"&&f.pago==="adm"&&f.estado!=="pagada")||(t==="adm-pag"&&f.pago==="adm"&&f.estado==="pagada")||(t==="alerta"&&f.alertas&&f.alertas.length)));
}
function renderRend(){
  $("#rendSub").textContent=seesAll?"Todo lo cargado por todos los locales, con filtros. Sirve para cruzar con los GASTOS de las planillas de caja.":"Lo que cargaste vos, con filtros.";
  const rows=filtered().slice().sort((a,b)=>b.fecha.localeCompare(a.fecha));
  const caja=rows.filter(f=>f.pago==="caja"),ap=rows.filter(f=>f.pago==="adm"&&f.estado!=="pagada"),ag=rows.filter(f=>f.pago==="adm"&&f.estado==="pagada");
  const S=a=>a.reduce((s,f)=>s+f.monto,0);
  const al=rows.filter(f=>f.alertas&&f.alertas.length);
  $("#rendTiles").innerHTML='<div class="tile"><div class="k">Total facturas</div><div class="v">'+fmt(S(rows))+'</div></div><div class="tile"><div class="k">Pagado de caja</div><div class="v">'+fmt(S(caja))+'</div></div><div class="tile"><div class="k">ADM pendiente</div><div class="v">'+fmt(S(ap))+'</div></div><div class="tile"><div class="k">ADM pagado</div><div class="v">'+fmt(S(ag))+'</div></div><div class="tile'+(al.length?' alert':'')+'"><div class="k">Para revisar (⚠)</div><div class="v">'+al.length+'</div></div>';
  const locs=LOCALES.map(l=>{const r=rows.filter(f=>f.local===l);return{l,n:r.length,c:S(r.filter(f=>f.pago==="caja")),p:S(r.filter(f=>f.pago==="adm"&&f.estado!=="pagada")),g:S(r.filter(f=>f.pago==="adm"&&f.estado==="pagada"))}}).filter(x=>x.n);
  $("#rendByLocal").innerHTML=locs.length?'<table><thead><tr><th>Local</th><th class="num">Facturas</th><th class="num">De caja</th><th class="num">ADM pendiente</th><th class="num">ADM pagado</th></tr></thead><tbody>'+
    locs.map(x=>'<tr><td>'+x.l+'</td><td class="num">'+x.n+'</td><td class="num">'+fmt(x.c)+'</td><td class="num">'+fmt(x.p)+'</td><td class="num">'+fmt(x.g)+'</td></tr>').join("")+'</tbody></table>':'<div class="empty">'+(loaded?'No hay facturas con estos filtros.':'Cargando…')+'</div>';
  const canDel=seesAll;
  $("#rendTable").innerHTML=rows.length?'<table><thead><tr><th>Fecha</th><th>Local</th><th>Proveedor</th><th>Comprobante</th><th class="num">Monto</th><th>Pago</th><th>Obs.</th>'+(canDel?'<th></th>':'')+'</tr></thead><tbody>'+
    rows.map(f=>'<tr><td>'+fmtD(f.fecha)+'</td><td>'+esc(f.local)+(seesAll&&names[f._owner]?'<div class="muted" style="font-size:13px">'+who(f._owner)+'</div>':'')+'</td><td>'+esc(f.proveedor)+'</td><td>'+esc(f.tipoComp)+' '+esc(f.nro)+fotoLink(f)+'</td><td class="num">'+fmt(f.monto)+'</td><td>'+estadoPill(f)+(f.pagoMedio?'<div class="muted" style="font-size:13px">'+esc(f.pagoMedio)+(f.pagoRef?' '+esc(f.pagoRef):'')+'</div>':'')+'</td><td style="max-width:240px">'+obsHtml(f)+'</td>'+(canDel?'<td><button class="del" data-del="'+esc(f.id)+'" type="button">Borrar</button></td>':'')+'</tr>').join("")+'</tbody></table>':'';
}
["#r-local","#r-desde","#r-hasta","#r-tipo"].forEach(s=>$(s).addEventListener("input",renderRend));
["#a-group","#a-local"].forEach(s=>$(s).addEventListener("input",renderAdm));
{const gsv=store.get("rf-agrupar");if(gsv)$("#a-group").value=gsv}
$("#a-group").addEventListener("change",e=>store.set("rf-agrupar",e.target.value));
let delArm=null;
$("#rendTable").addEventListener("click",async e=>{
  const id=e.target.getAttribute&&e.target.getAttribute("data-del"); if(!id)return;
  if(delArm!==id){delArm=id;e.target.textContent="¿Seguro? Tocá de nuevo";setTimeout(()=>{if(delArm===id){delArm=null;renderRend()}},4000);return}
  delArm=null;
  const f=facturas.find(x=>x.id===id);
  const {error}=await sb.from("facturas").delete().eq("id",id);
  if(error){toast("No se pudo borrar.");return}
  if(f&&f.fotoPath)await sb.storage.from("facturas").remove([f.fotoPath]);
  toast("Factura borrada"); cargarDatos();
});
$("#copyCsv").addEventListener("click",async()=>{
  const rows=filtered().slice().sort((a,b)=>a.fecha.localeCompare(b.fecha));
  const head=["Fecha","Local","Proveedor","Comprobante","Nro","Monto","Pago","Estado","Vence","Fecha pago","Medio pago","Ref pago","Observaciones"];
  const lines=[head.join("\t")].concat(rows.map(f=>[fmtD(f.fecha),f.local,f.proveedor,f.tipoComp,f.nro,String(Math.round(f.monto*100)/100).replace(".",","),f.pago==="caja"?"Caja":"ADM",f.pago==="caja"?"Pagada de caja":(f.estado==="pagada"?"Pagada ADM":"Pendiente ADM"),fmtD(f.vence),fmtD(f.pagoFecha),f.pagoMedio||"",f.pagoRef||"",(f.obs||"").replace(/\s+/g," ")].join("\t")));
  try{await navigator.clipboard.writeText(lines.join("\n"));$("#copyMsg").textContent=rows.length+" filas copiadas. Pegalas en una planilla."}catch(e){$("#copyMsg").textContent="Tu navegador no dejó copiar."}
});

/* ---------- config ---------- */
function renderProv(){
  $("#provChips").innerHTML=admRows.length?admRows.map(p=>'<span class="chip">'+esc(p.nombre)+(isOwner?'<button type="button" aria-label="Quitar '+esc(p.nombre)+'" data-rm="'+p.id+'">×</button>':'')+'</span>').join(""):'<span class="muted">Todavía no hay proveedores en la lista.</span>';
  $("#provForm").hidden=!isOwner;
  $("#provHint").textContent=isOwner?"Los cambios se aplican al instante en todos los locales.":"Solo la dueña de la app cambia esta lista.";
  const all=new Set(admList); facturas.forEach(f=>all.add(f.proveedor.trim()));
  $("#provList").innerHTML=[...all].sort().map(p=>'<option value="'+esc(p)+'">').join("");
}
$("#provForm").addEventListener("submit",async e=>{e.preventDefault();const v=$("#provNew").value.trim();if(!v)return;
  if(admList.some(a=>norm(a)===norm(v))){toast("Ya está en la lista");return}
  $("#provNew").value="";
  const {error}=await sb.from("proveedores_adm").insert({nombre:v});
  if(error)toast("No se pudo guardar el cambio."); else cargarDatos()});
$("#provChips").addEventListener("click",async e=>{const id=e.target.getAttribute&&e.target.getAttribute("data-rm");if(id==null)return;
  const {error}=await sb.from("proveedores_adm").delete().eq("id",id);
  if(error)toast("No se pudo guardar el cambio."); else cargarDatos()});

function renderPeople(){
  const box=$("#peopleBox"); box.hidden=!isOwner; if(!isOwner)return;
  const otros=perfiles.filter(p=>p.id!==myId);
  if(!otros.length){$("#peopleTable").innerHTML='<div class="empty">Todavía nadie más creó su cuenta. Compartí el link de la app y van a aparecer acá.</div>';return}
  $("#peopleTable").innerHTML='<table><thead><tr><th>Persona</th><th>Local asignado</th><th>Es de ADM</th><th class="num">Facturas</th></tr></thead><tbody>'+
    otros.map(p=>{const n=facturas.filter(f=>f._owner===p.id).length;
      return '<tr><td>'+(esc(p.nombre)||'<span class="muted">Sin nombre</span>')+'<div class="muted" style="font-size:13px">'+esc(p.email)+'</div></td><td><select data-loc="'+esc(p.id)+'" aria-label="Local asignado"><option value="">Sin asignar</option>'+LOCALES.map(l=>'<option'+(l===p.local?' selected':'')+'>'+l+'</option>').join("")+'</select></td><td><input type="checkbox" data-adm="'+esc(p.id)+'"'+(p.es_adm?' checked':'')+' aria-label="Es de ADM" style="width:auto"></td><td class="num">'+n+'</td></tr>'}).join("")+'</tbody></table>';
}
$("#peopleTable").addEventListener("change",async e=>{
  const t=e.target; let id,cambio;
  if(t.dataset.loc!==undefined){id=t.dataset.loc;cambio={local:t.value||null}}
  else if(t.dataset.adm!==undefined){id=t.dataset.adm;cambio={es_adm:t.checked}}
  else return;
  const {error}=await sb.from("profiles").update(cambio).eq("id",id);
  if(error)toast("No se pudo guardar el cambio."); else {toast("Guardado");cargarDatos()}
});

function renderAll(){renderLast();renderAdm();renderRend();renderProv();renderPeople();applyLocalLock();checkDup();
  $("#r-localBox").hidden=!seesAll&&!!myLocal();
  $("#a-localBox").hidden=!seesAll&&!!myLocal();
}

/* ---------- datos (Supabase) ---------- */
const fromRow=r=>({id:r.id,_owner:r.owner,local:r.local,fecha:r.fecha,proveedor:r.proveedor||"",tipoComp:r.tipo_comp||"",nro:r.nro||"",
  monto:Number(r.monto),pago:r.pago,estado:r.estado,vence:r.vence,obs:r.obs||"",alertas:r.alertas||[],verificada:r.verificada,
  lectura:r.lectura,fotoPath:r.foto_path,pagoFecha:r.pago_fecha,pagoMedio:r.pago_medio,pagoRef:r.pago_ref,creadoEn:r.creado_en});

let cargando=null, pendiente=false;
async function cargarDatos(){
  if(cargando){pendiente=true;return cargando}
  cargando=(async()=>{
    try{
      const me=await sb.from("profiles").select("*").eq("id",myId).single();
      if(me.error)throw me.error;
      perfil=me.data; isOwner=!!perfil.es_duena; seesAll=isOwner||!!perfil.es_adm;
      $("#who").textContent=(perfil.nombre||"")+(isOwner?" · dueña":perfil.es_adm?" · ADM":perfil.local?" · "+perfil.local:"");
      const [fs,pv,pf]=await Promise.all([
        sb.from("facturas").select("*").order("creado_en",{ascending:false}).limit(5000),
        sb.from("proveedores_adm").select("*").order("nombre"),
        seesAll?sb.from("profiles").select("*").order("alta"):Promise.resolve({data:[perfil]}),
      ]);
      if(fs.error)throw fs.error;
      facturas=fs.data.map(fromRow);
      admRows=pv.data||[]; admList=admRows.map(p=>p.nombre);
      perfiles=pf.data||[]; names={}; perfiles.forEach(p=>names[p.id]=p.nombre||p.email||"");
      loaded=true; status("");
    }catch(err){console.error(err);status("No se pudo conectar con la base. Revisá la conexión; probá recargar en un momento.")}
    renderAll(); updatePago();
  })();
  await cargando; cargando=null;
  if(pendiente){pendiente=false;cargarDatos()}
}
let refrescoT;
function escuchar(){
  if(canal)return;
  const refrescar=()=>{clearTimeout(refrescoT);refrescoT=setTimeout(cargarDatos,400)};
  canal=sb.channel("cambios")
    .on("postgres_changes",{event:"*",schema:"public",table:"facturas"},refrescar)
    .on("postgres_changes",{event:"*",schema:"public",table:"proveedores_adm"},refrescar)
    .on("postgres_changes",{event:"*",schema:"public",table:"profiles"},refrescar)
    .subscribe();
}

async function entrar(session){
  myId=session.user.id;
  $("#loginView").hidden=true; $("#appView").hidden=false;
  renderAll();
  await cargarDatos();
  escuchar();
}
function salir(){
  myId=null;perfil=null;isOwner=false;seesAll=false;facturas=[];loaded=false;
  if(canal){sb.removeChannel(canal);canal=null}
  $("#appView").hidden=true; $("#loginView").hidden=false; setModo("entrar");
}

/* ---------- inicio ---------- */
renderAll();
if(!sb){$("#cfgBanner").hidden=false;$("#loginView").hidden=false}
else{
  let actual; // undefined hasta el primer evento, así siempre se muestra algo
  sb.auth.onAuthStateChange((event,session)=>{
    if(event==="PASSWORD_RECOVERY"){
      setTimeout(async()=>{const p=prompt("Escribí tu nueva contraseña (mínimo 6 caracteres):");
        if(p&&p.length>=6){const {error}=await sb.auth.updateUser({password:p});toast(error?"No se pudo cambiar la contraseña.":"Contraseña cambiada.")}},0);
    }
    const id=session&&session.user?session.user.id:null;
    if(id===actual)return; actual=id;
    setTimeout(()=>{id?entrar(session):salir()},0);
  });
}

/* ---------- instalar como app ---------- */
let promptInstalar=null;
const standalone=matchMedia("(display-mode: standalone)").matches||navigator.standalone;
const esIOS=/iphone|ipad|ipod/i.test(navigator.userAgent);
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();promptInstalar=e;if(!store.get("rf-noinstalar"))$("#installBanner").hidden=false});
if(esIOS&&!standalone&&!store.get("rf-noinstalar")){
  $("#installText").innerHTML="Para instalarla: tocá <b>Compartir</b> ⬆️ y después <b>“Agregar a inicio”</b>.";
  $("#installBtn").hidden=true; $("#installBanner").hidden=false;
}
$("#installBtn").addEventListener("click",async()=>{if(!promptInstalar)return;promptInstalar.prompt();await promptInstalar.userChoice;promptInstalar=null;$("#installBanner").hidden=true});
$("#installClose").addEventListener("click",()=>{store.set("rf-noinstalar","1");$("#installBanner").hidden=true});
if("serviceWorker" in navigator)navigator.serviceWorker.register("sw.js");
