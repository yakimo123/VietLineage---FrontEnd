# Artwork of the "Rồng mây rực rỡ" website theme

The three dragons were made by Duy (project owner) with ChatGPT (OpenAI) on 12 November 2026, from text prompts written by Claude. No source image was uploaded and nothing was taken from another site or image library. Each copy here was cropped to the drawing, scaled down in Chrome's canvas (two steps, high-quality smoothing) and saved as WebP with alpha, quality 85. The original PNGs (1–2 MB each) stay outside the repository.

| File | Source PNG (Duy's Downloads folder) | This copy | Use in the theme |
| --- | --- | --- | --- |
| `rong-xanh.webp` | `Vibrant Emerald Dragon and Flaming Pearl-1.png`, 1536 × 1024 | 560 × 360, 73 KB | header, one on each side (the left one mirrored with CSS) |
| `rong-do.webp` | `Majestic Chinese Dragon Among Clouds.png`, 1774 × 887 | 560 × 283, 88 KB | band between the menu and the content |
| `rong-tron.webp` | `Fiery Pearl Dragon Circular Emblem-3.png`, 1536 × 1024 | 500 × 386, 90 KB | medallion over the footer |

`cuon-thu-do.svg` (red and gold scroll plaque) was drawn for VietLineage by Claude on 12 November 2026. The fret border reuses `../rong-phuong/hoi-van.svg`.

The clan page members read (`src/features/backend-website/pages/ApiWebsitePage.tsx`) reuses `rong-xanh.webp` (both sides of the header), `rong-tron.webp` (footer medallion), `cuon-thu-do.svg` (title plaque) and `../rong-phuong/hoi-van.svg`.
