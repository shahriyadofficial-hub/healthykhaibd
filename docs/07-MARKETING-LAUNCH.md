# HealthyKhai (by Ojon) — Marketing Engine, Co-Op Meta Ads, 30-Day Reels & n8n Automation (`07-MARKETING-LAUNCH.md`)

**Document ID:** `docs/07-MARKETING-LAUNCH.md`\
**Version:** 1.1 (Dec 17, 2026 – Jan 15, 2027 Launch Playbook)\
**Date:** December 17, 2026\
**Dependencies:** `01-Market-Research-and-Growth-Strategy.md`, `docs/01-BRANDING-DESIGN.md`, `docs/09-DEPLOYMENT-RUNBOOK.md`

---

## 1. Zero-Burn Dhaka Growth Flywheel & Launch Readiness Gate

```mermaid
flowchart LR
    subgraph TopFunnel["Zero-Burn & Self-Funded Traffic"]
        C1["Co-Op Cluster Meta Ads (Kitchen-Funded)"]
        C2["15 Kitchens Cross-Post (~30k Organic Reach)"]
        C3["30-Day Bangla Reels + Meme Group + Unofficial Lab"]
        C4["External Gym/Hostel Groups (Value Posts)"]
    end

    C1 & C2 & C3 & C4 --> Site["healthykhaibd.com (Apnar Ojon Koto? Hero)"]
    Site --> Rev["WhatsApp Reveal Gate (Meta Pixel: Lead)"]
    Rev --> Demo["Direct Kitchen Demo Meal Order (bKash/COD)"]
    Demo --> N8N["n8n 36-Hour WhatsApp Knock"]
    N8N --> Photo["Verified Photo Review (+৳10 HealthyWallet)"]
    Photo --> Trust["Higher Kitchen Trust + Weekly/Monthly Jan 1 Sub"]
    Trust -.->|"Sunday Lead Report Proves ROI"| C1
```

### 1.1 Launch Readiness Gate (SLC: Simple, Lovable, Complete)

Before flipping paid Co-Op Meta Ads ON, confirm the launch scope passes all three SLC checks so we neither stall in endless polishing nor ship broken stubs:

* **Simple:** Does `/` do one core job cleanly? Yes: match a Dhaka buyer's weight/goal/area to verified homemade kitchens and unlock their WhatsApp + Demo Code.
* **Lovable:** Would a Dhaka student or office worker choose to browse it over messy Facebook posts? Yes: `#FAF9F6` editorial food cards, playful Banglish *"Apnar ojon koto?"* dial, real meal photos, and clear Demo prices.
* **Complete:** Is the entire Phase 1 loop whole? Yes: Explore -> WhatsApp Reveal -> Demo Code -> 36h n8n Knock -> Photo Review -> `+৳10` Wallet Credit / Voucher / `৳100` bKash Request.

### 1.2 ORB Channel Architecture (Turn Rented Attention Into Owned Leads)

* **Owned Channels (Target Destination):** `healthykhaibd.com` (organic `/dhaka/[area]` SEO pages) + verified WhatsApp buyer list (`users` + `lead_reveals`). Every social post, Reel, and ad routes back here.
* **Rented Channels (Top-of-Funnel Speed):** Official Page, Unofficial Experiment Page, Meme Group, and `"Healthy Meals Dhaka"` Group.
* **Borrowed Channels (Zero-Cost Credibility):** Dec 31 simultaneous cross-post by 15 launch kitchens (`~2,000` followers each) + value-first cheat sheets inside external Dhaka gym, university hostel, and corporate Facebook groups.

---

## 2. Co-Op Pooled Meta Ads SOP (Hyper-Local Geo-Shuffled Setup)

Home kitchens in Dhaka lose money boosting single-meal graphics across the whole city. We pool micro-budgets per **3–5 km Dhaka cluster**, design `#FAF9F6` carousel creatives at zero fee, and optimize Meta Ads Manager specifically for **WhatsApp Reveals (`Lead` Pixel event)**.

### 2.1 Meta Business Manager, Pixel & Landing Message Match

Verify every item before spending ৳1 of pooled kitchen budget:

1. **Domain Verification:** Add the `TXT` record (`facebook-domain-verification=<META_TOKEN>`) in DNS per `docs/09-DEPLOYMENT-RUNBOOK.md` (§4.2) and verify `healthykhaibd.com` inside Meta Business Manager.
2. **Meta Pixel Events & AEM Priority:**
   * `PageView`: Fires on every route.
   * `ViewContent`: Fires on `/kitchen/[slug]` (`content_name: kitchen.name`, `content_category: area_slug`).
   * `Lead` (Ranked #1 in Aggregated Event Measurement): Fires ONLY on `whatsapp_reveal_completed` (never on page load or mere button click).
3. **FB In-App Browser Speed & Message Match:** Over 90% of Dhaka Meta ad clicks open inside Facebook/Instagram Android WebViews. Every cluster ad MUST point to its exact matching `/dhaka/[area]` or `/kitchen/[slug]` URL (with `?utm_source=meta_coop_<cluster>&utm_medium=paid_social`), showing the exact Demo Price promised on the ad card above the fold.

### 2.2 Campaign Hierarchy (1 Campaign -> 5 Cluster Ad Sets)

* **Campaign Objective:** **Leads** (Website Conversion -> Pixel Event: `Lead`).
* **Budget Control:** **Ad Set Budget Optimization (ABO)** so each cluster spends the exact pooled BDT contributed by its kitchens (`100%` transparent accounting).
* **5 Cluster Ad Sets (Aligned to `areas.cluster_id` in `04-database-rls.md`):**
  1. `AS-01_Dhanmondi-Mohammadpur` (`cluster_dhanmondi`) — Pin on Dhanmondi 27 (`4 km` radius), Ages `20–36`, Broad + Fitness/Gym/Home-cooked interests. Links to `/dhaka/dhanmondi?utm_source=meta_coop_dhanmondi`.
  2. `AS-02_Mirpur-Belt` (`cluster_mirpur`) — Pin on Mirpur 10 (`4.5 km` radius), Ages `19–34`. Links to `/dhaka/mirpur-10?utm_source=meta_coop_mirpur`.
  3. `AS-03_Gulshan-Banani-Bashundhara` (`cluster_gulshan`) — Pins on Banani 11 (`3 km`) + Bashundhara Gate (`3 km`), Ages `22–40`. Links to `/dhaka/gulshan?utm_source=meta_coop_gulshan`.
  4. `AS-04_Uttara-Nikunja` (`cluster_uttara`) — Pin on Uttara Sector 7 (`4.5 km`), Ages `20–38`. Links to `/dhaka/uttara?utm_source=meta_coop_uttara`.
  5. `AS-05_Motijheel-Khilgaon-Rampura` (`cluster_central`) — Pin on Khilgaon/Motijheel (`4 km`), Ages `21–38`. Links to `/dhaka/motijheel?utm_source=meta_coop_central`.
* **Ad Format (Shuffled Multi-Kitchen Carousel + Dynamic Creative):**
  * Enable **"Automatically show the best performing cards first"** so kitchens with crisp real food photos and strong Demo prices rise naturally—lifting CTR for the entire cluster.
  * **Card 1 (Scroll-Stopper):** Warm alabaster `#FAF9F6` card + `Hind Siliguri` headline: *"Mirpur-e ৳135-te homemade healthy demo meal?"*
  * **Cards 2–6 (Participating Cluster Kitchens):** Real `16:10` meal photo, Demo Price badge (`Demo ৳150`), protein/kcal tag (`38g protein · 480 kcal`), kitchen name -> deep-links directly to `/kitchen/[slug]?utm_source=meta_coop_<cluster>`.
  * **Final Card (Jan 1 Urgency):** *"Pore korbo bole 2026 shesh. Ajkei 1-ta demo box try korun, Jan 1 theke nearest kitchen lock korun."*

### 2.3 Creative Testing (3-2-2 Method) & Weekly Optimization Rules

* **Test Before Scaling:** Launch each active cluster with **3 creative angles** (Hostel/Budget Pain vs Office Clean Lunch vs Protein/Gym), **2 scroll-stopping hooks** per angle, and **2 primary text variants** (short Banglish vs price-table comparison).
* **Optimization Rules (Check Every 72 Hours — Never Edit Mid-Learning):**
  * Pause any ad card or creative variant with `CTR < 0.8%` after `৳800` spend.
  * Watch **7-day Frequency**: if frequency exceeds `3.0`, rotate in fresh Reels/photo reviews from Week 1 buyers to prevent ad fatigue.
  * Judge winners by **Cost Per Verified WhatsApp Reveal (`CPL`)**, never clicks or likes alone.

### 2.4 Transparent Pool-Splitting Sheet Formulas (5-Kitchen Cluster Example)

Working baseline: `[COOP_AD_PRICE_TBD]` = `৳1,000/week` per kitchen (`৳5,000/week` total cluster pool). Keep this live in a view-only Google Sheet and publish verified weekly summaries on `/partners/ads` (`ad_pool_cycles`):

| Column | Formula / Definition | Example (5 Kitchens) |
| :--- | :--- | :--- |
| `A: Kitchen Name` | Partner kitchen name | Kitchen 1..5 |
| `B: Weekly Contribution (৳)` | Kitchen's pool payment | `৳1,000` each (`SUM = ৳5,000`) |
| `C: Pool Share (%)` | `=B2/$B$7` | `20.0%` |
| `D: Actual Meta Spend (৳)` | From Meta invoice (incl. VAT/FX) split by `C` | `=Total_Meta_Invoice * C2` |
| `E: Verified WhatsApp Reveals` | Exported from `/admin` `lead_reveals` | e.g., `28` reveals |
| `F: Cost Per Reveal (৳)` | `=IFERROR(D2/E2, 0)` | `৳35.7` per warm buyer lead |

### 2.5 Sunday Weekly Kitchen ROI WhatsApp Template (Drives Auto-Renewal)

> *"Assalamu Alaikum [Kitchen Name] team! Ei shoptah-er HealthyKhai Co-Op Report ready:*
>
> * *Cluster Meta Ad Spend (Apnar Share): **৳[Share]***
> * *Apnar Kitchen-e Verified WhatsApp Reveals: **[Count] jon Dhaka buyer***
> * *Cost per warm lead: Matro **৳[CPL]***
> * *Meta Invoice & Breakdown: `https://healthykhaibd.com/partners/ads`*
>
> *Next week-er cluster ad pool lock korchi ajk rat 10-tay. Continue korben?"*

### 2.6 Dec 31 / Jan 1 Simultaneous 15-Kitchen Cross-Post Kit (~30,000 Organic Reach)

Deliver a customized Canva Story (`9:16`) + Square Feed (`1:1`) graphic to every launch kitchen showing their real dish photo + **"HealthyKhai Tasted · First Demo Offer"** stamp. Coordinate all 15 kitchens to publish at **8:00 PM on December 31, 2026**:

> *"2027-e healthy khawa shuru korben? Ekhon amader homemade healthy meal menu, daily calories ar exclusive First-Time Demo Discount dekhte parben HealthyKhai-te. Link-e giye demo code unlock korun ar direct amader WhatsApp-e order din: `https://healthykhaibd.com/kitchen/[slug]`"*

---

## 3. Complete 30-Day Bangla/Banglish Reels Script Bank ("Why You Should Eat Healthy")

Shoot **25–40 second vertical `9:16` Reels** on a smartphone using real Dhaka plates, tight pacing (cut every 2–3 seconds), and bold `Hind Siliguri` + `Plus Jakarta Sans` two-line subtitles (`3–5 words/line`). Test raw cuts on the **Unofficial Experiment Page** first; polish winners for the **Official Brand Page**.

### 3.1 Days 1–10: Fear, Science, Hostel Pain & New Year Urgency

| Day & Trigger | 3-Second Hook (Visual + Verbal + Text Overlay) | Core Script & Visual Cue (15–25s) | Closing CTA (Last 5s) |
| :--- | :--- | :--- | :--- |
| **Day 1 — Wake-Up Fear** | **Visual:** Pour 4 tbsp soybean oil into a clear glass next to a hotel curry.<br>**Voice & Text:** *"Dhaka-r ekta regular restaurant lunch-e koto chamoch tel thake janen?"* | *"Apni bhabchen shudhu bhat-murgi khachhen, kintu protidin 400 extra calorie shudhu tel thekei pete dhukche. Weight kombe kibhabe? Homemade low-oil kitchen-e shift korlei lunch-ei 350 kcal save hoy."* | *"Bio-te `healthykhaibd.com`-e giye apnar Dhaka area-r tasted kitchen check korun."* |
| **Day 2 — Science Myth** | **Visual:** Split-screen: sweaty treadmill vs 2 crispy singara + milk cha.<br>**Voice & Text:** *"1 ghonta treadmill dourale koto calorie burn hoy? Shudhu 2-ta singara!"* | *"Gym shudhu 20%, baki 80% apnar plate. Exercise kore jodi abar oily khabar khan, shudhu body tired hobe, fat loss hobe na. Protein baran ar tel koman."* | *"Apnar ojon diye 10 second-e daily protein target janun `healthykhaibd.com`-e."* |
| **Day 3 — Hostel Pain** | **Visual:** Mess thin dal + oily alu bhaji vs neat ৳150 homemade grilled chicken box.<br>**Voice & Text:** *"Hostel ba mess-e thakle ki healthy khawa impossible?"* | *"Shobai bole healthy diet mane ৳500-er cafe salad. Dhaka-te onk homemade kitchen ৳140–৳180-tei clean chicken, egg, ruti ar shobji box dey—direct kitchen price-e."* | *"Apnar hall ba mess area-r nearest budget kitchen dekhun link-e."* |
| **Day 4 — Protein Audit** | **Visual:** Overhead shot of huge white rice mound + tiny fish piece.<br>**Voice & Text:** *"Average Bangali plate-e protein thake matro 12–15 gram!"* | *"Apnar body-r protidin dorkar 80–120g protein. Kom protein khawar jonnoi duper-e ghum lage, hair fall hoy ar pet barbe. Ekta double-chicken/dim box add korlei math mile."* | *"Comment-e apnar ojon (kg) likhun, exact protein target reply dichi!"* |
| **Day 5 — Funny Debate** | **Visual:** Dramatic split-screen courtroom face-off holding a bowl of rice.<br>**Voice & Text:** *"Debate: Bhat chere diet korben naki bhat kheyei fat loss?"* | *"Bhat kono shotru na. Extra tel ar portion control na thakai ashol problem. 1 cup controlled bhat + 35g protein + shobji kheyei Dhaka-r manush best fat loss kore."* | *"Team Bhat naki Team No-Bhat? Comment-e vote din!"* |
| **Day 6 — Office Hustle** | **Visual:** Desk clock at 2:10 PM + ৳480 Foodpanda burger total vs ৳180 home lunch.<br>**Voice & Text:** *"Dupur 2-tay office-e khida laglei burger order den?"* | *"Mash sheshe dekhen ৳8,000 khabar-e geche, sathe gastric ar weight gain free. Weekly homemade office tiffin nile taka-o bache, 4 PM crash-o bondho hoy."* | *"Gulshan, Banani, Dhanmondi, Motijheel office lunch dekhun bio link-e."* |
| **Day 7 — Solo Dieter** | **Visual:** Relatable meme cut of mom holding a khunti glaring at the kitchen.<br>**Voice & Text:** *"Bashay ammu ke bolben amar jonno alada diet ranna korte? Impossible!"* | *"Family-r 5 joner jonno ranna kore abar apnar jonno alada olive-oil chicken keu banabe na. Shudhu duper-er box-ta nearby home kitchen theke niye nin—zero drama."* | *"Prothom bar 1-ta First Demo Meal try korun discount-e."* |
| **Day 8 — Price Truth** | **Visual:** Side-by-side receipt: ৳450 cafe salad vs ৳165 homemade protein box.<br>**Voice & Text:** *"Cafe healthy bowl ৳450 vs Homemade kitchen ৳165: parthokko kothay?"* | *"Delivery app-gulo 25–30% commission kate bole kitchen dam baray. HealthyKhai kono commission ney na, tai apni direct kitchen price-ei bKash ba COD-te clean khabar pan."* | *"Direct kitchen WhatsApp unlock korun `healthykhaibd.com`-e."* |
| **Day 9 — ৳10 Review Hook** | **Visual:** Screen recording: upload real meal photo -> `+৳10 Added!` toast.<br>**Voice & Text:** *"Healthy khabar kheye chobi tule review dilei ৳10 wallet credit?"* | *"Fake review bondho korte amra shudhu real meal photo review approve kori. 10-ta review-e ৳100 bKash withdraw, ba matro ৳20 holei next kitchen order-e instant discount!"* | *"Ajkei 1-ta demo box try kore apnar honest photo review din."* |
| **Day 10 — Jan 1 FOMO** | **Visual:** Calendar pages flipping fast to January 1, 2027.<br>**Voice & Text:** *"‘Agami Shombar theke diet korbo’ bolte bolte puro 2026 shesh!"* | *"Pore korbo bole ar hobe na. Ajkei apnar nearest kitchen theke 1-ta Demo Box order kore taste check korun. Bhalo lagle Jan 1 theke weekly plan lock kore felun."* | *"Link-e giye 'Apnar Ojon Koto?' slider drag korun ar Demo Code nin!"* |

### 3.2 Days 11–20: Habit Audits, Myths & Neighborhood Spotlights

| Day & Trigger | 3-Second Hook (Visual + Verbal + Text Overlay) | Core Script & Visual Cue (15–25s) | Closing CTA (Last 5s) |
| :--- | :--- | :--- | :--- |
| **Day 11 — Cha Audit** | **Visual:** Pouring 3 teaspoons of sugar into 3 consecutive cups of milk cha.<br>**Voice & Text:** *"Din-e 3 cup chini-dudh cha = bochore koto kg extra chobi?"* | *"Ek cup sweet milk cha-te pray 120–150 calorie. Din-e 3 cup mane shudhu cha thekei 400+ calorie, mane mashe pray 1.5 kg fat gain potential. Black cha ba kom chini-te shift korun."* | *"Ojon tab-e giye apnar Cha Counter diye Dhaka Health Score check korun!"* |
| **Day 12 — Myth-Buster** | **Visual:** Pouring warm lemon-honey water with bold red `MYTH` stamp.<br>**Voice & Text:** *"Khali pete lebu-modhu khele ki pet-er chobi gole?"* | *"Modhu-te-o chini ar calorie ache. Lebu pani hydration dey, kintu fat burn hoy shudhu calorie deficit ar clean protein khawar karone. Shortcut chere real meal plan follow korun."* | *"`healthykhaibd.com/diet`-e giye free Deshi Diet Blueprint banay nin."* |
| **Day 13 — Salad Scam** | **Visual:** Weighing mayo-drenched restaurant salad vs homemade grilled chicken + veg.<br>**Voice & Text:** *"Restaurant-er ৳500 salad-e koto calorie mayonaise thake janen?"* | *"Baire Caesar ba creamy dressing-wala salad-e 600+ calorie thake—ekta burger-er soman! Asol fat-loss meal-e thake clean grilled protein, steamed veg ar kom tel."* | *"Comment-e bolun: Restaurant salad naki Deshi homemade meal?"* |
| **Day 14 — Student Budget** | **Visual:** Holding two ৳100 notes over 3 daily meals (eggs, chicken box, dal-ruti).<br>**Voice & Text:** *"Student budget ৳200/day-te 80g protein kibhabe milaben?"* | *"Shokal: 3-ta boiled egg + 2 ruti (~৳55). Dupur: Under-৳150 homemade chicken meal box (~35g protein). Raat: Bashar dal-shobji + 1 dim (~20g). Total ~80g protein under budget."* | *"Under-৳150 Dhaka kitchens filter korun `healthykhaibd.com`-e."* |
| **Day 15 — Mirpur Spotlight** | **Visual:** Unboxing a steamy homemade meal box in front of Mirpur 10 metro station.<br>**Voice & Text:** *"Mirpur-e ৳135–৳150-te homemade healthy box pawa jay?"* | *"Amra Mirpur-er kitchen nije taste-check kore list korechi. Kom tel, fresh chicken ar zero delivery markup. First-time Demo Meal order kore nijei taste test korun."* | *"`healthykhaibd.com/dhaka/mirpur-10`-e giye Demo Code unlock korun."* |
| **Day 16 — Dhanmondi Spotlight** | **Visual:** Quick macro scale check of a Dhanmondi low-oil chicken & brown rice box.<br>**Voice & Text:** *"Dhanmondi/Mohammadpur-e office ba varsity? Ei low-oil box-ta dekhun."* | *"Lake-e walk kore ba varsity class shesh kore hotel-er tehari khaben na. Dhanmondi-te ekhon weekly homemade healthy subscription matro ৳150–৳190 per meal theke shuru."* | *"Dhanmondi kitchen-er menu dekhun link-e."* |
| **Day 17 — Fatty Liver Wake-Up** | **Visual:** Pointing to simple liver/belly visceral fat graphic beside late-night biryani.<br>**Voice & Text:** *"25 bochor boyoshei Dhaka-te fatty liver eto barche keno?"* | *"Din-bhor desk job, 0 walk, ar rate extra tel-chini delivery khabar. Shudhu 30 din duper-er lunch-ta clean low-oil home meal-e change kore dekhun—pet ar energy duitai halka lagbe."* | *"Ajkei `/calories`-e check korun apnar regular lunch-e koto kcal ache."* |
| **Day 18 — Chest Day Humor** | **Visual:** Pumping dumbbells hard in gym -> next cut: sweating over 1 plate tehari.<br>**Voice & Text:** *"Gym-e 2 ghonta chest day, baire eshe 1 plate kacchi. Relate korte paren?"* | *"2 ghonta gym kore 500 calorie burn korlen, ar 15 minute-e 1,100 calorie dhukalen. Gym bros, post-workout clean meal bag-e ba office-e order kore rakhun."* | *"Amader Meme Group-e join korun ar high-protein kitchens check korun."* |
| **Day 19 — Deshi Plate Rule** | **Visual:** Top-down plate split into 50% shak/veg, 25% fish/chicken, 25% rice.<br>**Voice & Text:** *"Kon-o app ba scale charai Deshi plate balance korar 3-ta rule!"* | *"Rule 1: Ordhek plate shobji ba salad. Rule 2: Hat-er talur soman chicken ba mach. Rule 3: 1 cup bhat ba 2-ta ruti, ar bhorta/jhol-e extra tel skip. Easy!"* | *"Ajk duper-e ki khelen? `/calories`-e 2 tap-e log kore rings check korun."* |
| **Day 20 — Ojon Story Card** | **Visual:** Screen-recording taking the Ojon Habit Quiz and downloading the `9:16` Story Card.<br>**Voice & Text:** *"Amar Dhaka Health Score 74/100. Apnar score koto dekhun!"* | *"30 second-e cha cup, push-ups, screen time ar ghum diye dekhe nin apnar Dhaka archetype ki. Story-te download kore bondhuder tag korun—ke beshi fit dekhi!"* | *"`healthykhaibd.com/ojon`-e giye apnar Story Card banan free-te."* |

### 3.3 Days 21–30: Trust Proof, Local Spots & Retention Loops

| Day & Trigger | 3-Second Hook (Visual + Verbal + Text Overlay) | Core Script & Visual Cue (15–25s) | Closing CTA (Last 5s) |
| :--- | :--- | :--- | :--- |
| **Day 21 — Taste-Check Proof** | **Visual:** Behind-the-scenes tasting 3 home-kitchen boxes and weighing chicken portion.<br>**Voice & Text:** *"Keno amra kitchen list korar age nije khabar taste kori?"* | *"Internet-e chobi dekhe order dile onk somoy baje taste ba baashi khabar ashe. Tai HealthyKhai team age sample box taste kore, packaging dekhe, tarpor `HealthyKhai Tasted` badge dey."* | *"Verified Tasted kitchens browse korun `healthykhaibd.com`-e."* |
| **Day 22 — Midnight Mess Hunger** | **Visual:** Checking watch at 12:15 AM in a hostel room -> 3 clean snack swaps.<br>**Voice & Text:** *"Raat 12-tay mess-e khida lagle chips na kheye ki khaben?"* | *"1: 2-ta boiled egg + black pepper (~৳30). 2: 100g tok doi + shosha (~৳35). 3: Muri + roasted chola + peyaj-morich (tel chara, ~৳25). Budget-o thik, calorie-o control."* | *"Reel-ta save korun ar `/calories`-e snack macros dekhun."* |
| **Day 23 — Gulshan/Banani Office** | **Visual:** Walking past pricey Gulshan cafe menus (৳480+) into an office desk lunch.<br>**Voice & Text:** *"Gulshan/Banani office-goers: ৳450 cafe lunch-er taka bachan!"* | *"Clean khawar jonno daily ৳500 khoroch korte hoy na. Gulshan, Banani, Mohakhali-te delivered homemade high-protein tiffin ekhon ৳170–৳240-tei available."* | *"View `/dhaka/gulshan` ar `/dhaka/banani` kitchens bio link-e."* |
| **Day 24 — Gym vs Diet** | **Visual:** Two arrows pointing at a split scale: 80% Kitchen vs 20% Barbell.<br>**Voice & Text:** *"Gym chara shudhu diet kore ki body shape change kora jay?"* | *"Weight loss-er 80% ashe calorie ar food choice theke. Gym apnake muscle ar posture dey, kintu gym na pele-o clean diet + 30 min hata diye fat loss 100% possible."* | *"Home workout + diet blueprint check korun `healthykhaibd.com/diet`-e."* |
| **Day 25 — AI vs Coach** | **Visual:** Showing all 3 tabs inside `/diet` (`Upload Plan`, `Build Free Plan`, `Expert Coaches`).<br>**Voice & Text:** *"Free AI diet chart naki Bangladeshi Coach? Kokhon kon-ta niben?"* | *"Routine simple hole amader free Deshi Diet Builder + Copyable AI Prompt-ei hoye jabe. Kintu PCOS, injury ba contest prep thakle direct vetted Bangladeshi coach-er WhatsApp nin."* | *"3-ta option-ei explore korun `healthykhaibd.com/diet`-e."* |
| **Day 26 — Week 1 UGC Proof** | **Visual:** Fast montage of 6 real Week-1 buyer meal photos & honest star ratings.<br>**Voice & Text:** *"Ei shoptah-e Dhaka buyers-ra kon homemade box beshi pochondo korlo?"* | *"Shob photo real buyer-der upload kora, receipt ar anti-fraud check pass kore approved. Protita real photo review-te buyer peyechen ৳10 HealthyWallet credit."* | *"Apnar review-te ৳10 pete ajkei ekta Demo Meal try korun."* |
| **Day 27 — Uttara Spotlight** | **Visual:** Clean homemade lunch setup on a sunny Uttara balcony.<br>**Voice & Text:** *"Uttara-te affordable clean weekly meal subscription khujchen?"* | *"Uttara Sector 1–14 porjonto homemade low-oil kitchen-gulo ekhon ek jaygay. Menu, protein ar real buyer rating dekhe direct kitchen-e WhatsApp korun."* | *"`healthykhaibd.com/dhaka/uttara`-te giye area kitchens dekhun."* |
| **Day 28 — Egg Yolk Myth** | **Visual:** Slicing a perfectly boiled egg in half.<br>**Voice & Text:** *"Dim-er kusum khele ki cholesterol bere jay? Honest 2026 fact!"* | *"Healthy manush-der jonno din-e 1–2 ta puro dim-e dietary cholesterol problem kore na, borong kusum-e thake Vitamin D, choline ar healthy fat. Asol culprit trans-fat ar bhaja tel."* | *"Boiled egg ar Deshi food macros dekhun `/calories`-e."* |
| **Day 29 — Screen Time Roast** | **Visual:** Phone Screen Time popup showing `7h 42m` + `0 push-ups`.<br>**Voice & Text:** *"6 ghonta screen time + 0 push-ups? Apnar Ojon Score koto hobe?"* | *"Amader playful Ojon Habit Quiz-e dekhen apnar Dhaka lifestyle kothay dariye ache. Judgment nei, shudhu fun score ar 1-ta choto actionable habit step."* | *"`healthykhaibd.com/ojon`-e giye score check korun."* |
| **Day 30 — Month-1 Retention** | **Visual:** Calm morning coffee + healthy tiffin box + checkmark on 30-day calendar.<br>**Voice & Text:** *"Day 30: Prothom 1 mash clean khawar por body-te ki difference bujha jay?"* | *"Acidity kome, duper-er ghum chole jay, ar pocket-o restaurant bill theke bache. Ekbar rhythm dhore felle weekly homemade box-ei jibon easy hoye jay."* | *"Next month-er nearest kitchen lock korun `healthykhaibd.com`-e."* |

---

## 4. Day-by-Day 15-Day 4-Channel Launch Calendar (Dec 17, 2026 – Jan 1, 2027)

Every external group post follows the **Zero-Spam Rule**: deliver standalone value first; drop links *only* via DM when someone comments `'LIST'` or inside explicitly permitted thread replies.

| Date | 1. "Healthy Meals Dhaka" (High-Intent Group) | 2. Meme Group (Viral Top-of-Funnel) | 3. Official Brand Page (`HealthyKhai`) | 4. Unofficial Experiment Page (Lab) | External Dhaka Gym / Varsity Groups |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Dec 17** | Poll: *"Jan 1 theke diet shuru korben? Kon Dhaka area-te trusted homemade kitchen lagbe?"* | Launch post + meme: *"2026 resolution vs Dec 17 night kacchi plate"*. | Clean `#FAF9F6` teaser graphic: *"Zero commission homemade healthy food discovery coming Jan 1."* | Hot-take post: *"Bhat chara diet korle jibone shukhi howa jay?"* | Gym Group #1: *"Deshi food calorie cheat sheet (bhat, dim, singara, cha)"* — text/image only, 0 links. |
| **Dec 18** | Share 3 biggest problems buyers face ordering diet food on FB (oil, fake reviews, ৳450 prices). | Hostel meme: *"Mess-er dal-e protidin protein khujchi"* (Banglish). | Reveal brand mission + how `HealthyKhai Tasted` works. | Poll: *"Worst Dhaka diet trap: Restaurant Caesar salad vs Sugar milk cha?"* | Varsity Hostel Group #1: Budget protein math (`৳200/day = 80g protein`). |
| **Dec 19** | Post tasting BTS photos from first 5 kitchens + ask what Demo Price feels fair (`৳130`–`৳160`). | Gym bro meme: *"2 hr workout + 1 plate tehari = net zero"*. | Carousel: *"Why HealthyKhai charges 0% commission"* (transparent pricing). | Raw 15s street-style clip: *"Keno Dhaka-te ৳450 salad scam?"* | Corporate Dhaka Group #1: *"Why 2 PM office slump happens after hotel lunch."* |
| **Dec 20** | Behind-the-scenes: *"First 8 kitchens passed our sample taste test!"* | *"Agami Shombar theke diet"* calendar meme. | **Reel Day 1** (4 tbsp oil in hotel curry) + link in bio. | Test raw alternate hook for Day 1 Reel (shorter 18s cut). | Gym Group #2: *"Comment 'LIST' if you want our tested Dhaka homemade diet kitchen sheet."* |
| **Dec 21** | Ask group: *"Lunch naki Dinner? Kon slot-e healthy box beshi dorkar?"* | Solo dieter meme: *"Ammu jokhon amar jonno alada tel-chara ranna korte reject kore."* | **Reel Day 2** (1 hr treadmill = 2 singara) + macro breakdown graphic. | Debate thread: *"Dim-er kusum khele cholesterol bare naki myth?"* | DM `'LIST'` commenters with early-access preview + group invite. |
| **Dec 22** | Spotlight Kitchen #1 (Mirpur) & Kitchen #2 (Dhanmondi) meal photos + calorie estimates. | Foodpanda bill shock meme (`৳520` burger vs `৳155` home box). | **Reel Day 3** (Hostel/mess ৳150 clean box) + budget carousel. | Test raw Day 3 hostel hook + funny comment replies. | Varsity Group #2: *"Hostel midnight clean snack cheat sheet (under ৳35)"*. |
| **Dec 23** | Explain the **৳10 Photo Review Wallet** anti-fraud rule (real meal photo = ৳10, withdraw at ৳100). | *"Protein kothay?"* plate meme (90% bhat, 10% mach). | **Reel Day 4** (12g protein plate audit) + reply to weight comments. | Poll: *"Daily protein target janen? Comment your weight."* | Corporate Group #2: *"How to save ৳3,500/mo swapping restaurant lunch for tiffin."* |
| **Dec 24** | Announce **Group Early Access** opens Dec 28 + First Demo Discount preview. | *"Cha chere black coffee khawar 2 din por"* meme. | **Reel Day 5** (Bhat vs No-Bhat debate) + shareable infographic. | Post winning Reel remix + poll *"Team Bhat vs Team Ruti"*. | Gym Group #3: Value post on Deshi protein per ৳100 (`egg vs chicken vs dal`). |
| **Dec 25** | Share 5 real food photos from Dhanmondi/Gulshan kitchens (ask members to rate plating). | Holiday feast guilt meme + *"Jan 1 countdown: 7 days left"*. | **Reel Day 6** (Office 2 PM burger trap) + Gulshan/Banani teaser. | Raw hot take: *"Gym beginners don't need ৳8,000 whey on Day 1."* | Varsity Group #3: *"Comment 'DIET' for a ৳200/day Deshi student meal blueprint."* |
| **Dec 26** | Post 1-page Kitchen Hygiene & Direct Payment transparency rules so buyers trust the model. | *"Gym membership kinbo Jan 1-e"* annual meme wave. | **Reel Day 7** (Solo dieter at home) + **Reel Day 8** (৳450 vs ৳165). | Test raw Day 8 receipt comparison clip. | DM `'DIET'` commenters with soft-launch `/diet` preview link. |
| **Dec 27** | Tease **"Apnar Ojon Koto?"** interactive slider preview GIF. | *"2026 shesh, ekhono ki Monday-r jonno wait korchen?"* | **Reel Day 9** (৳10 review reward demo) + `/wallet` preview. | Funny bracket poll: *"Dhaka's #1 Diet Villain: Singara vs Milk Cha vs Tehari."* | Fitness Group #1: Share real blind-taste notes from 12 Dhaka home kitchens. |
| **Dec 28** | **SOFT LAUNCH LIVE:** Drop `healthykhaibd.com` for group members! Goal: first 20 demo orders. | Launch **"Share Your Ojon Score"** `9:16` Story Card challenge! | **Reel Day 10** (Jan 1 FOMO) + live site announcement post. | React to funniest community Ojon Scores (`Cha-Powered Hustler`). | Share honest update: *"We taste-tested 12 Dhaka kitchens. Free directory now open."* |
| **Dec 29** | Feature first 5 verified buyer photo reviews + tag reviewers (celebrating `+৳10` earned). | Repost funniest user Ojon Story Cards (with permission). | **Reel Day 14** (৳200/day protein) + Buyer Photo Proof Carousel. | Post viral meme edit of soft-launch reactions. | Reply helpfully in *"where to get diet food in Dhaka"* threads with link. |
| **Dec 30** | **24-Hour Countdown:** Remind members to claim First Demo Codes before Jan 1 rush. | *"Dec 31 last biryani tonight"* meme + subtle pinned site link. | **Reel Day 15** (Mirpur spotlight) + **Reel Day 16** (Dhanmondi). | Live poll: *"Jan 1 morning breakfast ki thakbe?"* | Final value recap post in 3 approved groups: *"5 steps to stick to clean eating in Jan."* |
| **Dec 31 – Jan 1** | **JAN 1 LAUNCH BLAST:** Pin live directory + Demo Deal mega-thread by Dhaka area. | Viral Jan 1 resolution meme wave (*"Ajk Jan 1, excuse bondho"*). | **8 PM Dec 31:** Coordinate 15-kitchen cross-post (~30k reach) + **Turn ON Co-Op Meta Ads!** | Remix top-performing Reel hooks + live Jan 1 comment engagement. | Jan 1 Clean-Eating 7-Day Challenge thread across 5–8 approved Dhaka communities. |

---

## 5. WhatsApp Compliance & n8n Zero-Cost Automation Blueprints

### 5.1 WhatsApp Opt-In & Anti-Ban Rules (Strict)

WhatsApp is a high-trust personal channel (`85%–95%` open rate); spam triggers instant user blocks and number bans:

1. **Explicit Opt-In at Reveal:** `RevealWhatsAppSheet` states clearly: *"By verifying your WhatsApp, you agree to receive your Demo Code and one 36-hour order follow-up message from HealthyKhai. Reply STOP anytime."*
2. **Mandatory Opt-Out Footer:** Include `Reply STOP to opt out.` on every automated 36h knock and broadcast. Honor `STOP` immediately via n8n/Supabase flag before sending any future message.
3. **Frequency Cap:** Maximum **1** automated knock per `lead_reveals` row (`followup_sent_at IS NULL`), and maximum **2–4** high-value broadcasts per month.

### 5.2 Workflow 1: 36-Hour Post-Reveal WhatsApp Review Knock (`automation/n8n-36h-review-knock.json`)

| Step | n8n Node | Exact Configuration & Contract |
| :--- | :--- | :--- |
| **1** | `Webhook` (`POST /hk-lead-reveal`) | Receives `{ revealId, userId, userName, whatsappNumber, kitchenId, kitchenName, kitchenSlug, demoCode }` from `POST /api/kitchens/[id]/reveal`. Validates header `X-HK-Webhook-Secret === $env.WEBHOOK_SHARED_SECRET`. |
| **2** | `Wait` | Pause **36 hours** (set to `1 minute` during staging QA per `09-DEPLOYMENT-RUNBOOK.md`, then restore to `36 hours`). |
| **3** | `HTTP Request` (Supabase REST) | `GET /rest/v1/reviews?user_id=eq.{{$json.userId}}&kitchen_id=eq.{{$json.kitchenId}}&created_at=gte.{{$now.minus({hours:72}).toISO()}}&select=id` with `apikey` + `Authorization: Bearer <SERVICE_ROLE_KEY>`. |
| **4** | `IF` (`Array Empty?`) | Proceed ONLY if user has NOT already reviewed this kitchen AND `users.whatsapp_opt_out !== true`. |
| **5** | `WhatsApp Cloud API` (or Founder Queue) | Send concise message (`< 240` chars):<br>*"Assalamu Alaikum {{$json.userName}}! Apni {{$json.kitchenName}}-er demo meal-er number niyechilen (`{{$json.demoCode}}`). Order korlen? Kemon laglo? 30-second real meal photo review dilei paben **৳10 HealthyWallet credit**: https://healthykhaibd.com/review/{{$json.kitchenSlug}}?code={{$json.demoCode}} (Reply STOP to opt out)"* |
| **6** | `HTTP Request` (Next.js Callback) | `POST https://healthykhaibd.com/api/webhooks/n8n/followup` with header `X-HK-Webhook-Secret` and JSON `{ "revealId": "{{$json.revealId}}" }` so Supabase stamps `lead_reveals.followup_sent_at = NOW()`. |

### 5.3 Workflow 2: Sunday Weekly Kitchen Lead & ROI Summary (`automation/n8n-weekly-kitchen-report.json`)

| Step | n8n Node | Exact Configuration & Contract |
| :--- | :--- | :--- |
| **1** | `Schedule Trigger` | Every **Sunday at 11:00 AM (`Asia/Dhaka`)**. |
| **2** | `Postgres / Supabase` | Query `lead_reveals` (`target_type = 'kitchen'`, `revealed_at >= NOW() - INTERVAL '7 days'`) grouped by `target_id`, joined with `kitchens.name`, `kitchen_contacts.whatsapp_number`, and active `ad_pool_cycles` share/CPL. |
| **3** | `Code` (JS Formatter) | Format each kitchen's personalized Banglish Sunday ROI summary (Section 2.5 template). Skip kitchens with `0` leads or send an encouraging *"Demo price tweak suggestion"* note instead. |
| **4** | `WhatsApp API / Telegram` | In Phase 1, send ready-to-forward cards to your **Founder Telegram Bot** (1-tap manual check before sending) OR dispatch automatically via WhatsApp Cloud API once template-approved. |

### 5.4 Workflow 3: Daily Bangla Reels & Multi-Channel Content Assistant (`automation/n8n-daily-reels-assistant.json`)

| Step | n8n Node | Exact Configuration & Contract |
| :--- | :--- | :--- |
| **1** | `Schedule Trigger` | Daily at **10:00 AM (`Asia/Dhaka`)**. |
| **2** | `Google Sheets` | Fetch today's row (`Day 1..30`) from the master 30-Day Reels Script Bank (Section 3). |
| **3** | `Google Gemini Flash` (Free Tier) | Prompt Gemini Flash with strict **No AI Tells** rules to generate 3 short caption variants: (a) Official Page clean Banglish caption, (b) Unofficial Page debate question, (c) Meme Group roast line. |
| **4** | `Telegram Bot` | Deliver today's 3-second hook, visual cue, script, and 3 captions to the founder's phone every morning at 10 AM so filming & posting takes under 15 minutes/day. |
