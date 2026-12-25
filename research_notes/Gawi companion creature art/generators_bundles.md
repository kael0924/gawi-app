# Generators, open-licensed sets and bundles for Gawi companion creatures

Research date: 2026-12-25. Scope: generators, open/CC sets, paid asset packs and bundles, and a brief AI-art caveat. Kenney packs and emoji sets are excluded as instructed. Licenses were read from the live pages through a fetch tool that summarises pages. Before shipping, re-check the LICENSE file or download page for each one.

## Open-source creature/pet/monster generators (code + art licenses, output, expressions)

### Takeaway
**DiceBear "Critters"** is the strongest generator option, and the only strong one found. It is a CC0 1.0 vector style of rounded, big-eyed creatures. It is seed-deterministic, so it suits "random hatch". It has named mood eyes and mouths (happy, sleepy, wink, laugh, ooh, and so on) and built-in blink/bob/sway animation. It makes generic "critters" only: no dragons or serpents, and no growth stages. Other generators found either have no license (Pixeloids) or depict robots or people.

### Cited Findings
- **DiceBear style licenses (from the official licenses page):** 50 styles are CC0 1.0, including Bears, Blobs, Cats, **Critters**, Dogs, Pixel Art, Pixelbot, Voxel Bot, Shapes and Moods. 14 styles are CC BY 4.0 (attribution required), including Adventurer, Big Ears, Big Smile, Croodles, Fun Emoji, Micah, Miniavs, Personas and Toon Head. Icons is MIT. Four styles carry the artist's own "Free for personal and commercial use" terms: Avataaars, Avataaars Neutral, **Bottts** and Bottts Neutral (all Pablo Stanley remixes). The page says it is a summary, not legal advice, and that the linked license texts are authoritative. — [DiceBear Licenses](https://www.dicebear.com/licenses/)
- **Only Critters is a creature style.** Bears, Cats and Dogs are animal styles. Bottts, Pixelbot and Voxel Bot are robots. Fun Emoji is CC BY and emoji-looking, so it is excluded by the user's preference. — [DiceBear Licenses](https://www.dicebear.com/licenses/)
- **What Critters looks like:** colourful creatures with rounded bodies, big eyes and expressive mouths, topped with horns, ears or antennae. It is tagged "Creatures" and "For kids". It was designed by DiceBear under CC0 1.0. You can use it through the HTTP API, the JS and other language libraries, or the Playground, and import it into Figma through DiceBear Studio. The library is at version 11.x. — [DiceBear Critters](https://www.dicebear.com/styles/critters/)
- **Critters component counts (from the style's options doc):**
  - Body: 14 (bell, blob, block, chimney, dome, lean, peak, round, squat, steps, tilt, tower, wedge, wedgeInv)
  - Eyes: 19, including `happy`, `sleepy`, `monoSleepy`, `closedLine`, `wide`, `wink`, `bigPupils`, `sideeye` and `angry`
  - Mouth: 19, including `smile`, `grin`, `laugh`, `open`, `ooh`, `tongue`, `blep`, `tinySmile`, `sad` and `frown`
  - Cheeks: 3 (blush, blushBig, freckles)
  - Pattern: 10
  - Top: 15 (antenna, horns, earsPointy, earsDroop, crown, fin, sprout, spikes, and so on)

  Each component also has a probability setting. Body, accent, background and ink colours can be solid, linear or radial gradients. There is a `tags` option with `mood:positive` and `mood:negative`, and animation options for blink, bob and sway with speed and delay, plus `animationRespectReducedMotion`. — [DiceBear Critters options](https://www.dicebear.com/styles/critters/index.md)
- **Pixeloids** (github.com/nicolasleao/pixeloids) is a procedural SVG generator of "minimal quirky monster characters". It is deterministic by seed and has a `monster` variant (about 4.5 billion combinations) and a `minimal` variant (356,400). It returns SVG strings and has a CSS idle-animation layer. **No license is stated** on the repo page, and it has 2 stars and 0 forks. — [GitHub: pixeloids](https://github.com/nicolasleao/pixeloids)
- Other generator leads from search:
  - A tutorial on generative SVG blob characters. — [dev.to tutorial](https://dev.to/georgedoescode/tutorial-generative-blob-characters-using-svg-1igg)
  - A "Procedural Fakemon Engine" on itch.io. — [itch.io](https://etowner.itch.io/procedural-fakemon-engine)
  - A "Procedural Animal Generator". — [itch.io](https://silascharnon.itch.io/pag)
  - LingDong's Imaginary Creatures, a Processing sketch, not SVG. — [CMU EMS](https://cmuems.com/2016/60212/ngdon/10/27/ngdon-book/)

  I did not check the licenses of any of these.
- **Open-source virtual-pet projects:**
  - Mimotchi (Godot 4): the author states the code is GPL-3.0-or-later and the original base sprites are CC0 1.0. The repo is given as github.com/juliarscat/Mimotchi. — [itch.io Mimotchi](https://juliarscat.itch.io/mimotchi)
  - Petto: GPL v3 code and CC BY-SA 4.0 assets. — [GitHub Petto](https://github.com/MIfeanyi/Petto)

### Inferences
- **Fit for Gawi:**
  - Critters' seed-based generation covers "random companion per user": store the seed and the variant picks.
  - Moods can be mapped onto its eye and mouth variants while the body, top, pattern and colours stay fixed. For example: happy = `happy` eyes + `smile`; cheering = `wide` + `laugh`; sleepy = `sleepy` + `tinySmile`; curious = `bigPupils` or `sideeye` + `ooh`.
  - The three growth stages are not built in. They would need app-side logic, such as a smaller scale and no top for the hatchling, adding top, pattern and cheeks for the young stage, or swapping the body variant.
  - CC0 means no attribution and no restrictions. Because the style JSON is downloadable, the art could be extended with extra parts (egg shell, wings, tails) and still be shipped.
- The rough count of base looks is 14 × 19 × 19 × 15 × 10 × 3, before colours. That is plenty for a "collectible set", but every creature is a blob-like critter. It cannot give named species such as dragon, serpent or fox-spirit unless custom parts are added.
- **GPL code warning:** GPL-licensed virtual-pet code (Mimotchi, Petto) should not be copied into a closed-source app. Mimotchi's CC0 sprites could still be reused separately.
- **Pixeloids:** with no license, default copyright applies, so it is **not usable** unless the author adds one.
- **Bottts:** the "free for personal and commercial use" terms are permissive but are not a standard license. Bottts is also robots, not creatures.

### Gaps
- Whether the newer DiceBear "Critters" style also exists in older DiceBear versions, and when it was added. The page only shows v11.x.
- No good-quality procedural **dragon or serpent** generator with a verified permissive license was found.
- I did not render Critters, so the visual quality was not judged first-hand. Check it in the DiceBear Playground.
- Mimotchi's repo LICENSE files were not opened, and whether it has growth stages was not confirmed.

## Large open-licensed illustration sets of cute creatures in one style

### Takeaway
No large, single-style, CC0 or CC-BY **vector** cute-creature library comparable to Open Peeps was found. CC0 creature art exists mainly as scattered single SVGs (freesvg.org, OpenGameArt) in mixed styles, or as small pixel sets. The biggest consistent CC0 set found, Clint Bellanger's "Tiny Creatures", is built to match Kenney's Tiny Dungeon style, which conflicts with the user's rejection of Kenney.

### Cited Findings
- **Tiny Creatures (Clint Bellanger):** CC0 1.0. 180 sprites at 16×16, including over 100 monsters and over 50 animals. It expands Kenney's Tiny Dungeon "in the same Tiny style". It is also name-your-own-price on itch.io. — [OpenGameArt: Tiny Creatures](https://opengameart.org/content/tiny-creatures); [itch.io](https://clintbellanger.itch.io/tiny-creatures)
- **CC0 single vector monsters on freesvg.org**, in mixed styles:
  - "Cute Cartoon Monster" (#207142)
  - "Alien squid monster" (#81398), with several expressions
  - "monsters moods remix" (#104414)

  — [freesvg #207142](https://freesvg.org/cute-cartoon-monster); [freesvg #81398](https://freesvg.org/alien-squid-monster); [freesvg #104414](https://freesvg.org/monsters-moods-remix)
- **OpenGameArt:**
  - "kawaii monster enemy 03" is listed as a CC0 SVG. — [OpenGameArt](https://opengameart.org/content/kawaii-monster-enemy-03)
  - "Food Monsters Pack" is CC-BY 3.0 with SVG source. — [OpenGameArt](https://opengameart.org/content/food-monsters-pack)
  - "Critter parts" turned up in search, but the page returned HTTP 403, so its license is unverified. — [OpenGameArt](https://opengameart.org/content/critter-parts)
- **Luiz Melo "Monsters Creatures Fantasy"** (itch.io) is described as CC0 and usable commercially. It is a fantasy monster set, not necessarily cute. I only saw the search summary and did not fetch the page. — [itch.io](https://luizmelo.itch.io/monsters-creatures-fantasy)
- "Pixel Monsters Mega Pack" is listed as CC0 per the search summary. It was not fetched. — [itch.io](https://blacis.itch.io/pixel-monsters-mega-pack)
- Icons8 has a "creatures" illustration category, but under Icons8's own commercial licensing. Its terms were not checked. — [Icons8](https://icons8.com/illustrations/creatures)

### Inferences
- Mixing scattered CC0 SVGs would break the "one style" requirement. They are better used as reference than as the shipped set.
- Tiny Creatures will probably look "Kenney-like" to the user. Show it to them before proposing it.

### Gaps
- Wikimedia Commons was not searched within the call budget.
- No open design system with a creature mascot family was found.

## Game-asset packs and bundles with consistent cute fantasy creatures + commercial licenses

### Takeaway
Several paid or name-your-price itch.io packs already contain **evolution lines** (2 to 4 stages per family), which maps directly onto hatchling, young and grown. They allow commercial use but forbid redistributing the raw files. All of them are pixel art, and none include mood or expression variants. Two of them disclose AI assistance. No current Humble or Fanatical bundle built around cute creatures was found as of December 2026.

### Cited Findings
- **iguiw, "Pixel Art Monster Evolution Pack (Front and Back Sprites)"**
  - Contents: 20 families × 4 stages = 80 monsters, from "cute Stage 1 babies" to "boss-level titans". Fire dragons are listed as a theme.
  - Price: name-your-price; there is a free zip, and the premium zip costs $0.99 or more.
  - License: commercial use and modification allowed; the raw files cannot be resold or redistributed; no credit requirement is mentioned.
  - AI: tagged "No generative AI was used."

  — [itch.io iguiw](https://iguiw.itch.io/pixel-art-monster-evolution-pack-front-and-back-sprites)
- **ChrioGames, "Animated Monster Sprites 16x16 with Evolutions"**
  - Contents: 48 animated monsters in 16 families × 3 stages, with front, back and side views.
  - Price: $9.99 list, on sale at $6.99 or more.
  - License: commercial and non-commercial use allowed; modification allowed; resale prohibited, including modified versions.
  - AI: tagged "No generative AI was used."
  - Creature types are not named.

  — [itch.io ChrioGames](https://chriogames.itch.io/monster-sprites-16x16-with-evolutions)
- **Gridwright, "Monster Tamer Creatures"**
  - Contents: 18 creatures in 6 lines × 3 stages; 64×64 battle sprites, 32×32 icons, 4-frame animations.
  - Price: $9.99, on sale at $8.99.
  - License: commercial use allowed; **credit required** ("Art by Gridwright" with a link); no redistribution; no AI training or NFT use.
  - AI: **tagged "AI Assisted"** for both code and graphics.

  — [itch.io Gridwright](https://gridwrightstudio.itch.io/monster-tamer-creatures-pixel-art-evolutions-64x64)
- **BuzPin Studio, "Evolving Creatures Vol. 06"**
  - Contents: 16 families × 2 stages (base and evolved), elemental and grassland themes, no dragons listed.
  - Format: 1254px sheets with a manifest.json.
  - Price: $5.99 or more.
  - License: commercial use allowed; credit optional; no resale as an asset pack.
  - AI: **tagged "AI Assisted."**

  — [itch.io BuzPin](https://buzpin.itch.io/evolving-creatures-vol-06)
- **n3cloud, "Pocket Creature Tamer Adventure Kit"**: 94 creatures, many with 2 to 3 stages. Commercial use requires the paid license; the free tier is non-commercial. This comes from the search summary only; the page was not fetched. — [itch.io](https://n3cloud.itch.io/pocket-creature-tamer-adventure-kit-16-x16-rpg-asset-pack)
- **"Cute Monster Set #1"** (TrulyMalicious) is free for commercial use with credit required, per the search summary. — [itch.io](https://trulymalicious.itch.io/cute-monster-set-1-free)
- The "worthypie" fakemon pack is large, but its creator says AI tools were used. — [itch.io](https://worthypie.itch.io/pixel-art-fakemon-pack-monster-taming-rpg-assets)
- **Humble Bundle:**
  - The December 2026 Humble Choice (#85) is a games bundle, not assets. It runs until 2027-01-05. — [barter.vg](https://barter.vg/bundle/9377/)
  - A "Stylized Fantasy Characters & Creatures" bundle for Unreal and Unity (3D, 30 items, about €28) appears on a third-party tracker. It was not verified on Humble. — [BundleScan](https://bundlescan.com/bundles/humble-the-ultimate-characters-vfx-bundle/)
  - An older "Complete 2D Game Assets" Humble bundle (Pixel Battlers Monsters, Turn Based RPG Monsters) is about 600 days old and **expired**. — [GameFromScratch](https://gamefromscratch.com/complete-2d-game-assets-humble-bundle/)
- **Fanatical:** no current 2D creature bundle was found. A "Mighty 2D Game Dev Assets Bundle" with a Mushroom Monster tier appears in an undated GameFromScratch post, so treat it as past. — [GameFromScratch](https://gamefromscratch.com/?p=25302)
- **itch.io creator bundles found:**
  - "Fantasy Creatures Bundle": $4.47, no end date shown. — [itch.io](https://itch.io/s/197092/fantasy-creatures-bundle)
  - Papoy Core "Monsters Bundle": the sale ended 2026-07-31. — [itch.io](https://itch.io/s/129081/monsters-bundle-40-off)
  - "RPG Monsters Mega Bundle". — [itch.io](https://itch.io/s/70475/rpg-monsters-mega-bundle)

  These are mostly RPG enemies, not cute companions.

### Inferences
- The iguiw pack is the best value and fits growth stages best: 4 stages, a cute stage 1, dragons, no AI, and a sub-$1 premium tier. But stage 4 "titans" may be too fierce for a gentle habit app, so stages 1 to 3 could be used instead.
- None of the packs provide moods. Moods would have to come from app-side effects (bounce, Zzz overlay, sparkles, squash and stretch) or from commissioned edits.
- **Mixing packs:** pixel packs at 16×16 or 64×64 look very different from the app's likely vector UI, and mixing several packs breaks visual consistency.
- **Store and copyright risk of AI-assisted packs:**
  - The license still grants use rights.
  - The art may not be copyrightable by the seller, which weakens exclusivity.
  - The user may also object to AI art, so prefer packs tagged "No generative AI".

### Gaps
- Pixel dimensions for the iguiw pack were not stated.
- None of the packs were visually checked for "cuteness" or consistency.
- Humble's and Fanatical's own sites were not fetched, so bundle availability rests on trackers and news posts.

## AI-generation caveats (brief)

### Takeaway
In the US, purely prompt-generated creature art is not copyrightable, so Gawi would not own exclusive rights to raw AI outputs. It could still use them commercially, subject to the AI tool's terms. Human modification, selection and arrangement can be protected.

### Cited Findings
- The US Copyright Office released Part 2 of its AI report (Copyrightability) on 2025-01-29. It concluded that prompts alone currently "do not provide sufficient human control to make users authors". Human-perceptible authorship, creative modification, or creative selection and arrangement of AI output can be protected, and AI-assisted works are not barred. Applications are judged case by case. — [Copyright Office NewsNet](https://copyright.gov/newsnet/2025/1060.html); [Copyright Office blog](https://blogs.loc.gov/copyright/2025/02/inside-the-copyright-offices-report-copyright-and-artificial-intelligence-part-2-copyrightability/); [IPWatchdog](https://ipwatchdog.com/2025/01/29/part-two-copyright-office-ai-report-says-creative-prompting-doesnt-constitute-authorship/)
- Some asset licenses now explicitly forbid using their art for AI training (Gridwright). — [itch.io Gridwright](https://gridwrightstudio.itch.io/monster-tamer-creatures-pixel-art-evolutions-64x64)

### Inferences
- Practical implication: competitors could copy raw AI creature art with little legal recourse. Hand-editing outputs, for example vectorising and redrawing, strengthens a claim of ownership.
- Generating creatures "in the style of" a known franchise, such as Pokémon, risks trademark and copyright infringement whatever the tool's terms say.

### Gaps
- Apple App Store and Google Play policies on AI-generated art were not checked within the call budget. I'm not aware of a blanket ban on AI art in app assets, but this is unverified.
- Developments after early 2025, such as the Part 3 training report or court rulings like Thaler v. Perlmutter, were not checked.
