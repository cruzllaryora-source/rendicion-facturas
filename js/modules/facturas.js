// Módulo: Rendición de facturas
import { sb, estado, $, esc, today, fmtD, norm, store, uid, toast, status, LOCALES, puedeVer } from "../core.js";

export const meta = { id: "facturas", titulo: "Rendición de facturas", icono: "🧾",
  descripcion: "Cargar facturas, pendientes de ADM y rendiciones por local.", visible: () => puedeVer("facturas") };

const DIAS=["domingo","lunes","martes","miércoles","jueves","viernes","sábado"];
const fmt=n=>"$"+Math.round(Number(n)||0).toLocaleString("es-AR");
const parseMonto=s=>{s=(s||"").toString().trim().replace(/\$/g,"").replace(/\s/g,"");if(!s)return NaN;
  if(s.includes(",")){s=s.replace(/\./g,"").replace(",",".")}else if((s.match(/\./g)||[]).length>1||/\.\d{3}$/.test(s)){s=s.replace(/\./g,"")}
  return Number(s)};

let facturas=[], admRows=[], admList=[], loaded=false;
let lectura=null, leyendo=false, lectTurno=0, lectErr=null, fotoBlob=null;
const seesAll=()=>estado.esAdmin;
const myLocal=()=>estado.perfil&&estado.perfil.local||"";
const who=id=>esc(estado.names[id]||"");

/* ---------- sub-pestañas ---------- */
const views=["cargar","adm","rend","prov"];
export function mostrar(v){
  if(!views.includes(v))v="cargar";
  views.forEach(x=>{$("#v-"+x).hidden=x!==v;const b=document.querySelector('#m-facturas .subnav [data-view="'+x+'"]');if(b)b.setAttribute("aria-selected",x===v)});
}

/* ---------- inicio del módulo (una sola vez) ---------- */
let iniciado=false;
export function init(){
  if(iniciado)return; iniciado=true;
  document.querySelectorAll("#m-facturas .subnav button").forEach(b=>b.addEventListener("click",()=>{location.hash="#/facturas/"+b.dataset.view}));

  $("#f-fecha").value=today();
  const savedLocal=store.get("rf-local"); if(savedLocal)$("#f-local").value=savedLocal;
  $("#f-local").addEventListener("change",e=>{store.set("rf-local",e.target.value);renderLast()});
  $("#f-prov").addEventListener("input",updatePago);
  $("#f-nro").addEventListener("input",checkDup);
  ["#f-monto","#f-nro","#f-fecha"].forEach(x=>$(x).addEventListener("input",markDiffs));
  $("#form").addEventListener("submit",guardar);
  document.querySelectorAll("#v-cargar .clearBtn").forEach(b=>b.addEventListener("click",()=>{lectTurno++;leyendo=false;limpiarForm();$("#formMsg").textContent="";applyLocalLock();toast("Formulario limpio")}));
  $("#f-foto").addEventListener("change",leerFoto);

  document.addEventListener("click",verFoto);
  $("#fotoCerrar").addEventListener("click",()=>{$("#fotoDialog").close();$("#fotoGrande").removeAttribute("src")});

  $("#admGroups").addEventListener("click",abrirPago);
  $("#admGroups").addEventListener("submit",confirmarPago);
  ["#r-local","#r-desde","#r-hasta","#r-tipo"].forEach(s=>$(s).addEventListener("input",renderRend));
  ["#a-group","#a-local"].forEach(s=>$(s).addEventListener("input",renderAdm));
  {const g=store.get("rf-agrupar");if(g)$("#a-group").value=g}
  $("#a-group").addEventListener("change",e=>store.set("rf-agrupar",e.target.value));
  $("#rendTable").addEventListener("click",borrar);
  $("#copyCsv").addEventListener("click",copiar);
  $("#provForm").addEventListener("submit",agregarProv);
  $("#provChips").addEventListener("click",quitarProv);
}

/* ---------- datos ---------- */
const fromRow=r=>({id:r.id,_owner:r.owner,local:r.local,fecha:r.fecha,proveedor:r.proveedor||"",tipoComp:r.tipo_comp||"",nro:r.nro||"",
  monto:Number(r.monto),pago:r.pago,estado:r.estado,vence:r.vence,obs:r.obs||"",alertas:r.alertas||[],verificada:r.verificada,
  lectura:r.lectura,fotoPath:r.foto_path,pagoFecha:r.pago_fecha,pagoMedio:r.pago_medio,pagoRef:r.pago_ref,creadoEn:r.creado_en,
  borradoPedido:r.borrado_pedido_en||null,borradoPor:r.borrado_pedido_por||null,borradoMotivo:r.borrado_motivo||""});

let cargando=null,pendiente=false;
export async function refrescar(){
  if(cargando){pendiente=true;return cargando}
  cargando=(async()=>{
    try{
      const [fs,pv]=await Promise.all([
        sb.from("facturas").select("*").order("creado_en",{ascending:false}).limit(5000),
        sb.from("proveedores_adm").select("*").order("nombre"),
      ]);
      if(fs.error)throw fs.error;
      facturas=fs.data.map(fromRow); admRows=pv.data||[]; admList=admRows.map(p=>p.nombre);
      loaded=true;
    }catch(err){console.error(err);status("No se pudieron cargar las facturas. Revisá la conexión.")}
    render();
  })();
  await cargando; cargando=null;
  if(pendiente){pendiente=false;refrescar()}
}
export function limpiar(){facturas=[];admRows=[];admList=[];loaded=false}
export const pendientesAdm=()=>facturas.filter(f=>f.pago==="adm"&&f.estado!=="pagada").length;
const paraRevisar=()=>facturas.filter(f=>f.alertas&&f.alertas.length).length;
const pedidosBorrado=()=>facturas.filter(f=>f.borradoPedido).length;
// Avisos del módulo para la barra lateral / Inicio.
// Administrador: lo que tiene que resolver (pagar ADM, revisar, autorizar borrados).
// Operador: sus gastos marcados para revisar y sus pedidos de borrado en espera.
export function alertas(){
  const adm=seesAll()?pendientesAdm():0, rev=paraRevisar(), bor=pedidosBorrado();
  const partes=[];
  if(adm)partes.push(adm+(adm===1?" a pagar por ADM":" a pagar por ADM"));
  if(rev)partes.push(rev+" para revisar");
  if(bor)partes.push(bor+(seesAll()?(bor===1?" pedido de borrado":" pedidos de borrado"):" borrado(s) esperando autorización"));
  return {total:adm+rev+bor, texto:partes.join(" · ")};
}

export function render(){renderLast();renderAdm();renderRend();renderProv();applyLocalLock();checkDup();updatePago();
  $("#r-localBox").hidden=!seesAll()&&!!myLocal();
  $("#a-localBox").hidden=!seesAll()&&!!myLocal();
}

/* ---------- formulario ---------- */
// El operador siempre carga en la sucursal asignada a su usuario; solo el administrador elige.
function applyLocalLock(){
  const l=myLocal(), sel=$("#f-local"), info=$("#localFijo");
  if(seesAll()){sel.disabled=false;info.hidden=true;return}
  sel.value=l||""; sel.disabled=true; info.hidden=false;
  info.textContent=l?"Sucursal asignada a tu usuario: "+l+".":"Tu usuario no tiene sucursal asignada. Pedile al administrador que te la asigne para poder cargar.";
  info.style.color=l?"":"var(--bad)";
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
function limpiarForm(){
  ["#f-prov","#f-nro","#f-monto","#f-obs"].forEach(s=>$(s).value="");
  $("#f-foto").value=""; fotoBlob=null; document.querySelectorAll('input[name="pago"]').forEach(r=>r.checked=false);
  $("#admNote").hidden=true;$("#dupNote").hidden=true;lastSuggested=null;
  lectura=null;lectErr=null;clearLeido();$("#fotoPrev").style.backgroundImage="";$("#fotoPrev").textContent="Sin foto";$("#f-fecha").value=today();
  setLect("","Sacá la foto y la app lee sola el número de factura y el monto.");
}
async function guardar(e){
  e.preventDefault();
  const msg=$("#formMsg"); msg.textContent=""; msg.style.color="";
  const bad=t=>{msg.textContent=t;msg.style.color="var(--bad)"};
  if(!seesAll()&&!myLocal())return bad("Tu usuario no tiene sucursal asignada. Pedile al administrador que te la asigne.");
  const local=seesAll()?$("#f-local").value:myLocal(), fecha=$("#f-fecha").value, proveedor=$("#f-prov").value.trim();
  const monto=parseMonto($("#f-monto").value); const pago=(document.querySelector('input[name="pago"]:checked')||{}).value;
  const falta=[]; if(!local)falta.push("local"); if(!fecha)falta.push("fecha"); if(!proveedor)falta.push("proveedor");
  if(!(monto>0))falta.push("monto"); if(!pago)falta.push("cómo se paga");
  if(!$("#f-obs").value.trim())falta.push("observaciones");
  if(falta.length)return bad("Falta completar: "+falta.join(", ")+".");
  if(!fotoBlob)return bad("Falta la foto del comprobante. Sin foto no se puede guardar.");
  if(leyendo)return bad("Esperá a que termine de leer la foto.");
  // Si la foto no se pudo leer, igual se guarda con la foto y queda marcada "para revisar"
  const leida=!!(lectura&&lectura.legible);
  const alertas=diffs().map(d=>d.txt); if(!leida)alertas.push("Foto sin verificar: cargada a mano, revisar con la foto");
  if(leida&&lectura.proveedor&&norm(proveedor)&&!norm(lectura.proveedor).includes(norm(proveedor).split(" ")[0])&&!norm(proveedor).includes(norm(lectura.proveedor).split(" ")[0]))alertas.push("Proveedor cargado “"+proveedor+"” y la foto dice “"+lectura.proveedor+"”");
  const btn=$("#saveBtn"); btn.disabled=true; btn.textContent="Guardando…";
  try{
    const path=estado.userId+"/"+uid()+".jpg";
    const up=await sb.storage.from("facturas").upload(path,fotoBlob,{contentType:fotoBlob.type||"image/jpeg"});
    if(up.error)throw up.error;
    const obsUser=$("#f-obs").value.trim();
    const ins=await sb.from("facturas").insert({local,fecha,proveedor,tipo_comp:$("#f-tipo").value,nro:$("#f-nro").value.trim(),monto,
      pago,estado:pago==="caja"?"pagada-caja":"pendiente",vence:null,
      obs:(alertas.length?"⚠ "+alertas.join(" · ")+(obsUser?" — ":""):"")+obsUser,
      alertas,verificada:leida,
      lectura:lectura?{proveedor:lectura.proveedor||null,tipoComp:lectura.tipoComp||null,nro:lectura.nro||null,fecha:lectura.fecha||null,total:lectura.total==null?null:lectura.total}:null,
      foto_path:path});
    if(ins.error)throw ins.error;
    limpiarForm();
    toast(alertas.length?"Guardada con aviso: "+alertas[0]:"Factura guardada: "+proveedor+" "+fmt(monto));
    refrescar();
  }catch(err){console.error(err);
    bad(/row-level security|permission|unauthorized/i.test((err&&err.message)||"")?"Tu usuario no tiene permiso para cargar. Avisale al administrador.":"No se pudo guardar. Revisá la conexión y probá de nuevo.")}
  finally{btn.disabled=false;btn.textContent="Guardar factura"}
}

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
const fieldMap={proveedor:"#f-prov",tipoComp:"#f-tipo",nro:"#f-nro",fecha:"#f-fecha",total:"#f-monto"};
function setLect(cls,txt){const l=$("#lect");l.className="lect "+(cls||"");l.textContent=txt}
function clearLeido(){["f-fecha","f-prov","f-tipo","f-nro","f-monto"].forEach(id=>{$("#l-"+id).hidden=true;$("#"+id).classList.remove("difiere")})}
const digits=s=>(s||"").toString().replace(/\D/g,"");
const nroKey=s=>(s||"").toString().split(/[-\s\/]/).map(x=>digits(x).replace(/^0+/,"")).filter(Boolean).join("-");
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
async function leerFoto(){
  const file=$("#f-foto").files[0];
  const turno=++lectTurno;
  lectura=null; lectErr=null; fotoBlob=null; clearLeido();
  const pv=$("#fotoPrev");
  if(!file){pv.style.backgroundImage="";pv.textContent="Sin foto";leyendo=false;setLect("","Sacá la foto y la app lee sola el número de factura y el monto.");return}
  leyendo=true; setLect("wait","Preparando la foto…");
  let blob=await comprimir(file);
  if(turno!==lectTurno)return;
  // Si el celular no deja achicarla (algunos formatos), se guarda la original igual
  if(!blob&&/^image\//.test(file.type||"")&&file.size<15e6)blob=file;
  if(!blob){leyendo=false;lectErr="foto";setLect("bad","Ese archivo no es una imagen que la app pueda usar. Sacá la foto con la cámara o elegí una imagen JPG/PNG.");return}
  fotoBlob=blob;
  try{pv.style.backgroundImage="url("+URL.createObjectURL(blob)+")";pv.textContent=""}catch(e){}
  setLect("wait","Leyendo la foto… (puede tardar unos segundos)");
  try{
    const {data,error}=await sb.functions.invoke("leer-factura",{body:{image:await aBase64(blob),mediaType:blob.type||"image/jpeg"}});
    if(turno!==lectTurno)return;
    if(error){const e2=new Error("fn");e2.status=error.context&&error.context.status;throw e2}
    lectura=data&&typeof data==="object"?data:{legible:false,motivo:"No se pudo interpretar la foto"};
    if(lectura.total!=null)lectura.total=Number(lectura.total);
    if(!lectura.legible||!lectura.nro||!(lectura.total>0)){
      lectura.legible=false;
      setLect("bad","La app no pudo leer la foto"+(lectura.motivo?" ("+lectura.motivo+")":"")+". Podés sacar otra (entera, derecha, con buena luz) o completar los datos a mano: se guarda con la foto y queda “para revisar”.");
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
    const manual=" Completá los datos a mano: se guarda con la foto y queda “para revisar”.";
    if(e&&e.status===429){lectErr="espera";setLect("wait","Se hicieron muchas lecturas seguidas; probá de nuevo en un minuto."+manual)}
    else if(e&&e.status===404){lectErr="sin-lector";setLect("wait","La lectura automática de fotos todavía no está activada."+manual)}
    else if(!navigator.onLine){lectErr="sin-lector";setLect("wait","Sin conexión, no se pudo leer la foto."+manual)}
    else{lectErr="sin-lector";setLect("wait","La lectura automática de fotos no está disponible (todavía no está activada)."+manual)}
  }finally{if(turno===lectTurno)leyendo=false}
  markDiffs();
}

/* ---------- ver fotos ---------- */
function fotoLink(f){if(!f.fotoPath)return"";return ' <a href="#" data-foto="'+esc(f.fotoPath)+'">ver foto</a>'}
async function verFoto(e){
  const a=e.target.closest&&e.target.closest("a[data-foto]"); if(!a)return;
  e.preventDefault();
  const {data,error}=await sb.storage.from("facturas").createSignedUrl(a.dataset.foto,3600);
  if(error||!data){toast("No se pudo abrir la foto.");return}
  $("#fotoGrande").src=data.signedUrl; $("#fotoDialog").showModal();
}

/* ---------- vistas ---------- */
const alertPill=f=>(f.alertas&&f.alertas.length)?' <span class="pill alerta" title="'+esc(f.alertas.join(" · "))+'">⚠ Revisar</span>':'';
const estadoPill=f=>estadoPill0(f)+alertPill(f);
function estadoPill0(f){if(f.pago==="caja")return'<span class="pill caja">Pagada de caja</span>';
  if(f.estado==="pagada")return'<span class="pill pagada">ADM pagó '+esc(fmtD(f.pagoFecha))+'</span>';return'<span class="pill pend">Pendiente ADM</span>'}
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
  $("#admTitle").textContent=seesAll()?"Facturas a pagar por ADM":"Tus facturas que tiene que pagar ADM";
  $("#admSub").textContent=seesAll()?"Agrupadas por proveedor. Cuando ADM la paga, se marca acá con la fecha y el medio de pago.":"Cuando ADM las paga, cambian a Pagada.";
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
    return '<div class="group"><h3><span>'+esc(label(k))+' <span class="muted" style="font:400 14px var(--body);text-transform:none">· '+fs.length+(fs.length===1?' factura':' facturas')+'</span></span><span class="money">'+fmt(fs.reduce((s,f)=>s+f.monto,0))+'</span></h3><div class="tablewrap"><table><thead><tr><th>Fecha</th><th>Local</th>'+(gm!=="prov"?'<th>Proveedor</th>':'')+'<th>Comprobante</th><th>Vence</th><th class="num">Monto</th>'+(seesAll()?'<th></th>':'')+'</tr></thead><tbody>'+
    fs.map(f=>'<tr><td>'+fmtD(f.fecha)+'</td><td>'+esc(f.local)+(seesAll()&&estado.names[f._owner]?'<div class="muted" style="font-size:13px">'+who(f._owner)+'</div>':'')+'</td>'+(gm!=="prov"?'<td>'+esc(f.proveedor)+'</td>':'')+'<td>'+esc(f.tipoComp)+' '+esc(f.nro)+fotoLink(f)+(f.obs?'<div class="muted" style="font-size:13px">'+obsHtml(f)+'</div>':'')+'</td><td'+(f.vence&&f.vence<=t?' style="color:var(--bad);font-weight:700"':'')+'>'+(f.vence?fmtD(f.vence):'–')+'</td><td class="num">'+fmt(f.monto)+'</td>'+(seesAll()?'<td><button class="btn small ghost" data-pay="'+esc(f.id)+'" type="button">Marcar pagada</button></td>':'')+'</tr>').join("")+
    '</tbody></table></div></div>'}).join("");
}
function abrirPago(e){
  const p=e.target.getAttribute&&e.target.getAttribute("data-pay");
  if(p){const tr=e.target.closest("tr");if(tr.nextElementSibling&&tr.nextElementSibling.classList.contains("payrow"))return;
    const k="pf"+Math.random().toString(36).slice(2,8);
    const r=document.createElement("tr");r.className="payrow";
    r.innerHTML='<td colspan="8"><form class="payform"><div><label for="'+k+'f">Fecha de pago</label><input type="date" id="'+k+'f" value="'+today()+'"></div><div><label for="'+k+'m">Medio</label><select id="'+k+'m"><option>Transferencia</option><option>Cheque</option><option>Efectivo ADM</option><option>E-cheq</option></select></div><div><label for="'+k+'r">N° cheque / operación</label><input id="'+k+'r"></div><div class="actions"><button class="btn small" type="submit">Confirmar</button><button class="btn small ghost" type="button" data-cancel="1">Cancelar</button></div></form></td>';
    r.querySelector("form").dataset.id=p; tr.after(r);return}
  if(e.target.getAttribute&&e.target.getAttribute("data-cancel")){e.target.closest("tr").remove()}
}
async function confirmarPago(e){
  e.preventDefault(); const fm=e.target; const id=fm.dataset.id;
  const btn=fm.querySelector('button[type="submit"]'); btn.disabled=true;
  const ins=fm.querySelectorAll("input");
  const {error}=await sb.from("facturas").update({estado:"pagada",pago_fecha:ins[0].value||today(),pago_medio:fm.querySelector("select").value,pago_ref:ins[1].value.trim(),pagado_por:estado.userId}).eq("id",id);
  if(error){btn.disabled=false;toast("No se pudo guardar el pago.");return}
  toast("Marcada como pagada"); refrescar();
}

function filtered(){
  const l=$("#r-local").value,d=$("#r-desde").value,h=$("#r-hasta").value,t=$("#r-tipo").value;
  return facturas.filter(f=>(!l||f.local===l)&&(!d||f.fecha>=d)&&(!h||f.fecha<=h)&&
    (!t||(t==="caja"&&f.pago==="caja")||(t==="adm-pend"&&f.pago==="adm"&&f.estado!=="pagada")||(t==="adm-pag"&&f.pago==="adm"&&f.estado==="pagada")||(t==="alerta"&&f.alertas&&f.alertas.length)||(t==="borrado"&&f.borradoPedido)));
}
function renderRend(){
  $("#rendSub").textContent=seesAll()?"Todo lo cargado por todos los locales, con filtros. Sirve para cruzar con los GASTOS de las planillas de caja.":"Lo que cargaste vos, con filtros.";
  const rows=filtered().slice().sort((a,b)=>b.fecha.localeCompare(a.fecha));
  const caja=rows.filter(f=>f.pago==="caja"),ap=rows.filter(f=>f.pago==="adm"&&f.estado!=="pagada"),ag=rows.filter(f=>f.pago==="adm"&&f.estado==="pagada");
  const S=a=>a.reduce((s,f)=>s+f.monto,0);
  const al=rows.filter(f=>f.alertas&&f.alertas.length);
  const bor=rows.filter(f=>f.borradoPedido);
  const rb=$("#badgeRend"), nRend=paraRevisar()+pedidosBorrado(); rb.hidden=!nRend; rb.textContent=nRend;
  $("#rendTiles").innerHTML=(bor.length?'<div class="tile alert"><div class="k">Borrado pendiente (🗑)</div><div class="v">'+bor.length+'</div></div>':'')+'<div class="tile"><div class="k">Total facturas</div><div class="v">'+fmt(S(rows))+'</div></div><div class="tile"><div class="k">Pagado de caja</div><div class="v">'+fmt(S(caja))+'</div></div><div class="tile"><div class="k">ADM pendiente</div><div class="v">'+fmt(S(ap))+'</div></div><div class="tile"><div class="k">ADM pagado</div><div class="v">'+fmt(S(ag))+'</div></div><div class="tile'+(al.length?' alert':'')+'"><div class="k">Para revisar (⚠)</div><div class="v">'+al.length+'</div></div>';
  const locs=LOCALES.map(l=>{const r=rows.filter(f=>f.local===l);return{l,n:r.length,c:S(r.filter(f=>f.pago==="caja")),p:S(r.filter(f=>f.pago==="adm"&&f.estado!=="pagada")),g:S(r.filter(f=>f.pago==="adm"&&f.estado==="pagada"))}}).filter(x=>x.n);
  $("#rendByLocal").innerHTML=locs.length?'<table><thead><tr><th>Local</th><th class="num">Facturas</th><th class="num">De caja</th><th class="num">ADM pendiente</th><th class="num">ADM pagado</th></tr></thead><tbody>'+
    locs.map(x=>'<tr><td>'+x.l+'</td><td class="num">'+x.n+'</td><td class="num">'+fmt(x.c)+'</td><td class="num">'+fmt(x.p)+'</td><td class="num">'+fmt(x.g)+'</td></tr>').join("")+'</tbody></table>':'<div class="empty">'+(loaded?'No hay facturas con estos filtros.':'Cargando…')+'</div>';
  $("#rendTable").innerHTML=rows.length?'<table><thead><tr><th>Fecha</th><th>Local</th><th>Proveedor</th><th>Comprobante</th><th class="num">Monto</th><th>Pago</th><th>Obs.</th><th></th></tr></thead><tbody>'+
    rows.map(f=>'<tr'+(f.borradoPedido?' class="pide-borrar"':'')+'><td>'+fmtD(f.fecha)+'</td><td>'+esc(f.local)+(seesAll()&&estado.names[f._owner]?'<div class="muted" style="font-size:13px">'+who(f._owner)+'</div>':'')+'</td><td>'+esc(f.proveedor)+'</td><td>'+esc(f.tipoComp)+' '+esc(f.nro)+fotoLink(f)+'</td><td class="num">'+fmt(f.monto)+'</td><td>'+estadoPill(f)+borradoPill(f)+(f.pagoMedio?'<div class="muted" style="font-size:13px">'+esc(f.pagoMedio)+(f.pagoRef?' '+esc(f.pagoRef):'')+'</div>':'')+'</td><td style="max-width:240px">'+obsHtml(f)+'</td><td class="acc-col">'+accionesFila(f)+'</td></tr>').join("")+'</tbody></table>':'';
}
function borradoPill(f){
  if(!f.borradoPedido)return"";
  const quien=estado.names[f.borradoPor]||"";
  return '<div><span class="pill alerta" title="'+esc((quien?quien+": ":"")+(f.borradoMotivo||"sin motivo"))+'">🗑 Borrado pendiente</span></div>'+
    (f.borradoMotivo?'<div class="muted" style="font-size:13px">Motivo: '+esc(f.borradoMotivo)+'</div>':'');
}
// Botones de cada fila según el rol
function accionesFila(f){
  const id=esc(f.id), b=[];
  if(seesAll()){
    if(f.borradoPedido){
      b.push('<button class="btn small" data-aprobar="'+id+'" type="button">🗑 Aprobar borrado</button>');
      b.push('<button class="btn small ghost" data-rechazar="'+id+'" type="button">Rechazar</button>');
    }
    if(f.alertas&&f.alertas.length)b.push('<button class="btn small ghost" data-ok="'+id+'" type="button" title="Ya la comparé con la foto">✓ Revisada</button>');
    if(!f.borradoPedido)b.push('<button class="del" data-del="'+id+'" type="button">Borrar</button>');
  }else if(f._owner===estado.userId){
    b.push(f.borradoPedido
      ?'<button class="btn small ghost" data-cancelarpedido="'+id+'" type="button">Cancelar pedido</button>'
      :'<button class="del" data-pedir="'+id+'" type="button">Pedir borrado</button>');
  }
  return b.join("<br>");
}
let delArm=null;
async function borrar(e){
  const t=e.target, attr=n=>t.getAttribute&&t.getAttribute(n);
  // --- Operador: pedir borrado (con motivo) ---
  if(attr("data-pedir")){
    const tr=t.closest("tr"); if(tr.nextElementSibling&&tr.nextElementSibling.classList.contains("payrow"))return;
    const r=document.createElement("tr"); r.className="payrow";
    r.innerHTML='<td colspan="8"><div class="payform" style="grid-template-columns:1fr auto"><div><label>Motivo del borrado <small>(lo ve el administrador)</small></label><input class="motivo" placeholder="Ej: la cargué dos veces"></div><div class="actions"><button class="btn small" type="button" data-enviar="'+esc(attr("data-pedir"))+'">Pedir borrado</button><button class="btn small ghost" type="button" data-cancel="1">Cancelar</button></div></div></td>';
    tr.after(r); r.querySelector(".motivo").focus(); return;
  }
  if(attr("data-cancel")){t.closest("tr").remove();return}
  if(attr("data-enviar")){
    const motivo=t.closest("tr").querySelector(".motivo").value.trim();
    if(!motivo){toast("Escribí el motivo del borrado.");return}
    t.disabled=true;
    const {error}=await sb.rpc("pedir_borrado",{p_id:attr("data-enviar"),p_motivo:motivo,p_cancelar:false});
    if(error){t.disabled=false;toast("No se pudo pedir el borrado.");return}
    toast("Pedido enviado: queda pendiente hasta que un administrador lo autorice"); refrescar(); return;
  }
  if(attr("data-cancelarpedido")){
    t.disabled=true;
    const {error}=await sb.rpc("pedir_borrado",{p_id:attr("data-cancelarpedido"),p_motivo:null,p_cancelar:true});
    if(error){t.disabled=false;toast("No se pudo cancelar el pedido.");return}
    toast("Pedido de borrado cancelado"); refrescar(); return;
  }
  // --- Administrador: rechazar / aprobar pedido ---
  if(attr("data-rechazar")){
    t.disabled=true;
    const {error}=await sb.from("facturas").update({borrado_pedido_en:null,borrado_pedido_por:null,borrado_motivo:null}).eq("id",attr("data-rechazar"));
    if(error){t.disabled=false;toast("No se pudo rechazar.");return}
    toast("Pedido de borrado rechazado: el gasto queda como estaba"); refrescar(); return;
  }
  if(attr("data-aprobar")){
    const id=attr("data-aprobar");
    if(delArm!==id){delArm=id;t.textContent="¿Seguro? Tocá de nuevo";setTimeout(()=>{if(delArm===id){delArm=null;renderRend()}},4000);return}
    delArm=null; t.disabled=true;
    const f=facturas.find(x=>x.id===id);
    const {error}=await sb.from("facturas").delete().eq("id",id);
    if(error){t.disabled=false;toast("No se pudo borrar.");return}
    if(f&&f.fotoPath)await sb.storage.from("facturas").remove([f.fotoPath]);
    toast("Borrado aprobado: el gasto se eliminó"); refrescar(); return;
  }
  const okId=attr("data-ok");
  if(okId){ // marcar como revisada: se quita el aviso y queda constancia en observaciones
    const f=facturas.find(x=>x.id===okId); if(!f)return;
    e.target.disabled=true;
    const nota="✓ Revisada por "+(estado.names[estado.userId]||"administrador")+" el "+fmtD(today())+" ("+f.alertas.join(" · ")+")";
    const resto=(f.obs||"").replace(/^⚠[^—]*(— )?/,"").trim();
    const {error}=await sb.from("facturas").update({alertas:[],verificada:true,obs:nota+(resto?" — "+resto:"")}).eq("id",okId);
    if(error){e.target.disabled=false;toast("No se pudo marcar como revisada.");return}
    toast("Marcada como revisada"); refrescar(); return;
  }
  const id=e.target.getAttribute&&e.target.getAttribute("data-del"); if(!id)return;
  if(delArm!==id){delArm=id;e.target.textContent="¿Seguro? Tocá de nuevo";setTimeout(()=>{if(delArm===id){delArm=null;renderRend()}},4000);return}
  delArm=null;
  const f=facturas.find(x=>x.id===id);
  const {error}=await sb.from("facturas").delete().eq("id",id);
  if(error){toast("No se pudo borrar.");return}
  if(f&&f.fotoPath)await sb.storage.from("facturas").remove([f.fotoPath]);
  toast("Factura borrada"); refrescar();
}
async function copiar(){
  const rows=filtered().slice().sort((a,b)=>a.fecha.localeCompare(b.fecha));
  const head=["Fecha","Local","Proveedor","Comprobante","Nro","Monto","Pago","Estado","Vence","Fecha pago","Medio pago","Ref pago","Cargó","Observaciones"];
  const lines=[head.join("\t")].concat(rows.map(f=>[fmtD(f.fecha),f.local,f.proveedor,f.tipoComp,f.nro,String(Math.round(f.monto*100)/100).replace(".",","),f.pago==="caja"?"Caja":"ADM",f.pago==="caja"?"Pagada de caja":(f.estado==="pagada"?"Pagada ADM":"Pendiente ADM"),fmtD(f.vence),fmtD(f.pagoFecha),f.pagoMedio||"",f.pagoRef||"",estado.names[f._owner]||"",(f.obs||"").replace(/\s+/g," ")].join("\t")));
  try{await navigator.clipboard.writeText(lines.join("\n"));$("#copyMsg").textContent=rows.length+" filas copiadas. Pegalas en una planilla."}catch(e){$("#copyMsg").textContent="Tu navegador no dejó copiar."}
}

/* ---------- proveedores ---------- */
function renderProv(){
  const adm=seesAll();
  $("#provChips").innerHTML=admRows.length?admRows.map(p=>'<span class="chip">'+esc(p.nombre)+(adm?'<button type="button" aria-label="Quitar '+esc(p.nombre)+'" data-rm="'+p.id+'">×</button>':'')+'</span>').join(""):'<span class="muted">Todavía no hay proveedores en la lista.</span>';
  $("#provForm").hidden=!adm;
  $("#provHint").textContent=adm?"Los cambios se aplican al instante en todos los locales.":"Solo un administrador cambia esta lista.";
  const all=new Set(admList); facturas.forEach(f=>all.add(f.proveedor.trim()));
  $("#provList").innerHTML=[...all].sort().map(p=>'<option value="'+esc(p)+'">').join("");
}
async function agregarProv(e){e.preventDefault();const v=$("#provNew").value.trim();if(!v)return;
  if(admList.some(a=>norm(a)===norm(v))){toast("Ya está en la lista");return}
  $("#provNew").value="";
  const {error}=await sb.from("proveedores_adm").insert({nombre:v});
  if(error)toast("No se pudo guardar el cambio."); else refrescar()}
async function quitarProv(e){const id=e.target.getAttribute&&e.target.getAttribute("data-rm");if(id==null)return;
  const {error}=await sb.from("proveedores_adm").delete().eq("id",id);
  if(error)toast("No se pudo guardar el cambio."); else refrescar()}
