// Coleta diária automática: imóveis da Caixa (pelas páginas públicas do LeilãoMap)
// e carros da Superbid/Sold. Gera dados-auto.js, que o index.html junta com dados.js.
import { chromium } from 'playwright';
import fs from 'node:fs';

const CIDADES = {
  'sao-paulo': 'São Paulo', 'osasco': 'Osasco', 'carapicuiba': 'Carapicuíba', 'santana-de-parnaiba': 'Santana de Parnaíba',
  'cotia': 'Cotia', 'itapevi': 'Itapevi', 'barueri': 'Barueri', 'guarulhos': 'Guarulhos', 'itapecerica-da-serra': 'Itapecerica da Serra', 'embu-das-artes': 'Embu das Artes', 'diadema': 'Diadema', 'jandira': 'Jandira',
  'peruibe': 'Peruíbe', 'sao-sebastiao': 'São Sebastião', 'ilhabela': 'Ilhabela', 'santos': 'Santos', 'sao-vicente': 'São Vicente',
  'bertioga': 'Bertioga', 'guaruja': 'Guarujá', 'ubatuba': 'Ubatuba', 'caraguatatuba': 'Caraguatatuba', 'itanhaem': 'Itanhaém',
};
const DISTRITOS = [['Pirituba', /PIRITUBA/], ['Butantã', /BUTANT/], ['Jaguaré', /JAGUAR/], ['Vila São Francisco', /S(AO|ÃO) FRANCISCO/]];
const DESC_MIN = 0; // traz tudo; o site filtra por desconto (padrão 30%)
const hoje = new Date().toISOString().slice(0, 10);
const num = s => s ? +s.replace(/\./g, '').replace(',', '.') : 0;
const titulo = s => s.toLowerCase().replace(/(^|\s|\/)(\S)/g, (m, a, b) => a + b.toUpperCase()).replace(/\b(De|Da|Do|Das|Dos|E)\b/g, w => w.toLowerCase());
const MODS = [[/LICITA/, 'Licitação aberta'], [/VENDA DIRETA ONLINE|COMPRA DIRETA/, 'Venda direta online'], [/VENDA ONLINE/, 'Venda online'], [/LEIL/, 'Leilão SFI']];

const NOMES = Object.fromEntries(Object.values(CIDADES).map(n => [n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase(), n]));
const ACENTOS = { Sao: 'São', Joao: 'João', Jose: 'José', Ribeirao: 'Ribeirão', Andre: 'André', Conceicao: 'Conceição', Aracatuba: 'Araçatuba', Taubate: 'Taubaté', Jundiai: 'Jundiaí', Maua: 'Mauá', Guaruja: 'Guarujá', Itanhaem: 'Itanhaém', Peruibe: 'Peruíbe', Mongagua: 'Mongaguá', Sebastiao: 'Sebastião', Carapicuiba: 'Carapicuíba', Parnaiba: 'Parnaíba', Guacu: 'Guaçu', Mirim: 'Mirim', Braganca: 'Bragança', Paulinia: 'Paulínia', Hortolandia: 'Hortolândia', Sumare: 'Sumaré', Limeira: 'Limeira', Marilia: 'Marília', Assis: 'Assis', Botucatu: 'Botucatu', Itu: 'Itu', Tatui: 'Tatuí', Jacarei: 'Jacareí', Guaratingueta: 'Guaratinguetá', Lorena: 'Lorena', Ourinhos: 'Ourinhos', Avare: 'Avaré', Votuporanga: 'Votuporanga', Aracoiaba: 'Araçoiaba', Atibaia: 'Atibaia', Barretos: 'Barretos', Birigui: 'Birigui', Cacapava: 'Caçapava', Cosmopolis: 'Cosmópolis', Embu: 'Embu', Guaracai: 'Guaraçaí', Indaiatuba: 'Indaiatuba', Ilhabela: 'Ilhabela', Itapetininga: 'Itapetininga', Valinhos: 'Valinhos', Vinhedo: 'Vinhedo', Sertaozinho: 'Sertãozinho', Jaboticabal: 'Jaboticabal', Bebedouro: 'Bebedouro', Lencois: 'Lençóis', Pirassununga: 'Pirassununga', Santa: 'Santa', Barbara: 'Bárbara', Mogi: 'Mogi', Paulo: 'Paulo', Caraguatatuba: 'Caraguatatuba', Cubatao: 'Cubatão', Taboao: 'Taboão', Poa: 'Poá', Cajamar: 'Cajamar', Aruja: 'Arujá', Itaquaquecetuba: 'Itaquaquecetuba', Ribeirao: 'Ribeirão', Pires: 'Pires', Varzea: 'Várzea', Mairipora: 'Mairiporã', Aguas: 'Águas', Lindoia: 'Lindóia', Socorro: 'Socorro', Itatiba: 'Itatiba', Nova: 'Nova', Odessa: 'Odessa', Americana: 'Americana', Leme: 'Leme', Araras: 'Araras', Rio: 'Rio', Claro: 'Claro' };
const acentuar = n => n.split(' ').map(w => ACENTOS[w] || w).join(' ');
function cidadeDoCard(t) {
  const c = (t.match(/CEP: [\d-]+, (.+?) - SAO PAULO/) || [])[1];
  if (!c) return null;
  return NOMES[c.trim()] || acentuar(titulo(c.trim()));
}
function cardParaImovel(id, t, cidadeLista) {
  const cidade = cidadeDoCard(t) || cidadeLista;
  if (!cidade) return null;
  const tipoM = t.match(/— SP (APARTAMENTO|CASA|SOBRADO|TERRENO)/); if (!tipoM) return null;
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
  const cab = (t.match(/imóvel (?:EM DISPUTA )?(.*?)— SP/) || [])[1] || '';
  const modalidade = (MODS.find(([re]) => re.test(cab)) || [, 'Venda'])[1];
  const area = num((t.match(/([\d.,]+) m² priv/) || t.match(/([\d.,]+) m²/) || [])[1]) || undefined;
  const quartos = +((t.match(/% (\d) /) || [])[1] || 0) || undefined;
  const fgts = /FGTS/.test(t), fin = /Financ/i.test(t);
  const det = ['À vista com recursos próprios'];
  if (fin) det.push('Aceita financiamento da Caixa');
  if (fgts) det.push('Aceita usar FGTS (se você se enquadrar nas regras)');
  const praca = (t.match(/1ª Praça: (\d\d)\/(\d\d)\/(\d{4})/) || []);
  const o = {
    id, fonte: 'Caixa', caixaPaga: 'parcial', tipo: titulo(tipoM[1]).replace('Sobrado', 'Casa'), cidade, bairro,
    endereco: titulo(partes.join(',').replace(/,N\. /, ', ').replace(/APTO\./, 'ap.')), preco: pr, avaliacao: av, area, quartos, modalidade,
    pag: { av: 'À vista', fgts, fin, det },
  };
  if (praca[3]) o.data = `${praca[3]}-${praca[2]}-${praca[1]}`;
  if (disputa) o.emDisputa = true;
  if (/TEMPO RESTANTE/.test(t)) o.obs = 'Venda online em andamento';
  if (cidade === 'São Paulo') { const d = DISTRITOS.find(([, re]) => re.test(t)); if (d) o.distrito = d[0]; }
  return o;
}

async function coletarLeilaoMap(browser) {
  const page = await browser.newPage();
  const imoveis = new Map(), resumo = {};
  for (const [slug, cidade] of [['', 'Estado de SP']]) {
    try {
      await page.goto(`https://leilaomap.com.br/imoveis/sao-paulo${slug ? '/' + slug : ''}`, { waitUntil: 'networkidle', timeout: 60000 });
      await page.waitForTimeout(2500);
      let n = 0;
      for (let pg = 0; pg < 600; pg++) {
        const cards = await page.$$eval('a[href*="/imovel/"]', as => as.map(a => {
          const c = a.closest('article,li,[class*="card"]') || a;
          return [(a.getAttribute('href').match(/(\d{11,14})/) || [])[1], c.innerText.replace(/\s+/g, ' ')];
        }));
        for (const [id, t] of cards) {
          if (!id) continue; n++;
          const o = cardParaImovel(id, t, null);
          if (o) imoveis.set(id, o);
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

const browser = await chromium.launch();
const lm = await coletarLeilaoMap(browser);
await browser.close();
let cr = { carros: [], gm: 0 };
try { cr = await coletarCarros(); } catch (e) { console.log('Superbid falhou:', e.message); }
const saida = { geradoEm: hoje, imoveis: lm.imoveis, carros: cr.carros };
console.log('Cartões lidos por cidade:', JSON.stringify(lm.resumo));
console.log(`Imóveis aproveitados: ${lm.imoveis.length} (em disputa: ${lm.imoveis.filter(i => i.emDisputa).length}). Carros: ${cr.carros.length} (GM: ${cr.gm}).`);
const okCidades = Object.values(lm.resumo).filter(v => typeof v === 'number' && v > 0).length;
if (lm.imoveis.length < 200) { console.log('Poucas cidades lidas, mantendo o arquivo anterior.'); process.exit(0); }
fs.writeFileSync('dados-auto.js', '// Gerado automaticamente por scripts/coletar.mjs\nwindow.DADOS_AUTO=' + JSON.stringify(saida) + ';\n');
