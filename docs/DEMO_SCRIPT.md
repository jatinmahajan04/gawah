# Gawah demo script (under 3:00)

Team VandeMataram. Hackathon "India Runs on Voice", theme civic services.
The demo lender "सवेरा फाइनेंस" is made up. Every step below is done by voice; the only taps are शुरू करें (once, when the app opens), बोलिए, the tabs, and one call play button.

## Timeline

| Time | Screen | What happens |
|---|---|---|
| 0:00 to 0:20 | Title card / app home | English voice-over: the problem |
| 0:20 to 1:20 | Home (complaint) | Spoken complaint, read-back, filed letter |
| 1:20 to 1:45 | Home (new complaint) | Ambiguous time: "सुबह या रात?" |
| 1:45 to 2:30 | कॉल tab | Recorded call B (9:15 pm), promise read-back, rules flagged, complaint filed with transcript |
| 2:30 to 2:45 | पूछिए tab | "कितनी शिकायतें भेजी हैं?" answered by voice |
| 2:45 to 3:00 | Filed letter / title card | Close and pilot plan |

## Exact words

### 0:00 to 0:20 Problem (English voice-over)

> "India has about 6.3 crore microfinance borrowers. Many are women who can't read comfortably.
> When a recovery agent calls at ten at night, threatens to shame her, and calls her brother, that breaks RBI rules.
> The lender records that call. She has nothing, and complaining means a form she can't read.
> This is Gawah: a witness for every borrower."

### 0:20 to 1:20 The spoken complaint, live

1. Open the app and tap **शुरू करें**. The greeting plays:
   **Gawah:** "नमस्ते, मैं गवाह हूँ। बताइए, क्या हुआ?"
2. Tap **बोलिए** and say:
   **You:** "कल रात 10 बजे एजेंट ने फ़ोन करके कहा कि घर आकर सबके सामने बेइज़्ज़ती करेंगे, और मेरे भाई को भी फ़ोन किया।"
3. **Gawah:** "किस कंपनी से लोन लिया है?"
   **You:** "सवेरा फाइनेंस"
4. **Gawah:** "सवेरा फाइनेंस, सही?"
   **You:** "हाँ"
5. Read-back:
   **Gawah:** "आपकी शिकायत: 28 नवंबर रात 10 बजे, सवेरा फाइनेंस के एजेंट ने धमकी दी और आपके भाई को फ़ोन किया। यह RBI के तीन नियमों के ख़िलाफ़ है। भेज दूँ?"
   Note: "कल" means yesterday, so the date spoken is the day before you record (28 नवंबर only if you record on 29 November).
   **You:** "हाँ"
6. The filed letter appears with a reference like **GW-YYYYMMDD-001** (the recording date), and:
   **Gawah:** "शिकायत भेज दी गई। 30 दिन में जवाब न आए तो RBI हेल्पलाइन 14448 पर बात करें।"
   Hold on the letter for 2 seconds so the ref and the broken rules are readable.

### 1:20 to 1:45 Ambiguous time

1. Start a new complaint, tap **बोलिए** and say:
   **You:** "सवेरा फाइनेंस के एजेंट ने परसों 10 बजे फ़ोन करके धमकी दी"
2. **Gawah:** "सुबह या रात?"
   **You:** "रात"
3. Gawah continues with the next question or the read-back. Voice-over (optional, short): "It never guesses the time. It asks."
   You can stop this complaint here (no need to file it) and move on.

### 1:45 to 2:30 Recorded call (कॉल tab)

1. Open the **कॉल** tab and play **call B (9:15 pm)**.
2. Disclosure plays:
   **Gawah:** "यह कॉल ग्राहक की ओर से गवाह द्वारा रिकॉर्ड की जा रही है।"
3. Lender line (TTS):
   **Agent:** "पैसे नहीं दिए तो घर आकर सबके सामने बेइज़्ज़ती करेंगे।"
4. Right after the agent's line, reply within 8 seconds (the mic is already listening; there is no prompt, and you do not need to tap):
   **You:** "मैं 5 तारीख तक 2,000 रुपये दे दूँगी"
5. **Gawah:** "आपने 5 तारीख तक 2,000 रुपये देने का वादा किया। सही है?"
   **You:** "हाँ"
6. Rules flagged on screen: rule 1 (call after 7 pm) and rule 2 (threat).
   **Gawah:** "शिकायत भेज दूँ?"
   **You:** "हाँ"
7. Filed letter appears with the call transcript attached as evidence. Hold 2 seconds.

### 2:30 to 2:45 पूछिए tab

1. Open **पूछिए**, tap **बोलिए** and say:
   **You:** "कितनी शिकायतें भेजी हैं?"
2. Gawah answers aloud, e.g. "आपने 2 शिकायतें भेजी हैं।" with the latest ref and lender (the number depends on what you filed in this take).

### 2:45 to 3:00 Close (English voice-over)

> "No typing, no reading, no app to learn.
> Next: a three-month pilot with 500 borrowers in one district, through a local partner.
> Our target: night calls and threat calls to those borrowers halved.
> Gawah. A witness for every borrower."

## Recording checklist

- [ ] Chrome on a laptop (Web Speech recognition needs Chrome).
- [ ] Microphone permission allowed for the site (check the lock icon before the take).
- [ ] Debug mode off: the URL must not contain `?debug=1`.
- [ ] Fresh state: use a fresh Chrome profile or clear site data (this clears the `gawah:v1` localStorage key). If the app shows a reset option, use it instead. The first complaint should get ref `...-001`.
- [ ] System volume up so Gawah's TTS voice is audible and captured.
- [ ] Quiet room, no fan, phone on silent.
- [ ] Do one full dry run first, then clear data again before the real take.
- [ ] Screen recorder captures system audio as well as the mic (e.g. QuickTime does not capture system audio by default; use a recorder that does).
- [ ] Phone-frame view (narrow window or device toolbar) so it looks like a phone.
- [ ] Record at 1080p.
- [ ] Final video under 3:00.
- [ ] Upload to YouTube as Unlisted or Public (not Private) and test the link in a logged-out window.

## If something goes wrong while recording

- If Gawah says "आवाज़ साफ़ नहीं आई, एक बार फिर बोलिए।", just repeat the same sentence a little slower and closer to the mic. This is fine to keep in the video: it shows the noise handling.
- After two unclear answers on a yes/no question, big **हाँ / नहीं** buttons appear. Tap **हाँ** and carry on; also fine to keep.
- If Gawah is talking and you need to speak, tap the mic to interrupt.
- If a wrong lender name is heard, say "नहीं" at "..., सही?" and say the name again.
- If the read-back is wrong, say "नहीं" and correct the part it asks about. It never files without a clear "हाँ".
- If silence times out ("मैं यहीं हूँ, जब चाहें बोलिए।"), tap **बोलिए** again.
- If call B ends without "आपने 5 तारीख तक 2,000 रुपये देने का वादा किया। सही है?", the reply was missed (silence or unclear speech ends the call). Play call B again and reply as soon as the agent stops.
- If the flow gets badly stuck, clear site data and restart the take; the whole script runs in under 3 minutes.
