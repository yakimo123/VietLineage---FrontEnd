# Artwork of the "Cổ trang sơn son" website theme

Every picture here comes from Duy's AI Studio project "Khung Live Cổ Trang Studio" (a live-stream frame Duy (project owner) made in Google AI Studio, downloaded on 26 November 2026). Duy asked on 26 November 2026 to build this theme from that frame's own pictures. Originals stay outside the repository.

## Pictures made by Google's generative AI

Each original JPG (`src/assets/images/*_1795….jpg` in the frame) carries a C2PA manifest signed by Google: "Created by Google Generative AI", with an invisible SynthID watermark (IPTC source type `trainedAlgorithmicMedia`). They were drawn on a white background. Here the background was removed the way the frame removes it at run time (`prepareOrnamentCutout`: flood fill of the white matte from the edges, enclosed white punched out, edges feathered), then the pictures were tight-cropped, scaled down in Chrome's canvas (two steps, high-quality smoothing) and saved as WebP with alpha, quality 86.

| File | Original in the frame | This copy | Use in the theme |
| --- | --- | --- | --- |
| `den-long.webp` | `prop_palace_lantern_hex_1795209156013.jpg`, 848 × 1264 | 174 × 320 | two lanterns under the roof, swinging |
| `mai-dinh.webp` | `prop_palace_eaves_gold_1795252722604.jpg`, 1376 × 768 | 640 × 239 | palace roof over the title |
| `may-son.webp` | `prop_tihong_cloud_gold_1795209158796.jpg`, 1376 × 768 | 360 × 146 | red lacquer clouds by the menu, drifting |
| `goc-cham.webp` | `prop_carved_corner_relief_1795252807521.jpg`, 1024 × 1024 | 200 × 196 | carved gold corners of the banner |
| `canh-dao.webp` | `prop_peach_bough_inkwash_1795209157548.jpg`, 1264 × 848 | 440 × 274 | peach branch in the footer, swaying |
| `quat.webp` | `prop_folding_fan_imperial_1795252722601.jpg`, 1264 × 848 | 360 × 231 | fan behind the peach branch |
| `ngoc-boi.webp` | `prop_jade_pendant_imperial_1795209184109.jpg`, 848 × 1264 | 91 × 240 | jade pendant in the footer, swinging |
| `nen-son-mai.webp` | `bg_lacquer_silk_imperial_1795209158413.jpg`, 1376 × 768 | 960 × 536, no alpha, quality 78 | carved lacquer silk behind the page |

## Dragons rebuilt by AI Studio

The frame's dragon pictures (`*_reconstructed.png`) are AI Studio's rebuilt, sharpened, transparent copies of pictures Duy uploaded to the AI Studio chat. The source of those uploaded pictures is not known (they show signs of a removed watermark and carry no metadata). Duy decided on 26 November 2026 to use them anyway. Here they were tight-cropped, scaled down the same way and saved as WebP with alpha, quality 86.

| File | Original in the frame | This copy | Use in the theme |
| --- | --- | --- | --- |
| `song-long-trai.webp` | `dragon_song_long_trai_reconstructed.png`, 671 × 846 | 252 × 320 | dragon left of the title, floating |
| `song-long-phai.webp` | `dragon_song_long_phai_reconstructed.png`, 674 × 846 | 253 × 320 | dragon right of the title, floating |
| `long-phung.webp` | `dragon_long_phung_reconstructed.png`, 906 × 920 | 394 × 400 | faint dragon-phoenix crest behind the title |
| `luong-long.webp` | `dragon_luong_long_frieze_reconstructed.png`, 920 × 319 | 640 × 221 | dragon frieze under the menu |
| `kim-long.webp` | `dragon_kim_long_reconstructed.png`, 920 × 678 | 420 × 308 | golden dragon closing the content |

## Drawings taken from the frame's code

- `gam.svg`: the frame's brocade tile (`src/overlay/brocadeSvg.ts`, `buildBrocadeTileSvg`) in the frame's gold, made faint.
- `hoa-roi.svg`: the frame's notched peach petal in its three tones and its gold leaf flake (`OverlayFrame.tsx`, `drawNotchedPeachPetal`, `drawGoldLeafFlake`), laid out by Claude as a seamless tile for the falling petals.

The frame's stickers, character portrait and game picture are not used.
