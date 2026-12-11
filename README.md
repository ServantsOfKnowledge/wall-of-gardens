# Wall of Gardens

[![Wall of Gardens: a world map of botanical gardens, zoos and herbaria](assets/og.png)](https://servantsofknowledge.github.io/wall-of-gardens/)

**The world's botanical gardens, arboreta, herbaria and seed banks, zoos, aquariums and wildlife sanctuaries on one map and one wall, with the flower shows, festivals, free days and volunteer projects where anyone can meet them.**

It is a sister of **[Wall of Archives](https://servantsofknowledge.github.io/wall-of-archives/)**, **[Wall of Galleries](https://servantsofknowledge.github.io/wall-of-galleries/)**, **[Wall of Museums](https://servantsofknowledge.github.io/wall-of-museums/)** and **[Wall of Libraries](https://servantsofknowledge.github.io/wall-of-libraries/)**, and is built the same way: one static site, no account, no ads, works offline after the first visit.

## Two layers

- **The world map** (`data/world-gardens.json`, built by `tools/world_gardens.py`): every item on Wikidata that is a botanical garden, arboretum, zoo, public aquarium, herbarium or seed bank (or a subclass of one) and has coordinates; herbaria without their own point take the point of the place they belong to. Refreshed weekly by `.github/workflows/world-gardens.yml`, which also adds states and cities (`tools/places.py`), photos and websites (`tools/photos.py`) and logos (`tools/logos.py`). It ships empty: the first push fills it.
- **The wall** (`data/gardens.json`, built by `tools/gardens.py`): a hand-picked list of 70 places in 35 countries, from Lalbagh, the Great Banyan in Howrah and the Madras Crocodile Bank to Kew, Padua, the Svalbard Global Seed Vault, Kirstenbosch and Zealandia. Each has a short description, one treasure to look for, and its events.

All data work runs in GitHub Actions: the weekly map refresh, daily news (`news.yml`), weekly photo copies (`photo-copies.yml`) and logos on every wall change (`logos.yml`).

## Run it

Any static server: `python3 -m http.server` in this folder, then open http://localhost:8000. To publish, turn on GitHub Pages from the root of the main branch.

## Add a garden or an event

Add a row to `A` (or an event to `DAYS`) in `tools/gardens.py`, run `python3 tools/gardens.py`, and open a pull request. Gardens added on Wikidata reach the map at the next weekly refresh.

## Licence

Code: MIT. Data: see [LICENSE-DATA.md](LICENSE-DATA.md).
