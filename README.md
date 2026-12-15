<div align="center">

<img src="client/public/icon.svg" width="92" alt="">

# المُسَمِّع · al-Musammiʿ

**A voice-only Quran memorisation teacher. It listens to you recite, stays silent while you are right,
says «أعِد» the moment you slip, and prompts the next words when you stall.
Warsh by default, and seven other riwayat of the King Fahd Complex mushafs.**

[![Licence: AGPL-3.0](https://img.shields.io/badge/licence-AGPL--3.0-d9b45f?style=flat-square)](LICENSE)
[![Gemini Live API](https://img.shields.io/badge/Gemini-Live%20API-172046?style=flat-square&logo=googlegemini&logoColor=white)](https://ai.google.dev/gemini-api/docs/live)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?style=flat-square&logo=cloudflare&logoColor=white)](https://workers.cloudflare.com)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev)
[![PWA](https://img.shields.io/badge/PWA-phone%20first-5A0FC8?style=flat-square&logo=pwa&logoColor=white)](client/public/manifest.json)

[**Open the app**](https://musammi.benjelloun.dev) · [دليل البدء بالعربية](https://musammi.benjelloun.dev/guide) · [How it works](#how-it-works) · [Run your own](#run-your-own) · [Support the project](#support-the-project)

</div>

<div dir="rtl">

## ابدأ في دقيقتين

**المُسَمِّع** شيخ يسمع حفظك للقرآن بصوتك على الهاتف: يسكت ما دمتَ مصيباً، ويقول «أعِد» عند الخطأ، ويفتح عليك إذا نسيت، ويرافقك في الصلاة. برواية ورش أصلاً، وبسبع روايات أخرى.

1. افتح [صفحة المفاتيح في Google AI Studio](https://aistudio.google.com/apikey)، وادخل بحساب Google، واضغط «Create API key» ثم انسخ المفتاح. **المفتاح مجاني.**
2. افتح [التطبيق](https://musammi.benjelloun.dev) واضغط «أدخل مفتاحك»، ثم «لصق» و«حفظ». يبقى المفتاح على هاتفك، ولا يُرسَل إلا إلى Google.
3. أضفه إلى الشاشة الرئيسية (في Chrome: ⋮ ← «تثبيت التطبيق»؛ في Safari: ⋯ ← «مشاركة» ← «إضافة إلى الشاشة الرئيسية»).
4. اضغط الدائرة، وقل ما ستقرأ («سأقرأ سورة الملك») ثم اقرأ. قل «افتح» إذا نسيت، و«اختبرني» للأسئلة، وللصلاة كبّر واقرأ.

الشرح المفصّل للمبتدئين: **[musammi.benjelloun.dev/guide](https://musammi.benjelloun.dev/guide)**.

**وضع المصحف (تجريبي):** صفحة مصحف المدينة برواية ورش أمامك بدل شاشة الكلام، تُظهر الكتابة أو تُخفيها، فإذا أخفيتَها كُتب ما تقرؤه صواباً في موضعه، و«افتح» يفتح عليك بصوت القارئ المسجّل كما في شاشة الكلام. قل في التطبيق «افتح المصحف» أو اضغط زرّ المصحف أعلى الشاشة، ولو في أثناء الجلسة، و«ارجع إلى الكلام» أو زرّ الكلام أعلى الصفحة يعيدك؛ أو افتحه مباشرة: **[musammi.benjelloun.dev/mushaf](https://musammi.benjelloun.dev/mushaf)** · [الشرح](docs/mushaf-mode.md).

**تنبيه:** في الخطة المجانية قد يطّلع مراجعون من Google على ما يصلها (صوت تلاوتك ونصّها) وتستعمله في تحسين منتجاتها، ويشترط Google أن يكون صاحب المفتاح قد بلغ 18 سنة.

### ادعم المشروع

المُسَمِّع مجاني ومفتوح المصدر، ويطوّره شخص واحد. الهدف الحالي **720 دولاراً**، تكلفة اشتراك Claude Ultra لثلاثة أشهر مع الضرائب، يُستعمل في تطوير المُسَمِّع وإصلاح أخطائه، وفي مشاريع أخرى نافعة، خاصّة بالمطوّر أو عامّة. إن نفعك المُسَمِّع أو نفع من تعلّمه، فادعمه عبر **[PayPal](https://paypal.me/kmbenjel)** أو **[GitHub Sponsors](https://github.com/sponsors/kmbenjel)**، أو بتحويل بنكي إلى CIH Bank في المغرب: **[معلومات التحويل](https://musammi.benjelloun.dev/support)**.

</div>

---

<p align="center">
  <img src="docs/home.png" width="250" alt="The app at rest: one ink dot to tap and talk">
  &nbsp;
  <img src="docs/riwayat.png" width="250" alt="The riwaya picker: each riwaya shown in its own KFGQPC mushaf font">
  &nbsp;
  <img src="docs/key.png" width="250" alt="Pasting your own Gemini key, kept on the phone">
</p>

## What it does

| | |
|---|---|
| **Listens, mostly in silence** | Correct recitation gets no reply at all: no «أحسنت» at every ayah end. A mistake gets one soft word, «أعِد», played over your recitation so you can correct on the spot. |
| **Fath when you ask** | Say «افتح» and the app plays the next words in the riwaya's default reciter's own recording, cut by its word timings, on to the reciter's next stop at a waqf mark or an ayah's end, never the middle of a phrase (a long one says so on the screen and a tap ends it). Where no word timings exist, the teacher whispers the exact printed words the app supplies, so it never prompts from memory. Outside prayer the fath comes only when asked. |
| **Eight riwayat** | Warsh (default), Qalun, Hafs, Shuʿba, al-Duri, al-Susi, al-Bazzi and Qunbul: each with its own KFGQPC text, font, ayah count and list of differences from Hafs. Pick one from the badge, or ask for it by voice (the teacher confirms first). |
| **Prayer mode** | Say «الله أكبر» and the app knows you are praying: the screen goes dark but stays on, a mistake gets «سبحان الله» instead of «أعِد», and the fath comes by itself when you stop mid-ayah for 3.5 s or repeat where you stopped. «السلام عليكم» ends it. The app finds your place in the whole mushaf by itself. On the mushaf page the word is the same «سبحان الله», and there is no fath. |
| **Exams** | «اختبرني»: questions drawn from the mushaf of your riwaya. Continue from an ayah's start, recite the previous ayah, start of a juz, mutashabihat, and "where is this?". An answer recited from a different place is caught and named. |
| **Meanings and qiraʾat** | Ask what an ayah means and the teacher answers from Ibn Juzay's tafsir. In the owner's build, other tafsirs and the qiraʾat books (البدور الزاهرة، النشر، الإتقان) are read live from the owner's Shamela library. On both screens, the mushaf page too. |
| **Recorded mushaf** | «أسمعني…» plays murattal recordings from mp3quran.net, cut to the exact ayat when timings exist (e.g. al-Kushi and al-Husary for Warsh, al-Shuraim and al-Minshawi for Hafs). Al-Kushi can also start from a phrase, with word timings for all 114 surahs. «ثلاث آيات» is three ayat in your riwaya's count, «خمس مرات» plays them five times in a row, «التالية» goes on from the last played, «التي قبلها» goes back one. «شغّل ما قرأت» plays your last run of ayat; at a session's start, with nothing read yet, it plays where the last session stopped (with «التالية»/«أكمل», the ayah after it), or after the last played if you say «أكمل». «اقرأ لي الآية التي تشبهها في سورة طه» plays the counterpart, in the surah you name, of the ayah you are at: found in the mushaf's own words (or by its place between the twins of the ayat around it), not from the model's memory. «حسبك» or «اسكت» stops the recording, and your own voice played back too (said again, alone, it stops it even under a loud recording; a recording whose ayat hold «اسكن»/«سكت» takes «حسبك» only). While a fath you asked for plays, the teacher cannot cut it with a playback of its own. «أكمل» / «واصل» / «زيد» alone, just after a recording or a fath ended, plays on from where it stopped (the rest of the ayah after a fath, as many ayat again after a playback). The recording plays, and an ayah is shown, only when you ask: a bare «اقرأ» / «شغّل» heard while you recite plays nothing unless it grows into a full request or the second ear heard a request too. |
| **Translation, heard** | «أسمعني ترجمة الآية بالفرنسية», «اقرأ لي معاني سورة الملك بالإنجليزية»: a recorded human reading of a published translation of the meanings, ayah by ayah, never a generated voice; «مع التلاوة» plays each ayah from the recorded reciter, then its translation. 22 languages, hot-linked from everyayah.com, cdn.islamic.network, QuranEnc and archive.org (`client/public/translations/audio.json`): French (Hamidullah read by Youssouf Leclerc, or Rachid Maach), English (Saheeh International read by Ibrahim Walk, or Rowwad), German (Bubenheim/Elyas), Urdu, Persian, Turkish, Russian, Azerbaijani, Bosnian, Chinese, Kazakh, Uzbek, Portuguese, Dutch, Tagalog, Vietnamese, Assamese, Tamil, Sinhala, Somali; Spanish and Swahili as whole surahs. Translations count the Hafs way: a Warsh ayah plays the Hafs ayat it covers, a shared one once. A tap or «حسبك» stops it; not in prayer; for a language with no recording the teacher reads the stored text (below). Also from the mushaf page's ayah menu («ترجمة مسموعة»), with or without a session: the chosen translation's language, else the phone's; the orb stops it. |
| **Memorise by repeating** | «حفّظني سورة الملك» (ayah by ayah) or «حفّظني ثلاث آيات ثلاث آيات»: the recorded reciter plays a step, you repeat it, «أعِد» on a mistake; when you have repeated it right the app plays the next step by itself, and holds the step while words of it were not heard. «يكفي» ends the lesson. A hizb and its parts by the Warsh mushaf's own division: «اقرأ الحزب الخامس», «حفّظني ربع الحزب», «الثمن التالي». |
| **Written from the mushaf** | What you recite is written in the mushaf's own words as the app follows them, never as the transcription heard them. By default the screen shows the Quran alone («القرآن وحده»): the words you read right, once, in the mushaf's order with the ayah numbers; no talk, no wrong word, no repeat, no mark of a mistake; a word or two not heard between two read right are written as read (never where «أعِد» was said), a stray lone word (from talk or another place) is not written, and when you move to another place it is written below the last one after a separator line, so what you read now is always at the bottom. «كتابة الحوار» in the settings (the gear in the conversation screen's header, or the page's «المزيد») brings back the conversation's lines, where a word the app could not follow stays dim and a word dropped is written in its place, dim. A letter read the Hafs way in another riwaya shows in Hafs's green. Reading the place again rewrites it. Until the app has found your place from your first words, the screen says «صوتك يصلني · لم أحدّد موضعك بعد». The orb is ink while you recite and flashes red on «أعِد»; a word not followed is no mistake and changes nothing on screen. |
| **Hear yourself** | Dispute a correction, or say «شغّل ما قلت» / «ماذا سمعت؟» (or any wording of it: «شغّل لي ما قرأته», «سمّعني اللي قريت», «أسمعني تلاوتي»), and the phone plays back what it heard of the stretch the teacher judged — from its own memory of the last two minutes, sent nowhere. «أعد» alone (or «كرّر») plays again what you just heard in the last minute: the teacher's words, the correction word, the fath or the ayat; not in prayer. |
| **After «أعِد»** | «افتح» starts at the first word you left unread in what was judged, not where your wrong words happened to match further on, and a new session resumes there. No «أعِد» on what you put right yourself before it came, on a passage taken up again from further back and read right, nor twice in one breath. «لماذا قلت أعد؟» gets what was heard, the mushaf's words there and the first word not followed. A word the app's own cut clipped (its end, or its first letter), a surah's opening letters, «يا موسى» written as two words and the small letters the mushaf prints over a word are read as the mushaf has them, not as a mistake. |
| **A second ear before «أعِد»** | Every stretch is also heard by a second transcription (Gemini's live transcription model, on a connection of its own), together with the stretch before it. A «أعِد» on what that second hearing read right, word for word from where you were, is not played. It only ever takes a «أعِد» back, never adds one, and never vouches for a word the first hearing heard you leave out. Its words are in before the teacher's reply, so a «أعِد» comes as fast as before (half a second later at most when they are not). On the mushaf page it also keeps the app from obeying a one- or two-word command («اقرأ», «شغّل») that only the first transcript wrote. |
| **Review the session** | «راجع الجلسة» or «ما أخطائي حتى الآن؟»: what you have read, every «أعِد» with the words heard and the mushaf's, and where you are — from the app's record, so a reconnect loses nothing. «ماذا قرأتُ اليوم؟» adds your earlier sessions today on this phone, even after you ended one and started another. |
| **The mushaf page** | Say «افتح المصحف» or tap the book in the header, even mid-session: the Madina Warsh page replaces the conversation, open where you are, with what you have recited already written. Hide the writing and the page writes each word you recite right in its place; «افتح» plays the fath from the recording, as on the conversation, and there is none unasked. After «أعِد» a thin red line marks the word to go back to until you read it, and the page returns to it; looking at the page before or after does not lose your place; «خذني إلى سورة الشعراء عند قصة نوح» turns the page at once; talk in another language with someone beside you does not move it. «ارجع إلى الكلام» or the menu brings the conversation back. See below. |
| **Translations of the meanings** | 36 languages from [QuranEnc.com](https://quranenc.com) (French: Hamidullah, English: Saheeh International, Spanish, German, Turkish, Urdu, Indonesian, Malay, Persian, Russian, Bengali, Hindi, Chinese, Hausa, Swahili, Somali, Amharic, Yoruba, Fulani…). «ترجم لي الآية بالفرنسية» (or «الترجمة» in the page's ayah menu) shows it; asked to hear it («أسمعني…», «اقرأ لي ترجمتها…») in a language with a recording, the recording plays (above); with none («…بالإندونيسية»), or «اقرأها أنت», the teacher reads the stored text aloud, word for word, up to 20 ayat, never a translation of its own; a language with no file is said to be unavailable. The sheet shows the ayah, its translation, the translator, publisher and version, a searchable language picker and the next and previous ayat; the translations follow Hafs's numbering and reading, so a Warsh ayah is shown with the Hafs ayat it covers, and «الترجمة على قراءة حفص» marks the 420 ayat with farsh words. Optionally the translation of each ayah you finish is written under your recitation (conversation screen). None in prayer. |
| **Within reach of a thumb** | What the voice can ask is also on the screen. On the mushaf page, a tap on an ayah's end sign opens its menu: hear it (×1–10) or on from it in the recorded reciter, also with no session running and no key; recite from it; the ayat that read like it; a bookmark; copy and share; and where it stands (page, juz, hizb, quarter, eighth). On the conversation screen a tap on an ayah's number in the writing opens the same menu, in every riwaya: outside Warsh without the page's own entries (recite from it, the ayat that read like it, the bookmark, the page number); in Warsh «أقرأ من هنا» and «المتشابهات» take you to the mushaf page. «ماذا أستطيع أن أقول؟», on both screens, lists what the teacher can be asked, by group, each with examples: during a session a tap sends the example to the teacher as typed words. The settings, on both screens (the page's «المزيد», the conversation's gear), hold «كتابة الحوار» and what was voice-only (the reciter, the teacher's volume, ayat per playback, the second ear) and the page's own: a paper or black page, a larger page that scrolls, and follows by itself the word being written. Every one of them can also be changed by voice («اجعل لون الصفحة ورقياً», «كبّر الصفحة», «اجعل الاستماع ثلاث مرات», «أطفئ السمع الثاني»), only when your words name the setting and are not recitation. The index goes to a page, a surah and ayah, a juz, a hizb or a bookmark. |
| **Memory** | Past sessions stay on the phone, and the teacher can go over your earlier mistakes; «أين وقفتُ آخر مرة؟» is answered with the ayah's own words where you stopped, then its number. In owner mode a session's last save is kept on the phone until the server has it, and sent at the next launch if the app was closed first. |
| **Says when it cannot hear you** | If the connection drops the app reconnects by itself, also with its tab in the background. While it has not, the screen, the tab's title and the orb say «انقطع الاتصال: شيخك لا يسمعك»; the last 75 seconds you recited are sent when it is back. A session that cannot recover ends, says since when it has not heard you, and frees the microphone; so does one whose phone slept through the outage for more than ten minutes (it is not revived hours later). A first connection the network fails is tried twice more before the app says so, in Arabic. |

### Mushaf mode (experimental)

<p align="center">
  <img src="docs/mushaf.png" width="220" alt="A page of the Madina Warsh mushaf in the app's font">
  &nbsp;
  <img src="docs/mushaf-hidden.png" width="220" alt="The same mode hidden: only the words recited right are written">
</p>

The mushaf page instead of the conversation, Warsh only: the Madina mushaf (King Fahd Complex, 1441) page by page,
15 lines in the app's Warsh font, justified with even kashida as in print, ayah numbers in plain digits. Hide the writing and the app writes each
word you recite right in its place; «أعِد» takes the stretch back. The fath comes only when you say «افتح», from the
recording as on the conversation; the page itself can be shown at any time (the eye, or press and hold). The page follows you: turn to one and recite from it, recite from
elsewhere and it moves there, ask for al-Kushi and it turns to the page and follows him word by word. Prayer mode,
exams, recordings, memorising by repeating, the review and the session written out (the menu's «المحادثة») work as above, and a letter read the Hafs way is marked on the page; the tafsir too. Reach it from the app by voice («افتح المصحف», also «أرني صفحة
المصحف») or the book button in the header, before or during a session: the session goes on, the page opens where you
are with what you have recited written, and the teacher follows the page's rules from that moment; «ارجع إلى الكلام»,
the button at the page's top left or the menu's «شاشة الكلام» brings the conversation back. Or open it directly at
**[musammi.benjelloun.dev/mushaf](https://musammi.benjelloun.dev/mushaf)** (an installed app from there opens on the
page): a key already saved in the app works there too.
How the pages are laid out and how the words are written: **[docs/mushaf-mode.md](docs/mushaf-mode.md)**.

## How it works

### Architecture

```mermaid
flowchart TB
    subgraph phone["Phone: PWA (React 19 + Vite)"]
        direction LR
        mic["Mic<br/>16 kHz PCM"] --> seg["PauseSegmenter<br/>turns cut at your pauses"] --> sess["RecitationSession"]
        sess <--> trk["PositionTracker + MushafLocator<br/>KFGQPC text of your riwaya"]
        key[["Your Gemini key<br/>stays on the phone"]] -.-> mint["mintToken()"]
    end

    subgraph google["Google"]
        direction LR
        tok["auth_tokens<br/>single-use ephemeral token"]
        live["Gemini Live<br/>BidiGenerateContentConstrained"]
    end

    subgraph cf["Cloudflare Worker"]
        direction LR
        api["/api/live/token · /api/tafsir<br/>/api/library · /api/sessions"]
        assets["Static app, riwayat data,<br/>Ibn Juzay per ayah"]
        kv[("KV: owner's sessions")]
    end

    mp3["mp3quran.net<br/>recordings + ayah timings"]
    laptop["Owner's laptop: Shamela library<br/>(Cloudflare Tunnel)"]

    mint -->|"your key"| tok
    sess <==>|"WebSocket: audio ⇄ audio, transcripts, tool calls"| live
    sess -->|"tafsir, library"| api
    sess -->|"streams"| mp3
    api -->|"owner's key"| tok
    api --> kv
    api -->|"owner only"| laptop
```

The audio never goes through the Worker: the phone talks to Gemini Live directly, with a token that has the
**whole session setup locked in** (prompt, tools, manual turn-taking, transcription, resumption handle). The
setup is built in one place, [`client/src/live/token.ts`](client/src/live/token.ts), and both ways of minting
the token call it:

| | Owner mode | Your own key |
|---|---|---|
| Opened with | the private link `/?k=ACCESS_KEY`, once | the app's address; key pasted once |
| Token minted by | the Worker, with the owner's `GEMINI_API_KEY` | your browser, with your key, straight at Google |
| Gemini quota | the owner's | yours (free tier works) |
| Tafsir and library | Ibn Juzay + the laptop's Shamela books | Ibn Juzay |
| Sessions saved | phone + Cloudflare KV, audio in R2 | your phone only, no audio |

### One live turn

Gemini's automatic voice detection drops melodic recitation, so the app drives the turns itself, closing each
one at your own pauses (waqf, breath):

```mermaid
sequenceDiagram
    autonumber
    participant R as Reciter
    participant A as App (phone)
    participant G as Gemini Live

    A->>G: activityStart, then 16 kHz audio
    R->>A: recites
    Note over A: PauseSegmenter: a 0.3 s pause<br/>(or a 180 ms dip after 1.5 s of recitation)
    A->>G: activityEnd
    Note over A: mic audio is held from here on
    G-->>A: inputTranscription
    A->>A: PositionTracker follows the words<br/>(skipped ayah? every word exact?)
    alt a mistake
        G-->>A: audio «أعِد»
        A->>R: played softly, over the recitation
    else correct
        G-->>A: generationComplete, no audio
    end
    A->>G: activityStart + the held audio (no recitation lost)

    opt «افتح», or in prayer a 3.5 s stall mid-ayah
        Note over A: the next words from the reciter's recording<br/>(word timings), else:
        A->>G: note with the exact next printed words
        G-->>A: whispered fath
    end
    opt tool call: open_mushaf, tafsir, exam_question, …
        G->>A: toolCall
        A-->>G: mushaf text of the range + its differences from Hafs, tafsir, …
        Note over A: the turn stays closed while a tool runs<br/>(reopening then would cancel the answer)
    end
```

### What makes it hard, and what the code does about it

<details>
<summary><b>Recitation is not speech.</b> Voice activity detection, transcription and the model all lean on everyday speech.</summary>

- **Manual turns** ([`pauses.ts`](client/src/live/pauses.ts)): an adaptive noise floor, a turn cut at a 0.3 s pause while
  reciting and at 1.3 s while talking, so a question is not cut mid-sentence. Long continuous recitation is
  cut at the next short dip after 1.5 s, so «أعِد» never comes late.
- **Turn-taking that never cancels an answer** ([`session.ts`](client/src/live/session.ts)): the next `activityStart`
  waits for `generationComplete`, or 1.5 s of silence, or a 5 s hard timer. Audio recorded meanwhile is held and
  flushed. The turn is never reopened while a tool runs.
- **Hafs bias**: transcription leans to the best-known riwaya. With every range of the mushaf, the model gets
  that range's farsh words that differ from Hafs (464 for Warsh, up to 793 for al-Susi), and the tracker
  accepts the Hafs form at those words without ever counting it as an exact match.
</details>

<details>
<summary><b>The model must judge against the printed mushaf, not its memory.</b></summary>

- `open_mushaf` returns the exact KFGQPC text of the place being recited (up to 10 pages / 160 ayat), in the
  riwaya's own ayah count.
- [`PositionTracker`](client/src/live/reference.ts) follows the reciter word by word, reports skipped ayat to the
  teacher, and supplies the fath: the printed words up to the next waqf mark.
- [`MushafLocator`](client/src/live/reference.ts) finds a recited stretch anywhere in the mushaf, waiting
  while mutashabihat still fit several places. Prayer mode uses it to find your place, and exams
  use it to catch an answer recited from somewhere else.
- A place found in another surah is not followed as a move when it stands where memory slides to in a passage
  that reads like yours (the twin of the ayah due, the ayah before that twin, or what follows the twin of the ayah
  just finished): your place is kept, the «أعِد» and the fath come from it, and you are followed there only if you
  read on.
- In prayer, a «أعِد» after a stretch whose words all matched exactly and that stopped mid-ayah is muted (a pause
  mistaken for a slip).
</details>

<details>
<summary><b>Phones echo, networks drop, sessions run long.</b></summary>

- **Echo**: the phone's echo canceller lets the teacher's voice back into the mic. While an answer longer than
  1.5 s plays, the segmenter is deaf to it. Only transcribed words that are not the teacher's own, and not
  «طيب»/«نعم», stop the answer, and the teacher is told how much was heard, so «أكمل» resumes from there.
- **Reconnects**: Google cuts a connection at about 10 minutes, so after 7.5 minutes the session hands over to a new
  one at a quiet moment. A dropped connection resumes with the last session-resumption handle, or falls back to a new
  context. Each attempt gets 15 s and retries back off (1, 2, 4, 8 s). With the page on screen the budget is 60 s. A
  page in the background (a desktop tab, where the mic and the network go on) gets the same tries, then one every
  30 s for up to 10 minutes, and one at once when it is shown again or the network returns. Meanwhile the screen and
  the tab's title say that the teacher does not hear you, and a session that cannot recover ends and says so. More
  than 4 drops in 2 minutes end the session rather than loop. Up to 75 s of mic audio is held and sent when the
  connection is back, so a short outage loses no recitation; after a longer one the teacher is told that part of it
  never arrived. The first turn after a reconnect carries a note of where things stood (prayer, exam, place).
- **Quota**: a session ends by itself after 3 minutes with no recitation and no reply (20 minutes in prayer). The
  time the app was in the background does not count: shown again within 10 minutes, the 3 minutes start afresh;
  away longer, the session ends without opening a new connection. A page left in the background ends after 10
  minutes without a word. Opened as the installed app, a session starts by itself only on a page you can see; put
  away before a word was heard, it ends 10 s later and starts again when the app is shown. The first open after an
  update starts nothing and waits for one tap («وصل تحديث للتطبيق: اضغط الدائرة لتبدأ»); after that, as before.
</details>

<details>
<summary><b>Keys and access.</b></summary>

- The token is single-use, expires after 30 minutes, and must open its session within 2 minutes. A client
  holding it cannot change the prompt or the tools.
- Your own key is kept in your browser's storage and sent only to Google's token endpoint. The owner's key
  stays a Worker secret behind `ACCESS_KEY` (compared in constant time).
- The owner's laptop library is reachable only through the Worker with `ACCESS_KEY`. Without it, those
  books answer "not in this version".
</details>

### The data

| Riwaya | Ayah count | Ayat | Words that differ from Hafs (farsh) |
|---|---|---:|---:|
| Warsh ʿan Nafiʿ (al-Azraq) | Madani (last) | 6,214 | 464 |
| Qalun ʿan Nafiʿ | Madani (last) | 6,214 | 727 |
| Hafs ʿan ʿAsim (Shatibiyya) | Kufi | 6,236 | — |
| Shuʿba ʿan ʿAsim | Kufi | 6,236 | 317 |
| al-Duri ʿan Abi ʿAmr | Basri | 6,217 | 720 |
| al-Susi ʿan Abi ʿAmr | Basri | 6,217 | 793 |
| al-Bazzi ʿan Ibn Kathir | Makki | 6,220 | 495 |
| Qunbul ʿan Ibn Kathir | Makki | 6,220 | 488 |

Built by [`scripts/build_riwayat.py`](scripts/build_riwayat.py) from the KFGQPC data. Per riwaya it writes
the text (as published, plus a letters-only key for matching speech), surah names, about 395 mutashabihat
phrases for the exam, the farsh differences, the mapping to Hafs ayah numbers (for tafsir indexes), and the
font. The translations (`client/public/translations/`, 17 MB gzipped for 36 languages, fetched one language at a time)
are built by [`scripts/build_translations.py`](scripts/build_translations.py) from the QuranEnc API, the text as
published. Ibn Juzay's tafsir is served per ayah as static JSON; it is **not** in this repository (see
[THIRD_PARTY.md](THIRD_PARTY.md)).

## Run your own

You need Node.js 23 or newer (developed on 24) and, for the live teacher, a Gemini key.

```bash
git clone https://github.com/kmbenjel/musammi && cd musammi
npm install                                  # the Worker and the Google SDK
(cd client && npm install && npm run build)  # the app, into client/dist
npx wrangler dev                             # http://localhost:8787, then paste your key in the app
```

<details>
<summary><b>Deploy it on your Cloudflare account</b></summary>

1. `npx wrangler login`, then `npx wrangler kv namespace create SESSIONS`, and put the printed id in
   [`wrangler.toml`](wrangler.toml).
2. In `wrangler.toml`, replace the `routes` line with your own domain (or remove it to use `*.workers.dev`),
   and remove `LIBRARY_ORIGIN` unless you run a library server.
3. `(cd client && npm run build) && npx wrangler deploy`.

Everyone then uses their own key. For an owner mode with your own quota and saved sessions:
`npx wrangler secret put GEMINI_API_KEY`, `npx wrangler secret put ACCESS_KEY`, and open `/?k=<ACCESS_KEY>` once
on each phone.
</details>

<details>
<summary><b>Project layout</b></summary>

```text
client/                 the app (React 19, Vite): one screen, one ink dot
  src/live/session.ts     the live session: mic → Gemini Live → speaker, turns, fath, prayer, reconnects
  src/live/pauses.ts      turn cutting at the reciter's pauses
  src/live/reference.ts   PositionTracker, MushafLocator, the mushaf text sent to the model
  src/live/prompt.ts      the teacher's instructions and tools (one source for every token)
  src/live/token.ts       the ephemeral token, minted by the Worker or by the browser
  src/live/riwayat.ts     the eight riwayat; src/live/audio.ts the recorded reciters
  src/live/stopword.ts    «حسبك» / «اسكت» stop a recording; src/live/recorder.ts the owner's session audio
  src/KeySheet.tsx        bring your own key
  public/riwayat/<key>/   KFGQPC text, fonts and derived data; public/guide.html the Arabic guide
worker/index.ts         Cloudflare Worker: static app, token for the owner, tafsir, library proxy, sessions, audio
server/                 the owner's laptop: Shamela library API behind the tunnel
scripts/                data builders (riwayat, tafsir export), Shamela daemon, forced alignment
skills/                 the teacher's specification, as a Gemini app skill
test/                   data checks: node test/verify_warsh_logic.js
```
</details>

## Privacy and terms

- **Your voice** goes from your phone to Google's Gemini Live, nowhere else, and is not recorded. On the free tier, Google may have
  human reviewers read what it receives and use it to improve its products; with billing enabled it does not
  ([Gemini API terms](https://ai.google.dev/gemini-api/terms)). Google requires users to be 18 or older.
- **Your key** stays in your browser and is sent only to Google.
- **Your sessions** stay on your phone (the start screen says so). Only the owner's own sessions (private link) are saved to the owner's Cloudflare account, with their audio, the browser's capabilities and the phone's model.

## Status and roadmap

The app grew out of its author's own hifz sessions: every session saves an event log, and the logs drive the next
fix. Known gaps and next steps:

- [ ] False «أعِد» on correct Warsh *usul* (tas-hil, taqlil, imala), where transcription hears Hafs
- [ ] Ayah timings for riwayat that have none (Qunbul), by forced alignment ([`scripts/align_timings.py`](scripts/align_timings.py), on hold)
- [ ] The qiraʾat library for everyone, not only on the owner's laptop
- [ ] No key at all for ordinary people: a hosted tier, outside Google's free-tier data use

## Support the project

al-Musammiʿ is built by one developer, in the open. If it helps you or someone you teach:

- **Use it and report**: open an issue with what the teacher got wrong (the time, the surah and ayah, what you recited).
- **Sponsor**: the current goal on [GitHub Sponsors](https://github.com/sponsors/kmbenjel) is **$720**, three months of Claude Ultra
  with tax, for developing the project and fixing its bugs, and for other useful projects, the developer's own or public. Beyond that, sponsorship funds the hosted tier and the work on the roadmap.
  You can also give through [PayPal](https://paypal.me/kmbenjel) or by bank transfer to CIH Bank in Morocco: [transfer details](https://musammi.benjelloun.dev/support).
- **Partner or invest**: making it bigger and simpler (a hosted tier with no key, halaqa and teacher dashboards,
  more riwayat audio) needs funding. Reach out through [the author's GitHub profile](https://github.com/kmbenjel).

## Credits and licence

- Quran text and fonts: [King Fahd Glorious Quran Printing Complex](https://qurancomplex.gov.sa/quran-dev/).
- Recorded recitations and ayah timings: [mp3quran.net](https://mp3quran.net) and its reciters.
- Tafsir: «التسهيل لعلوم التنزيل» of Ibn Juzay al-Kalbi (d. 741 AH).
- Translations of the meanings: [QuranEnc.com](https://quranenc.com), the Encyclopedia of the Translations of the Meanings of the Noble Quran, and their translators (each named with its version in the app).
- The live teacher: Google's Gemini Live API.

The code is licensed under the [GNU AGPL-3.0](LICENSE). The Quran text, fonts and other third-party content keep
their own terms: see [THIRD_PARTY.md](THIRD_PARTY.md).
