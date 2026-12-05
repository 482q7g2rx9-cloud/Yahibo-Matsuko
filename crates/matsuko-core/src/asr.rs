//! 文字起こし（段階 5）：Whisper のトークン（時刻つきの文字の断片）を、テロップに向く長さのまとまりにする。
//! - 文の終わり（。？！.?!）・長い間（MAX_GAP 秒）で区切る
//! - 長くなったら区切る（日本語などは MAX_CJK 文字、英語などは MAX_LATIN 文字。英語などは単語の途中では区切らない）
//! - 読点（、,）は、ある程度の長さになっていれば区切る
//!
//! - Whisper のまとまり（セグメント）が変わるところ（セリフの切れ目）では必ず区切る
//! - 音の大きさから話している所（speech_regions）を求め、その間の無音（MIN_PAUSE 秒以上）で区切る
//! - 区切った行の始まり・終わりを、話し始め・話し終わりに合わせる（Whisper の時刻は少しずれるため）
//!
//! トークンは UTF-8 の途中で切れていることがあるので、バイト列のまま繋ぎ、正しい文字になったところでだけ区切る。

/// 時刻つきの断片（秒・秒・バイト列）
pub struct Piece {
    pub t0: f64,
    pub t1: f64,
    pub bytes: Vec<u8>,
    /// Whisper のまとまり（セグメント）の番号
    pub seg: usize,
}

/// まとめたもの（秒・秒・文字）
#[derive(Debug, Clone, PartialEq)]
pub struct Line {
    pub t0: f64,
    pub t1: f64,
    pub text: String,
}

pub const MAX_CJK: usize = 20;
pub const MAX_LATIN: usize = 42;
pub const MAX_GAP: f64 = 0.8;
/// これより長い無音で区切る（秒）
pub const MIN_PAUSE: f64 = 0.3;
pub const LONG_PAUSE: f64 = 0.6;

fn is_cjk(c: char) -> bool {
    matches!(c as u32,
        0x3040..=0x30FF | 0x3400..=0x4DBF | 0x4E00..=0x9FFF | 0xF900..=0xFAFF | 0xFF00..=0xFFEF | 0xAC00..=0xD7AF)
}
fn kata(c: char) -> bool {
    matches!(c as u32, 0x30A0..=0x30FF | 0xFF66..=0xFF9F)
}
fn kanji(c: char) -> bool {
    matches!(c as u32, 0x3400..=0x4DBF | 0x4E00..=0x9FFF | 0xF900..=0xFAFF)
}
/// 日本語などの、言葉の途中らしい所か（カタカナどうし・漢字どうしの間、次が小さい字・長音・句読点）
fn mid_word(prev: Option<char>, next: Option<char>) -> bool {
    let (Some(a), Some(b)) = (prev, next) else {
        return false;
    };
    kata(a) && kata(b)
        || kanji(a) && kanji(b)
        || "ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮーゝゞヽヾ、。，．！？」』）".contains(b)
}
fn ends_sentence(s: &str) -> bool {
    matches!(
        s.trim_end().chars().last(),
        Some('。' | '？' | '！' | '?' | '!' | '.' | '．')
    )
}
fn ends_comma(s: &str) -> bool {
    matches!(s.trim_end().chars().last(), Some('、' | '，' | ','))
}
fn width(s: &str) -> usize {
    s.chars().filter(|c| !c.is_whitespace()).count()
}

/// 断片をまとめる（音の情報なし）
pub fn group(pieces: &[Piece]) -> Vec<Line> {
    group_with(pieces, &[])
}

/// a〜b の間の、いちばん長い無音（秒）。speech は話している所の [始まり, 終わり] の並び
fn pause_len(speech: &[(f64, f64)], a: f64, b: f64) -> f64 {
    if speech.is_empty() || b <= a {
        return 0.0;
    }
    let (mut cur, mut best) = (a, 0.0f64);
    for &(s0, s1) in speech {
        if s1 <= a {
            continue;
        }
        if s0 >= b {
            break;
        }
        best = best.max(s0 - cur);
        cur = cur.max(s1);
    }
    best.max(b - cur)
}

/// 断片をまとめる。speech（話している所）があれば、その無音でも区切り、時刻を話している所に合わせる
pub fn group_with(pieces: &[Piece], speech: &[(f64, f64)]) -> Vec<Line> {
    let mut out = vec![];
    let mut buf: Vec<u8> = vec![];
    let mut t0 = 0.0;
    let mut t1 = 0.0;
    let push = |out: &mut Vec<Line>, buf: &mut Vec<u8>, t0: f64, t1: f64| {
        let s = String::from_utf8_lossy(buf).trim().to_string();
        buf.clear();
        if !s.is_empty() {
            out.push(Line {
                t0,
                t1: t1.max(t0 + 0.2),
                text: s,
            });
        }
    };
    for (i, p) in pieces.iter().enumerate() {
        if buf.is_empty() {
            t0 = p.t0;
        }
        buf.extend_from_slice(&p.bytes);
        t1 = p.t1.max(t1);
        let Ok(s) = std::str::from_utf8(&buf) else {
            continue;
        };
        let next = pieces.get(i + 1);
        let gap = next.map_or(true, |n| n.seg != p.seg || n.t0 - p.t1 > MAX_GAP);
        /* 無音：断片の時刻は無音を含むことがあるので、それぞれの真ん中の間で見る */
        let pause = next.map_or(0.0, |n| {
            pause_len(speech, (p.t0 + p.t1) / 2.0, (n.t0 + n.t1) / 2.0)
        });
        let cjk = s.chars().any(is_cjk);
        let max = if cjk { MAX_CJK } else { MAX_LATIN };
        let w = width(s);
        /* 英語などは、次の断片が空白で始まる（単語の切れ目）ときだけ、長さで区切る */
        let word_end = if cjk {
            /* 次の断片の最初の字（途中で切れていれば分からないので、区切らない） */
            let nc = next.map(|n| {
                std::str::from_utf8(&n.bytes)
                    .ok()
                    .and_then(|t| t.chars().next())
            });
            match nc {
                None => true,
                Some(None) => false,
                Some(c) => !mid_word(s.trim_end().chars().last(), c),
            }
        } else {
            next.map_or(true, |n| n.bytes.first().map_or(true, |b| *b == b' '))
        };
        let brk = gap
            /* 無音：長ければ区切る。短い無音は、ある程度の長さになっていれば区切る */
            || pause >= LONG_PAUSE && w >= 2
            || pause >= MIN_PAUSE && w * 4 >= max
            || ends_sentence(s) && w >= 2
            || ends_comma(s) && w * 10 >= max * 6
            || w >= max && word_end
            || w >= max * 3 / 2;
        if brk {
            push(&mut out, &mut buf, t0, t1);
        }
    }
    if !buf.is_empty() {
        push(&mut out, &mut buf, t0, t1);
    }
    lead_punct(&mut out);
    if !speech.is_empty() {
        /* 話している所とほとんど重ならない行は、無音・音楽に Whisper が作った文字なので捨てる */
        out.retain(|l| {
            speech
                .iter()
                .map(|r| (r.1.min(l.t1) - r.0.max(l.t0)).max(0.0))
                .sum::<f64>()
                >= 0.1
        });
    }
    /* 同じ文字の繰り返し（Whisper が同じことを何度も出すことがある）を 1 つにする */
    out.dedup_by(|b, a| b.text == a.text && b.t0 < a.t1 + 1.0);
    /* 同じ時刻に始まる行（時刻が取れなかった断片）は、前の行につなぐ */
    let mut m: Vec<Line> = vec![];
    for l in out {
        match m.last_mut() {
            Some(p) if l.t0 < p.t0 + 0.05 && width(&p.text) + width(&l.text) <= MAX_LATIN => {
                p.text.push_str(&l.text);
                p.t1 = p.t1.max(l.t1);
            }
            _ => m.push(l),
        }
    }
    let mut out = m;
    if !speech.is_empty() {
        fit(&mut out, speech);
    }
    out
}

/// 行の頭の句読点（「、」「,」など）は前の行の終わりへ移す
fn lead_punct(lines: &mut Vec<Line>) {
    for i in 1..lines.len() {
        let t = lines[i].text.clone();
        let rest =
            t.trim_start_matches(|c: char| "、，,。．.！？!?".contains(c) || c.is_whitespace());
        if rest.len() < t.len() {
            let moved = t[..t.len() - rest.len()].trim().to_string();
            lines[i - 1].text.push_str(&moved);
            lines[i].text = rest.to_string();
        }
    }
    lines.retain(|l| !l.text.is_empty());
}

/// 行の始まり・終わりを、話し始め・話し終わりに合わせる。前後の行と重ならないようにする
fn fit(lines: &mut [Line], speech: &[(f64, f64)]) {
    const NEAR: f64 = 0.4;
    for l in lines.iter_mut() {
        /* 始まり：話している途中で、話し始めが近ければそこへ。無音の中なら次の話し始めへ */
        let a = match speech.iter().find(|r| r.1 > l.t0) {
            Some(r) if r.0 <= l.t0 => {
                if l.t0 - r.0 <= NEAR {
                    r.0
                } else {
                    l.t0
                }
            }
            Some(r) if r.0 < l.t1 => r.0,
            _ => l.t0,
        };
        /* 終わり：話している途中で、話し終わりが近ければそこへ。無音の中なら前の話し終わりへ */
        let b = match speech.iter().rev().find(|r| r.0 < l.t1) {
            Some(r) if r.1 >= l.t1 => {
                if r.1 - l.t1 <= NEAR {
                    r.1
                } else {
                    l.t1
                }
            }
            Some(r) if r.1 > a => r.1,
            _ => l.t1,
        };
        if b - a >= 0.2 {
            l.t0 = a;
            l.t1 = b;
        }
    }
    /* 重ならないように。間が短ければ（読みやすいよう）次の行の始まりまで出しておく */
    for i in 0..lines.len().saturating_sub(1) {
        let n0 = lines[i + 1].t0;
        let l = &mut lines[i];
        if l.t1 > n0 {
            l.t1 = n0.max(l.t0 + 0.1);
        } else if n0 - l.t1 < 0.25 {
            l.t1 = n0;
        }
    }
    for l in lines.iter_mut() {
        l.t1 = l.t1.max(l.t0 + 0.2);
    }
}

/// 16kHz・モノラルの音（a 秒ずらす）から、話している所 [始まり, 終わり] の並びを求める（音の大きさで）
pub fn speech_regions(pcm: &[f32], a: f64) -> Vec<(f64, f64)> {
    const FR: usize = 320; /* 20ms */
    const FS: f64 = 16000.0;
    let db: Vec<f32> = pcm
        .chunks(FR)
        .map(|c| {
            let e = c.iter().map(|x| x * x).sum::<f32>() / c.len().max(1) as f32;
            10.0 * (e + 1e-10).log10()
        })
        .collect();
    if db.len() < 5 {
        return vec![];
    }
    let mut s = db.clone();
    s.sort_by(|x, y| x.partial_cmp(y).unwrap());
    let q = |f: f64| s[((s.len() - 1) as f64 * f) as usize];
    let (floor, peak) = (q(0.1), q(0.95));
    if peak - floor < 6.0 {
        /* 大きさの差がない（ずっと同じ音・無音）：分けられない */
        return vec![];
    }
    let thr = (floor + 10.0).min(peak - 12.0).max(floor + 4.0).max(-55.0);
    let fsec = FR as f64 / FS;
    let mut out: Vec<(f64, f64)> = vec![];
    let mut start: Option<usize> = None;
    for (i, &d) in db.iter().enumerate() {
        match (d > thr, start) {
            (true, None) => start = Some(i),
            (false, Some(s0)) => {
                out.push((s0 as f64 * fsec, i as f64 * fsec));
                start = None;
            }
            _ => {}
        }
    }
    if let Some(s0) = start {
        out.push((s0 as f64 * fsec, db.len() as f64 * fsec));
    }
    /* 短い途切れ（0.15 秒未満）はつなぎ、短すぎる音（0.08 秒未満）は捨てる */
    let mut m: Vec<(f64, f64)> = vec![];
    for r in out {
        if let Some(l) = m.last_mut() {
            if r.0 - l.1 < 0.15 {
                l.1 = r.1;
                continue;
            }
        }
        m.push(r);
    }
    m.into_iter()
        .filter(|r| r.1 - r.0 >= 0.08)
        .map(|r| (r.0 + a, r.1 + a))
        .collect()
}

/// 長い音を、だいたい len 秒ずつに分ける（[始まり, 終わり] のサンプルの番号）。
/// 区切りは、目安の前後 15 秒の中でいちばん静かな所（言葉の途中で切らないように）
pub fn chunks(pcm: &[f32], len: f64) -> Vec<(usize, usize)> {
    const FS: f64 = 16000.0;
    const W: usize = 3200; /* 0.2 秒ずつの大きさで比べる */
    let n = pcm.len();
    let step = (len * FS) as usize;
    let mut out = vec![];
    let mut s = 0usize;
    while n - s > step + step / 4 {
        let target = s + step;
        let lo = target.saturating_sub(15 * 16000).max(s + step / 2);
        let hi = (target + 15 * 16000).min(n - W);
        let mut best = (f32::MAX, target);
        let mut i = lo;
        while i < hi {
            let e: f32 = pcm[i..i + W].iter().map(|x| x * x).sum();
            if e < best.0 {
                best = (e, i + W / 2);
            }
            i += W / 2;
        }
        out.push((s, best.1));
        s = best.1;
    }
    out.push((s, n));
    out
}

/// 16bit・モノラルの音を、Whisper の入力（-1〜1）にする
pub fn pcm_f32(raw: &[u8]) -> Vec<f32> {
    raw.chunks_exact(2)
        .map(|b| i16::from_le_bytes([b[0], b[1]]) as f32 / 32768.0)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    fn p(t0: f64, t1: f64, s: &str) -> Piece {
        Piece {
            t0,
            t1,
            bytes: s.as_bytes().to_vec(),
            seg: 0,
        }
    }

    #[test]
    fn splits_at_sentences_and_gaps() {
        let l = group(&[
            p(0.0, 0.5, "こんにちは"),
            p(0.5, 0.8, "。"),
            p(0.8, 1.2, "今日は"),
            p(1.2, 1.6, "いい天気"),
            p(3.0, 3.5, "です"),
        ]);
        let t: Vec<&str> = l.iter().map(|l| l.text.as_str()).collect();
        assert_eq!(t, ["こんにちは。", "今日はいい天気", "です"]);
        assert_eq!((l[1].t0, l[1].t1), (0.8, 1.6));
    }

    #[test]
    fn joins_broken_utf8() {
        let b = "あい".as_bytes();
        let l = group(&[
            Piece {
                t0: 0.0,
                t1: 0.1,
                bytes: b[..2].to_vec(),
                seg: 0,
            },
            Piece {
                t0: 0.1,
                t1: 0.2,
                bytes: b[2..].to_vec(),
                seg: 0,
            },
        ]);
        assert_eq!(l[0].text, "あい");
    }

    #[test]
    fn long_lines_and_words() {
        let words: Vec<Piece> = (0..20)
            .map(|i| p(i as f64 * 0.3, i as f64 * 0.3 + 0.3, " word"))
            .collect();
        let l = group(&words);
        assert!(l.len() >= 2);
        assert!(l
            .iter()
            .all(|l| !l.text.starts_with("ord") && l.text.chars().count() <= 63));
        let ja: Vec<Piece> = (0..30)
            .map(|i| p(i as f64 * 0.2, i as f64 * 0.2 + 0.2, "あいう"))
            .collect();
        let l = group(&ja);
        assert!(l.iter().all(|l| l.text.chars().count() <= 21), "{l:?}");
    }

    #[test]
    fn splits_at_segments_and_pauses() {
        let mut a = p(0.0, 0.4, "はい");
        let mut b = p(0.4, 0.8, "そうです");
        b.seg = 1;
        let l = group(&[a, b]);
        assert_eq!(l.len(), 2, "{l:?}");
        /* 同じまとまりでも、間に無音があれば区切り、時刻を話している所に合わせる */
        a = p(0.0, 1.0, "はい");
        b = p(1.0, 2.0, "そうです");
        let speech = [(0.1, 0.7), (1.4, 1.9)];
        let l = group_with(&[a, b], &speech);
        assert_eq!(l.len(), 2, "{l:?}");
        assert!(
            (l[0].t0 - 0.1).abs() < 1e-9 && (l[1].t0 - 1.4).abs() < 1e-9,
            "{l:?}"
        );
        assert!((l[1].t1 - 1.9).abs() < 1e-9, "{l:?}");
    }

    #[test]
    fn keeps_words_together() {
        /* 20 文字を超えても、カタカナの途中では区切らない */
        let mut v: Vec<Piece> = (0..9)
            .map(|i| p(i as f64 * 0.1, i as f64 * 0.1 + 0.1, "あい"))
            .collect();
        v.push(p(0.9, 1.0, "シャイ"));
        v.push(p(1.0, 1.1, "ニーズ"));
        v.push(p(1.1, 1.2, "は"));
        let l = group(&v);
        assert!(l[0].text.ends_with("シャイニーズ"), "{l:?}");
    }

    #[test]
    fn drops_silence_and_repeats() {
        let speech = [(0.0, 1.0)];
        let l = group_with(
            &[
                p(0.0, 0.5, "はい。"),
                p(0.5, 0.9, "はい。"),
                p(3.0, 4.0, "ご視聴ありがとうございました。"),
            ],
            &speech,
        );
        let t: Vec<&str> = l.iter().map(|l| l.text.as_str()).collect();
        assert_eq!(t, ["はい。"]);
    }

    #[test]
    fn finds_speech() {
        /* 0.5 秒の音、0.5 秒の無音、0.5 秒の音 */
        let mut pcm = vec![0.0005f32; 24000];
        for (i, x) in pcm.iter_mut().enumerate() {
            let t = i as f64 / 16000.0;
            if t < 0.5 || t >= 1.0 {
                *x = (t * 2000.0).sin() as f32 * 0.3;
            }
        }
        let r = speech_regions(&pcm, 10.0);
        assert_eq!(r.len(), 2, "{r:?}");
        assert!(
            (r[0].0 - 10.0).abs() < 0.05 && (r[1].0 - 11.0).abs() < 0.05,
            "{r:?}"
        );
    }

    #[test]
    fn splits_long_audio_at_quiet() {
        /* 25 秒。12 秒のところだけ静か → 10 秒ずつのつもりでも、静かな所で切る */
        let mut pcm = vec![0.3f32; 16000 * 25];
        for x in &mut pcm[16000 * 12..16000 * 12 + 4000] {
            *x = 0.0;
        }
        let c = chunks(&pcm, 10.0);
        assert_eq!(c[0].0, 0);
        assert_eq!(c.last().unwrap().1, pcm.len());
        assert!(c.windows(2).all(|w| w[0].1 == w[1].0));
        assert!((c[0].1 as f64 / 16000.0 - 12.1).abs() < 0.3, "{c:?}");
        assert_eq!(chunks(&pcm[..16000 * 5], 10.0), vec![(0, 80000)]);
    }

    #[test]
    fn pcm() {
        assert_eq!(pcm_f32(&[0, 0x40, 0, 0xc0]), vec![0.5, -0.5]);
    }
}
