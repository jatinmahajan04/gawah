---
marp: true
size: 16:9
paginate: true
style: |
  section {
    background: #0F1B33;
    color: #F5F7FA;
    font-family: "Noto Sans", "Noto Sans Devanagari", "Kohinoor Devanagari", "Devanagari Sangam MN", "Devanagari MT", "Mangal", "Nirmala UI", "Helvetica Neue", Arial, sans-serif;
    font-size: 30px;
    line-height: 1.4;
    padding: 56px 72px 64px 72px;
    justify-content: flex-start;
  }
  h1 { color: #E8772E; font-size: 52px; margin: 0 0 22px 0; line-height: 1.2; }
  h2 { color: #F5F7FA; font-size: 36px; margin: 0 0 14px 0; }
  strong { color: #E8772E; }
  ul { margin: 0; padding-left: 1.1em; }
  li { margin: 0 0 10px 0; }
  .hi { font-family: "Kohinoor Devanagari", "Noto Sans Devanagari", "Devanagari Sangam MN", "Devanagari MT", "Mangal", "Nirmala UI", sans-serif; }
  .src { position: absolute; left: 72px; right: 160px; bottom: 22px; font-size: 18px; color: #A9B4C8; line-height: 1.3; }
  section::after { color: #A9B4C8; font-size: 20px; }
  section:not(.title) { justify-content: flex-start !important; }
  .card h2 { margin-top: 0; }
  .card > :first-child { margin-top: 0; }
  .cols3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 26px; }
  .mt { margin-top: 18px; }
  .mb { margin-bottom: 18px; }
  .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; }
  .card { background: #1A2A4A; border-radius: 16px; padding: 22px 28px; }
  .card.accent { border: 3px solid #E8772E; }
  .big { font-size: 40px; font-weight: 700; color: #E8772E; }
  .tag { display: inline-block; background: #E8772E; color: #0F1B33; font-weight: 700; border-radius: 8px; padding: 2px 14px; font-size: 24px; }
  section.title { justify-content: center; }
  section.title h1 { font-size: 96px; margin-bottom: 8px; }
  section.title .sub { font-size: 40px; font-weight: 700; margin-bottom: 18px; }
  .steps { display: grid; grid-template-columns: 56px 1fr; gap: 14px 18px; align-items: center; font-size: 30px; }
  .num { width: 48px; height: 48px; border-radius: 50%; background: #E8772E; color: #0F1B33; font-weight: 800; display: flex; align-items: center; justify-content: center; font-size: 26px; }
  .who { color: #A9B4C8; font-size: 26px; }
  .flow { display: flex; align-items: center; gap: 12px; margin: 6px 0 22px 0; }
  .box { flex: 1; background: #1A2A4A; border: 2px solid #E8772E; border-radius: 14px; padding: 14px 10px; text-align: center; font-weight: 700; font-size: 28px; }
  .arrow { color: #E8772E; font-size: 36px; font-weight: 800; }
  .small { font-size: 28px; }
  .top { align-items: start; }
  .small li { margin-bottom: 6px; }
---

<!-- _class: title -->
<!-- _paginate: false -->

# Gawah

<div class="sub">A witness for every borrower.</div>

File a complaint against a recovery agent <strong>just by talking</strong>.

<span class="hi">गवाह: बोलिए, बस।</span>

<br>

**Team VandeMataram** &nbsp;·&nbsp; Hackathon "India Runs on Voice" &nbsp;·&nbsp; Civic services

---

# The problem

- Recovery calls **at night**, threats, calls to her **family**.
- RBI already bars this: no calls before 8 am or after 7 pm, no threats, no intruding on family and friends.
- From 1 Jan 2027 the **lender records** the call. The borrower has **nothing**.
- Complaining means a **form she can't read**.

<div class="cols mt">
<div class="card"><div class="big">1.89%</div>of microfinance loans 30+ days overdue, June 2026</div>
<div class="card"><div class="big">2025</div>Karnataka law against coercive recovery, after suicides linked to harassment</div>
</div>

<div class="src">Sources: RBI circular, 12 Aug 2022; RBI directions, 6 Aug 2026 (effective 1 Jan 2027); SIDBI and Equifax, Microfinance Pulse; Karnataka Microfinance (Prevention of Coercive Actions) Act, 2025.</div>

---

# Who we build for

<div class="cols">
<div>

- **Microfinance borrowers**, mostly **women in villages**
- Many can't read comfortably
- **Basic phones**
- **Hindi** with regional accents and English words mixed in: <span class="hi">"एजेंट ने call किया"</span>

</div>
<div>
<div class="card accent"><div class="big">6.3 crore</div>unique microfinance borrowers, as of 30 June 2026</div>
<br>
<div class="card"><div class="big">About 63 lakh</div>of them in Karnataka, which passed a 2025 law against coercive recovery</div>
</div>
</div>

<div class="src">Sources: MFIN Micrometer Q1 FY2026-27; Karnataka Microfinance (Prevention of Coercive Actions) Act, 2025.</div>

---

# Today vs with Gawah

<div class="cols">
<div class="card">
<h2>Today</h2>

- Agent calls late at night (after 7 pm), threatens her
- Lender keeps the recording
- Complaint = a written form
- She stays silent

</div>
<div class="card accent">
<h2>With Gawah</h2>

- She just says what happened
- Her calls are recorded on her side too
- Gawah checks the RBI rules and writes the complaint
- She hears it read back and says <span class="hi">"हाँ"</span>

</div>
</div>

<div class="src">Source: RBI circular, 12 Aug 2022 (no recovery calls before 8 am or after 7 pm).</div>

---

# The voice flow

<div class="steps hi">
<div class="num">1</div><div><span class="who">Gawah:</span> "नमस्ते, मैं गवाह हूँ। बताइए, क्या हुआ?"</div>
<div class="num">2</div><div><span class="who">She speaks:</span> what the agent said, when, who was called</div>
<div class="num">3</div><div><span class="who">Gawah:</span> "किस कंपनी से लोन लिया है?"</div>
<div class="num">4</div><div><span class="who">Read back:</span> "आपकी शिकायत: ... भेज दूँ?"</div>
<div class="num">5</div><div><span class="who">She:</span> "हाँ" → "शिकायत भेज दी गई। 30 दिन में जवाब न आए तो RBI हेल्पलाइन 14448 पर बात करें।"</div>
</div>

<div class="src">RBI Integrated Ombudsman Scheme: 30 days for the lender to reply before she can go to RBI; 14448 is the RBI contact centre helpline.</div>

---

# Why voice is the product

<div class="cols3">
<div class="card accent"><h2>The harm is spoken</h2>Threats come over a phone call, not in writing.</div>
<div class="card accent"><h2>The evidence is speech</h2>The recorded call is the proof.</div>
<div class="card accent"><h2>Her speech fills the form</h2>Lender, date, time, what was said, who was called.</div>
</div>

<br>

Without voice there is no complaint: **she cannot type it, and she should not have to.**

---

# How it works

<div class="flow">
<div class="box">Speech</div><div class="arrow">→</div>
<div class="box">Parsing</div><div class="arrow">→</div>
<div class="box">Rule check</div><div class="arrow">→</div>
<div class="box">Complaint</div>
</div>

<div class="cols3 small">
<div>

**Noise**
- Confidence below 0.5: ask again
- After two failures: big <span class="hi">हाँ / नहीं</span> buttons

</div>
<div>

**Accents, mixed language**
- All 3 recognition alternatives checked
- Hinglish and romanised words understood

</div>
<div>

**Mishearing**
- Lender name repeated back
- Full read-back before filing
- Never files without a clear yes
- <span class="hi">"सुबह या रात?"</span> if time is unclear

</div>
</div>

<div class="src">Rules checked: RBI circular, 12 Aug 2022 (call hours 8 am to 7 pm, no threats, no intruding on family and friends).</div>

---

# What it depends on

<div class="cols3 small top">
<div class="card">
<h2>Prototype</h2>

- Browser speech API
- Runs in Chrome
- Data stays on the phone

</div>
<div class="card accent">
<h2>For launch</h2>

- Indian-language speech models
- Telephony for call forwarding
- Lender and RBI complaint routes
- SHG or helpline partner

</div>
<div class="card">
<h2>If costly or down</h2>

- Rules run on the phone, no AI needed
- Swap to self-hosted speech models
- Tap हाँ / नहीं if speech fails
- Report after the call

</div>
</div>

<div class="src">RBI directions of 6 Aug 2026, effective 1 Jan 2027, make lenders record recovery calls.</div>

---

# Launch plan

Three-month pilot · **500 borrowers** · **one district** · first users through a local partner's SHG meetings

<div class="card accent mt mb">
<span class="tag">MAIN TARGET</span><br>
Calls after 7 pm and threat calls to pilot borrowers <strong>fall by half</strong> between month 1 and month 3.
</div>

<div class="cols3">
<div class="card"><div class="big">60%</div>of reported recovery calls captured</div>
<div class="card"><div class="big">9 in 10</div>promises read back correctly within two tries</div>
<div class="card"><div class="big">80%</div>of complaints answered by lenders within 30 days</div>
</div>

<div class="src">All figures on this slide are our pilot targets, not results.</div>

---

# Risks and next steps

<div class="cols">
<div class="card">
<h2>Risks</h2>

- A stressed borrower may not add Gawah to a live call. **Call forwarding is set up once**, and she can always **report afterwards by voice**.
- Rules cover **RBI-regulated lenders only**.

</div>
<div class="card accent">
<h2>Next steps</h2>

- Test with borrowers in the field
- Move to Indian-language speech models
- Sign a field partner and a telephony provider
- Connect lender grievance channels
- Grow district by district through SHG federations and helplines

</div>
</div>

<div class="src">Team VandeMataram · Gawah</div>
