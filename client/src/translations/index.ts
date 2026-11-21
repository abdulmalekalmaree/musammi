/**
 * Translations of the meanings of the Quran (QuranEnc.com), shown on either screen and read aloud by the teacher on
 * request. Data: client/public/translations/ (scripts/build_translations.py): index.json and one gzipped JSON per
 * translation, Hafs numbering, fetched lazily.
 *
 * To wire it (the one entry point for both screens):
 *   - App mounts `<TranslationRoot riwaya={riwaya} />` once (it renders nothing until something opens it);
 *   - anything opens the sheet with `openTranslation(ayahId)`: the ayah's id in the riwaya's quran.json (the mushaf
 *     page's ayah menu: `onTranslate={(id) => openTranslation(id)}`); `{ lang: key }` also picks that translation;
 *   - `<TranslationLine riwaya praying />` under the conversation: the translation of each ayah he finishes, when he
 *     turned it on in the sheet; App feeds it with `followForTranslation(at, riwaya)` from the session's onPlace.
 *   - the teacher's `translation` tool: TRANSLATION_TOOL (prompt.ts) and translationTool (session.ts onTools).
 * Or use `<TranslationSheet riwaya ayahId onClose onPrev onNext />` directly.
 *
 * Settings: localStorage `hifz_tr_lang` (the chosen translation's key; unset = none: the picker opens, the device's
 * language first, never switched on by itself), `hifz_tr_line` ('1': the line under the recitation).
 * Mapping to Hafs for other modules (agent A, translation audio): `hafsAyat(riwaya, ayahId)` in ./hafs.
 */
export { TranslationSheet, TranslationRoot, TranslationLine, FARSH_LABEL, type TranslationSheetProps } from './TranslationSheet';
export { openTranslation, closeTranslation, setTranslationLang, setTranslationLine, followForTranslation, resetRecited, trState } from './store';
export { loadTranslation, loadNotes, loadCatalog, findTranslation, citation, type TranslationEntry, type Catalog } from './catalog';
export { translationOf, translationOfAyat, voiceText, type Translated } from './loader';
export { hafsAyat, hafsGroups, loadHafsMap, registerRiwaya, riwayaAyatOf } from './hafs';
