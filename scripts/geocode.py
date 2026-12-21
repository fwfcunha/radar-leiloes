"""Gera coords.js com latitude/longitude de cada imóvel de dados.js (OpenStreetMap Nominatim)."""
import json, re, time, urllib.parse, urllib.request, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
UA = "radar-leiloes/1.0 (github.com/fwfcunha/radar-leiloes)"

def carregar_dados():
    import subprocess
    js = ("global.window={};const fs=require('fs');eval(fs.readFileSync('dados.js','utf8'));"
          "if(fs.existsSync('dados-auto.js'))eval(fs.readFileSync('dados-auto.js','utf8'));"
          "if(fs.existsSync('dados-uf'))for(const f of fs.readdirSync('dados-uf').sort())eval(fs.readFileSync('dados-uf/'+f,'utf8'));"
          "const b=window.DADOS_BASE,a=window.DADOS_AUTO||{imoveis:[]},o=Object.values(window.RADAR_UF||{}).flat();"
          "process.stdout.write(JSON.stringify({imoveis:b.imoveis.concat(a.imoveis,a.disputas||[],o)}))")
    return json.loads(subprocess.check_output(["node", "-e", js], cwd=ROOT))

ESTADOS = {"AC": "Acre", "AL": "Alagoas", "AP": "Amapá", "AM": "Amazonas", "BA": "Bahia", "CE": "Ceará", "DF": "Distrito Federal",
    "ES": "Espírito Santo", "GO": "Goiás", "MA": "Maranhão", "MT": "Mato Grosso", "MS": "Mato Grosso do Sul", "MG": "Minas Gerais",
    "PA": "Pará", "PB": "Paraíba", "PR": "Paraná", "PE": "Pernambuco", "PI": "Piauí", "RJ": "Rio de Janeiro", "RN": "Rio Grande do Norte",
    "RS": "Rio Grande do Sul", "RO": "Rondônia", "RR": "Roraima", "SC": "Santa Catarina", "SP": "São Paulo", "SE": "Sergipe", "TO": "Tocantins"}

def consulta(params):
    url = "https://nominatim.openstreetmap.org/search?" + urllib.parse.urlencode({**params, "format": "jsonv2", "limit": 1, "addressdetails": 1, "countrycodes": "br"})
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "pt-BR"})
    time.sleep(1.2)
    with urllib.request.urlopen(req, timeout=30) as r:
        res = json.load(r)
    return res[0] if res else None

def limpar_rua(endereco):
    rua = re.split(r",\s*(ap\.|unid\.|bl|casa)|\(", endereco, flags=re.I)[0]
    m = re.match(r"(.+?),\s*(\d+)", rua)
    if m:
        return f"{m.group(2)} {m.group(1).strip()}", m.group(1).strip()
    return rua.split(",")[0].strip(), rua.split(",")[0].strip()

def main():
    dados = carregar_dados()
    saida_p = ROOT / "coords.js"
    antigos = {}
    if saida_p.exists():
        t = saida_p.read_text(encoding="utf-8")
        antigos = json.loads(t[t.index("{"): t.rindex("}") + 1])
    coords = {}
    novos, MAX_NOVOS, cache = 0, 900, {}
    for i in dados["imoveis"]:
        k = i["id"]
        if k in antigos:
            coords[k] = antigos[k]; continue
        if k in coords:
            continue
        novos += 1
        if novos > MAX_NOVOS:
            continue  # o resto fica para a próxima execução
        cidade, bairro = i.get("cidade", ""), i.get("bairro", "")
        estado = ESTADOS.get(str(i.get("uf") or "SP").upper(), "São Paulo")
        com_num, so_rua = limpar_rua(i.get("endereco", ""))
        generica = re.match(r"(rua|avenida|av\.?)\s+\d+\b", so_rua, re.I)
        tentativas = [] if generica else [
            ("numero", {"street": com_num, "city": cidade, "state": estado}),
            ("rua", {"street": so_rua, "city": cidade, "state": estado}),
        ]
        tentativas += [
            ("bairro", {"q": f"{bairro}, {cidade}, {estado}"}),
            ("cidade", {"city": cidade, "state": estado}),
        ]
        for prec, p in tentativas:
            ck = json.dumps(p, sort_keys=True) if prec in ("bairro", "cidade") else None
            if ck and ck in cache:
                r = cache[ck]
                if r: coords[k] = {**r, "prec": prec}; break
                continue
            try:
                r = consulta(p)
            except Exception as e:
                print("erro", k, e); r = None
            if r:
                if prec == "numero" and not (r.get("addresstype") in ("building", "house") or r.get("display_name", "")[:1].isdigit() or r.get("address", {}).get("house_number")):
                    prec = "rua"
                coords[k] = {"lat": round(float(r["lat"]), 6), "lng": round(float(r["lon"]), 6), "prec": prec}
                if ck: cache[ck] = {"lat": coords[k]["lat"], "lng": coords[k]["lng"]}
                print(k, prec, r.get("display_name", "")[:90]); break
            elif ck:
                cache[ck] = None
    saida_p.write_text("window.COORDS=" + json.dumps(coords, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")

if __name__ == "__main__":
    main()
