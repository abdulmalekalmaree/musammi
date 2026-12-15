// V1 #10 and #12 (utils/history.ts): «أين وقفت آخر مرة؟» is told in the ayah's own words and its number (owner, recording
// 12-07 01:08: «وقفت عند قوله تعالى كذا وكذا… ولو ذكرها فهو أحسن»), and «ماذا قرأتُ اليوم / في هذه الحصة؟» in a new session
// tells today's earlier ones too (recording 12-08 10:20, 67:50: the 64-minute session 10:23 → «لم تقرأ شيئاً بعد» at 11:27,
// a new session object after «إنهاء»: its runs were never lost to the 8 handovers and 2 reconnects of the long one).
// Build: client/node_modules/.bin/esbuild test/history_text.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/history.mjs
// Run:   node /tmp/hw/history.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { lastStop, pastSessionsText, readRuns, redoCount, runsText, stopText, todayText, type PastLine, type PastSession } from '../client/src/utils/history';
import { RecitationSession } from '../client/src/live/session';
import { PositionTracker, rangeFrom } from '../client/src/live/reference';
(globalThis as any).WebSocket = { OPEN: 1 };
const quran: any[] = JSON.parse(readFileSync('client/public/riwayat/warsh/quran.json', 'utf8'));
const surahs: any[] = JSON.parse(readFileSync('client/public/riwayat/warsh/surahs.json', 'utf8'));
const o = { key: 'warsh', quran, name: (s: number) => surahs.find((x) => x.no === s)?.name_ar ?? String(s), riwayaShort: (k: string) => (k === 'hafs' ? 'حفص' : k) };
let fails = 0;
const check = (label: string, ok: boolean, info: unknown) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};
// (matched without the vowels: the names' and the text's marks come in either order)
const bare = (x: string) => x.replace(/[\u064B-\u0652\u0670\u06DF-\u06ED]/g, '');
const idOf = (s: number, a: number) => quran.find((x) => x.s === s && x.a === a).id;

// Session 2026-12-08T10-23-15 (Warsh, 330 lines): each line of his as the ayah ids its words were placed in («id:words»),
// «T» a played «أعِد», «t» another teacher line, «-» a line of his with no word placed.
const FIX = '- T - - - T - - - T - - 3577:2 3577:4 - 3577:8 3577:3 3577:1 T - 3577:7 3577:2 3577:2 3577:1 3577:25,3578:26 3578:5 T 3578:4 3579:25,3580:6 - T 3580:9 - T 3580:9 3580:2 3580:7 3580:21 3580:3 3580:3 T 3580:2 3580:1 3580:6,3581:11,3582:6 - 3582:7 3582:4 3582:3 T 3582:3 3582:7,3583:8 3583:1 3583:3 T 3583:1 3584:14,3585:12,3586:5 3586:1 3586:15,3587:7 3587:1 3587:3 3587:2 T 3587:6,3588:5 3588:1 3589:12,3590:3 - 3590:12,3591:7,3592:8,3593:5 3593:6 - 3594:8,3595:7 T 3595:1 3596:16,3597:8,3598:14 3599:1 3599:17 3600:4 3600:3 3600:3 3600:1 3600:4 t - - 3601:1 t 3604:10 3605:11,3606:16,3607:7 3607:1 3607:4 3607:1 3607:3,3608:7 3608:9,3609:29,3610:12 3611:4 3611:4 T 3611:4,3612:26 - 3612:1,3613:7 3613:4 3613:3 T 3613:5,3614:27 3615:6 T 3615:14,3616:10 - 3616:5 T 3617:8,3618:12 3618:4 T 3618:1,3619:8 3619:1 T 3619:9 3619:1 3620:6 3620:2 3620:2,3621:9 3621:1 3621:2 3621:8 3621:1 3622:26,3623:22,3624:17,3625:8 3625:1 3626:11,3627:12,3628:4 3628:3 3628:1 3628:3 3629:7,3630:10,3631:30 3631:2 3632:4 3632:1 3632:10,3633:9 3633:2 3633:5 - 3633:18,3634:8 3634:1 3634:5,3635:8,3636:13,3637:15 3637:1 3637:4 T 3637:2 3637:1,3638:2 3638:2 3638:2 3638:3,3639:19 3639:1 3640:1 3640:4 3640:2 3640:2 3640:1 3641:4 3641:2 3641:7,3642:18,3643:5 - - 3643:15 - 3643:14,3644:11,3645:14 - t 3646:24,3647:17,3648:7,3649:8,3650:16,3651:10,3652:9,3653:10,3654:13 3654:2 t - - t t - 3655:24,3656:19,3657:15 3657:4 T 3657:2,3658:11,3659:12 3659:2 3660:6 - t 3660:7,3661:9 - T 3661:4,3662:25 3663:6 T 3663:3 3663:8,3664:7 - - T 3664:4 3664:13 - - T 3665:2 3665:2 T 3665:6 3665:10 3665:3 3665:2 3665:11,3666:3 - 3666:24 3666:1 3667:5 3667:23,3668:18,3669:10,3670:4 3670:2 - 3671:5,3672:34,3673:4,3674:4,3675:4,3676:16,3677:4,3678:12,3679:5 3679:2 3679:1 3679:5,3680:7,3681:22,3682:12 3682:1 3682:4,3683:6 3683:2 3683:4 3683:4,3684:8,3685:16,3686:21,3687:13,3688:11,3689:14,3690:5 3690:6 3690:7,3691:19 3691:1 3691:5,3692:10,3693:24,3694:33,3695:19,3696:4 - - 3696:15,3697:5 3697:16,3698:5 3699:2 3699:8 3699:11 3699:9 3700:15 - 3700:1 3700:8 3700:1 3701:1 3701:2,3702:3,3703:3,3704:3,3705:7,3706:8,3707:4 3707:4 3707:2,3708:2 - 3708:7 3708:3,3709:8,3710:12,3711:14,3712:8,3713:10 3713:1 3714:15,3715:6,3716:5,3717:12,3718:3 3718:2 3718:3 3718:1 3719:10,3720:7,3721:8,3722:3 3722:1 3722:11,3723:5,3724:4,3725:7,3726:7,3727:13,3728:8,3729:11,3730:11,3731:5 3731:1,3732:7 3732:3 3733:10,3734:8,3735:13,3736:9,3737:8,3738:5 3738:2 3739:15,3740:8,3741:6,3742:8 3742:1,3743:2 3743:4 - - - - 3744:11 3745:11,3746:24,3747:7,3748:8 3749:7,3750:9 - 3751:12,3752:10,3753:4 3753:1 3753:5 3753:1 3754:7,3755:4 3755:3 3756:6 3757:1 3757:4,3758:4,3759:13,3760:2 3760:2 3760:1,3761:8,3762:5,3763:5,3764:11,3765:9,3766:3 3766:7,3767:7,3768:12,3769:8,3770:12,3771:6,3772:6,3773:7,3774:7,3775:3 3775:4 - 3775:2,3776:11,3777:11,3778:10,3779:11,3780:14,3781:10,3782:8 3783:1 3783:1,3784:2 3785:2,3786:3,3787:7,3788:6,3789:5,3790:9,3791:4,3792:7,3793:12,3794:3,3795:4 3796:3 3796:1,3797:6,3798:7,3799:3,3800:4,3801:7,3802:5 - 3803:7 3804:7,3805:7,3806:2 3806:1 3807:4,3808:4,3809:5,3810:6,3811:5,3812:10,3813:5 3813:1,3814:1 3814:3,3815:5,3816:4,3817:10 3818:4 3818:2,3819:5,3820:4,3821:6,3822:4,3823:4,3824:3 3825:2 3825:1,3826:3,3827:5,3828:3,3829:7,3830:4,3831:3,3832:5,3833:7,3834:4,3835:7,3836:4,3837:5,3838:5 3839:6,3840:3,3841:6,3842:5,3843:4,3844:6,3845:4,3846:6,3847:4,3848:6,3849:7,3850:5,3851:4,3852:4,3853:5,3854:4,3855:5,3856:4,3857:5 - 3858:5,3859:4,3860:4,3861:5 3862:3 3862:1,3863:4,3864:3,3865:4,3866:5,3867:6,3868:5,3869:4,3870:4,3871:3,3872:3,3873:6,3874:4,3875:4 3876:2 3876:1,3877:4,3878:4,3879:7,3880:5,3881:6,3882:5,3883:3,3884:20 3884:5 - T 3884:1,3885:4,3886:3,3887:7,3888:5,3889:3,3890:4,3891:3,3892:3,3893:4,3894:5,3895:10,3896:5,3897:5,3898:4,3899:3,3900:2 3900:1,3901:2 3901:2 - 3903:4,3904:4,3905:4,3906:5,3907:5,3908:5,3909:3,3910:4,3911:4 3912:4 3913:4,3914:4,3915:4,3916:4,3917:4,3918:3,3919:4,3920:3,3921:4,3922:5,3923:4,3924:4,3925:5,3926:6 3927:3 T 3927:1,3928:5,3929:6,3930:4,3931:5,3932:6,3933:5,3934:4,3935:4,3936:4,3937:2,3938:4,3939:5,3940:5 3940:5 3941:4,3942:3 3942:1 3943:3,3944:4 3945:5 t 3946:6,3947:3,3948:3,3949:3,3950:6,3951:4,3952:4,3953:5,3954:3,3955:4,3956:4,3957:3 3958:1 3958:1,3959:6,3960:4,3961:3,3962:5 3962:1 3963:3 3964:4';
const lines: PastLine[] = FIX.split(' ').map((x) =>
  x === 'T' ? { who: 'teacher', text: 'أعِد.' } : x === 't' ? { who: 'teacher', text: 'أحسنت، بارك الله فيك.' } : {
    who: 'you', text: '…', words: x === '-' ? [] : x.split(',').flatMap((p) => { const [id, n] = p.split(':').map(Number); return Array.from({ length: n }, (_, k) => ({ t: 'w', ok: true, at: id * 1000 + k })); }),
  });
const at = Date.UTC(2026, 11, 8, 10, 23, 15), end = at + 3873_000;
const runs = readRuns(lines);
const told = bare(runsText(runs, o));
check('10:23: what he read, surah by surah (33:50 → 37:182)', /الأحزاب من الآية 50 إلى 73/.test(told) && /سبإ من الآية 1 إلى 54/.test(told) && /الصافات من الآية 1 إلى 182/.test(told), told);
const cut = readRuns(lines.slice(-120));
check('…the phone keeps 120 lines: from them alone the start is lost (so the runs are kept with the copy)', !/الأحزَاب/.test(runsText(cut, o)), runsText(cut, o).slice(0, 60));
const long: PastSession = { at, end, riwaya: 'warsh', lines: lines.slice(-120), read: runs, redos: redoCount(lines) };
const today = bare(todayText([long, { at: at - 86400_000, end: at - 86000_000, riwaya: 'warsh', lines }], o, end + 5000));
check('today: the 64-minute session, all it read and its «أعِد»; yesterday\'s not', /65 دقيقة/.test(today) && /الأحزاب من الآية 50/.test(today) && /«أعد» 27 مرة/.test(today) && today.split('\n').length === 1, today);
const other = todayText([{ at: at - 3600_000, end: at - 3000_000, riwaya: 'hafs', lines }], o, end);
check('a session in another riwaya is only named (its ayah ids are not this mushaf\'s)', /برواية حفص/.test(other) && !/سورة/.test(other), other);
check('nothing earlier today: empty', todayText([], o, end) === '', '');

// «أين وقفت آخر مرة؟»: the ayah's words where he stopped, its number, and what comes next
const stop = lastStop(lines)!;
check('10:23: stopped on 37:182, its last word', stop.id === idOf(37, 182) && stop.w === 3, stop);
const st = bare(stopText(stop, o));
check('…told in the mushaf\'s words, with the ayah\'s number', st.includes('والحمد لله رب') && /الصافات، الآية 182/.test(st) && /آخر السورة/.test(st) && !/[\u06D6-\u06DC]/.test(st), st);
const bal = idOf(90, 15);
const st2 = stopText({ id: bal, w: 2 }, o);
check('12-07 01:08: end of 90:15, the head of 90:16 after it', /يَتِيماٗ ذَا مَقْرَبَةٍ/.test(st2) && /أول الآية 16 بعدها: «اَوْ مِسْكِيناٗ/.test(st2), st2);
const st3 = stopText({ id: bal, w: 0 }, o);
check('…mid-ayah: the words up to there and the rest of the ayah after', /«يَتِيماٗ»/.test(st3) && /في وسطها/.test(st3) && /بعده في الآية نفسها: «ذَا مَقْرَبَةٍ»/.test(st3), st3);
const past = pastSessionsText([long], o);
check('past_sessions: the last place and what was read come first', /^## .*\n- آخر ما قرأ فيها: وقف عند قوله تعالى/.test(past) && /- ما قرأ: سورة الأحزَاب/.test(past), past.slice(0, 200));
const stray: PastLine[] = [{ who: 'you', text: '…', words: [{ t: 'الله', ok: true, at: idOf(2, 255) * 1000 + 1 }] }];
check('a lone stray word is no reading', readRuns(stray).length === 0 && !lastStop(stray), readRuns(stray));

// session_review in the new session (12-08 11:27): nothing read in it yet, today's earlier session told
const events: string[] = [], sent: any[] = [];
const ev: any = new Proxy({}, { get: (_t, k) => (k === 'onEvent' ? (e: string) => events.push(e) : () => {}) });
const s: any = new RecitationSession({ mushaf: { key: 'warsh', quran, surahs, diffs: {} }, today: () => todayText([long], o, end + 5000) } as any, ev);
s.ws = { readyState: 1, send: (x: string) => sent.push(JSON.parse(x)) };
s.ready = true;
s.startTurnAudio = () => {};
s.reopen = () => {};
s.extendReference = () => {};
s.prefetchFath = () => {};
s.play = () => {};
const t = new PositionTracker();
t.setRange(rangeFrom(quran, 38, 1), false, {});
s.tracker = t;
s.startedAt = Date.now();
s.handle({ toolCall: { functionCalls: [{ id: '1', name: 'session_review', args: {} }] } });
for (let i = 0; i < 50 && !sent.some((m) => m.toolResponse); i++) await new Promise((r) => setTimeout(r, 5));
const r: string = bare(sent.find((m) => m.toolResponse)?.toolResponse.functionResponses[0].response?.result ?? '');
check('11:27 «ماذا قرأت في هذه الحصة؟»: session_review tells today\'s 64-minute session too', /لم تقرأ آية بعد/.test(r) && /وقبل هذه الجلسة اليوم/.test(r) && /الصافات من الآية 1 إلى 182/.test(r), r.slice(0, 300));
// …and asked without the tool, the reply from memory waits for the app's data (DATA_ASKS)
for (const q of ['ماذا قرأت في هذه الحصة؟ ', 'ماذا قرأت اليوم؟ ', 'شنو قريت اليوم؟ ']) {
  events.length = 0;
  s.handle({ serverContent: { inputTranscription: { text: q } } });
  s.finishYou();
  check(`«${q.trim()}» is a session_review ask`, events.some((e) => e.startsWith('asks session_review')), events.filter((e) => e.startsWith('asks')));
  s.dataAsk = null;
}
// …but «ماذا قرأت؟» alone after a «أعِد» asks what he said wrong (11-09 22:52): not a session review
events.length = 0;
s.handle({ serverContent: { inputTranscription: { text: 'ماذا قرأت؟ ' } } });
s.finishYou();
check('«ماذا قرأت؟» alone is no session_review ask', !events.some((e) => e.startsWith('asks session_review')), events.filter((e) => e.startsWith('asks')));
// App.tsx: the phone's copy keeps the runs, and the session is given today's earlier ones
const app = readFileSync('client/src/App.tsx', 'utf8');
check('App.tsx: the kept copy has read: readRuns(kept), and today: todayText(...) is passed', /read: readRuns\(kept\), redos: redoCount\(kept\)/.test(app) && /today: \(\) => todayText\(/.test(app), '');
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
