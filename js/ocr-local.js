// OCR GRATUITO, no próprio aparelho (Tesseract.js, WebAssembly). Não gasta tokens.
// O script e o idioma (português) vêm do jsDelivr na primeira vez (~5 MB); depois ficam no cache
// do navegador e no IndexedDB, e a leitura funciona até offline. A IA (ocr.js) fica como segunda opção.
const TESS_URL = "https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js";

let workerP = null, onProg = null;

function loadScript(src){
  if(globalThis.Tesseract) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script"); s.src = src; s.async = true;
    s.onload = () => resolve(); s.onerror = () => { s.remove(); reject(new Error("Sem conexão pra baixar o leitor gratuito")); };
    document.head.appendChild(s);
  });
}

function getWorker(){
  if(!workerP) workerP = (async () => {
    await loadScript(TESS_URL);
    // Sem errorHandler, uma falha ao baixar o idioma deixa o createWorker pendurado pra sempre:
    // aqui ela vira erro (e cai no plano B: IA ou aviso). O prazo cobre rede que trava sem errar.
    let fail;
    const failed = new Promise((_, rej) => { fail = rej; });
    const timer = setTimeout(() => fail(new Error("O leitor gratuito demorou demais pra carregar")), 120000);
    const w = await Promise.race([failed, globalThis.Tesseract.createWorker("por", 1, {
      logger: m => { if(onProg) onProg(m.status, m.progress); },
      errorHandler: e => fail(new Error(String(e?.message || e))),
    })]).finally(() => clearTimeout(timer));
    // PSM 6 = um bloco de texto uniforme (cupom); mantém os espaços pra separar nome e preço
    await w.setParameters({ tessedit_pageseg_mode: "6", preserve_interword_spaces: "1" });
    return w;
  })().catch(e => { workerP = null; throw e; });
  return workerP;
}

// cinza + contraste esticado: ajuda o Tesseract em papel térmico apagado
function prep(img){
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => {
      const cv = document.createElement("canvas"); cv.width = im.naturalWidth; cv.height = im.naturalHeight;
      const cx = cv.getContext("2d"); cx.drawImage(im, 0, 0);
      const d = cx.getImageData(0, 0, cv.width, cv.height), p = d.data;
      let lo = 255, hi = 0; const g = new Uint8ClampedArray(p.length / 4);
      for(let i = 0, j = 0; i < p.length; i += 4, j++){ const v = (p[i]*299 + p[i+1]*587 + p[i+2]*114) / 1000; g[j] = v; if(v < lo) lo = v; if(v > hi) hi = v; }
      const k = hi > lo ? 255 / (hi - lo) : 1;
      for(let i = 0, j = 0; i < p.length; i += 4, j++){ const v = (g[j] - lo) * k; p[i] = p[i+1] = p[i+2] = v; }
      cx.putImageData(d, 0, 0); resolve(cv);
    };
    im.onerror = () => reject(new Error("imagem inválida"));
    im.src = `data:${img.media};base64,${img.data}`;
  });
}

// { data: base64, media } -> texto cru da conta. progress(etapa, 0..1)
export async function localOCR(img, progress){
  onProg = progress || null;
  try{
    const w = await getWorker();
    const { data } = await w.recognize(await prep(img));
    return data.text || "";
  } finally { onProg = null; }
}
