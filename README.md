# GeoGuessrCheat 

# 📍 GeoGuessr Street View Location Info

> Userscript para **Tampermonkey** que exibe país, cidade e rua a partir do `panoid` do Street View **e plota um 📍 no mapa de chute do GeoGuessr** — sem precisar de chave de API do Google.

![Tampermonkey](https://img.shields.io/badge/Tampermonkey-userscript-00485B?logo=tampermonkey&logoColor=white)
![Version](https://img.shields.io/badge/version-2.0-blue)
![License](https://img.shields.io/badge/license-MIT-green)
![Status](https://img.shields.io/badge/status-experimental-orange)

---

## ✨ Funcionalidades

- 🔍 **Captura automática do `panoid`** — intercepta as requisições dos tiles do Street View (`streetviewpixels-pa.googleapis.com/v1/tile`) via `PerformanceObserver`, `HTMLImageElement.src`, `XMLHttpRequest` e `fetch`.
- 🗺️ **Obtenção de coordenadas sem chave de API** — usa a instância de `google.maps.StreetViewService` já carregada na página do GeoGuessr.
- 🌎 **Geocodificação reversa gratuita** — consulta o [Nominatim (OpenStreetMap)](https://nominatim.openstreetmap.org/) para obter país, cidade e rua.
- 📍 **Marcador no mapa de chute** — plota um pin com emoji 📍 diretamente no mapa do GeoGuessr usando `google.maps.Marker`.
- 🖥️ **Painel flutuante** — mostra as informações no canto superior esquerdo da tela, com latitude, longitude e link direto para abrir o panorama no Google Maps.
- 💾 **Cache de geocodificação** — evita requisições repetidas para o mesmo `panoid`.

---

## 📦 Instalação

### 1. Instale o Tampermonkey

| Navegador | Link |
|---|---|
| Chrome / Edge / Brave | [Chrome Web Store](https://chromewebstore.google.com/detail/tampermonkey/dhdgffkkebhmkfjojejmpbldmpobfkfo) |
| Firefox | [Add-ons Firefox](https://addons.mozilla.org/firefox/addon/tampermonkey/) |
| Safari | [App Store](https://apps.apple.com/app/tampermonkey/id1482490089) |
| Opera | [Opera Add-ons](https://addons.opera.com/extensions/details/tampermonkey-beta/) |

### 2. Crie o userscript

1. Clique no ícone do Tampermonkey → **"Criar um novo script"**.
2. Apague o conteúdo padrão.
3. Cole o conteúdo do arquivo [`geoguessr-streetview-info.user.js`](./geoguessr-streetview-info.user.js) deste repositório.
4. Salve com `Ctrl+S` (ou `Cmd+S` no macOS).

### 3. Use

1. Abra o [GeoGuessr](https://www.geoguessr.com/).
2. Entre em qualquer partida.
3. O painel **📍 Localização** aparecerá no canto superior esquerdo assim que o primeiro panorama carregar.
4. O 📍 será plotado automaticamente no mapa de chute.

---

## 🔧 Como funciona

![Preview](./image.png)

```text
┌─────────────────────────────────────────────────────────────┐
│  GeoGuessr carrega tiles do Street View                     │
│  (streetviewpixels-pa.googleapis.com/v1/tile?panoid=...)    │
└───────────────────────────┬─────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│  Userscript intercepta a URL e extrai o `panoid`            │
│  (PerformanceObserver + img.src + XHR + fetch)              │
└───────────────────────────┬─────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│  google.maps.StreetViewService.getPanoramaById(panoid)      │
│  → retorna lat/lon (sem chave de API)                       │
└───────────────────────────┬─────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│  Nominatim reverse geocoding                                │
│  → país, cidade, rua                                        │
└───────────────────────────┬─────────────────────────────────┘
                            │
              ┌─────────────┴─────────────┐
              ▼                           ▼
┌──────────────────────────┐  ┌──────────────────────────────┐
│  Painel flutuante (DOM)  │  │  google.maps.Marker 📍       │
│  canto superior esquerdo │  │  no mapa de chute            │
└──────────────────────────┘  └──────────────────────────────┘
