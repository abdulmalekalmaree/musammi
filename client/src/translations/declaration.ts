// The `translation` tool's declaration, alone: prompt.ts (which the Worker bakes into the token) imports it without the
// tool's code. The tool itself: tool.ts.
export const TRANSLATION_TOOL = {
  name: 'translation',
  behavior: 'BLOCKING',
  description:
    "A stored translation of the meanings of ayat (QuranEnc.com, many languages), never your own. Call it only when he clearly asks for a translation in another language. action 'show' writes it on his screen: when he asks to see it («ترجم لي الآية بالفرنسية», «أرني الترجمة», «اكتب ترجمتها»). action 'read' returns the text for you to read aloud, exactly as given, in that language, with no preface and nothing added, then be silent: only when he asks to hear it in a language that has NO recorded reading (play_translation plays the recorded ones), when play_translation said there is no recording, or when he asks you to read it yourself («اقرأها أنت»). One ayah unless he names an end (to_ayah), 20 at most. If the answer says the language is not available, tell him so in Arabic and say no translation of your own, from memory or from a tafsir.",
  parameters: {
    type: 'OBJECT',
    properties: {
      surah: { type: 'INTEGER', description: "Omit for the ayah he is at" },
      ayah: { type: 'INTEGER', description: "In the session's riwaya's count, unless numbering is 'hafs'; omit for the ayah he is at" },
      to_ayah: { type: 'INTEGER', description: 'Last ayah (same surah), only when he named where to stop or how many ayat' },
      language: { type: 'STRING', description: "The language he asked for, as a BCP-47 code (fr, en, ur, ru, zh…) or its name; omit to use the one chosen in the app" },
      numbering: { type: 'STRING', enum: ['riwaya', 'hafs'], description: "'hafs' when the number is the Kufi count (Hafs mushaf): he gave it so, or you know the ayah by its name or its words, not by his place (آية الكرسي = 2:255 hafs); the app maps it to the riwaya's ayat" },
      action: { type: 'STRING', enum: ['show', 'read'], description: "'show' when he asks to see it («ترجم», «أرني», «اكتب», «اعرض») or says nothing of how; 'read' when he asks to hear it and there is no recording in that language (or play_translation said so), or he asks you to read it yourself" },
    },
    required: ['action'],
  },
};

