#!/usr/bin/env python3
"""
Coletor de imóveis da Caixa para o Radar de leilões.

Roda no seu computador (o site da Caixa só responde para acessos do Brasil).
Baixa a lista oficial de imóveis de SP, guarda só as cidades e os descontos
que interessam, abre a página de cada imóvel para ver quem paga condomínio
e IPTU, e grava o resultado em dados-caixa.js (lido pelo index.html).

Uso:
    python3 coletar_caixa.py                 # desconto mínimo 30%
    python3 coletar_caixa.py --desconto 50   # só 50% ou mais
    python3 coletar_caixa.py --rapido        # não abre as páginas de detalhe
    python3 coletar_caixa.py --uf SP,RJ --todas   # outros estados, todas as cidades

Só usa a biblioteca padrão do Python 3.
"""
import argparse
import csv
import datetime as dt
import html
import http.cookiejar
import io
import json
import re
import sys
import time
import unicodedata
import urllib.request
from pathlib import Path

LISTA_URL = "https://venda-imoveis.caixa.gov.br/listaweb/Lista_imoveis_{}.csv"
DETALHE_URL = "https://venda-imoveis.caixa.gov.br/sistema/detalhe-imovel.asp?hdnimovel={}"
UA = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0 Safari/537.36")

GRANDE_SP = {"sao paulo", "osasco", "carapicuiba", "santana de parnaiba", "cotia", "itapevi"}
LITORAL = {"ubatuba", "caraguatatuba", "ilhabela", "sao sebastiao", "bertioga", "guaruja",
           "santos", "sao vicente", "itanhaem", "peruibe", "iguape", "ilha comprida", "cananeia"}
EXCLUIR = {"mongagua", "praia grande"}
TIPOS = ("Casa", "Apartamento", "Terreno", "Sobrado", "Lote")


def norm(s):
    s = unicodedata.normalize("NFD", s or "")
    return "".join(c for c in s if unicodedata.category(c) != "Mn").lower().strip()


def num(s):
    s = (s or "").strip().replace("R$", "").strip()
    if not s:
        return None
    if "," in s:
        s = s.replace(".", "").replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return None


def opener():
    jar = http.cookiejar.CookieJar()
    op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
    op.addheaders = [("User-Agent", UA), ("Accept-Language", "pt-BR,pt;q=0.9")]
    return op


def baixar(op, url, tentativas=3):
    for i in range(tentativas):
        try:
            with op.open(url, timeout=60) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001
            if i == tentativas - 1:
                raise
            print(f"  falhou ({e}); tentando de novo...")
            time.sleep(3 * (i + 1))


def ler_lista(raw):
    texto = raw.decode("latin-1")
    linhas = texto.splitlines()
    ini = next(i for i, l in enumerate(linhas) if "Cidade" in l and ";" in l)
    leitor = csv.reader(io.StringIO("\n".join(linhas[ini:])), delimiter=";")
    cab = [norm(c) for c in next(leitor)]

    def col(*nomes):
        for n in nomes:
            for i, c in enumerate(cab):
                if n in c:
                    return i
        return None

    ix = dict(id=col("n do imovel", "imovel"), cidade=col("cidade"), bairro=col("bairro"),
              endereco=col("endereco"), preco=col("preco"), aval=col("avaliacao"),
              desc=col("desconto"), descr=col("descricao"), mod=col("modalidade"),
              link=col("link"), fin=col("financiamento"))
    for row in leitor:
        if len(row) < 5:
            continue
        g = lambda k: row[ix[k]].strip() if ix[k] is not None and ix[k] < len(row) else ""
        yield {k: g(k) for k in ix}


def tipo_de(descr):
    d = descr.strip()
    for t in TIPOS:
        if norm(d).startswith(norm(t)):
            return {"Sobrado": "Casa", "Lote": "Terreno"}.get(t, t)
    return None


def area_de(descr):
    for chave in ("area privativa", "area do terreno", "area total"):
        m = re.search(r"([\d.,]+)\s+de\s+" + chave, norm(descr))
        if m:
            v = num(m.group(1).replace(",", "."))
            if v:
                return v
    return None


def quem_paga(pagina):
    t = norm(re.sub(r"<[^>]+>", " ", html.unescape(pagina)))
    t = re.sub(r"\s+", " ", t)

    def trecho(chave):
        m = re.search(chave + r"\s*:\s*(.{0,260})", t)
        return re.split(r"tributos|condominio|forma de pagamento|regras", m.group(1))[0] if m else ""

    cond, trib = trecho("condominio"), trecho("tributos")
    caixa = lambda s: ("caixa pagara" in s or "responsabilidade da caixa" in s) and "exceder" not in s
    c, i = caixa(cond), caixa(trib)
    if c and i:
        return "total"
    if c:
        return "condominio"
    if i:
        return "iptu"
    if "exceder" in cond or "exceder" in trib:
        return "parcial"
    if cond or trib:
        return False
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--desconto", type=float, default=30)
    ap.add_argument("--rapido", action="store_true", help="não abre as páginas de detalhe")
    ap.add_argument("--uf", default="SP", help="estados separados por vírgula, ex.: SP,RJ")
    ap.add_argument("--todas", action="store_true", help="todas as cidades, não só as suas regiões")
    ap.add_argument("--saida", default=str(Path(__file__).with_name("dados-caixa.js")))
    a = ap.parse_args()

    op = opener()
    linhas = []
    for uf in [u.strip().upper() for u in a.uf.split(",") if u.strip()]:
        print(f"Baixando a lista de imóveis da Caixa ({uf})...")
        try:
            raw = baixar(op, LISTA_URL.format(uf))
        except Exception as e:  # noqa: BLE001
            sys.exit(f"Não consegui baixar a lista da Caixa: {e}\n"
                     "O site só responde para acessos do Brasil; confira sua internet ou VPN.")
        linhas += [dict(r, uf=uf) for r in ler_lista(raw)]

    achados = []
    for r in linhas:
        cid = norm(r["cidade"])
        if not a.todas and (r["uf"] != "SP" or cid in EXCLUIR or cid not in GRANDE_SP | LITORAL):
            continue
        tipo = tipo_de(r["descr"])
        if not tipo:
            continue
        preco, aval = num(r["preco"]), num(r["aval"])
        if not preco or not aval:
            continue
        desc = round((1 - preco / aval) * 100)
        if desc < a.desconto:
            continue
        idn = re.sub(r"\D", "", r["id"]).zfill(14)
        q = re.search(r"(\d+)\s*qto", norm(r["descr"]))
        achados.append({
            "id": idn, "fonte": "Caixa", "uf": r["uf"], "tipo": tipo, "cidade": r["cidade"].title(),
            "bairro": r["bairro"].title(), "endereco": r["endereco"].title(),
            "preco": preco, "avaliacao": aval, "desconto": desc,
            "area": area_de(r["descr"]), "quartos": int(q.group(1)) if q else None,
            "modalidade": r["mod"], "url": r["link"] or DETALHE_URL.format(idn),
            "obs": "Aceita financiamento" if norm(r["fin"]) == "sim" else None,
        })
    achados.sort(key=lambda x: -x["desconto"])
    print(f"{len(achados)} imóveis nas suas cidades com {a.desconto:.0f}% ou mais de desconto.")

    if not a.rapido:
        print("Verificando quem paga condomínio e IPTU em cada um (leva alguns minutos)...")
        for n, x in enumerate(achados, 1):
            try:
                pag = baixar(op, DETALHE_URL.format(x["id"]), tentativas=2).decode("latin-1", "ignore")
                x["caixaPaga"] = quem_paga(pag)
            except Exception as e:  # noqa: BLE001
                x["caixaPaga"] = None
                print(f"  {x['id']}: sem detalhe ({e})")
            if n % 10 == 0:
                print(f"  {n}/{len(achados)}")
            time.sleep(0.8)

    dados = {"geradoEm": dt.date.today().isoformat(), "imoveis": achados}
    js = "window.DADOS_CAIXA = " + json.dumps(dados, ensure_ascii=False, indent=1) + ";\n"
    Path(a.saida).write_text(js, encoding="utf-8")
    pagos = sum(1 for x in achados if x.get("caixaPaga") in ("total", "condominio", "iptu"))
    print(f"Pronto: {a.saida}\n{pagos} imóveis em que a Caixa paga condomínio e/ou IPTU.")
    print("Abra o index.html de novo para ver os dados novos.")


if __name__ == "__main__":
    main()
