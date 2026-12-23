// Coleta diária automática: imóveis da Caixa (pelas páginas públicas do LeilãoMap)
// e carros da Superbid/Sold. Gera dados-auto.js, que o index.html junta com dados.js.
// playwright só é carregado no modo estado
import fs from 'node:fs';

const CIDADES = {
  'sao-paulo': 'São Paulo', 'osasco': 'Osasco', 'carapicuiba': 'Carapicuíba', 'santana-de-parnaiba': 'Santana de Parnaíba',
  'cotia': 'Cotia', 'itapevi': 'Itapevi', 'barueri': 'Barueri', 'guarulhos': 'Guarulhos', 'itapecerica-da-serra': 'Itapecerica da Serra', 'embu-das-artes': 'Embu das Artes', 'diadema': 'Diadema', 'jandira': 'Jandira',
  'peruibe': 'Peruíbe', 'sao-sebastiao': 'São Sebastião', 'ilhabela': 'Ilhabela', 'santos': 'Santos', 'sao-vicente': 'São Vicente',
  'bertioga': 'Bertioga', 'guaruja': 'Guarujá', 'ubatuba': 'Ubatuba', 'caraguatatuba': 'Caraguatatuba', 'itanhaem': 'Itanhaém',
};
// Estados: sigla -> [endereço no LeilãoMap, nome como aparece no cartão]
export const UFS = {
  AC: ['acre', 'ACRE'], AL: ['alagoas', 'ALAGOAS'], AP: ['amapa', 'AMAPA'], AM: ['amazonas', 'AMAZONAS'], BA: ['bahia', 'BAHIA'],
  CE: ['ceara', 'CEARA'], DF: ['distrito-federal', 'DISTRITO FEDERAL'], ES: ['espirito-santo', 'ESPIRITO SANTO'], GO: ['goias', 'GOIAS'],
  MA: ['maranhao', 'MARANHAO'], MT: ['mato-grosso', 'MATO GROSSO'], MS: ['mato-grosso-do-sul', 'MATO GROSSO DO SUL'], MG: ['minas-gerais', 'MINAS GERAIS'],
  PA: ['para', 'PARA'], PB: ['paraiba', 'PARAIBA'], PR: ['parana', 'PARANA'], PE: ['pernambuco', 'PERNAMBUCO'], PI: ['piaui', 'PIAUI'],
  RJ: ['rio-de-janeiro', 'RIO DE JANEIRO'], RN: ['rio-grande-do-norte', 'RIO GRANDE DO NORTE'], RS: ['rio-grande-do-sul', 'RIO GRANDE DO SUL'],
  RO: ['rondonia', 'RONDONIA'], RR: ['roraima', 'RORAIMA'], SC: ['santa-catarina', 'SANTA CATARINA'], SP: ['sao-paulo', 'SAO PAULO'],
  SE: ['sergipe', 'SERGIPE'], TO: ['tocantins', 'TOCANTINS'],
};
const semAcento = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const NOMES_IBGE = {};
async function carregarNomesIbge(uf) {
  if (NOMES_IBGE[uf]) return;
  NOMES_IBGE[uf] = {}; // tenta uma vez só por estado; se falhar, usa o mapa de acentos
  for (let t = 0; t < 4; t++) {
    try {
      const r = await fetch(`https://servicodados.ibge.gov.br/api/v1/localidades/estados/${uf}/municipios`);
      const j = await r.json();
      NOMES_IBGE[uf] = Object.fromEntries(j.map(m => [semAcento(m.nome), m.nome]));
      console.log(`IBGE: ${j.length} municípios em ${uf}`); return;
    } catch (e) { console.log('IBGE falhou:', e.message); await new Promise(r => setTimeout(r, 3000 * (t + 1))); }
  }
}
const DISTRITOS = [['Pirituba', /PIRITUBA/], ['Butantã', /BUTANT/], ['Jaguaré', /JAGUAR/], ['Vila São Francisco', /S(AO|ÃO) FRANCISCO/]];
const DESC_MIN = 0; // traz tudo; o site filtra por desconto (padrão 30%)
const hoje = new Date().toISOString().slice(0, 10);
const num = s => s ? +s.replace(/\./g, '').replace(',', '.') : 0;
const titulo = s => s.toLowerCase().replace(/(^|\s|\/)(\S)/g, (m, a, b) => a + b.toUpperCase()).replace(/\b(De|Da|Do|Das|Dos|E)\b/g, w => w.toLowerCase());
const MODS = [[/LICITA/, 'Licitação aberta'], [/VENDA DIRETA ONLINE|COMPRA DIRETA/, 'Venda direta online'], [/VENDA ONLINE/, 'Venda online'], [/LEIL/, 'Leilão SFI']];

const NOMES = Object.fromEntries(Object.values(CIDADES).map(n => [n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase(), n]));
const ACENTOS = { Sao: 'São', Joao: 'João', Jose: 'José', Ribeirao: 'Ribeirão', Andre: 'André', Conceicao: 'Conceição', Aracatuba: 'Araçatuba', Taubate: 'Taubaté', Jundiai: 'Jundiaí', Maua: 'Mauá', Guaruja: 'Guarujá', Itanhaem: 'Itanhaém', Peruibe: 'Peruíbe', Mongagua: 'Mongaguá', Sebastiao: 'Sebastião', Carapicuiba: 'Carapicuíba', Parnaiba: 'Parnaíba', Guacu: 'Guaçu', Mirim: 'Mirim', Braganca: 'Bragança', Paulinia: 'Paulínia', Hortolandia: 'Hortolândia', Sumare: 'Sumaré', Limeira: 'Limeira', Marilia: 'Marília', Assis: 'Assis', Botucatu: 'Botucatu', Itu: 'Itu', Tatui: 'Tatuí', Jacarei: 'Jacareí', Guaratingueta: 'Guaratinguetá', Lorena: 'Lorena', Ourinhos: 'Ourinhos', Avare: 'Avaré', Votuporanga: 'Votuporanga', Aracoiaba: 'Araçoiaba', Atibaia: 'Atibaia', Barretos: 'Barretos', Birigui: 'Birigui', Cacapava: 'Caçapava', Cosmopolis: 'Cosmópolis', Embu: 'Embu', Guaracai: 'Guaraçaí', Indaiatuba: 'Indaiatuba', Ilhabela: 'Ilhabela', Itapetininga: 'Itapetininga', Valinhos: 'Valinhos', Vinhedo: 'Vinhedo', Sertaozinho: 'Sertãozinho', Jaboticabal: 'Jaboticabal', Bebedouro: 'Bebedouro', Lencois: 'Lençóis', Pirassununga: 'Pirassununga', Santa: 'Santa', Barbara: 'Bárbara', Mogi: 'Mogi', Paulo: 'Paulo', Caraguatatuba: 'Caraguatatuba', Cubatao: 'Cubatão', Taboao: 'Taboão', Poa: 'Poá', Cajamar: 'Cajamar', Aruja: 'Arujá', Itaquaquecetuba: 'Itaquaquecetuba', Ribeirao: 'Ribeirão', Pires: 'Pires', Varzea: 'Várzea', Mairipora: 'Mairiporã', Aguas: 'Águas', Lindoia: 'Lindóia', Socorro: 'Socorro', Itatiba: 'Itatiba', Nova: 'Nova', Odessa: 'Odessa', Americana: 'Americana', Leme: 'Leme', Araras: 'Araras', Rio: 'Rio', Claro: 'Claro' };
const acentuar = n => n.split(' ').map(w => ACENTOS[w] || w).join(' ');
function cidadeDoCard(t, uf) {
  const c = (t.match(new RegExp('CEP: [\\d-]+, (.+?) - ' + UFS[uf][1] + '\\b')) || [])[1];
  if (!c) return null;
  const k = semAcento(c);
  return (NOMES_IBGE[uf] || {})[k] || (uf === 'SP' && NOMES[c.trim()]) || acentuar(titulo(c.trim()));
}
export function cardParaImovel(id, t, ufPagina) {
  // a página de um estado às vezes traz cartões de outros (ex.: a do Pará traz Paraná e Paraíba)
  const uf = ((t.match(/— ([A-Z]{2}) (?:APARTAMENTO|CASA|SOBRADO|TERRENO)/) || [])[1]) || ufPagina;
  if (!UFS[uf]) return null;
  const cidade = cidadeDoCard(t, uf);
  if (!cidade) return null;
  const tipoM = t.match(new RegExp('— ' + uf + ' (APARTAMENTO|CASA|SOBRADO|TERRENO)')); if (!tipoM) return null;
  const av = num((t.match(/Avaliação: R\$ ([\d.,]+)/) || [])[1]);
  const pr = num((t.match(/Avaliação: R\$ [\d.,]+ R\$ ([\d.,]+)/) || [])[1]);
  if (!av || !pr) return null;
  const desc = Math.round((1 - pr / av) * 100);
  const disputa = /EM DISPUTA/.test(t);
  if (/ENCERRADO/.test(t)) return null;
  if (desc < DESC_MIN && !disputa) return null;
  const end = ((t.match(/(?:RUA|AVENIDA|AV|ESTRADA|ALAMEDA|TRAVESSA|PRACA|RODOVIA|VIELA|LARGO|R )[^]*?CEP/) || [''])[0]).replace(/ - CEP$/, '');
  const partes = end.split(',');
  const bairro = partes.length > 1 ? titulo(partes.pop().trim()) : '';
  const cab = (t.match(new RegExp('imóvel (?:EM DISPUTA )?(.*?)— ' + uf)) || [])[1] || '';
  const modalidade = (MODS.find(([re]) => re.test(cab)) || [, 'Venda'])[1];
  const area = num((t.match(/([\d.,]+) m² priv/) || t.match(/([\d.,]+) m²/) || [])[1]) || undefined;
  const quartos = +((t.match(/% (\d) /) || [])[1] || 0) || undefined;
  const fgts = /FGTS/.test(t), fin = /Financ/i.test(t);
  const det = ['À vista com recursos próprios'];
  if (fin) det.push('Aceita financiamento da Caixa');
  if (fgts) det.push('Aceita usar FGTS (se você se enquadrar nas regras)');
  const praca = (t.match(/1ª Praça: (\d\d)\/(\d\d)\/(\d{4})/) || []);
  const o = {
    id, uf, fonte: 'Caixa', caixaPaga: 'parcial', tipo: titulo(tipoM[1]).replace('Sobrado', 'Casa'), cidade, bairro,
    endereco: titulo(partes.join(',').replace(/,N\. /, ', ').replace(/APTO\./, 'ap.')), preco: pr, avaliacao: av, area, quartos, modalidade,
    pag: { av: 'À vista', fgts, fin, det },
  };
  if (praca[3]) o.data = `${praca[3]}-${praca[2]}-${praca[1]}`;
  if (disputa) o.emDisputa = true;
  if (/TEMPO RESTANTE/.test(t)) o.obs = 'Venda online em andamento';
  if (cidade === 'São Paulo') { const d = DISTRITOS.find(([, re]) => re.test(t)); if (d) o.distrito = d[0]; }
  return o;
}

async function coletarLeilaoMap(browser, uf) {
  const page = await browser.newPage();
  const imoveis = new Map(), resumo = {};
  for (const cidade of [uf]) {
    try {
      await page.goto(`https://leilaomap.com.br/imoveis/${UFS[uf][0]}`, { waitUntil: 'networkidle', timeout: 90000 });
      await page.waitForTimeout(2500);
      if (!(await page.$('a[href*="/imovel/"]'))) {
        console.log('Nenhum cartão. Endereço:', page.url(), 'Título:', await page.title());
        console.log((await page.innerText('body')).replace(/\s+/g, ' ').slice(0, 600));
      }
      let n = 0, ruins = 0;
      for (let pg = 0; pg < 1500; pg++) {
        const cards = await page.$$eval('a[href*="/imovel/"]', as => as.map(a => {
          const c = a.closest('article,li,[class*="card"]') || a;
          return [(a.getAttribute('href').match(/(\d{11,14})/) || [])[1], c.innerText.replace(/\s+/g, ' ')];
        }));
        for (const [id, t] of cards) {
          if (!id) continue; n++;
          const ufc = (t.match(/— ([A-Z]{2}) /) || [])[1];
          if (ufc && UFS[ufc] && !NOMES_IBGE[ufc]) await carregarNomesIbge(ufc);
          const o = cardParaImovel(id, t, uf);
          if (o) imoveis.set(id, o);
          else if (ruins++ < 4) console.log('Cartão não aproveitado:', t.slice(0, 300));
        }
        const prox = page.locator('button', { hasText: /^Próximo$/ });
        if (!(await prox.count()) || await prox.first().isDisabled()) break;
        await prox.first().click(); await page.waitForTimeout(1300);
      }
      resumo[cidade] = n;
    } catch (e) { resumo[cidade] = 'erro: ' + e.message.slice(0, 80); }
  }
  await page.close();
  return { imoveis: [...imoveis.values()], resumo };
}

async function superbid(filtro) {
  let todos = [];
  for (let pg = 1; pg <= 40; pg++) {
    const p = new URLSearchParams({ filter: filtro, locale: 'pt_BR', orderBy: 'endDate:asc', pageNumber: String(pg), pageSize: '100', portalId: '[2,15]', requestOrigin: 'store', searchType: 'opened', timeZoneId: 'America/Sao_Paulo' });
    const r = await fetch('https://offer-query.superbid.net/offers/?' + p, { headers: { 'User-Agent': 'radar-leiloes/1.0' } });
    const j = await r.json(); todos = todos.concat(j.offers || []);
    if (!j.offers || j.offers.length < 100) break;
  }
  return todos;
}

function ofertaParaCarro(o, motivo) {
  const t = (o.product.detailedDescription || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
  const km = num((t.match(/Quilometragem[^\d]{0,20}([\d.]+)/i) || o.product.shortDesc.match(/([\d.]+)\s*KM/i) || [])[1]) || undefined;
  const ano = +((t.match(/Ano Fab\/Modelo:\s*\d{4}\/(\d{4})/) || o.product.shortDesc.match(/(20\d\d)/) || [])[1] || 0) || undefined;
  const fipe = num((t.match(/FIPE[^\d]{0,40}([\d.]+,\d\d)/i) || [])[1]) || undefined;
  const fim = o.endDate ? new Date(o.endDate) : null;
  return {
    id: 'sb-' + o.id, fonte: 'Superbid', modelo: titulo(o.product.shortDesc.replace(/,? ?Placa.*$/i, '').replace(/^VEÍCULO /i, '').replace(/,?\s*(ANO\s*)?\d{4}\/\d{2,4}.*$/i, '').replace(/[\/]/g, ' ').trim()).replace(/\bEv\b/g, 'EV').replace(/\bRs\b/g, 'RS').slice(0, 50),
    ano, condicao: /SINISTR/i.test(o.product.shortDesc) ? 'Sinistrado' : motivo, doc: o.product.judicial ? 'Judicial' : 'Normal', km, fipe, lance: o.price || undefined,
    lanceLabel: o.totalBids ? `${o.totalBids} lances` : 'Lance inicial, sem lances ainda',
    patio: (o.product.location && o.product.location.city) || '', vendedor: o.seller && o.seller.name,
    obs: fim ? 'Termina ' + fim.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : undefined,
    url: 'https://www.superbid.net/oferta/' + o.id, foto: (o.product.thumbnailUrl || '').split('?')[0] || undefined,
  };
}

async function coletarCarros() {
  const carros = new Map();
  const gm = await superbid('seller.id:397421');
  gm.forEach(o => carros.set(o.id, ofertaParaCarro(o, 'Frota GM')));
  const todos = await superbid('product.productType.description:carros-motos');
  todos.filter(o => /sw4|corolla cross/i.test(o.product.shortDesc) && !/19\d\d/.test(o.product.shortDesc))
    .forEach(o => carros.set(o.id, ofertaParaCarro(o, 'Uso normal')));
  todos.filter(o => /avaria[s]? (de|em|no) transporte/i.test(o.product.shortDesc + ' ' + (o.product.detailedDescription || '')))
    .forEach(o => carros.set(o.id, ofertaParaCarro(o, 'Avarias em transporte')));
  return { carros: [...carros.values()], gm: gm.length };
}

// Copart: a lista vem de POST /public/lots/search (o mesmo que a página de busca usa), com filtros por faceta.
const CONDICOES_TOYOTA = ['CONSÓRCIO', 'AVARIAS EM TRANSPORTE', 'USO NORMAL', 'FINANCIAMENTO'];
const tituloCond = s => s.charAt(0) + s.slice(1).toLowerCase();
function loteCopart(x) {
  const modelo = titulo(String(x.ld || '').replace(/^\d{4}\s+/, '')).replace(/\bSw4\b/, 'SW4').replace(/\bHilux SW4\b/, 'Hilux SW4');
  return {
    id: String(x.ln), fonte: 'Copart', modelo, ano: +x.lcy || undefined, condicao: tituloCond(x.lossType || ''),
    doc: x.td || undefined, fipe: +x.la || undefined, lance: +x.hb || undefined,
    lanceLabel: +x.hb ? 'Maior lance' : 'Sem lances ainda', km: +x.orr || undefined,
    patio: x.yn || '', obs: [x.dd && !/^(NORMAL|NÃO AVALIÁVEL)$/.test(x.dd) ? 'Avaria: ' + titulo(x.dd).toLowerCase() : '', x.ad === 'Copart Select' ? 'Copart Select (venda direta)' : ''].filter(Boolean).join(' · ') || undefined,
    url: 'https://www.copart.com.br/lot/' + x.ln, foto: (x.tims || '').split('?')[0] || undefined,
  };
}
async function coletarCopart() {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch();
  const page = await browser.newPage({ locale: 'pt-BR', userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36' });
  let corpo = null;
  page.on('request', r => { if (r.url().includes('/public/lots/search') && r.method() === 'POST' && !corpo) corpo = r.postData(); });
  await page.goto('https://www.copart.com.br/lotSearchResults/?free=true&query=sw4', { waitUntil: 'networkidle', timeout: 90000 });
  for (let i = 0; i < 20 && !corpo; i++) await page.waitForTimeout(1000);
  if (!corpo) { console.log('Copart: a página não fez a busca. Título:', await page.title()); await browser.close(); return null; }
  const buscar = filtros => page.evaluate(async ([corpo, filtros]) => {
    const b = new URLSearchParams(corpo); b.set('query', '*'); b.set('freeFormSearch', 'false'); b.set('length', '500'); b.set('size', '500'); b.set('start', '0'); b.set('page', '0');
    for (const [k, v] of Object.entries(filtros)) b.set('filter[' + k + ']', v);
    const r = await fetch('/public/lots/search', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest' }, body: b });
    return JSON.parse(await r.text()).data.results.content;
  }, [corpo, filtros]);
  const lotes = new Map();
  const avaria = await buscar({ condicao: 'condicao:"AVARIAS EM TRANSPORTE"' });
  avaria.forEach(x => lotes.set(x.ln, x));
  const toyota = await buscar({ marca: 'marca:"TOYOTA"', modelo: 'modelo:"SW4",modelo:"HILUX SW4",modelo:"COROLLA CROSS"' });
  toyota.filter(x => CONDICOES_TOYOTA.includes(x.lossType)).forEach(x => lotes.set(x.ln, x));
  await browser.close();
  console.log(`Copart: ${avaria.length} com avaria de transporte, ${toyota.length} SW4/Corolla Cross (todas as condições), ${lotes.size} no site.`);
  return [...lotes.values()].map(loteCopart);
}

// Zuk (portalzuk.com.br/leilao-de-imoveis, Brasil inteiro, botão "Carregar mais") e Banco do Brasil (seuimovelbb.com.br)
const TIPOS_OK = /^(Apartamento|Casa|Sobrado|Terreno)/i;
async function abrirNavegador() {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch();
  const page = await browser.newPage({ locale: 'pt-BR', userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36' });
  return { browser, page };
}
async function coletarZuk() {
  const { browser, page } = await abrirNavegador();
  await page.goto('https://www.portalzuk.com.br/leilao-de-imoveis', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(3000);
  // clica em "Carregar mais" pelo próprio JS da página (um aviso na tela pode cobrir o botão) e espera os novos cartões
  for (let i = 0; i < 400; i++) {
    const n = await page.locator('.card-property').count();
    const ok = await page.evaluate(() => { const b = document.getElementById('btn_carregarMais'); if (!b || b.offsetParent === null || b.disabled) return false; b.click(); return true; });
    if (!ok) break;
    let cresceu = false;
    for (let t = 0; t < 30; t++) { await page.waitForTimeout(500); if (await page.locator('.card-property').count() > n) { cresceu = true; break; } }
    if (!cresceu) break;
    if (i % 20 === 0) console.log('Zuk: ' + (await page.locator('.card-property').count()) + ' cartões carregados');
  }
  const cards = await page.$$eval('.card-property', cs => cs.map(c => {
    const a = c.querySelector('a[href*="/imovel/"]'); const sp = [...c.querySelectorAll('.card-property-address span')].map(e => e.textContent.trim());
    return { href: a && a.getAttribute('href'), tipo: (c.querySelector('.card-property-price-lote') || {}).textContent, end: sp, precos: [...c.querySelectorAll('.card-property-price')].map(e => e.innerText.replace(/\s+/g, ' ').trim()),
      infos: [...c.querySelectorAll('.card-property-info')].map(e => e.innerText.replace(/\s+/g, ' ').trim()), foto: (c.querySelector('img') || {}).src, texto: c.innerText.replace(/\s+/g, ' ') };
  }));
  await browser.close();
  const hojeD = new Date(hoje), out = new Map();
  for (const c of cards) {
    if (!c.href || !TIPOS_OK.test((c.tipo || '').trim())) continue;
    const id = 'zuk-' + (c.href.match(/-(\d+)\/?$/) || [])[1];
    const [cid, uf, bairro] = ((c.end[0] || '').match(/^(.+?) \/ ([A-Z]{2})(?: - (.*))?$/) || []).slice(1);
    if (!uf || !UFS[uf]) continue;
    const pracas = c.precos.map(t => { const m = t.match(/(\d)º leilão R\$ ([\d.,]+)(?: (\d+))? (\d\d)\/(\d\d)\/(\d{4})/); return m && { n: +m[1], v: num(m[2]), pct: m[3] ? +m[3] : null, data: `${m[6]}-${m[5]}-${m[4]}` }; }).filter(Boolean);
    if (!pracas.length) { const v = num((c.texto.match(/R\$ ([\d.,]+)/) || [])[1]); if (v) pracas.push({ n: 0, v, pct: +((c.texto.match(/(\d+)% /) || [])[1] || 0) || null, data: '' }); }
    if (!pracas.length) continue;
    const atual = pracas.find(p => !p.data || new Date(p.data) >= hojeD) || pracas[pracas.length - 1];
    const aval = pracas.length > 1 ? pracas[0].v : (atual.pct ? atual.v / (1 - atual.pct / 100) : undefined);
    const area = num(((c.infos.join(' ')).match(/([\d.,]+)m²/) || [])[1]) || undefined;
    const quartos = +((c.infos.find(t => /^\d+$/.test(t))) || 0) || undefined;
    out.set(id, {
      id, uf, fonte: 'Zuk', vendedor: 'Zuk', tipo: titulo(c.tipo.trim()).replace('Sobrado', 'Casa'), cidade: cid, bairro: bairro || '', endereco: c.end[c.end.length - 1] || '',
      preco: atual.v, avaliacao: aval ? Math.round(aval * 100) / 100 : undefined, desconto: atual.pct ?? undefined, area, quartos,
      modalidade: atual.n ? `${atual.n}º leilão` : 'Venda direta', data: atual.data || undefined, foto: c.foto || undefined,
      url: new URL(c.href, 'https://www.portalzuk.com.br').href, pag: { av: 'Ver edital', det: ['Condições de pagamento no edital do lote, na página da Zuk'] },
    });
  }
  console.log(`Zuk: ${cards.length} cartões, ${out.size} casas/apartamentos/terrenos.`);
  return [...out.values()];
}
async function coletarBB() {
  const { browser, page } = await abrirNavegador();
  const lista = new Map();
  for (const uf of Object.keys(UFS)) {
    try {
      await page.goto(`https://seuimovelbb.com.br/catalogo/estado/${uf}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
      const achou = await page.waitForSelector('a[href*="/imovel/id/"]', { timeout: 20000 }).then(() => true).catch(() => false);
      if (!achou) { const t = (await page.innerText('body').catch(() => '')).replace(/\s+/g, ' '); console.log('BB', uf, 'sem imóveis.', (await page.title()), t.slice(0, 160)); continue; }
      await page.waitForTimeout(1000);
      for (let pg = 0; pg < 10; pg++) {
        const cards = await page.$$eval('a[href*="/imovel/id/"]', as => as.map(a => [a.getAttribute('href'), (a.closest('.card') || a).innerText.replace(/\s+/g, ' ')]));
        for (const [href, t] of cards) {
          const id = (href.match(/id\/(\d+)/) || [])[1]; if (!id || lista.has(id)) continue;
          const tipo = (t.match(/^(?:Novidade )?(\S+)/) || [])[1] || '';
          if (!TIPOS_OK.test(tipo)) continue;
          const m = t.match(/R\$ ([\d.,]+).*?Valor para proposta (.+?)\s*[-,] ([A-Z]{2})\b/);
          if (!m) continue;
          lista.set(id, { id, uf: m[3], tipo, preco: num(m[1]), cidade: m[2].trim(), modalidade: /Leilão/.test(t) ? 'Leilão' : 'Venda direta' });
        }
        const prox = page.locator('a.page-link, button', { hasText: /^(Próxima|›|»|Next)$/ });
        if (!(await prox.count())) break;
        await prox.first().click().catch(() => {}); await page.waitForTimeout(2500);
      }
      console.log('BB', uf, 'ok, total até agora', lista.size);
    } catch (e) { console.log('BB', uf, e.message.slice(0, 80)); }
  }
  // página de cada imóvel: avaliação, endereço e área
  const out = [];
  for (const i of lista.values()) {
    const o = { id: 'bb-' + i.id, uf: i.uf, fonte: 'Banco do Brasil', vendedor: 'Banco do Brasil', tipo: titulo(i.tipo).replace('Sobrado', 'Casa'), cidade: titulo(i.cidade).replace(/ (De|Da|Do|Das|Dos) /g, m => m.toLowerCase()), bairro: '', endereco: '', preco: i.preco, modalidade: i.modalidade,
      foto: `https://seuimovelbb.com.br/imagem/imovel/${i.id}_1.jpg`, url: `https://seuimovelbb.com.br/imovel/id/${i.id}`, pag: { av: 'À vista', det: ['Condições de pagamento na página do imóvel no Seu Imóvel BB'] } };
    try {
      await page.goto(o.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForFunction(() => /avalia|R\$/i.test(document.body.innerText), null, { timeout: 12000 }).catch(() => {});
      if (page.url().includes('/imovel/')) {
        const t = (await page.innerText('body')).replace(/\s+/g, ' ');
        const av = num((t.match(/[Aa]valia[çc][ãa]o[^R]{0,30}R\$ ?([\d.,]+)/) || [])[1]);
        if (av && av > o.preco) o.avaliacao = av;
        const area = num((t.match(/([\d.,]+) ?m²/) || [])[1]); if (area) o.area = area;
        const end = (t.match(/Endereço:? (.{10,140}?)(?: CEP| Bairro|$)/) || [])[1]; if (end) o.endereco = titulo(end.trim());
        const b = (t.match(/Bairro:? (.{3,60}?)(?: Cidade| CEP| Estado|$)/) || [])[1]; if (b) o.bairro = titulo(b.trim());
        if (/[Oo]cupado/.test(t) && !/[Dd]esocupado/.test(t)) o.obs = 'Ocupado';
        if (/FGTS/.test(t)) { o.pag.fgts = true; } if (/[Ff]inanciamento/.test(t)) { o.pag.fin = true; }
      }
    } catch (e) { /* fica só com os dados do catálogo */ }
    out.push(o);
  }
  await browser.close();
  console.log(`Banco do Brasil: ${out.length} casas/apartamentos/terrenos, ${out.filter(o => o.avaliacao).length} com avaliação.`);
  return out;
}

// Uso:
//   node scripts/coletar.mjs estado SP   -> lê um estado e grava parte/SP.json
//   node scripts/coletar.mjs juntar      -> junta parte/*.json (ou o arquivo anterior do estado), lê carros
//                                           e grava dados-auto.js (SP, carros, resumo) e dados-uf/<UF>.js
const [modo, arg] = process.argv.slice(2);
const lerUF = f => { const t = fs.readFileSync(f, 'utf8'); return JSON.parse(t.slice(t.indexOf(']=') + 2, t.lastIndexOf(']') + 1)); };

if (modo === 'estado') {
  const uf = arg.toUpperCase();
  await carregarNomesIbge(uf);
  const { chromium } = await import('playwright');
  const browser = await chromium.launch();
  const lm = await coletarLeilaoMap(browser, uf);
  await browser.close();
  console.log(`${uf}: cartões lidos ${JSON.stringify(lm.resumo[uf])}, imóveis aproveitados ${lm.imoveis.length}, em disputa ${lm.imoveis.filter(i => i.emDisputa).length}`);
  fs.mkdirSync('parte', { recursive: true });
  if (typeof lm.resumo[uf] === 'number' && lm.resumo[uf] > 0) fs.writeFileSync(`parte/${uf}.json`, JSON.stringify(lm.imoveis));
} else if (modo === 'zuk' || modo === 'bb') {
  let l = null;
  try { l = modo === 'zuk' ? await coletarZuk() : await coletarBB(); } catch (e) { console.log(modo, 'falhou:', e.message); }
  fs.mkdirSync('parte', { recursive: true });
  if (l && l.length) fs.writeFileSync(`parte/${modo}.json`, JSON.stringify(l));
} else if (modo === 'copart') {
  const carros = await coletarCopart();
  fs.mkdirSync('parte', { recursive: true });
  if (carros && carros.length) fs.writeFileSync('parte/copart.json', JSON.stringify(carros));
} else if (modo === 'juntar') {
  fs.mkdirSync('dados-uf', { recursive: true });
  const anterior = fs.existsSync('dados-auto.js') ? (() => { global.window = {}; eval(fs.readFileSync('dados-auto.js', 'utf8')); return window.DADOS_AUTO; })() : null;
  const porUF = {}, ufs = {}, log = [], novos = {}, outrosAntigos = {};
  if (fs.existsSync('parte')) for (const f of fs.readdirSync('parte').filter(f => /^[A-Z]{2}\.json$/.test(f))) {
    const ufArq = f.slice(0, 2);
    for (const i of JSON.parse(fs.readFileSync('parte/' + f, 'utf8'))) { const u = i.uf || ufArq; (novos[u] = novos[u] || new Map()).set(i.id, { ...i, uf: u }); }
  }
  for (const uf of Object.keys(UFS)) {
    let lista = novos[uf] ? [...novos[uf].values()] : null, origem = 'nova';
    const antigoTudo = uf === 'SP' ? (anterior && anterior.imoveis || null) : (fs.existsSync(`dados-uf/${uf}.js`) ? lerUF(`dados-uf/${uf}.js`) : null);
    if (antigoTudo) antigoTudo.forEach(i => { if (i.fonte !== 'Caixa') (outrosAntigos[i.fonte] = outrosAntigos[i.fonte] || []).push(i); });
    const antigo = antigoTudo && antigoTudo.filter(i => i.fonte === 'Caixa');
    // se a leitura falhou ou veio muito menor que a anterior, mantém a anterior
    if (!lista || (antigo && antigo.length > 50 && lista.length < antigo.length * 0.5)) { lista = antigo; origem = 'anterior'; }
    if (!lista) { log.push(`${uf}: sem dados`); continue; }
    lista.forEach(i => { i.uf = i.uf || uf; });
    porUF[uf] = lista; ufs[uf] = lista.length; log.push(`${uf}: ${lista.length} (${origem})`);
  }
  console.log(log.join(' | '));
  // Zuk e Banco do Brasil: lista nova se veio, senão a anterior
  for (const [arq, fonte] of [['zuk', 'Zuk'], ['bb', 'Banco do Brasil']]) {
    let l = fs.existsSync(`parte/${arq}.json`) ? JSON.parse(fs.readFileSync(`parte/${arq}.json`, 'utf8')) : null;
    const ant = outrosAntigos[fonte] || [];
    if (!l || (ant.length > 20 && l.length < ant.length * 0.5)) { l = ant; console.log(`${fonte}: mantendo a lista anterior (${l.length})`); } else console.log(`${fonte}: ${l.length} novos`);
    for (const i of l) { if (!porUF[i.uf]) porUF[i.uf] = []; porUF[i.uf].push(i); }
  }
  for (const uf of Object.keys(porUF)) ufs[uf] = porUF[uf].length;
  let cr = { carros: [], gm: 0 };
  try { cr = await coletarCarros(); } catch (e) { console.log('Superbid falhou:', e.message); }
  if (!cr.carros.length && anterior && anterior.carros) cr.carros = anterior.carros.filter(c => c.fonte === 'Superbid');
  let copart = fs.existsSync('parte/copart.json') ? JSON.parse(fs.readFileSync('parte/copart.json', 'utf8')) : null;
  if (!copart) { copart = (anterior && anterior.carros || []).filter(c => c.fonte === 'Copart'); console.log('Copart: mantendo a lista anterior (' + copart.length + ')'); }
  cr.carros = cr.carros.filter(c => c.fonte !== 'Copart').concat(copart);
  const disputas = Object.entries(porUF).filter(([uf]) => uf !== 'SP').flatMap(([, l]) => l.filter(i => i.emDisputa));
  for (const [uf, lista] of Object.entries(porUF)) if (uf !== 'SP')
    fs.writeFileSync(`dados-uf/${uf}.js`, `// Gerado automaticamente por scripts/coletar.mjs\n(window.RADAR_UF=window.RADAR_UF||{})[${JSON.stringify(uf)}]=${JSON.stringify(lista)};\n`);
  const fontes = [...new Set(Object.values(porUF).flat().map(i => i.fonte))];
  const saida = { geradoEm: hoje, fontes, imoveis: porUF.SP || [], ufs, disputas, carros: cr.carros };
  console.log(`Brasil: ${Object.values(ufs).reduce((a, b) => a + b, 0)} imóveis em ${Object.keys(ufs).length} estados. Em disputa fora de SP: ${disputas.length}. Carros: ${cr.carros.length} (GM: ${cr.gm}).`);
  fs.writeFileSync('dados-auto.js', '// Gerado automaticamente por scripts/coletar.mjs\nwindow.DADOS_AUTO=' + JSON.stringify(saida) + ';\n');
} else {
  console.log('Uso: node scripts/coletar.mjs estado <UF> | juntar');
}
