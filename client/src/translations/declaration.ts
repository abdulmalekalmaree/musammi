// The `translation` tool's declaration, alone: prompt.ts (which the Worker bakes into the token) imports it without the
// tool's code. The tool itself: tool.ts.
export const TRANSLATION_TOOL = {
  name: 'translation',
  behavior: 'BLOCKING',
  description:
    "A stored translation of the meanings of ayat (QuranEnc.com, many languages), never your own. Call it only when he clearly asks for a translation or for ayat in another language («ترجم لي الآية بالفرنسية», «اقرأ ترجمتها بالأردية», «أرني الترجمة», «read it in English»). action 'show' writes it on his screen; 'read' returns the text for you to read aloud, exactly as given, in that language, with no preface and nothing added, then be silent. One ayah unless he names an end (to_ayah), 20 at most. If the answer says the language is not available, tell him so in Arabic and say no translation of your own, from memory or from a tafsir.",
  parameters: {
    type: 'OBJECT',
    properties: {
      surah: { type: 'INTEGER', description: "Omit for the ayah he is at" },
      ayah: { type: 'INTEGER', description: "In the session's riwaya's count; omit for the ayah he is at" },
      to_ayah: { type: 'INTEGER', description: 'Last ayah (same surah), only when he named where to stop or how many ayat' },
      language: { type: 'STRING', description: "The language he asked for, as a BCP-47 code (fr, en, ur, ru, zh…) or its name; omit to use the one chosen in the app" },
      action: { type: 'STRING', enum: ['show', 'read'], description: "'read' when he asks to hear it («اقرأ», «أسمعني», «read»), 'show' when he asks to see it («أرني», «اكتب», «اعرض») or says nothing of how" },
    },
    required: ['action'],
  },
};

