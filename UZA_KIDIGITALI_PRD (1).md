# UZA KIDIGITALI
## Product Requirements Document (PRD)

| | |
|---|---|
| **Bidhaa** | UZA KIDIGITALI — Business Management SaaS |
| **Tagline** | "Simamia biashara yako kidijitali" |
| **Toleo la Hati** | v1.0 |
| **Tarehe** | 14 Septemba 2026 |
| **Hadhi** | Draft — kwa mapitio ya timu ya bidhaa |
| **Muktadha** | Inaambatana na: frontend prototype (`BiasharaPro.jsx`) na `Receipt_Module_Backend_Spec.md` |

---

## 1. Muhtasari Mkuu (Executive Summary)

UZA KIDIGITALI ni jukwaa la kusimamia biashara (Business Management SaaS) lililojengwa kwa ajili ya wafanyabiashara wadogo na wa kati (SMEs) Tanzania na Afrika Mashariki — hasa wale wanaouza **bidhaa mbalimbali, vinywaji, na huduma za M-Pesa**, mara nyingi wakiwa na **matawi/maduka zaidi ya moja**.

Tofauti na POS/inventory apps za kawaida zilizojengwa kwa lugha za kigeni, UZA KIDIGITALI:

- Ni ya **Kiswahili** kikamilifu, chenye lugha rahisi ya kibiashara ya Kitanzania.
- Inaruhusu mmiliki mmoja kusimamia **biashara nyingi, kila moja ikiwa na matawi mengi**, kutoka akaunti moja.
- Inaunganisha kwa asili mambo manne ya msingi ya biashara ya Kitanzania: **Mauzo (POS/Risiti), Bidhaa/Stock, M-Pesa, na Fedha (Cash/Ripoti)** — badala ya kuwa zana tofauti tofauti.
- Imejengwa kama **multi-tenant SaaS** tangu siku ya kwanza, tayari kuuzwa kwa maelfu ya wateja.

---

## 2. Tatizo (Problem Statement)

Wafanyabiashara wengi Tanzania bado wanasimamia biashara zao kwa:

- Daftari za mkono (madaftari ya mauzo, madeni, na stock) — hakuna historia inayoweza kutafutwa au kuchambuliwa.
- Kutokujua kwa uhakika **stock halisi** ilivyo kwenye kila tawi wakati wowote, hivyo kupoteza mauzo (stock imeisha) au kufunga fedha nyingi kwenye stock isiyohitajika.
- Kutokuwa na njia rahisi ya **kuhamisha bidhaa kati ya matawi** kwa uwazi (nani alituma, nani alipokea, kiasi gani hasa kilipokelewa).
- Kutochanganya vizuri mzunguko wa **M-Pesa** (float, vocha, commission) na fedha za biashara kuu — mara nyingi zikichanganywa kwenye "sanduku moja" bila mpangilio.
- Kukosa **risiti za kidijitali zenye uthibitisho** — jambo linalofanya iwe rahisi kwa wafanyakazi kubadilisha au kughushi mauzo bila kugundulika.
- Programu nyingi za POS zilizopo ni za lugha ya Kiingereza na hazikutengenezwa kwa mtiririko wa kibiashara wa Kitanzania (mfano: madeni ya mteja "anayodaiwa", mchanganyiko wa Cash/M-Pesa/Deni kwenye mauzo yale yale).

---

## 3. Malengo ya Bidhaa (Goals)

| # | Lengo | Kipimo cha Mafanikio (Success Metric) |
|---|---|---|
| G1 | Mmiliki aone hali ya biashara yake (mauzo, faida, stock, M-Pesa) kwa sekunde <5 anapofungua app | Muda wa "time-to-insight" kwenye dashibodi |
| G2 | Kupunguza upotevu wa stock unaotokana na uhamisho usio na uwazi kati ya matawi | % ya stock transfers zenye "variance" isiyoelezwa |
| G3 | Kuongeza uaminifu wa risiti (kila risiti iwe na uthibitisho) | % ya risiti zinazoweza kuthibitishwa kwa QR |
| G4 | Kuruhusu mmiliki mmoja kusimamia biashara/matawi mengi bila mkanganyiko wa data | Muda wa ku-switch kati ya biashara mbili (<2 sekunde) |
| G5 | Kuwa jukwaa linaloweza kuuzwa kama SaaS (multi-tenant, subscription-ready) | Idadi ya biashara zinazoweza kusajiliwa bila mabadiliko ya database schema |

---

## 4. Watumiaji Walengwa (Target Users / Personas)

### Persona 1 — "Mwalimu", Mmiliki wa Duka (Owner)
Anamiliki maduka 2-3 ya bidhaa mchanganyiko Mwanza. Hana muda wa kukaa dukani muda wote; anataka kuona kwa simu yake mauzo ya leo ya kila duka, na kujua lini stock inakaribia kuisha. Yeye ndiye **Admin** wa mfumo — anasajili watumiaji wapya na kuidhinisha uhamisho wa bidhaa.

### Persona 2 — "Juma", Meneja wa Tawi (Manager)
Anasimamia duka moja. Anahitaji kuidhinisha stock transfers zinazoingia/kutoka, kuona ripoti za tawi lake pekee, na kusimamia wafanyakazi wa ndani ya tawi.

### Persona 3 — "Neema", Mhasibu Duka (Cashier)
Anafanya mauzo siku nzima kwenye POS. Anahitaji mfumo wa haraka wa kuongeza bidhaa kwenye kikapu, kuchagua njia ya malipo (Cash/M-Pesa/Deni), na kutoa risiti (print/WhatsApp) kwa sekunde chache.

### Persona 4 — "Fatuma", Wakala wa M-Pesa (M-Pesa Agent)
Anafanya kazi ya kuingiza/kutoa pesa siku nzima. Anahitaji kufanya "hesabu ya siku" (till reconciliation) kwa haraka mwishoni mwa zamu, na kuona commission yake ya siku hiyo.

### Persona 5 — Mteja wa Mwisho (End Customer)
Ananunua bidhaa dukani, anapokea risiti (karatasi au dijitali), na anaweza kuscan QR kuthibitisha kuwa risiti ni halali — bila kuwa na akaunti yoyote kwenye mfumo.

---

## 5. Wigo wa Bidhaa (Scope)

### 5.1 Ndani ya Wigo (In Scope) — V1

- Usajili wa biashara nyingi na matawi mengi kwa akaunti moja
- Dashibodi ya biashara/tawi yenye KPI za muhimu
- Usimamizi wa bidhaa (Products) na hesabu ya stock (Inventory)
- Uhamisho wa bidhaa kati ya matawi wenye workflow kamili (PENDING → APPROVED → IN TRANSIT → RECEIVED)
- POS / Mauzo yenye risiti kamili (Receipt Module — namba za kipekee, QR, uthibitisho, VOID/audit)
- Moduli ya M-Pesa (miamala ya kuingiza/kutoa + hesabu ya siku ya till: cash + float + vocha + nyingine → commission)
- Wateja (CRM ndogo — madeni, historia ya ununuzi)
- Wauzaji (Suppliers — madeni tunayodaiwa)
- Matumizi (Expenses)
- Wafanyakazi (usajili wa watumiaji na ruhusa kulingana na wadhifa)
- Ripoti (Mauzo, Stock Balance, Cash Balance, Matumizi, Wateja, Wauzaji, Matawi, Bidhaa, Wafanyakazi, Uhamisho) zenye uwezo wa kuchapisha
- Arifa (low stock, transfers, mauzo makubwa)
- Mipangilio ya biashara

### 5.2 Nje ya Wigo (Out of Scope) — V1

- Muunganiko halisi wa API na Vodacom M-Pesa / Airtel Money / Tigo Pesa (V1 ni UI + data model tayari kwa muunganiko — siyo muunganiko wa moja kwa moja)
- Malipo ya subscription ndani ya app (billing engine) — muundo upo tayari lakini haujatekelezwa
- Uchambuzi wa hali ya juu (AI-based forecasting, demand prediction)
- Matumizi ya offline-first / kufanya kazi bila mtandao kabisa
- Programu tofauti za iOS/Android za asili (V1 ni web-app inayofanya kazi vizuri kwenye simu — responsive, siyo native app)

### 5.3 Itakayofuata (Future / V2+)

- Muunganiko halisi wa M-Pesa APIs (Daraja) na huduma nyingine za pesa za simu
- Billing/subscription automation (FREE/BASIC/PRO/BUSINESS)
- Progressive Web App (PWA) yenye uwezo wa offline kwa mauzo
- Barcode scanner ya kweli (kamera ya simu)
- Uchambuzi wa AI (mfano: "Bidhaa gani zitaisha wiki ijayo kwa mwenendo wa sasa")

---

## 6. Vipengele vya Bidhaa (Feature Requirements)

Kila kipengele hapa chini kina: maelezo, "vigezo vya ukamilifu" (acceptance criteria), na hadhi ya sasa (✅ imejengwa kwenye prototype / 🔜 backend inahitajika kwa production).

### 6.1 Usajili na Onboarding

**Maelezo:** Mtumiaji anajisajili, anaunda biashara yake ya kwanza, anaweka tawi la kwanza, kisha anaingia moja kwa moja kwenye dashibodi.

**Acceptance Criteria:**
- AC1: Mtumiaji hawezi kuendelea bila kujaza jina la biashara na jina la tawi la kwanza.
- AC2: Baada ya usajili, biashara mpya inapata `business_id` ya kipekee na haina uhusiano wowote wa data na biashara nyingine.
- AC3: Aina za biashara zinajumuisha angalau: Bidhaa Mbalimbali, Vinywaji, M-Pesa, Vitu Vingine, na chaguo zingine za kawaida za SME.

**Hadhi:** 🔜 Onboarding flow (splash → register → business setup) bado haijajengwa kwenye prototype ya sasa; "Ongeza Biashara" mpya ipo na inafanya kazi ndani ya app.

### 6.2 Usimamizi wa Biashara Nyingi (Multi-Business)

**Maelezo:** "Biashara Zangu" — mmiliki anaweza kubadilisha kati ya biashara zake tofauti, kila moja ikiwa na data yake tofauti kabisa (bidhaa, stock, mauzo, wafanyakazi, wateja, M-Pesa).

**Acceptance Criteria:**
- AC1: Ku-switch kati ya biashara mbili hakuchukui zaidi ya hatua 2 za kubonyeza.
- AC2: Data ya Business A haionekani popote wakati mtumiaji yupo kwenye Business B (multi-tenant isolation).
- AC3: "+ Ongeza Biashara" inaunda biashara mpya yenye tawi la kwanza papo hapo.

**Hadhi:** ✅ Imejengwa kikamilifu kwenye prototype.

### 6.3 Usimamizi wa Matawi (Branch Management)

**Acceptance Criteria:**
- AC1: Kila biashara inaweza kuwa na matawi 1 hadi N bila kikomo cha kiufundi.
- AC2: Kila tawi lina: jina, mahali, meneja, stock value, mauzo ya leo (yaliyokokotolewa kutoka data halisi).
- AC3: Ku-switch tawi kunabadilisha stock, mauzo, na dashibodi kuonyesha tawi hilo pekee.

**Hadhi:** ✅ Imejengwa.

### 6.4 Dashibodi (Dashboard)

**Acceptance Criteria:**
- AC1: Inaonyesha angalau: Mauzo ya Leo, Faida ya Leo, Stock Value, M-Pesa Balance, Matumizi, Cash Balance.
- AC2: Inaonyesha ulinganisho (Leo vs Jana au mwenendo wa siku 7).
- AC3: Inaonyesha orodha ya "Bidhaa Zinazokaribia Kuisha" na "Madeni ya Wateja" bila kuhitaji kwenda ukurasa mwingine.
- AC4: Inaonyesha uhamisho unaosubiri idhini/kupokelewa.

**Hadhi:** ✅ Imejengwa.

### 6.5 Bidhaa na Stock (Products & Inventory)

**Acceptance Criteria:**
- AC1: Kuongeza bidhaa kunahitaji: jina, bei ya ununuzi, bei ya kuuza, kipimo; SKU/kiwango cha chini ni hiari lakini vinapendekezwa.
- AC2: Kila bidhaa inaonyesha hali ya stock kwa alama: 🟢 Ipo vizuri / 🟡 Karibu kuisha / 🔴 Imeisha, ikilinganisha stock ya sasa na "kiwango cha chini" kilichowekwa.
- AC3: Stock Balance report inaonyesha thamani ya stock (idadi × bei ya ununuzi) kwa kila tawi na jumla ya biashara nzima.

**Hadhi:** ✅ Imejengwa (frontend). 🔜 Inahitaji jedwali la `products`/`inventory` backend (ona Receipt Backend Spec §1.2).

### 6.6 Uhamisho wa Bidhaa Kati ya Matawi (Stock Transfer)

**Maelezo:** Kipengele muhimu zaidi cha uwazi wa stock — mtiririko kamili wenye hatua nne.

**Acceptance Criteria:**
- AC1: Uhamisho unaanza kama `PENDING`, unahitaji sababu (reason) ya lazima.
- AC2: Stock inapungua kwenye tawi la chanzo **tu pale uhamisho unapoingia `IN TRANSIT`** (siyo mara tu unapoundwa) — huzuia "double-counting" ya stock wakati wa kusubiri idhini.
- AC3: Tawi linalopokea linaweza kuingiza **idadi tofauti** na iliyotumwa (mfano zilitumwa 20, zilipokelewa 18) — mfumo unahitaji sababu ya tofauti hiyo kabla ya kukamilisha.
- AC4: Historia ya uhamisho yote (statuses zote) inabaki kuonekana, haifutiki.

**Hadhi:** ✅ Imejengwa kikamilifu, ikiwemo variance handling.

### 6.7 POS / Risiti (Receipt Module)

Hii ni moduli kubwa zaidi ya mfumo — imeainishwa kwa kina kwenye `Receipt_Module_Backend_Spec.md`. Muhtasari wa vigezo vya ukamilifu:

- AC1: Kila mauzo yanazalisha `receipt_number` ya kipekee isiyorudiwa, na `verify_token` ya usalama.
- AC2: Risiti inaonyesha: jina la biashara, tawi, anwani, simu, mhudumu, mteja (kama alichaguliwa), tarehe/muda, bidhaa, bei, punguzo, jumla, njia ya malipo, na (kwa M-Pesa) namba ya rejea na hali ya malipo.
- AC3: Kila risiti ina QR inayoelekeza kwenye ukurasa wa uthibitisho wa umma — bila taarifa za mteja kuwekwa ndani ya QR yenyewe.
- AC4: Baada ya mauzo: stock inapungua, CRM ya mteja inasasishwa (deni/historia), na (kama M-Pesa) muamala unarekodiwa kwenye moduli ya M-Pesa — yote kwa mauzo yale yale.
- AC5: Risiti haiwezi kufutwa kabisa — inaweza tu kuwekwa `VOIDED` yenye sababu, mtu aliyefanya, na muda.
- AC6: Vitendo vinavyopatikana baada ya mauzo: Chapisha (58mm/80mm/A4), Pakua PDF, Tuma WhatsApp, Tuma Email, Chapisha Tena, Nakili Kiungo cha Uthibitisho.

**Hadhi:** ✅ Imejengwa kikamilifu kwenye frontend (ikiwemo QR ya kweli inayoweza ku-scan). 🔜 Backend halisi (endpoints, PDF ya server-side, WhatsApp/Email delivery) imeainishwa kwenye Backend Spec, bado haijatekelezwa kwa server halisi.

### 6.8 M-Pesa Module

**Acceptance Criteria:**
- AC1: Miamala ya Kuingiza/Kutoa Pesa inarekodiwa na namba ya simu, kiasi, rejea, tawi, mfanyakazi.
- AC2: "Hesabu ya M-Pesa ya Kila Siku" inakokotoa Jumla ya Till = Cash + Float + Vocha + Nyingine, na inahifadhi commission ya siku hiyo kama rekodi tofauti (inayojenga historia ya commission ya mwezi).
- AC3: Mfumo hautoi taarifa za uongo kuwa umeunganishwa na Vodacom/Airtel/Tigo halisi — ni UI + data model tayari kwa muunganiko wa baadaye.

**Hadhi:** ✅ Imejengwa.

### 6.9 Wateja (CRM), Wauzaji, Matumizi

**Acceptance Criteria:**
- AC1 (Wateja): Kila mteja anaonyesha jina, simu, deni la sasa (`anayodaiwa`), na ununuzi wa mwisho — vinavyosasika moja kwa moja mauzo ya `Deni` yanapotokea.
- AC2 (Wauzaji): Kila muuzaji anaonyesha "tunadaiwa" kiasi gani.
- AC3 (Matumizi): Kila gharama ina kategoria, tawi, njia ya malipo, na tarehe; jumla ya matumizi ya Cash inatumika kwenye Cash Balance report.

**Hadhi:** ✅ Imejengwa.

### 6.10 Wafanyakazi na Ruhusa (Users & Roles)

**Acceptance Criteria:**
- AC1: Mmiliki (Owner) ndiye Admin — pekee mwenye uwezo wa kusajili/kuondoa watumiaji na kubadilisha ruhusa.
- AC2: Wadhifa zinazopatikana: OWNER/ADMIN, MANAGER, CASHIER, STOREKEEPER, M-PESA AGENT — kila moja na ruhusa tofauti (mfano: Cashier hawezi kufuta bidhaa wala kuona ripoti nyeti za kifedha).
- AC3: Kila mtumiaji mpya lazima apewe tawi na PIN/akaunti ya kuingia.

**Hadhi:** ✅ Frontend imejengwa (usajili + orodha). 🔜 Uhusiano halisi na mfumo wa Auth (Supabase Auth) na RBAC ya kweli bado backend.

### 6.11 Ripoti (Reporting)

**Acceptance Criteria:**
- AC1: Kila ripoti (Mauzo, Stock Balance, Cash Balance, Matumizi, Madeni ya Wateja/Wauzaji, Utendaji wa Matawi/Bidhaa/Wafanyakazi, Uhamisho) inaonyesha data halisi ya biashara/tawi lililochaguliwa.
- AC2: Kila ripoti ina kitufe cha "Chapisha Ripoti".
- AC3: Risiti zilizo `VOIDED` haziingii kwenye jumla za mauzo/faida, lakini idadi yake inaonekana kwa uwazi.

**Hadhi:** ✅ Imejengwa (print kupitia browser; PDF halisi ya server-side ni kazi ya V1.1 ya backend).

### 6.12 Arifa na Audit Trail

**Acceptance Criteria:**
- AC1: Mfumo unatoa arifa za: stock ya chini, uhamisho unaosubiri/uliopokelewa.
- AC2: Kila kitendo muhimu (mauzo, VOID ya risiti, idhini ya uhamisho, mabadiliko ya bei) kinarekodiwa kwenye audit log yenye: nani, lini, kitendo gani, thamani ya zamani/mpya (pale inapohitajika).

**Hadhi:** ✅ Sehemu ya notifications na audit trail ya risiti imejengwa. 🔜 Audit log ya jumla (mfano mabadiliko ya bei ya bidhaa) bado haijajengwa kama ukurasa tofauti.

---

## 7. User Stories Muhimu (Sample)

```
Kama Mwalimu (Owner), nataka kuona mauzo ya matawi yangu yote kwa muhtasari mmoja,
ili nijue tawi gani linahitaji uangalizi zaidi bila kuwa dukani.

Kama Juma (Manager), nataka kuidhinisha uhamisho wa bidhaa kabla stock haijaondoka
tawi langu, ili nisipoteze udhibiti wa stock bila taarifa.

Kama Neema (Cashier), nataka kumaliza mauzo na kutuma risiti kwa WhatsApp ya mteja
kwa hatua mbili tu, ili foleni isiwe ndefu dukani.

Kama Fatuma (M-Pesa Agent), nataka kufanya hesabu ya till mwishoni mwa zamu kwa
haraka, ili nijue commission yangu bila kuandika kwenye karatasi.

Kama Mteja, nataka kuscan QR ya risiti yangu nione kama ni halali, ili niwe na
uhakika wa ununuzi wangu bila kuwa na akaunti yoyote.
```

---

## 8. Mahitaji Yasiyo ya Kiutendaji (Non-Functional Requirements)

| Eneo | Mahitaji |
|---|---|
| **Lugha** | Kiswahili cha kitaalamu, rahisi, cha kibiashara cha Kitanzania — kwa UI nzima |
| **Multi-tenancy** | Kila biashara imetengwa kabisa (data isolation) kwa `business_id`/`branch_id` kwenye kila jedwali linalohusika |
| **Usalama** | Auth + Role-Based Access Control + Row-Level Security; risiti hazifutiki kabisa (VOID pekee); token za uthibitisho hazibashiriki |
| **Utendaji (Performance)** | Dashibodi ionekane ndani ya sekunde 2-3 kwenye mtandao wa wastani wa Tanzania (3G/4G); POS checkout isichukue zaidi ya sekunde 1 kuhifadhi mauzo |
| **Responsive Design** | Inafanya kazi vizuri desktop, tablet, na simu — bottom navigation kwa mobile |
| **Upatikanaji (Availability)** | Lengo la V1: 99.5% uptime (SaaS ya kawaida ya SME, siyo mission-critical infrastructure) |
| **Scalability** | Database schema iwe tayari kubeba maelfu ya biashara bila mabadiliko makubwa (partitioning kwa `business_id` inapohitajika baadaye) |
| **Uwazi wa Fedha** | Kila mauzo/uhamisho lazima liwe na audit trail — hakuna "kufuta kimya kimya" |

---

## 9. Muundo wa Kiufundi (Technical Overview)

| Sehemu | Uamuzi |
|---|---|
| Frontend | React + Tailwind CSS, muundo wa "sidebar desktop / bottom-nav mobile" |
| State/Data (prototype) | In-memory React state (demo) — itabadilishwa na API calls halisi |
| Backend (pendekezo) | Node.js/Postgres (Supabase) — ona `Receipt_Module_Backend_Spec.md` kwa schema kamili |
| Database | PostgreSQL yenye Row-Level Security kwa multi-tenancy |
| Uhifadhi wa faili (PDF/QR) | Object storage (Supabase Storage / S3) |
| PDF generation | Server-side HTML→PDF (Puppeteer/Playwright) |
| QR generation | Library ya server-side (`qrcode`), ikiweka `verify_token` isiyobashirika ndani ya URL |
| WhatsApp/Email | Meta WhatsApp Business Cloud API, SendGrid/Amazon SES |
| Auth | Supabase Auth (email/phone) + jedwali la `employees` kwa role mapping |

Maelezo ya kina ya database (DDL) na API endpoints yapo kwenye hati tofauti: **`Receipt_Module_Backend_Spec.md`** — hati hiyo inashughulikia receipts pekee kwa kina; schema ya moduli nyingine (products, transfers, expenses, n.k.) inafuata muundo uleule wa `business_id`/`branch_id` scoping.

---

## 10. Muundo wa Kibiashara (Ruhusa/Roles Summary)

| Role | Mauzo | Bidhaa | Stock/Transfers | Wafanyakazi | Ripoti za Kifedha | VOID Risiti |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| OWNER/ADMIN | ✅ | ✅ (futa/badilisha) | ✅ (idhinisha) | ✅ (sajili/ondoa) | ✅ | ✅ |
| MANAGER | ✅ | ✅ (badilisha) | ✅ (idhinisha) | 🚫 | ✅ (tawi lake) | ✅ |
| CASHIER | ✅ | 🚫 (kuona tu) | 🚫 | 🚫 | 🚫 | 🚫 |
| STOREKEEPER | 🚫 | ✅ (stock tu) | ✅ | 🚫 | 🚫 | 🚫 |
| M-PESA AGENT | 🚫 | 🚫 | 🚫 | 🚫 | (M-Pesa tu) | 🚫 |

---

## 11. Mpango wa Kutoa Toleo (Release Plan)

| Awamu | Maudhui | Hadhi |
|---|---|---|
| **V0 — Prototype** | Frontend ya interactive (prototype hii ya sasa): dashibodi, multi-business, POS+Risiti+QR, M-Pesa, transfers, reports, employees | ✅ Imekamilika |
| **V1 — MVP ya Production** | Backend halisi (Postgres/Supabase), Auth, RLS, receipt API, QR/PDF za server-side, onboarding flow, subscription plan (bila billing) | 🔜 Inayofuata |
| **V1.1** | WhatsApp/Email delivery halisi, PDF caching, audit log ya jumla (siyo risiti tu) | Baadaye |
| **V2** | Muunganiko halisi wa M-Pesa Daraja API / Airtel / Tigo, billing automation, PWA offline mode | Baadaye |
| **V3** | Uchambuzi wa AI (demand forecasting), barcode scanner ya kamera, multi-currency kwa upanuzi wa kikanda (Kenya, Uganda, Rwanda) | Baadaye |

---

## 12. Mawazo na Hatari (Assumptions & Risks)

| # | Aina | Maelezo | Mkakati wa Kupunguza |
|---|---|---|---|
| R1 | Hatari | Wamiliki wa maduka wanaweza kutokuwa na uzoefu wa kidijitali — onboarding ngumu inaweza kuwakatisha tamaa | Onboarding fupi (hatua 5-7), lugha rahisi, misaada ya video/maandishi |
| R2 | Hatari | Muunganiko wa baadaye na M-Pesa Daraja API unaweza kuchukua muda mrefu kuidhinishwa na Vodacom | Kuanza mchakato wa API access mapema, kutumia sandbox kwa majaribio |
| R3 | Hatari | Mtandao dhaifu maeneo ya vijijini unaweza kuathiri POS ya wakati halisi | Kuweka PWA/offline-first kwenye roadmap ya V2 |
| A1 | Wazo | Wateja wengi wanapendelea kuona bei kwa TSh pekee (si multi-currency) kwa V1 | Currency ni field inayobadilika kwenye database lakini UI ya V1 ni TSh pekee |
| A2 | Wazo | Wamiliki wengi wana simu za Android za bei nafuu | Muundo wa UI umewekwa lightweight, hauhitaji vifaa vya hali ya juu |

---

## 13. Vipimo vya Mafanikio ya Bidhaa (Product KPIs — baada ya uzinduzi)

- Idadi ya biashara zilizosajiliwa kwa mwezi (activation)
- Wastani wa risiti zinazotengenezwa kwa siku kwa kila biashara (engagement)
- % ya risiti zinazoscan kwa QR na wateja (verification adoption)
- % ya stock transfers zenye variance (data quality / uaminifu)
- Muda wa wastani kutoka usajili hadi mauzo ya kwanza (time-to-value)
- Retention ya biashara baada ya siku 30/60/90

---

## 14. Kiambatisho A — Msamiati wa Kiswahili Uliotumika Kwenye Mfumo

| Neno la Kiswahili | Maana ya Kiingereza |
|---|---|
| Biashara | Business |
| Duka / Tawi | Branch / Store |
| Bidhaa | Product |
| Stock | Inventory |
| Hamisha Bidhaa | Stock Transfer |
| Mauzo (POS) | Point of Sale / Sales |
| Risiti | Receipt |
| Deni / Anayodaiwa | Customer credit / Outstanding debt |
| Wauzaji | Suppliers |
| Matumizi | Expenses |
| Wafanyakazi | Employees / Staff |
| Ripoti | Reports |
| Thibitisha Risiti | Verify Receipt |
| VOID | Kufuta risiti kwa hali (siyo kufuta kabisa) |

## 15. Kiambatisho B — Orodha ya Skrini (Screen Inventory)

Splash/Onboarding·, Login·, Dashibodi, Business Switcher, Add Business, Branches, Products, Add Product, Inventory, Stock Transfer (list/create/detail), POS, Receipt (create/detail/void), Verify Receipt (public), M-Pesa (dashboard/calc), Customers, Suppliers, Expenses, Employees (list/add), Reports (+ per-report modal), Notifications, Settings.

`·` = bado haijajengwa kwenye prototype ya sasa (imepangwa V1 ya production).

---

*Mwisho wa hati. Kwa maelezo ya kina ya database na API ya Receipt Module, angalia `Receipt_Module_Backend_Spec.md`. Kwa demo ya interactive prototype, angalia `BiasharaPro.jsx`.*
