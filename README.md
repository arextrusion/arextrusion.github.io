# A.R. Extrusion website

Website of A.R. Extrusion Private Limited, Kashipur, Uttarakhand: reprocessed PP and HDPE granules.

It is a static site with no build step. Any push to `main` updates the live site.

| Path | What it is |
| --- | --- |
| `index.html` | The whole page: text, styles and page script |
| `js/scene.js` | The live 3D scenes |
| `js/models.js` | 3D models and granule positions |
| `js/three.module.min.js` | three.js r169 (MIT licence) |
| `docs/` | PDF data sheets |
| `img/`, `fonts/` | Pictures and typefaces (Saira and Instrument Sans, SIL Open Font Licence) |

To preview on a computer, run `python3 -m http.server` in this folder and open http://localhost:8000.
