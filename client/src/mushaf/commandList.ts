// «ماذا أستطيع أن أقول؟»: what the teacher can be asked, by group, each with an example to tap (Commands.tsx, on both
// screens). Nothing here is invented: every entry is pinned to words of the teacher's own prompt (`from`, else the
// example itself, must stand in systemInstruction of the screen it is listed on; test/mushaf_ui.ts checks it), so a
// feature dropped from the prompt fails the test instead of staying on the sheet. Pure.
import type { Mode } from '../live/prompt';

export interface Command {
  /** what to say, and what a tap sends to the teacher as typed words while a session runs */
  say: string;
  /** what it does, in a few words */
  hint: string;
  /** the words of the prompt that carry it, when the example itself is not quoted there */
  from?: string;
  /** on one screen only (the page has no fath, no tafsir, one riwaya) */
  only?: 'talk' | 'mushaf';
  /** said by voice only: the salat's own words are not typed for him */
  voice?: true;
}

export interface CommandGroup {
  id: 'recite' | 'listen' | 'translate' | 'memorise' | 'exam' | 'salat' | 'review' | 'library' | 'page';
  title: string;
  about: string;
  items: Command[];
}

export const COMMAND_GROUPS: CommandGroup[] = [
  {
    id: 'recite',
    title: 'التسميع',
    about: 'قل ما ستقرأ ثم اقرأ، أو اقرأ مباشرة: يسكت شيخك ما دمتَ مصيباً، ويقول «أعِد» عند الخطأ.',
    items: [
      { say: 'سأقرأ سورة المؤمنون', hint: 'يفتح الموضع ويسمعك' },
      { say: 'نبدأ من الآية ٢٥', hint: 'من آية بعينها' },
      { say: 'ما الخطأ؟', hint: 'بعد «أعِد»: ما الذي سُمع' },
      { say: 'شغّل ما قلت', hint: 'يُسمعك تسجيل تلاوتك إن اعترضت' },
      { say: 'أين أنا؟', hint: 'السورة وآخر آية قرأتَها' },
      { say: 'افتح', hint: 'يفتح عليك بصوت القارئ المسجّل', only: 'talk' },
    ],
  },
  {
    id: 'listen',
    title: 'الاستماع',
    about: 'تلاوة مرتّلة من المصاحف المسجّلة، يوقفها لمس الدائرة أو «حسبك».',
    items: [
      { say: 'اقرأ سورة الفجر', hint: 'يتلوها القارئ المسجّل' },
      { say: 'أسمعني الآية خمس مرات', hint: 'بعدد المرات', from: 'خمس مرات' },
      { say: 'اقرأ لي سورة الملك بصوت الحصري', hint: 'باسم القارئ', from: 'باسم القارئ' },
      { say: 'اقرأ لي الآية التي تشبهها في سورة طه', hint: 'نظيرة الآية التي تقرؤها' },
      { say: 'حسبك', hint: 'يوقف التلاوة' },
    ],
  },
  {
    id: 'translate',
    title: 'ترجمة المعاني',
    about: 'ترجمات منشورة بلغات كثيرة، لا ترجمة من عند شيخك: تُعرض مكتوبة، أو تُسمَع بتسجيل بشري إن كان للغة تسجيل.',
    items: [
      { say: 'ترجم لي الآية بالفرنسية', hint: 'تظهر ترجمتها مكتوبة' },
      { say: 'أسمعني ترجمة الآية بالفرنسية', hint: 'تسجيل بشري لترجمتها' },
      { say: 'اقرأ لي معاني سورة الملك بالإنجليزية', hint: 'السورة كلها، آيةً آية' },
      { say: 'أسمعني الآية ثم ترجمتها', hint: 'التلاوة ثم الترجمة', from: 'مع التلاوة' },
    ],
  },
  {
    id: 'memorise',
    title: 'الحفظ: «حفّظني»',
    about: 'التلقين: يُسمعك القارئ الخطوة فتعيدها، فإذا أصبتَ شغّل التي بعدها.',
    items: [
      { say: 'حفّظني سورة الملك', hint: 'آيةً آية' },
      { say: 'حفّظني ثلاث آيات ثلاث آيات', hint: 'بحجم الخطوة' },
      { say: 'حفّظني ربع الحزب', hint: 'بتقسيم المصحف' },
      { say: 'الثمن التالي', hint: 'ما بعده' },
      { say: 'يكفي', hint: 'ينهي الدرس' },
    ],
  },
  {
    id: 'exam',
    title: 'الاختبار: «اختبرني»',
    about: 'أسئلة من المصحف، يظهر كل سؤال على الشاشة وتجيب بتلاوتك.',
    items: [
      { say: 'اختبرني', hint: 'من المصحف كله' },
      { say: 'اختبرني في سورة الكهف', hint: 'في سورة' },
      { say: 'اختبرني في جزء عمّ', hint: 'في جزء', from: 'في جزء عمّ' },
    ],
  },
  {
    id: 'salat',
    title: 'الصلاة',
    about: 'كبّر واقرأ: تُظلم الشاشة ويرافقك شيخك في قراءتك. اترك الشاشة مفتوحة.',
    items: [
      { say: 'الله أكبر', hint: 'يبدأ وضع الصلاة', voice: true },
      { say: 'السلام عليكم', hint: 'ينهيه', voice: true },
    ],
  },
  {
    id: 'review',
    title: 'المراجعة',
    about: 'وقائع جلستك هذه، وما حُفظ من جلساتك السابقة على هذا الجهاز.',
    items: [
      { say: 'راجع الجلسة', hint: 'ما قرأتَ وكل «أعِد»' },
      { say: 'ما أخطائي حتى الآن؟', hint: 'أخطاء هذه الجلسة' },
      { say: 'ماذا أخطأتُ في المرات السابقة؟', hint: 'من الجلسات السابقة' },
    ],
  },
  {
    id: 'library',
    title: 'المكتبة',
    about: 'يجيب شيخك من الكتب نفسها لا من حفظه، ويذكر المصدر.',
    items: [
      { say: 'ما معنى هذه الآية؟', hint: 'من التفسير', from: 'معنى آية', only: 'talk' },
      { say: 'كيف قرأ القرّاء هذه الكلمة؟', hint: 'من البدور الزاهرة والنشر', from: 'كيف قرأ القرّاء' },
      { say: 'متى نزلت هذه السورة؟', hint: 'علوم القرآن من الإتقان', from: 'علوم القرآن' },
    ],
  },
  {
    id: 'page',
    title: 'الشاشة والإعدادات',
    about: 'ما تغيّره بصوتك؛ قل «دائماً» ليُحفظ للجلسات القادمة.',
    items: [
      { say: 'افتح المصحف', hint: 'صفحة المصحف بدل الكلام', only: 'talk' },
      { say: 'ارجع إلى الكلام', hint: 'شاشة الكلام بدل الصفحة', only: 'mushaf' },
      { say: 'أرني الآية', hint: 'تُعرض على الشاشة' },
      { say: 'أخفِ الكتابة', hint: 'أو «أظهِر الكتابة»', from: 'إخفاء الكتابة أو إظهارها' },
      { say: 'اجعل القارئ الحصري دائماً', hint: 'القارئ الافتراضي', from: 'القارئ الافتراضي' },
      { say: 'اخفض صوتك', hint: 'أو «ارفع صوتك»', from: 'مستوى صوتك' },
      { say: 'اجعل كل تشغيل ثلاث آيات', hint: 'عدد الآيات في كل تشغيل', from: 'عدد الآيات في كل تشغيل' },
      { say: 'سأقرأ لقالون', hint: 'رواية أخرى', only: 'talk' },
    ],
  },
];

/** The groups as a screen lists them: the page has no fath, no tafsir and one riwaya. */
export function commandsFor(mode: Mode): CommandGroup[] {
  const screen = mode === 'mushaf' ? 'mushaf' : 'talk';
  return COMMAND_GROUPS.map((g) => ({ ...g, items: g.items.filter((c) => !c.only || c.only === screen) })).filter((g) => g.items.length);
}
